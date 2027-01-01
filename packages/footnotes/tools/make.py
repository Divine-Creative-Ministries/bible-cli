"""
Makes packages/footnotes/data/*.json: the notes the translators of each version
put under their own page. See README.md beside this folder.

    python3 -I make.py <a folder with bsb, web, kjv and asv, each version's USFM files unzipped>

It reads the text in the app's packs too, so a note never lands on a verse the
app hasn't got, and prints whatever it couldn't make out.
"""
import collections
import glob
import json
import os
import re
import sqlite3
import sys

FROM = sys.argv[1]
HERE = os.path.dirname(os.path.abspath(__file__))
TO = os.path.join(HERE, '..', 'data')
PACKS = os.path.join(HERE, '..', '..', '..', 'apps', 'mobile')
VERSIONS = {'BSB': 'assets/packs', 'KJV': 'packs', 'WEB': 'packs', 'ASV': 'packs'}

# the American Standard's notes name a book by three letters
SHORT = {'Mat': 'Matthew', 'Mrk': 'Mark', 'Luk': 'Luke', 'luk': 'Luke', 'Jhn': 'John'}
# a line that isn't the Bible's own words
ASIDE = re.compile(r'^\\(?:id|ide|h|toc\d|mt\d?|ms\d?|s\d?|r|qa|sts|rem|cl|cp|cd|mr|sr|is\d?|ip|periph)\b.*$', re.M)
NOTE = re.compile(r'\\f [+-] (.*?)\\f\*', re.S)
# what a phrase stops at, going back from its last word
STOP = re.compile(r'[,.;:?!—()“‘]')
LONGEST = 4

# the one note of the King James where several ran together
JUMBLED = {'1ch 11:11 he lift…: from whom he…: Heb. slain': ('he lift…', 'from {13011011|1 Chronicles 11:11}')}

lost = collections.Counter()


def pack(version):
    path = os.path.join(PACKS, VERSIONS[version], f'bible-mobile-{version}.db')
    db = sqlite3.connect(f'file:{path}?mode=ro', uri=True)
    return dict(db.execute('SELECT verse_id, text FROM verses')), {code: (n, name) for n, code, name in db.execute('SELECT book_num, usfm_code, name FROM books')}


def said(text):
    """Words without their markup."""
    text = re.sub(r'\\\+?w ([^|\\]*)(?:\|[^\\]*)?\\\+?w\*', r'\1', text)
    # the divine name, which the page has in capitals
    text = re.sub(r'\\\+?nd (.*?)\\\+?nd\*', lambda m: m[1].upper(), text)
    text = re.sub(r'\\ref ([^|\\]*)\|[^\\]*\\ref\*', r'\1', text)
    # a mark that opens takes the space after it along, and one that closes doesn't
    text = re.sub(r'\\\+?[a-z]+\d*(?:\*| ?)', '', text.replace('¶', ''))
    return re.sub(r'\s+', ' ', re.sub(r' ?— ?', '—', text))


class Book:
    def __init__(self, books):
        self.code = {code: n for code, (n, _) in books.items()}
        self.name = {name: n for n, name in books.values()} | {'Psalms': 19} | {short: next(n for n, name in books.values() if name == full) for short, full in SHORT.items()}
        self.full = {n: name for n, name in books.values()}
        names = '|'.join(sorted(self.name, key=len, reverse=True))
        self.plain = re.compile(rf'(?<![\w|])({names}) (\d+):(\d+)(?:[–-](?:(\d+):)?(\d+))?(?!\d)')

    def passage(self, address):
        """"2CO 4:6" or "PSA 9:1-10:3": its first and last verse, as our links have them."""
        # a book of one chapter goes without its number
        address = re.sub(r'^(OBA|PHM|2JN|3JN|JUD) (?=\d+(?:[-–]\d+)?$)', r'\1 1:', address.strip())
        m = re.fullmatch(r'(\w{3}) (\d+):(\d+)[a-z]?(?:[-–](?:(\d+):)?(\d+)[a-z]?)?', address)
        if not m or m[1] not in self.code:
            return None
        at = lambda c, v: (self.code[m[1]] * 1000 + int(c)) * 1000 + int(v)  # noqa: E731
        first = at(m[2], m[3])
        return f'{first}-{at(m[4] or m[2], m[5])}' if m[5] else str(first)

    def link(self, m):
        n = self.name[m[1]]
        at = lambda c, v: (n * 1000 + int(c)) * 1000 + int(v)  # noqa: E731
        first = at(m[2], m[3])
        to = f'{first}-{at(m[4] or m[2], m[5])}' if m[5] else str(first)
        return f'{{{to}|{m[0].replace(m[1], self.full[n] if m[1] in SHORT else m[1], 1)}}}'

    def words(self, note):
        """A note's own words: _..._ is another way to put it, and {47004006|...} a passage to read."""
        note = re.sub(r'\\fr .*?(?=\\f[a-z]+ )', '', note, count=1, flags=re.S)
        out, slant = [], False
        for bit in re.split(r'(\\ref [^\\]*\\ref\*|\\fv [^\\]*\\fv\*|\\f(?:t|qa|q|l|k|p) ?)', note):
            if bit.startswith('\\ref'):
                name, _, to = bit[5:-5].partition('|')
                passage = self.passage(to)
                if not passage:
                    lost[f'a link: {to}'] += 1
                out.append((False, f'{{{passage}|{name}}}' if passage else name))
            elif bit.startswith('\\fv'):
                out.append((False, bit[4:-4].strip() + ' '))
            elif re.match(r'\\f(?:t|qa|q|l|k|p) ?$', bit):
                slant = bit.strip() in ('\\fqa', '\\fq')
            elif bit:
                out.append((slant, said(bit)))
        text, last = '', False
        for slant, words in out:
            words = words.replace('_', ' ')
            # some of theirs run the one into the other: "Sheminithis probably"
            if slant != last and re.search(r'[\w}_]$', text) and re.match(r'[\w{]', words):
                text += ' '
            last = slant
            if not slant:
                # a verse named in so many words is a link as well
                text += words if words.startswith('{') else self.plain.sub(self.link, words)
                continue
            before, core, after = re.fullmatch(r'(\s*)(.*?)(\s*)', words, re.S).groups()
            text += f'{before}_{core}_{after}' if core else words
        text = re.sub(r'__', '', re.sub(r'\s+', ' ', text)).strip()
        return re.sub(r' ([,.;:?])', r'\1', text)


def has(text, words):
    """Whether a text has these words in it, one after another."""
    return f" {re.sub(r'[^a-z]+', ' ', words.lower()).strip()} " in f" {re.sub(r'[^a-z]+', ' ', text.lower())} " if words else True


def upper(text):
    return re.sub(r'^([_“]?)([a-z])', lambda m: m[1] + m[2].upper(), text)


def phrase(before):
    """The last few words before a note, back to where their phrase starts."""
    # what closes after the last word isn't part of it
    before = before.strip()
    core = re.sub(r'[\s,.;:?!—”’)]+$', '', before)
    if not core:
        return ''
    start = max((m.end() for m in STOP.finditer(core)), default=0)
    words = core[start:].split()
    return ('…' if len(words) > LONGEST else '') + ' '.join(words[-LONGEST:])


def read(version):
    text, books = pack(version)
    book = Book(books)
    out = {n: {} for n, _ in books.values()}
    for path in sorted(glob.glob(os.path.join(FROM, version.lower(), '*.usfm'))):
        with open(path, encoding='utf-8-sig') as f:
            usfm = f.read()
        code = re.search(r'\\id (\w+)', usfm)[1]
        if code not in book.code:
            continue
        n, chapter, verse, before, title = book.code[code], 0, 0, '', ''
        for bit in re.split(r'(\\c \d+|\\v \d+|\\f [+-] .*?\\f\*)', re.sub(r'\\x .*?\\x\*', '', ASIDE.sub('', usfm), flags=re.S), flags=re.S):
            if m := re.match(r'\\c (\d+)', bit):
                chapter, verse, before = int(m[1]), 0, ''
            elif m := re.match(r'\\v (\d+)', bit):
                # a psalm's title stands over its first verse, and is part of it in the Berean
                if not verse:
                    title = before
                verse, before = int(m[1]), before if version == 'BSB' and not verse else ''
            elif m := NOTE.match(bit):
                here = (n * 1000 + chapter) * 1000 + max(verse, 1)
                while here not in text and here % 1000:
                    here -= 1
                if not here % 1000:
                    lost[f'a note on no verse: {code} {chapter}:{verse}'] += 1
                    continue
                words, on = book.words(m[1]), phrase(before)
                if version == 'KJV':
                    # theirs name the words themselves: "firmament: Heb. expansion"
                    on, words = JUMBLED.get(words) or words.split(': ', 1)
                # The app has the old titles of the psalms in the Berean only, so a note on one has to say so.
                # The King James puts them all on verse 1: "of: or, for" is on whose psalm it is
                if (version != 'BSB' and not verse) or (version == 'KJV' and verse == 1 and has(title, on) and (not has(text[here], on) or words.startswith('or, for'))):
                    on = f'title: {on}'
                elif not has(text[here], on):
                    lost[f'words that aren’t in {version} {code} {chapter}:{verse}: {on}'] += 1
                out[n].setdefault(here, []).append([on, upper(words)])
            else:
                before += said(bit)
    return out


def main():
    for old in glob.glob(os.path.join(TO, '*.json')):
        os.remove(old)
    for version in VERSIONS:
        books = read(version)
        for n, verses in books.items():
            # a book without any has a file that says so
            with open(os.path.join(TO, f'book-{n:02}-{version.lower()}.json'), 'w', encoding='utf-8') as f:
                json.dump({str(v): verses[v] for v in sorted(verses)}, f, ensure_ascii=False, separators=(',', ':'))
                f.write('\n')
        print(version, sum(len(x) for b in books.values() for x in b.values()), 'notes on', sum(len(b) for b in books.values()), 'verses')
    for what, n in lost.most_common(40):
        print(n, what)


if __name__ == '__main__':
    main()
