"""Where a new alignment and the verse times we have don't agree, listen for the pause: a reader takes one before a verse.

usage: settle.py <align output dir> <hays or david>
Changes packages/scripture/timings/<voice>.json, and only where the new time has clearly more quiet right before it.
"""
import json, os, re, subprocess, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np

FROM, VOICE = sys.argv[1:3]
here = os.path.dirname(os.path.abspath(__file__))
PATH = os.path.join(here, '../../../../packages/scripture/timings', f'{VOICE}.json')
align = open(os.path.join(here, 'align.py')).read()
CODES = re.search(r"^CODES = '([^']+)'", align, re.M)[1].split()
NAME = {'hays': 'BSB_{:02d}_{}_{:03d}_H.mp3', 'david': 'KJV_{:02d}_{}_{:03d}.mp3'}[VOICE]
APART = 0.25  # seconds. Nobody sees less than that
CLEARLY = 0.15

def read(cell):
    """How long it runs, and when each verse starts, in tenths of a second."""
    dur, *steps = cell.split()
    t, at = 0, {}
    for v, s in enumerate(steps, 1):
        if s == '-': at[v] = None
        else: t += int(s); at[v] = t
    return int(dur), at

def write(dur, at):
    last, out = 0, [str(dur)]
    for t in at.values():
        out.append('-' if t is None else str(t - last))
        if t is not None: last = t
    return ' '.join(out)

def sound(book, ch):
    url = f'https://audio.biblecli.org/{VOICE}/' + NAME.format(book, CODES[book - 1], ch)
    with urllib.request.urlopen(urllib.request.Request(url, headers={'user-agent': 'align'}), timeout=60) as r: data = r.read()
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', '-', '-ac', '1', '-ar', '16000', '-f', 'f32le', '-'], input=data, capture_output=True, check=True).stdout
    x = np.frombuffer(raw, dtype=np.float32)
    n = len(x) // 160
    return 20 * np.log10(np.sqrt((x[:n * 160].reshape(n, 160) ** 2).mean(1)) + 1e-6)  # how loud, every 10 ms

def pause(quiet, t):
    """The longest quiet that ends within 0.2 s of t."""
    best = 0
    for stop in range(max(1, int(t * 100) - 20), min(len(quiet) - 1, int(t * 100) + 20)):
        if quiet[stop - 1] and not quiet[stop]:
            k = stop
            while k > 0 and (quiet[k - 1] or (k > 1 and quiet[k - 2])): k -= 1
            best = max(best, stop - k)
    return best / 100

def chapter(job):
    (book, ch), verses = job
    loud = sound(book, ch)
    quiet = loud < np.percentile(loud, 80) - 26
    return [(book, ch, v, new, pause(quiet, new) - pause(quiet, old)) for v, old, new in verses]

times = json.load(open(PATH))
todo = {}
for book in times:
    for ch, cell in enumerate(times[book], 1):
        _, at = read(cell)
        for v, words in json.load(open(os.path.join(FROM, f'{int(book):02d}_{ch:03d}.json')))['words']:
            if at.get(v) is not None and abs(words[0] - at[v] / 10) > APART: todo.setdefault((int(book), ch), []).append((v, at[v] / 10, words[0]))
moved = kept = unclear = 0
with ThreadPoolExecutor(6) as pool:
    for book, ch, v, new, more in (r for rs in pool.map(chapter, sorted(todo.items())) for r in rs):
        if more <= CLEARLY:
            kept, unclear = kept + (more < -CLEARLY), unclear + (more >= -CLEARLY)
            continue
        dur, at = read(times[str(book)][ch - 1])
        to = round(new * 10)
        before = max((t for w, t in at.items() if w < v and t is not None), default=0)
        after = min((t for w, t in at.items() if w > v and t is not None), default=dur)
        if not before <= to < after:
            print(f'left alone, it would be out of order: {book} {ch}:{v}')
            continue
        at[v] = to
        times[str(book)][ch - 1] = write(dur, at)
        moved += 1
with open(PATH, 'w') as f: f.write(json.dumps(times, separators=(',', ':'), ensure_ascii=False).replace('],', '],\n') + '\n')
print(f'{moved} verses moved. {kept} were right already, and {unclear} have no clear pause either way, so they stay')
