"""
The map under the places, out of Natural Earth (public domain): coasts, lakes, rivers, today's borders,
and the names of today's countries and cities. In two sizes: fine around the land of Israel, and
plainer from Spain to India.

Coasts and rivers are today's. Dams, their lakes and canals are left out, because they weren't there.
"""
import json
import re
from collections import Counter

from places import Today, inside, thin, thin_ring

FINE = (33.2, 28.9, 37.7, 35.0)
WIDE = (-10.5, 8.0, 78.0, 52.0)
# the names we use for a river that Natural Earth has in pieces, each in its own language
RIVERS = {'Jordan': 'Jordan', 'Nile': 'Nile', 'Damietta Branch': 'Nile', 'Rosetta Branch': 'Nile', 'Euphrates': 'Euphrates', 'Al Furat': 'Euphrates', 'Firat': 'Euphrates',
          'Tigris': 'Tigris', 'Dicle': 'Tigris', 'Shatt al Arab': 'Euphrates', 'El Bahr el Abyad': 'Nile', 'El Bahr el Azraq': 'Nile', 'Tevere': 'Tiber', 'Danube': 'Danube', 'Donau': 'Danube'}
CITIES = {'Bur Said': 'Port Said', 'Al Khalil': 'Hebron', 'Ṭarābulus': 'Tripoli', 'Icel': 'Mersin', 'El Suweis': 'Suez', 'Beer Sheva': 'Beersheba', 'Gaza City': 'Gaza', 'Aş Şaḩafīyah': ''}
NOT_THEN = ('Reservoir',)
SEAS = [    # boxes, the first that fits
    ('Black Sea', 27.4, 40.9, 42, 47), ('Caspian Sea', 46, 36, 55, 48), ('Red Sea', 32, 12.5, 43.6, 30.1), ('Persian Gulf', 47.4, 23.5, 57, 31),
    ('Adriatic Sea', 12, 40.3, 19.6, 46), ('Aegean Sea', 22.6, 36.1, 27.4, 41), ('Mediterranean Sea', -5.6, 30, 36.4, 44.5),
]


def cut_ring(ring, box):
    """The part of a ring inside a box (Sutherland-Hodgman)."""
    x0, y0, x1, y1 = box
    pts = [tuple(p[:2]) for p in ring]

    def side(pts, ok, cross):
        out = []
        for i, c in enumerate(pts):
            p = pts[i - 1]
            if ok(c):
                if not ok(p):
                    out.append(cross(p, c))
                out.append(c)
            elif ok(p):
                out.append(cross(p, c))
        return out
    at_x = lambda X: lambda p, c: (X, p[1] + (c[1] - p[1]) * (X - p[0]) / (c[0] - p[0]))
    at_y = lambda Y: lambda p, c: (p[0] + (c[0] - p[0]) * (Y - p[1]) / (c[1] - p[1]), Y)
    for ok, cross in ((lambda p: p[0] >= x0, at_x(x0)), (lambda p: p[0] <= x1, at_x(x1)), (lambda p: p[1] >= y0, at_y(y0)), (lambda p: p[1] <= y1, at_y(y1))):
        if not pts:
            return []
        pts = side(pts, ok, cross)
    return pts


def cut_line(line, box):
    x0, y0, x1, y1 = box
    out, run = [], []
    pts = [tuple(p[:2]) for p in line]
    ok = [x0 <= p[0] <= x1 and y0 <= p[1] <= y1 for p in pts]
    for i, p in enumerate(pts):
        # one point past the edge on each side, so a line runs off the map and doesn't stop short of it
        if ok[i] or (i and ok[i - 1]) or (i + 1 < len(pts) and ok[i + 1]):
            run.append(p)
        else:
            if len(run) > 1:
                out.append(run)
            run = []
    if len(run) > 1:
        out.append(run)
    return out


def flat(points, unit):
    """Steps from each point to the next, in whole units, which take a third of the room."""
    out, x, y = [], 0, 0
    for a, b in points:
        nx, ny = round(a * unit), round(b * unit)
        if out and nx == x and ny == y:
            continue
        out += [nx - x, ny - y]
        x, y = nx, ny
    return out


def rings(f):
    g = f['geometry']
    return [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates'] if g['type'] == 'MultiPolygon' else []


def lines(f):
    g = f['geometry']
    return [g['coordinates']] if g['type'] == 'LineString' else g['coordinates'] if g['type'] == 'MultiLineString' else []


def load(folder, name):
    return json.load(open(f'{folder}/{name}.geojson', encoding='utf-8'))['features']


def layer(ne, box, off, unit, small):
    size = lambda r: max(max(p[0] for p in r) - min(p[0] for p in r), max(p[1] for p in r) - min(p[1] for p in r))
    land, lakes, rivers, borders = [], [], [], []
    for f in ne['land']:
        for poly in rings(f):
            for i, ring in enumerate(poly):
                r = cut_ring(ring, box)
                if len(r) > 2 and size(r) >= small:
                    land.append(flat(thin_ring(r, off), unit))
    for f in ne['lakes']:
        p = f['properties']
        if p['featurecla'] in NOT_THEN or p.get('name') in ('Lake Razazah', 'Great Bitter Lake'):
            continue
        for poly in rings(f):
            r = cut_ring(poly[0], box)
            if len(r) > 2 and size(r) >= small:
                lakes.append(flat(thin_ring(r, off), unit))
    for f in ne['rivers']:
        p = f['properties']
        name = p.get('name') or ''
        if 'Canal' in name or 'Channel' in name or not (p['scalerank'] <= 6 or name in RIVERS):
            continue
        for line in lines(f):
            if RIVERS.get(name) == 'Jordan':
                # it ends in the Salt Sea. What's south of there is a ditch between two basins
                line = [p for p in line if p[1] > 31.76]
                if len(line) < 2:
                    continue
            for run in cut_line(line, box):
                rivers.append([RIVERS.get(name, ''), flat(thin(run, off), unit)])
    for kind, features in (('land', ne['borders']), ('argued', ne['argued'])):
        for f in features:
            p = f['properties']
            sure = kind == 'land' and p['FEATURECLA'].startswith('International')
            around = {p.get('ADM0_LEFT'), p.get('ADM0_RIGHT')} & {'Palestine'}
            for line in lines(f):
                for run in cut_line(line, box):
                    borders.append([1 if sure and not around else 0, flat(thin(run, off), unit)])
    return {'unit': unit, 'box': box, 'land': land, 'lakes': lakes, 'rivers': rivers, 'borders': borders}


def grid(ne, today, box, step):
    """Which country or sea each little square of the map is in, for where on a map to write its name. Row by row from the south."""
    called = {'the West Bank': 'West Bank', 'the Gaza Strip': 'Gaza Strip', 'the Golan Heights': 'Golan Heights'}
    land = []
    for f in ne['land']:
        for poly in rings(f):
            ring = [tuple(p[:2]) for p in poly[0]]
            xs, ys = [p[0] for p in ring], [p[1] for p in ring]
            if max(xs) > box[0] and min(xs) < box[2] and max(ys) > box[1] and min(ys) < box[3]:
                land.append(((min(xs), min(ys), max(xs), max(ys)), ring))
    across, up = round((box[2] - box[0]) / step), round((box[3] - box[1]) / step)
    names, rows = [''], []
    for j in range(up):
        for i in range(across):
            p = (box[0] + (i + .5) * step, box[1] + (j + .5) * step)
            here = today.find(p)
            here = called.get(here, here)
            if not here and not any(b[0] <= p[0] <= b[2] and b[1] <= p[1] <= b[3] and inside(p, r) for b, r in land):
                here = next((n for n, x0, y0, x1, y1 in SEAS if x0 <= p[0] <= x1 and y0 <= p[1] <= y1), '')
            if here not in names:
                names.append(here)
            rows.append(names.index(here))
    # how many in a row, and what
    runs = []
    for n in rows:
        if runs and runs[-1] == n:
            runs[-2] += 1
        else:
            runs += [1, n]
    return {'box': box, 'step': step, 'across': across, 'up': up, 'names': names, 'runs': runs}


def read(folder, today):
    ne = {'land': load(folder, 'ne_10m_land'), 'lakes': load(folder, 'ne_10m_lakes'), 'rivers': load(folder, 'ne_10m_rivers_lake_centerlines'),
          'borders': load(folder, 'ne_10m_admin_0_boundary_lines_land'), 'argued': load(folder, 'ne_10m_admin_0_boundary_lines_disputed_areas')}
    cities = []
    for f in load(folder, 'ne_10m_populated_places_simple'):
        p = f['properties']
        x, y = f['geometry']['coordinates'][:2]
        if WIDE[0] < x < WIDE[2] and WIDE[1] < y < WIDE[3] and p['scalerank'] <= 8:
            # "Az Zarqa" is Zarqa to anyone writing in English
            name = CITIES.get(p['name'], re.sub(r'^(?:Al|Ar|As|Az|An|Ad|At|Ash) (?=[A-Z])', '', p['name']))
            if name:
                cities.append([name, round(x, 3), round(y, 3), p['pop_max'] or 0, 1 if p['adm0cap'] else 0])
    cities.sort(key=lambda c: -c[3])
    return {
        'fine': layer(ne, FINE, .0015, 1000, .01), 'wide': layer(ne, WIDE, .01, 200, .06),
        'near': grid(ne, today, FINE, .1), 'far': grid(ne, today, WIDE, .5), 'cities': cities[:900],
    }
