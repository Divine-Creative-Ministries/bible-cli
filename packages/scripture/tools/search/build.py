"""Work out which verses every word points to, and write the pack that `src/find.ts` reads.

    python build.py <cache dir> <out.db>

Four things say what a verse is about, and each word's points are added up from all of them:
  the text       in the four translations, so a phrase remembered from any of them counts
  the titles     over each part of a chapter (BSB): "Jesus Walks on the Water"
  the topics     people voted verses onto, at OpenBible.info: "anxiety", "four horsemen"
  what people type   asked.jsonl: Claude Opus read every passage and wrote down how somebody who half
                 remembers it would ask for it
and a retrieval model (OpenSearch's sparse encoder) adds the words that mean the same thing.
All of it runs here, once. The phone only adds numbers up. See README.md.
"""
import json, os, re, sqlite3, sys, unicodedata, urllib.request
if __name__ == '__main__' and os.environ.get('PYTHONHASHSEED') != '0':  # so the same sources make the same file
    os.execve(sys.executable, [sys.executable, *sys.argv], {**os.environ, 'PYTHONHASHSEED': '0'})
from collections import Counter, defaultdict
import numpy as np, scipy.sparse as sp, snowballstemmer

HERE = os.path.dirname(os.path.abspath(__file__))
MOBILE = os.path.join(HERE, '../../../../apps/mobile')
PACKS = {'BSB': 'assets/packs/bible-mobile-BSB.db', 'KJV': 'packs/bible-mobile-KJV.db', 'WEB': 'packs/bible-mobile-WEB.db', 'ASV': 'packs/bible-mobile-ASV.db'}
MODEL = 'opensearch-project/opensearch-neural-sparse-encoding-doc-v3-distill'
VOTES = 'https://a.openbible.info/data/topic-votes.txt'

# How much each source counts. Set on tune.json, and checked once on blind.json (see README.md).
WEIGHT = dict(title=1.2, topic=0.8, asked=6.0, model=2.0, known=0.15)
KEEP = 40  # points kept for each verse, besides its own words and what people type for it

# ---- words ----
IRREGULAR = """be am is are was were been being|have has had having hath hast|do does did done doing doth didst doeth|go goes went gone going goeth wentest
say says said saying saith sayest saidst|speak spoke spoken spake speaketh speaking|see saw seen seeing seeth sawest|give gave given giving giveth gavest|take took taken taking taketh
make made making maketh madest|come came coming cometh camest|know knew known knowing knoweth knowest|eat ate eaten eating eateth|drink drank drunk drinking drinketh|fall fell fallen falling falleth
sow sowed sown sowing soweth|reap reaped reaping reapeth|weep wept weeping weepeth|sleep slept sleeping sleepeth|keep kept keeping keepeth|build built building buildeth|buy bought buying buyeth|bring brought bringing bringeth
think thought thinking thinketh|teach taught teaching teacheth|catch caught catching|fight fought fighting|seek sought seeking seeketh|find found finding findeth|hide hid hidden hiding hideth|throw threw thrown throwing
cast casting casteth|break broke broken brake breaking breaketh|choose chose chosen choosing chooseth|forget forgot forgotten forgetting forgetteth|forgive forgave forgiven forgiving forgiveth forgiveness
grow grew grown growing groweth|hear heard hearing heareth|hold held holding holdeth|lead led leading leadeth|leave left leaving leaveth|lie lay lain lying lieth|lose lost losing loseth|love loved loves loving loveth lovest
meet met meeting|pay paid paying payeth|rise rose risen rising riseth arise arose arisen|run ran running runneth|sell sold selling|send sent sending sendeth|shake shook shaken shaking|shine shone shining shineth
sing sang sung singing|sink sank sunk sinking|sit sat sitting sitteth|slay slew slain slaying slayeth|smite smote smitten smiting smiteth|stand stood standing standeth|steal stole stolen stealing|strike struck stricken striking
swear swore sworn sware swearing sweareth|sweep swept sweeping|swim swam swimming|tear tore torn tearing|tell told telling telleth|tread trod trodden treading treadeth|wake woke woken waking awake awoke
wear wore worn wearing weareth|win won winning|write wrote written writing|beget begat begotten|bear bore borne bare born beareth bearing|bind bound binding bindeth|bite bit bitten biting|blow blew blown blowing bloweth
burn burned burnt burning burneth|dig dug digging digged|draw drew drawn drawing draweth|drive drove driven driving drave driveth|feed fed feeding feedeth|feel felt feeling|flee fled fleeing fleeth|fly flew flown flying flieth
freeze froze frozen|kneel knelt kneeling|light lit lighting lighted|mean meant meaning|shoot shot shooting|spend spent spending|split splitting|spread spreading|bend bent bending|dream dreamed dreamt dreaming
man men guy guys dude|woman women lady ladies|horseman horsemen|child children kid kids|foot feet|tooth teeth|ox oxen|sheep|goose geese|mouse mice|brother brothers brethren|wife wives|knife knives|life lives|wolf wolves|leaf leaves|loaf loaves|thief thieves|calf calves|half halves
person people|good better best|bad worse worst|you ye thou thee|your thy thine yours|mother mom mum|father dad|heal healed healing healeth heals|wealth wealthy|worry worried worries worrying|die died dies dying dead death dieth"""
SAME = {}
for line in re.split(r'[|\n]', IRREGULAR):
    first, *rest = line.split()
    for w in (first, *rest): SAME.setdefault(w, first)
stemmer = snowballstemmer.stemmer('english')
STEM = {}
def stem(w):
    """Forms of a word share one entry: "wept", "weeping" and "weepeth" are all weep."""
    s = STEM.get(w)
    if s is None:
        b = SAME.get(w)
        if b is None and len(w) > 5 and re.search(r'[^aeiou]eth$|[^aeiou]est$', w) and w not in ('forest', 'harvest', 'honest', 'priest', 'request', 'interest', 'nazareth', 'elizabeth', 'japheth', 'ashtoreth'):
            b = w[:-3] if w[:-3] in SEEN else w[:-2] if w[:-2] in SEEN else None
        s = STEM[w] = stemmer.stemWord(SAME.get(b or w, b or w))
    return s
def plain(t):
    """The same as plainWords in find.ts."""
    t = unicodedata.normalize('NFD', t.lower())
    t = re.sub('[̀-ͯ]', '', t)
    t = re.sub(r'(\d),(?=\d{3})', r'\1', t)
    t = re.sub(r"'s\b", '', re.sub('[’‘`]', "'", t)).replace("'", '')
    return re.findall('[a-z0-9]+', t)
SEEN = set()
FORMS = defaultdict(Counter)  # stem -> the ways it's written
def tok(t):
    out = []
    for w in plain(t):
        s = stem(w); FORMS[s][w] += 1; out.append(s)
    return out

# ---- the Bible ----
def read_only(path): return sqlite3.connect(f'file:{os.path.abspath(os.path.join(MOBILE, path))}?mode=ro&immutable=1', uri=True)
TEXT = {k: {v: re.sub(r'^¶\s*', '', t) for v, t in read_only(p).execute('SELECT verse_id, text FROM verses')} for k, p in PACKS.items()}
bsb = read_only(PACKS['BSB'])
TITLES = defaultdict(list)
for v, t in bsb.execute('SELECT verse_id, text FROM headings ORDER BY verse_id, seq'):
    if not re.match('BOOK [IVX]+ ', t): TITLES[v].append(re.sub(r'\s*&#\d+;.*', '', t).strip())  # "BOOK III Psalms 73–89" is over the titles
IDS = sorted(set().union(*TEXT.values()))
AT = {v: i for i, v in enumerate(IDS)}
N = len(IDS)
PART, TITLE, now, book = [], [], '', 0
for v in IDS:  # which titled part each verse is in
    t = ' · '.join(x for x in TITLES.get(v, []) if x)
    if t or v // 10**6 != book:
        now = t; TITLE.append(now)
    book = v // 10**6; PART.append(len(TITLE) - 1)
for t in TEXT.values():
    for x in t.values(): SEEN.update(plain(x))

class Entries(dict):
    def __missing__(s, k): s[k] = len(s); return s[k]
WORD = Entries()
SIZE = 120_000
def table(cells):
    r, c, v = zip(*((WORD[w], i, x) for (w, i), x in cells.items()))
    return sp.csr_matrix((v, (r, c)), shape=(SIZE, N))

def bm25(docs, k1=1.2, b=0.5):
    """How much each word stands out in each document, before counting how rare it is."""
    length = np.array([sum(d.values()) for d in docs], float); mean = length[length > 0].mean()
    return table({(w, i): n * (k1 + 1) / (n + k1 * (1 - b + b * length[i] / mean)) for i, d in enumerate(docs) for w, n in d.items()})

def from_text():
    docs = []
    for v in IDS:  # a word all four translations have still counts once
        said = [Counter(tok(t.get(v, ''))) for t in TEXT.values()]
        docs.append(Counter({w: max(s[w] for s in said) for w in set().union(*said)}))
    return bm25(docs), docs
def from_titles(): return bm25([Counter(tok(TITLE[PART[i]])) for i in range(N)], b=0.3)
def votes(cache):
    p = os.path.join(cache, 'topic-votes.txt')
    if not os.path.exists(p): urllib.request.urlretrieve(VOTES, p)
    for line in open(p, encoding='utf8'):
        cell = line.rstrip('\n').split('\t')
        if len(cell) < 4 or not cell[3].strip().isdigit(): continue
        a, b = int(cell[1]), int(cell[2] or cell[1])
        if a in AT and b in AT: yield cell[0], AT[a], AT[b], int(cell[3])
def from_topics(cache):
    got = defaultdict(float)
    for topic, a, b, n in votes(cache):
        words = set(tok(topic))
        if n < 4 or not words or len(words) > 6 or b - a >= 60: continue
        for i in range(a, b + 1):
            for w in words: got[w, i] += n / len(words) / (b - a + 1) ** 0.7
    return table({k: x / (x + 12) for k, x in got.items()})
def well_known(cache):
    """0 to 1: how often a verse is linked to and voted for. People half remember the ones they've heard most."""
    links, liked = np.zeros(N), np.zeros(N)
    for a, b, n in read_only('packs/bible-mobile-xref.db').execute('SELECT to_verse_start, to_verse_end, votes FROM cross_refs WHERE votes > 0'):
        if a in AT and b in AT and AT[b] - AT[a] < 12: links[AT[a]:AT[b] + 1] += n / (AT[b] - AT[a] + 1) ** 0.7
    for _, a, b, n in votes(cache):
        if b - a < 12: liked[a:b + 1] += n / (b - a + 1) ** 0.7
    even = lambda x: np.log1p(x) / np.log1p(x).max()
    return (even(links) + even(liked)) / 2
def asked():
    """(first verse, last verse, the verse it's most about, what they'd type)"""
    p = os.path.join(HERE, 'asked.jsonl')
    if not os.path.exists(p): return
    for line in open(p, encoding='utf8'):
        first, last, about, words = json.loads(line)
        yield first, last, about, words
def from_asked():
    docs = [Counter() for _ in IDS]
    for first, last, about, words in asked():
        for w in set(tok(words)):
            for i in range(AT[first], AT[last] + 1): docs[i][w] += 1.0 if IDS[i] == about else 0.35
    return bm25(docs, k1=1.6, b=0.4) if any(docs) else sp.csr_matrix((SIZE, N))

def from_model(cache):
    import torch
    from huggingface_hub import hf_hub_download
    from transformers import AutoModelForMaskedLM, AutoTokenizer
    tk = AutoTokenizer.from_pretrained(MODEL)
    rare = np.zeros(tk.vocab_size, dtype=np.float32)
    for t, w in json.load(open(hf_hub_download(MODEL, 'idf.json'))).items(): rare[tk.convert_tokens_to_ids(t)] = w
    special = [tk.convert_tokens_to_ids(t) for t in tk.special_tokens_map.values()]
    best = lambda i, *order: next((TEXT[k][IDS[i]] for k in order if TEXT[k].get(IDS[i])), '')
    docs = {'titled': [(TITLE[PART[i]] + '. ' if TITLE[PART[i]] else '') + best(i, 'BSB', 'KJV') for i in range(N)], 'kjv': [best(i, 'KJV', 'BSB') for i in range(N)], 'web': [best(i, 'WEB', 'BSB', 'KJV') for i in range(N)]}
    total = None; net = None
    for name, texts in docs.items():
        p = os.path.join(cache, f'model-{name}.npz')
        if not os.path.exists(p):
            net = net or AutoModelForMaskedLM.from_pretrained(MODEL).eval().to('mps' if torch.backends.mps.is_available() else 'cpu')
            order = np.argsort([len(t) for t in texts]); out = [None] * N
            with torch.inference_mode():
                for k in range(0, N, 64):
                    some = order[k:k + 64]
                    f = tk([texts[i] for i in some], padding=True, truncation=True, max_length=256, return_tensors='pt', return_token_type_ids=False).to(net.device)
                    x = torch.max(net(**f)[0] * f['attention_mask'].unsqueeze(-1), dim=1).values
                    x = torch.log1p(torch.log1p(torch.relu(x))); x[:, special] = 0
                    for j, row in zip(some, x.float().cpu().numpy()): out[j] = sp.csr_matrix(row)
            sp.save_npz(p, sp.vstack(out).tocsr())
        m = sp.load_npz(p); total = m if total is None else total + m
    total = (total / len(docs)).tocsc()
    name = {i: t for t, i in tk.get_vocab().items()}; groups = defaultdict(list)
    for i in range(total.shape[1]):  # pieces of words are left out: names it doesn't know are in the text
        if rare[i] > 0 and total.indptr[i] != total.indptr[i + 1] and re.fullmatch('[a-z0-9]+', name.get(i, '')): groups[stem(name[i])].append(i)
    cells = {}
    for s, pieces in groups.items():
        col = None
        for i in pieces:
            FORMS[s][name[i]] += 1
            x = total[:, i] * float(rare[i]); col = x if col is None else col.maximum(x)
        col = col.tocoo()
        for i, x in zip(col.row, col.data): cells[s, int(i)] = float(x)
    return table(cells)

def gather(cache):
    A, docs = from_text()
    B, C, D, E = from_titles(), from_topics(cache), from_asked(), from_model(cache)
    seen = Counter(w for d in docs for w in d)
    count = np.zeros(SIZE)
    for w, j in WORD.items(): count[j] = seen.get(w, 0)
    rare = sp.diags(np.log(1 + (N - count + 0.5) / (count + 0.5)))
    # a word the Bible never uses is as rare as can be; how rare it is in what people type matters more
    said = np.diff(D.tocsr().indptr); rare_said = np.minimum(rare.diagonal(), np.log(1 + (N - said + 0.5) / (said + 0.5))) if D.nnz else rare.diagonal()
    return dict(text=rare @ A, title=rare @ B, topic=rare @ C, asked=sp.diags(rare_said) @ D, model=E, known=well_known(cache))

def total(g, w=WEIGHT):
    m = g['text'] + w['title'] * g['title'] + w['topic'] * g['topic'] + w['asked'] * g['asked'] + w['model'] * g['model']
    return (m @ sp.diags(1 + w['known'] * g['known'])).tocsr()

# Words about searching, not about the verse: ABOUT_SEARCHING in find.ts.
NOISE = {'verse', 'verses', 'bible', 'scripture', 'scriptures', 'passage', 'passages', 'chapter', 'chapters', 'quote', 'quotes'}

def pruned(m, always, keep=KEEP):
    """Each verse keeps what it's most about, and everything in `always`."""
    m, always = m.tocsc().copy(), always.tocsc()
    for i in range(N):
        a, b = m.indptr[i], m.indptr[i + 1]
        if b - a <= keep: continue
        d = m.data[a:b]; low = d < np.partition(d, -keep)[-keep]
        d[low & ~np.isin(m.indices[a:b], always.indices[always.indptr[i]:always.indptr[i + 1]])] = 0
    m.eliminate_zeros()
    return m.tocsr()

def write(out, m):
    m = m.tocsr(); m.sort_indices()
    # 255 is the strongest 1 in 2,000 points
    top = np.quantile(m.data, 0.9995); step = top / 255
    if os.path.exists(out): os.remove(out)
    db = sqlite3.connect(out)
    db.executescript('''PRAGMA page_size = 4096; PRAGMA journal_mode = OFF;
      CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE sources (source_id TEXT PRIMARY KEY, title TEXT NOT NULL, url TEXT NOT NULL, version TEXT, retrieved_at TEXT NOT NULL, license TEXT NOT NULL, license_url TEXT, attribution TEXT NOT NULL);
      CREATE TABLE lists (name TEXT PRIMARY KEY, data BLOB NOT NULL);
      CREATE TABLE points (word INTEGER PRIMARY KEY, at BLOB NOT NULL, strength BLOB NOT NULL);''')
    lines, n = [], 0
    for w, j in WORD.items():
        a, b = m.indptr[j], m.indptr[j + 1]
        forms = [f for f in FORMS[w] if f not in NOISE]
        by = np.clip(np.round(m.data[a:b] / step), 0, 255).astype(np.uint8); on = by > 0
        if not forms or not on.any(): continue
        at = m.indices[a:b][on].astype('<u2'); n += len(at)
        db.execute('INSERT INTO points VALUES (?,?,?)', (len(lines), at.tobytes(), by[on].tobytes()))
        lines.append(' '.join(sorted(forms)))
    db.executemany('INSERT INTO lists VALUES (?,?)', [('words', '\n'.join(lines)), ('verses', np.array(IDS, '<u4').tobytes()), ('parts', np.array(PART, '<u2').tobytes()), ('titles', '\n'.join(TITLE))])
    db.executemany('INSERT INTO meta VALUES (?,?)', [('kind', 'search'), ('points', str(n))])
    day = '2026-12-24'  # when the votes and the model were fetched
    db.executemany('INSERT INTO sources VALUES (?,?,?,?,?,?,?,?)', [
        ('openbible-topics', 'OpenBible.info Topical Bible', 'https://www.openbible.info/topics/', None, day, 'CC BY', 'https://creativecommons.org/licenses/by/4.0/', 'Topic votes from OpenBible.info (CC BY), used to find verses by what they are about.'),
        ('opensearch-sparse', 'OpenSearch neural sparse encoder (doc v3 distill)', f'https://huggingface.co/{MODEL}', None, day, 'Apache 2.0', 'https://www.apache.org/licenses/LICENSE-2.0', 'Used once, ahead of time, to find words that mean the same thing. It is not in the app.')])
    db.commit(); db.execute('VACUUM'); db.close()
    print(f'{len(lines)} words, {n / 1e6:.2f}M points, {os.path.getsize(out) / 1e6:.1f} MB')

if __name__ == '__main__':
    cache, out = sys.argv[1:3]
    os.makedirs(cache, exist_ok=True)
    g = gather(cache)
    write(out, pruned(total(g), g['text'] + g['asked']))
