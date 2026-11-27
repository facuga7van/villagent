# Aldea organic town prototype: a plaza, roads growing from it in 2D, one neighborhood per group around it, one house per
# terminal. Growth only ever appends: a house's place depends on its group's index and its own index, never on what comes
# after. The island is the hull of what is built, plus a meadow margin. Reuses the mock's World (drawing + the 8 invariants).
import os
HERE = os.path.dirname(os.path.abspath(__file__)).replace(os.sep, '/')
import random, sys, zlib
from lib import *
from sprites import sp, strip, elem, E
from houses import house, hut
from chars import villager
from scene import number, dim, YELLOW
from scene3 import hut_door, glyph_attn, desktop, hit, grow, COOL, ORANGE, WHITE
from scene4 import WX

WALLS = {}
H = lambda *k: zlib.crc32(':'.join(map(str, k)).encode())
ORDER = ['W', 'E', 'N', 'S', 'NE', 'SW', 'NW', 'SE']       # where the k-th group settles around the plaza (seeded in the real thing)
R = 144                                                     # where the cross streets leave the east-west street (reserved even when unused)
NAMES = ['Personal', 'Westock', 'dardo', 'whatsnap', 'blog', 'tesis', 'infra', 'juegos']
ROOF = ['orange', 'blue', 'green', 'yellow', 'red', 'purple', 'blue2', 'green']
CHIP = ['#E69F00', '#56B4E9', '#009E73', '#F0E442', '#D55E00', '#CC79A7', '#0072B2', '#BBBBBB']
RAMP = {'orange': ('#fee761', '#feae34', '#f77622'), 'blue': ('#2ce8f5', '#0099db', '#124e89'), 'green': ('#63c74d', '#3e8948', '#265c42'), 'yellow': ('#ffffff', '#fee761', '#feae34'),
        'red': ('#f77622', '#be4a2f', '#a22633'), 'purple': ('#f6757a', '#b55088', '#68386c'), 'blue2': ('#0099db', '#124e89', '#262b44')}
HALL = ['flat3', 'flat2', 'flat2', 'hutd', 'flat2', 'hutd', 'flat3', 'flat2']
PEN = {0: 'cow', 1: 'sheep_01', 3: 'duck_01', 4: 'pig_01', 6: 'chicken_01'}


def sprite(kind, g, back):
    """-> (image, door dx from its left, door side). A house on the far side of a road is seen from behind"""
    col = ROOF[g]; kit = {'yellow': 'orange', 'blue2': 'blue'}.get(col, col)
    fix = (lambda im: swap(im, YELLOW)) if col == 'yellow' else (lambda im: swap(im, COOL)) if col == 'blue' else (lambda im: im)
    ramp = lambda im: swap(im, dict(zip(('#f6757a', '#e43b44', '#a22633'), RAMP[col])))
    if kind == 'hutd': return (fix(hut(kit)), 16, 'back') if back else (ramp(fix(hut_door(kit))), 16, 'front')
    n = 3 if kind == 'flat3' else 2
    wall = ('w' * (n - 1) + 'p' if n > 2 else 'w' * n) if back else ('dwp' if n > 2 else 'dw')
    WALLS[id_ := len(WALLS)] = wall
    im = fix(house(kit, wall, ('flatB', 'tiles'), xmark=(1,)))
    im.info['wall'] = wall
    return (im, 8 + 16 * (n // 2) + 8, 'back') if back else (ramp(im), 16, 'front')


def plan(counts):
    """the town in its own coordinates (plaza at 0,0) -> buildings, paths, pens. Pure and append-only in (group index, house index)"""
    B = []; pens = []; arms = {}
    P = [dict(name='street', r=(-24, -24, 48, 16), end=None, far=None), dict(name='plaza.s', r=(-24, 8, 48, 16), end=('path', None), far='bottom'),
         dict(name='plaza.w', r=(-24, -8, 16, 16), end=('path', None), far='left'), dict(name='plaza.e', r=(8, -8, 16, 16), end=('path', None), far='right')]
    for g, n in enumerate(counts):
        d = ORDER[g]; arms[d] = g
        if n == 0: continue
        if d in ('E', 'W'):
            sx = 1 if d == 'E' else -1; cur = {'a': 32, 'b': 40}; far = 24
            def put(row, wd):
                x = cur[row]
                if x < R + 20 and x + wd > R - 4: x = R + 22             # the cross street's gap, always
                cur[row] = x + wd + 6; return x
            for i in range(n):
                row = 'a' if i % 2 == 0 else 'b'; kind = HALL[g] if i == 0 else ['hutd', 'flat2'][H(g, i) % 2]
                if i and cur[row] < R - 4 and cur[row] + 48 > R - 4 >= cur[row] + 32: kind = 'hutd'
                im, dx, side = sprite(kind, g, row == 'b'); wall = im.info.get('wall'); x = put(row, im.width); off = [4, 8, 12][H(g, i, 'o') % 3]
                left = x if sx > 0 else -x - im.width; door = left + (dx if sx > 0 else im.width - dx) if side == 'front' else left + dx
                if side == 'front' and sx < 0: im = flip(im); wall = wall and wall[::-1]
                name = f'{NAMES[g]}.{i}'; foot = -8 - off if row == 'a' else 8 + off + im.height
                B.append(dict(name=name, g=g, i=i, im=im, cx=left + im.width // 2, foot=foot, side=side, dx=door - left, hall=i == 0, wall=wall))
                stub = (door - 8, foot, 16, off) if row == 'a' else (door - 8, 8, 16, off)
                P.append(dict(name=f'stub.{name}', r=stub, end=('door', name), far='top' if row == 'a' else 'bottom')); far = max(far, abs(door) + 8)
            if g in PEN:                                                 # the yard closes the street: it moves out as the neighborhood grows
                row = 'a' if cur['a'] <= cur['b'] else 'b'; x = put(row, 48); left = x if sx > 0 else -x - 48; y0 = -66 if row == 'a' else 18
                pens.append(dict(name=f'pen.{g}', x=left, y=y0, cols=3, rows=3, gate=('bottom' if row == 'a' else 'top', 1), animal=PEN[g]))
                P.append(dict(name=f'link.{g}', r=(left + 16, -18, 16, 10) if row == 'a' else (left + 16, 8, 16, 18), end=('gate', f'pen.{g}'), far='top' if row == 'a' else 'bottom')); far = max(far, abs(left + 24) + 8)
            arms[d] = dict(g=g, sx=sx, far=far)
        else:
            sy = -1 if 'N' in d else 1; lx = 0 if len(d) == 1 else (R + 8) * (1 if 'E' in d else -1); last = None
            for i in range(n):
                j = i // 2; right = i % 2 == 0; kind = HALL[g] if i == 0 else ['hutd', 'flat2'][H(g, i) % 2]
                im, dx, side = sprite(kind, g, False); wall = im.info.get('wall'); foot = -(92 + 76 * j) if sy < 0 else 136 + 76 * j
                left = lx + 14 if right else lx - 14 - im.width
                if not right: im = flip(im); dx = im.width - dx; wall = wall and wall[::-1]
                name = f'{NAMES[g]}.{i}'; door = left + dx
                B.append(dict(name=name, g=g, i=i, im=im, cx=left + im.width // 2, foot=foot, side='front', dx=dx, hall=i == 0, wall=wall))
                P.append(dict(name=f'spur.{name}', r=(lx + 8, foot, door + 8 - lx - 8, 16) if right else (door - 8, foot, lx - 8 - door + 8, 16), end=('door', name), far='right' if right else 'left')); last = foot
            y_end = last if sy < 0 else last + 16
            if g in PEN:
                y0 = last - 62 - 48 if sy < 0 else last + 16 + 8
                pens.append(dict(name=f'pen.{g}', x=lx - 24, y=y0, cols=3, rows=3, gate=('bottom' if sy < 0 else 'top', 1), animal=PEN[g])); y_end = y0 + 48 if sy < 0 else y0
            a0 = (-24 if sy < 0 else 24) if lx == 0 else (-8 if sy < 0 else 8)
            P.append(dict(name=f'lane.{d}', r=(lx - 8, min(a0, y_end), 16, abs(y_end - a0)), end=('gate', f'pen.{g}') if g in PEN else ('path', None), far='top' if sy < 0 else 'bottom'))
            arms[d] = dict(g=g, lx=lx)
    for d, sx in (('E', 1), ('W', -1)):                                  # the east-west street reaches its last door, and the cross streets that leave it
        far = arms[d]['far'] if isinstance(arms.get(d), dict) else 0
        if any(isinstance(arms.get(q), dict) for q in (('NE', 'SE') if sx > 0 else ('NW', 'SW'))): far = max(far, R + 16)
        if far > 24: P.append(dict(name=f'lane.{d}', r=(24 if sx > 0 else -far, -8, far - 24, 16), end=('path', None), far='right' if sx > 0 else 'left'))
    return B, P, pens


def hull(rects, m=10):
    """the island around what is built: per 16 px column the span of its content plus a margin, then steps of one cell at most"""
    x0 = min(r[0] for r in rects) - m - 16; x1 = max(r[0] + r[2] for r in rects) + m + 16; cols = -(-(x1 - x0) // 16)
    top = [10 ** 6] * cols; bot = [-10 ** 6] * cols
    for x, y, w, h in rects:
        for c in range(max(0, (x - m - x0) // 16), min(cols, (x + w + m - x0) // 16 + 1)): top[c] = min(top[c], y - m - 8); bot[c] = max(bot[c], y + h + m)
    Y0 = min(top); Y1 = max(bot); n = -(-(Y1 - Y0) // 16); yb = Y0 + 16 * n
    pr = [min(n - 2, max(0, (t - Y0) // 16)) if t < 10 ** 6 else n for t in top]; bp = [min(n - 2, max(0, (yb - b) // 16)) if b > -10 ** 6 else n for b in bot]
    def relax(a):
        for _ in range(4 * cols):
            for c in range(cols):
                for q in (c - 1, c + 1):
                    if 0 <= q < cols and a[c] > a[q] + 1: a[c] = a[q] + 1
            for c in range(1, cols - 1):
                if a[c] < a[c - 1] and a[c] < a[c + 1]: a[c + 1] = a[c]   # no one-cell peak: the pack has no tile for it
        return a
    pr, bp = relax(pr), relax(bp)
    for c in range(cols):                                               # a column keeps at least 3 cells of grass
        while n - pr[c] - bp[c] < 3:
            if pr[c] >= bp[c]: pr[c] -= 1
            else: bp[c] -= 1
    return x0, yb, n, relax(pr), relax(bp), cols


def compose(counts, out=None, scale=3, box=None, seed=7, states=True):
    rnd = random.Random(seed); B, P, pens = plan(counts)
    tree = lambda i=0: strip(E + 'Plants/spr_deco_tree_01_strip4.png', i, 4)
    ani = lambda nm, i=0: strip(E + f'Animals/spr_deco_{nm}_strip4.png', i, 4)
    rects = [(b['cx'] - b['im'].width // 2, b['foot'] - b['im'].height - 10, b['im'].width, b['im'].height + 30) for b in B] + [p['r'] for p in P] + [(q['x'], q['y'], 48, 48) for q in pens] + [(-56, -36, 112, 72)]
    x0, yb, n, prof, bprof, cols = hull(rects)
    ox = 8 - x0; oy = 26 - (yb - 16 * n); W = 16 * cols + 16; Hh = yb + oy + 34
    w = WX(W, Hh, {NAMES[g]: (0, W) for g in range(len(counts))}); c = w.c
    w.island(8, yb + oy, n, prof, bprof, rnd)
    T_ = lambda r: (r[0] + ox, r[1] + oy, r[2], r[3])
    built = {}
    for b in B:
        o = w.building(b['name'], b['im'], b['cx'] + ox, b['foot'] + oy, (b['side'], b['dx']), NAMES[b['g']]); b['o'] = o; built[b['name']] = (b['cx'], b['foot'])
    chim = []
    for b in B:
        if b['wall'] and 'p' in b['wall']:
            col = b['wall'].index('p') if b['wall'][0] == 'p' else b['wall'].rindex('p'); x = b['cx'] - b['im'].width // 2 + 8 + 16 * col + 8
            w.add('part', 'chimney.' + b['name'], sp('chim1'), x + ox, b['foot'] + oy, sink=-30, z=b['o']['z'] + .5, fp=None, grp=b['name']); chim.append((b, x))
    for q in pens:
        w.enclosure(q['name'], 'pen', q['x'] + ox, q['y'] + oy, q['cols'], q['rows'], q['gate']); e = w.encl[-1]
        w.animal(q['name'], q['animal'], ani(q['animal']), e['inner'][0] + 6, e['inner'][1] + e['inner'][3] - 2, 7 if q['animal'] != 'duck_01' else 1)
    for p in P: x, y, ww, hh = T_(p['r']); w.path(p['name'], x, y, ww, hh, p['end'], p['far'])
    w.dirt()
    w.add('prop', 'plaza.well', sp('well'), ox, oy + 9, fp=(ox - 7, oy + 1, 14, 6)); w.add('prop', 'plaza.sign', trim(T(752, 208, 16, 16)), ox - 34, oy + 28)
    # ---------------- one villager per house, beside its own door
    V = []; ovl = []; k = 0
    cyc = ['walk', 'bash', 'attn', 'walk', 'sleep', 'listo', 'bash', 'sleep', 'walk']
    for b in sorted(B, key=lambda b: (b['g'], b['i'])):
        o = b['o']; d = next(d for d in w.doors if d['b'] == b['name']); st = cyc[k % 9] if states else 'walk'; k += 1
        base = d['y'] + (6 if d['side'] == 'front' else -4)
        for dxv, dyv in ((22, 0), (-22, 0), (30, 6), (-30, 6), (22, 14), (-22, 14), (40, 0), (-40, 0), (0, 22), (36, 20), (-36, 20), (50, 4), (-50, 4), (22, -10), (-22, -10), (60, 10), (-60, 10)):
            x, y = d['x'] + dxv, base + dyv; body = (x - 9, y - 22, 18, 35); bub = (x - 9, y - 47, 18, 26)
            need = [body] + ([bub] if st in ('attn', 'listo') else []) + ([(x + 5, y - 6, 29, 8)] if st == 'bash' else [])
            if all(w.on(r) for r in need) and not any(o2['fp'] and hit((x - 7, y - 4, 14, 6), grow(o2['fp'], 2)) for o2 in w.objs) and not any(hit((x - 1, y - 1, 2, 2), e['r']) for e in w.encl) and (st != 'bash' or w.free((x + 5, y - 6, 29, 8))) and not any(hit(body, o2['rect']) for o2 in w.objs if o2['kind'] == 'building' and o2['z'] >= y) \
               and not any(hit(body, (vx - 10, vy - 24, 20, 38)) for _, vx, vy in w.vill) and not any(hit(r, rb) for r in need for _, rb in w.bubbles) and not any(hit(bub, (vx - 8, vy - 21, 16, 22)) for _, vx, vy in w.vill if st in ('attn', 'listo')) \
               and not any(hit((x - 7, y - 3, 14, 5), dd['apron']) for dd in w.doors) and not any(hit(body, dd['rect']) for dd in w.doors if dd['side'] == 'front'): break
        else: continue
        hair = ['spikeyhair', 'longhair', 'bowlhair', 'curlyhair', 'mophair', 'shorthair'][k % 6]; skin = k % 3
        if st == 'bash': im = villager('strike', 8, hair, skin); w.add('prop', f'anvil.{k}', trim(T(595, 287, 29, 17)), x + 19, y + 1, z=y - 1); w.spots.append((k, x, y))
        elif st == 'sleep': im = dim(villager('idle', 0, hair, skin)); w.sleeps.append((k, x, y)); ovl.append(('z', x + 4, y - 27))
        elif st == 'walk': im = villager('walk', 2, hair, skin)
        else: im = villager('idle', 0, hair, skin); w.spots.append((k, x, y))
        c.q.append((y, len(c.q), im, x - 48, y - 39)); w.vill.append((k, x, y)); w.where.append((k, x, y, NAMES[b['g']]))
        if st == 'attn': w.bubbles.append((k, (x - 9, y - 45, 18, 26))); ovl.append(('attn', x, y - 21))
        if st == 'listo': w.bubbles.append((k, (x - 9, y - 41, 18, 21))); ovl.append(('listo', x, y - 21))
        ovl.append(('n', x, y, k, k == 1))
    for b in B:
        if b['hall']: w.label(b['o']['x'], b['o']['top'] + 6, NAMES[b['g']], CHIP[b['g']], NAMES[b['g']])
    # ---------------- the meadow: fields by the farm, then trees wherever nothing that matters is behind their crown
    keep = [L['r'] for L in w.labels] + [r for _, r in w.bubbles] + [(x - 12, y - 30, 24, 46) for _, x, y in w.vill] + [d['rect'] for d in w.doors] + [grow(d['apron'], 3) for d in w.doors] + [grow(p['r'], 2) for p in w.paths]
    def plant(name, x, y, im):
        crown = (x - im.width // 2, y - im.height, im.width, im.height - 4); fp = (x - 5, y - 6, 10, 5)
        if w.free(fp) and w.on((x - 8, y - 10, 16, 10)) and not any(hit(crown, grow(e['r'], 1)) for e in w.encl) and not any(hit(crown, r) for r in keep) and not any(o['kind'] != 'forest' and o['kind'] != 'flat' and hit(crown, o['rect']) for o in w.objs):
            w.add('forest', name, im, x, y); return True
    for i in range(4 * cols):
        if w.objs and sum(o['kind'] == 'crop' for o in w.objs) >= 12: break
        x, y = rnd.randint(20, W - 20), rnd.randint(40, Hh - 60)
        if all(w.free((x + dx - 8, y + dy - 9, 16, 12)) and not any(hit((x + dx - 8, y + dy - 14, 16, 16), r) for r in keep) for dx in (0, 11, 22) for dy in (0, 12)):
            for dy, kind in ((0, 'wheat_05'), (12, 'pumpkin_05')):
                for dx in (0, 11, 22): c.put(elem('Crops/soil_00.png'), x + dx - 8, y + dy - 9); w.add('crop', f'crop.{i}.{dx}.{dy}', elem(f'Crops/{kind}.png'), x + dx, y + dy)
    for i in range(14 * cols):
        x, y = rnd.randint(12, W - 12), rnd.randint(30, Hh - 40)
        plant(f'tree.{i}', x, y, sp('tree.pineL') if i % 5 == 0 else tree(rnd.randrange(4)))
    c.flush()
    for L in w.labels: w.draw_label(L)
    for o in ovl:
        if o[0] == 'n': number(c, o[1], o[2], o[3], o[4])
        if o[0] == 'z': c.put(text('z', WHITE), o[1], o[2])
    for o in ovl:
        if o[0] == 'listo': w.bubble(o[1], o[2], sheet('UI/confirm.png'))
    for o in ovl:
        if o[0] == 'attn': w.bubble(o[1], o[2], glyph_attn(), fill=ORANGE, w=16, h=20, ring=True)
    bad = w.check()
    for b, x in chim:   # 9: a chimney stands over a plain wall column, never over the door or a window, at the far end from the door
        left = b['cx'] - b['im'].width // 2; col = (x - left - 8) // 16; dcol = (b['dx'] - 8) // 16; plain = [i for i, ch in enumerate(b['wall']) if ch == 'p']
        if b['wall'][col] != 'p' or col == dcol or abs(col - dcol) < max(abs(i - dcol) for i in plain): bad.append(f"9 chimney of {b['name']} over column {col} ('{b['wall'][col]}'), door at column {dcol}")
    print(f'{counts}: island {W}x{Hh} logical, {len(B)} houses, {len(w.vill)} villagers, {len(w.paths)} roads, {len(bad)} violations'); [print('  -', b) for b in bad[:12]]
    return dict(im=c.im, dbg=w.overlay(), built=built, bad=bad, W=W, H=Hh, plaza=(ox, oy))


def boxed(im, box, S):  # the island inside the overlay's box (logical px at scale S), resting on its bottom
    out = Image.new('RGBA', box, (0, 0, 0, 0)); out.alpha_composite(im, ((box[0] - im.width) // 2, box[1] - im.height)); return out


if __name__ == '__main__':
    Pth = HERE + '/aldea-town-'; bad = 0
    facu = compose([5, 1, 2, 1]); bad += len(facu['bad'])
    for tag, real in (('square', (1080, 1080)), ('landscape', (1611, 546))):       # real px of the overlay's box
        S = next((s for s in (3, 2, 1) if facu['W'] * s <= real[0] and facu['H'] * s <= real[1]), 1); box = (real[0] // S, real[1] // S)
        print(f'{tag}: box {real} px -> scale {S} ({box} logical); the island needs {facu["W"]}x{facu["H"]}')
        desktop(boxed(facu['im'], box, S), S, f'{Pth}facu-{tag}.png'); desktop(boxed(facu['dbg'], box, S), S, f'{Pth}facu-{tag}-debug.png')
    stages = [[2], [3, 1], [5, 1, 2, 1], [6, 2, 3, 2, 1, 1], [6, 3, 3, 2, 2, 2, 1, 1]]; res = []
    for st in stages: r = compose(st); bad += len(r['bad']); res.append(r)
    for a, b in zip(res, res[1:]):                                                 # the hard rule: what is built never moves
        moved = [k for k, v in a['built'].items() if b['built'].get(k) != v]; assert not moved, moved
    print('growth: no house moved across the 5 stages')
    for key, name in (('im', 'growth'), ('dbg', 'growth-debug')):
        px = max(r['plaza'][0] for r in res); py = max(r['plaza'][1] for r in res); cw = max(r['W'] - r['plaza'][0] for r in res) + px + 10; ch = max(r['H'] - r['plaza'][1] for r in res) + py
        sheet_ = Image.new('RGBA', (cw * 5, ch), (0, 0, 0, 0))
        for i, r in enumerate(res): sheet_.alpha_composite(r[key], (i * cw + px - r['plaza'][0], py - r['plaza'][1]))   # every plaza at the same spot of its panel
        desktop(sheet_, 1, f'{Pth}{name}.png')
    sys.exit(1 if bad else 0)
