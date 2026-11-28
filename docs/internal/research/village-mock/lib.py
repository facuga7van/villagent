# Mockup composer helpers (PIL, nearest neighbor only). Everything is drawn at 1x logical px, then upscaled.
import os
HERE = os.path.dirname(os.path.abspath(__file__)).replace(os.sep, '/')
from PIL import Image, ImageDraw, ImageFont
import json, os
ROOT = HERE + '/../../../assets/sunnyside/pack/Sunnyside_World_ASSET_PACK_V2.1/Sunnyside_World_Assets/'
_cache = {}
def sheet(p):
    if p not in _cache: _cache[p] = Image.open(ROOT + p).convert('RGBA')
    return _cache[p]
TILES = 'Tileset/spr_tileset_sunnysideworld_16px.png'
def T(x, y, w=16, h=16): return sheet(TILES).crop((x, y, x + w, y + h))
def F(p, i, fw, fh): return sheet(p).crop((i * fw, 0, i * fw + fw, fh))
def hexc(h): h = h.lstrip('#'); return tuple(int(h[i:i+2], 16) for i in (0, 2, 4))
def swap(im, m):
    m = {hexc(k): hexc(v) for k, v in m.items()}
    im = im.copy(); px = im.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            if a and (r, g, b) in m: px[x, y] = m[(r, g, b)] + (a,)
    return im
def flip(im): return im.transpose(Image.FLIP_LEFT_RIGHT)
def trim(im):
    bb = im.getbbox(); return im.crop(bb) if bb else im
class Canvas:
    def __init__(s, w, h, bg): s.im = Image.new('RGBA', (w, h), bg); s.w, s.h = w, h; s.q = []
    def put(s, im, x, y): s.im.alpha_composite(im, (int(x), int(y))) if 0 <= x and 0 <= y and x + im.width <= s.w and y + im.height <= s.h else s._clip(im, int(x), int(y))
    def _clip(s, im, x, y):
        l, t = max(0, -x), max(0, -y); r, b = min(im.width, s.w - x), min(im.height, s.h - y)
        if r > l and b > t: s.im.alpha_composite(im.crop((l, t, r, b)), (x + l, y + t))
    # y-sorted object: foot = bottom-center of the image (plus optional dy below the sort line)
    def obj(s, im, fx, fy, sink=0, z=None): s.q.append((fy if z is None else z, len(s.q), im, int(fx - im.width // 2), int(fy - im.height + sink)))
    def flush(s):
        for _, _, im, x, y in sorted(s.q, key=lambda o: (o[0], o[1])): s.put(im, x, y)
        s.q = []
    def save(s, path, scale): s.im.resize((s.w * scale, s.h * scale), Image.NEAREST).convert('RGB').save(path)
FONT = ImageFont.truetype(HERE + '/../../../assets/fonts/m5x7.ttf', 16)
def text(s, color=(24, 20, 37)):
    w = int(FONT.getlength(s)); im = Image.new('1', (w + 2, 16), 0); ImageDraw.Draw(im).text((0, 0), s, 1, font=FONT)
    out = Image.new('RGBA', im.size, (0, 0, 0, 0)); out.paste(color + (255,), mask=im); return trim(out)
