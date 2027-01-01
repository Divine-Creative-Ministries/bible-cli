"""
Makes packages/scripture/lines/*.json: where each publisher starts a paragraph, or
a line of a poem or a list, in the Berean, the World English and the American
Standard. See README.md beside this file.

    python3 -I make.py <a folder with bsb, web and asv, each version's USFM files unzipped>

Places are counted in the text as the app shows it (src/printed.ts), so it reads the
app's packs too, and prints the lines it couldn't find there.
"""
import collections
import difflib
import glob
import os
import re
import sqlite3
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
TO = os.path.join(HERE, '..', '..', 'lines')
PACKS = os.path.join(HERE, '..', '..', '..', '..', 'apps', 'mobile')
VERSIONS = {'BSB': 'assets/packs', 'WEB': 'packs', 'ASV': 'packs'}

# lines that aren't the Bible's own words: headings, who's speaking, the letters over the stanzas of Psalm 119
ASIDE = re.compile(r'^\\(?:id|ide|h|toc\d|mt\d?|ms\d?|s\d?|r|qa|qc|sts|rem|cl|cp|cd|mr|sr|sp|is\d?|ip|periph|d(?= (?:\\w )?[A-Z]+(?:\|[^\\\n]*\\w\*)? *$))\b.*$', re.M)
BESIDE = re.compile(r'\\(f|x) [+-] .*?\\\1\*', re.S)
# How the page draws each kind of line: a paragraph, a line of poetry, or one set further in. The entries of a list
# ("\li1", and "\li2" for what hangs from one) stand as close as a poem's lines. "\qr" is what a psalm answers with,
# and "\b" the space between stanzas, or between two parts of a list.
KINDS = {'p': 'p', 'm': 'p', 'mi': 'p', 'nb': 'p', 'pi1': 'p', 'pc': 'p', 'd': 'p', 'li1': 'q1', 'lf': 'p', 'li2': 'q2', 'q1': 'q1', 'q2': 'q2', 'q3': 'q2', 'qr': 'q2', 'b': '+'}
MARK = re.compile(r'(\\c \d+|\\v \d+(?:-\d+)?|^\\(?:' + '|'.join(sorted(KINDS, key=len, reverse=True)) + r')(?![a-z0-9]))', re.M)
# what src/printed.ts leaves out, and the one line it moves
LEFT_IN = re.compile(r'^¶\s*|\s+(?:i1?|c [\u0590-\u05ff] [A-Z]+\.)(?=\s|$)')
NOT_A_TITLE, CLOSING = 19119000, (35003000, 35003019)

lost = collections.Counter()


def pack(version):
    path = os.path.join(PACKS, VERSIONS[version], f'bible-mobile-{version}.db')
    db = sqlite3.connect(f'file:{path}?mode=ro', uri=True)
    text = {v: LEFT_IN.sub('', t) for v, t in db.execute('SELECT verse_id, text FROM verses')}
    if version == 'WEB':
        text.pop(NOT_A_TITLE, None)
    if version == 'ASV' and CLOSING[0] in text:
        text[CLOSING[1]] += ' ' + text.pop(CLOSING[0])
    return text, {code: n for n, code in db.execute('SELECT book_num, usfm_code FROM books')}


def said(text):
    """Words without their markup."""
    text = re.sub(r'\\\+?w ([^|\\]*)(?:\|[^\\]*)?\\\+?w\*', r'\1', text)
    text = re.sub(r'\\ref ([^|\\]*)\|[^\\]*\\ref\*', r'\1', text)
    return re.sub(r'\\\+?[a-z]+\d*(?:\*| ?)', '', text)


def words(text):
    """Each word, and where it is."""
    return [(re.sub(r"[^\w]", '', m[0]).lower(), m.start()) for m in re.finditer(r"\w[\w’'-]*", text)]


def read(version, folder):
    """Each verse's words as the publisher has them, and before which of its words a line starts."""
    text, books = pack(version)
    theirs, starts = collections.defaultdict(str), collections.defaultdict(list)
    for path in sorted(glob.glob(os.path.join(folder, version.lower(), '*.usfm'))):
        with open(path, encoding='utf-8-sig') as f:
            usfm = f.read()
        code = re.search(r'\\id (\w+)', usfm)[1]
        if code not in books:
            continue
        chapter, verse, kinds, title = 0, None, [], False
        for bit in MARK.split(BESIDE.sub('', ASIDE.sub('', usfm))):
            if bit.startswith('\\c '):
                chapter, verse, kinds, title = int(bit[3:]), None, [], False
            elif m := re.match(r'\\v (\d+)', bit):
                verse, title = int(m[1]), False
            elif bit[1:] in KINDS and bit.startswith('\\'):
                kinds.append(bit[1:])
                title = bit == '\\d'
            elif words(said(bit)):
                # a psalm's title is a verse of its own in the packs, except in the Berean, where it's in the first
                if verse is None and not (title and version != 'BSB'):
                    continue
                at = (books[code] * 1000 + chapter) * 1000 + (verse or 0)
                if kinds:
                    starts[at].append((len(words(theirs[at])), kinds))
                    kinds = []
                theirs[at] += said(bit)
    return text, theirs, starts


def place(text, theirs, n):
    """Where their word number n is in our text. None when the two differ just there."""
    ours, own = words(text), words(theirs)
    if [w for w, _ in ours] != [w for w, _ in own]:
        same = difflib.SequenceMatcher(None, [w for w, _ in own], [w for w, _ in ours], autojunk=False).get_matching_blocks()
        n = next((b + n - a for a, b, size in same if a <= n < a + size), None)
        if n is None:
            return None
    at = ours[n][1]
    # what opens goes with the word after it
    while at and text[at - 1] in '“‘([':
        at -= 1
    return at


def main(folder):
    os.makedirs(TO, exist_ok=True)
    for old in glob.glob(os.path.join(TO, '*.json')):
        os.remove(old)
    for version in VERSIONS:
        text, theirs, starts = read(version, folder)
        books, count = collections.defaultdict(dict), collections.Counter()
        for verse in sorted(text):
            if verse not in theirs:
                lost[f'{version} {verse}: not in their file'] += 1
            here = {}
            for n, kinds in starts.get(verse, []):
                at = 0 if n == 0 else place(text[verse], theirs[verse], n)
                if at is None:
                    lost[f'{version} {verse}: a line that starts with words we don’t have'] += 1
                    continue
                drawn = [KINDS[k] for k in kinds]
                kind = next((k for k in reversed(drawn) if k != '+'), None)
                if not kind:
                    # only a space, so what follows goes on as it was
                    lost[f'{version} {verse}: a space and nothing else'] += 1
                    continue
                here[at] = ('+' if '+' in drawn and kind != 'p' else '') + kind
            if here:
                books[verse // 1000000][verse] = ' '.join(f'{at}{kind}' for at, kind in sorted(here.items()))
                count.update(here.values())
        for n in range(1, 67):
            with open(os.path.join(TO, f'book-{n:02}-{version.lower()}.json'), 'w', encoding='utf-8') as f:
                # a verse to a line, so a change shows
                f.write('{\n' + ',\n'.join(f'"{v}":"{marks}"' for v, marks in books[n].items()) + '\n}\n')
        print(version, dict(count.most_common()), 'in', sum(len(b) for b in books.values()), 'verses')
    for what, n in sorted(lost.items()):
        print(n, what)


if __name__ == '__main__':
    main(sys.argv[1])
