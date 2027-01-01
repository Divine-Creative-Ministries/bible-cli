"""Find when each verse, and each word of it, is said in a narrated chapter, by aligning its text to the audio.

usage: align.py <bible.db> <mp3 dir, or a voice: hays, david> <out dir> [book:chapter ...]
Writes <out>/<BB>_<CCC>.json = {"dur": s, "starts": [[verse, start, score], ...], "words": [[verse, [start, ...]], ...]}
A voice's chapters are fetched one after the other, and none of them is kept.
The words are the ones tokens() makes, and Words.pieces in watch/App/Bible.swift has to make the same.
"""
import json, os, re, sqlite3, subprocess, sys, tempfile, time, unicodedata, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np, torch, torchaudio
from num2words import num2words

DB, MP3, OUT = sys.argv[1:4]
WANT = [tuple(map(int, a.split(':'))) for a in sys.argv[4:]]
dev = 'mps' if torch.backends.mps.is_available() else 'cpu'
bundle = torchaudio.pipelines.MMS_FA
model = bundle.get_model(with_star=False).to(dev).half().eval()
LABELS = bundle.get_labels(star=None)
DICT = {c: i for i, c in enumerate(LABELS)}
STAR = len(LABELS)
SR = 16000
HOP = 320  # samples per frame

def words(text):
    t = text.lower()
    t = t.replace('’', "'").replace('‘', "'")
    t = re.sub(r'(\d+),(\d{3})', r'\1\2', t)
    t = re.sub(r'\d+', lambda m: ' ' + num2words(int(m.group())) + ' ', t)
    t = unicodedata.normalize('NFKD', t)
    t = ''.join(c for c in t if not unicodedata.combining(c))
    out = []
    for w in re.split(r"[^a-z']+", t):
        w = w.strip("'")
        w = ''.join(c for c in w if c in DICT and c not in '-')
        if w: out.append(w)
    return out

def verse(text):
    """The King James's own mark for a new paragraph isn't one of its words."""
    return re.sub(r'^¶\s*', '', text)

def tokens(text):
    """What's between the spaces. A dash ends one, even with no space after it."""
    return re.findall(r'[^\s—]*—+|[^\s—]+', text)

def load(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return torch.from_numpy(np.frombuffer(raw, dtype=np.float32).copy())

@torch.inference_mode()
def emissions(wav):
    # 30 s windows with 2 s of context each side, so no word is cut
    win, ctx = 30 * SR, 2 * SR
    chunks = []
    n = wav.numel()
    for s in range(0, n, win):
        a, b = max(0, s - ctx), min(n, s + win + ctx)
        x = wav[a:b]
        pad = (win + 2 * ctx) - x.numel()
        x = torch.nn.functional.pad(x, (0, pad))
        chunks.append((s, a, x, min(n, s + win) - s))
    outs = []
    for i in range(0, len(chunks), 4):
        batch = torch.stack([c[2] for c in chunks[i:i + 4]]).to(dev)
        em = torch.log_softmax(model(batch.half())[0].float(), -1).cpu()
        for (s, a, _, keep), e in zip(chunks[i:i + 4], em):
            f0 = (s - a) // HOP
            outs.append(e[f0:f0 + max(1, keep // HOP)])
    return torch.cat(outs)

def chapter(con, path, book, ch):
    lo = book * 1_000_000 + ch * 1000
    rows = [(vid, verse(text)) for vid, text in con.execute('SELECT verse_id, text FROM verses WHERE verse_id BETWEEN ? AND ? ORDER BY verse_id', (lo, lo + 999))]
    wav = load(path)
    em = emissions(wav)
    # a star column soaks up anything that isn't in the text: "John, chapter one", a heading
    em = torch.cat([em, torch.full((em.shape[0], 1), 0.0)], 1)
    em[:, STAR] = em[:, :STAR].max(1).values - 1.2
    toks, owner, word = [STAR], [None], [0]
    n = 0
    for vid, text in rows:
        for w in words(text):
            n += 1
            for c in w:
                toks.append(DICT[c]); owner.append(vid % 1000); word.append(n)
        toks.append(STAR); owner.append(None); word.append(0)
    path_, scores = torchaudio.functional.forced_align(em.unsqueeze(0), torch.tensor([toks], dtype=torch.int32), blank=0)
    spans = torchaudio.functional.merge_tokens(path_[0], scores[0].exp())
    assert len(spans) == len(toks), (len(spans), len(toks))
    said = {}  # verse -> [[start, end, [scores]] per word]
    last = None
    for sp, v, w in zip(spans, owner, word):
        if v is None: continue
        if w != last: said.setdefault(v, []).append([sp.start, sp.end, []]); last = w
        said[v][-1][1] = sp.end; said[v][-1][2].append(sp.score)
    out, every = [], []
    shown = {vid % 1000: tokens(text) for vid, text in rows}
    for i, (v, ws) in enumerate(said.items()):
        k = 0
        # A spoken title or heading can borrow a verse's first short words. They sit apart from the
        # rest, with a pause after them, so step past any that do.
        while k < min(4, len(ws) - 1):
            gap = (ws[k + 1][0] - ws[k][1]) * HOP / SR
            sure = float(np.mean(ws[k][2]))
            if gap > (0.9 if i == 0 else 1.6) or (sure < 0.6 and gap > 0.4): k += 1
            else: break
        j = max((x for x in range(k + 1)), default=0)
        out.append([v, round(ws[j][0] * HOP / SR, 2), round(float(np.mean([x for w in ws[k:] for x in w[2]])), 3)])
        # what's on the page can be said as several words ("120"), or as none (a dash by itself, which goes with the next)
        starts, n = [], 0
        for t in shown[v]:
            starts.append(max(ws[min(n, len(ws) - 1)][0], ws[j][0]))
            n += len(words(t))
        assert n == len(ws), (v, n, len(ws))
        every.append([v, [round(s * HOP / SR, 2) for s in starts]])
    return {'dur': round(wav.numel() / SR, 2), 'starts': out, 'words': every}

con = sqlite3.connect(f'file:{DB}?mode=ro&immutable=1', uri=True)
CODES = 'Gen Exo Lev Num Deu Jos Jdg Rut 1Sa 2Sa 1Ki 2Ki 1Ch 2Ch Ezr Neh Est Job Psa Pro Ecc Sng Isa Jer Lam Ezk Dan Hos Jol Amo Oba Jon Mic Nam Hab Zep Hag Zec Mal Mat Mrk Luk Jhn Act Rom 1Co 2Co Gal Eph Php Col 1Th 2Th 1Ti 2Ti Tts Phm Heb Jas 1Pe 2Pe 1Jn 2Jn 3Jn Jud Rev'.split()
NAMES = {'hays': 'BSB_{:02d}_{}_{:03d}_H.mp3', 'david': 'KJV_{:02d}_{}_{:03d}.mp3'}
files = {}
if MP3 in NAMES:
    for (at,) in con.execute('SELECT DISTINCT verse_id / 1000 FROM verses'):
        b, c = divmod(at, 1000)
        files[(b, c)] = f'https://audio.biblecli.org/{MP3}/' + NAMES[MP3].format(b, CODES[b - 1], c)
else:
    for f in os.listdir(MP3):
        m = re.match(r'[A-Z]+_(\d+)_\w+?_(\d+)(?:_\w)?\.mp3$', f)
        if m: files[(int(m[1]), int(m[2]))] = os.path.join(MP3, f)
os.makedirs(OUT, exist_ok=True)
todo = [(at, f) for at, f in sorted(files.items()) if (at in WANT if WANT else not os.path.exists(os.path.join(OUT, '%02d_%03d.json' % at)))]

def here(todo):
    """Each chapter as a file on this computer, with the next few on their way."""
    if MP3 not in NAMES:
        yield from todo
        return
    with tempfile.TemporaryDirectory() as tmp, ThreadPoolExecutor(6) as pool:
        def fetch(url):
            to = os.path.join(tmp, url.rsplit('/', 1)[1])
            for again in range(4):
                try:
                    with urllib.request.urlopen(urllib.request.Request(url, headers={'user-agent': 'align'}), timeout=60) as r, open(to, 'wb') as f: f.write(r.read())
                    return to
                except OSError:
                    if again == 3: raise
                    time.sleep(3 * (again + 1))
        coming = []
        for at, url in todo + [(None, None)] * 8:
            coming.append((at, url and pool.submit(fetch, url)))
            if len(coming) > 8:
                at, got = coming.pop(0)
                if not at: continue
                f = got.result()
                yield at, f
                os.remove(f)

t0 = time.time(); audio = 0
for (b, c), f in here(todo):
    out = os.path.join(OUT, f'{b:02d}_{c:03d}.json')
    try:
        r = chapter(con, f, b, c)
    except Exception as e:
        print('FAIL', b, c, repr(e)[:200], flush=True); continue
    json.dump(r, open(out, 'w'))
    audio += r['dur']
    low = min((x[2] for x in r['starts']), default=0)
    print(f'{b}:{c} {r["dur"]:.0f}s verses={len(r["starts"])} worst={low:.2f} speed={audio / (time.time() - t0):.0f}x', flush=True)
