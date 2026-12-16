import sys, glob
from PIL import Image
for f in sorted(glob.glob(sys.argv[1] + '/*.png')):
    im = Image.open(f).convert('RGB')
    px = im.load(); w, h = im.size; n = 0
    for y in range(0, h, 2):
        for x in range(0, w, 2):
            r, g, b = px[x, y]
            if max(r, g, b) - min(r, g, b) > 40: n += 1  # saturated transit ink
    print(f, 'transit>', n)
    assert n > 100, f'{f}: transit gate failed ({n})'
print('TRANSIT GATE PASS')
