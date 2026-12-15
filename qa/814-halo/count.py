import zlib, struct, os, glob
def read_png(path):
    d = open(path, 'rb').read(); assert d[:8] == b'\x89PNG\r\n\x1a\n'
    pos = 8; idat = b''; w = h = ct = None
    while pos < len(d):
        ln, typ = struct.unpack('>I4s', d[pos:pos+8]); chunk = d[pos+8:pos+8+ln]
        if typ == b'IHDR': w, h, bd, ct = struct.unpack('>IIBB', chunk[:10])
        elif typ == b'IDAT': idat += chunk
        pos += 12 + ln
    raw = zlib.decompress(idat); bpp = 4 if ct == 6 else 3; stride = w*bpp+1
    out = bytearray(); prev = bytearray(w*bpp)
    for y in range(h):
        row = bytearray(raw[y*stride+1:(y+1)*stride]); f = raw[y*stride]
        for i, x in enumerate(row):
            a = row[i-bpp] if i >= bpp else 0; b = prev[i]; c = prev[i-bpp] if i >= bpp else 0
            if f == 1: row[i] = (x+a) & 255
            elif f == 2: row[i] = (x+b) & 255
            elif f == 3: row[i] = (x+(a+b)//2) & 255
            elif f == 4:
                pp = a+b-c; pa, pb, pc = abs(pp-a), abs(pp-b), abs(pp-c)
                pr = a if pa <= pb and pa <= pc else (b if pb <= pc else c); row[i] = (x+pr) & 255
        out += row; prev = row
    sat = 0
    for i in range(0, len(out), bpp):
        r, g, bl = out[i], out[i+1], out[i+2]
        if max(r, g, bl) - min(r, g, bl) > 60: sat += 1
    print(path, w, h, 'saturated_px', sat); return sat
total = 0
for p in sorted(glob.glob('qa/814-halo/after/*.png') + glob.glob('qa/814-halo/before/*.png')):
    total += read_png(p)
print('TOTAL_SATURATED', total); assert total > 0, 'no transit pixels'
