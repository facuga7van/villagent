# Aldea village mockup: hand-placed following the generator design rules (bands, zoned density, clear walk areas).
import os
HERE = os.path.dirname(os.path.abspath(__file__)).replace(os.sep, '/')
import random
from lib import *
from sprites import sp, strip, elem, E
from houses import house, hut
from chars import villager

INK = (24, 20, 37)
EDG = [hexc(h) for h in '181425 262b44 3a4466 5a6988 8b9bb4 c0cbdc ffffff 63c74d 3e8948 265c42 193c3e e4a672 c28569 ead4aa b86f50 733e39 3e2731 feae34 be4a2f 0099db 2ce8f5 124e89 d77643 a22633 e43b44 f77622 fee761 68386c b55088 f6757a e8b796'.split()]


def dim(im):  # dormido: remap toward darker EDG32 colors (no alpha, no filter)
    im = im.copy(); px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            if a:
                t = (r * .55 + 12, g * .55 + 14, b * .6 + 26)
                px[x, y] = min(EDG, key=lambda c: sum((c[i] - t[i]) ** 2 for i in range(3))) + (a,)
    return im


YELLOW = {'#e5a74c': '#ffffff', '#ef9734': '#fee761', '#df6a28': '#feae34', '#be4a2f': '#f77622', '#97432a': '#be4a2f', '#feae34': '#fee761', '#f77622': '#feae34'}


ALERT = {'#feae34': '#ffffff', '#fee761': '#ffffff'}  # filled below from the icon's own colors: its yellow ramp goes to white, the outline stays


def fence(c, x, y, cols, rows=1, gap=None):
    """16px fence tiles, top-left at (x, y). rows=1: a straight run (gap = column left open). rows>=2: a closed rectangle"""
    def cell(tx, ty, cx, cy): c.obj(T(tx, ty), x + cx * 16 + 8, y + cy * 16 + 14, sink=2)
    for i in range(cols):
        if rows == 1:
            if i == gap: continue
            l = i == 0 or i - 1 == gap; r = i == cols - 1 or i + 1 == gap
            cell(608 if l and not r else 672 if r and not l else 624, 32, i, 0); continue
        cell(672 if i == 0 else 656 if i == cols - 1 else 624, 16 if i in (0, cols - 1) else 32, i, 0)
        cell(624 if i == 0 else 608 if i == cols - 1 else 624, 16 if i in (0, cols - 1) else 32, i, rows - 1)
    for j in range(1, rows - 1):
        for i in (0, cols - 1): cell(640, 48, i, j)


def plate(c, cx, y, name, color, left=False):
    t = text(name); w = t.width + 17
    x = max(1, min(c.w - w - 1, int(cx - w / 2) - (10 if left else 0))); l, m, r = [sheet(f'UI/label_{k}.png') for k in ('left', 'middle', 'right')]
    c.put(l, x, y)
    for i in range(4, w - 4, 16): c.put(m.crop((0, 0, min(16, w - 4 - i), 13)), x + i, y)
    c.put(r, x + w - 4, y)
    chip = Image.new('RGBA', (7, 7), INK + (255,)); chip.paste(hexc(color) + (255,), (1, 1, 6, 6)); c.put(chip, x + 4, y + 3)
    c.put(t, x + 13, y + 3 + (1 if any(ch in name for ch in 'gpqy') else 0) + (7 - min(7, t.height)) // 2 - (2 if any(ch in name for ch in 'bdfhklt') or name[0].isupper() else 0) + 1)


def box(w, h, fill=(255, 255, 255), edge=INK):
    im = Image.new('RGBA', (w, h), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    d.rectangle((1, 0, w - 2, h - 1), edge + (255,)); d.rectangle((0, 1, w - 1, h - 2), edge + (255,)); d.rectangle((1, 1, w - 2, h - 2), fill + (255,))
    return im


def bubble(c, x, y, icon, fill=(255, 255, 255), pad=3, recolor=None):
    """bubble whose tail tip touches (x, y) = top of the hair"""
    ic = sheet(icon)
    if recolor: ic = swap(ic, recolor)
    w, h = ic.width + 2 * pad + (1 if ic.width % 2 == 0 else 0), ic.height + 6; b = box(w, h, fill)
    b.alpha_composite(ic, ((w - ic.width) // 2, 3)); bx = x - w // 2; by = y - h - 3; c.put(b, bx, by)
    tail = Image.new('RGBA', (5, 4), (0, 0, 0, 0)); d = ImageDraw.Draw(tail)
    d.polygon([(0, 0), (4, 0), (2, 3)], INK + (255,)); d.line([(1, 0), (3, 0)], fill + (255,)); d.point((2, 1), fill + (255,)); c.put(tail, x - 2, by + h - 1)


def number(c, x, y, n, on=False):
    t = text(str(n), INK if on else (192, 203, 220)); b = box(9, 11, (255, 255, 255) if on else (38, 43, 68)); b.alpha_composite(t, ((9 - t.width + 1) // 2, (11 - t.height) // 2)); c.put(b, x - 4, y + 2)


def compose(W, H, scale, out, seed=7):
    rnd = random.Random(seed)
    c = Canvas(W, H, T(32, 16).getpixel((8, 8)))
    extra = max(0, H - 187)
    back = min(26, extra // 4)                 # more forest behind the houses
    yb = 78 + back                             # front row: wall bottom
    ys = yb + 4                                # street top (16 tall)
    yw0 = ys + 18                              # walk band
    yw1 = yw0 + 48 + min(22, extra // 4)
    for ty in range(0, H, 16):                 # ground: sparse textured grass tiles, never a checkerboard
        for tx in range(0, W, 16):
            if rnd.random() < .22: c.put(T(rnd.choice([16, 32, 48]), 32), tx, ty)
    tree = lambda i=0: strip(E + 'Plants/spr_deco_tree_01_strip4.png', i, 4)
    chick = lambda i: strip(E + 'Animals/spr_deco_chicken_01_strip4.png', i, 4)
    smoke = lambda i, k=4: strip(E + f'VFX/Chimney Smoke/chimneysmoke_0{k}_strip30.png', i, 30)
    ov = []; doors = []

    def build(im, x, foot, door=None):         # a building by its left edge and wall bottom
        c.obj(im, x + im.width // 2, foot)
        if door is not None: doors.append((x + door, foot))
        return x + im.width // 2, foot - im.height

    # ---------------- Personal (5 terminals) = granja: farmhouse (landmark) + windmill + woodpile
    c.obj(hut('orange'), 20, yb - 6)
    c.obj(strip(E + 'Other/spr_deco_windmill_strip9.png', 3, 9), 20, yb - 6 - 56 + 66, z=yb - 5.9)
    lp = build(house('orange', 'wdww', ('flatB', 'tiles', 'tiles'), xmark=(0, 3)), 44, yb, door=8 + 16 + 8)
    c.obj(sp('chim1'), 114, yb - 50, z=yb + .5); ov.append((smoke(17), 105, yb - 62 - 31))
    for i, (dx, dy) in enumerate([(0, 0), (7, 1), (3, -5)]): c.obj(elem('Crops/wood.png'), 122 + dx, yb + dy - 1, z=yb + i)
    c.obj(sp('barrelC'), 129, yb - 10)
    # ---------------- Colmena (1) = deposito: one tall warehouse, crates
    lw = build(house('blue', 'dw', ('flatB', 'tiles', 'tiles'), xmark=(0,)), 146, yb, door=16)
    c.obj(sp('crates1'), 139, yb + 1); c.obj(sp('barrelA'), 201, yb)
    # ---------------- horno (2) = forja: workshop (landmark) + one neighbor hut
    c.obj(hut('green'), 270, yb - 7)
    ld = build(house('green', 'wd', ('flatB', 'tiles'), xmark=(1,)), 208, yb, door=8 + 16 + 8)
    # ---------------- campanas (1) = correo: a small hut with a fenced garden
    c.obj(swap(hut('orange'), YELLOW), 340, yb); doors.append((340, yb)); lwn = (336, yb - 56)
    for i, crop in enumerate(['sunflower_05', 'cabbage_04', 'pumpkin_05', 'carrot_04']):
        cx, cy = 304 + (i % 2) * 13, yb - 16 + (i // 2) * 10
        c.put(elem('Crops/soil_01.png'), cx - 8, cy - 9); c.obj(elem(f'Crops/{crop}.png'), cx, cy)
    fence(c, 294, yb - 34, 2, 2)
    c.obj(trim(T(752, 208, 16, 16)), 327, yb + 1)
    for x, y in doors: c.put(trim(T(224, 80, 26, 30)).crop((5, 0, 21, 12)), x - 8, y - 3)   # door paths
    # ---------------- street
    dirt = [(144, 112), (160, 112), (176, 112), (144, 128), (160, 128)]
    for tx in range(0, W, 16):
        c.put(T(*rnd.choice(dirt)), tx, ys); c.put(T(80, 128), tx, ys); c.put(T(64, 112), tx, ys)
    # ---------------- back band: forest line behind the houses (dense, far from the villagers)
    for row in range(1 + back // 12):
        fy = yb - 52 - row * 13 + (6 if row % 2 else 0)
        for x in range(-6 + (11 if row % 2 else 0), W + 16, 23): c.obj(tree(rnd.randrange(4)), x + rnd.randint(-3, 3), fy + rnd.randint(-3, 3))
    c.obj(sp('tree.pineL'), 136, yb - 12); c.obj(sp('tree.pineS'), 204, yb - 10); c.obj(sp('tree.pineL'), 291, yb - 30)
    for x, y, n in [(4, yb + 1, 'fl.daisy'), (133, yb, 'fl.red2'), (206, yb + 1, 'fl.white1'), (286, yb, 'fl.blue2')]: c.obj(sp(n), x, y)
    # ---------------- walk band: a few low things at the lot boundaries, nothing in the middle
    for x, y, n in [(131, yw0 + 12, 'tuft2'), (205, yw0 + 30, 'clover1'), (288, yw0 + 8, 'tuft4'), (132, yw1 - 8, 'fl.blue2'), (287, yw1 - 14, 'rock.c'), (203, yw0 + 3, 'fl.white2'), (60, yw0 + 34, 'grassS2'), (250, yw0 + 40, 'grassS3'), (340, yw0 + 12, 'grassS1')]: c.obj(sp(n), x, y, z=0)
    # ---------------- front band: fields, pens and yards. Dense, cut by the bottom edge
    fy = yw1 + 2
    fence(c, 2, fy, 8, gap=5)                  # Personal: crop field, chickens
    crops = ['wheat_05', 'pumpkin_05', 'sunflower_05', 'kale_05', 'radish_04', 'wheat_04', 'parsnip_05']
    r = 0; y = fy + 25
    while y < H + 10:
        for x in range(9 + (r % 2) * 5, 80, 11):
            c.put(elem('Crops/soil_00.png'), x - 8, y - 9); c.obj(elem(f'Crops/{crops[r % len(crops)]}.png'), x, y)
        r += 1; y += 12
    for x, y, i in ([(90, 76, 0), (133, 80, 2)] if extra else [(100, 31, 0), (118, 24, 2)]): c.obj(flip(chick(i)) if i == 2 else chick(i), x, fy + y, sink=8)
    c.obj(sp('crates3'), 158, fy + 30); c.obj(sp('barrelA'), 182, fy + 26); c.obj(sp('barrelB'), 191, fy + 33)   # Colmena: storage yard
    c.obj(trim(T(627, 273, 21, 29)), 226, fy + 30); ov.append((smoke(2, 1), 222, fy + 2 - 36)); c.obj(trim(T(595, 272, 29, 14)), 250, fy + 30); c.obj(sp('ore.s'), 274, fy + 32)  # horno: smithy yard
    c.obj(sp('wellRoof'), 322, fy + 36); c.obj(sp('pail'), 338, fy + 34)                                           # campanas: well and flowers
    for x, y, n in [(300, fy + 22, 'fl.daisyL'), (306, fy + 33, 'fl.redL'), (348, fy + 20, 'fl.blueL'), (352, fy + 32, 'fl.daisy')]: c.obj(sp(n), x, y)
    for x, n in [(134, 'bush'), (207, 'bush.orange'), (290, 'bush')]: c.obj(sp(n), x, fy + 30)
    if extra:                                  # taller: the yards get a second row and Personal's third building shows up in front
        y2 = fy + 66
        c.obj(hut('orange'), 112, y2 + 6); c.put(trim(T(224, 80, 26, 30)).crop((5, 0, 21, 12)), 104, y2 + 3)
        fence(c, 136, fy + 34, 4); c.obj(strip(E + 'Animals/spr_deco_sheep_01_strip4.png', 0, 4), 158, y2, sink=8); c.obj(flip(strip(E + 'Animals/spr_deco_sheep_01_strip4.png', 2, 4)), 186, y2 + 10, sink=8)
        c.obj(sp('ore.gold'), 232, y2 + 2); c.obj(sp('stump'), 258, y2 + 6); c.obj(elem('Crops/wood.png'), 272, y2 + 8); c.obj(elem('Crops/wood.png'), 266, y2 + 12)
        c.obj(strip(E + 'Animals/spr_deco_duck_01_strip4.png', 0, 4), 302, y2 + 4); c.obj(sp('bush.red'), 346, y2 + 8); c.obj(sp('tuft1'), 322, y2 + 12)
        for x in (136, 208, 290, 362): c.obj(tree(rnd.randrange(4)), x, H + 10)
    # ---------------- villagers (feet). Sleepers stand by their door
    wy = lambda f: int(yw0 + 8 + f * (yw1 - yw0 - 14))
    V = [(1, 34, wy(.15), 'bash8', 'spikeyhair', 0, False), (2, 76, wy(.62), 'edit', 'longhair', 1, False), (3, 116, wy(.22), 'attn', 'bowlhair', 0, True),
         (4, 58, wy(.97), 'walk', 'curlyhair', 2, False), (5, doors[0][0] + 15, yb + 2, 'sleep', 'mophair', 0, True),
         (6, 168, wy(.4), 'listo', 'shorthair', 1, False), (7, 236, wy(.3), 'bash5', 'mophair', 2, False), (8, doors[2][0] + 14, yb + 2, 'sleep', 'bowlhair', 1, True),
         (9, 322, wy(.6), 'walk', 'longhair', 0, True)]
    for n, x, y, st, hair, skin, left in V:
        if st.startswith('bash'): im = villager('strike', int(st[4:]), hair, skin); c.obj(trim(T(595, 287, 29, 17)), x + 19, y + 1, z=y - 1)
        elif st == 'edit': im = villager('doing', 3, hair, skin); c.obj(sp('table'), x + 15, y + 3, z=y - 1)
        elif st == 'walk': im = villager('walk', 2, hair, skin, left=left)
        elif st == 'sleep': im = dim(villager('idle', 0, hair, skin, left=left))
        else: im = villager('idle', 0, hair, skin, left=left)
        c.q.append((y, len(c.q), im, x - 48, y - 39))
        if st in ('attn', 'listo'): ov.append((st, x, y - 21))
        if st == 'sleep': ov.append(('z', x + (-7 if left else 4), y - 27))
        ov.append(('n', x, y, n, n == 1))
        if n == 1: ov.append(('ptr', x, y - 23))
    c.flush()
    # ---------------- overlays, always last: smoke, plates, numbers, z, then the bubbles
    for o in ov:
        if not isinstance(o[0], str): c.put(o[0], o[1], o[2])
    for (cx, top), name, col in zip((lp, lw, ld, lwn), ('Personal', 'Colmena', 'horno', 'campanas'), ('#E69F00', '#56B4E9', '#009E73', '#F0E442')):
        plate(c, cx, max(1, top - 8), name, col, left=name == 'Personal')
    for o in ov:
        if o[0] == 'n': number(c, o[1], o[2], o[3], o[4])
        if o[0] == 'z': c.put(text('z', (255, 255, 255)), o[1], o[2])
        if o[0] == 'ptr': c.put(sheet('UI/indicator.png'), o[1] - 4, o[2] - 6)
    for o in ov:
        if o[0] == 'listo': bubble(c, o[1], o[2], 'UI/confirm.png')
    for o in ov:
        if o[0] == 'attn': bubble(c, o[1], o[2], 'UI/expression_alerted.png', fill=(254, 174, 52), pad=4, recolor=ALERT)
    c.save(out, scale)


if __name__ == '__main__':
    compose(360, 187, 3, HERE + '/aldea-village-mockup-1080.png')
    compose(360, 280, 3, HERE + '/aldea-village-mockup-tall.png')
    compose(360, 187, 4, HERE + '/aldea-village-mockup-1440.png')
