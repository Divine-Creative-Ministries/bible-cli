"""The Septuagint's Greek: reading Brenton's text, and which dictionary word each of its words is.

The dictionary form comes from Open Scriptures, who worked it out for every word of another edition. The two
editions differ in a word here and there, so each verse is lined up with theirs. What's learnt from the verses
that agree ("ἐποίησεν" is ποιέω) fills in the rest.
"""
import glob, json, os, re, unicodedata
from collections import Counter, defaultdict
from functools import lru_cache

@lru_cache(None)
def norm(s):
    """Its letters alone: no accents, no capitals, one kind of sigma."""
    s = unicodedata.normalize('NFD', s.lower())
    return re.sub('[^α-ω]', '', ''.join(c for c in s if not unicodedata.combining(c)).replace('ς', 'σ'))

WORD = re.compile(r"[^\W\d_]+(?:[’ʼ](?!\w))?")
def words(text): return [(m.start(), m.end(), m.group()) for m in WORD.finditer(text)]

# read wrongly from the printed page, every time it's there: γ for υ before a rough breathing. And "for this reason" run together
MISREAD = [('γἱ', 'υἱ'), ('ιατοῦτο', 'ιὰ τοῦτο')]
def usfm(folder, code):
    """{(chapter, verse): (text, [(start, end) of what the translator added])}. A verse is a string: Swete and Brenton have 35a, 35b."""
    path = glob.glob(os.path.join(folder, f'*-{code}*.usfm'))[0]
    t = unicodedata.normalize('NFC', open(path, encoding='utf-8-sig').read())
    for a, b in MISREAD: t = t.replace(a, b)
    t = re.sub(r'\\vp .*?\\vp\*', '', re.sub(r'\\(f|x) .*?\\\1\*', '', t, flags=re.S))
    out, chapter, at, added = {}, 0, None, False
    for m in re.finditer(r'\\c (\d+)|\\v (\S+)|\\(\+?[a-z]+\d*)(\*?)|([^\\]+)', t):
        if m[1]: chapter, at = int(m[1]), None
        elif m[2]: at = chapter, m[2]; out.setdefault(at, ['', []])
        elif m[3]:
            if m[3] == 'add': added = not m[4]
            # a psalm's title is laid out by itself, and is part of verse 1
        elif at:
            piece = re.sub(r'\s+', ' ', m[5]); text, marks = out[at]
            if not text or text.endswith(' '): piece = piece.lstrip()
            if added and piece.strip(): marks.append((len(text), len(text) + len(piece.rstrip())))
            out[at][0] = text + piece
    return {k: (x.rstrip(), marks) for k, (x, marks) in out.items() if x.strip()}

def quiet(text):
    """The first words of a book are in capitals there: ἘΝ ἀρχῇ."""
    return re.sub(r'\b[^\W\d_]{2,}\b', lambda m: m[0][0] + re.sub('σ$', 'ς', m[0][1:].lower()) if m[0].isupper() else m[0], text)

LEMMAS = {'GEN': 'Gen', 'EXO': 'Exod', 'LEV': 'Lev', 'NUM': 'Num', 'DEU': 'Deut', 'JOS': 'JoshB', 'JDG': 'JudgB', 'RUT': 'Ruth', '1SA': '1Sam', '2SA': '2Sam', '1KI': '1Kgs',
          '2KI': '2Kgs', '1CH': '1Chr', '2CH': '2Chr', 'EZR': '2Esd', 'ESG': 'Esth', 'JOB': 'Job', 'PSA': 'Ps', 'PRO': 'Prov', 'ECC': 'Eccl', 'SNG': 'Song', 'ISA': 'Isa', 'JER': 'Jer',
          'LAM': 'Lam', 'EZK': 'Ezek', 'DAG': 'DanTh', 'HOS': 'Hos', 'JOL': 'Joel', 'AMO': 'Amos', 'OBA': 'Obad', 'JON': 'Jonah', 'MIC': 'Mic', 'NAM': 'Nah', 'HAB': 'Hab', 'ZEP': 'Zeph',
          'HAG': 'Hag', 'ZEC': 'Zech', 'MAL': 'Mal'}
def script(path):
    """Their files are JavaScript with a comma too many."""
    t = open(path, encoding='utf-8-sig').read(); t = re.sub(r'/\*.*?\*/', '', t, flags=re.S)
    return json.loads(re.sub(r',(\s*[}\]])', r'\1', t[t.index('{'):t.rindex('}') + 1]))
def lemma_lists(folder):
    """{book: {(chapter, verse): [key]}}"""
    out = {}
    for code, name in LEMMAS.items():
        out[code] = {}
        for ref, ws in script(os.path.join(folder, 'LxxLemmas', name + '.js')).items():
            _, c, v = ref.split('.', 2)
            out[code][int(c), v.lower()] = [w['key'] for w in ws]
    return out

def alike(a, b):
    n = 0
    for x, y in zip(a, b):
        if x != y: break
        n += 1
    return n / max(3, min(len(a), len(b)))
alike = lru_cache(None)(alike)

class Forms:
    """Which dictionary word a form is, learnt from the verses."""
    def __init__(self, verses):
        """verses: [([form], [key])]"""
        self.said, self.total = defaultdict(Counter), Counter()
        for _ in range(4):
            said, total = defaultdict(Counter), Counter()
            for forms, keys in verses:
                if not keys: continue
                for f, k, sure in self.line_up(forms, keys):
                    if k: said[f][k] += 1 if sure else 0.4; total[f] += 1 if sure else 0.4
            self.said, self.total = said, total
    def fit(self, f, k):
        near = min(1, alike(f, norm(k)))
        return 2 * ((self.said[f][k] + 2 * near) / (self.total[f] + 2) if self.total[f] else near) - 0.5
    def line_up(self, forms, keys, gap=-0.35):
        n, m = len(forms), len(keys)
        best = [[0.0] * (m + 1) for _ in range(n + 1)]; fit = {}
        for i in range(1, n + 1): best[i][0] = i * gap
        for j in range(1, m + 1): best[0][j] = j * gap
        for i in range(1, n + 1):
            for j in range(1, m + 1):
                x = fit[i, j] = self.fit(forms[i - 1], keys[j - 1])
                best[i][j] = max(best[i - 1][j - 1] + x, best[i - 1][j] + gap, best[i][j - 1] + gap)
        got, i, j, spare = [None] * n, n, m, []
        while i and j:
            if best[i][j] == best[i - 1][j - 1] + fit[i, j]:
                if fit[i, j] > -0.3: got[i - 1] = keys[j - 1], True
                i, j = i - 1, j - 1
            elif best[i][j] == best[i - 1][j] + gap: i -= 1
            else: j -= 1
        # the same number of words left over on both sides, between two that match: they're each other's ("θήσομαι" is τίθημι)
        pos = defaultdict(list)
        for j, k in enumerate(keys): pos[k].append(j)
        last_i, last_j, i = -1, -1, 0
        for i in range(n + 1):
            if i < n and got[i] is None: continue
            j = m if i == n else next((x for x in pos[got[i][0]] if x > last_j), None)
            if j is None: continue
            if i - last_i == j - last_j and i - last_i <= 4:
                for d in range(1, i - last_i): got[last_i + d] = keys[last_j + d], False
            last_i, last_j = i, j
        return [(f, *(g or (None, False))) for f, g in zip(forms, got)]
    def usual(self, f):
        """What the form nearly always is. The last ν of a verb comes and goes: ἐποίησε, ἐποίησεν."""
        for x in (f, f + 'ν', f[:-1] if f.endswith('ν') else f):
            if self.said.get(x): return self.said[x].most_common(1)[0][0]
        return None
    def read(self, forms, keys):
        """The key of each word, or None."""
        out = []
        for f, k, sure in self.line_up(forms, keys) if keys else [(f, None, False) for f in forms]:
            usual = self.usual(f)
            seen = self.total[f]
            if k is None or not sure and usual or seen >= 20 and self.said[f][k] < 0.02 * seen: k = usual
            out.append(k)
        return out
