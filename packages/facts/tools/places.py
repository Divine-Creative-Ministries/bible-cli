"""
Every place the Bible names, and where it was, out of OpenBible.info's Bible Geocoding Data (CC BY 4.0).

Its makers counted what some seventy atlases, dictionaries and commentaries say about each place, so a
spot comes with how sure they are of it, from 0 to 1000, and with the other spots that were suggested.

What doesn't come along: the outlines drawn from OpenStreetMap, which have a license of their own
(ODbL), and the words our four Bibles don't have as a place there.
"""
import json
import math
import re
from collections import Counter, defaultdict

KINDS = {
    'settlement': 'City or town', 'district in settlement': 'Part of a city', 'region': 'Region', 'people group': 'Region', 'island': 'Island',
    'mountain': 'Mountain', 'hill': 'Hill', 'mountain range': 'Mountains', 'mountain ridge': 'Ridge', 'mountain pass': 'Mountain pass', 'cliff': 'Cliff', 'rock': 'Rock',
    'promontory': 'Cape', 'valley': 'Valley', 'wadi': 'Streambed', 'river': 'River', 'canal': 'Canal', 'ford': 'River crossing', 'body of water': 'Sea or lake',
    'spring': 'Spring', 'pool': 'Pool', 'well': 'Well', 'campsite': 'Camp on the way out of Egypt', 'gate': 'Gate', 'structure': 'Building', 'fortification': 'Fortress',
    'altar': 'Altar', 'hall': 'Hall', 'room': 'Room', 'tree': 'Tree', 'field': 'Field', 'garden': 'Garden', 'forest': 'Forest', 'natural area': 'Area', 'road': 'Road',
    'stone heap': 'Heap of stones', 'mine': 'Mine',
}
# Shapes are only for what covers ground. A town with a rough outline is still a dot.
WIDE = {'region', 'people group', 'island', 'mountain range', 'valley', 'natural area', 'body of water', 'forest', 'river', 'road', 'wadi'}
# The words for the people of a place, and not for the place.
PEOPLE = re.compile(r'(?:ites?|eans?|ians?|enes?|Jews?|Jewish|Greeks?|Cretans|Philistines?|Israel|Hadadezer)$')
IS_PLACE = re.compile(r'^(?:Chinnereth|Gethsemane|Cyrene|Mitylene)$')
# In a verse here and there one Bible has another place's name. It's this one's name too when at least this many do.
SHARE = .08
# People and other things that stand where some Bibles have the place.
# Huzzab, in the King James's Nahum 2:7, is a queen or a verb, depending on whom you ask.
NOT_ITS_NAME = {('Edom', 'Esau'), ('Nineveh', 'Huzzab'), ('Bethlehem', 'city of David'), ('Bethlehem', 'City of David'), ('Jerusalem', 'daughter of Judah')}
# Too plain to be what a card is called.
PLAIN = {'Sea', 'River', 'South', 'North', 'East', 'West', 'Desert', 'Valley'}
# One of two with the same name, that every one of its verses calls something more.
CALLED = {'moab-2': 'Plains of Moab'}
# Where to tell people the well-known ones of a name apart, when OpenBible.info doesn't say.
WHICH = {'antioch-1': 'in Syria', 'antioch-2': 'in Pisidia', 'bethlehem-1': 'in Judah', 'bethlehem-2': 'in Zebulun', 'bethany-1': 'near Jerusalem', 'bethany-2': 'beyond the Jordan', 'succoth-1': 'east of the Jordan', 'succoth-2': 'in Egypt'}
# Names whose place is a reading of the text and not a find, said in our own words. They have no map.
SAYS = {
    'babylon-2': 'Most scholars read this as a name for Rome, where Peter was writing from.',
    'babylon-3': 'Most scholars read this as a name for Rome. Others read it as a symbol, and not one place.',
}
# Right by a line on the map, and well known to be on this side of it.
COUNTRY = {'Dan': 'Israel'}
SOFT = (15, 50, 85)    # of the outlines a region comes in, by how many of the maps have it there


def tidy(name):
    return re.sub(r' \d+$', '', name)


def links(text):
    return re.sub(r'<[^>]+>', '', text or '')


def far(a, b):
    """Kilometers between two points."""
    (x1, y1), (x2, y2) = [(math.radians(p[0]), math.radians(p[1])) for p in (a, b)]
    h = math.sin((y2 - y1) / 2) ** 2 + math.cos(y1) * math.cos(y2) * math.sin((x2 - x1) / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(h))


# ---------------------------------------------------------------- outlines

def inside(point, ring):
    x, y = point[:2]
    hit = False
    for (x1, y1), (x2, y2) in zip(ring, ring[1:] + ring[:1]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            hit = not hit
    return hit


def thin(points, off):
    """Douglas-Peucker: the points a line needs to stay within `off` degrees of itself."""
    if len(points) < 3:
        return points
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    todo = [(0, len(points) - 1)]
    while todo:
        a, b = todo.pop()
        (x1, y1), (x2, y2) = points[a], points[b]
        dx, dy = x2 - x1, y2 - y1
        long = dx * dx + dy * dy
        worst, at = off * off, 0
        for i in range(a + 1, b):
            x, y = points[i]
            t = max(0, min(1, ((x - x1) * dx + (y - y1) * dy) / long)) if long else 0
            d = (x - x1 - t * dx) ** 2 + (y - y1 - t * dy) ** 2
            if d > worst:
                worst, at = d, i
        if at:
            keep[at] = True
            todo += [(a, at), (at, b)]
    return [p for p, k in zip(points, keep) if k]


def thin_ring(ring, off):
    ring = [tuple(p[:2]) for p in ring]
    if ring[0] == ring[-1]:
        ring = ring[:-1]
    half = len(ring) // 2
    out = thin(ring[:half + 1], off)[:-1] + thin(ring[half:] + ring[:1], off)[:-1]
    return out if len(out) > 2 else ring


def outline(path):
    """The soft edges of a region (three of them, widest first), or the one rough edge it has. Or a line."""
    f = json.load(open(path))
    g, p = f['geometry'], f.get('properties', {})
    parts = [g] if g['type'] != 'GeometryCollection' else g['geometries']
    rings, lines = [], []
    for q in parts:
        c = q['coordinates']
        if q['type'] == 'Polygon':
            rings.append(c[0])
        elif q['type'] == 'MultiPolygon':
            rings += [r[0] for r in c]
        elif q['type'] == 'LineString':
            lines.append(c)
        elif q['type'] == 'MultiLineString':
            lines += c
    if lines:
        return {'line': [[[round(x, 3), round(y, 3)] for x, y in thin([tuple(a[:2]) for a in line], .01)] for line in lines]}
    if not rings:
        return None
    if p.get('format') == 'isobands' and len(rings) > 1:
        low, high = p.get('min_confidence', 10), p.get('max_confidence', 90)
        # nested, so the widest is the one the fewest maps agree on
        rings.sort(key=lambda r: -abs(area(r)))
        step = (high - low) / (len(rings) - 1)
        rings = [rings[i] for i in dict.fromkeys(max(0, min(len(rings) - 1, round((s - low) / step))) for s in SOFT)]
        soft = True
    else:
        soft = False
    xs = [a[0] for r in rings for a in r]
    ys = [a[1] for r in rings for a in r]
    off = max(max(xs) - min(xs), max(ys) - min(ys)) / 220
    places = 4 if off < .002 else 3
    return {'ring' if not soft else 'soft': [[[round(x, places), round(y, places)] for x, y in thin_ring(r, off)] for r in rings]}


def area(ring):
    return sum(x1 * y2 - x2 * y1 for (x1, y1, *_), (x2, y2, *_) in zip(ring, ring[1:] + ring[:1])) / 2


# ---------------------------------------------------------------- today

class Today:
    """Which country a spot is in now. Where that's argued over, the plain name of the area, or nothing."""

    AREAS = {'West Bank': 'the West Bank', 'Gaza': 'the Gaza Strip', 'Golan Heights': 'the Golan Heights', 'UNDOF Zone': 'the Golan Heights',
             'East Jerusalem': '', "No Man's Land (Fort Latrun)": '', "No Man's Land (Jerusalem)": '', 'Mount Scopus': '', 'Shebaa Farms': ''}
    CALLED = {'Republic of Serbia': 'Serbia', 'Northern Cyprus': 'Cyprus', 'Cyprus No Mans Area': 'Cyprus', 'Dhekelia Sovereign Base Area': 'Cyprus',
              'Akrotiri Sovereign Base Area': 'Cyprus', 'Palestine': '', 'United Republic of Tanzania': 'Tanzania'}

    def __init__(self, countries, areas):
        def shapes(path, name, wanted=None):
            out = []
            for f in json.load(open(path))['features']:
                n = f['properties'].get(name)
                if wanted is not None and n not in wanted:
                    continue
                g = f['geometry']
                for poly in [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']:
                    ring = [tuple(p[:2]) for p in poly[0]]
                    xs, ys = [p[0] for p in ring], [p[1] for p in ring]
                    if max(xs) > -20 and min(xs) < 90 and max(ys) > 0 and min(ys) < 60:
                        out.append((n, (min(xs), min(ys), max(xs), max(ys)), ring, [[tuple(p[:2]) for p in hole] for hole in poly[1:]]))
            return out
        self.areas = shapes(areas, 'BRK_NAME', self.AREAS)
        # the bits that are argued over come first, and the small ones before the big ones around them
        self.areas.sort(key=lambda s: (s[1][2] - s[1][0]) * (s[1][3] - s[1][1]))
        self.countries = shapes(countries, 'ADMIN')

    def by_a_line(self, p, km=1):
        """Whether a line that's argued over runs within a kilometer. The map isn't fine enough to say which side it's on."""
        wide = math.cos(math.radians(p[1])) * 111
        for _, (x1, y1, x2, y2), ring, _ in self.areas:
            if not (x1 - .1 < p[0] < x2 + .1 and y1 - .1 < p[1] < y2 + .1):
                continue
            for (ax, ay), (bx, by) in zip(ring, ring[1:] + ring[:1]):
                ax, ay, bx, by = (ax - p[0]) * wide, (ay - p[1]) * 111, (bx - p[0]) * wide, (by - p[1]) * 111
                dx, dy = bx - ax, by - ay
                long = dx * dx + dy * dy
                t = max(0, min(1, -(ax * dx + ay * dy) / long)) if long else 0
                if math.hypot(ax + t * dx, ay + t * dy) < km:
                    return True
        return False

    def spread(self, ring):
        """The countries a region reaches into, the one with most of it first."""
        xs, ys = [p[0] for p in ring], [p[1] for p in ring]
        count = Counter()
        for i in range(24):
            for j in range(24):
                p = (min(xs) + (i + .5) / 24 * (max(xs) - min(xs)), min(ys) + (j + .5) / 24 * (max(ys) - min(ys)))
                if inside(p, ring):
                    count[self.find(p)] += 1
        del count['']
        return [n for n, k in count.most_common() if k / sum(count.values()) >= .1]

    def find(self, p):
        for shapes, called in ((self.areas, self.AREAS), (self.countries, self.CALLED)):
            for name, (x1, y1, x2, y2), ring, holes in shapes:
                if x1 <= p[0] <= x2 and y1 <= p[1] <= y2 and inside(p, ring) and not any(inside(p, h) for h in holes):
                    return called.get(name, name)
        return ''


# ---------------------------------------------------------------- the places

def finder(names):
    names = sorted(names, key=lambda n: (-len(n), n))
    return re.compile(r'(?<![\w-])(?:%s)(?![\w-]|[’\']\w\w)' % '|'.join(re.escape(n).replace('\\ ', r'[\s-]+').replace('\\-', r'[\s-]') for n in names))


def read(folder, texts, today, shapes):
    ancient = [json.loads(line) for line in open(f'{folder}/ancient.jsonl', encoding='utf-8')]
    modern = {m['id']: m for m in (json.loads(line) for line in open(f'{folder}/modern.jsonl', encoding='utf-8'))}
    by_id = {a['id']: a for a in ancient}
    out, dropped = {}, defaultdict(list)
    letters = lambda n: re.sub(r'[^a-z]', '', n.lower())
    whose = {tidy(a['friendly_id']) for a in ancient} | {'Judah', 'Juda', 'Israel'}
    for a in ancient:
        listed = a.get('verses', [])
        if not listed:
            dropped['no verses'].append(a['friendly_id'])
            continue
        top = a['identifications'][0]
        if top['id_source'] == 'special' and not re.match('unknown|appears', links(top['description'])):
            dropped['not a place'].append(a['friendly_id'])
            continue
        mine = tidy(a['friendly_id'])
        names = [n for n in a.get('translation_name_counts', {}) if IS_PLACE.match(n) or n == mine or not PEOPLE.search(n)]
        names = [n for n in names if (n[:1].isupper() or n.split()[-1][:1].isupper()) and (mine, n) not in NOT_ITS_NAME] or [mine]
        counts = a.get('translation_name_counts', {})
        many = sum(counts.values()) or 1
        own = [n for n in names if n not in whose or letters(n) in letters(mine) or letters(mine) in letters(n)]
        names = own + [n for n in names if n not in own and counts[n] / many >= SHARE]
        look, look_own = finder(names), finder(own or [mine])
        verses, said, first, surely = [], Counter(), Counter(), False
        for v in listed:
            n = int(v['sort'])
            here = [m.group(0) for t in texts.of for m in look.finditer(t.get(n, ''))]
            if here:
                verses.append(n)
                said.update(re.sub(r'\s+', ' ', h) for h in here)
                surely = surely or any(look_own.search(t.get(n, '')) for t in texts.of)
                first.update(m.group(0) for m in look.finditer(texts.of[0].get(n, '')))
        if not verses or not surely:
            dropped['not named in our Bibles'].append(a['friendly_id'])
            continue
        # as the BSB has it, unless that's only "the Sea"
        good = [n for n, _ in first.most_common() if n not in PLAIN and n[:1].isupper()]
        called = CALLED.get(a['url_slug']) or (mine if first[mine] or not good else re.sub(r'\s+', ' ', good[0]))
        # what each suggestion would make of it, in the order of the alphabet. When one of them is a town, that's what most of them say
        kind = 'settlement' if 'settlement' in a['types'] else next((t for t in a['types'] if t in KINDS), None)
        place = {'key': a['id'], 'slug': a['url_slug'], 'name': called, 'verses': sorted(verses), 'said': said, 'kind': KINDS.get(kind, 'Place'), 'type': kind, 'mine': mine}
        which = WHICH.get(a['url_slug']) or a.get('comment', '')
        if a['url_slug'] in WHICH or re.fullmatch(r'(?:in|of) [A-Z]?[\w ]{3,24}|Roman province', which):
            place['which'] = which
        if a['url_slug'] in SAYS:
            place['says'] = SAYS[a['url_slug']]
        spots = []
        for i in a['identifications']:
            if i['id_source'] == 'special':
                continue
            how = i.get('modifier')
            for r in i['resolutions'][:1]:
                if not r.get('lonlat'):
                    continue
                at = [round(float(x), 4) for x in r['lonlat'].split(',')]
                basis = modern.get(r.get('modern_basis_id'))
                score = i.get('score', {}).get('time_total', 0)
                words = links(i['description'])
                km = re.search(r'(\d+) (km|m) ', words)
                spots.append({
                    'at': at, 'score': score, 'how': how, 'words': words, 'basis': basis, 'source': i['id_source'], 'to': i['id'],
                    'km': (int(km[1]) / (1000 if km[2] == 'm' else 1)) if km else None, 'point': r.get('lonlat_type'), 'shape': r.get('geometry_id'),
                })
        # the same spot by two roads is one spot, and as sure as the surer of them
        seen = {}
        for s in sorted(spots, key=lambda s: -s['score']):
            first = seen.setdefault((round(s['at'][0], 3), round(s['at'][1], 3)), s)
            # Rhodes is an island and the town on it. Some scholars say the one and some the other, and nobody doubts where it is
            if first is not s and first['source'] == s['source'] == 'modern' and not first['how'] and not s['how']:
                first['score'] = min(first['score'] + s['score'], 1000)
        place['spots'] = [s for s in seen.values() if s['score'] > 0]
        out[a['id']] = place
    for p in out.values():
        for s in p['spots']:
            # a spot that goes by another place is no surer than that place's own
            if s['source'] == 'ancient' and s['how'] != '>' and s['to'] != p['key'] and s['to'] in by_id:
                s['score'] = min(s['score'], by_id[s['to']]['identifications'][0].get('score', {}).get('time_total', 0))
            if s['source'] == 'ancient' and s['how'] is None and re.match('another name', s['words']) and s['to'] in out:
                s['same'] = s['to']
            elif s['source'] == 'ancient' and s['to'] != p['key'] and s['to'] in by_id:
                s['by'] = tidy(by_id[s['to']]['friendly_id'])
                if s['to'] in out:
                    s['by'] = out[s['to']]['name']
                    s['near'] = s['to']
            s['name'] = s['basis']['friendly_id'] if s['basis'] else ''
            s['name'] = tidy(s['name'])
            s['country'] = COUNTRY.get(p['name']) or ('' if today.by_a_line(s['at']) else today.find(s['at']))
        p['spots'].sort(key=lambda s: -s['score'])
    used = {}
    for p in out.values():
        if p['type'] in WIDE and p['spots'] and p['spots'][0]['shape']:
            g = p['spots'][0]['shape']
            file = shapes.get(g)
            if file and g not in used:
                used[g] = outline(file)
            if used.get(g):
                p['shape'] = g
                rings = used[g].get('soft') or used[g].get('ring')
                if rings and p['type'] != 'body of water':
                    p['countries'] = today.spread(rings[min(1, len(rings) - 1)] if 'soft' in used[g] else rings[0])
    return out, used, dropped
