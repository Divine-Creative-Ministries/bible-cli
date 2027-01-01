"""
Makes packages/facts/data/*.json. See README.md here for what to download first.

    python3 -I make.py <folder with the downloads> <bible-core.db>
"""
import hashlib
import json
import os
import sqlite3
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import base as B       # noqa: E402
import people as P     # noqa: E402
import places as L     # noqa: E402

FROM, DB = sys.argv[1:3]
TO = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data')
ORDER = ['isobands', 'geometry']
SEXES = {'m': 0, 'f': 1, 'g': 2}


def steps(verses):
    out, last = [], 0
    for v in sorted(verses):
        out.append(v - last)
        last = v
    return out


def write(name, what):
    text = json.dumps(what, ensure_ascii=False, separators=(',', ':'))
    with open(os.path.join(TO, name), 'w', encoding='utf-8') as f:
        f.write(text + '\n')
    print(name, len(text) // 1024, 'KB', hashlib.sha256(text.encode()).hexdigest()[:12])


def bare(d):
    return {k: v for k, v in d.items() if v not in (None, '', [], 0, False)}


db = sqlite3.connect(f'file:{DB}?mode=ro', uri=True)
text = P.Text(db)

# ---------------------------------------------------------------- people
people = P.read(os.path.join(FROM, 'tipnr', 'tipnr.txt'))
ties, _ = P.families(people, text)
P.check_also(people, text)
outright = {**P.said_outright(people, text), **P.lands(people, text)}
named = [k for k, p in people.items() if not p['unnamed']]
# in the order of the Bible, so someone's number stays put when nothing before them changes
named.sort(key=lambda k: (min(people[k]['verses']), k))
number = {k: i for i, k in enumerate(named)}
rows = []
for k in named:
    p = people[k]
    family = [[number[o], what, verse, *([1] if maybe else [])] for o, (what, verse, maybe) in ties.get(k, {}).items() if o in number]
    rows.append(bare({
        'id': k, 'n': p['name'], 'as': [n for n, _ in p['also']], 'x': [n for n in p['finds'] if n not in [a for a, _ in p['also']]], 's': SEXES[p['sex']], 'r': P.role_of(k, p, text, outright),
        't': P.tribe_of(k, people, ties, text), 'v': steps(p['verses']), 'w': sorted(w for w in p['words'] if w), 'f': family,
    }))
write('people.json', rows)

# ---------------------------------------------------------------- places
more = P.Text(db)
more.of += [dict(db.execute('select verse_id, text from verse_texts where translation_id = ?', (t,))) for t in ('ASV', 'WEB')]
shapes = {}
folder = os.path.join(FROM, 'shapes')
for f in sorted((f for f in os.listdir(folder) if f.split('.')[1] in ORDER), key=lambda f: (ORDER.index(f.split('.')[1]), f)):
    shapes.setdefault(f.split('.')[0], os.path.join(folder, f))
today = L.Today(os.path.join(FROM, 'ne_10m_admin_0_countries.geojson'), os.path.join(FROM, 'ne_10m_admin_0_disputed_areas.geojson'))
places, outlines, _ = L.read(FROM, more, today, shapes)
order = sorted(places, key=lambda k: (places[k]['verses'][0], k))
number = {k: i for i, k in enumerate(order)}
rows = []
for k in order:
    p = places[k]
    spots = [bare({
        'at': s['at'], 'sure': s['score'], 'n': s['name'], 'c': s['country'], 'how': s['how'], 'km': s['km'],
        'same': number.get(s.get('same')), 'by': s.get('by'), 'by_id': number.get(s.get('near')), 'rough': s['point'] == 'representative point',
    }) for s in p['spots'][:8]]
    for s, was in zip(spots, p['spots']):
        # the first place is number 0, which isn't the same as none
        for to, key in (('same', 'same'), ('by_id', 'near')):
            if was.get(key) in number:
                s[to] = number[was[key]]
    others = [n for n, c in p['said'].most_common() if n != p['name']]
    if p['mine'] != p['name'] and p['mine'] not in others:
        others.append(p['mine'])
    rows.append(bare({
        'id': k, 'slug': p['slug'], 'n': p['name'], 'as': others, 'k': p['kind'], 'in': p.get('which'), 'says': p.get('says'), 'v': steps(p['verses']),
        'at': spots, 'many': len(p['spots']) if len(p['spots']) > 8 else 0, 'shape': p.get('shape'), 'now': p.get('countries'),
    }))
write('places.json', rows)
write('shapes.json', {k: v for k, v in outlines.items() if v and any(p.get('shape') == k for p in places.values())})
write('base.json', B.read(FROM, today))
