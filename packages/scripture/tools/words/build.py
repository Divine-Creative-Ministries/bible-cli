"""Builds bible-mobile-words.db: which Greek or Hebrew word stands behind each English one, and what it means.

    build.py <sources folder> <the packs folder> <the BSB pack> <the syntax database> <out.db>

README.md says where the sources come from. Sources are only ever read as text.
"""
import csv, difflib, glob, json, os, re, sqlite3, sys, unicodedata
from collections import Counter, defaultdict
import lexicon, links, strongs, tagged

TODAY = '2026-12-24'
ROLES = {'s': 1, 'v': 2, 'vc': 3, 'o': 4, 'o2': 5, 'io': 6, 'adv': 7, 'pp': 7, 'p': 8, 'aux': 9}
# chapters where Hebrew numbering runs one verse ahead; BDB mostly uses English numbers there, but not always
AHEAD = {(1, 32), (2, 22), (4, 30), (5, 13), (5, 23), (9, 21), (9, 24), (10, 19), (12, 12), (14, 2), (16, 10), (21, 5), (22, 7), (23, 9), (24, 9), (27, 6), (28, 2), (28, 12), (33, 5), (34, 2), (38, 2)}

def ro(path): return sqlite3.connect(f'file:{os.path.abspath(path)}?mode=ro&immutable=1', uri=True)
def base(s):
    m = re.match(r'([HG])0*(\d+)', s or '')
    return f'{m[1]}{int(m[2]):04d}' if m else ''

def original_words(db):
    """{verse: [(word number, strongs, gloss)]}: a word with a prefix goes by its main part."""
    parts = defaultdict(list)
    for v, n, s, g in db.execute('SELECT verse_id, word_num, strongs, gloss FROM words WHERE is_default = 1 ORDER BY verse_id, word_num, part_num'): parts[v, n].append((s, g or ''))
    out = defaultdict(list)
    for (v, n), p in parts.items():
        main = next((s for s, _ in p if s and not re.match(r'H9\d{3}', s)), p[-1][0])
        out[v].append((n, base(main), ' '.join(g for _, g in p)))
    return out

def varints(numbers):
    """Small whole numbers, a byte each up to 127. A few words are numbered below zero (Revelation 12:18 inside 13:1), so callers fold() those."""
    b = bytearray()
    for n in numbers:
        while n > 127: b.append(n & 127 | 128); n >>= 7
        b.append(n)
    return bytes(b)
def fold(n): return n * 2 if n >= 0 else -n * 2 - 1
def pack_spans(spans):
    """Three numbers a word: how far after the last one it starts, how long it is, which word it is."""
    out, at = [], 0
    for s, e, n in spans: out += (s - at, e - s, fold(n)); at = e
    return varints(out)

# matched as one word, but worth telling apart when they're counted
APART = set('no not nor neither none spirit ghost dead death upon on unto to toward towards yahweh jehovah lord'.split())
def simplest(forms):
    """The plainest way of writing it: "say" for said, saith and saying. "kindness" stays, though "kindly" is there too."""
    top = forms.most_common(1)[0][0]
    def makes(f):
        return links.SAME.get(top) == f or top in (f + 's', f + 'es', f + 'ed', f + 'd', f + 'ing', f + 'eth', f + 'th', f + 'est', f[:-1] + 'ing', f[:-1] + 'ies', f[:-1] + 'ied', f[:-1] + 'ieth', f + f[-1] + 'ed', f + f[-1] + 'ing')
    return min((f for f in forms if makes(f)), key=len, default=top)

def renderings(verses):
    """{strongs: (how often, what it's a word like, [[how it's put, how often, [other ways of writing that]], ...])}, most often first.
    "said", "saith" and "saying" count as one. links.SAYS has what the words are like: "in this way" is "way". "upon you" is
    "upon" for a word that's mostly put as words like that, and "for him" is "him" the same way."""
    found, cased = defaultdict(list), defaultdict(Counter)
    for text, spans in verses:
        for a, b, s in spans:
            t = []
            for x, y, st in links.tokens(text[a:b]):
                raw = re.sub(r"(?i)[’']s?$", '', text[a + x:a + y]); w = raw.lower()
                t.append((w, w if w in APART else st, links.SAYS.get(w, 5))); cased[s, w][raw] += 1
            if s: found[s].append(t)
    def written(s, w):
        """God and Israel keep their capitals, and so does the LORD."""
        c = cased[s, w]
        return w if c[w] > 0.2 * sum(c.values()) else c.most_common(1)[0][0]
    out = {}
    for s, all in found.items():
        like = Counter(k for t in all for k in {x[2] for x in t}); own = max(like, key=lambda k: (like[k], k), default=5)
        groups = defaultdict(Counter)
        for t in all:
            says = {x[2] for x in t}
            # "the" for a word like "spirit" is only half of what it's put as
            if not says or own == 5 and 5 not in says: continue
            t = [x for x in t if x[2] == (own if own in says and 5 not in says else max(says))]
            # "day by day" is "day"
            groups[' '.join(dict.fromkeys(x[1] for x in t))][' '.join(dict.fromkeys(x[0] for x in t))] += 1
        rows = sorted(((sum(f.values()), simplest(f), f) for f in groups.values()), key=lambda r: (-r[0], r[1]))[:10]
        up = lambda p: ' '.join(written(s, w) for w in p.split())
        out[s] = len(all), own, [[up(w), n, [up(x) for x, _ in f.most_common() if x != w]] for n, w, f in rows]
    return out

def behind(verses, written):
    """{an English word's stem: [(strongs, [(each way that English is written there, how often)])]}: a lexicon read from the English side.
    The words are the ones renderings() counts, but every one of them, and "cut off" is under "cut" and under "off"."""
    out, like = defaultdict(lambda: defaultdict(Counter)), defaultdict(Counter)
    spans = [(s, [(text[a + x:a + y], st) for x, y, st in links.tokens(text[a:b])]) for text, sp in verses for a, b, s in sp if s]
    plain = lambda w: re.sub(r"[’']s?$", '', w).lower()
    for s, t in spans: like[s].update({links.SAYS.get(plain(w), 5) for w, _ in t})
    for s, t in spans:
        own = max(like[s], key=lambda k: (like[s][k], k), default=5); says = {links.SAYS.get(plain(w), 5) for w, _ in t}
        if not says or own == 5 and 5 not in says: continue
        want = own if own in says and 5 not in says else max(says)
        for st, w in {st: plain(w) for w, st in t if links.SAYS.get(plain(w), 5) == want}.items():
            if want > 1: out[st][s][w] += 1; written[w] = st
    return {st: sorted(((s, sorted(f.items(), key=lambda x: (-x[1], x[0]))) for s, f in ss.items()), key=lambda r: (-sum(n for _, n in r[1]), r[0])) for st, ss in out.items()}

def roles(db, words):
    """{verse: [(word number, role, clause)]}. The syntax trees count words their own way, so the two are lined up by Strong's number."""
    theirs = defaultdict(dict)
    for v, pos, s, role, clause in db.execute('SELECT verse_id, word_pos, strongs, role, clause_id FROM clause_roles WHERE embedded = 0 ORDER BY verse_id, word_pos, clause_id'):
        k = base(s)
        if role in ROLES and not (pos in theirs[v] and k in ('H0871', 'H1886', 'H2050', 'H3807', 'H5375')): theirs[v][pos] = k, ROLES[role], clause
    out, found, total = {}, 0, 0
    for v, w in words.items():
        t = sorted(theirs.get(v, {}).items()); total += len(w)
        if not t: continue
        m, clauses, rows = difflib.SequenceMatcher(None, [s for _, s, _ in w], [x[0] for _, x in t], autojunk=False), {}, []
        for i, j, n in m.get_matching_blocks():
            for d in range(n):
                _, role, clause = t[j + d][1]
                rows.append((w[i + d][0], role, clauses.setdefault(clause, len(clauses) + 1)))
        if rows: out[v] = rows; found += len(rows)
    print(f'roles: {found:,} of {total:,} words')
    return out

def glossed(g):
    """The list's own short way of writing a meaning, as words: "to test/tempt: tempt" is "to test, tempt"."""
    g = {'it/s/he': 'he, she, it', '/him/herself': 'himself, herself'}.get(g.strip(), g).split(':')[0]
    return re.sub(r'\s*/\s*', ', ', g.strip(' /').replace('|', ' or '))

def named(e):
    """A person or a place the lexicon only describes ("the captain of David's host") means its name: "Joab"."""
    m = re.match(r"[A-Z][\w'’-]+(?: [A-Z][\w'’-]+)*", re.sub(r'\[\[.*?\]\]', '', e['kjv']).strip())
    return m[0] if m else ''
def root_only(e, x):
    """The lexicon has some names under the word they're made from, and only says what that means: Gath is a "wine-press"."""
    return x.get('main') and not re.search('[A-Z]', x['main']) and named(e) and re.match(r'(?:\(.*?\) )?[A-Z]|$', e['means'])

NAME = re.compile(r"[A-Z][\w'’-]+$")
def of_a_place(w): return w.endswith(('ite', 'itan'))
def nowadays(main, ways):
    """The old dictionaries' names as they're written now, going by the BSB: Absalom for Abishalom, Dan for Daniel."""
    if not NAME.match(main) or not ways or not NAME.match(ways[0][0]): return main
    now, n = re.sub('ites$', 'ite', ways[0][0]), ways[0][1]
    main = re.sub('ites$', 'ite', main)
    if now == main + 's': return main
    near = difflib.SequenceMatcher(None, main.lower().replace('-', ''), now.lower(), autojunk=False).ratio()
    return now if n >= .75 * sum(w[1] for w in ways) and near >= .6 and of_a_place(main) == of_a_place(now) else main

def lexicons(src, S, words):
    has = {v: {s for _, s, _ in w} for v, w in words.items()}
    folder = glob.glob(os.path.join(src, 'bdb', 'x', '*', 'Entries'))[0]
    pages = defaultdict(list)
    for r in csv.DictReader(open(os.path.join(folder, '..', 'bdbToStrongsMapping.csv'), encoding='utf8')): pages[base(r['strongs'])].append(r['bdb'])
    out, moved = {}, Counter()
    source = {i: open(path, encoding='utf8').read() for i in {i for ids in pages.values() for i in ids} if os.path.exists(path := os.path.join(folder, i + '.html'))}
    heads = {i: lexicon.heads(t) for i, t in source.items()}
    owner = defaultdict(set)                                             # the word each entry is headed with, vowels and all
    for s, ids in pages.items():
        for i in ids:
            if s in S and lexicon.pointed(S[s]['lemma']) in {lexicon.pointed(h) for h in heads.get(i, ())}: owner[i].add(s)
    def about(s, i):
        """The mapping gives some words their neighbours' entries too: H0430 has God, but also Yahweh and praise."""
        return s in owner[i] or not owner[i] and s in S and lexicon.letters_of(S[s]['lemma']) in {lexicon.letters_of(h) for h in heads[i]}
    for s, ids in pages.items():
        ids = [i for i in ids if i in source]
        ids = [i for i in ids if about(s, i)] or [i for i in ids if not owner[i]] or ids
        def fix(v):
            b, c = v // 10**6, v // 1000 % 1000
            if s not in has.get(v, ()) and s in has.get(v - 1, ()) and (b == 19 or (b, c) in AHEAD): moved[s] += 1; return v - 1
            return v
        got = []
        for i in ids: got.append(lexicon.bdb(source[i], fix))
        got.sort(key=lambda e: -len(re.findall(r'\{\d', json.dumps(e, ensure_ascii=False))))     # the one used most first: city, then excitement
        aramaic = s in S and S[s]['aramaic']
        got = [e for e in got if ('Aramaic' in e['lang']) == aramaic] or got[:1]
        got = [e for e in got if e['main'] or e['lines']] or got[:1]     # not "see ... above" beside a real entry
        if got: out[s] = 'bdb', got
    print(f'BDB: {len(out):,} words, {sum(moved.values()):,} verses put into English numbering')
    for line in open(os.path.join(src, 'step', 'TBESG.txt'), encoding='utf8'):
        r = line.rstrip('\n').split('\t')
        if not re.match(r'G\d{4,5}$', r[0]) or base(r[0]) in out or len(r) < 8: continue
        e = lexicon.abbott(r[7]); e.update(pos='', main=glossed(r[6]), word=r[3], translit=r[4])
        out[base(r[0])] = 'tbesg', [e]
    return out

def main(src, packs, bsb_pack, syntax, out):
    pack = lambda t: os.path.join(packs, f'bible-mobile-{t}.db')
    db = ro(pack('originals')); words = original_words(db)
    text = dict(ro(bsb_pack).execute('SELECT verse_id, text FROM verses'))
    S = {**strongs.greek(os.path.join(src, 'strongs', 'strongsgreek.xml')), **strongs.hebrew(os.path.join(src, 'strongs', 'HebrewStrong.xml'))}

    bsb, bsb_all = defaultdict(list), defaultdict(list)
    for v, a, b, n, wv, s in db.execute('SELECT verse_id, eng_start, eng_end, word_num, word_verse_id, strongs FROM bsb_words WHERE kind = 0 ORDER BY verse_id, eng_start'):
        bsb_all[v].append((a, b, base(s)))
        if n is not None and wv in (None, v): bsb[v].append((a, b, n))
    known = {'BSB': {v: (text[v], s) for v, s in bsb.items()}}
    tags = {t: tagged.tags(os.path.join(src, 'ebible', d), pack(t)) for t, d in tagged.EDITIONS.items()}
    old = links.same_word(words, tags['KJV'][0], strongs.kin(S))
    # "my", "to me", "we", "us" have a number each in Strong's, and are all under "me" in our text
    old |= dict.fromkeys(('G3450', 'G3427', 'G2249', 'G2257', 'G2254', 'G2248'), 'G3165')
    def ours(v, ss):
        here = {s for _, s, _ in words.get(v, ())}
        return [s if s in here else 'G1473' if old.get(s) == 'G3165' and 'G3165' not in here and 'G1473' in here else old.get(s, s) for s in ss]
    letters = lambda w: re.sub('ν$', '', ''.join(c for c in unicodedata.normalize('NFD', w.lower()) if c.isalpha()))
    spelled = defaultdict(dict)
    for v, n, w in db.execute("SELECT verse_id, word_num, surface FROM words WHERE is_default = 1 AND lang = 'G' ORDER BY verse_id, word_num, part_num"): spelled[v].setdefault(n, letters(w))
    # every form of "I", "we" and "you" has a number: "our", "to us", "us"
    headword = {s: letters(S[s]['lemma']) for s in 'G1473 G1691 G1698 G1700 G3165 G3427 G3450 G2248 G2249 G2254 G2257 G4771 G4571 G4671 G4675 G5209 G5210 G5213 G5216'.split()}
    def place(v, tx, sp):
        here = words.get(v, ())
        form = links.by_form([(n, spelled[v].get(n)) for n, _, _ in here], sp, headword.get) if v >= 40 * 10 ** 6 else {}
        return links.place([(n, s) for n, s, _ in here], [(a, b, ours(v, ss)) for a, b, ss in sp], tx, {n: g for n, _, g in here}, form)
    placed = {v: place(v, tx, sp) for v, (tx, sp) in tags['KJV'][0].items()}
    known['KJV'] = {v: (tags['KJV'][0][v][0], [(a, b, n) for a, b, n, _ in p if n is not None]) for v, p in placed.items()}
    L = links.Links(words, known['BSB'], known['KJV'])
    if '--score' in sys.argv: return links.score(L, known)
    times = Counter(s for w in words.values() for _, s, _ in w)
    said_of = Counter(s for p in placed.values() for s in {n: s for _, _, n, s in p if n is not None}.values())
    # Hebrew only: its numbers cover the New Testament well, but for "the", which goes with the word after it. H0853 has no English
    skipped = {s for s, n in times.items() if s.startswith('H') and said_of[s] * 4 < n} - {'H0853'}
    for v, (tx, _) in tags['KJV'][0].items():
        if v in words: placed[v] = sorted(placed[v] + [(a, b, n, next(s for k, s, _ in words[v] if k == n)) for a, b, n in L.gaps(v, tx, placed[v], skipped)], key=lambda x: x[:2])

    if os.path.exists(out): os.remove(out)
    db = sqlite3.connect(out)
    db.executescript('''
      CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE sources (source_id TEXT PRIMARY KEY, title TEXT NOT NULL, url TEXT NOT NULL, version TEXT, retrieved_at TEXT NOT NULL, license TEXT NOT NULL, license_url TEXT, attribution TEXT NOT NULL);
      CREATE TABLE links (translation TEXT NOT NULL, verse_id INTEGER NOT NULL, spans BLOB NOT NULL, PRIMARY KEY (translation, verse_id)) WITHOUT ROWID;
      CREATE TABLE elsewhere (translation TEXT NOT NULL, verse_id INTEGER NOT NULL, start INTEGER NOT NULL, end INTEGER NOT NULL, strongs TEXT NOT NULL, PRIMARY KEY (translation, verse_id, start)) WITHOUT ROWID;
      CREATE TABLE renderings (translation TEXT NOT NULL, strongs TEXT NOT NULL, total INTEGER NOT NULL, kind INTEGER NOT NULL, ways TEXT NOT NULL, PRIMARY KEY (translation, strongs)) WITHOUT ROWID;
      -- the other way round: an English word, and every word it stands for as "H3374 fear 45 fears 2;…", the one it stands for most first
      CREATE TABLE behind (translation TEXT NOT NULL, stem TEXT NOT NULL, words TEXT NOT NULL, PRIMARY KEY (translation, stem)) WITHOUT ROWID;
      CREATE TABLE written (word TEXT PRIMARY KEY, stem TEXT NOT NULL) WITHOUT ROWID;
      CREATE TABLE roles (verse_id INTEGER PRIMARY KEY, words BLOB NOT NULL);
      CREATE TABLE strongs (strongs TEXT PRIMARY KEY, lemma TEXT NOT NULL, translit TEXT NOT NULL, say TEXT NOT NULL, main TEXT NOT NULL, origin TEXT NOT NULL, means TEXT NOT NULL, kjv TEXT NOT NULL, built TEXT NOT NULL) WITHOUT ROWID;
      CREATE TABLE lexicon (strongs TEXT PRIMARY KEY, source TEXT NOT NULL, entries TEXT NOT NULL); -- with row ids: long rows leave fewer gaps that way
    ''')
    which = {v: {n: s for n, s, _ in w} for v, w in words.items()}
    said = {'BSB': [(text[v], s) for v, s in bsb_all.items()]}
    for t in tagged.EDITIONS:
        spans, said[t] = {}, []
        for v, tx in tags[t][2].items():
            if t == 'KJV':
                p = placed.get(v, []); spans[v] = links.led(tx, [(a, b, n) for a, b, n, _ in p if n is not None], links.endings(words.get(v, ())))
                db.executemany('INSERT INTO elsewhere VALUES (?,?,?,?,?)', [(t, v, a, b, s) for a, b, n, s in p if n is None and s in S])
                said[t].append((tx, [(a, b, s) for a, b, _, s in p]))
            else:
                hints = [(a, b, ours(v, ss)) for a, b, ss in tags[t][0].get(v, (None, []))[1]]
                spans[v] = L.verse(v, tx, tags=hints)
                said[t].append((tx, [(a, b, which[v][n]) for a, b, n in spans[v]]))
        db.executemany('INSERT INTO links VALUES (?,?,?)', [(t, v, pack_spans(s)) for v, s in sorted(spans.items()) if s])
        print(f'{t}: {sum(map(len, spans.values())):,} links')
    ways, written = {t: renderings(x) for t, x in said.items()}, {}
    for t, x in said.items(): db.executemany('INSERT INTO behind VALUES (?,?,?)', [(t, st, ';'.join(' '.join([s, *(f'{w} {n}' for w, n in f)]) for s, f in rows)) for st, rows in sorted(behind(x, written).items())])
    db.executemany('INSERT INTO written VALUES (?,?)', sorted(written.items()))
    # a word whose English is mostly unknown says nothing about how it's put
    for t, r in ways.items(): db.executemany('INSERT INTO renderings VALUES (?,?,?,?,?)', [(t, s, n, like, json.dumps(w, ensure_ascii=False, separators=(',', ':'))) for s, (n, like, w) in sorted(r.items()) if n * 4 >= times[s]])
    db.executemany('INSERT INTO roles VALUES (?,?)', [(v, varints(x for n, role, clause in rows for x in (fold(n), role, clause))) for v, rows in sorted(roles(ro(syntax), words).items())])

    lex = lexicons(src, S, words)
    built = defaultdict(list)
    used = {s for w in words.values() for _, s, _ in w}
    for s, e in S.items():
        for r in re.findall(r'\[\[([HG]\d{4})\]\]', e['origin']):
            if s in used and r != s: built[r].append(s)
    for s in sorted(set(S) | {k for k in lex if k in used}):
        e, x = S.get(s), lex.get(s, (None, [{}]))[1][0]
        if not e: e = dict(lemma=x.get('word', ''), translit=x.get('translit', ''), say='', origin='', means='', kjv='')
        name = x.get('main') or named(e)
        if s[0] == 'H' and root_only(e, x):
            name, x = named(e), {}                                       # the root is still what the entry says
            if lexicon.letters_of(e['lemma'].split()[0]) not in map(lexicon.letters_of, re.split(r'[^\u0590-\u05ff]+', lex[s][1][0]['head'])): del lex[s]
        if s[0] == 'H' and s in ways['BSB']:
            name = nowadays(name, ways['BSB'][s][2])
            if x.get('main'): x['main'] = name
        if e['lemma']: db.execute('INSERT INTO strongs VALUES (?,?,?,?,?,?,?,?,?)', (s, e['lemma'].translate(lexicon.MARKS), e['translit'], e['say'], name, e['origin'], e['means'], e['kjv'], ' '.join(built[s])))
    keep = ('pos', 'main', 'head', 'lines')
    db.executemany('INSERT INTO lexicon VALUES (?,?,?)', [(s, k, json.dumps([{f: e.get(f, '') for f in keep} for e in es], ensure_ascii=False, separators=(',', ':'))) for s, (k, es) in sorted(lex.items()) if s in S or s in used])
    db.executemany('INSERT INTO meta VALUES (?,?)', [('kind', 'words'), ('says', json.dumps(links.SAYS))])
    db.executemany('INSERT INTO sources VALUES (?,?,?,?,?,?,?,?)', SOURCES)
    db.commit(); db.execute('VACUUM'); db.close()
    print(f'{out}: {os.path.getsize(out):,} bytes')

CC = 'https://creativecommons.org/licenses/by/4.0/'
SOURCES = [
    ('strongs-greek', "Strong's Greek Dictionary", 'https://github.com/morphgnt/strongs-dictionary-xml', None, TODAY, 'CC0', None, "Strong's Dictionary of the Greek Testament (1890), public domain. XML by Ulrik Sandborg-Petersen."),
    ('strongs-hebrew', "Strong's Hebrew Dictionary", 'https://github.com/openscriptures/HebrewLexicon', None, TODAY, 'CC BY 4.0', CC, "Strong's Hebrew Dictionary (1890), from the Open Scriptures Hebrew Bible Project (CC BY 4.0)."),
    ('bdb-enhanced', 'Brown-Driver-Briggs Hebrew Lexicon (Enhanced)', 'https://github.com/unfoldingWord/Brown-Driver-Briggs-Enhanced', None, TODAY, 'Public Domain (BDB) + CC BY (enhancements)', 'https://github.com/unfoldingWord/Brown-Driver-Briggs-Enhanced#license', 'Brown-Driver-Briggs Lexicon of the Hebrew Bible (public domain); sense and stem enhancements CC BY, https://github.com/unfoldingWord/Brown-Driver-Briggs-Enhanced. Laid out again here, with some abbreviations spelled out and bare citations left out.'),
    ('stepbible-tbesg', 'STEPBible TBESG — Brief Greek Lexicon (extended Abbott-Smith)', 'https://github.com/STEPBible/STEPBible-Data', None, TODAY, 'CC BY 4.0', CC, 'TBESG data created by www.STEPBible.org based on work at Tyndale House Cambridge (CC BY 4.0). Laid out again here, with some abbreviations spelled out.'),
    ('macula-hebrew', 'MACULA Hebrew syntax trees', 'https://github.com/Clear-Bible/macula-hebrew', None, TODAY, 'CC BY 4.0', CC, 'MACULA Hebrew Linguistic Datasets, Clear Bible, Inc. (CC BY 4.0).'),
    ('macula-greek', 'MACULA Greek syntax trees', 'https://github.com/Clear-Bible/macula-greek', None, TODAY, 'CC BY 4.0', CC, 'MACULA Greek Linguistic Datasets, Clear Bible, Inc. (CC BY 4.0).'),
    ('ebible-strongs', "Strong's numbers in the KJV, WEB and ASV", 'https://ebible.org/', None, TODAY, 'Public Domain', None, "Strong's numbers for the King James Version, World English Bible and American Standard Version, from eBible.org."),
]
if __name__ == '__main__': main(*[a for a in sys.argv[1:] if not a.startswith('--')])
