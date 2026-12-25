"""Finishes the big pictures: puts a sky (or a plain color) behind each Find It scene (scene-*.png),
shrinks the pieces of the jungle behind the app (bg-*.png, which keep their see-through parts),
and saves them all as small .webp files.
Run:  python3 tools/blender/scenes.py <folder with the renders> <folder to save into>"""
import os, sys
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
SKY = {"farm": ("#6ec1f2", "#d6f1ff"), "town": ("#7cc8f5", "#e3f5ff")}       # top and bottom color of the sky
PLAIN = ("#ffe9c7", "#ffe9c7")
WIDTH, HEIGHT = 960, 720
rgb = lambda h: tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))
for f in sorted(os.listdir(src)):
    if not (f.startswith("scene-") and f.endswith(".png")): continue
    name = f[6:-4]
    pic = Image.open(os.path.join(src, f)).convert("RGBA")
    top, bottom = map(rgb, SKY.get(name, PLAIN))
    # the sky gets lighter toward the hills, which sit about half way down
    strip = Image.new("RGB", (1, pic.height))
    for y in range(pic.height):
        t = min(1, y / (pic.height * .5))
        strip.putpixel((0, y), tuple(round(a + (b - a) * t) for a, b in zip(top, bottom)))
    back = strip.resize(pic.size).convert("RGBA")
    Image.alpha_composite(back, pic).convert("RGB").resize((WIDTH, HEIGHT), Image.LANCZOS).save(os.path.join(out, f"scene-{name}.webp"), quality=84, method=4)
    print("saved scene", name)
# the jungle: bg-far is a wide strip, the others are square corner pieces
for f in sorted(os.listdir(src)):
    if not (f.startswith("bg-") and f.endswith(".png")): continue
    pic = Image.open(os.path.join(src, f)).convert("RGBA")
    high = 576 if pic.width > pic.height * 2 else 720
    pic.resize((round(pic.width * high / pic.height), high), Image.LANCZOS).save(os.path.join(out, f[:-4] + ".webp"), quality=82, method=6)
    print("saved", f[:-4])
