# Aldea village mockup v4: same village on any island size. Each lot keeps its content in lot-local coordinates (ox),
import os
HERE = os.path.dirname(os.path.abspath(__file__)).replace(os.sep, '/')
# extra area becomes margin, bigger fields, more pens, more forest and more path branches. Doors take the group color.
import random, sys
from lib import *
from sprites import sp, strip, elem, E
from houses import house, hut
from chars import villager
from scene import number, dim, YELLOW
from scene3 import World, hut_door, glyph_attn, desktop, hit, grow, COOL, ORANGE, WHITE

# the kit's door is red (#f6757a / #e43b44 / #a22633): palette swap to a ramp of the group's color, inside EDG32
DOOR = {'Personal': ('#fee761', '#feae34', '#f77622'), 'Colmena': ('#2ce8f5', '#0099db', '#124e89'), 'horno': ('#63c74d', '#3e8948', '#265c42'), 'campanas': ('#ffffff', '#fee761', '#feae34')}
def door(im, group): hl, mid, sh = DOOR[group]; return swap(im, {'#f6757a': hl, '#e43b44': mid, '#a22633': sh})


class WX(World):
    ox = 0
    def add(s, kind, name, im, x, y, **k): return super().add(kind, name, im, x + s.ox, y, **k)
    def path(s, name, x, y, w, h, end, far): super().path(name, x + s.ox, y, w, h, end, far)
    def enclosure(s, name, kind, x, y, cols, rows, gate): ox = s.ox; s.ox = 0; super().enclosure(name, kind, x + ox, y, cols, rows, gate); s.ox = ox
    def building(s, name, im, cx, foot, dr, lot): ox = s.ox; s.ox = 0; o = super().building(name, im, cx + ox, foot, dr, lot); s.ox = ox; return o
    def animal(s, pen, name, im, x, y, sink): o = s.add('animal', name, im, x, y, sink=sink); s.animals.append((name, pen, o['x'], y))
    def decal(s, im, x, y): s.c.put(im, x + s.ox, y)


def compose(scale, out, tall=False, wide=False, seed=7):
    rnd = random.Random(seed); W = 640 if wide else 360; tall = tall or wide
    lots = {'Personal': (8, 250), 'Colmena': (250, 372), 'horno': (372, 518), 'campanas': (518, 632)} if wide else {'Personal': (0, 132), 'Colmena': (132, 204), 'horno': (204, 288), 'campanas': (288, 360)}
    OX = {'Personal': 58, 'Colmena': 143, 'horno': 199, 'campanas': 236} if wide else dict.fromkeys(lots, 0)   # where each lot's own origin lands
    up = 62 if tall else 30; ys = 84 + up; k = 1.5 if tall else 1.0; yb = int(ys + 16 + 87 * k)
    w = WX(W, yb + 34, lots); c = w.c
    U = lambda y: y + up
    D = lambda y: int(round(ys + 16 + (y - 100) * k))
    def at(lot): w.ox = OX[lot]
    # the silhouette: per 16 px column, cells missing at the top / at the bottom. Irregular stairs of one-cell diagonals = a ragged edge
    if wide:
        prof = [5, 4, 3, 2, 1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 2, 3, 3, 3, 2, 1, 1, 2, 2, 1, 0, 0, 1, 2, 2, 1, 1, 2, 2, 2, 2, 3, 4, 5]
        bprof = [5, 4, 3, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 2, 3, 4]
    elif tall: prof = [0, 0, 0, 0, 0, 0, 1, 1, 2, 2, 1, 1, 1, 2, 1, 1, 1, 1, 1, 1, 1, 2]; bprof = [1] + [0] * 20 + [1]
    else: prof = [2, 1, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0]; bprof = [1] + [0] * 20 + [1]
    n = -(-(yb - (U(-4) - (32 if tall else 0))) // 16)
    x0 = 8 if wide else 4; w.island(x0, yb, n, prof, bprof, rnd)
    tree = lambda i=0: strip(E + 'Plants/spr_deco_tree_01_strip4.png', i, 4)
    ani = lambda nm, i=0: strip(E + f'Animals/spr_deco_{nm}_strip4.png', i, 4)
    smoke = strip(E + 'VFX/Chimney Smoke/chimneysmoke_04_strip30.png', 17, 30)

    # ---------------- buildings: the same ones at every size (a neighborhood's identity). Feet at different depths on purpose
    at('Personal')
    mill = w.building('hut.personal', door(hut_door('orange'), 'Personal'), 54, U(66), ('front', 16), 'Personal')
    farm = w.building('farmhouse', door(house('orange', 'dww', ('flatB', 'tiles'), xmark=(2,)), 'Personal'), 102, U(72), ('front', 16), 'Personal')
    if tall: w.add('part', 'mill.blades', strip(E + 'Other/spr_deco_windmill_strip9.png', 3, 9), 54, mill['top'] + 10 + 56, z=mill['z'] + .1, fp=None, grp='hut.personal')
    cy = D(134); w.enclosure('corral', 'pen', 40, cy, 3, 4 if tall else 3, ('top', 2))
    w.path('to.hut', 46, U(66), 16, ys - U(66), ('door', 'hut.personal'), 'top')
    w.path('to.farm', 78, U(72), 16, ys - U(72), ('door', 'farmhouse'), 'top')
    w.path('to.corral', 72, ys + 16, 16, cy - ys - 16 + 8, ('gate', 'corral'), 'bottom')
    if wide:  # more area: a second pen with its own branch
        w.enclosure('coop', 'pen', 136, cy + 6, 3, 3, ('top', 1)); w.path('to.coop', 152, ys + 16, 16, cy + 6 - ys - 16 + 8, ('gate', 'coop'), 'bottom')
    at('Colmena')
    ware = w.building('warehouse', door(swap(house('blue', 'dw', ('flatB', 'tiles'), xmark=(1,)), COOL), 'Colmena'), 176, D(160), ('front', 16), 'Colmena')
    w.enclosure('sheep', 'pen', 152, U(34), 3, 3, ('bottom', 1))
    w.path('north', 134, w.top(140 + w.ox), 16, ys - w.top(140 + w.ox), ('edge', 'top'), 'top')
    w.path('wh.down', 134, ys + 16, 16, D(160) - ys, ('path', None), 'bottom')
    w.path('wh.door', 150, D(160), 26, 16, ('door', 'warehouse'), 'right')
    at('horno')
    shop = w.building('workshop', door(house('green', 'wd', ('flatB', 'tiles'), xmark=(0,)), 'horno'), 260, U(70), ('front', 32), 'horno')
    dhut = w.building('hut.horno', hut('green'), 224, D(176), ('back', 16), 'horno')          # seen from behind
    w.path('to.shop', 260, U(70), 16, ys - U(70), ('door', 'workshop'), 'top')
    w.path('to.dhut', 216, ys + 16, 16, dhut['top'] - ys - 16, ('door', 'hut.horno'), 'bottom')
    at('campanas')
    yhut = w.building('hut.campanas', door(swap(hut_door('orange'), YELLOW), 'campanas'), 328, U(66), ('front', 16), 'campanas')
    dy = D(136); w.enclosure('ducks', 'pen', 288, dy, 3, 3, ('top', 1))
    w.path('to.yhut', 320, U(66), 16, ys - U(66), ('door', 'hut.campanas'), 'top')
    w.path('to.ducks', 304, ys + 16, 16, dy - ys - 16 + 8, ('gate', 'ducks'), 'bottom')
    w.ox = 0
    sx0 = x0 + 16 * next(i for i, (p, b) in enumerate(zip(prof, bprof)) if yb - 16 * (n - p) <= ys - 16 and yb - 16 * b >= ys + 32)       # the street spans the island where it is tall enough
    sx1 = x0 + 16 * (len(prof) - next(i for i, (p, b) in enumerate(zip(prof[::-1], bprof[::-1])) if yb - 16 * (n - p) <= ys - 16 and yb - 16 * b >= ys + 32))
    w.path('street', sx0, ys, sx1 - sx0, 16, None, None)
    if wide: w.path('south', 364, ys + 16, 16, yb - 16 - ys - 16, ('edge', 'bottom'), 'bottom')   # a way out at the bottom, in the gap between two lots
    w.dirt()
    # ---------------- Personal = granja
    at('Personal')
    w.add('part', 'chimney.farm', sp('chim1'), 80, U(72), sink=-14, z=farm['z'] + .5, fp=None, grp='farmhouse'); w.fx.append((70 + w.ox, U(72) - 27 - 32, 20, 32))
    y = D(112); r = 0; crops = ['wheat_05', 'pumpkin_05', 'kale_05', 'radish_04', 'sunflower_05']
    while y <= D(140):
        for x in range((-42 if wide else 13) + (r % 2) * 3, 37, 11):                                     # more area = a bigger field
            if w.free((x + w.ox - 8, y - 9, 16, 12)): w.decal(elem('Crops/soil_00.png'), x - 8, y - 9); w.add('crop', f'crop.{r}.{x}', elem(f'Crops/{crops[r % len(crops)]}.png'), x, y)
        r += 1; y += 12
    w.animal('corral', 'cow', ani('cow'), 60, cy + 37, 6); w.animal('corral', 'chicken', ani('chicken_01'), 69, cy + 22, 8)
    if tall: w.animal('corral', 'pig', flip(ani('pig_01', 1)), 68, cy + 52, 7)
    if wide: w.animal('coop', 'hen.a', ani('chicken_01', 1), 157, cy + 6 + 24, 8); w.animal('coop', 'hen.b', flip(ani('chicken_01', 3)), 164, cy + 6 + 36, 8)
    w.add('prop', 'bush.p', sp('bush.s'), 110 if wide else 30, yb - 12)
    # ---------------- Colmena = deposito
    at('Colmena')
    w.animal('sheep', 'sheep.a', ani('sheep_01'), 171, U(56), 7); w.animal('sheep', 'sheep.b', flip(ani('sheep_01', 2)), 181, U(70), 7)
    w.add('prop', 'crates.w', sp('crates1'), 193, D(160) + 22)
    if wide: w.add('prop', 'crates.w2', sp('crates3'), 218, U(70)); w.add('prop', 'barrel.w', sp('barrelA'), 226, U(82))
    # ---------------- horno = forja
    at('horno')
    w.add('part', 'chimney.shop', sp('chim3'), 274, U(70), sink=-14, z=shop['z'] + .5, fp=None, grp='workshop'); w.fx.append((264 + w.ox, U(70) - 30 - 32, 20, 32))
    w.add('tree', 'pine.d', sp('tree.pineL'), 216, U(60)); w.add('prop', 'stump.d', sp('stump'), 226, U(78)); w.add('prop', 'log.d', elem('Crops/wood.png'), 213, U(80))
    w.add('prop', 'forge', trim(T(627, 273, 21, 29)), 276, D(130)); w.add('prop', 'trough', trim(T(595, 272, 29, 14)), 268, D(182)); w.add('prop', 'ore', sp('ore.s'), 250, D(124))
    if wide: w.add('prop', 'ore.big', sp('ore.gold'), 300, D(160)); w.add('prop', 'campfire', sp('campfire'), 197, D(150))
    # ---------------- campanas = correo
    at('campanas')
    for i, crop in enumerate(['sunflower_05', 'cabbage_04', 'pumpkin_05', 'carrot_04']):
        cx, cyy = 294 + (i % 2) * 12, U(60) + (i // 2) * 12
        w.decal(elem('Crops/soil_01.png'), cx - 8, cyy - 9); w.add('crop', f'garden.{i}', elem(f'Crops/{crop}.png'), cx, cyy)
    w.add('prop', 'sign', trim(T(752, 208, 16, 16)), 346, U(82))
    w.add('prop', 'well', sp('wellRoof'), 345, D(142)); w.add('prop', 'pail', sp('pail'), 349, D(142) + 13)
    w.animal('ducks', 'duck.a', ani('duck_01'), 308, dy + 24, 1); w.animal('ducks', 'duck.b', flip(ani('duck_01', 2)), 317, dy + 35, 1)
    # ---------------- flat ground bits (no footprint), by lot
    old = {'Personal': (0, 132), 'Colmena': (132, 204), 'horno': (204, 288), 'campanas': (288, 360)}
    for x, y, nm in [(112, D(150), 'fl.daisyL'), (126, D(176), 'fl.redL'), (208, D(110), 'tuft2'), (242, D(112), 'clover1'), (198, U(100) + 2, 'fl.white2'), (12, U(100) + 4, 'fl.daisy'), (344, D(150), 'fl.daisyL'),
                     (348, D(166), 'fl.redL'), (342, D(180), 'fl.blueL'), (286, D(140), 'tuft4'), (118, D(108), 'grassS2'), (236, U(82), 'fl.blue2'), (300, U(82), 'fl.red2'), (206, D(170), 'fl.white1'), (20, D(160), 'tuft1')]:
        w.ox = OX[next(l for l, (a, b) in old.items() if a <= x < b)]
        if w.on((x + w.ox - 8, y - 12, 16, 13)): w.add('flat', nm, sp(nm), x, y, z=0, fp=None)
    w.ox = 0
    # ---------------- villagers: each one at a different depth of its own lot
    V = [(1, 124, D(120), 'bashL8', 'spikeyhair', 0, 'Personal'), (2, 98, D(168), 'edit', 'longhair', 1, 'Personal'), (3, 22, U(82), 'attn', 'bowlhair', 0, 'Personal'),
         (4, 24, y - 12 + 9, 'walk', 'curlyhair', 2, 'Personal'), (5, 106, U(74), 'sleepL', 'mophair', 0, 'Personal'), (6, 142, U(56), 'listo', 'shorthair', 1, 'Colmena'),
         (7, 248, D(152), 'bash2', 'mophair', 2, 'horno'), (8, 250, U(72), 'sleep', 'bowlhair', 1, 'horno'), (9, 327, D(136) - 4, 'walk', 'longhair', 0, 'campanas')]
    ovl = []
    for nn, x, y, st, hair, skin, lot in V:
        x += OX[lot]; left = 'L' in st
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
    # ---------------- labels first (trees must not hide them), then the backfill
    for b, name, col, lot in ((farm, 'Personal', '#E69F00', 'Personal'), (ware, 'Colmena', '#56B4E9', 'Colmena'), (shop, 'horno', '#009E73', 'horno'), (yhut, 'campanas', '#F0E442', 'campanas')):
        w.label(b['x'], b['top'], name, col, lot)
    keep = [L['r'] for L in w.labels] + [r for _, r in w.bubbles] + [(x - 12, y - 30, 24, 46) for _, x, y in w.vill] + [d['rect'] for d in w.doors] + [grow(d['apron'], 2) for d in w.doors]
    def plant(kind, name, x, y):   # a tree goes in only where its footprint is free and its crown hides nothing that matters
        im = tree(rnd.randrange(4)); crown = (x - 15, y - 34, 30, 30)
        ok = w.free((x - 5, y - 6, 10, 5)) and not any(hit((x - 5, y - 6, 10, 5), L['r']) for L in w.labels) and not any(hit(crown, grow(e['r'], 2)) for e in w.encl) and not any(o['kind'] == 'building' and hit((x - 5, y - 6, 10, 5), o['rect']) for o in w.objs)
        if kind == 'tree': ok = ok and w.on((x - 16, y - 34, 32, 34)) and not any(hit(crown, r) for r in keep) and not any(o['kind'] in ('building', 'part', 'prop', 'animal') and hit(crown, o['rect']) for o in w.objs)
        if ok: w.add(kind, name, im, x, y)
    for row in range(3 if wide else 2 if tall else 1):       # the forest: a band rooted along the back edge, never a wall
        for x in range(x0 + 6 + row * 9, W - 6, 19):
            lo, hi = OX['Colmena'] + 124, OX['Colmena'] + 160
            if lo < x < hi or rnd.random() > .85: continue   # the north road stays open
            tx = x + rnd.randint(-3, 3); plant('forest', f'tree.{row}.{x}', tx, w.top(tx) + 15 + row * 13 + rnd.randint(0, 5))
    if wide:                                                # more area: loose trees in the margins between lots and along the front
        for i in range(60): plant('tree', f'grove.{i}', rnd.randint(20, W - 20), rnd.choice([U(rnd.randint(30, 80)), D(rnd.randint(104, 186))]))
    c.flush()
    for x, y, _, _ in w.fx: c.put(smoke, x, y)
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
    print(f'{out}: {W}x{w.H} logical, {len(w.objs)} objects, {len(bad)} violations'); [print('  -', b) for b in bad]
    c.im.resize((W * scale, w.H * scale), Image.NEAREST).save(out.replace('.png', '-alpha.png'))
    desktop(c.im, scale, out); desktop(w.overlay(), scale, out.replace('.png', '-debug.png'))
    return bad


if __name__ == '__main__':
    P = HERE + '/aldea-village-mockup-'
    n = len(compose(3, P + 'wide.png', wide=True))
    if '--all' in sys.argv: n += len(compose(3, P + '1080.png')) + len(compose(4, P + '1440.png')) + len(compose(3, P + 'tall.png', tall=True))
    sys.exit(1 if n else 0)
