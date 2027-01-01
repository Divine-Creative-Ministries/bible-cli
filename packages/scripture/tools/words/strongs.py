"""Strong's dictionaries, read from their public files into plain fields.

Greek:  github.com/morphgnt/strongs-dictionary-xml (CC0). Hebrew: github.com/openscriptures/HebrewLexicon (CC BY 4.0).
A definition keeps its links to other words as [[H7218|רֹאשׁ]].
"""
import re, html
from collections import defaultdict

def key(letter, n): return f'{letter}{int(n):04d}'
def tidy(s):
    s = html.unescape(re.sub(r'<[^>]+>', '', s))
    s = re.sub(r'\s+', ' ', s).strip()
    s = re.sub(r'\s+([,;:.)\]])', r'\1', s)
    return s.strip(' ;')
def usage(s):
    """The KJV's words for it. X and + are Strong's own shorthand; the page has no room to explain them."""
    s = re.sub(r'^\s*:?--', '', tidy(s)).strip(' .')
    s = re.sub(r'(^|[\s(])[X×+]\s+', r'\1', s)
    return re.sub(r'\s+', ' ', s).replace('natins', 'nations')

def greek(path):
    t = open(path, encoding='utf8').read()
    raw, out = {}, {}
    for m in re.finditer(r'<entry strongs="(\d+)">(.*?)</entry>', t, re.S): raw[int(m[1])] = m[2]
    lemma = {n: (re.search(r'<greek [^>]*unicode="([^"]+)"', e) or [None, ''])[1] for n, e in raw.items()}
    def links(s):
        def one(m):
            n, he = int(re.search(r'strongs="(\d+)"', m[0])[1]), 'HEBREW' in m[0]
            return f'[[{key("H" if he else "G", n)}]]'
        s = re.sub(r'<strongsref [^>]*/>', one, s)
        return re.sub(r'<greek [^>]*unicode="([^"]+)"[^>]*/>', r'\1', s)
    for n, e in raw.items():
        if not lemma[n]: continue
        g = re.search(r'<greek [^>]*translit="([^"]*)"', e)
        p = re.search(r'<pronunciation strongs="([^"]*)"', e)
        def field(tag):
            m = re.search(rf'<{tag}>(.*?)</{tag}>', e, re.S)
            return tidy(links(m[1])) if m else ''
        kjv = re.search(r'<kjv_def>(.*?)</kjv_def>', e, re.S)
        out[key('G', n)] = dict(lemma=lemma[n], translit=g[1] if g else '', say=p[1] if p else '', origin=field('strongs_derivation'), means=field('strongs_def'), kjv=usage(links(kjv[1])) if kjv else '')
    return out

# Strong wrote samekh with a cedilla, and the marks for aleph and ayin are in few fonts
OURS = str.maketrans('çÇʼʻ', 'sS’‘')
def hebrew(path):
    t = open(path, encoding='utf8').read()
    out = {}
    for m in re.finditer(r'<entry id="H(\d+)">(.*?)</entry>', t, re.S):
        n, e = m[1], m[2]
        w = re.search(r'<w ([^>]*)>([^<]*)</w>', e)
        a = dict(re.findall(r'([\w:]+)="([^"]*)"', w[1]))
        def field(tag):
            f = re.search(rf'<{tag}>(.*?)</{tag}>', e, re.S)
            if not f: return ''
            s = re.sub(r'<w src="([HG])(\d+)"[^>]*>[^<]*</w>', lambda x: f'[[{key(x[1], x[2])}]]', f[1])
            return usage(s) if tag == 'usage' else tidy(s)
        out[key('H', n)] = dict(lemma=w[2].strip(), translit=a.get('xlit', '').translate(OURS), say=a.get('pron', ''), origin=field('source'), means=field('meaning'), kjv=field('usage'), aramaic=a.get('xml:lang') == 'arc')
    return out

def refs(entry): return set(re.findall(r'\[\[([HG]\d{4})\]\]', entry['origin'] + entry['means'])) if entry else set()
def kin(entries):
    """akin(a, b): a's entry leads to b's within three steps. A number that isn't Strong's own can't be checked: None."""
    near = defaultdict(set)
    for s, e in entries.items():
        for r in refs(e): near[s].add(r); near[r].add(s)
    def akin(a, b):
        if b not in entries: return None
        seen = {a}
        for _ in range(3): seen |= {x for s in seen for x in near[s]}
        return b in seen
    return akin
