"""Adds the yellow glow around the lit parts of each rendered picture and saves it as a small .webp file.
Run:  python3 tools/blender/glow.py <folder with the renders> <folder to save into> [prefix for the file names]"""
import os, sys
from PIL import Image, ImageFilter, ImageChops

src, out = sys.argv[1], sys.argv[2]
prefix = sys.argv[3] if len(sys.argv) > 3 else ""
GLOW, WIDTH, HEIGHT = (255, 183, 3), 11, 384        # color, thickness in pixels of the render, height of the saved picture
os.makedirs(out, exist_ok=True)
for f in sorted(os.listdir(src)):
    if not f.endswith(".mask.png"): continue
    name = f[:-9]
    pic = Image.open(os.path.join(src, name + ".png")).convert("RGBA")
    top = Image.open(os.path.join(src, f)).convert("RGBA")
    lit = top.getchannel("A")
    if lit.getbbox() is not None:
        # spread the lit shape outward (blur it, then make everything the blur reached solid)
        wide = lit.filter(ImageFilter.GaussianBlur(WIDTH * .62)).point(lambda v: min(255, v * 7))
        glow = Image.new("RGBA", pic.size, GLOW + (0,))
        glow.putalpha(ImageChops.multiply(wide, ImageChops.invert(lit)))
        pic = Image.alpha_composite(pic, glow)
    w = round(pic.width * HEIGHT / pic.height)
    pic.resize((w, HEIGHT), Image.LANCZOS).save(os.path.join(out, prefix + name + ".webp"), quality=88, method=4)
