"""Builds TTF files from the outlines that build-fonts.mjs exports."""
import json, math, re, sys, unicodedata
import pathops
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen

source, out = sys.argv[1:3]
data = json.load(open(source))

# Marks the brand set doesn't draw, made from ones it does: (mark, width, [(from, dx, dy)]).
# The app's labels lean on these. Everything else that's missing falls back to the system font.
SANS_EXTRAS = [('…', 780, [('.', 0, 0), ('.', 250, 0), ('.', 500, 0)]), ('·', 0, [('.', 0, 300)]), ('•', 0, [('.', 0, 300)])]
MONO_EXTRAS = [('…', 602, [('.', -190, 0), ('.', 0, 0), ('.', 190, 0)]), ('·', 602, [('.', 0, 300)]), ('•', 602, [('.', 0, 300)]),
               ('‘', 602, [("'", 0, 0)]), ('“', 602, [('"', 0, 0)]), ('”', 602, [('"', 0, 0)]),
               ('\u2011', 602, [('-', 0, 0)])]  # a hyphen that never breaks, for grammar codes


# The notches highlights wear, so one never depends on color alone. They sit in the private use area.
def poly(*pts):
    def go(pen):
        pen.moveTo(pts[0]); [pen.lineTo(p) for p in pts[1:]]; pen.closePath()
    return go
def ray(lean):
    """One ray of the fan, leaning from flat on the left (0) to flat on the right (8): rayPath() in packages/open-light/src/hues.ts."""
    angle = math.pi * (1 - lean / 8)
    def p(along, side):
        return (301 + 44 * (math.cos(angle) * along - math.sin(angle) * side), 350 + 44 * (math.sin(angle) * along + math.cos(angle) * side))
    return poly(p(-5.5, .9), p(5.5, 1.9), p(5.5, -1.9), p(-5.5, -.9))
NOTCHES = {0xE010 + lean: ray(lean) for lean in range(9)}


def draw(d, dx, pen):
    """Path data uses M, L, C, Q and Z in absolute numbers. y runs down, so flip it."""
    opened = False
    for op, body in re.findall(r'([MLCQZ])([^MLCQZ]*)', d):
        n = [float(v) for v in re.findall(r'-?\d*\.?\d+', body)]
        pts = [(n[i] + dx, -n[i + 1]) for i in range(0, len(n), 2)]
        if op == 'M':
            if opened: pen.endPath()
            pen.moveTo(pts[0]); opened = True
        elif op == 'L':
            for p in pts: pen.lineTo(p)
        elif op == 'C':
            for i in range(0, len(pts), 3): pen.curveTo(*pts[i:i + 3])
        elif op == 'Q':
            for i in range(0, len(pts), 2): pen.qCurveTo(*pts[i:i + 2])
        else:
            pen.closePath(); opened = False
    if opened: pen.endPath()


def outline(path):
    pen = TTGlyphPen(None)
    path.draw(Cu2QuPen(pen, 0.6, reverse_direction=False))
    return pen.glyph()


def name(char):
    return 'uni%04X' % ord(char)


def build(family, style, weight, paths, cmap, metrics, extras, fea=None, mono=False):
    for char, wide, parts in extras:
        whole = pathops.Path()
        for part, dx, dy in parts:
            paths[name(part)].draw(TransformPen(whole.getPen(), (1, 0, 0, 1, dx, dy)))
        whole.simplify(fix_winding=True, keep_starting_points=False)
        paths[name(char)] = whole
        metrics[name(char)] = wide or metrics[name(parts[0][0])]
        cmap[ord(char)] = name(char)
    blank = TTGlyphPen(None).glyph()
    glyphs = {'.notdef': blank, 'space': blank, **{k: outline(p) for k, p in paths.items()}}
    fb = FontBuilder(1000, isTTF=True)
    fb.setupGlyphOrder(list(glyphs))
    fb.setupCharacterMap({32: 'space', 160: 'space', **cmap})
    fb.setupGlyf(glyphs)
    glyf = fb.font['glyf']
    fb.setupHorizontalMetrics({g: (metrics[g], getattr(glyf[g], 'xMin', 0) or 0) for g in glyphs})
    fb.setupHorizontalHeader(ascent=930, descent=-250, lineGap=0)
    fb.setupOS2(sTypoAscender=930, sTypoDescender=-250, sTypoLineGap=0, usWinAscent=1100, usWinDescent=300, sxHeight=500, sCapHeight=700, usWeightClass=weight, version=4, fsSelection=0x40 | 0x80)
    post = f'{family} {style}'.replace(' ', '')
    fb.setupNameTable({'familyName': f'{family} {style}' if style != 'Regular' else family, 'styleName': 'Regular', 'uniqueFontIdentifier': post,
                       'fullName': f'{family} {style}', 'psName': post, 'version': 'Version 1.0', 'copyright': 'Bible CLI brand type, from the Open Light brand library'})
    fb.setupPost(isFixedPitch=int(mono))
    if fea: addOpenTypeFeaturesFromString(fb.font, fea)
    file = f"{out}/{family.replace(' ', '')}-{style}.ttf"
    fb.save(file)
    print(file, len(glyphs), 'glyphs')


for weight, face in data['compass'].items():
    paths, cmap, metrics = {}, {}, {'.notdef': 400, 'space': face['space']}
    for char, g in face['glyphs'].items():
        path = pathops.Path()
        draw(g['d'], g['left'], path.getPen())
        path.simplify(fix_winding=True, keep_starting_points=False)
        paths[name(char)] = path
        cmap[ord(char)] = name(char)
        metrics[name(char)] = round(g['left'] + g['width'] + g['right'])
    # Accented letters kern like their base letter.
    family = {}
    for char in face['glyphs']:
        family.setdefault(unicodedata.normalize('NFD', char)[0], []).append(name(char))
    pairs = ''.join('  enum pos [%s] [%s] %d;\n' % (' '.join(family[a]), ' '.join(family[b]), by) for a, b, by in face['kern'])
    build('Compass Sans', {'500': 'Medium', '700': 'Bold'}[weight], int(weight), paths, cmap, metrics, SANS_EXTRAS, 'feature kern {\n%s} kern;\n' % pairs)

paths, cmap, metrics = {}, {}, {'.notdef': 602, 'space': 602}
for char, d in data['plot'].items():
    path = pathops.Path()
    draw(d, 91, path.getPen())
    path.stroke(98, pathops.LineCap.ROUND_CAP, pathops.LineJoin.ROUND_JOIN, 4)
    path.convertConicsToQuads()
    path.simplify(fix_winding=True, keep_starting_points=False)
    paths[name(char)] = path
    metrics[name(char)] = 602
    cmap[ord(char)] = name(char)
    if char.isalpha(): cmap[ord(char.lower())] = name(char)
for code, notch in NOTCHES.items():
    path, char = pathops.Path(), chr(code)
    notch(path.getPen())
    path.simplify(fix_winding=True, keep_starting_points=False)
    paths[name(char)] = path
    metrics[name(char)] = 602
    cmap[ord(char)] = name(char)
build('Plot Mono', 'Regular', 400, paths, cmap, metrics, MONO_EXTRAS, mono=True)
