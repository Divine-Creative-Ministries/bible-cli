"""
Makes data/: what each Greek and Hebrew word can mean, and which of its meanings each
verse has, from the United Bible Societies' two dictionaries (README.md).

    python3 -I packages/senses/tools/make.py <the folder the dictionaries are in> <the Greek & Hebrew pack>

The dictionaries tie a meaning to a verse and a place in it. The places are their own
count of words, so each verse is laid beside the same verse in our Greek and Hebrew
and a meaning goes to the word that stands in the same order and has the same number.
Where that isn't sure, the word is left out rather than guessed at.
"""
import collections
import glob
import importlib.util
import json
import os
import re
import sqlite3
import sys
import unicodedata

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'data')
spec = importlib.util.spec_from_file_location('verses', os.path.join(HERE, '..', '..', 'scripture', 'tools', 'septuagint', 'verses.py'))
verses = importlib.util.module_from_spec(spec)
spec.loader.exec_module(verses)

PSALMS = 19
# prefixes and endings, which have no page of their own
SMALL = re.compile(r'H9\d{3}')
# who and where somebody or somewhere was is packages/facts' to say
NAMES = re.compile(r'^Names of (?!Deities)')
MOST_SHORT = 5
# an entry their file has under another word's number
NUMBERS = {'στάδιος': 'G4712'}
# "not" for "not", and "who?" for "someone": left over in the same places, and still two words
APART = {('G3361', 'οὐ'), ('G5101', 'τις')}


def base(s):
    """'H0430G' and 'A0426' → 'H0430' and 'H0426', which is how the word sheet files them."""
    m = re.match(r'([HGA])0*(\d+)', s or '')
    return f"{'G' if m[1] == 'G' else 'H'}{int(m[2]):04d}" if m else ''


# ------------------------------------------------------------------ their words, for reading

def tidy(s):
    """Their text without the marks for a computer: links, footnotes and the arrows between two parts of a definition."""
    s = re.sub(r'\{L:([^<}]*)<[^>]*>\}(?:\[\w\])?', r'\1', s)
    s = re.sub(r'\{D:([^<}]*)(?:<[^>]*>)?\}', r'\1', s)
    s = re.sub(r', namely,? in \{S:[^}]*\}', '', s)
    s = re.sub(r'\(?\{[NSA]:[^}]*\}\)?|\|i\*?', '', s)
    s = re.sub(r'\[[a-z]\]|\u034f|\u200e|(?<=[, ])\+ |\\|=(?=\w)', '', s)
    s = re.sub(r'\s*[;,.]?\s*[►◄≈]\s*', '; ', s)
    s = re.sub(r'(^|[;:,]\s*)=\s*', r'\1', s)
    s = re.sub(r'\s+', ' ', s).strip()
    s = re.sub(r'\s+([,.;:)])', r'\1', s)
    # "compare ὑποστρέφω, ὑποστρέφω": the same word twice, for two of its meanings, and it's a grammar's to say
    s = re.sub(r' ?\((?:as )?compared? [^()]*\)', '', s)
    s = re.sub(r'(?<!\w)([\u0370-\u03ff\u1f00-\u1fff]+)(?:, \1)+(?!\w)', r'\1', s)
    return re.sub(r'(?:; )+', '; ', re.sub(r'^(?:hence;)?[=;,:\s]+|[;,.:\s|]+$', '', s))


INSIDE = r'(?:[^()]|\((?:[^()]|\([^()]*\))*\))*'          # what's in a pair of brackets, which can have two more in it
LITERALLY = r'lit\w*l?y'
UNSURE = re.compile(r'[;,(]?\s*(?:the )?(?:exact )?meaning (?:is )?(?:unsure|unknown|uncertain|not clear)\)?\s*[;,:.]?\s*(?:but |hence,? )?(?:possibly|probably|perhaps|likely)?\s*[:,]?\s*', re.I)
def words_of(s):
    """What the words say one by one, without the quotes some have around them."""
    return re.sub(r'[;,]?\s*(?:therefore|figuratively|hence|possibly|probably|respectively)$', '', tidy(re.split(r',? see \{', s)[0])).strip('‘’" ,;')
def parted(text, greek):
    """(what it means, what the words say one by one, whether anybody is sure): "to lift up (one's) eyes; hence: to look up"."""
    text = re.sub(r'^[\s=]+', '', text)
    unsure = bool(UNSURE.search(text)) or 'is obscure' in text
    if greek:
        # how it came by the meaning, or which case goes with it, is for a grammar. What an idiom says word for word is kept
        literally = ''
        while m := re.match(rf'\(({INSIDE})\)\s*(.*)', text, re.S):
            if x := re.match(rf'(?:an? )?(?:[\w ]*\b)?idiom\w*(?: \w+)?,? {LITERALLY}:? (.+)', m[1], re.S):
                literally = words_of(x[1])
            text = m[2]
        if x := re.match(rf'an idiom,? {LITERALLY}:? (.+)', text, re.S):
            return '', words_of(x[1]), unsure
        if x := re.match(rf'(a title for [^()]+), {LITERALLY}: (.+)', text, re.S):
            text, literally = x[1], words_of(x[2])
        return re.sub(r'^[\u0370-\u03ff\u1f00-\u1fff ]+ - ', '', tidy(text)), literally, unsure
    text = UNSURE.sub(' ', text).strip() if unsure else text
    # "used in poetry only; literally: words; hence: …"
    opens = rf'(?P<when>[^=:]{{0,60}}[;,:] )?(?:possible )?{LITERALLY}(?: meaning)?[:,;]?\s*'
    m = re.match(rf'{opens}(?P<word>.+?)[;,:.]?\s*(?:hence|therefore)\b[;:,]?\s*(?:=\s*)?(?P<is>.+)', text, re.S | re.I) \
        or re.match(rf'{opens}(?P<word>.+?)[;,:]?\s*=\s*(?P<is>.+)', text, re.S | re.I) \
        or re.match(rf'{opens}(?P<word>(?:to |\(one).+)(?P<is>)', text, re.S | re.I) \
        or re.match(r'(?P<when>)(?P<word>to [^=]+?);\s*hence:?\s*=?\s*(?P<is>.+)', text, re.S)
    if m:
        return tidy(f"{m['when'] or ''}{m['is']}"), words_of(m['word']), unsure
    if m := re.match(rf'{LITERALLY}:? ([^;=]+)$', text, re.S):
        return '', words_of(m[1]), unsure
    return tidy(re.sub(r'^([^=()]{1,60}?)[;,:]? = ', r'\1; ', text)), '', unsure


def shorts(glosses, speech):
    """(a few words for it, what they say word for word). A noun's come before a verb's, "grace" before "to show kindness"."""
    out, literally = [], ''
    for g in [part for g in glosses or [] for part in tidy(g).split('; ')]:
        g = re.sub(r'^(?:literally|hence): ', '', g).strip('"')
        if re.search(r'^\[Glosses|^$', g):
            continue
        # "hand > power" is power, and says hand
        if x := re.match(rf'"?({INSIDE}?)"? ?[>=] ({INSIDE})$', g):
            literally, g = literally or x[1], x[2]
        g = re.sub(r'^-(?=selves)|,? or frequently not translated.*', '', g)
        if len(g) > 45:
            g = re.sub(rf'\s*\({INSIDE}\)', '', g)
        out.append(g.strip())
    out = list(dict.fromkeys(g for g in out if g))
    if 'noun' in speech:
        out.sort(key=lambda g: g.startswith('to '))
    return out[:MOST_SHORT], literally


# ------------------------------------------------------------------ laying the two side by side

def read(folder):
    """[(its numbers, its lemma, short, says, literally, nobody is sure, is a name, [(book, chapter, verse, place)])]"""
    out = []
    for name in ('UBSGreekNTDic*-en.JSON', 'UBSHebrewDic*-en.JSON'):
        [path] = [p for p in glob.glob(os.path.join(folder, name)) if 'Domains' not in p]
        greek = 'Greek' in name
        with open(path, encoding='utf-8-sig') as f:
            entries = json.load(f)
        for e in entries:
            lemma = unicodedata.normalize('NFC', e['Lemma'])
            # "in", "like" and "that" are letters at the front of a word in Hebrew
            if not greek and len(re.findall('[א-ת]', lemma)) == 1:
                continue
            numbers = frozenset([NUMBERS[lemma]] if lemma in NUMBERS else [base(s) for s in e['StrongCodes'] if s and base(s)])
            for form in e['BaseForms']:
                speech = ' '.join(form['PartsOfSpeech'] or [])
                for m in form['LEXMeanings']:
                    [sense] = m['LEXSenses']
                    assert sense['LanguageCode'] == 'en' and not sense.get('AIGenerated')
                    says, literally, unsure = parted(sense['DefinitionShort'] or '', greek)
                    short, first = shorts(sense['Glosses'], speech)
                    if not short and not says:
                        continue
                    domains = [d['Domain'] if isinstance(d, dict) else d for d in m['LEXDomains'] or []]
                    at = [(int(r[:3]), int(r[3:6]), int(r[6:9]), int(r[9:14])) for r in m['LEXReferences'] or []]
                    out.append((numbers, lemma, short, says, literally or first, unsure, any(NAMES.match(d or '') for d in domains), at))
    return out


def beside(mine, theirs, same):
    """The longest way through both that keeps each in its order: [(place in mine, place in theirs)]."""
    n, m = len(mine), len(theirs)
    best = [[0] * (m + 1) for _ in range(n + 1)]
    for i in range(n - 1, -1, -1):
        for j in range(m - 1, -1, -1):
            best[i][j] = max(best[i + 1][j], best[i][j + 1], best[i + 1][j + 1] + 1 if same(mine[i], theirs[j]) else 0)
    i = j = 0
    out = []
    while i < n and j < m:
        if same(mine[i], theirs[j]) and best[i][j] == best[i + 1][j + 1] + 1:
            out.append((i, j)); i += 1; j += 1
        elif best[i + 1][j] >= best[i][j + 1]:
            i += 1
        else:
            j += 1
    return out


def main(folder, pack):
    senses = read(folder)
    ours = collections.defaultdict(list)
    db = sqlite3.connect(f'file:{os.path.abspath(pack)}?mode=ro', uri=True)
    for v, n, s in db.execute('SELECT verse_id, word_num, strongs FROM words WHERE is_default = 1 ORDER BY verse_id, word_num, part_num'):
        if s and not SMALL.match(s):
            ours[v].append((n, base(s)))

    # their verses are numbered as in a Hebrew Bible, and ours as in an English one
    numbered = collections.defaultdict(dict)
    for (numbers, *_, at) in senses:
        for b, c, v, place in at:
            if b < 40 and numbers:
                numbered[b, c, v][place] = min(numbers)
    in_english = verses.english_numbers({k: [(p, s, '') for p, s in sorted(x.items())] for k, x in numbered.items()}, {v: [s for _, s in w] for v, w in ours.items() if v < 40_000_000})
    theirs = collections.defaultdict(lambda: collections.defaultdict(list))
    for i, (*_, at) in enumerate(senses):
        for b, c, v, place in at:
            to = in_english.get((b, c, v)) if b < 40 else b * 10 ** 6 + c * 1000 + v
            if to:
                theirs[to][c * 1000 + v, place].append(i)

    # a psalm's title is a verse of its own in ours, and in theirs sometimes the start of verse 1
    lines = {}
    for v, words in ours.items():
        if v // 10 ** 6 == PSALMS and v % 1000 == 0 and v not in theirs:
            continue
        titled = v // 10 ** 6 == PSALMS and v % 1000 == 1 and v - 1 in ours and v - 1 not in theirs
        mine = [(v - 1, n, s) for n, s in ours[v - 1]] if titled else []
        there = theirs.get(v, {})
        lines[v] = (mine + [(v, n, s) for n, s in words], [there[p] for p in sorted(there)])

    # A word can have one number in ours and another in theirs: "said" is filed under εἶπον or under λέγω. Those are
    # the ones left over at the same spot again and again.
    has = lambda w, t: any(w[2] in senses[i][0] for i in t)
    left = collections.Counter()
    for mine, there in lines.values():
        pairs = [(-1, -1), *beside(mine, there, has), (len(mine), len(there))]
        for (i, j), (k, l) in zip(pairs, pairs[1:]):
            if k - i == 2 and l - j == 2:
                left[mine[i + 1][2], senses[there[j + 1][0]][1]] += 1
    also = collections.defaultdict(set)
    for (s, t), n in left.items():
        if n >= 5 and n > .5 * sum(m for (a, _), m in left.items() if a == s) and (s, t) not in APART:
            also[s].add(t)
    print('Filed under another number:', ', '.join(f'{s} {"/".join(t)}' for s, t in sorted(also.items())))
    same = lambda w, t: has(w, t) or any(senses[i][1] in also.get(w[2], ()) for i in t)

    found = collections.defaultdict(lambda: collections.defaultdict(list))
    total, tied = collections.Counter(), collections.Counter()
    for mine, there in lines.values():
        total.update(w[2][0] for w in mine)
        for i, j in beside(mine, there, same):
            v, n, s = mine[i]
            tied[s[0]] += 1
            for x in dict.fromkeys(there[j]):
                if same(mine[i], [x]):
                    found[s][x].append((v, n))
    print('Words tied to a meaning:', ', '.join(f'{k} {tied[k]:,} of {total[k]:,}' for k in total))

    base36 = lambda n: ('-' if n < 0 else '') + (base36(abs(n) // 36) if abs(n) >= 36 else '') + '0123456789abcdefghijklmnopqrstuvwxyz'[abs(n) % 36]
    def places(at):
        """How far each verse is after the last one, and which word of it: "1a.3"."""
        out, last = [], 0
        for v, n in sorted(at):
            out.append(f'{base36(v - last)}.{base36(n)}')
            last = v
        return ' '.join(out)

    files, count = collections.defaultdict(dict), collections.Counter()
    for s, by in sorted(found.items()):
        if all(senses[x][6] for x in by):
            continue
        # two that read the same are one: a word spelt alike in Hebrew and Aramaic
        merged = {}
        for x, at in by.items():
            _, _, short, says, literally, unsure, _, _ = senses[x]
            merged.setdefault((tuple(short), says, literally, unsure), []).extend(at)
        rows = sorted(((len(set(at)), k, sorted(set(at))) for k, at in merged.items()), key=lambda r: (-r[0], r[2][0]))
        files[f'{s[0]}{s[1:3]}'][s] = [
            {'short': list(short), 'says': says, **({'literally': literally} if literally else {}), **({'unsure': True} if unsure else {}), 'times': n, **({'at': places(at)} if len(rows) > 1 else {})}
            for n, (short, says, literally, unsure), at in rows]
        count['words'] += 1; count['meanings'] += len(rows); count['several'] += len(rows) > 1
    os.makedirs(OUT, exist_ok=True)
    for old in glob.glob(os.path.join(OUT, '*.json')):
        os.remove(old)
    for name, words in files.items():
        with open(os.path.join(OUT, f'{name}.json'), 'w', encoding='utf-8') as f:
            json.dump(words, f, ensure_ascii=False, separators=(',', ':'))
            f.write('\n')
    print(dict(count), 'files', len(files))


if __name__ == '__main__':
    main(*sys.argv[1:3])
