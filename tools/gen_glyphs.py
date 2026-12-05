#!/usr/bin/env python3
"""Pre-render hinted 1-bit glyphs with FreeType (via Pillow) for the chart function.

E-ink panels can't show grey, so text has to be 1-bit. FreeType's mono
rasterizer with TrueType hinting snaps stems to whole pixels; Skia (used by
the canvas) can only antialias-then-threshold or alias without hinting, both
visibly worse. So text is rasterized here, once, for every pixel size the
charts use, and blitted directly by functions/src/bitmapfont.ts.

Output format (functions/fonts/<name>.glyphs):
  b"GLY1" | uint32 LE json length | JSON index | packed bitmaps
JSON: {"sizes": {"<px>": {"ascent", "descent", "glyphs": {"<codepoint>": [w, h, left, top, advance, offset]}}}}
left/top: bitmap position relative to the pen at the baseline; rows MSB-first, stride ceil(w/8).

Usage: nix develop .#tools -c python3 tools/gen_glyphs.py
"""
import json, struct
from PIL import Image, ImageDraw, ImageFont

FONTS = {"sans": "functions/fonts/DejaVuSans.ttf", "sans-bold": "functions/fonts/DejaVuSans-Bold.ttf"}
SIZES = range(9, 81)
CHARS = [chr(c) for c in range(32, 127)] + list("−–—°·×…•‘’“”é")

for name, path in FONTS.items():
    index, blob = {"sizes": {}}, bytearray()
    for size in SIZES:
        font = ImageFont.truetype(path, size)
        ascent, descent = font.getmetrics()
        glyphs = {}
        for ch in CHARS:
            adv = int(round(font.getlength(ch, mode="1")))
            l, t, r, b = font.getbbox(ch, mode="1", anchor="ls")
            w, h = max(r - l, 0), max(b - t, 0)
            off = len(blob)
            if w and h:
                img = Image.new("1", (w, h), 0)
                ImageDraw.Draw(img).text((-l, -t), ch, font=font, fill=1, anchor="ls")
                stride = (w + 7) // 8
                px = img.load()
                for y in range(h):
                    row = bytearray(stride)
                    for x in range(w):
                        if px[x, y]:
                            row[x >> 3] |= 0x80 >> (x & 7)
                    blob += row
            glyphs[str(ord(ch))] = [w, h, l, t, adv, off]
        index["sizes"][str(size)] = {"ascent": ascent, "descent": descent, "glyphs": glyphs}
    j = json.dumps(index, separators=(",", ":")).encode()
    with open(f"functions/fonts/{name}.glyphs", "wb") as f:
        f.write(b"GLY1" + struct.pack("<I", len(j)) + j + blob)
    print(f"{name}: {len(SIZES)} sizes, {len(j) + len(blob)} bytes")
