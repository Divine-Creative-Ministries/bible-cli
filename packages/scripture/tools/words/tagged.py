"""The KJV, WEB and ASV as eBible.org tags them: which Strong's number each English word has.

The KJV's tags are careful, and take whole phrases ("he gave", "the world"). The other two were
tagged by a machine, and are often wrong about small words, so links.py only takes them as a hint.
"""
import os, re, sqlite3

EDITIONS = {'KJV': 'kjv', 'WEB': 'web', 'ASV': 'asv'}
USFM = ('GEN EXO LEV NUM DEU JOS JDG RUT 1SA 2SA 1KI 2KI 1CH 2CH EZR NEH EST JOB PSA PRO ECC SNG ISA JER LAM EZK DAN HOS JOL AMO OBA '
        'JON MIC NAM HAB ZEP HAG ZEC MAL MAT MRK LUK JHN ACT ROM 1CO 2CO GAL EPH PHP COL 1TH 2TH 1TI 2TI TIT PHM HEB JAS 1PE 2PE 1JN 2JN 3JN JUD REV').split()
BOOK = {b: i + 1 for i, b in enumerate(USFM)}

NOTE = re.compile(r'\\(f|x|fe|ef)\b.*?\\\1\*', re.S)
WORD = re.compile(r'\\\+?w ([^|\\]*)\|([^\\]*)\\\+?w\*')
STRONG = re.compile(r'strong="([^"]*)"')
SKIP = re.compile(r'^\\(id|ide|h\d?|toc\d?|toca\d?|mt\d?|mte\d?|ms\d?|mr|s\d?|sr|r|cl|cp|cd|rem|sts|imt\d?|is\d?|ip|io\d?)\b')

def verses(folder):
    """{verse id: [(text, [strongs])]}, in reading order. A psalm's title is verse 0."""
    out = {}
    for name in sorted(os.listdir(folder)):
        if not name.endswith('.usfm'): continue
        book = BOOK.get(re.search(r'\\id (\w+)', open(os.path.join(folder, name), encoding='utf-8-sig').read(200)).group(1))
        if not book: continue
        chapter, at = 0, None
        for line in NOTE.sub('', open(os.path.join(folder, name), encoding='utf-8-sig').read()).split('\n'):
            line = line.strip()
            if SKIP.match(line): continue
            if m := re.match(r'\\c (\d+)', line):
                chapter, at = int(m.group(1)), None
                continue
            if line.startswith('\\d'): at = book * 10**6 + chapter * 1000
            for part in re.split(r'(\\v \d+[-\d]*\s?)', line):
                if m := re.match(r'\\v (\d+)', part):
                    at = book * 10**6 + chapter * 1000 + int(m.group(1))
                elif at is not None and part.strip():
                    out.setdefault(at, []).extend(pieces(part + ' '))
    return out

def pieces(s):
    i = 0
    for m in WORD.finditer(s):
        yield plain(s[i:m.start()]), []
        n = STRONG.search(m.group(2))
        yield m.group(1), [f'{x[0]}{int(re.sub("[^0-9]", "", x)):04d}' for x in re.split(r'[ ,]+', n.group(1)) if re.search(r'^[HG]\d', x)] if n else []
        i = m.end()
    yield plain(s[i:]), []
def plain(s): return re.sub(r'\\[+a-z0-9]+\*?', ' ', s).replace('~', ' ')

def tags(folder, pack):
    """{verse id: (its text in our pack, [(start, end, [strongs])])}, with every tag put where it is in our text."""
    text = dict(sqlite3.connect(f'file:{os.path.abspath(pack)}?mode=ro&immutable=1', uri=True).execute('SELECT verse_id, text FROM verses'))
    out, lost = {}, []
    for v, parts in verses(folder).items():
        if v not in text: continue
        ours = [i for i, ch in enumerate(text[v]) if ch.isalnum()]
        said, spans = '', []
        for t, s in parts:
            a = len(said); said += ''.join(ch for ch in t if ch.isalnum())
            if s and len(said) > a: spans.append((a, len(said), s))
        if said != ''.join(text[v][i] for i in ours):
            lost.append(v); continue
        out[v] = text[v], [(ours[a], ours[b - 1] + 1, s) for a, b, s in spans]
    return out, lost, text
