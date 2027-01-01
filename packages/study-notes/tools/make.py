"""
Makes packages/study-notes/data/*.json out of the Tyndale Open Study Notes.
See README.md beside this folder for where they come from and what we change.

    python3 -I make.py <the unzipped notes>
"""
import glob
import json
import os
import re
import sys
import unicodedata
import xml.etree.ElementTree as ET

FROM = sys.argv[1]
HERE = os.path.dirname(os.path.abspath(__file__))
TO = os.path.join(HERE, '..', 'data')
FACTS = os.path.join(HERE, '..', '..', 'facts', 'data')
# the same people laid out both works, so what reads one's references reads the other's
sys.path.insert(0, os.path.join(HERE, '..', '..', 'dictionary', 'tools'))
from make import BOOKS, NUMBER, tidy, verses  # noqa: E402

# as its pages have them
SHORT = {
    'Gen': 'Genesis', 'Exod': 'Exodus', 'Lev': 'Leviticus', 'Num': 'Numbers', 'Deut': 'Deuteronomy', 'Josh': 'Joshua', 'Judg': 'Judges', 'Sam': 'Samuel', 'Kgs': 'Kings',
    'Chr': 'Chronicles', 'Neh': 'Nehemiah', 'Esth': 'Esther', 'Ps': 'Psalm', 'Pss': 'Psalms', 'Prov': 'Proverbs', 'Eccl': 'Ecclesiastes', 'Song': 'Song of Solomon', 'Isa': 'Isaiah',
    'Jer': 'Jeremiah', 'Lam': 'Lamentations', 'Ezek': 'Ezekiel', 'Dan': 'Daniel', 'Hos': 'Hosea', 'Obad': 'Obadiah', 'Jon': 'Jonah', 'Mic': 'Micah', 'Nah': 'Nahum', 'Hab': 'Habakkuk',
    'Zeph': 'Zephaniah', 'Hag': 'Haggai', 'Zech': 'Zechariah', 'Mal': 'Malachi', 'Matt': 'Matthew', 'Rom': 'Romans', 'Cor': 'Corinthians', 'Gal': 'Galatians', 'Eph': 'Ephesians',
    'Phil': 'Philippians', 'Col': 'Colossians', 'Thes': 'Thessalonians', 'Tim': 'Timothy', 'Phlm': 'Philemon', 'Heb': 'Hebrews', 'Jas': 'James', 'Pet': 'Peter', 'Jn': 'John', 'Rev': 'Revelation',
    'Macc': 'Maccabees', 'Esd': 'Esdras', 'Tob': 'Tobit', 'Bar': 'Baruch',
}
# "Gen 1:1", "1 Cor 2", "2Tim 1:3", and the few that say "see Exod 17"
WRITTEN = re.compile(r'\b((?:[1-4] ?)?)(' + '|'.join(sorted(SHORT, key=len, reverse=True)) + r')\.? (?=\d|\{[^|]*\|\d)')
SAID = [(re.compile(r'\bcp\. ?'), 'compare '), (re.compile(r'\bCp\. ?'), 'Compare '), (re.compile(r'\bchs (?=\d|\{[^|]*\|\d)'), 'chapters '), (re.compile(r'\bch (?=\d|\{[^|]*\|\d)'), 'chapter '),
        (re.compile(r'\bvv (?=\d|\{[^|]*\|\d)'), 'verses '), (re.compile(r'\bv (?=\d|\{[^|]*\|\d)'), 'verse ')]

HEADS = {'intro-h1': 1, 'intro-h2': 2, 'theme-h2': 1, 'profile-h1': 1}
SKIP = {'theme-title', 'profile-title', 'intro-title', 'theme-refs-title', 'profile-refs-title', 'theme-refs', 'profile-refs'}
KINDS = {'ThemeNote': 'theme', 'Profile': 'person', 'BookIntro': 'book', 'StudyNote': 'note'}
# a sentence that lost its middle in their file. It ends where it still makes sense
BROKEN = {24: (', and its teachings became a basis for Jeremiah’BC, soon after the Book of the Law was found.', '.')}
# a name the notes know by its place in the book of notes
ROMAN = re.compile(r'^(I{1,3})(?=[A-Z])')


def ref(text):
    """"ISam.31.1-IISam.1.4" or "Gen.1.1-2.3": the first and the last verse."""
    m = re.fullmatch(r'(\w+)\.(\d+)\.(\d+|title)(?:-(?:(?:(\w+)\.)?(\d+)\.)?(\d+))?', text)
    if not m:
        return None
    number = lambda b: NUMBER.get(ROMAN.sub(lambda r: str(len(r[1])), b))  # noqa: E731
    book, last = number(m[1]), number(m[4] or m[1])
    if not book or not last:
        return None
    first = book * 1_000_000 + int(m[2]) * 1000 + (1 if m[3] == 'title' else int(m[3]))
    return first, (last * 1_000_000 + int(m[5] or m[2]) * 1000 + int(m[6])) if m[6] else first


def verse(href, said=''):
    """The passage a link goes to. One to several goes to all of them, from the first to the last."""
    whole = ref(href[6:])
    parts = [whole] if whole else verses(href)
    if not parts:
        return None
    first, last = parts[0][0], max(p[1] for p in parts)
    # in sixty of them the address is cut short or mistyped, and the words, which people read, are right
    m = re.search(r'(?<![\d:])(\d+):(\d+)(?:[–-](?:(\d+):)?(\d+))?$', tidy(said))
    if m:
        book = first // 1_000_000 * 1_000_000
        first = book + int(m[1]) * 1000 + int(m[2])
        last = book + int(m[3] or m[1]) * 1000 + int(m[4]) if m[4] else first
    return first, max(first, last)


def mark(kind, words):
    return f'{{{kind}|{words}}}' if words.strip() else words


def words(e, quoted=False):
    """The words of a paragraph. {4001001-4001003|...} is a link to verses, {theme Blessing|...} one to an essay, *...* the words of the verse it's about, and _..._ a word in italics."""
    out = [e.text or '']
    for x in e:
        kind = x.get('class') or ''
        href = x.get('href') or ''
        said = kind.startswith('sn-excerpt') or 'bold' in kind
        inner = words(x, quoted or said)
        if 'divine-name' in kind:
            inner = inner.upper()
        if kind.startswith('sn-ref'):
            inner = ''
        elif x.tag == 'a' and not quoted and href.startswith('?bref='):
            to = verse(href, inner)
            inner = mark(f'{to[0]}-{to[1]}' if to and to[1] > to[0] else str(to[0]), inner) if to else inner
        elif x.tag == 'a' and not quoted and href.startswith('?item='):
            name, what = href[6:].split('_')[:2]
            inner = goes(KINDS[what], name, inner)
        elif said and not quoted and inner.strip():
            inner = f'*{inner}*'
        elif (kind.startswith('ital') or kind in ('hebrew', 'greek', 'latin', 'aramaic')) and not quoted and re.search(r'\w', inner) and not re.search(r'[{*_]', inner):
            inner = f'_{inner}_'
        out += [inner, x.tail or '']
    return ''.join(out)


essays = {}
lost = set()


def goes(kind, name, inner):
    """A link to another note, an essay or an introduction. One to another note goes to the verses it's on."""
    if kind == 'note':
        at = ref(name)
        return mark(f'note {at[0]}-{at[1]}' if at[1] > at[0] else f'note {at[0]}', inner)
    if kind == 'book':
        return mark(f'book {ref(name.removesuffix("Intro") + ".1.1")[0] // 1_000_000}', inner)
    if (kind, name) not in essays:
        lost.add((kind, name))
        return inner
    return mark(f'{kind} {name}', inner)


def clean(s):
    s = tidy(s)
    # the space goes outside the mark, and two marks with nothing between them are one
    s = re.sub(r'\*( ?)([^*]*?)( ?)\*', r'\1*\2*\3', s)
    s = re.sub(r'_( ?)([^_]*?)( ?)_', r'\1_\2_\3', s)
    s = tidy(re.sub(r'\*( ?)\*', r'\1', s))
    s = WRITTEN.sub(lambda m: f'{m[1].strip()} {SHORT[m[2]]} '.lstrip(), s)
    for was, now in SAID:
        s = was.sub(now, s)
    return s


def essay(body):
    """[how, words] for each paragraph, as in packages/dictionary."""
    out = []
    for p in body.iter('p'):
        kind = p.get('class') or ''
        if kind in SKIP:
            continue
        # a heading at the start of its paragraph gets a line of its own
        head = ''
        while len(p) and (p[0].get('class') or '').startswith('intro-h2') and not (p.text or '').strip():
            head += ''.join(p[0].itertext())
            p.text = p[0].tail
            p.remove(p[0])
        if head:
            out.append([2, clean(head).rstrip('.')])
        text = clean(words(p))
        if text:
            listed = 'list' in kind or text.startswith('•')
            out.append([HEADS.get(kind) or ('q' if 'poetry' in kind or 'extract' in kind else 'l' if listed else 'p'), text.lstrip('• ')])
    return out


def items(name):
    return list(ET.parse(os.path.join(FROM, f'{name}.xml')).getroot().iter('item'))


def place(item):
    at = ref(item.find('refs').text)
    assert at, item.get('name')
    return at


def label(first, last):
    """"4:7-15", "4:1–5:3". Every note is about verses of the book it's in."""
    (c, v), (d, w) = [divmod(n % 1_000_000, 1000) for n in (first, last)]
    return f'{c}:{v}' if first == last else f'{c}:{v}-{w}' if c == d else f'{c}:{v}–{d}:{w}'


# whose profile it is, or what place it's about, where the title and the verses don't say
BY_HAND = {
    'AnnasAndCaiaphas': ['Annas@Luk.3.2', 'Caiaphas@Mat.26.3'], 'Martha-Mary-AndLazarus': ['Martha@Luk.10.38', 'Mary@Luk.10.39', 'Lazarus@Jhn.11.1'], 'Luke': 'Luke@2Co.13.13', 'WomenNamedMary': 'Mary_Magdalene@Mat.27.56',
    'Egypt': 'af301ca', 'Assyria': 'a3d1321', 'Babylon': 'a217d18', 'Rome': 'afc8e7a', 'Corinth': 'a6f437a', 'Ephesus': 'a5feb15', 'Philippi': 'a49e1d0', 'MoabAndAmmon': ['aa0b1d6', 'a6046fa'],
    'Arameans': 'a159fa4', 'ThePhilistines': 'ac71e65', 'Samaritans': 'a282dce', 'TheMedesAndPersians': ['ad2fadf', 'ab9696f'], 'TheGreeks': 'a4492a0',
    'Abraham': 'Abraham@Gen.11.26', 'Jethro-Reuel': 'Jethro@Exo.2.18', 'Pharaoh': 'Pharaoh@Exo.1.11', 'JeroboamI': 'Jeroboam@1Ki.11.26', 'JeroboamIi': 'Jeroboam@2Ki.13.13',
    'CyrusIi': 'Cyrus@2Ch.36.22', 'XerxesI': 'Ahasuerus@Ezr.4.6', 'NebuchadnezzarIi': 'Nebuchadnezzar@2Ki.24.1', 'HerodTheGreat': 'Herod@Mat.2.1', 'Matthew-Levi': 'Matthew@Mat.9.9',
    'SimonPeter': 'Peter@Mat.4.18', 'HerodAntipas': 'Herod@Mat.14.1', 'JudasIscariot': 'Judas@Mat.10.4', 'PontiusPilate': 'Pilate@Mat.27.2', 'Mary-MotherofJesus': 'Mary@Mat.1.16',
    'James-SonOfZebedee': 'James@Mat.4.21', 'JohnTheBaptist': 'John@Mat.3.1', 'John-SonOfZebedee': 'John@Mat.4.21', 'Philip': 'Philip@Act.6.5', 'Paul-Saul': 'Paul@Act.7.58',
    'HerodAgrippaI': 'Herod@Act.12.1', 'JohnMark': 'Mark@Act.12.12', 'JamesBrotherofJesus': 'James@Mat.13.55', 'HerodAgrippaIi': 'Agrippa@Act.25.13', 'Nero': 'Nero@Php.4.22',
}


def whose(profiles):
    """The people and places of packages/facts a profile is about, by its title and the passage it stands at."""
    with open(os.path.join(FACTS, 'people.json'), encoding='utf-8') as f:
        rows = json.load(f)
    with open(os.path.join(FACTS, 'places.json'), encoding='utf-8') as f:
        places = {r['id'] for r in json.load(f)}
    plain = lambda s: re.sub(r'[^a-z]', '', unicodedata.normalize('NFD', re.sub(r'^The ', '', s)).lower())  # noqa: E731
    ids, by = {r['id'] for r in rows} | places, {}
    for r in rows:
        at, run = 0, []
        for n in r['v']:
            at += n
            run.append(at)
        for name in {r['n'], *r.get('as', [])}:
            by.setdefault(plain(name), []).append((r['id'], run))
    out, none = {}, []
    for name, title, first, last in profiles:
        if name in BY_HAND:
            for i in BY_HAND[name] if isinstance(BY_HAND[name], list) else [BY_HAND[name]]:
                assert i in ids, i
                out[i] = name
            continue
        parts = [title] if plain(title) in by else re.split(r', and | and |, ', title)
        found = []
        for part in parts:
            here = [(sum(first <= v <= last for v in run), i) for i, run in by.get(plain(part), [])]
            if here and max(here)[0]:
                found.append(max(here)[1])
        for i in found:
            out.setdefault(i, name)
        if not found:
            none.append(name)
    return out, none


def write(name, what):
    text = json.dumps(what, ensure_ascii=False, separators=(',', ':'))
    with open(os.path.join(TO, name), 'w', encoding='utf-8') as f:
        f.write(text + '\n')
    return len(text.encode())


if __name__ == '__main__':
    essays = {('person' if i.get('typename') == 'Profile' else 'theme', i.get('name')) for name in ('ThemeNotes', 'Profiles') for i in items(name)}
    books = {n: {'intro': None, 'notes': [], 'themes': [], 'people': []} for n in range(1, 67)}
    for item in items('StudyNotes'):
        first, last = place(item)
        about = ref(item.get('name')) or (first, last)
        # one is shown where it begins, and says the whole passage it's about
        points = []
        for p in item.find('body').iter('p'):
            for point in re.split(r'\s*•\s*', clean(words(p))):
                if point:
                    points.append(point)
        assert points, item.get('name')
        books[first // 1_000_000]['notes'].append([first, last, label(*about), points])
    for b in books.values():
        # a few in Joshua stand a little out of order. The one on the longest passage comes first
        b['notes'].sort(key=lambda n: (n[0], -n[1]))
    index, profiles = [], []
    for name, kind in (('ThemeNotes', 'themes'), ('Profiles', 'people')):
        for item in items(name):
            first, last = place(item)
            title = tidy(''.join(item.find('title').itertext()))
            more = [v for p in item.iter('p') if (p.get('class') or '') in ('theme-refs', 'profile-refs') for a in p.iter('a') if (v := verse(a.get('href') or '', ''.join(a.itertext())))]
            what = 'person' if item.get('typename') == 'Profile' else 'theme'
            books[first // 1_000_000]['people' if what == 'person' else 'themes'].append([first, last, item.get('name'), title, essay(item.find('body')), more])
            index.append([item.get('name'), title, what, first // 1_000_000])
            if what == 'person':
                profiles.append((item.get('name'), title, first, last))
    short = {}
    for item in items('BookIntroSummaries'):
        said = [clean(words(p)) for p in item.iter('p') if p.get('class') == 'intro-sidebar-body-fl']
        assert len(said) == 4
        short[place(item)[0] // 1_000_000] = [tidy(''.join(next(p for p in item.iter('p') if p.get('class') == 'intro-title').itertext())), *said]
    for item in items('BookIntros'):
        book = place(item)[0] // 1_000_000
        blocks = essay(item.find('body'))
        if book in BROKEN:
            was, now = BROKEN[book]
            assert sum(was in text for _, text in blocks) == 1, book
            blocks = [[how, text.replace(was, now)] for how, text in blocks]
        books[book]['intro'] = [*short[book], blocks]
    about, none = whose(profiles)
    for old in glob.glob(os.path.join(TO, '*.json')):
        os.remove(old)
    sizes = [write(f'book-{n:02}.json', b) for n, b in books.items()]
    print(sum(len(b['notes']) for b in books.values()), 'notes,', len(index), 'essays,', sum(sizes) // 1024, 'KB, the longest', max(sizes) // 1024, 'KB')
    print('index', write('index.json', {'essays': index, 'about': about}) // 1024, 'KB,', len(about), 'people and places have a profile')
    if '-v' in sys.argv:
        print('profiles of nobody in packages/facts:', none)
        print('links that lead nowhere, kept as words:', sorted(lost))
