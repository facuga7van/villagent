# Aldea village mockup v3: a floating island with depth, and hard invariants. Everything placed goes through World,
import os
HERE = os.path.dirname(os.path.abspath(__file__)).replace(os.sep, '/')
# which records footprints, doors, aprons, paths, enclosures and labels; check() verifies the invariants, overlay() paints them.
import random, sys
from lib import *
from PIL import ImageChops, ImageFilter
from sprites import sp, strip, elem, E
from houses import house, hut, Y0
from chars import villager
from scene import box, number, dim, YELLOW, INK

ORANGE = (254, 174, 52); WHITE = (255, 255, 255)
COOL = {'#32dce8': '#12a2d5', '#6de0e9': '#2ad0dd', '#12a2d5': '#028ac6', '#21d4ee': '#12a2d5'}  # Westock: flat roof one step down its own ramp


def hut_door(color):  # kitbash: the kit's red door on the complete hut (the hut alone only has a window)
    h = hut(color).copy(); h.alpha_composite(T(256, Y0[color] + 101, 16, 11), (8, 45)); return h


def glyph_attn():  # own edit (visual-direction 4.6): the pack's "!" is 4x9, too small to lead. 6x14, ink outline, white fill
    im = Image.new('RGBA', (6, 14), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    d.rectangle((0, 0, 5, 7), INK + (255,)); d.rectangle((1, 7, 4, 9), INK + (255,)); d.rectangle((1, 1, 4, 6), WHITE + (255,)); d.rectangle((2, 7, 3, 8), WHITE + (255,))
    d.rectangle((1, 10, 4, 13), INK + (255,)); d.rectangle((2, 11, 3, 12), WHITE + (255,))
    return im


def hit(a, b): return a[0] < b[0] + b[2] and b[0] < a[0] + a[2] and a[1] < b[1] + b[3] and b[1] < a[1] + a[3]
def touch(a, b): return a[0] <= b[0] + b[2] and b[0] <= a[0] + a[2] and a[1] <= b[1] + b[3] and b[1] <= a[1] + a[3]
def grow(r, n): return (r[0] - n, r[1] - n, r[2] + 2 * n, r[3] + 2 * n)


class World:
    def __init__(s, W, H, lots):
        s.W, s.H, s.lots = W, H, lots; s.c = Canvas(W, H, (0, 0, 0, 0)); s.mask = None
        s.objs = []; s.paths = []; s.doors = []; s.encl = []; s.animals = []; s.labels = []; s.bubbles = []; s.spots = []; s.sleeps = []; s.vill = []; s.fx = []; s.bad = []; s.where = []

    def island(s, x0, yb, n, prof, bprof, rnd):
        """the floating island, from the tileset's own sample island (16,448). Per 16 px column: prof = cells missing at the top,
        bprof = cells missing at the bottom. Steps of one cell use the sample's diagonal corners; 2 rows of cliff hang under each column"""
        c = s.c; last = len(prof) - 1; kinds = []
        for col, p in enumerate(prof):
            x = x0 + col * 16; rows = n - p; b = bprof[col]
            bl = col == 0 or bprof[col - 1] > b; br = col == last or bprof[col + 1] > b; kinds.append(16 if bl else 48 if br else 32)
            for j in range(b, rows):
                y = yb - 16 * (j + 1)
                if j == rows - 1:
                    tl = col == 0 or prof[col - 1] > p; tr = col == last or prof[col + 1] > p
                    t = (16, 448) if tl else (48, 448) if tr else (32, 448)
                elif j == b: t = (kinds[-1], 480)
                else: t = (16, 464) if col == 0 else (48, 464) if col == last else (32, 16)
                c.put(T(*t), x, y)
                if t == (32, 16) and rnd.random() < .2: c.put(T(rnd.choice([16, 32, 48]), 32), x, y)
        s.mask = s.c.im.getchannel('A').point(lambda a: 255 if a else 0).convert('1')   # the top of the island, before the cliff
        under = Image.new('RGBA', s.c.im.size, (0, 0, 0, 0))
        for col in range(len(prof)):
            x = x0 + col * 16; y = yb - 16 * bprof[col]
            if getattr(s, 'cliff', 2) == 2: under.alpha_composite(T(kinds[col], 496), (x, y)); y += 16
            under.alpha_composite(T(kinds[col], 512, 16, 17), (x, y))
        under.alpha_composite(s.c.im); s.c.im = under                                    # the cliff goes behind the grass
        s.top = lambda x: yb - 16 * (n - prof[max(0, min(last, (int(x) - x0) // 16))])

    def on(s, r, inset=0):  # a rect entirely on the island's top
        x, y, w, h = [int(v) for v in r]
        pts = [(x + inset, y + inset), (x + w - 1 - inset, y + inset), (x + inset, y + h - 1 - inset), (x + w - 1 - inset, y + h - 1 - inset), (x + w // 2, y + h // 2)]
        return all(0 <= px < s.W and 0 <= py < s.H and s.mask.getpixel((px, py)) for px, py in pts)

    # kind: building | part (belongs to a building) | prop | tree | forest | crop | fence | animal | flat
    def add(s, kind, name, im, x, y, sink=0, z=None, fp='auto', grp=None):
        w, h = im.size; x0, y0 = int(x - w // 2), int(y - h + sink); bb = im.getbbox() or (0, 0, w, h)
        rect = (x0 + bb[0], y0 + bb[1], bb[2] - bb[0], bb[3] - bb[1])
        if fp == 'auto':
            fp = {'building': (rect[0] + 1, y - 12, rect[2] - 2, 12), 'prop': (rect[0] + 1, rect[1] + rect[3] - min(rect[3], 7), rect[2] - 2, min(rect[3], 7)),
                  'tree': (x - 5, y - 6, 10, 5), 'forest': (x - 5, y - 6, 10, 5), 'crop': (x - 3, y - 3, 6, 3), 'animal': (x - 6, y - 4, 12, 4)}.get(kind)
        o = dict(kind=kind, name=name, x=x, y=y, rect=rect, fp=fp, grp=grp or name, z=y if z is None else z)
        s.objs.append(o); s.c.q.append((o['z'], len(s.c.q), im, x0, y0)); return o

    def free(s, fp):  # may a new footprint go here?
        return s.on(fp) and not any(o['fp'] and hit(grow(fp, 2), o['fp']) for o in s.objs) and not any(hit(fp, p['r']) for p in s.paths) and not any(hit(fp, d['apron']) for d in s.doors) and not any(hit(fp, e['r']) for e in s.encl)

    def building(s, name, im, cx, foot, door, lot):
        o = s.add('building', name, im, cx, foot); left = cx - im.width // 2; side, dx = door; x = left + dx; top = foot - im.height
        apron = (x - 8, foot, 16, 16) if side == 'front' else (x - 8, top - 16, 16, 16)
        s.doors.append(dict(b=name, side=side, x=x, y=foot if side == 'front' else top, apron=apron, rect=(x - 8, foot - 11, 16, 11), lot=lot)); o['top'] = top; return o

    def path(s, name, x, y, w, h, end, far): s.paths.append(dict(name=name, r=(int(x), int(y), int(w), int(h)), end=end, far=far))

    def enclosure(s, name, kind, x, y, cols, rows, gate):
        gside, gcol = gate
        def cell(tx, ty, cx, cy, fp): s.add('fence', f'{name}.{cx}.{cy}', T(tx, ty), x + cx * 16 + 8, y + cy * 16 + 14, sink=2, fp=fp, grp=name)
        for i in range(cols):
            for cy, corner in ((0, (672, 656)), (rows - 1, (624, 608))):
                if i == gcol and ((gside == 'top') == (cy == 0)): cell(592, 80, i, cy, (x + i * 16, y + cy * 16 + 8, 16, 6))
                elif i in (0, cols - 1): cell(corner[0] if i == 0 else corner[1], 16, i, cy, (x + i * 16 + 2, y + cy * 16 + 4, 12, 10))
                else: cell(624, 32, i, cy, (x + i * 16, y + cy * 16 + 8, 16, 6))
        for j in range(1, rows - 1):
            for i in (0, cols - 1): cell(640, 48, i, j, (x + i * 16 + 5, y + j * 16, 6, 16))
        gy = y if gside == 'top' else y + (rows - 1) * 16
        s.encl.append(dict(name=name, kind=kind, r=(x, y, cols * 16, rows * 16), inner=(x + 18, y + 20, cols * 16 - 36, rows * 16 - 30), gate=(x + gcol * 16, gy, 16, 16),
                           front=(x + gcol * 16, gy - 16 if gside == 'top' else gy + 16, 16, 16)))

    def animal(s, pen, name, im, x, y, sink): s.add('animal', name, im, x, y, sink=sink); s.animals.append((name, pen, x, y))

    def label(s, cx, top, name, color, lot):
        """on the roof of the main building, inside its own lot AND inside the island: slide down a little, then toward the middle"""
        x0, x1 = s.lots[lot]; t = text(name); w = t.width + 17
        x = max(x0 + 1, min(x1 - 1 - w, int(cx - w / 2))); y = top - 8
        for _ in range(40):
            if s.on((x - 1, y - 1, w + 2, 15)): break
            if y < top - 2: y += 1
            else: x += 1 if x + w / 2 < s.W / 2 else -1
        s.labels.append(dict(name=name, r=(x, y, w, 13), color=color, t=t))

    # ---- drawing
    def dirt(s):
        c = s.c; mask = Image.new('1', (s.W + 64, s.H + 64), 0); d = ImageDraw.Draw(mask)
        for p in s.paths: x, y, w, h = p['r']; d.rectangle((x + 32, y + 32, x + w + 31, y + h + 31), 1)
        is_dirt = lambda x, y: mask.getpixel((min(max(x + 32, 0), mask.width - 1), min(max(y + 32, 0), mask.height - 1)))
        tiles = [(144, 112), (160, 112), (176, 112), (144, 128), (160, 128), (16, 112), (16, 112)]
        cells = [(x + i, y + j, min(16, w - i), min(16, h - j)) for x, y, w, h in (p['r'] for p in s.paths) for i in range(0, w, 16) for j in range(0, h, 16)]
        for x, y, w, h in cells: c.put(T(*tiles[(x * 7 + y * 13) % len(tiles)]).crop((0, 0, w, h)), x, y)
        for x, y, w, h in cells:
            if not is_dirt(x + w // 2, y - 1): c.put(T(80, 128, w, 3), x, y)
            if not is_dirt(x + w // 2, y + h): c.put(T(64, 125, w, 3), x, y + h - 3)
            if not is_dirt(x - 1, y + h // 2): c.put(T(48, 128, 3, h), x, y)
            if not is_dirt(x + w, y + h // 2): c.put(T(109, 112, 3, h), x + w - 3, y)

    def bubble(s, x, y, ic, fill=WHITE, w=18, h=17, ring=False):
        c = s.c; bx = x - w // 2; by = y - h - 3
        if ring:
            c.put(box(w + 2, h + 2, WHITE, WHITE), bx - 1, by - 1); t = Image.new('RGBA', (7, 5), (0, 0, 0, 0)); ImageDraw.Draw(t).polygon([(0, 0), (6, 0), (3, 4)], WHITE + (255,)); c.put(t, x - 3, by + h - 1)
        b = box(w, h, fill); b.alpha_composite(ic, ((w - ic.width) // 2, (h - ic.height) // 2)); c.put(b, bx, by)
        tail = Image.new('RGBA', (5, 4), (0, 0, 0, 0)); d = ImageDraw.Draw(tail)
        d.polygon([(0, 0), (4, 0), (2, 3)], INK + (255,)); d.line([(1, 0), (3, 0)], fill + (255,)); d.point((2, 1), fill + (255,)); c.put(tail, x - 2, by + h - 1)

    def draw_label(s, L):
        c = s.c; x, y, w, _ = L['r']; l, m, r = [sheet(f'UI/label_{k}.png') for k in ('left', 'middle', 'right')]; name = L['name']; t = L['t']
        c.put(l, x, y)
        for i in range(4, w - 4, 16): c.put(m.crop((0, 0, min(16, w - 4 - i), 13)), x + i, y)
        c.put(r, x + w - 4, y)
        chip = Image.new('RGBA', (7, 7), INK + (255,)); chip.paste(hexc(L['color']) + (255,), (1, 1, 6, 6)); c.put(chip, x + 4, y + 3)
        c.put(t, x + 13, y + 3 + (1 if any(ch in name for ch in 'gpqy') else 0) + (7 - min(7, t.height)) // 2 - (2 if any(ch in name for ch in 'bdfhklt') or name[0].isupper() else 0) + 1)

    # ---- walk region of a lot: its column of the island, minus footprints, minus what a building would hide, minus the pens
    def region(s, lot):
        x0, x1 = s.lots[lot]; m = Image.new('1', (s.W, s.H), 0); d = ImageDraw.Draw(m); d.rectangle((x0 + 1, 0, x1 - 2, s.H), 1)
        m = ImageChops.logical_and(m, s.mask.filter(ImageFilter.MinFilter(13))); d = ImageDraw.Draw(m)
        cut = lambda r, n=0: d.rectangle((r[0] - n, r[1] - n, r[0] + r[2] - 1 + n, r[1] + r[3] - 1 + n), 0)
        for o in s.objs:
            if o['fp']: cut(o['fp'], 2)
            if o['kind'] == 'building': cut(o['rect'], 1)
        for e in s.encl: cut(e['r'])
        return m

    # ---- the invariants (1-7 from the review, 8 = the island)
    def check(s):
        bad = s.bad; F = [o for o in s.objs if o['fp']]
        # 1 footprints
        for i, a in enumerate(F):
            for b in F[i + 1:]:
                if a['grp'] != b['grp'] and hit(a['fp'], b['fp']): bad.append(f"1 footprints overlap: {a['name']} / {b['name']}")
            for p in s.paths:
                if a['kind'] != 'fence' and hit(a['fp'], p['r']): bad.append(f"1 footprint on a path: {a['name']} / {p['name']}")
        # 2 doors
        names = {d['b'] for d in s.doors}
        for o in s.objs:
            if o['kind'] == 'building' and o['name'] not in names: bad.append(f"2 no door: {o['name']}")
        for d in s.doors:
            b = next(o for o in s.objs if o['name'] == d['b'])
            for o in F:
                if hit(o['fp'], d['apron']): bad.append(f"2 apron of {d['b']} blocked by {o['name']}")
            for L in s.labels:
                if hit(L['r'], d['apron']) or (d['side'] == 'front' and hit(L['r'], d['rect'])): bad.append(f"2 label {L['name']} over the door/apron of {d['b']}")
            for n, x, y in s.spots + s.sleeps:
                if hit((x - 7, y - 3, 14, 5), d['apron']): bad.append(f"2 spot of villager {n} in the apron of {d['b']}")
            if not any(hit(p['r'], d['apron']) for p in s.paths): bad.append(f"2/3 door of {d['b']} not on the path network")
            if not s.on(d['apron']): bad.append(f"2 apron of {d['b']} off the island")
            cover = [o for o in s.objs if o['z'] > b['z'] and o['grp'] != b['name'] and o['kind'] != 'flat'] + [dict(name=f'villager {n}', rect=(x - 8, y - 21, 16, 22)) for n, x, y in s.vill if y > b['y']] + [dict(name='bubble', rect=r) for _, r in s.bubbles]
            target = d['rect'] if d['side'] == 'front' else d['apron']   # a hidden door: what must stay visible is where its path comes out
            for o in cover:
                if hit(o['rect'], target): bad.append(f"2 door of {d['b']} hidden by {o['name']}")
        # 3 path network
        street = next(p for p in s.paths if p['name'] == 'street'); seen = {'street'}; todo = [street]
        while todo:
            a = todo.pop()
            for p in s.paths:
                if p['name'] not in seen and touch(a['r'], p['r']): seen.add(p['name']); todo.append(p)
        for p in s.paths:
            if not s.on(p['r'], 1): bad.append(f"8 path off the island: {p['name']}")
            if p['name'] not in seen: bad.append(f"3 path {p['name']} not connected to the street")
            if p['name'] == 'street': continue
            x, y, w, h = p['r']; far = {'top': (x, y, w, min(16, h)), 'bottom': (x, y + h - min(16, h), w, min(16, h)), 'left': (x, y, min(16, w), h), 'right': (x + w - min(16, w), y, min(16, w), h)}[p['far']]
            kind, ref = p['end']
            if kind == 'door': ok = any(d['b'] == ref and hit(far, d['apron']) for d in s.doors)
            elif kind == 'gate': ok = any(e['name'] == ref and touch(far, e['gate']) for e in s.encl)
            elif kind == 'edge': ok = not s.mask.getpixel((far[0] + far[2] // 2, max(0, far[1] - 3) if ref == 'top' else min(s.H - 1, far[1] + far[3] + 2)))
            elif kind == 'path': ok = sum(1 for q in s.paths if q is not p and touch(p['r'], q['r'])) >= 2
            else: ok = False
            if not ok: bad.append(f"3 path {p['name']} ends nowhere ({kind} {ref})")
        # 4 fences: only as enclosures (by construction), one gate, the gate faces a path
        for o in s.objs:
            if o['kind'] == 'fence' and not any(e['name'] == o['grp'] for e in s.encl): bad.append(f"4 loose fence {o['name']}")
        for e in s.encl:
            if not any(hit(p['r'], e['front']) for p in s.paths): bad.append(f"4 gate of {e['name']} does not face a path")
        # 5 animals
        for name, pen, x, y in s.animals:
            e = next((e for e in s.encl if e['name'] == pen), None)
            if not e or e['kind'] not in ('pen', 'yard') or not hit((x, y, 1, 1), grow(e['inner'], 1)): bad.append(f"5 animal {name} outside its pen {pen}")
            for o in s.objs:
                if o['kind'] == 'crop' and hit((x - 6, y - 4, 12, 4), grow(o['fp'], 2)): bad.append(f"5 animal {name} in a crop field")
        # 6 + 8 edges: only the forest may hang over the edge of the island
        for o in s.objs:
            if o['name'] == 'mill.blades':   # a disc: its hub box and the four blade tips
                hx, hy = o['x'], o['rect'][1] + o['rect'][3] // 2
                if not (s.on((hx - 34, hy - 34, 68, 68)) and all(s.on((hx + dx - 1, hy + dy - 1, 3, 3)) for dx, dy in ((-47, 0), (47, 0), (0, -47), (0, 47)))): bad.append('6/8 mill blades leave the island')
            elif o['kind'] == 'forest':
                if not s.on(o['fp']): bad.append(f"8 tree rooted off the island: {o['name']}")
            elif not s.on(o['rect']): bad.append(f"6/8 off the island: {o['name']} {o['rect']}")
        for L in s.labels:
            if not s.on(L['r']): bad.append(f"6/8 label off the island: {L['name']}")
        for n, r in s.bubbles:
            if not s.on(r): bad.append(f"6/8 bubble off the island: villager {n}")
        for r in s.fx:
            if not (r[0] >= 0 and r[1] >= 0 and r[0] + r[2] <= s.W): bad.append(f"6 smoke off canvas {r}")
        for n, x, y in s.vill:
            if not s.on((x - 9, y - 22, 18, 35)): bad.append(f"6/8 villager {n} off the island")
        # 7 labels
        for i, a in enumerate(s.labels):
            for b in s.labels[i + 1:]:
                if hit(a['r'], b['r']): bad.append(f"7 labels overlap: {a['name']} / {b['name']}")
            for n, r in s.bubbles:
                if hit(a['r'], r): bad.append(f"7 label {a['name']} under the bubble of villager {n}")
        # walk regions: every villager stands inside its own lot's region; a bubble never covers another villager
        for n, x, y, lot in s.where:
            if not s.region(lot).getpixel((x, y)): bad.append(f"walk: villager {n} at ({x},{y}) outside the region of {lot}")
        for n, r in s.bubbles:
            for m, x, y in s.vill:
                if m != n and hit(r, (x - 8, y - 21, 16, 22)): bad.append(f"clear radius: bubble of {n} covers villager {m}")
        return bad

    def overlay(s):
        ov = Image.new('RGBA', s.c.im.size, (0, 0, 0, 0)); d = ImageDraw.Draw(ov)
        for lot in s.lots: ov.paste((0, 255, 80, 80), mask=s.region(lot))
        R = lambda r, fill=None, outline=None: d.rectangle((r[0], r[1], r[0] + r[2] - 1, r[1] + r[3] - 1), fill, outline)
        for p in s.paths:
            x, y, w, h = p['r']; R(p['r'], None, (0, 90, 255, 255))
            d.line([(x, y + h // 2), (x + w - 1, y + h // 2)] if w > h else [(x + w // 2, y), (x + w // 2, y + h - 1)], (0, 60, 255, 255))
        for e in s.encl: R(e['inner'], None, (255, 0, 255, 255)); R(e['gate'], (255, 0, 255, 120))
        for dd in s.doors: R(dd['apron'], (255, 235, 0, 160), (120, 100, 0, 255)); R((dd['x'] - 1, dd['y'] - 2, 3, 3), (0, 0, 0, 255))
        for o in s.objs:
            if o['fp']: R(o['fp'], (255, 0, 0, 160))
        for n, x, y in s.spots + s.sleeps: d.ellipse((x - 2, y - 2, x + 2, y + 2), (255, 255, 255, 255), (0, 0, 0, 255))
        for L in s.labels: R(L['r'], None, (255, 255, 255, 255))
        for n, r in s.bubbles: R(r, None, (255, 255, 255, 255))
        im = s.c.im.copy(); im.alpha_composite(ov); return im


def desktop(im, scale, path):
    """the strip as it will sit: a transparent window over a dark wallpaper, resting on the taskbar"""
    big = im.resize((im.width * scale, im.height * scale), Image.NEAREST); W = big.width; top, bar = 10 * scale, 16 * scale
    H = top + big.height + bar
    g = Image.new('RGB', (2, 2)); g.putdata([(18, 26, 46), (30, 34, 60), (26, 44, 70), (44, 62, 96)]); bg = g.resize((W, H), Image.BILINEAR).convert('RGBA')
    bg.alpha_composite(big, (0, top)); d = ImageDraw.Draw(bg)
    d.rectangle((0, H - bar, W, H), (24, 26, 34, 255)); d.line((0, H - bar, W, H - bar), (56, 60, 74, 255))
    for i in range(7):
        cx = W // 2 - (7 * bar) // 2 + i * bar; d.rounded_rectangle((cx + bar // 4, H - bar + bar // 4, cx + bar - bar // 4, H - bar // 4), scale, (62 + 9 * i, 70 + 5 * i, 98 + 4 * i, 255))
    bg.convert('RGB').save(path)


def compose(W, H, scale, out, tall=False, seed=7):
    rnd = random.Random(seed)
    lots = {'Personal': (0, 132), 'Westock': (132, 204), 'dardo': (204, 288), 'whatsnap': (288, 360)}
    up = 62 if tall else 30; ys = 84 + up; k = 1.5 if tall else 1.0; yb = int(ys + 16 + 87 * k)
    w = World(W, yb + 34, lots); c = w.c
    U = lambda y: y + up                                    # a y of the back half (behind the street)
    D = lambda y: int(round(ys + 16 + (y - 100) * k))       # a y of the front half (it stretches with the height)
    # the silhouette: one number per 16 px column = how many cells lower than the highest point. Steps of 1 = the pack's diagonal corners
    prof = [0, 0, 0, 0, 0, 0, 1, 1, 2, 2, 1, 1, 1, 2, 1, 1, 1, 1, 1, 1, 1, 2] if tall else [2, 1, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0]
    bprof = [1] + [0] * 20 + [1]
    n = -(-(yb - (U(-4) - (32 if tall else 0))) // 16)
    w.island(4, yb, n, prof, bprof, rnd)
    tree = lambda i=0: strip(E + 'Plants/spr_deco_tree_01_strip4.png', i, 4)
    ani = lambda nm, i=0: strip(E + f'Animals/spr_deco_{nm}_strip4.png', i, 4)
    smoke3 = strip(E + 'VFX/Chimney Smoke/chimneysmoke_04_strip30.png', 17, 30)

    # ---------------- buildings (name, sprite, center x, foot y, door, lot). Feet at different depths on purpose
    mill = w.building('hut.personal', hut_door('orange'), 54, U(66), ('front', 16), 'Personal')
    farm = w.building('farmhouse', house('orange', 'dww', ('flatB', 'tiles'), xmark=(2,)), 102, U(72), ('front', 16), 'Personal')
    ware = w.building('warehouse', swap(house('blue', 'dw', ('flatB', 'tiles'), xmark=(1,)), COOL), 176, D(160), ('front', 16), 'Westock')
    shop = w.building('workshop', house('green', 'wd', ('flatB', 'tiles'), xmark=(0,)), 260, U(70), ('front', 32), 'dardo')
    dhut = w.building('hut.dardo', hut('green'), 224, D(176), ('back', 16), 'dardo')          # seen from behind: its door is on the far side
    yhut = w.building('hut.whatsnap', swap(hut_door('orange'), YELLOW), 328, U(66), ('front', 16), 'whatsnap')
    if tall:  # 96x96 of island around the hub: the hut becomes the windmill
        w.add('part', 'mill.blades', strip(E + 'Other/spr_deco_windmill_strip9.png', 3, 9), 54, mill['top'] + 10 + 56, z=mill['z'] + .1, fp=None, grp='hut.personal')
    # ---------------- enclosures: closed, one gate, the gate on a path
    cy = D(134); w.enclosure('corral', 'pen', 40, cy, 3, 4 if tall else 3, ('top', 2))
    w.enclosure('sheep', 'pen', 152, U(34), 3, 3, ('bottom', 1))
    dy = D(136); w.enclosure('ducks', 'pen', 288, dy, 3, 3, ('top', 1))
    # ---------------- paths: the street, and every branch ends at a door, a gate or the edge of the island
    w.path('street', 4, ys, 352, 16, None, None)
    w.path('to.hut', 46, U(66), 16, ys - U(66), ('door', 'hut.personal'), 'top')
    w.path('to.farm', 78, U(72), 16, ys - U(72), ('door', 'farmhouse'), 'top')
    w.path('to.corral', 72, ys + 16, 16, cy - ys - 16 + 8, ('gate', 'corral'), 'bottom')
    w.path('north', 134, w.top(140), 16, ys - w.top(140), ('edge', 'top'), 'top')
    w.path('wh.down', 134, ys + 16, 16, D(160) - ys, ('path', None), 'bottom')
    w.path('wh.door', 150, D(160), 26, 16, ('door', 'warehouse'), 'right')
    w.path('to.shop', 260, U(70), 16, ys - U(70), ('door', 'workshop'), 'top')
    w.path('to.dhut', 216, ys + 16, 16, dhut['top'] - ys - 16, ('door', 'hut.dardo'), 'bottom')
    w.path('to.yhut', 320, U(66), 16, ys - U(66), ('door', 'hut.whatsnap'), 'top')
    w.path('to.ducks', 304, ys + 16, 16, dy - ys - 16 + 8, ('gate', 'ducks'), 'bottom')
    w.dirt()
    # ---------------- Personal = granja
    w.add('part', 'chimney.farm', sp('chim1'), 80, U(72), sink=-14, z=farm['z'] + .5, fp=None, grp='farmhouse'); w.fx.append((70, U(72) - 27 - 32, 20, 32))
    y = D(112); r = 0; crops = ['wheat_05', 'pumpkin_05', 'kale_05', 'radish_04', 'sunflower_05']; row0 = y
    while y <= D(140):
        for x in range(13 + (r % 2) * 3, 37, 11): c.put(elem('Crops/soil_00.png'), x - 8, y - 9); w.add('crop', f'crop.{r}.{x}', elem(f'Crops/{crops[r % len(crops)]}.png'), x, y)
        r += 1; y += 12
    w.animal('corral', 'cow', ani('cow'), 60, cy + 37, 6); w.animal('corral', 'chicken', ani('chicken_01'), 69, cy + 22, 8)
    if tall: w.animal('corral', 'pig', flip(ani('pig_01', 1)), 68, cy + 52, 7)
    w.add('prop', 'bush.p', sp('bush.s'), 30, yb - 12)
    # ---------------- Westock = deposito
    w.animal('sheep', 'sheep.a', ani('sheep_01'), 171, U(56), 7); w.animal('sheep', 'sheep.b', flip(ani('sheep_01', 2)), 181, U(70), 7)
    w.add('prop', 'crates.w', sp('crates1'), 193, D(160) + 22)
    # ---------------- dardo = forja
    w.add('part', 'chimney.shop', sp('chim3'), 274, U(70), sink=-14, z=shop['z'] + .5, fp=None, grp='workshop'); w.fx.append((264, U(70) - 30 - 32, 20, 32))
    w.add('tree', 'pine.d', sp('tree.pineL'), 216, U(60)); w.add('prop', 'stump.d', sp('stump'), 226, U(78)); w.add('prop', 'log.d', elem('Crops/wood.png'), 213, U(80))
    w.add('prop', 'forge', trim(T(627, 273, 21, 29)), 276, D(130)); w.add('prop', 'trough', trim(T(595, 272, 29, 14)), 268, D(182)); w.add('prop', 'ore', sp('ore.s'), 250, D(124))
    # ---------------- whatsnap = correo
    for i, crop in enumerate(['sunflower_05', 'cabbage_04', 'pumpkin_05', 'carrot_04']):
        cx, cyy = 294 + (i % 2) * 12, U(60) + (i // 2) * 12
        c.put(elem('Crops/soil_01.png'), cx - 8, cyy - 9); w.add('crop', f'garden.{i}', elem(f'Crops/{crop}.png'), cx, cyy)
    w.add('prop', 'sign', trim(T(752, 208, 16, 16)), 346, U(82))
    w.add('prop', 'well', sp('wellRoof'), 345, D(142)); w.add('prop', 'pail', sp('pail'), 349, D(142) + 13)
    w.animal('ducks', 'duck.a', ani('duck_01'), 308, dy + 24, 1); w.animal('ducks', 'duck.b', flip(ani('duck_01', 2)), 317, dy + 35, 1)
    # ---------------- flat ground bits (no footprint): flowers and tufts, away from the doors
    for x, y, nm in [(112, D(150), 'fl.daisyL'), (126, D(176), 'fl.redL'), (208, D(110), 'tuft2'), (242, D(112), 'clover1'), (198, U(100) + 2, 'fl.white2'), (12, U(100) + 4, 'fl.daisy'), (344, D(150), 'fl.daisyL'),
                     (348, D(166), 'fl.redL'), (342, D(180), 'fl.blueL'), (286, D(140), 'tuft4'), (118, D(108), 'grassS2'), (236, U(82), 'fl.blue2'), (300, U(82), 'fl.red2'), (206, D(170), 'fl.white1'), (20, D(160), 'tuft1')]:
        if w.on((x - 8, y - 12, 16, 13)): w.add('flat', nm, sp(nm), x, y, z=0, fp=None)
    # ---------------- villagers: each one at a different depth of its own lot
    V = [(1, 124, D(120), 'bashL8', 'spikeyhair', 0, 'Personal'),          # mid depth, right of the corral path
         (2, 98, D(168), 'edit', 'longhair', 1, 'Personal'),               # down at the front, by the corral
         (3, 22, U(82), 'attn', 'bowlhair', 0, 'Personal'),                # front yard of the hut
         (4, 24, y - 12 + 9, 'walk', 'curlyhair', 2, 'Personal'),           # down at the end of the field
         (5, 106, U(74), 'sleepL', 'mophair', 0, 'Personal'),              # beside the farmhouse door, never in front of it
         (6, 142, U(56), 'listo', 'shorthair', 1, 'Westock'),              # far back, on the north road
         (7, 248, D(152), 'bash2', 'mophair', 2, 'dardo'),                 # smithy yard, at the front
         (8, 250, U(72), 'sleep', 'bowlhair', 1, 'dardo'),
         (9, 327, D(136) - 4, 'walk', 'longhair', 0, 'whatsnap')]             # half behind the well
    ovl = []
    for nn, x, y, st, hair, skin, lot in V:
        left = 'L' in st
        if st.startswith('bash'):
            im = villager('strike', int(st[-1]), hair, skin, left=left); w.add('prop', f'anvil.{nn}', trim(T(595, 287, 29, 17)), x + (-19 if left else 19), y + 1, z=y - 1); w.spots.append((nn, x, y))
        elif st == 'edit': im = villager('doing', 3, hair, skin); w.add('prop', f'table.{nn}', sp('table'), x + 15, y + 3, z=y - 1); w.spots.append((nn, x, y))
        elif st.startswith('walk'): im = villager('walk', 2, hair, skin, left=left)
        elif st.startswith('sleep'): im = dim(villager('idle', 0, hair, skin, left=left)); w.sleeps.append((nn, x, y))
        else: im = villager('idle', 0, hair, skin, left=left); w.spots.append((nn, x, y))
        c.q.append((y, len(c.q), im, x - 48, y - 39)); w.vill.append((nn, x, y)); w.where.append((nn, x, y, lot))
        if st == 'attn': w.bubbles.append((nn, (x - 9, y - 21 - 24, 18, 26))); ovl.append(('attn', x, y - 21))
        if st == 'listo': w.bubbles.append((nn, (x - 9, y - 21 - 20, 18, 21))); ovl.append(('listo', x, y - 21))
        if st.startswith('sleep'): ovl.append(('z', x + (-7 if left else 4), y - 27))
        ovl.append(('n', x, y, nn, nn == 1))
        if nn == 1: ovl.append(('ptr', x, y - 23))
    # ---------------- the forest: a band of trees rooted along the back edge, never a wall. Only they may hang over the edge
    for row in range(2 if tall else 1):
        for x in range(10 + row * 9, W - 6, 19):
            if 124 < x < 160: continue                      # the north road stays open
            tx = x + rnd.randint(-3, 3); ty = w.top(tx) + 15 + row * 13 + rnd.randint(0, 5)
            if rnd.random() < .85 and w.free((tx - 5, ty - 6, 10, 5)) and not any(hit((tx - 14, ty - 34, 28, 34), grow(e['r'], 2)) for e in w.encl) and not any(o['kind'] == 'building' and hit((tx - 5, ty - 6, 10, 5), o['rect']) for o in w.objs):
                w.add('forest', f'tree.{row}.{x}', tree(rnd.randrange(4)), tx, ty)
    # ---------------- labels: on the roof of each group's main building
    for b, name, col, lot in ((farm, 'Personal', '#E69F00', 'Personal'), (ware, 'Westock', '#56B4E9', 'Westock'), (shop, 'dardo', '#009E73', 'dardo'), (yhut, 'whatsnap', '#F0E442', 'whatsnap')):
        w.label(b['x'], b['top'], name, col, lot)
    c.flush()
    for x, y, _, _ in w.fx: c.put(smoke3, x, y)
    for L in w.labels: w.draw_label(L)
    for o in ovl:
        if o[0] == 'n': number(c, o[1], o[2], o[3], o[4])
        if o[0] == 'z': c.put(text('z', WHITE), o[1], o[2])
        if o[0] == 'ptr': c.put(sheet('UI/indicator.png'), o[1] - 4, o[2] - 6)
    for o in ovl:
        if o[0] == 'listo': w.bubble(o[1], o[2], sheet('UI/confirm.png'))
    for o in ovl:
        if o[0] == 'attn': w.bubble(o[1], o[2], glyph_attn(), fill=ORANGE, w=16, h=20, ring=True)
    bad = w.check()
    print(f'{out}: {W}x{w.H} logical, {len(bad)} violations'); [print('  -', b) for b in bad]
    c.im.resize((W * scale, w.H * scale), Image.NEAREST).save(out.replace('.png', '-alpha.png'))
    desktop(c.im, scale, out); desktop(w.overlay(), scale, out.replace('.png', '-debug.png'))
    return bad


if __name__ == '__main__':
    n = len(compose(360, 0, 3, HERE + '/aldea-village-mockup-1080.png'))
    n += len(compose(360, 0, 4, HERE + '/aldea-village-mockup-1440.png'))
    n += len(compose(360, 0, 3, HERE + '/aldea-village-mockup-tall.png', tall=True))
    sys.exit(1 if n else 0)
