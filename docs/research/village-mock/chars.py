from lib import *
H = 'Characters/Human/'
ANIM = {'idle': ('IDLE', 'idle_strip9', 9), 'walk': ('WALKING', 'walk_strip8', 8), 'look': ('WAITING', 'waiting_strip9', 9), 'doing': ('DOING', 'doing_strip8', 8), 'strike': ('MINING', 'mining_strip10', 10), 'hammer': ('HAMMERING', 'hamering_strip23', 23)}
SKINS = [{}, {'#e8ad7d': '#e8b796', '#c87f5b': '#e4a672', '#bb6d53': '#c28569', '#e8ac7d': '#e8b796'}, {'#e8ad7d': '#b86f50', '#e8ac7d': '#b86f50', '#c87f5b': '#945542', '#bb6d53': '#733e39'}]
def villager(anim, frame, hair, skin=0, tools=True, left=False):
    d, f, n = ANIM[anim]; im = Image.new('RGBA', (96, 64), (0, 0, 0, 0))
    for l in ['base', hair] + (['tools'] if tools else []):
        im.alpha_composite(sheet(f'{H}{d}/{l}_{f}.png').crop((frame * 96, 0, frame * 96 + 96, 64)))
    im = swap(im, SKINS[skin]); return flip(im) if left else im
if __name__ == '__main__':
    c = Canvas(96 * 6, 64 * 4, (99, 199, 77, 255))
    for r, (a, frs) in enumerate([('strike', [0, 2, 4, 5, 6, 8]), ('doing', [0, 2, 3, 4, 5, 7]), ('hammer', [0, 4, 8, 12, 16, 20]), ('walk', [0, 1, 2, 4, 5, 6])]):
        for i, fr in enumerate(frs): c.put(villager(a, fr, ['shorthair', 'bowlhair', 'curlyhair', 'longhair', 'mophair', 'spikeyhair'][i], i % 3), i * 96, r * 64)
    c.save('chars.png', 2)
    from collections import Counter
    from houses import house
    for col in ('orange',):
        print(Counter(p[:3] for p in house(col, 'wdw').getdata() if p[3]).most_common(40))
    hc = Counter()
    for h in ['shorthair', 'bowlhair', 'curlyhair', 'longhair', 'mophair', 'spikeyhair']:
        hc[h] = Counter('#%02x%02x%02x' % p[:3] for p in sheet(f'{H}IDLE/{h}_idle_strip9.png').crop((0, 0, 96, 64)).getdata() if p[3]).most_common(5)
    print(hc)
