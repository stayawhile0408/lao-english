"""Downloads a picture for every emoji the app uses, into pics/, so that pictures look the same
on every phone (and never show up as an empty box on older ones).
The pictures are Twemoji (CC-BY 4.0: free to use, also in a paid app, as long as the app says
where they came from, which the About line on the first screen does).
Run:  python3 tools/get-pictures.py"""
import os, re, sys, urllib.request, concurrent.futures as cf
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
BASE = "https://cdn.jsdelivr.net/gh/jdecked/twemoji@16.0.1/assets/svg/"

def pic_id(e):
    """Same rule as picId() in pictures.js."""
    if "‍" not in e: e = e.replace("️", "")
    return "-".join(f"{ord(c):x}" for c in e)

found = set()
for name in ("course/en.js", "app.js", "pictures.js", "art.js", "check.html"):
    if not os.path.exists(os.path.join(root, name)): continue
    text = open(os.path.join(root, name), encoding="utf-8").read()
    # every "quoted" piece that has no plain letters or digits in it and no Lao: those are the emoji
    for s in re.findall(r'"([^"\\\n]{1,12})"', text):
        if not re.search(r"[\x00-\x7f຀-໿]", s) and any(ord(c) >= 0x2190 for c in s): found.add(s)
os.makedirs(os.path.join(root, "pics"), exist_ok=True)
todo = [e for e in sorted(found) if not os.path.exists(os.path.join(root, "pics", pic_id(e) + ".svg"))]
print(len(found), "emoji used,", len(todo), "to download")

def get(e):
    try:
        data = urllib.request.urlopen(BASE + pic_id(e) + ".svg", timeout=20).read()
        open(os.path.join(root, "pics", pic_id(e) + ".svg"), "wb").write(data)
        return None
    except Exception as err:
        return f"{e} ({pic_id(e)}): {err}"
with cf.ThreadPoolExecutor(8) as ex:
    missing = [m for m in ex.map(get, todo) if m]
if missing: print("No picture for these (the app shows the phone's own emoji instead):", *missing, sep="\n  ")
