"""The two long lexicons as numbered senses, so a page can show an outline and open up to all of it.

Hebrew: Brown-Driver-Briggs, from the "Brown-Driver-Briggs-Enhanced" dataset (CC BY)
Greek:  Abbott-Smith, from STEPBible's TBESG (CC BY 4.0)

An entry is {"head": forms and related languages, "lines": [[depth, label, short, text], ...]}.
  short  the meaning in a few words, for the outline ('' when a line has none to give)
  text   all of the line: *bold* for a meaning, {1001024} for a verse

What's changed from the sources, for reading on a phone: bare initials in brackets (the scholars and
documents BDB cites by letter) are left out, signs for the old versions are spelled out (LXX, Targum),
common abbreviations are written in full, and letters lost to an old font are put back.
"""
import re, html, unicodedata
from html.parser import HTMLParser

# U+05BA is a holam that few fonts have. The ordinary one looks the same
MARKS = str.maketrans({'*': '', '{': '(', '}': ')', '\u05ba': '\u05b9'})
def tidy(s):
    s = re.sub(r'\s+', ' ', s)
    s = re.sub(r'\*\s*\*', ' ', s)                               # **: two bold runs meeting
    s = re.sub(r'\*(\s*)([^*]*?)(\s*)\*', lambda m: f'{m[1]}*{m[2]}*{m[3]}' if m[2] else m[1], s)
    s = re.sub(r'\(\s+', '(', s); s = re.sub(r'\s+([,;:.)\]])', r'\1', s)
    s = re.sub(r'\(\s*[,;.]*\s*\)', '', s); s = re.sub(r'([,;])(\s*[,;])+', r'\1', s); s = re.sub(r'\(\s*[,;]\s*', '(', s)
    s = re.sub(r'\((?:see|compare)[\s&,;.]*\)', '', s)
    s = re.sub(r'([;,])\s*\)', ')', s); s = re.sub(r',(?=[^\W\d])', ', ', s); s = re.sub(r'\s+', ' ', s)
    return s.strip(' ;,')
HEB = r'[\u0590-\u05ff\ufb1d-\ufb4f]'
# what an old transliteration font left behind: iƒitu for irṣitu
FONT = str.maketrans({'ƒ': 'ṣ', '‡': 'ḳ', '‰': 'ṭ', 'µ': 'ḥ', '¹': 'ā', '®': 'ᵉ', '±': 'ʿ', '„': 'Ḥ', '¾': 'th', '¢': 'ē', '¥': 'ī', 'œ': 'ō'})
def letters(s):
    s = s.replace('Sh®°ôl', 'Sheol').replace("She'Ùl", 'Sheol').replace('JudÊan', 'Judean')
    return re.sub(r'(?<=[^\W\d])°|°(?=[^\W\d])', 'ʾ', s).translate(FONT)
VERSIONS = {'Sept': 'LXX', 'Tg': 'Targum', 'Syr': 'Syriac', 'MT': 'Hebrew text', 'Vg': 'Vulgate', 'SamP': 'Samaritan', 'Sam': 'Samaritan', 'Vrss': 'the versions', 'RV': 'RV', 'AV': 'AV', 'Qr': 'Qere', 'Kt': 'Ketiv', 'Ec': '', 'Targ': 'Targum'}
JOINING = r'\b(?:so|compare|see|and|others|most|also|after|following|then|but|or|in|on|against|perhaps|probably|especially|both|all|later|poem|song|vb|note|p|pp|ii?i?|iv|vi*|[a-z]|\d+[a-z]?)\b'
def uncite(s):
    """(Dr Di), (J), (compare Ges § 93): brackets with nothing but initials in them."""
    def one(m):
        rest = re.sub(r'\ue000[^\ue001]*\ue001', '', m[1])
        return '' if '\ue000' in m[0] and not re.search(r'[^\W\d_]', re.sub(JOINING, '', rest)) and '{' not in rest else m[0]
    return re.sub(r'[\ue000\ue001]', '', re.sub(r'\(([^()]*)\)', one, s))
def pointed(w):
    """A word with its vowels, without what editions write differently: accents, the stress mark, a holem's place."""
    w = re.sub(r'[^\u05b0-\u05bc\u05c1\u05c2\u05c7-\u05ea]', '', unicodedata.normalize('NFD', w)).replace('\u05ba', '\u05b9').replace('\u05c7', '\u05b8')
    return re.sub('[\u05b0-\u05bc\u05c1\u05c2]+', lambda m: ''.join(sorted(m[0])), w.replace('ו\u05b9', '\u05b9ו'))
def letters_of(w):
    """Its consonants alone, without the ו and י that spell a vowel."""
    w = re.sub('[^א-ת]', '', unicodedata.normalize('NFD', w)).translate(str.maketrans('ךםןףץ', 'כמנפצ'))
    return w[:1] + re.sub('[וי]', '', w[1:])
def heads(source):
    """The words an entry is headed with: what's before its first meaning."""
    s = re.sub(r'<h1>.*?</h1>', ' ', source, flags=re.S)
    s = html.unescape(re.sub('<[^>]+>', ' ', re.split(r'<(?:primary|gloss|div|ref)\b', s)[0])).replace('(', '').replace(')', '')
    return re.findall(HEB + '+', s)[:3]
def headword(s):
    """BDB writes the word itself as its first letter and a stroke, א׳. The source has the stroke loose, in front."""
    return re.sub(rf'׳\s+({HEB}+(?:\s{HEB}+)*)', lambda m: m[1] + ('׳' if re.search(rf'(^|\s){HEB}$', m[1]) or len(re.sub('[\u0591-\u05c7]', '', m[1].split()[-1])) < 3 else ''), s)
def plain(s): return re.sub(r'\s+', ' ', re.sub(r'\{\d+\}', '', s).replace('*', '')).strip()
NOT_LATIN = r'[֐-׿܀-ݏ؀-ۿͰ-Ͽἀ-῿]'

# words that lead on to something that was cut off
LOOSE = r'(?:[\s,;:.=+—–-]|\b(?:e\.g|i\.e|possibly|probably|compare|with|followed by|also|especially|so|and|in|of|as|see|or|but|perhaps|often|usually|once|only|only in|the|chiefly|for|to|from|by|before|after|c|cf|opposed to|hence|specifically)\b\.?)+$'
def unmarked(s):
    """Without the printed page's marks: "= ἔτος, a year" is "a year", and "loquacity = very talkative" has a comma."""
    s = re.sub(r'[†‡√§∥]|\|\|', '', s)
    s = re.sub(r'^[^A-Za-z]*' + NOT_LATIN + r'[^A-Za-z]*', '', s)
    s = re.sub(r'\(= (?=[A-Za-z])', '(', s)
    s = re.sub(r'\s*,?\s+=\s+', ', ', s)
    return re.sub(r'\s{2,}', ' ', s)
# who else used a word, and which book says so
SOURCES = re.compile(r'\b(?:elsewhere|compare|see|si vera|lectio|LXX|LS|MM|WM|VGT|Lft|writers|exx|Mac|[1-4]?Esdras|Homer|Hesiod|Herodotus|Xenophon|Plato|Aristotle|Polybius|Plutarch|Thu[ces]|Thucydides|Isocr|Phalar|Inscr|Hort|Euripides|Sophocles|Aristophanes|Demosthenes|Luc|Æsch\w*|Theophr|Diod|Dioscor|Strab|Pind|Galen|Hipp|Arrian|Epict|Josephus|FlJ|Philo|Talmud|Late Hebrew|Syriac|Mandaean|Assyrian)\b|\bll?\. ?with')
ABBREVIATED = re.compile(r'(?!God|Jew)[1-4]?[A-Z][a-z]{0,2}\.?|\W*|mg\.?')
def uncited(s):
    """Without the scholar's asides: "a body (Plato, and elsewhere): opposite" is "a body", and "(i.e. the adversary, as in LXX)" loses its end."""
    def one(m):
        said = re.split(r'\s*[;,]\s*', m[2])
        keep = said[:next((i for i, x in enumerate(said) if SOURCES.search(x)), len(said))]       # what follows one belongs to it
        while keep and ABBREVIATED.fullmatch(keep[-1]): keep.pop()
        if len(keep) == len(said): return m[0]
        return f'{m[1]}({", ".join(keep)})' if re.search('[a-z]{3}', ' '.join(keep)) else ''
    s = re.sub(r'\(?__\(\w+\)\s*', '', s).replace('(s)', 's')
    s = re.sub(r'(\s*)\(([^()]*)(?:\)|$)', one, s)
    s = re.sub(r'[:;,]\s*(?:[1-4]?[A-Z][a-z]{0,2}\.?,?\s+)+ll?\. ?with.*$', '', s)
    s = re.sub(r',?\s*\bll?\. ?with\b(?: above)?', '', s)
    s = re.sub(r'[\s,;:]*\[[^\]]*$', '', s)
    at = []                                                                      # a bracket that lost its other half
    for i, c in enumerate(s):
        if c == '(': at.append(i)
        elif c == ')' and at: at.pop()
        elif c == ')': return uncited(s[:i] + s[i + 1:])
    if at: s = s[:at[0]]
    s = re.sub(r'(?:[:;]\s*opposite|[:;,]\s*(?:figuratively|literally|absolutely|absol|metaphorically|followed|elsewhere|sc|that is))[\s,;:.]*$', '', s, flags=re.I)
    return '' if re.fullmatch(r'\W*(?:periphr|absol|sc|followed|compare|elsewhere)\W*|[<>].*', s, re.I) else s
def short(text, limit=120):
    """What a line means, in a few words: up to its first verse, without the Hebrew and Greek."""
    s = text.split('{')[0]
    s = re.sub(r'^Subject \W*\(אלהים\)\S*', 'Subject God', s)                    # "remember": I human, II subject יהוה
    s = re.sub(r'\((?:[^()]*(?:' + NOT_LATIN + r'|\d)[^()]*)\)', '', s)          # (compare ..., 53)
    bold = [b for b in (unmarked(b).strip(' ,;:.=') for b in re.findall(r'\*([^*]+)\*', s)) if b]
    s = plain(s)
    m = re.search(NOT_LATIN, s)
    if m: s = s[:m.start()]
    s = re.sub(r'\([^)]*$', '', s)                                               # a bracket cut open
    s = re.sub(r'\s+([,;:.)\]])', r'\1', s)
    if re.search(r'= classical Greek\s*$', s): s = ', '.join(dict.fromkeys(bold))  # the same as an older word, which was cut off
    s = unmarked(s)
    s = re.sub(LOOSE, '', s)
    s = re.sub(r'^[\s,;:.=—–)\]-]+', '', s)
    s = re.sub(r'^objects? (?=[a-z])', 'of ', s).replace('afficted', 'afflicted').replace('denyiyig', 'denying')
    s = re.sub(r'(?:(?:^|[\s,;:]+)(?:(?:followed by|with|and) )*(?:subject|object|accusative|clause|absolute|construct|individual|infinitive|(?<!the )article|suffix)(?: of (?:thing|person)s?)?)+$', '', s)      # what was before a list of verses
    s = re.sub(LOOSE, '', s)
    s = re.sub(r',?\s+\d+ t\b\.?', '', s)                                       # "70 t.": how many times
    if re.search(r'^[Tt]he$|\bl\.c\.|\binterpretations\b|^(?:Hebrew text|LXX|Qere|Ketiv)$', s): return ''
    m = re.search(r'[a-z]{3}\.\s+(?=[A-Z])', s)
    if m: s = s[:m.end()].strip()
    s = re.sub(r'(?:[\s,;:.=—–-]|\b(?:and|compare|see)\b)+$', '', uncited(s))
    if len(s) > limit or not re.search(r'[A-Za-z]{2}', s):
        s = ', '.join(dict.fromkeys(bold)) if bold and re.search(r'[A-Za-z]{2}', ' '.join(bold)) else s
    if len(s) > limit:
        cut = max(s.rfind(c, 40, limit) for c in ',;')
        s = uncited(s[:cut] if cut > 0 else s[:s.rfind(' ', 0, limit)] + '…')
    s = s.strip(' ,;:.')
    if s == 'id': return ''                                                     # the same as the word above it, in the book
    return s + '.' * s.endswith(' etc') if re.search(r'[A-Za-z]{2}', s) else ''

# ---------------------------------------------------------------- Hebrew
STEM_NAMES = {'Qal': 'Qal', 'Niph`al': 'Niphal', "Niph'al": 'Niphal', 'Pi`el': 'Piel', 'Pu`al': 'Pual', 'Hiph`il': 'Hiphil', 'Hoph`al': 'Hophal', 'Hithpa`el': 'Hithpael'}
class BDB(HTMLParser):
    LEVEL = {'section': 0, 'stem': 0, 'sense': 1, 'subsense': 2, 'point': 3}
    SKIP = {'h1', 'language', 'hr', 'entry'}
    BOLD = {'primary', 'gloss', 'highlight'}
    TYPO = {'desscrip': 'descrip', 'glopss': 'gloss', 'priamry': 'primary', 'hgloss': 'gloss', 'glos': 'gloss', 'sunsense': 'subsense', 'subsenses': 'subsense', 'subsenseb': 'subsense', 'ste': 'stem'}
    def __init__(self, fix):
        super().__init__(convert_charrefs=True)
        self.fix, self.lang, self.pos = fix, '', ''
        self.lines, self.stack, self.skip, self.label, self.ref, self.bold = [[None, '', '']], [], 0, None, None, 0
        self.hold, self.primary = None, []
    def out(self, s): self.lines[-1][2] += s
    cite, mute, inside = None, False, False
    def handle_starttag(self, t, a):
        t = self.TYPO.get(t, t); a = dict(a)
        if t == 'language': self.hold = ''
        elif t in self.SKIP: self.skip += t != 'hr'
        elif t == 'div':
            c = (a.get('class') or '').replace('>', '').replace('tem', 'stem').replace('sstem', 'stem')
            self.stack.append(c); self.lines.append([self.LEVEL.get(c, 1), '', ''])
        elif t in ('section', 'stem', 'sense', 'subsense'):
            # it names the line it opens. Further on it's only being mentioned: "read perhaps Niphal", "see 2 d"
            if not self.lines[-1][1] and not re.search(r'\w', self.lines[-1][2]): self.label = ''
        elif t == 'lookup' and self.cite is None:
            k = (re.search(r"bdbabb\('(.*?)'\)", a.get('onclick') or '') or [None, ''])[1]
            self.cite = VERSIONS.get(k, k); self.out(' ' if k in VERSIONS else ' \ue000')
            if k in VERSIONS: self.out(self.cite + ' '); self.mute = True
        elif t == 'ref':
            try:
                b, c, v = (int(a[k]) for k in ('b', 'cbegin', 'vbegin')); e = int(a.get('vend') or v) if a.get('cend') in (None, a['cbegin']) else v
                self.ref = self.fix(b * 1000000 + c * 1000 + v) if b <= 66 else None
                if self.ref: self.out(f' {{{self.ref}}} ')
                self.ref = True
            except (KeyError, ValueError): self.ref = None
        elif t in self.BOLD:
            if not self.bold: self.out('*')
            self.bold += 1
        elif t == 'sup' or t == 'p': self.out(' ')
        elif t == 'pos' and not self.pos: self.hold = ''
        if t == 'primary': self.primary.append(''); self.inside = True
        if t == 'sub': self.mute = True
    def handle_endtag(self, t):
        t = self.TYPO.get(t, t)
        if t == 'language': self.lang, self.hold = self.hold or '', None
        elif t in self.SKIP: self.skip = max(0, self.skip - 1)
        elif t == 'div':
            if self.stack: self.stack.pop()
            back = next((self.LEVEL[c] for c in reversed(self.stack) if c in self.LEVEL), None)
            self.lines.append([back, '', ''])          # what follows belongs to the level around it
        elif t in ('section', 'stem', 'sense', 'subsense'):
            if self.label is not None: self.lines[-1][1] = re.sub(r'\s+', ' ', self.label).strip(); self.label = None
        elif t == 'ref': self.ref = None
        elif t == 'lookup' and self.cite is not None:
            if not self.mute: self.out('\ue001 ')
            self.cite, self.mute = None, False
        elif t == 'sub': self.mute = False
        elif t in self.BOLD and self.bold:
            self.bold -= 1
            if not self.bold: self.out('*')
            if t == 'primary': self.inside = False
        elif t == 'pos' and self.hold is not None: self.pos, self.hold = re.sub(r'\s+', ' ', self.hold).strip(), None
    def handle_data(self, d):
        d = re.sub('[\x80-\x9f\xad]', '', letters(d.translate(MARKS)))
        if self.label is not None: self.label += d
        elif self.hold is not None:
            self.hold += d
        elif self.skip or self.ref or self.mute: return
        else:
            self.out(d)
            if self.inside: self.primary[-1] += d

# a stem opens with its forms (Perfect 3 masculine ...), which aren't a meaning
FORMS = re.compile(r'(?:only )?(?:Perfect|Imperfect|Imperative|Infinitive|Participle|Passive participle|Active participle|Perf|Impf|[123] (?:masculine|feminine|singular|plural)|(?:masculine|feminine) (?:singular|plural))\b', re.I)
def sense(t):
    """The meaning ahead of the forms, as in "be a special friend; — Perfect 3 masculine singular"."""
    if FORMS.match(plain(t)): return ''
    m = next((m for m in re.finditer(r'[;,:.]\s*(?:—\s*)?|\s+—\s*', t) if FORMS.match(plain(t[m.end():]))), None)
    return short(t[:m.start()] if m else t)
def after_forms(t):
    """What a form of the verb means when that comes after its spellings: "Imperfect …; — be buried". Not when it's a verse put into English."""
    m = re.search(r'—\s*\*([^*]+)\*', t) or re.search(r'\*([^*]+)\*', t)
    g = unmarked(m[1]).strip(' ,;:.=…') if m else ''
    if len(g) > 60 or not re.search('^[a-z]{3}|^be ', g) or re.search(NOT_LATIN, g) or re.search(r'\bparticiple|\b(?:active|passive)\b', g, re.I): return ''
    return '' if re.match(r'(?:and|the|how|because|before me|myself|wilt|hast|have|art|am|may|his|her|him|she|they|their|thou|thy|you|your|our|its|who|which|that|this|when|with|for|from|not|was|were|are|is|has|had|hath|will|shall|let|all|one)\b', g) else g
def bdb(source, fix):
    """One entry's page. fix(verse) -> the verse in our numbering."""
    p = BDB(fix); p.feed(source); p.close()
    lines = []
    for depth, label, text in p.lines:
        text = tidy(headword(uncite(text))).lstrip('—–- ')
        if not label and not re.search(r'\w', plain(text)): 
            if '{' not in text: continue
        label = STEM_NAMES.get(label, label).strip(' .')
        if depth is not None and not label and lines and lines[-1][0] is not None:      # the rest of the sense above
            lines[-1][2] = f'{lines[-1][2]} {text}'.strip(); continue
        lines.append([depth, label, text])
    head = lines.pop(0)[2] if lines and lines[0][0] is None else ''
    out = [[d if d is not None else 0, l, sense(t), t] for d, l, t in lines]
    for i, l in enumerate(out):
        under = i + 1 < len(out) and out[i + 1][0] > l[0]
        if not l[2] and not under and (l[1] in STEM_NAMES.values() or '`' in l[1]): l[2] = after_forms(l[3])
    # I and II, or A and B, stand level with each other, though the source sometimes has the second further in
    tops = [l for l in out if re.fullmatch('[IVX]+|[AB]', l[1])]
    for l in tops: l[0] = min(x[0] for x in tops)
    low = min((d for d, *_ in out), default=0)
    number = None
    for l in out:
        l[0] = 0 if l[1] in STEM_NAMES.values() else l[0] - low
        # the source sometimes has a, b beside the 1 they belong under
        if re.fullmatch(r'\d+', l[1]): number = l[0]
        elif re.fullmatch('[a-z]', l[1]) and l[0] == number: l[0] += 1
        elif not re.fullmatch('[a-z]', l[1]): number = None
    main = next((m.strip(' ,;') for m in (re.sub(r'\s+', ' ', x) for x in p.primary) if re.search('[A-Za-z]', m) and m.strip(' .') != 'id'), '').replace('. . .', '…')
    return dict(lang=p.lang, pos=p.pos, main=main, head=head, lines=out)

# ---------------------------------------------------------------- Greek
BOOKS = {b: i + 1 for i, b in enumerate('Gen Exo Lev Num Deu Jos Jdg Rut 1Sa 2Sa 1Ki 2Ki 1Ch 2Ch Ezr Neh Est Job Psa Pro Ecc Sng Isa Jer Lam Ezk Dan Hos Jol Amo Oba Jon Mic Nam Hab Zep Hag Zec Mal Mat Mrk Luk Jhn Act Rom 1Co 2Co Gal Eph Php Col 1Th 2Th 1Ti 2Ti Tit Phm Heb Jas 1Pe 2Pe 1Jn 2Jn 3Jn Jud Rev'.split())}
BOOKS.update(Jude=65)
def places(r):
    """'Luk.19.12, 15; 22.3' -> verse ids"""
    m = re.match(r'\s*(\w+)\.(.*)', r)
    if not m or m[1] not in BOOKS: return []
    b, chap, out = BOOKS[m[1]], 1 if m[1] in ('Jude', 'Jud', 'Phm', '2Jn', '3Jn', 'Oba') else None, []
    for bit in re.split(r'[;,]', m[2]):
        n = re.match(r'\s*(?:(\d+)\.)?(\d+)', bit)
        if not n: continue
        if n[1]: chap = int(n[1])
        if chap: out.append(b * 1000000 + chap * 1000 + int(n[2]))
    return out
FULL = {'Hom.': 'Homer', 'Hdt.': 'Herodotus', 'Att.': 'Attic Greek', 'Plat.': 'Plato', 'Xen.': 'Xenophon', 'Arist.': 'Aristotle', 'Polyb.': 'Polybius', 'Plut.': 'Plutarch', 'Thuc.': 'Thucydides', 'Eur.': 'Euripides', 'Soph.': 'Sophocles', 'Aristoph.': 'Aristophanes', 'Dem.': 'Demosthenes', 'vernac.': 'everyday', 'absol.': 'absolutely', 'metaph.': 'metaphorically', 'prop.': 'properly', 'intrans.': 'intransitive', 'trans.': 'transitive', 'esp.': 'especially', 'pl.': 'plural', 'sing.': 'singular', 'freq.': 'frequent', 'pass.': 'passive', 'mid.': 'middle', 'act.': 'active', 'pers.': 'person', 'perh.': 'perhaps', 'prob.': 'probably', 'adv.': 'adverb', 'adj.': 'adjective', 'subst.': 'as a noun', 'anarth.': 'without the article', 'indir.': 'indirect', 'plpf.': 'pluperfect', 'relat.': 'relative', 'praes.': 'present', 'ref.': 'reference', 'reflex.': 'reflexive', 'spec.': 'specifically', 'indef.': 'indefinite', 'prep.': 'preposition', 'pron.': 'pronoun', 'inf.': 'infinitive', 'ptcp.': 'participle', 'neut.': 'neuter', 'masc.': 'masculine', 'fem.': 'feminine', 'neg.': 'negative', 'opp.': 'opposite', 'lit.': 'literally', 'fig.': 'figuratively', 'meton.': 'extension', 'cl.': 'classical Greek', 'exc.': 'except', 'cf.': 'compare', 'al.': 'and elsewhere', 'mult.': 'and many more', 'fut.': 'future', 'pres.': 'present', 'pf.': 'perfect', 'impf.': 'imperfect', 'aor.': 'aorist', 'indic.': 'indicative', 'subjc.': 'subjunctive', 'imperat.': 'imperative', 'compar.': 'comparative', 'superl.': 'superlative', 'interrog.': 'interrogative', 'impers.': 'impersonal', 'poss.': 'possessive', 'demonstr.': 'demonstrative', 'dimin.': 'diminutive', 'sc.': 'that is', 'supr.': 'above', 'infr.': 'below', 'bibl.': 'biblical', 'eccl.': 'church', 'art.': 'article', 'pred.': 'predicate', 'obj.': 'object', 'nom.': 'nominative', 'voc.': 'vocative', 'constr.': 'construction', 'seq.': 'followed by', 'indecl.': 'indeclinable', 'Lat.': 'Latin', 'Heb.': 'Hebrew', 'Aram.': 'Aramaic', 'Gk.': 'Greek', 'Syn.': 'Synonyms', 'SYN.': 'Synonyms', 'freq': 'frequent'}
def spell(s):
    def one(m):
        w = m[0]; f = FULL.get(w) or FULL.get(w[0].lower() + w[1:])
        if not f: return w
        f = f[0].upper() + f[1:] if w[0].isupper() else f
        return f + ('.' if re.match(r'\s*$|\s+[A-Z(\[]', s[m.end():]) and not re.match(r'\s*\(', s[m.end():]) else '')
    s = re.sub(r'(?<![\w.])[A-Za-z]+\.(?=[\s,;:)*\]]|$)', one, s)
    s = re.sub(r'\b(as|with|before|after|and|where|introducing|preceding|following) as a noun', lambda m: 'as a noun' if m[1] == 'as' else m[1] + ' a noun', re.sub(r'\b(a|another|neuter|participial) as a noun', r'\1 noun', re.sub(r'\b([Aa])s as a noun', r'\1s a noun', s)))
    s = re.sub(r'([:;,] )?\bC\. (?=(?:double )?(?:accus|gen|dat|infin|partic|person|thing))', lambda m: m[1] + 'with ' if m[1] else 'With ', s).replace('withaccusative', 'with accusative')     # Latin cum
    s = re.sub(r'\b(1st|2nd|3rd|[123]) of person\(s\)', r'\1 person', s)
    return re.sub(r'\b([Ww]ith) accusative of (person|thing)\(s\)', r'\1 a \2', s)
def level(label, seen):
    if re.fullmatch(r'[IVX]+\.', label): return 0
    if re.fullmatch(r'\d+\.?', label): return 1
    if re.fullmatch(r'\((i|ii|iii|iv|v|vi)\)', label) and (label == '(i)' or '(i)' in seen): return 2 if '(a)' not in seen else 3
    if re.fullmatch(r'\([a-z]\)', label): return 3 if '(i)' in seen else 2
    return 4
def abbott(source):
    s = source.replace('__(with)', '__(c)')                       # "c." was expanded to "with" by mistake
    s = re.sub(r'\s*\((AS|ML)\)\s*$', '', re.sub(r'<note.*?</note>', '', s, flags=re.S))
    s = re.sub(r"<ref='([^']*)'>(.*?)</ref>", lambda m: ' ' + ' '.join(f'{{{v}}}' for v in places(m[1])) + ' ' if places(m[1]) else m[2].translate(MARKS), s.translate(MARKS))
    s = re.sub(r'</?b>', '*', s)
    lines = [[None, '', '']]
    seen = set()
    for bit in re.split(r'<BR\s*/?>|<br\s*/?>|<re>|<lb\s*/?>', s, flags=re.I):
        m = re.match(r'\s*__(\([^)]{1,4}\)|[IVX]+\.|\d+\.?|[αβγδ])?\s*(.*)', bit, re.S)
        if m:
            l = m[1] or ''
            if re.fullmatch(r'[IVX]+\.', l): seen = set()
            if re.fullmatch(r'\d+\.?', l): seen = set()
            if re.fullmatch(r'\(i[iv]+\)', l) and '(i)' in seen: seen -= {x for x in seen if re.fullmatch(r'\([a-h]\)', x)}
            seen.add(l); lines.append([level(l, seen), l, m[2]])
        else: lines.append([None, '', bit])
    out, head = [], []
    for d, l, t in lines:
        t = tidy(re.sub(r'\s*:\s*$', '', spell(html.unescape(re.sub(r'<[^>]+>', '', t)))))
        if not re.search(r'\w', plain(t)) and not l: continue
        if d is None and not out and (not head or not re.match(r'\*(?!\S*' + NOT_LATIN + ')', t)): head.append(t); continue
        out.append([d if d is not None else 0, l.strip('.'), '' if t.startswith('Synonyms') else short(t), t])
    for l in out: l[1] = l[1].strip('()')
    # a lone meaning ahead of the numbers stands above them
    if any(d for d, *_ in out) and not any(l and d == 0 for d, l, *_ in out): out = [[max(0, d - 1) if l else 0, l, s, t] for d, l, s, t in out]
    return dict(head=' '.join(head), lines=out)
