"""Finishes each rendered picture and saves it as a small .webp file:
  - the soft shadow on the ground goes underneath (name.shadow.png, only some pictures have one)
  - the yellow glow is drawn around the lit parts (name.mask.png)
  - the picture is shrunk to half its rendered size, which makes the edges smooth
It also says which pictures touch the edge of their frame, because those look cut off in the app.
Pictures named "something.f0", "something.f1" and so on are the steps of one movement: they are put side by side,
in that order, into one long picture "something.webp" (the app shows one step at a time).
Run:  python3 tools/blender/glow.py <folder with the renders> <folder to save into> [prefix for the file names]"""
import os, re, sys
from PIL import Image, ImageFilter, ImageChops

src, out = sys.argv[1], sys.argv[2]
prefix = sys.argv[3] if len(sys.argv) > 3 else ""
GLOW, WIDTH, HEIGHT = (255, 183, 3), 11, 512        # color, thickness (for a picture 512 high), height of the saved picture
SHADOW, DARKEST = (16, 42, 66), .30                 # color of the shadow on the ground, and how dark it gets (0 to 1)
os.makedirs(out, exist_ok=True)

def shadow_layer(path, size):
    """The floor render is white where nothing stands and dark under things. Turns the dark into a see-through shadow."""
    floor = Image.open(path).convert("L").resize(size, Image.BILINEAR)
    hist, n, seen, white = floor.histogram(), size[0] * size[1], 0, 255
    for v in range(255, -1, -1):                     # the usual brightness of the bare floor
        seen += hist[v]
        if seen > n * .1: white = v; break
    dark = floor.point(lambda v: max(0, min(255, round((white - 10 - v) / max(1, white - 10) * 255 * 1.15))))
    dark = dark.filter(ImageFilter.GaussianBlur(size[1] / 110))
    # fade the shadow out toward the frame, so it never ends in a straight cut
    edge = Image.new("L", size, 0)
    m = round(size[1] * .07)
    edge.paste(255, (m, m, size[0] - m, size[1] - m))
    edge = edge.filter(ImageFilter.GaussianBlur(m / 2.2))
    layer = Image.new("RGBA", size, SHADOW + (0,))
    layer.putalpha(ImageChops.multiply(dark, edge).point(lambda v: round(v * DARKEST)))
    return layer

def touches(alpha):
    """The sides where the picture itself reaches the frame."""
    w, h = alpha.size
    sides = dict(top=(0, 0, w, 3), bottom=(0, h - 3, w, h), left=(0, 0, 3, h), right=(w - 3, 0, w, h))
    return [name for name, box in sides.items() if alpha.crop(box).getextrema()[1] > 40]

cut, reels = [], {}
for f in sorted(os.listdir(src)):
    if not f.endswith(".mask.png"): continue
    name = f[:-9]
    pic = Image.open(os.path.join(src, name + ".png")).convert("RGBA")
    k = pic.height / 512
    lit = Image.open(os.path.join(src, f)).convert("RGBA").getchannel("A")
    if lit.getbbox() is not None:
        # spread the lit shape outward (blur it, then make everything the blur reached solid)
        wide = lit.filter(ImageFilter.GaussianBlur(WIDTH * k * .62)).point(lambda v: min(255, v * 7))
        glow = Image.new("RGBA", pic.size, GLOW + (0,))
        glow.putalpha(ImageChops.multiply(wide, ImageChops.invert(lit)))
        pic = Image.alpha_composite(pic, glow)
    sides = touches(pic.getchannel("A"))
    if sides: cut.append(f"{name} ({', '.join(sides)})")
    floor = os.path.join(src, name + ".shadow.png")
    if os.path.exists(floor): pic = Image.alpha_composite(shadow_layer(floor, pic.size), pic)
    w = round(pic.width * HEIGHT / pic.height)
    small = pic.resize((w, HEIGHT), Image.LANCZOS)
    step = re.fullmatch(r"(.+)\.f(\d+)", name)
    if step: reels.setdefault(step.group(1), {})[int(step.group(2))] = small
    else: small.save(os.path.join(out, prefix + name + ".webp"), quality=90, method=6)
for name, steps in reels.items():
    w = steps[0].width
    strip = Image.new("RGBA", (w * len(steps), HEIGHT), (0, 0, 0, 0))
    for k in sorted(steps): strip.paste(steps[k], (k * w, 0))
    strip.save(os.path.join(out, prefix + name + ".webp"), quality=90, method=6)
if cut: print("TOUCHING THE EDGE (move the camera in render.py):", "; ".join(cut))
