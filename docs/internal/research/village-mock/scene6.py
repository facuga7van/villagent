# Aldea village mockup v6: the shallow profile WITH DEPTH (176 logical px). The street runs through the middle and the lots
import os
HERE = os.path.dirname(os.path.abspath(__file__)).replace(os.sep, '/')
# zigzag: one neighborhood builds above the street and keeps its yard below, the next one the other way round. Buildings
# below the street are seen from behind (door on the far side: it opens straight onto the street).
import random, sys
from lib import *
from sprites import sp, strip, elem, E
from houses import house, hut
from chars import villager
from scene import number, dim, YELLOW
from scene3 import hut_door, glyph_attn, desktop, hit, grow, COOL, ORANGE, WHITE
from scene4 import WX, door

TOP, YS, YB = 14, 78, 158          # grass 14..158 (144 px): 64 above the street, the street, 64 below
UP, UP2, DOWN = 72, 76, 154        # feet: main building above, a second one above, any building below (top = 98, 4 px under the street)


def compose(W, out, scale=3, size=None, seed=7):
    rnd = random.Random(seed); cols = (W - 8) // 16; x0 = (W - 16 * cols) // 2
    narrow, wide = W < 320, W > 400
    if narrow: lots = {'Personal': (0, 100), 'Colmena': (100, 162), 'horno': (162, 226), 'campanas': (226, 288)}; OX = {'Personal': 0, 'Colmena': 100, 'horno': 162, 'campanas': 228}
    elif wide: lots = {'Personal': (0, 202), 'Colmena': (202, 302), 'horno': (302, 428), 'campanas': (428, 528)}; OX = {'Personal': 40, 'Colmena': 216, 'horno': 322, 'campanas': 424}
    else: lots = {'Personal': (0, 132), 'Colmena': (132, 204), 'horno': (204, 288), 'campanas': (288, 360)}; OX = {'Personal': 0, 'Colmena': 132, 'horno': 204, 'campanas': 284}
    w = WX(W, YB + 18, lots); w.cliff = 1; c = w.c
    prof = [0] * cols; bprof = [0] * cols
    if wide: prof[:2] = [2, 1]; prof[-2:] = [1, 2]; bprof[:2] = [2, 1]; bprof[-2:] = [1, 2]; bprof[11:13] = [1, 1]
    elif not narrow: bprof[0] = bprof[-1] = 1
    w.island(x0, YB, 9, prof, bprof, rnd)
    tree = lambda i=0: strip(E + 'Plants/spr_deco_tree_01_strip4.png', i, 4)
    ani = lambda nm, i=0: strip(E + f'Animals/spr_deco_{nm}_strip4.png', i, 4)
    smoke = strip(E + 'VFX/Chimney Smoke/chimneysmoke_02_strip30.png', 4, 30)
    def at(lot): w.ox = OX[lot]
    V = []; B = {}
    w.ox = 0; w.path('street', x0 + (32 if wide else 0), YS, 16 * cols - (64 if wide else 0), 16, None, None)

    # ---------------- Personal: builds ABOVE. Below: corral, field, workspots
    at('Personal')
    if not narrow: w.building('hut.personal', door(hut_door('orange'), 'Personal'), 32, UP2, ('front', 16), 'Personal'); w.path('to.hut', 24, UP2, 16, YS - UP2 + 4, ('door', 'hut.personal'), 'top')
    fx = 82 if not narrow else 52
    B['Personal'] = w.building('farmhouse', door(house('orange', 'dww', ('flatB', 'tiles'), xmark=(2,)), 'Personal'), fx, UP, ('front', 16), 'Personal')
    w.path('to.farm', fx - 24, UP, 16, YS - UP + 4, ('door', 'farmhouse'), 'top')
    cx = 24
    w.enclosure('corral', 'pen', cx, 100, 3, 3, ('top', 1)); w.animal('corral', 'cow', ani('cow'), cx + 24, 138, 6)
    for r, kind in enumerate(['wheat_05', 'pumpkin_05']):
        for x in range(cx + 60 + r * 3, cx + (132 if wide else 92), 11):
            if w.free((x + w.ox - 8, 112 + r * 12 - 9, 16, 12)): w.decal(elem('Crops/soil_00.png'), x - 8, 112 + r * 12 - 9); w.add('crop', f'crop.{r}.{x}', elem(f'Crops/{kind}.png'), x, 112 + r * 12)
    V += [(1, cx + (96 if not narrow else 54), 142, 'bashL8' if not narrow else 'bash8', 'spikeyhair', 0), (2, 49 if not narrow else 64, 90, 'walk', 'longhair', 1), (3, fx + (38 if not narrow else 34), 75, 'attn', 'bowlhair', 0), (4, 16 if not narrow else 18, 124, 'walk', 'curlyhair', 2), (5, fx - 16 + 18, UP + 2, 'sleepL', 'mophair', 0)]
    # ---------------- Colmena: builds BELOW (seen from behind). Above: the sheep pen and the road out of the village
    at('Colmena')
    wx = 38 if not narrow else 34
    B['Colmena'] = w.building('warehouse', swap(house('blue', 'ww', ('flatB', 'tiles'), xmark=(1,)), COOL), wx, DOWN, ('back', 24), 'Colmena')
    w.enclosure('sheep', 'pen', wx - 22, 38, 3, 2, ('bottom', 1)); w.animal('sheep', 'sheep.a', ani('sheep_01'), wx + 2, 59, 7)
    w.path('to.sheep', wx - 6, 70, 16, YS - 70, ('gate', 'sheep'), 'top')
    if not narrow: w.path('north', -2, TOP, 16, YS - TOP, ('edge', 'top'), 'top'); w.add('prop', 'crates.w', sp('crates1'), 70 if wide else 68, DOWN - 2)
    V += [(6, 8 if not narrow else 6, 72 if not narrow else 74, 'listo', 'shorthair', 1)]
    # ---------------- horno: builds ABOVE. Below: its second house (from behind) and the smithy yard
    at('horno')
    sx = 56 if not narrow else 34
    B['horno'] = w.building('workshop', door(house('green', 'wd', ('flatB', 'tiles'), xmark=(0,)), 'horno'), sx, UP, ('front', 32), 'horno')
    w.path('to.shop', sx, UP, 16, YS - UP + 4, ('door', 'workshop'), 'top')
    w.add('part', 'chimney.shop', sp('chim3'), sx - 14, UP, sink=-14, z=B['horno']['z'] + .5, fp=None, grp='workshop'); w.fx.append((sx - 19 + w.ox, UP - 30 - 30, 10, 30))
    if not narrow: w.building('hut.horno', hut('green'), 20, DOWN, ('back', 16), 'horno'); w.add('tree', 'pine.d', sp('tree.pineS'), 14, 62)
    fgx = 72 if not narrow else 50
    w.add('prop', 'forge', trim(T(627, 273, 21, 29)), fgx, 126)
    V += [(7, fgx - 24, 142, 'bash2', 'mophair', 2), (8, sx + 8 - 18, UP + 2, 'sleep', 'bowlhair', 1)]
    # ---------------- campanas: builds BELOW (seen from behind). Above: the duck pen and the garden
    at('campanas')
    hx = 38 if not narrow else 18
    B['campanas'] = w.building('hut.campanas', swap(hut('orange'), YELLOW), hx, DOWN, ('back', 16), 'campanas')
    w.enclosure('ducks', 'pen', hx - 28, 38, 3, 2, ('bottom', 1)); w.animal('ducks', 'duck.a', ani('duck_01'), hx - 4, 59, 1)
    w.path('to.ducks', hx - 12, 70, 16, YS - 70, ('gate', 'ducks'), 'top')
    for i, kind in enumerate(['sunflower_05', 'cabbage_04']):
        if w.free((hx - 26 + i * 12 + w.ox - 3, 120 - 3, 6, 3)): w.decal(elem('Crops/soil_01.png'), hx - 34 + i * 12, 111); w.add('crop', f'garden.{i}', elem(f'Crops/{kind}.png'), hx - 26 + i * 12, 120)
    V += [(9, hx - 22 if not narrow else hx + 22, 142, 'walk', 'longhair', 0)]
    V = [(n, x + OX[l], y, st, h, sk, l) for (n, x, y, st, h, sk), l in zip(V, ['Personal'] * 5 + ['Colmena'] + ['horno'] * 2 + ['campanas'])]
    w.ox = 0; w.dirt()
    # ---------------- villagers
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
    for name, col in (('Personal', '#E69F00'), ('Colmena', '#56B4E9'), ('horno', '#009E73'), ('campanas', '#F0E442')): w.label(B[name]['x'], B[name]['top'] + (6 if B[name]['y'] < YS else 10), name, col, name)
    # ---------------- trees: the back edge above the yards, the margins, the corners. Never a crown over a label, a door, a bubble or a villager
    keep = [L['r'] for L in w.labels] + [r for _, r in w.bubbles] + [(x - 12, y - 30, 24, 46) for _, x, y in w.vill] + [d['rect'] for d in w.doors] + [grow(d['apron'], 2) for d in w.doors]
    def plant(kind, name, x, y, im=None):
        im = im or tree(rnd.randrange(4)); crown = (x - 15, y - 34, 30, 30); fp = (x - 5, y - 6, 10, 5)
        ok = w.free(fp) and not any(hit(crown, grow(e['r'], 1)) for e in w.encl) and not any(hit(crown, r) for r in keep) and not any(o['kind'] in ('building', 'part', 'prop', 'animal', 'crop') and hit(crown, o['rect']) for o in w.objs)
        if kind == 'tree': ok = ok and w.on((x - 16, y - 34, 32, 34))
        if ok: w.add(kind, name, im, x, y)
        return ok
    for x in range(x0 + 10, W - 10, 14): plant('forest', f'tree.{x}', x + rnd.randint(-2, 2), w.top(x) + 16 + rnd.randint(0, 6))
    n = 0
    for i in range(160 if wide else 60):
        x, y = rnd.randint(14, W - 14), rnd.choice([rnd.randint(40, 74), rnd.randint(132, 154)])
        if n < (9 if wide else 3) and plant('tree', f'grove.{i}', x, y, sp('tree.pineS') if i % 3 == 0 else None): n += 1
    for x, y, nm in [(rnd.randint(12, W - 12), rnd.choice([rnd.randint(30, 76), rnd.randint(100, 152)]), rnd.choice(['fl.daisyL', 'fl.redL', 'tuft2', 'tuft4', 'fl.blueL', 'clover1', 'fl.white2'])) for _ in range(10 if not wide else 18)]:
        if w.on((x - 8, y - 12, 16, 13)) and not any(hit((x - 6, y - 8, 12, 9), grow(d['apron'], 2)) for d in w.doors) and not any(hit((x - 6, y - 8, 12, 9), p['r']) for p in w.paths) and not any(o['fp'] and hit((x - 6, y - 8, 12, 9), o['fp']) for o in w.objs): w.add('flat', nm, sp(nm), x, y, z=0, fp=None)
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
    ys = sorted({y for _, _, y in w.vill})
    print(f'{out}: {W}x{w.H} logical, {len(w.objs)} objects, villager y: {ys}, {len(bad)} violations'); [print('  -', b) for b in bad]
    def frame(im):   # the real box can be a few px bigger than the bucket: the island is centered in it
        if not size: return im
        out_ = Image.new('RGBA', size, (0, 0, 0, 0)); out_.alpha_composite(im, ((size[0] - im.width) // 2, size[1] - im.height)); return out_
    frame(c.im).resize(((size or c.im.size)[0] * scale, (size or c.im.size)[1] * scale), Image.NEAREST).save(out.replace('.png', '-alpha.png'))
    desktop(frame(c.im), scale, out); desktop(frame(w.overlay()), scale, out.replace('.png', '-debug.png'))
    return bad


if __name__ == '__main__':
    P = HERE + '/aldea-shallow2-'
    n = len(compose(360, P + '360x176.png')) + len(compose(528, P + '537x182.png', size=(537, 182))) + len(compose(288, P + '288x176.png'))
    sys.exit(1 if n else 0)
