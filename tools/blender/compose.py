"""Makes the pictures that are put together from the ready-made emoji pictures in pics/
(many apples, same / different, half an orange, a high and a low balloon...).
Run:  python3 tools/blender/compose.py <folder to save into> [prefix for the file names]

Positions are given on a 100 x 100 square, like a drawing on squared paper.
Things that the word is about are in color with a yellow glow; the rest is gray and faded."""
import os, sys
from PIL import Image, ImageDraw, ImageFilter, ImageOps, ImageChops

root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
out = sys.argv[1]
prefix = sys.argv[2] if len(sys.argv) > 2 else ""
BIG, SIZE = 1024, 512           # drawn large, then shrunk, which makes the edges smooth
U = BIG / 100
GLOW = (255, 183, 3)
os.makedirs(out, exist_ok=True)

def pic_id(e):
    """Same rule as picId() in pictures.js."""
    if "\u200d" not in e: e = e.replace("\ufe0f", "")
    return "-".join(f"{ord(c):x}" for c in e)
def emoji(e):
    return Image.open(os.path.join(root, "pics", pic_id(e) + ".webp")).convert("RGBA")
def layer():
    return Image.new("RGBA", (BIG, BIG), (0, 0, 0, 0))
def put(to, img, x, y, size):
    s = round(size * U)
    to.alpha_composite(img.resize((s, s), Image.LANCZOS), (round(x * U), round(y * U)))
def faded(img):
    """Light gray with a little blue, like the unpainted clay in the rendered pictures: for the things the word is not about."""
    a = img.getchannel("A")
    gray = ImageOps.grayscale(img)
    r, g, b = (gray.point(lambda v, add=add: round(166 + add + v * .3)) for add in (-5, -1, 5))
    return Image.merge("RGBA", (r, g, b, a.point(lambda v: round(v * .92))))
def glowing(img, width=11):
    """The same picture with a yellow glow around everything in it."""
    a = img.getchannel("A")
    wide = a.filter(ImageFilter.GaussianBlur(width * BIG / 512 * .62)).point(lambda v: min(255, v * 7))
    g = Image.new("RGBA", img.size, GLOW + (0,))
    g.putalpha(ImageChops.multiply(wide, ImageChops.invert(a)))
    return Image.alpha_composite(g, img)
def ring(to, x, y, w, h):
    d = ImageDraw.Draw(to)
    d.rounded_rectangle([x * U, y * U, (x + w) * U, (y + h) * U], radius=min(w, h) * U / 2.6, fill=(255, 243, 196, 255), outline=GLOW + (255,), width=round(3 * U))
def bars(to, lines, color):
    d = ImageDraw.Draw(to)
    for x1, y1, x2, y2 in lines:
        d.line([x1 * U, y1 * U, x2 * U, y2 * U], fill=color, width=round(4.6 * U))
        for x, y in ((x1, y1), (x2, y2)): d.ellipse([(x - 2.3) * U, (y - 2.3) * U, (x + 2.3) * U, (y + 2.3) * U], fill=color)
def save(name, *layers):
    img = layer()
    for l in layers: img = Image.alpha_composite(img, l)
    img.resize((SIZE, SIZE), Image.LANCZOS).save(os.path.join(out, prefix + name + ".webp"), quality=90, method=6)

APPLE, BANANA, BALLOON = emoji("🍎"), emoji("🍌"), emoji("🎈")
def spots(img, where, size):
    l = layer()
    for x, y in where: put(l, img, x, y, size)
    return l
GRID6 = [(8, 20), (36, 20), (64, 20), (8, 51), (36, 51), (64, 51)]
PILE = [(52, 14), (40.5, 36), (63.5, 36), (29, 58), (52, 58), (75, 58)]       # leaves room at the sides for the glow

# how many, how much
save("many", spots(APPLE, [(3 + 32 * (i % 3), 3 + 32 * (i // 3)) for i in range(9)], 30))
l = layer(); ring(l, 3, 14, 94, 72)
save("all", l, spots(APPLE, GRID6, 28))
l = layer(); ring(l, 3, 14, 62, 41)
save("some", spots(faded(APPLE), GRID6[2:], 28), l, spots(APPLE, GRID6[:2], 28))
save("more", spots(faded(APPLE), [(3, 58)], 21), glowing(spots(APPLE, PILE, 21)))
save("less", glowing(spots(APPLE, [(3, 58)], 21)), spots(faded(APPLE), PILE, 21))
l = layer(); ring(l, 3, 24, 94, 52)
both = layer(); put(both, APPLE, 9, 30, 40); put(both, BANANA, 51, 30, 40)
save("both", l, both)
# half an orange: the left half in color, the right half gray, with a gap between them
orange = layer(); put(orange, emoji("🍊"), 8, 8, 84)
left, right = orange.crop((0, 0, BIG // 2, BIG)), orange.crop((BIG // 2, 0, BIG, BIG))
a, b = layer(), layer()
a.paste(left, (-round(2.5 * U), 0)); b.paste(right, (BIG // 2 + round(2.5 * U), 0))
save("half", faded(b), glowing(a))

# opposites
sign = layer(); bars(sign, [(43, 45, 57, 45), (43, 54, 57, 54)], (42, 157, 143, 255))
same = layer(); put(same, APPLE, 2, 30, 39); put(same, APPLE, 59, 30, 39)
save("same", same, sign)
sign = layer(); bars(sign, [(43, 45, 57, 45), (43, 54, 57, 54), (54.5, 38, 45.5, 61)], (230, 57, 70, 255))
diff = layer(); put(diff, APPLE, 2, 30, 39); put(diff, BANANA, 59, 30, 39)
save("different", diff, sign)
ground = layer()
ImageDraw.Draw(ground).rounded_rectangle([4 * U, 91 * U, 96 * U, 97 * U], radius=3 * U, fill=(106, 153, 78, 255))
high, low = spots(BALLOON, [(6, 0)], 46), spots(BALLOON, [(50, 44)], 46)
save("high", ground, faded(low), glowing(high))
save("low", ground, faded(high), glowing(low))
house = layer(); put(house, emoji("🏠"), 10, 16, 80)
stars = layer(); put(stars, emoji("✨"), 0, 0, 34); put(stars, emoji("✨"), 70, 6, 24)
save("new", house, stars)
print("composed", len([f for f in os.listdir(out)]), "files in", out)
