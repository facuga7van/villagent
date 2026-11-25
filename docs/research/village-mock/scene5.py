# Aldea village mockup v5: the SHALLOW profile, 360x180 logical. Every building in the back row (two depths), pens and
import os
HERE = os.path.dirname(os.path.abspath(__file__)).replace(os.sep, '/')
# yards in a 46 px front, one row of cliff. Same neighborhoods, same order, all 8 invariants.
import random, sys
from lib import *
from sprites import sp, strip, elem, E
from houses import house, hut
from chars import villager
from scene import number, dim, YELLOW
from scene3 import hut_door, glyph_attn, desktop, hit, grow, COOL, ORANGE, WHITE
from scene4 import WX, door


def compose(scale, out, seed=7):
    rnd = random.Random(seed); W = 360
    lots = {'Personal': (0, 132), 'Westock': (132, 204), 'dardo': (204, 288), 'whatsnap': (288, 360)}
    yb = 160; ys = 98; n = 9                                    # grass 16..160 (144 px), street 98..114, front 114..160
    w = WX(W, yb + 18, lots); w.cliff = 1; c = w.c
    prof = [0] * 22; bprof = [1] + [0] * 20 + [1]
    w.island(4, yb, n, prof, bprof, rnd)
    tree = lambda i=0: strip(E + 'Plants/spr_deco_tree_01_strip4.png', i, 4)
    ani = lambda nm, i=0: strip(E + f'Animals/spr_deco_{nm}_strip4.png', i, 4)
    smoke = strip(E + 'VFX/Chimney Smoke/chimneysmoke_02_strip30.png', 4, 30)
    A, B = 84, 80                                               # the two back depths: main buildings 14 px from the street, neighbors 18
    # ---------------- buildings: the same ones as the deep profile, all brought to the back row
    hutp = w.building('hut.personal', door(hut_door('orange'), 'Personal'), 54, B, ('front', 16), 'Personal')
    farm = w.building('farmhouse', door(house('orange', 'dww', ('flatB', 'tiles'), xmark=(2,)), 'Personal'), 102, A, ('front', 16), 'Personal')
    ware = w.building('warehouse', door(swap(house('blue', 'dw', ('flatB', 'tiles'), xmark=(1,)), COOL), 'Westock'), 176, A, ('front', 16), 'Westock')
    dhut = w.building('hut.dardo', door(hut_door('green'), 'dardo'), 221, B, ('front', 16), 'dardo')
    shop = w.building('workshop', door(house('green', 'wd', ('flatB', 'tiles'), xmark=(0,)), 'dardo'), 262, A, ('front', 32), 'dardo')
    yhut = w.building('hut.whatsnap', door(swap(hut_door('orange'), YELLOW), 'whatsnap'), 312, A, ('front', 16), 'whatsnap')
    # ---------------- pens: 2 rows in the shallow front
    py = 122
    w.enclosure('corral', 'pen', 40, py, 3, 2, ('top', 2)); w.enclosure('sheep', 'pen', 152, py, 3, 2, ('top', 1)); w.enclosure('ducks', 'pen', 288, py, 3, 2, ('top', 1))
    # ---------------- paths
    w.path('street', 4, ys, 352, 16, None, None)
    for name, x, foot, b in (('to.hut', 46, B, 'hut.personal'), ('to.farm', 78, A, 'farmhouse'), ('to.ware', 160, A, 'warehouse'), ('to.dhut', 213, B, 'hut.dardo'), ('to.shop', 262, A, 'workshop'), ('to.yhut', 304, A, 'hut.whatsnap')):
        w.path(name, x, foot, 16, ys - foot, ('door', b), 'top')
    for name, x, pen in (('to.corral', 72, 'corral'), ('to.sheep', 168, 'sheep'), ('to.ducks', 304, 'ducks')):
        w.path(name, x, ys + 16, 16, py - ys - 16 + 8, ('gate', pen), 'bottom')
    w.path('north', 134, w.top(140), 16, ys - w.top(140), ('edge', 'top'), 'top')
    w.dirt()
    # ---------------- yards
    w.add('part', 'chimney.farm', sp('chim1'), 122, A, sink=-14, z=farm['z'] + .5, fp=None, grp='farmhouse'); w.fx.append((117, A - 27 - 30, 10, 30))
    for x in (13, 24, 35):
        c.put(elem('Crops/soil_00.png'), x - 8, 130 - 9); w.add('crop', f'crop.0.{x}', elem('Crops/wheat_05.png'), x, 130)
        c.put(elem('Crops/soil_00.png'), x - 8, 142 - 9); w.add('crop', f'crop.1.{x}', elem('Crops/pumpkin_05.png'), x, 142)
    w.animal('corral', 'cow', ani('cow'), 64, py + 21, 6)
    w.animal('sheep', 'sheep.a', ani('sheep_01'), 176, py + 21, 7)
    w.animal('ducks', 'duck.a', ani('duck_01'), 312, py + 21, 1)
    w.add('prop', 'forge', trim(T(627, 273, 21, 29)), 277, 144)
    w.add('prop', 'ore', sp('ore.s'), 216, 152); w.add('prop', 'well', sp('wellRoof'), 344, 94)
    for x, y, nm in [(110, 156, 'fl.daisyL'), (206, 122, 'tuft2'), (198, 120, 'fl.white2'), (12, 118, 'fl.daisy'), (342, 122, 'fl.redL'), (346, 138, 'fl.blueL'), (286, 150, 'tuft4'), (118, 122, 'grassS2'), (20, 154, 'tuft1')]:
        if w.on((x - 8, y - 12, 16, 13)): w.add('flat', nm, sp(nm), x, y, z=0, fp=None)
    # ---------------- villagers: back yard, street and front
    V = [(1, 122, 142, 'bashL8', 'spikeyhair', 0, 'Personal'), (2, 62, 111, 'walk', 'longhair', 1, 'Personal'), (3, 22, 94, 'attn', 'bowlhair', 0, 'Personal'),
         (4, 112, 110, 'walkL', 'curlyhair', 2, 'Personal'), (5, 104, A + 2, 'sleepL', 'mophair', 0, 'Personal'), (6, 142, 146, 'listo', 'shorthair', 1, 'Westock'),
         (7, 236, 144, 'bash2', 'mophair', 2, 'dardo'), (8, 252, A + 2, 'sleep', 'bowlhair', 1, 'dardo'), (9, 346, 112, 'walkL', 'longhair', 0, 'whatsnap')]
    ovl = []
    for nn, x, y, st, hair, skin, lot in V:
        left = 'L' in st
        if st.startswith('bash'):
            im = villager('strike', int(st[-1]), hair, skin, left=left); w.add('prop', f'anvil.{nn}', trim(T(595, 287, 29, 17)), x + (-19 if left else 19), y + 1, z=y - 1); w.spots.append((nn, x, y))
        elif st.startswith('walk'): im = villager('walk', 2, hair, skin, left=left)
        elif st.startswith('sleep'): im = dim(villager('idle', 0, hair, skin, left=left)); w.sleeps.append((nn, x, y))
        else: im = villager('idle', 0, hair, skin, left=left); w.spots.append((nn, x, y))
        c.q.append((y, len(c.q), im, x - 48, y - 39)); w.vill.append((nn, x, y)); w.where.append((nn, x, y, lot))
        if st == 'attn': w.bubbles.append((nn, (x - 9, y - 21 - 24, 18, 26))); ovl.append(('attn', x, y - 21))
        if st == 'listo': w.bubbles.append((nn, (x - 9, y - 21 - 20, 18, 21))); ovl.append(('listo', x, y - 21))
        if st.startswith('sleep'): ovl.append(('z', x + (-7 if left else 4), y - 27))
        ovl.append(('n', x, y, nn, nn == 1))
        if nn == 1: ovl.append(('ptr', x, y - 23))
    for b, name, col in ((farm, 'Personal', '#E69F00'), (ware, 'Westock', '#56B4E9'), (shop, 'dardo', '#009E73'), (yhut, 'whatsnap', '#F0E442')): w.label(b['x'], b['top'], name, col, name)
    # ---------------- forest: no room behind the houses, so it lives in the gaps of the back edge
    for x in range(10, W - 6, 13):
        if 124 < x < 160: continue
        tx = x + rnd.randint(-2, 2); ty = w.top(tx) + 14 + rnd.randint(0, 4); fp = (tx - 5, ty - 6, 10, 5)
        if w.free(fp) and not any(o['kind'] == 'building' and hit(fp, grow(o['rect'], 3)) for o in w.objs) and not any(hit((tx - 15, ty - 34, 30, 30), L['r']) for L in w.labels) and not any(hit((tx - 15, ty - 34, 30, 34), r) for _, r in w.bubbles):
            w.add('forest', f'tree.{x}', tree(rnd.randrange(4)), tx, ty)
    w.add('forest', 'tree.l', tree(1), 22, 40); w.add('forest', 'pine.r', sp('tree.pineL'), 347, 50); w.add('prop', 'bush.f', sp('bush.s'), 132, 122)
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
    cut = lambda im: im.crop((0, 2, W, w.H))    # 176 px = one size bucket: 14 px of headroom over the island's top
    cut(c.im).resize((W * scale, (w.H - 2) * scale), Image.NEAREST).save(out.replace('.png', '-alpha.png'))
    desktop(cut(c.im), scale, out); desktop(cut(w.overlay()), scale, out.replace('.png', '-debug.png'))
    return bad


if __name__ == '__main__':
    sys.exit(1 if compose(3, HERE + '/aldea-village-mockup-short.png') else 0)
