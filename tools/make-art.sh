#!/bin/bash
# Makes the app's own 3D pictures (pics/art-*.webp) and the list of them (art.js).
#   1. Blender renders the people, body parts, box-and-ball scenes, the mascot, the jungle...   (tools/blender/render.py)
#   2. the shadow on the ground and the yellow glow around the lit parts are added              (tools/blender/glow.py)
#   3. pictures built from emoji (many apples, half an orange...)                               (tools/blender/compose.py)
#   4. the Find It scenes get their sky, and the jungle behind the app is shrunk                (tools/blender/scenes.py)
# Needs Blender (flatpak org.blender.Blender) and Python with Pillow.
# To remake only some pictures:  tools/make-art.sh arm,leg     (a scene is called scene-room, scene-farm...;
#                                                               a piece of the jungle bg-far, bg-left, bg-right, bg-vines)
# All of them together take a few minutes on a fast PC and well over an hour on a slow one.
set -e
cd "$(dirname "$0")/.."
WORK=~/.cache/nongchang-art
rm -rf "$WORK"; mkdir -p "$WORK"
flatpak run org.blender.Blender -b --python "$PWD/tools/blender/render.py" -- "$WORK" "$1" 2>&1 | grep -E "^made|Error|Traceback" | grep -v "^made" || true
python3 tools/blender/glow.py "$WORK" pics art-
python3 tools/blender/compose.py pics art-
python3 tools/blender/scenes.py "$WORK" pics
[ -f "$WORK/mascot-head.png" ] && python3 tools/blender/icons.py "$WORK/mascot-head.png"
# The list of pictures, with how wide each one is (most are square = 1). The number at the end changes
# every time, so phones fetch the new pictures instead of keeping old ones.
python3 - <<'PY'
import os, time
from PIL import Image
names = sorted(f[4:-5] for f in os.listdir("pics") if f.startswith("art-") and f.endswith(".webp"))
rows = []
for n in names:
    w, h = Image.open(f"pics/art-{n}.webp").size
    rows.append(f'"{n}": {round(w / h, 2)}')
open("art.js", "w").write(
    "// The app's own 3D pictures (pics/art-*.webp), made by tools/make-art.sh. Do not edit by hand.\n"
    "// Use one in the course as \"art:arm\". The number is how wide the picture is compared to its height.\n"
    "const ART = { " + ", ".join(rows) + " };\n"
    f"const ART_V = {int(time.time()) // 60};\n")
print(len(names), "pictures listed in art.js")
PY
