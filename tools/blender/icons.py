"""Makes the app icons (icons/*.png) from the rendered mascot: the elephant on a warm yellow square.
Run:  python3 tools/blender/icons.py <rendered mascot.png>"""
import os, sys
from PIL import Image, ImageDraw

mascot = Image.open(sys.argv[1]).convert("RGBA")
mascot = mascot.crop(mascot.getbbox())
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "icons")
def icon(size, fill):
    """fill: how much of the square the elephant takes up."""
    big = 1024
    img = Image.new("RGBA", (big, big))
    d = ImageDraw.Draw(img)
    for y in range(big):                      # yellow at the top to orange at the bottom
        t = y / big
        d.line([(0, y), (big, y)], fill=(255, round(190 - 42 * t), round(20 - 16 * t), 255))
    s = fill * big / max(mascot.size)
    m = mascot.resize((round(mascot.width * s), round(mascot.height * s)), Image.LANCZOS)
    img.alpha_composite(m, ((big - m.width) // 2, (big - m.height) // 2 + round(big * .015)))
    return img.resize((size, size), Image.LANCZOS).convert("RGB")
icon(192, .82).save(os.path.join(root, "icon-192.png"))
icon(512, .82).save(os.path.join(root, "icon-512.png"))
icon(512, .6).save(os.path.join(root, "icon-maskable-512.png"))     # phones cut this one into a circle, so leave room
icon(180, .82).save(os.path.join(root, "apple-touch-icon.png"))
icon(64, .86).save(os.path.join(root, "favicon.png"))
print("icons made")
