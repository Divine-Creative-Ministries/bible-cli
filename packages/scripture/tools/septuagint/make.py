"""Builds bible-mobile-lxx.db: the Old Testament in Greek, a word at a time, and what ties it to the Hebrew and the New Testament.

    make.py <this tool's sources> <the word tool's sources> <the packs folder> <the bundled packs folder> <out.db>

README.md says where the sources come from. Sources are only ever read as text.
"""
import difflib, json, os, re, sqlite3, sys, unicodedata
from collections import Counter, defaultdict
sys.path.insert(1, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'words'))
import lexicon, links
from build import base, fold, glossed, original_words, pack_spans, renderings, ro, varints      # ../words/build.py
import greek, quotes, verses
from greek import norm

TODAY = '2026-12-24'
OWN = 90001                                                                     # words no dictionary numbers get one of ours, which is never shown

def unpack(blob):
    n = shift = 0
    for b in blob:
        n |= (b & 127) << shift
        if b > 127: shift += 7
        else: yield n; n = shift = 0
def spans_of(blob):
    ns, at, out = list(unpack(blob)), 0, []
    for i in range(0, len(ns) - 2, 3):
        a = at + ns[i]; at = a + ns[i + 1]; n = ns[i + 2]; out.append((a, at, -(n + 1) // 2 if n & 1 else n // 2))
    return out

class Dictionary:
    """Every Greek word there: its number, how it's written, and what it means."""
    def __init__(self, word_sources, own, originals, words_pack):
        self.known = {s: dict(lemma=l, translit=t, main=m) for s, l, t, m in words_pack.execute("SELECT strongs, lemma, translit, main FROM strongs WHERE strongs GLOB 'G*'")}
        self.entry, by_lemma = {}, defaultdict(list)
        for line in open(os.path.join(word_sources, 'step', 'TBESG.txt'), encoding='utf8'):
            r = line.rstrip('\n').split('\t')
            if not re.match(r'G\d{4,5}$', r[0]) or len(r) < 8: continue
            s = base(r[0]); by_lemma[norm(r[3])].append(s)
            if s not in self.entry: self.entry[s] = dict(lemma=unicodedata.normalize('NFC', r[3]), translit=r[4], main=glossed(r[6]), html=r[7])
        # the number our New Testament files each form and each word under
        self.form, lemma = defaultdict(Counter), defaultdict(Counter)
        for surface, l, s in originals.execute("SELECT surface, lemma, strongs FROM words WHERE lang = 'G' AND is_default = 1 AND strongs IS NOT NULL"):
            self.form[norm(surface)][base(s)] += 1
            for x in re.split(r'[,()]', l or ''): lemma[norm(x)][base(s)] += 1
        self.list = greek.script(os.path.join(own, 'open-scriptures', 'GreekWordList.js'))
        self.lemma, self.by_lemma, self.mine = lemma, by_lemma, {}
    def number(self, key, surface):
        """Its number: from the New Testament when it has the word, then from the dictionaries."""
        f = norm(surface); nt = self.form.get(f) or self.form.get(f + 'ν')
        usual = nt.most_common(1)[0][0] if nt else None
        if key is None: return usual
        said = self.list.get(key, {}); k = norm(said.get('lemma') or key)
        listed = base('G' + said['strong']) if re.match(r'\d+$', said.get('strong', '')) else None
        if usual and (usual == listed or k in {norm(x) for x in re.split(r'[,()]', self.entry.get(usual, self.known.get(usual, {})).get('lemma', ''))} or usual in self.lemma.get(k, ())): return usual
        # "me" is filed under "I", and "said" under "say": the New Testament's forms say so
        if usual and nt[usual] >= 5 and nt[usual] > .9 * sum(nt.values()): return usual
        if self.lemma.get(k): return self.lemma[k].most_common(1)[0][0]
        if listed: return listed
        if self.by_lemma.get(k): return self.by_lemma[k][0]
        return self.mine.setdefault(k, {'key': k, 'lemma': said.get('lemma') or key, 'main': said.get('def', '')}) and 'own:' + k

def accented(surface):
    """How a name is written by itself: a grave at the end is an acute."""
    return unicodedata.normalize('NFC', unicodedata.normalize('NFD', surface).replace('̀', '́'))

LATIN = dict(zip('αβγδεζηθικλμνξοπρστυφχψω', 'a b g d e z e th i c l m n x o p r s t u ph ch ps o'.split()))
def sounds(w):
    """A name by its sound, near enough that Ἀχαάβ is Achaab, and Ἰερουσαλήμ is Jerusalem."""
    w = norm(w)
    if w: w = ''.join(LATIN[c] for c in w)
    return w
def spelled(w):
    w = unicodedata.normalize('NFD', w.lower()).encode('ascii', 'ignore').decode()
    return re.sub(r"['’]s?$", '', w).translate(str.maketrans('kyjvw', 'ciibu'))
def names(toks, english_text, spans):
    """Brenton keeps the Greek's own spelling for people and places, so a name is found by how it sounds. toks: [(place, name)]"""
    G = [(i, sounds(w)) for i, w in toks]
    E = [(m.start(), m.end(), spelled(m[0])) for m in re.finditer(r"[A-Z][\w’'-]+", english_text)]
    has = {i: (a, b) for a, b, i in spans if re.search('[A-Z]', english_text[a:b]) and english_text[a:b].split()[-1][:1].isupper()}
    free = [e for e in E if not any(a < e[1] and e[0] < b for a, b in has.values())]
    likely = sorted(((difflib.SequenceMatcher(None, g, w, autojunk=False).ratio() - abs(i / 40 - a / 240) / 5, i, a, b) for i, g in G if i not in has for a, b, w in free), reverse=True)
    got, used = {}, set()
    for r, i, a, b in likely:
        if r >= 0.62 and i not in got and a not in used: got[i] = a, b; used.add(a)
    if not got: return spans
    out = []
    for a, b, i in spans:
        mine = got.get(i)
        # "of" was all it had: it goes with the name when it's right before it
        if mine and english_text[b:mine[0]].strip(): continue
        if mine: got[i] = a, max(b, mine[1])
        elif not any(a < y and x < b for x, y in got.values()): out.append((a, b, i))
        else:
            x, y = next((x, y) for x, y in got.values() if a < y and x < b)
            if a < x and english_text[a:x].strip(): out.append((a, a + len(english_text[a:x].rstrip()), i))
            elif y < b and english_text[y:b].strip(): out.append((b - len(english_text[y:b].lstrip()), b, i))
    return sorted(out + [(a, b, i) for i, (a, b) in got.items()])

def supplied(spans, added, text):
    """English that Brenton added has no Greek of its own, so a word that has its English already doesn't get that too."""
    letters = lambda a, b: len(re.findall(r'\w', text[a:b]))
    own = [sum(letters(max(a, x), min(b, y)) for x, y in added if a < y and x < b) * 2 <= letters(a, b) for a, b, _ in spans]
    has = {i for (_, _, i), o in zip(spans, own) if o}
    return [s for s, o in zip(spans, own) if o or s[2] not in has]

def main(src, word_src, packs, bundled, out):
    originals, W = ro(os.path.join(packs, 'bible-mobile-originals.db')), ro(os.path.join(bundled, 'bible-mobile-words.db'))
    kjv = dict(ro(os.path.join(packs, 'bible-mobile-KJV.db')).execute('SELECT verse_id, text FROM verses'))
    bsb = dict(ro(os.path.join(bundled, 'bible-mobile-BSB.db')).execute('SELECT verse_id, text FROM verses'))
    hebrew = original_words(originals); nt = {v: w for v, w in hebrew.items() if v >= 40 * 10 ** 6}
    parts = defaultdict(list)
    for v, n, s in originals.execute('SELECT verse_id, word_num, strongs FROM words WHERE is_default = 1 AND verse_id < 40000000 ORDER BY verse_id, word_num, part_num'): parts[v].append((n, base(s)))

    # ---- which verse is which
    macula = verses.macula(os.path.join(src, 'macula-hebrew.tsv'))
    ours_of = verses.english_numbers(macula, {v: [s for _, s in p if s and not re.match(r'H9\d{3}', s)] for v, p in parts.items()})
    behind = defaultdict(list)                                                  # {our verse: [(Hebrew word number, strongs, Greek)]}
    for ref, rows in sorted(macula.items()):
        v = ours_of[ref]; here = parts[v]
        m = difflib.SequenceMatcher(None, [s for _, s, _ in rows], [s for _, s in here], autojunk=False)
        at = {i + d: j + d for i, j, n in m.get_matching_blocks() for d in range(n)}
        for i, (_, s, g) in enumerate(rows):
            if g: behind[v].append((here[at[i]][0] if i in at else None, s, g))
    stems = lambda t: Counter(('e', s) for _, _, s in links.tokens(t) if s not in links.SMALL)
    text, english, added, where, gone = {}, {}, {}, {}, []
    for b, code in enumerate(verses.USFM, 1):
        file = verses.FILES.get(code, code)
        G, E = greek.usfm(os.path.join(src, 'greek'), file), greek.usfm(os.path.join(src, 'english'), file)
        refs = sorted((k for k in G if (code != 'EZR' or k[0] <= 10) and (code != 'NEH' or k[0] > 10) and (code != 'PSA' or k[0] <= 150)), key=verses.number)
        ours = sorted({v if v % 1000 else v + 1 for v in hebrew if v // 10 ** 6 == b})
        # MACULA's Greek for Daniel is the older version. This is Theodotion's, so the English says which is which
        said = lambda v: Counter() if code == 'DAN' else Counter(('g', norm(w)[:6]) for x in ((v - 1, v) if b == 19 and v % 1000 == 1 else (v,)) for _, _, g in behind.get(x, ()) for _, _, w in greek.words(g))
        A = [verses.plus(said(v), stems(kjv.get(v, ''))) for v in ours]
        B = [verses.plus(Counter() if code == 'DAN' else Counter(('g', norm(w)[:6]) for _, _, w in greek.words(G[k][0])), stems(E.get(k, ('',))[0])) for k in refs]
        worth = verses.rarity(A + B)
        for v, js in zip(ours, verses.matched(ours, verses.weighed(A, worth), refs, verses.weighed(B, worth), wander=code == 'JER')):
            if js: where[v] = [(file, *refs[j]) for j in js]
            else: gone.append(v)
        first = refs[0]
        for k in refs:
            t = greek.quiet(G[k][0]) if k == first else G[k][0]
            text[(file, *k)], (english[(file, *k)], added[(file, *k)]) = t, E.get(k, ('', []))
    print(f'verses: {len(where):,} of ours are there, {len(gone)} are not')

    # ---- which word each word is
    keys = greek.lemma_lists(os.path.join(src, 'open-scriptures'))
    every = {(c, *k): v[0] for c in greek.LEMMAS for k, v in greek.usfm(os.path.join(src, 'greek'), c).items()}
    toks = {u: greek.words(text.get(u, t)) for u, t in every.items()}
    F = greek.Forms([([norm(w) for _, _, w in ws], keys[u[0]].get((u[1], u[2].lower()), [])) for u, ws in toks.items()])
    D = Dictionary(word_src, src, originals, W)
    ids, written, unknown = {}, defaultdict(Counter), Counter()
    for u in text:
        ws = toks[u]; forms = [norm(w) for _, _, w in ws]
        ids[u] = [D.number(k, w) for (_, _, w), k in zip(ws, F.read(forms, keys[u[0]].get((u[1], u[2].lower()), [])))]
        for (_, _, w), s in zip(ws, ids[u]):
            if s is None: unknown[w] += 1
            else: written[s][accented(w)] += 1
    total = sum(len(x) for x in ids.values())
    print(f'words: {total:,}, {sum(unknown.values()):,} not known, {sum(s.startswith("own:") for x in ids.values() for s in x if s):,} in no dictionary')
    often = Counter(s for x in ids.values() for s in x if s and s.startswith('own:'))
    own = {s: f'G{OWN + i}' for i, (s, _) in enumerate(sorted(often.items(), key=lambda x: (-x[1], x[0])))}
    ids = {u: [own.get(s, s) for s in x] for u, x in ids.items()}

    # ---- which Hebrew word each one stands for
    owner = {}                                                                  # the first of our verses each of theirs is in
    for v, us in where.items():
        for u in us: owner.setdefault(u, v)
    shared = defaultdict(list)
    for v, us in where.items():
        for u in us: shared[u].append(v)
    pairs = {u: [] for u in text}                                               # [(our verse, Hebrew word number, place in the Greek)]
    stands = Counter()                                                          # {(Hebrew strongs, Greek strongs): how often}
    tell = {(v, n): s for v, ws in hebrew.items() for n, s, _ in ws}
    for u, vs in shared.items():
        ws, forms = toks[u], [norm(w) for _, _, w in toks[u]]
        for v in vs:
            rows = [(x, n, s, w) for x in ((v - 1, v) if v // 10 ** 6 == 19 and v % 1000 == 1 else (v,)) for n, s, g in behind.get(x, ()) for _, _, w in greek.words(g)]
            taken = {i for _, _, i in pairs[u]}
            for k, (x, n, s, w) in enumerate(rows):
                f = norm(w); num = None
                same = [i for i, y in enumerate(forms) if i not in taken and y == f]
                if not same:
                    num = D.number(F.usual(f), w); num = own.get(num, num)
                    same = [i for i, y in enumerate(ids[u]) if i not in taken and y and y == num]
                if not same or n is None: continue
                i = min(same, key=lambda i: abs(i / len(ws) - k / len(rows)))
                taken.add(i); pairs[u].append((x, n, i))
                if s and s == tell.get((x, n)) and ids[u][i] not in (None, 'G3588'): stands[s, ids[u][i]] += 1
    # MACULA leaves some out. A Hebrew word and the Greek it usually became, both left over in a verse, go together
    usual, times = dict(stands), Counter()
    for (h, _), n in usual.items(): times[h] += n
    for v, us in where.items():
        done = {n for u in us for x, n, _ in pairs[u] if x == v}
        for u in us:
            H, G, taken = defaultdict(list), defaultdict(list), {i for _, _, i in pairs[u]}
            for n, s, _ in hebrew.get(v, ()):
                if s and n not in done and s != 'H0853': H[s].append(n)               # which has no meaning to put into Greek
            for i, s in enumerate(ids[u]):
                if s and i not in taken and s not in ('G2532', 'G3588'): G[s].append(i)   # "and", "the"
            for h, ns in H.items():
                likely = [g for g in G if usual.get((h, g), 0) >= max(5, times[h] * .15) and len(G[g]) == len(ns)]
                if len(likely) == 1:
                    for n, i in zip(ns, G.pop(likely[0])): pairs[u].append((v, n, i)); done.add(n); stands[h, ids[u][i]] += 1
    print(f'Hebrew: {sum(map(len, pairs.values())):,} words stand for one')

    # ---- the English of each, from Brenton
    main_of = lambda s: (D.known.get(s) or {}).get('main') or (D.entry.get(s) or {}).get('main') or ''
    here = {u: [(i, s or '', main_of(s)) for i, s in enumerate(x)] for u, x in ids.items()}
    kl = {v: spans_of(b) for v, b in W.execute("SELECT verse_id, spans FROM links WHERE translation = 'KJV'")}
    bl = defaultdict(list)
    for v, a, b, n, wv in originals.execute('SELECT verse_id, eng_start, eng_end, word_num, word_verse_id FROM bsb_words WHERE kind = 0 AND word_num IS NOT NULL ORDER BY verse_id, eng_start'): bl[v].append((a, b, n, wv or v))
    def through(texts, spans, u):
        """What a translation of the Hebrew says for each Greek word, by way of the Hebrew word they both stand for."""
        t, out = '', []
        for v in shared.get(u, ()):
            to = defaultdict(list)
            for x, n, i in pairs[u]: to[x, n].append(i)
            for a, b, n, x in spans(v): out += [(len(t) + a, len(t) + b, i) for i in to.get((x, n), ())]
            t += texts.get(v, '') + ' '
        return t, out
    known = [{u: through(bsb, lambda v: bl.get(v, ()), u) for u in text}, {u: through(kjv, lambda v: [(a, b, n, v) for a, b, n in kl.get(v, ())], u) for u in text}]
    for k, (texts, spans) in enumerate(((bsb, lambda v: [(a, b, n) for a, b, n, x in bl.get(v, ()) if x == v]), (kjv, lambda v: kl.get(v, [])))):
        known[k].update((v, (texts[v], spans(v))) for v in nt if v in texts)
    everything = {**here, **nt}
    L = links.Links(everything, *known)
    first = {u: L.verse(u, t) for u, t in english.items() if t}
    # Brenton's own habits, learnt from the first time through: "tabernacle of witness", "Sabaoth"
    says, count = defaultdict(Counter), Counter()
    for u, sp in first.items():
        for a, b, i in sp:
            if ids[u][i]:
                count[ids[u][i]] += 1
                for _, _, st in links.tokens(english[u][a:b]): says[ids[u][i]][st] += 1
    L.says.append(says); L.total.append(count); L.known.append({})
    named = {own.get(s, s) for s, f in written.items() if sum(n for w, n in f.items() if w[0].isupper()) > .9 * sum(f.values())}
    spans = {u: names([(i, w) for i, ((_, _, w), s) in enumerate(zip(toks[u], ids[u])) if s in named], t, L.verse(u, t, trust=(0, 1, 2))) for u, t in english.items() if t}
    spans = {u: supplied(sp, added[u], english[u]) for u, sp in spans.items()}
    big = [(u, i) for u, x in ids.items() for i, s in enumerate(x) if s and D.known.get(s) and links.SAYS.get((main_of(s).split() or [''])[-1], 5) == 5]
    has = {(u, i) for u, sp in spans.items() for _, _, i in sp}
    print(f'English: {sum(x in has for x in big) / len(big):.0%} of the main words have theirs')

    # ---- words the New Testament shares with it
    linked = Counter()
    for a, b, c, votes in ro(os.path.join(packs, 'bible-mobile-xref.db')).execute('SELECT * FROM cross_refs WHERE votes > 0 AND (from_verse_id < 40000000) <> (to_verse_start < 40000000)'):
        for v in range(b, min(c, b + 12) + 1):
            v, o = (a, v) if a > v else (v, a)
            for u in where.get(o, ()): linked[v, u] = max(linked[v, u], votes)
    order = [u for v in sorted(where) for u in where[v]]
    Q = quotes.find({v: [(n, s, norm(w)) for n, s, w in x] for v, x in new_testament(originals).items()}, {u: [(i, s, norm(w)) for i, (s, (_, _, w)) in enumerate(zip(ids[u], toks[u]))] for u in text if u in shared}, linked, dict(zip(order, order[1:])))
    print(f'shared with the New Testament: {len(Q):,}')

    write(out, dict(where=where, text=text, english=english, added=added, toks=toks, ids=ids, spans=spans, pairs=pairs, owner=owner, stands=stands, Q=Q, gone=gone, written=written, own=own, D=D, W=W, hebrew=hebrew, main_of=main_of))

def new_testament(db):
    out = defaultdict(dict)
    for v, n, w, s in db.execute("SELECT verse_id, word_num, surface, strongs FROM words WHERE verse_id >= 40000000 AND is_default = 1 ORDER BY verse_id, word_num, part_num"): out[v].setdefault(n, (n, base(s), w))
    return {v: list(x.values()) for v, x in out.items()}

def write(out, x):
    D, W, ids, toks, own = x['D'], x['W'], x['ids'], x['toks'], x['own']
    if os.path.exists(out): os.remove(out)
    db = sqlite3.connect(out)
    db.executescript('''
      CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE sources (source_id TEXT PRIMARY KEY, title TEXT NOT NULL, url TEXT NOT NULL, version TEXT, retrieved_at TEXT NOT NULL, license TEXT NOT NULL, license_url TEXT, attribution TEXT NOT NULL);
      -- one of our verses: the Greek for it, its number there when that's another, and Brenton's English
      CREATE TABLE verses (verse_id INTEGER PRIMARY KEY, ref TEXT NOT NULL, greek TEXT NOT NULL, english TEXT NOT NULL,
        words BLOB NOT NULL,     -- for each word: how far after the last one it starts, how long it is, its number
        spans BLOB NOT NULL,     -- the English: how far after the last it starts, how long, which word
        added BLOB NOT NULL,     -- English that Brenton added
        hebrew BLOB NOT NULL);   -- which Hebrew word (and whether it's in a psalm's title), which of these
      CREATE TABLE words (strongs TEXT PRIMARY KEY, lemma TEXT NOT NULL, translit TEXT NOT NULL, main TEXT NOT NULL, total INTEGER NOT NULL,
        entries TEXT,            -- the lexicon, for a word the New Testament doesn't have
        kind INTEGER NOT NULL, ways TEXT NOT NULL,   -- how Brenton puts it
        hebrew TEXT NOT NULL,    -- [[Hebrew word it stands for, how often]]
        verses BLOB NOT NULL) WITHOUT ROWID;         -- each verse it's in: how far after the last one, and how many times
      CREATE TABLE hebrew (strongs TEXT PRIMARY KEY, greek TEXT NOT NULL) WITHOUT ROWID;   -- [[Greek word it became, how often]]
      CREATE TABLE quotes (nt INTEGER NOT NULL, ot INTEGER NOT NULL, score INTEGER NOT NULL, nt_words BLOB NOT NULL, ot_words BLOB NOT NULL, PRIMARY KEY (nt, ot)) WITHOUT ROWID;
    ''')
    num = lambda s: int(s[1:]) if s else 0
    put, said, places = [], [], defaultdict(Counter)
    offset = {}                                                                 # {(our verse, theirs): how many words come before it}
    for v, us in sorted(x['where'].items()):
        g = e = ''; W_, S, A, H, base_word = [], [], [], [], 0
        for u in us:
            if g: g += ' '; e += ' '
            offset[v, u] = base_word
            W_ += [(len(g) + a, len(g) + b, num(s)) for (a, b, _), s in zip(toks[u], ids[u])]
            S += [(len(e) + a, len(e) + b, base_word + i) for a, b, i in x['spans'].get(u, ())]
            A += [(len(e) + a, len(e) + b) for a, b in x['added'][u]]
            H += [(n, xv != v, base_word + i) for xv, n, i in x['pairs'][u] if xv in (v, v - 1 if v // 10 ** 6 == 19 and v % 1000 == 1 else v)]
            if x['owner'][u] == v:
                for s in ids[u]:
                    if s: places[s][v] += 1
            g += x['text'][u]; e += x['english'][u]; base_word += len(ids[u])
        put.append((v, label(v, us), g, e, flat3(W_), flat3(S), flat2(A), varints(z for n, title, i in sorted(set(H)) for z in (fold(n), int(title), i))))
        said.append((e, [(a, b, next_id(us, ids, i)) for a, b, i in S]))
    db.executemany('INSERT INTO verses VALUES (?,?,?,?,?,?,?,?)', put)
    ways = renderings(said)
    back, forth = defaultdict(list), defaultdict(list)
    for (h, s), n in sorted(x['stands'].items(), key=lambda y: (-y[1], y[0])): back[s].append([h, n]); forth[h].append([s, n])
    name = {h: m for h, m in W.execute("SELECT strongs, main FROM strongs WHERE strongs GLOB 'H*'")}
    known_as = {h: re.findall(r"[A-Z][\w'’-]+(?: [A-Z][\w'’-]+)*", re.sub(r'Compare.*', '', k)) for h, k in W.execute("SELECT strongs, kjv FROM strongs WHERE strongs GLOB 'H*'")}
    mine = {n: s for s, n in own.items()}
    # two words can be lined up wrongly now and then, so a pair counts when it isn't rare for the word
    small = lambda rows: [r for r in rows if r[1] >= (max(2, rows[0][1] / 250) if rows[0][1] > 3 else 1)][:24]
    often = lambda w: [r for r in w if r[1] >= (max(2, w[0][1] / 400) if w[0][1] > 3 else 1)]
    for s in sorted(places):
        entry, known = D.entry.get(s), D.known.get(s)
        if s in mine:
            d = D.mine[mine[s][4:]]; lemma = d['lemma']; meaning = d['main']; translit = ''
            if lemma == greek.norm(lemma) or not re.search('[̀-ͯ]', unicodedata.normalize('NFD', lemma)): lemma = x['written'][mine[s]].most_common(1)[0][0]
            # no dictionary has it, so it means what Brenton puts for it: "Joab", "brook"
            put_as = [r[0] for r in often(ways.get(s, (0, 5, []))[2] or [['', 1]]) if r[0]]
            if lemma[:1].isupper():                                              # a name goes by the English one people know: Ahab, though Brenton has Achaab
                h = back[s][0][0] if back[s] else ''; usual, now = known_as.get(h, []), name.get(h, '')
                near = lambda w: difflib.SequenceMatcher(None, w.lower(), now.lower(), autojunk=False).ratio() >= .6
                meaning = (now if any(map(near, usual)) else '') or next((w for w in put_as if w in usual), '') or next(iter(usual), '') or next((w for w in put_as if w[0].isupper()), '') or meaning
            meaning = meaning or ', '.join(put_as[:2]) or (name.get(back[s][0][0], '') if back[s] else '')
        else: lemma, translit, meaning = ((known or entry)[k] for k in ('lemma', 'translit', 'main'))
        entries = None
        if not known and entry:
            e = lexicon.abbott(entry['html']); entries = json.dumps([dict(pos='', main=entry['main'], head=e['head'], lines=e['lines'])], ensure_ascii=False, separators=(',', ':'))
        at, blob = 0, []
        for v, n in sorted(places[s].items()): blob += [v - at, n]; at = v
        n, kind, w = ways.get(s, (0, 5, []))
        db.execute('INSERT INTO words VALUES (?,?,?,?,?,?,?,?,?,?)', (s, lemma, translit, meaning, sum(places[s].values()), entries, kind, json.dumps(often(w), ensure_ascii=False, separators=(',', ':')), json.dumps(small(back[s]), separators=(',', ':')), varints(blob)))
    db.executemany('INSERT INTO hebrew VALUES (?,?)', [(h, json.dumps(small(r), separators=(',', ':'))) for h, r in sorted(forth.items())])
    for (v, u), (score, a, b) in sorted(x['Q'].items(), key=lambda y: (y[0][0], str(y[0][1]))):
        o = x['owner'][u]; d = offset[o, u]
        db.execute('INSERT OR IGNORE INTO quotes VALUES (?,?,?,?,?)', (v, o, score, varints(fold(i) for i in a), varints(i + d for i in b)))
    db.executemany('INSERT INTO meta VALUES (?,?)', [('kind', 'lxx'), ('own', str(OWN))])
    db.executemany('INSERT INTO sources VALUES (?,?,?,?,?,?,?,?)', SOURCES)
    db.commit(); db.execute('VACUUM'); db.close()
    print(f'{out}: {os.path.getsize(out):,} bytes')

def next_id(us, ids, i):
    for u in us:
        if i < len(ids[u]): return ids[u][i]
        i -= len(ids[u])
def flat3(rows):
    out, at = [], 0
    for a, b, n in rows: out += (a - at, b - a, n); at = b
    return varints(out)
def flat2(rows):
    out, at = [], 0
    for a, b in rows: out += (a - at, b - a); at = b
    return varints(out)
def label(v, us):
    """Its number in the Greek when it isn't ours: "39:7", or "3:1-2" when it's two verses there."""
    c, n = v // 1000 % 1000, v % 1000
    refs = [((ch - 10 if v // 10 ** 6 == 16 else ch), vs) for _, ch, vs in us]
    if refs == [(c, str(n))]: return ''
    if len(refs) == 1 or refs[0][0] != refs[-1][0]: return ', '.join(f'{a}:{b}' for a, b in refs)
    return f'{refs[0][0]}:{refs[0][1]}–{refs[-1][1]}'

BY = 'https://creativecommons.org/licenses/by/4.0/'
SOURCES = [
    ('brenton-greek', 'The Septuagint in Greek, Brenton’s edition', 'https://ebible.org/find/details.php?id=grcbrent', None, TODAY, 'Public Domain', None, 'The Greek Septuagint compiled by Sir Lancelot C. L. Brenton (1851), from eBible.org.'),
    ('brenton-english', 'The Septuagint in English, Brenton’s translation', 'https://ebible.org/find/details.php?id=eng-Brenton', None, TODAY, 'Public Domain', None, 'Translation of the Greek Septuagint into English by Sir Lancelot C. L. Brenton (1851), from eBible.org.'),
    ('openscriptures-lxx', 'Open Scriptures Septuagint lemmas', 'https://github.com/openscriptures/GreekResources', None, TODAY, 'CC BY 4.0', BY, 'Dictionary forms learnt from the Open Scriptures Septuagint Project’s LxxLemmas and Greek Word List (CC BY 4.0).'),
    ('macula-hebrew-lxx', 'MACULA Hebrew: Greek equivalents', 'https://github.com/Clear-Bible/macula-hebrew', None, TODAY, 'CC BY 4.0', BY, 'MACULA Hebrew Linguistic Datasets, available at https://github.com/Clear-Bible/macula-hebrew/ (CC BY 4.0). Used for the Greek each Hebrew word became.'),
    ('stepbible-tbesg', 'STEPBible TBESG — Brief Greek Lexicon (extended Abbott-Smith)', 'https://github.com/STEPBible/STEPBible-Data', None, TODAY, 'CC BY 4.0', BY, 'TBESG data created by www.STEPBible.org based on work at Tyndale House Cambridge (CC BY 4.0). Laid out again here, with some abbreviations spelled out.'),
]
if __name__ == '__main__': main(*sys.argv[1:])
