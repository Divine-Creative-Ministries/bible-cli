"""
Makes packages/dictionary/data/*.json out of the Tyndale Open Bible Dictionary.
See README.md beside this folder for where it comes from and what we change.

    python3 -I make.py <the unzipped dictionary>
"""
import glob
import json
import os
import re
import sys
import xml.etree.ElementTree as ET

FROM = sys.argv[1]
HERE = os.path.dirname(os.path.abspath(__file__))
TO = os.path.join(HERE, '..', 'data')
FACTS = os.path.join(HERE, '..', '..', 'facts', 'data')

BOOKS = ('Genesis Exodus Leviticus Numbers Deuteronomy Joshua Judges Ruth 1_Samuel 2_Samuel 1_Kings 2_Kings 1_Chronicles 2_Chronicles Ezra Nehemiah Esther Job Psalms Proverbs '
         'Ecclesiastes Song_of_Solomon Isaiah Jeremiah Lamentations Ezekiel Daniel Hosea Joel Amos Obadiah Jonah Micah Nahum Habakkuk Zephaniah Haggai Zechariah Malachi '
         'Matthew Mark Luke John Acts Romans 1_Corinthians 2_Corinthians Galatians Ephesians Philippians Colossians 1_Thessalonians 2_Thessalonians 1_Timothy 2_Timothy Titus '
         'Philemon Hebrews James 1_Peter 2_Peter 1_John 2_John 3_John Jude Revelation').split()
# as the dictionary's links have them, in the same order
LINKS = ('Gen Exod Lev Num Deut Josh Judg Ruth 1Sam 2Sam 1Kgs 2Kgs 1Chr 2Chr Ezra Neh Esth Job Ps Pr Eccl Song Isa Jer Lam Ezek Dan Hos Joel Amos Obad Jon Mic Nah Hab Zeph Hagg Zech Mal '
         'Matt Mark Luke John Acts Rom 1Cor 2Cor Gal Eph Phil Col 1Thes 2Thes 1Tim 2Tim Titus Phlm Heb Jas 1Pet 2Pet 1Jn 2Jn 3Jn Jude Rev').split()
NUMBER = {b: i + 1 for i, b in enumerate(LINKS)}
NUMBER.update({'Esther': 17, 'Mt': 40, 'Jos': 6})
# as its pages have them
SHORT = {
    'Gn': 'Genesis', 'Gen': 'Genesis', 'Ex': 'Exodus', 'Lv': 'Leviticus', 'Lev': 'Leviticus', 'Nm': 'Numbers', 'Dt': 'Deuteronomy', 'Jos': 'Joshua', 'Jgs': 'Judges', 'Ru': 'Ruth',
    'Sm': 'Samuel', 'Kgs': 'Kings', 'Chr': 'Chronicles', 'Ezr': 'Ezra', 'Neh': 'Nehemiah', 'Est': 'Esther', 'Jb': 'Job', 'Ps': 'Psalm', 'Pss': 'Psalms', 'Prv': 'Proverbs',
    'Eccl': 'Ecclesiastes', 'Sg': 'Song of Solomon', 'Is': 'Isaiah', 'Jer': 'Jeremiah', 'Lam': 'Lamentations', 'Ez': 'Ezekiel', 'Dn': 'Daniel', 'Hos': 'Hosea', 'Jl': 'Joel',
    'Am': 'Amos', 'Ob': 'Obadiah', 'Jon': 'Jonah', 'Mi': 'Micah', 'Na': 'Nahum', 'Hb': 'Habakkuk', 'Zep': 'Zephaniah', 'Hg': 'Haggai', 'Zec': 'Zechariah', 'Zech': 'Zechariah',
    'Mal': 'Malachi', 'Mt': 'Matthew', 'Mk': 'Mark', 'Lk': 'Luke', 'Jn': 'John', 'Rom': 'Romans', 'Cor': 'Corinthians', 'Gal': 'Galatians', 'Eph': 'Ephesians', 'Phil': 'Philippians',
    'Col': 'Colossians', 'Thes': 'Thessalonians', 'Tm': 'Timothy', 'Ti': 'Titus', 'Phlm': 'Philemon', 'Heb': 'Hebrews', 'Jas': 'James', 'Pt': 'Peter', 'Rv': 'Revelation',
    'Jdt': 'Judith', 'Tb': 'Tobit', 'Ecclus': 'Sirach', 'Wisd of Sol': 'Wisdom of Solomon', 'Macc': 'Maccabees', 'Esd': 'Esdras', 'Bar': 'Baruch', 'Add Est': 'Additions to Esther',
}
BEGINS = re.compile(r'^((?:[1-4]\s*)?)([A-Z][A-Za-z ]*?)\.?(\s*)(?=\d|$)')

# whole passages of other people's translations, which nobody but them can pass on
NOT_THEIRS = {'TheBeatitudesMatthew5112Nlt', 'TheSongOfSongsChapter4Niv', 'EnglishTranslationsAncientAndModernJohn115'}
# a list of the parts of an article, and what only stands under a picture
SKIP = {'h1', 'h2-preview', 'preview-list-first', 'preview-list', 'preview-list-1', 'preview-text'}
HEADS = {'h2': 1, 'h3': 2, 'h4': 3, 'h5': 3, 'h2-list': 3, 'box-h2': 2, 'box-h2-poetic': 2}


def verses(href):
    """?bref=Matt.27.56,61 or Luke.2.4-5 or 1Sam.31.1-2Sam.1.4: first and last verse of each part."""
    m = re.match(r'\?bref=(\w+)\.(\d+)(?:\.(.*))?$', href)
    if not m or m[1] not in NUMBER:
        return []
    chapter = NUMBER[m[1]] * 1_000_000 + int(m[2]) * 1000
    if not m[3]:
        return [(chapter, chapter + 999)]
    out = []
    for part in m[3].split(','):
        p = re.match(r'\s*(\d+)[a-c]?(?:[-–](?:(\d+)\.)?(\d+)[a-c]?$)?', part)
        if not p:
            continue
        first = chapter + int(p[1])
        last = (chapter if not p[2] else NUMBER[m[1]] * 1_000_000 + int(p[2]) * 1000) + int(p[3]) if p[3] else first
        out.append((first, max(first, last)))
    return out


def words(e, refs, links):
    """The words of a paragraph, with the book of every reference written out."""
    out = [e.text or '']
    for x in e:
        inner = words(x, refs, links)
        href = x.get('href') or ''
        if x.tag == 'a' and href.startswith('?bref='):
            refs += verses(href)
            m = BEGINS.match(inner)
            if m and m[2] in SHORT:
                inner = f'{m[1].strip()} {SHORT[m[2]]} {inner[m.end():]}'.strip()
        elif x.tag == 'a' and href.startswith('?item='):
            links.append(href[6:].split('_')[0])
        out += [' ' if x.tag == 'tab' else inner, x.tail or '']
    return ''.join(out)


def tidy(s):
    return re.sub(r'[ \t\r\n ]+', ' ', s).strip()


def blocks(item):
    """[how, words] for each paragraph: 'p', 'l' an entry of a list, 'q' a quotation, 'r' a row of a table, 1 to 3 a heading. And the verses each has, and the articles it links to."""
    out, seen, links = [], [], []

    def add(how, e):
        refs, to = [], []
        text = tidy(words(e, refs, to))
        if text:
            out.append([how, text])
            seen.append(refs)
            links.append(to)

    def walk(e):
        for x in e:
            kind = x.get('class') or ''
            if x.tag == 'tr':
                refs, to = [], []
                cells = [tidy(' '.join(words(p, refs, to) for p in td.iter('p'))) for td in x.iter('td')]
                while cells and not cells[-1]:
                    cells.pop()
                if cells:
                    out.append(['r', ' | '.join(cells)])
                    seen.append(refs)
                    links.append(to)
            elif x.tag == 'p' and kind not in SKIP:
                quote = 'extract' in kind or 'poetry' in kind or 'poetic' in kind
                add(HEADS.get(kind) or ('q' if quote else 'l' if kind.startswith('list') and not kind.startswith('list-text') else 'p'), x)
            elif x.tag in ('table', 'tbody', 'div', 'body'):
                walk(x)
    walk(item.find('body'))
    return out, seen, links


def read():
    """Every article, box and chart: its name in the dictionary, its title, its blocks."""
    out = []
    for path in [*sorted(glob.glob(os.path.join(FROM, 'Articles', '*.xml'))), os.path.join(FROM, 'Textboxes', 'Textboxes.xml'), os.path.join(FROM, 'Charts', 'Charts.xml')]:
        for item in ET.parse(path).getroot().iter('item'):
            if item.get('typename') not in ('Article', 'Textbox', 'Chart') or item.get('name') in NOT_THEIRS:
                continue
            what, refs, links = blocks(item)
            title = tidy(''.join(item.find('title').itertext())).replace('*', '')
            if what:
                out.append({'id': item.get('name'), 'kind': item.get('typename'), 'title': title, 'blocks': what, 'refs': refs, 'links': links})
    # a box may have the name of an article
    names = {}
    for a in out:
        if a['id'] in names:
            a['id'] += a['kind']
        assert a['id'] not in names, a['id']
        names[a['id']] = a
    return out


def write(name, what):
    text = json.dumps(what, ensure_ascii=False, separators=(',', ':'))
    with open(os.path.join(TO, name), 'w', encoding='utf-8') as f:
        f.write(text + '\n')
    return len(text.encode())


# about what one file has. A long article has one of its own
FULL = 150_000

if __name__ == '__main__':
    sys.path.insert(0, HERE)
    import match

    articles = read()
    about, unsure = match.names(articles, FACTS)
    for old in glob.glob(os.path.join(TO, '*.json')):
        os.remove(old)
    files, size = [[]], 0
    index = []
    for a in articles:
        n = len(json.dumps(a['blocks'], ensure_ascii=False).encode())
        if size and size + n > FULL:
            files.append([])
            size = 0
        index.append([a['id'], a['title'], len(files) - 1, len(files[-1])])
        files[-1].append(a['blocks'])
        size += n
    total = sum(write(f'text-{i:02}.json', f) for i, f in enumerate(files))
    print(len(articles), 'articles in', len(files), 'files,', total // 1024, 'KB')
    print('index', write('index.json', index) // 1024, 'KB')
    print('names', write('names.json', dict(sorted(about.items()))) // 1024, 'KB,', len(about), 'of the names')
    if '-v' in sys.argv:
        print('\n'.join(unsure))
