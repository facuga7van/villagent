from lib import *
Y0 = {'blue': 144, 'green': 272, 'orange': 400, 'red': 528, 'purple': 656}


def hut(color):  # the complete small gable house of the tileset, 32x56
    return T(520, Y0[color] + 24, 32, 56)


def house(color, wall, rows=('flatB', 'tiles'), xmark=()):
    """flat-roof house from the kit. wall: one char per middle column, p=plain w=window d=door. 16+16n wide, 24+16*len(rows) tall"""
    y0 = Y0[color]; n = len(wall); ry = {'flatA': 16, 'flatB': 32, 'tiles': 48}
    im = Image.new('RGBA', (16 + 16 * n, 8 + 16 * len(rows) + 16), (0, 0, 0, 0))
    flat = T(420, y0 + 64)  # plain flat-roof tile (the kit's only untextured one in every color)

    def row(dy, sy, mids, sh=16, so=0):
        im.alpha_composite(T(248, y0 + sy + so, 8, sh), (0, dy))
        for i, m in enumerate(mids): im.alpha_composite(m if isinstance(m, Image.Image) else T(256, y0 + m + so, 16, sh), (8 + 16 * i, dy))
        im.alpha_composite(T(272, y0 + sy + so, 8, sh), (8 + 16 * n, dy))
    row(0, 0, [0] * n, 8, 8)
    y = 8
    for r in rows:
        row(y, ry[r], [(T(288, y0 + 16) if i in xmark and r == 'flatB' else flat) if r.startswith('flat') else ry[r] for i in range(n)]); y += 16
    row(y, 64, [{'p': 64, 'w': 80, 'd': 96}[ch] for ch in wall])
    return im


if __name__ == '__main__':
    c = Canvas(420, 100, (99, 199, 77, 255)); x = 4
    for col, wall, rows, xm in [('orange', 'wdw', ('flatB', 'tiles'), ()), ('blue', 'dw', ('flatB', 'tiles', 'tiles'), (0,)), ('green', 'wdw', ('flatA', 'flatB', 'tiles'), (0, 2)), ('red', 'wdpw', ('flatB', 'tiles'), (1, 2)), ('purple', 'd', ('flatA', 'flatB', 'tiles'), ())]:
        h = house(col, wall, rows, xm); c.put(h, x, 90 - h.height); x += h.width + 6
    c.put(hut('red'), 340, 34)
    c.save('houses.png', 4)
