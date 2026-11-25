from lib import *
E = 'Elements/'
S = {
 # name: (x, y, w, h) on the 16px tileset
 'tree.pineS': (833, 61, 14, 35), 'tree.pineL': (823, 100, 18, 35), 'forest': (816, 16, 32, 32),
 'bush': (788, 22, 24, 21), 'bush.red': (788, 54, 24, 21), 'bush.orange': (788, 86, 24, 21), 'bush.s': (816, 65, 16, 15),
 'tuft1': (433, 18, 15, 13), 'tuft2': (449, 19, 15, 12), 'tuft3': (465, 19, 15, 12), 'tuft4': (481, 18, 15, 13),
 'grassS1': (438, 39, 8, 8), 'grassS2': (454, 38, 8, 9), 'grassS3': (470, 38, 8, 9), 'grassS4': (486, 39, 8, 8),
 'sprout1': (434, 50, 8, 9), 'sprout2': (450, 49, 8, 10), 'clover1': (435, 66, 13, 9), 'clover2': (451, 65, 13, 10), 'clover3': (467, 65, 13, 10),
 'rock.m': (497, 66, 14, 10), 'rock.a': (512, 65, 16, 11), 'rock.b': (530, 69, 11, 8), 'rock.c': (546, 66, 9, 6), 'stump': (512, 81, 16, 14),
 'chim1': (435, 83, 11, 13), 'chim2': (452, 82, 9, 14), 'chim3': (467, 80, 9, 16),
 'fl.blue1': (524, 18, 4, 5), 'fl.blue2': (533, 18, 5, 6), 'fl.blueL': (552, 19, 7, 8), 'fl.red1': (524, 34, 4, 5), 'fl.red2': (533, 34, 5, 6), 'fl.redL': (552, 35, 7, 8),
 'fl.white1': (524, 51, 4, 6), 'fl.white2': (532, 51, 7, 6), 'fl.daisy': (551, 52, 9, 8), 'fl.daisyL': (563, 50, 11, 11),
 'berry1': (770, 52, 8, 8), 'berry2': (768, 66, 8, 8),
 'crates2': (568, 144, 24, 37), 'crates1': (600, 152, 16, 29), 'crates3': (624, 144, 32, 32), 'board': (690, 158, 12, 22), 'plank': (718, 162, 20, 13),
 'pallet': (633, 185, 30, 32), 'ladder': (672, 185, 16, 26), 'sign.red': (722, 209, 46, 15), 'bench.red': (720, 197, 48, 11), 'mailbox': (698, 211, 14, 10),
 'anvil': (595, 286, 29, 18), 'trough': (595, 271, 29, 15), 'forgeA': (627, 271, 21, 31), 'forgeB': (666, 274, 16, 27),
 'bucket': (579, 259, 10, 11), 'barrelA': (609, 256, 15, 16), 'barrelB': (625, 256, 15, 16), 'barrelC': (641, 256, 14, 16), 'barrelD': (658, 252, 13, 20),
 'well': (598, 311, 20, 25), 'wellRoof': (646, 307, 20, 40), 'campfire': (596, 343, 23, 20), 'pail': (627, 322, 11, 13),
 'table': (797, 574, 22, 27), 'shelf': (720, 530, 16, 22), 'stall': (604, 592, 24, 32),
 'dirtDark': (224, 32, 28, 26), 'dirtLight': (224, 80, 26, 30), 'dirtSide': (256, 82, 16, 28),
 'pot1': (787, 306, 10, 13), 'pot2': (804, 305, 10, 13), 'pots3': (822, 310, 19, 20),
 'ore.gold': (789, 437, 26, 26), 'ore.iron': (789, 373, 26, 26), 'ore.s': (854, 349, 20, 16),
 'log': (786, 178, 11, 11), 'wood': (771, 179, 10, 10), 'haybale': (800, 194, 16, 12),
}
def sp(n): x, y, w, h = S[n]; return trim(T(x, y, w, h))
def strip(p, i, n): im = sheet(p); fw = im.width // n; return im.crop((i * fw, 0, i * fw + fw, im.height))
def elem(p): return sheet(E + p)
if __name__ == '__main__':
    c = Canvas(400, 330, (99, 199, 77, 255)); x = 2; y = 2; rowh = 0
    lab = []
    for n in S:
        im = sp(n)
        if x + im.width > 396: x = 2; y += rowh + 9; rowh = 0
        c.put(im, x, y); lab.append((n, x, y + im.height)); x += max(im.width, 22) + 4; rowh = max(rowh, im.height)
    y += rowh + 10; x = 2
    for p, n in [('Animals/spr_deco_chicken_01_strip4.png', 4), ('Animals/spr_deco_cow_strip4.png', 4), ('Animals/spr_deco_pig_01_strip4.png', 4), ('Animals/spr_deco_sheep_01_strip4.png', 4), ('Animals/spr_deco_duck_01_strip4.png', 4), ('Animals/spr_deco_bird_01_strip4.png', 4), ('Plants/spr_deco_tree_01_strip4.png', 4), ('Plants/spr_deco_tree_02_strip4.png', 4), ('VFX/Chimney Smoke/chimneysmoke_01_strip30.png', 30), ('VFX/Chimney Smoke/chimneysmoke_02_strip30.png', 30)]:
        for i in (0, 12):
            if i < n: im = strip(E + p, i, n); c.put(im, x, y); x += im.width + 2
    big = c.im.resize((c.w * 4, c.h * 4), Image.NEAREST); d = ImageDraw.Draw(big); f = ImageFont.truetype('consola.ttf', 11)
    for n, lx, ly in lab: d.text((lx * 4, ly * 4 + 1), n, (0, 0, 0), font=f)
    big.convert('RGB').save('catalog.png')
