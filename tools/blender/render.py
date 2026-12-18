"""Renders the app's own 3D pictures with Blender: parts of the body, the family, where things are, opposites.
Run it through tools/make-art.sh, which starts Blender without a window, then adds the yellow glow.

For every picture two files are written into the folder given after "--":
  name.png        the picture
  name.mask.png   only the parts that should glow (the glow is drawn around them afterwards)

Every shape has a `lit` setting: 0 = gray (not what the word is about), 1 = in color, 2 = in color with a glow.
"""
import bpy, math, os, sys
from mathutils import Vector

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = args[0] if args else "/tmp/art"
ONLY = set(args[1].split(",")) if len(args) > 1 and args[1] else None
SIZE = 512
os.makedirs(OUT, exist_ok=True)
rad = math.radians

# ---------- colors and materials ----------
SKIN, SKIN2, HAIR, INK = "#f2c79a", "#e0ab7c", "#2b2b2b", "#3a2a20"
GREEN, NAVY, BLUE, PINK, ORANGE, PURPLE, BROWN, YELLOW, RED = "#3fbf8a", "#16425b", "#219ebc", "#ef476f", "#fb8500", "#8e7cc3", "#8d6e63", "#ffb703", "#e63946"
CARD, TAPE, WOOD, WOOD2, CREAM = "#d9a05b", "#c08a45", "#c97b2c", "#8d4f17", "#ffe3b0"

def lin(c):
    return c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4
def rgb(hexa):
    n = int(hexa[1:], 16)
    return [lin((n >> s & 255) / 255) for s in (16, 8, 0)]
def gray_of(hexa):
    """The light gray used for the parts of a picture that are not the point of it."""
    n = int(hexa[1:], 16)
    lum = .3 * (n >> 16) + .59 * (n >> 8 & 255) + .11 * (n & 255)
    v = round(236 - 2.2 * (255 - lum) ** .68)
    return "#%02x%02x%02x" % (v, v, v)

mats = {}
def mat(hexa, lit=1, rough=.5, shine=0, alpha=1, glow=0):
    if not lit: hexa = gray_of(hexa)
    key = (hexa, rough, shine, alpha, glow)
    if key not in mats:
        m = bpy.data.materials.new(hexa)
        m.use_nodes = True
        b = m.node_tree.nodes["Principled BSDF"]
        b.inputs["Base Color"].default_value = rgb(hexa) + [1]
        b.inputs["Roughness"].default_value = rough
        for name, v in (("Coat Weight", shine), ("Subsurface Weight", .12), ("Subsurface Scale", .08), ("Alpha", alpha), ("Emission Strength", glow)):
            if name in b.inputs: b.inputs[name].default_value = v
        if "Subsurface Radius" in b.inputs: b.inputs["Subsurface Radius"].default_value = (1, .6, .5)
        if glow and "Emission Color" in b.inputs: b.inputs["Emission Color"].default_value = rgb(hexa) + [1]
        if alpha < 1:
            try: m.surface_render_method = "BLENDED"
            except Exception: pass
        mats[key] = m
    return mats[key]

# ---------- shapes ----------
def done(o, m, lit, smooth=True):
    if smooth and o.type == "MESH":
        for p in o.data.polygons: p.use_smooth = True
    o.data.materials.append(m)
    o["glow"] = lit == 2
    return o
def ball(loc, r, color, lit=1, scale=(1, 1, 1), rough=.5, shine=0, rot=(0, 0, 0), **kw):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=64, ring_count=32, radius=r, location=loc, rotation=rot)
    o = bpy.context.object
    o.scale = scale
    return done(o, mat(color, lit, rough, shine, **kw), lit)
def tube(a, b, r, color, lit=1, rough=.5, ends=True, sides=48):
    """A rod from point a to point b, with round ends."""
    a, b = Vector(a), Vector(b)
    d = b - a
    bpy.ops.mesh.primitive_cylinder_add(vertices=sides, radius=r, depth=d.length, location=(a + b) / 2)
    o = bpy.context.object
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = d.to_track_quat("Z", "Y")
    done(o, mat(color, lit, rough), lit, smooth=sides > 12)
    if sides <= 12:
        for p in o.data.polygons: p.use_smooth = False
    if ends:
        ball(a, r, color, lit, rough=rough)
        ball(b, r, color, lit, rough=rough)
    return o
def cone(a, b, r1, r2, color, lit=1, rough=.5, sides=48):
    """A cone from point a (radius r1) to point b (radius r2)."""
    a, b = Vector(a), Vector(b)
    d = b - a
    bpy.ops.mesh.primitive_cone_add(vertices=sides, radius1=r1, radius2=r2, depth=d.length, location=(a + b) / 2)
    o = bpy.context.object
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = d.to_track_quat("Z", "Y")
    return done(o, mat(color, lit, rough), lit, smooth=sides > 12)
def block(loc, size, round_, color, lit=1, rough=.5, rot=(0, 0, 0), **kw):
    """A box with rounded edges."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    o = bpy.context.object
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if round_:
        mod = o.modifiers.new("round", "BEVEL")
        mod.width, mod.segments = round_, 10
    return done(o, mat(color, lit, rough, **kw), lit, smooth=bool(round_))
def line(points, r, color, lit=1, radii=None, rough=.5):
    """A round line through some points (a smile, an eyebrow, an elephant's trunk). radii: thickness at each point."""
    c = bpy.data.curves.new("line", "CURVE")
    c.dimensions = "3D"
    c.bevel_depth, c.bevel_resolution, c.use_fill_caps, c.resolution_u = r, 8, True, 24
    s = c.splines.new("NURBS")
    s.points.add(len(points) - 1)
    for i, (p, xyz) in enumerate(zip(s.points, points)):
        p.co = (*xyz, 1)
        if radii: p.radius = radii[i]
    s.use_endpoint_u = True
    s.order_u = min(4, len(points))
    o = bpy.data.objects.new("line", c)
    bpy.context.scene.collection.objects.link(o)
    return done(o, mat(color, lit, rough), lit)
def solid(verts, faces, color, lit=1, rough=.5, smooth=False):
    """A shape from its corner points."""
    me = bpy.data.meshes.new("solid")
    me.from_pydata(verts, [], faces)
    me.update()
    o = bpy.data.objects.new("solid", me)
    bpy.context.scene.collection.objects.link(o)
    return done(o, mat(color, lit, rough), lit, smooth=smooth)
def lathe(profile, color, lit=1, loc=(0, 0, 0), rough=.5, n=64, **kw):
    """A round shape (plate, glass, balloon) made by spinning a side view: profile is a list of (radius, height)."""
    verts, faces = [], []
    for r, z in profile:
        for i in range(n):
            a = 2 * math.pi * i / n
            verts.append((loc[0] + r * math.cos(a), loc[1] + r * math.sin(a), loc[2] + z))
    for j in range(len(profile) - 1):
        for i in range(n):
            k = (i + 1) % n
            faces.append((j * n + i, j * n + k, (j + 1) * n + k, (j + 1) * n + i))
    me = bpy.data.meshes.new("lathe")
    me.from_pydata(verts, [], faces)
    me.update()
    o = bpy.data.objects.new("lathe", me)
    bpy.context.scene.collection.objects.link(o)
    return done(o, mat(color, lit, rough, **kw), lit)
def cut(o, keep_loc, keep_size):
    """Keeps only the part of a shape that is inside a box."""
    bpy.ops.mesh.primitive_cube_add(size=1, location=keep_loc)
    c = bpy.context.object
    c.scale = keep_size
    c.hide_render = True
    m = o.modifiers.new("cut", "BOOLEAN")
    m.operation, m.object = "INTERSECT", c
    return o
def group(make, loc=(0, 0, 0), scale=1, turn=0):
    """Builds something, then moves, resizes and turns all of it together."""
    s = bpy.context.scene
    before = set(s.objects)
    make()
    e = bpy.data.objects.new("group", None)
    s.collection.objects.link(e)
    for o in set(s.objects) - before:
        if o is not e and o.parent is None: o.parent = e
    e.location, e.scale, e.rotation_euler = loc, (scale,) * 3, (0, 0, rad(turn))
VIEW = {"up": 0, "around": 0}
def sparkle(loc, size, lit=1):
    """A four-pointed star that faces the camera."""
    pts = []
    for i in range(8):
        r, a = (size if i % 2 == 0 else size * .28), math.pi * i / 4
        pts.append((r * math.sin(a), 0, r * math.cos(a)))
    verts = [(x, -.02, z) for x, y, z in pts] + [(x, .02, z) for x, y, z in pts]
    faces = [tuple(range(8)), tuple(range(15, 7, -1))] + [(i, (i + 1) % 8, 8 + (i + 1) % 8, 8 + i) for i in range(8)]
    o = solid(verts, faces, "#ffc300", lit, rough=.3)
    o.location, o.rotation_euler = loc, (-rad(VIEW["up"]), 0, rad(VIEW["around"]))
    return o
def arrow(a, b, color=ORANGE, r=.035, lit=1):
    """A double-headed arrow lying between two points."""
    a, b = Vector(a), Vector(b)
    d = (b - a).normalized()
    tube(a + d * .1, b - d * .1, r, color, lit, ends=False)
    cone(a + d * .16, a, r * 3, 0, color, lit)
    cone(b - d * .16, b, r * 3, 0, color, lit)
def dots(points, color=ORANGE, r=.055):
    for p in points: ball(p, r, color, 1)

# ---------- the stage: camera and lights ----------
def stage(center, width, up=10, around=0, wide=1):
    """An empty scene with soft lights. The camera looks at `center` and sees `width` across.
    up: how far the camera looks down on things, in degrees. around: how far it stands to the side.
    wide: how much wider than tall the picture is."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats.clear()
    VIEW["up"], VIEW["around"] = up, around
    s = bpy.context.scene
    s.render.engine = "BLENDER_EEVEE"
    s.render.film_transparent = True
    s.render.resolution_x, s.render.resolution_y = round(SIZE * wide), SIZE
    s.render.image_settings.file_format = "PNG"
    s.render.image_settings.color_mode = "RGBA"
    s.view_settings.view_transform = "Standard"
    try: s.eevee.taa_render_samples = 48
    except Exception: pass
    w = bpy.data.worlds.new("world")
    s.world = w
    try: w.use_nodes = True
    except Exception: pass
    bg = w.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (1, .97, .95, 1)
    bg.inputs[1].default_value = .42
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.type, cam.data.ortho_scale = "ORTHO", width * max(wide, 1)
    s.collection.objects.link(cam)
    s.camera = cam
    u, a = rad(up), rad(around)
    back = Vector((math.sin(a) * math.cos(u), -math.cos(a) * math.cos(u), math.sin(u)))
    cam.location = Vector(center) + back * 30
    cam.rotation_euler = (math.pi / 2 - u, 0, a)
    def lamp(name, where, power, color, size):
        d = bpy.data.lights.new(name, "AREA")
        d.energy, d.color, d.size = power * (width / 2.4) ** 2, color, size * width / 2.4
        o = bpy.data.objects.new(name, d)
        s.collection.objects.link(o)
        o.location = Vector(center) + Vector(where) * (width / 2.4)
        o.rotation_mode = "QUATERNION"
        o.rotation_quaternion = (Vector(center) - o.location).to_track_quat("-Z", "Y")
    lamp("key", (-3, -5, 5), 380, (1, .97, .92), 5)
    lamp("fill", (4, -4, 1), 90, (1, .84, .93), 6)
    lamp("rim", (2, 5, 4), 300, (.8, .78, 1), 4)

def shoot(name):
    s = bpy.context.scene
    s.render.filepath = os.path.join(OUT, name + ".png")
    bpy.ops.render.render(write_still=True)
    # Second shot: everything that does not glow is cut out, so only the glowing parts are left.
    for o in s.objects:
        if o.type in ("MESH", "CURVE"): o.is_holdout = not o.get("glow", False)
    s.render.filepath = os.path.join(OUT, name + ".mask.png")
    bpy.ops.render.render(write_still=True)

# ---------- people ----------
# leg, body: how long the legs and the body are. w: how wide. head: the size of the head.
PEOPLE = {
    "boy":     dict(leg=.46, body=.52, w=.68, head=.40, top=GREEN, bottom=NAVY, hair=HAIR, style="short"),
    "girl":    dict(leg=.44, body=.50, w=.62, head=.40, top=ORANGE, hair=HAIR, style="pigtails", dress=True),
    "man":     dict(leg=.92, body=.74, w=.80, head=.38, top=BLUE, bottom=NAVY, hair=HAIR, style="short", pants=True, mustache=True, arm=1.45),
    "woman":   dict(leg=.84, body=.66, w=.70, head=.38, top=PINK, hair=HAIR, style="long", dress=True, arm=1.35),
    "grandpa": dict(leg=.84, body=.70, w=.80, head=.38, top=BROWN, bottom="#5d4037", hair="#d5d5d5", style="short", pants=True, mustache=True, glasses=True, cane=True, arm=1.4),
    "grandma": dict(leg=.76, body=.64, w=.72, head=.38, top=PURPLE, hair="#d5d5d5", style="bun", dress=True, glasses=True, arm=1.3),
    "baby":    dict(leg=.10, body=.44, w=.58, head=.38, top=YELLOW, bottom=YELLOW, hair=HAIR, style="curl", arm=.75),
}
def person(kind="boy", on=("plain",), back=False, hand=None):
    """on: the parts in color with a glow; the rest is gray. ("all",) lights the whole person, ("plain",) is color without a glow, () is all gray.
    hand: where the right hand is, to make the arm point somewhere."""
    p = PEOPLE[kind]
    def L(*parts):
        if "plain" in on: return 1
        return 2 if "all" in on or any(x in on for x in parts) else 0
    hip = .16 + p["leg"]
    top = hip + .16 + p["body"]
    hz, hr, w = top + p["head"] - .02, p["head"], p["w"]
    leg_color = p["bottom"] if p.get("pants") else SKIN
    for s in (-1, 1):
        ball((s * .2, -.07, .085), .15, INK if p.get("pants") else SKIN, L("foot"), scale=(.95, 1.45, .56))
        tube((s * .2, 0, .16), (s * .2, 0, hip), .105, leg_color, L("leg"))
        if "knee" in on: ball((s * .2, -.03, .16 + p["leg"] * .55), .125, SKIN, 2)
        a = p.get("arm", 1)
        sh = Vector((s * (w / 2 + .03), 0, top - .1))
        h = sh + Vector((s * (.23 if a <= 1 else .17 * a), -.02, -.46 * a))
        if s == 1 and hand: h = Vector(hand)
        tube(sh, h, .085, SKIN, L("arm"))
        tube(sh, sh + (h - sh) * .4, .115, p["top"], L("arm"))
        ball(h, .11, SKIN, L("arm", "hand"))
        if "shoulder" in on: ball(sh + Vector((0, 0, .02)), .15, p["top"], 2)
        ball((s * hr, 0, hz - .02), .09, SKIN2, L("head", "ear"))
        if p.get("cane") and s == 1: tube(h + Vector((.02, -.1, .04)), (h.x + .14, -.16, .03), .04, "#6d4c41", L("cane", "torso"))
    if p.get("dress"):
        lathe([(0, hip + .3), (w * .42, hip + .3), (w * .78, hip - p["leg"] * .45), (w * .74, hip - p["leg"] * .45 - .03), (0, hip - p["leg"] * .45 - .03)], p["top"], L("torso"), n=48)
    else:
        block((0, 0, hip + .1), (w * .94, .42, .32), .1, p["bottom"], L("shorts"))
    block((0, 0, hip + .16 + p["body"] / 2), (w, .44, p["body"]), .17, p["top"], L("torso"))
    tube((0, 0, top - .02), (0, 0, top + .06), .09, SKIN2, L("neck"))
    ball((0, 0, hz), hr, SKIN, L("head"))
    hl = L("head", "hair")
    if back:
        ball((0, 0, hz + .02), hr + .025, p["hair"], hl)
        return
    style = p["style"]
    if style == "curl":
        line([(0, -.05, hz + hr - .02), (.05, -.08, hz + hr + .08), (.12, -.05, hz + hr + .04)], .025, p["hair"], hl)
    else:
        ball((0, .07, hz + .09), hr + .01, p["hair"], hl)
    if style == "long": ball((0, .16, hz - .2), hr + .03, p["hair"], hl, scale=(1.08, .7, 1.25))
    if style == "bun": ball((0, .12, hz + hr + .1), .17, p["hair"], hl)
    if style == "pigtails":
        for s in (-1, 1): ball((s * (hr + .1), .06, hz + .02), .16, p["hair"], hl)
    f = L("head")
    surf = lambda x, z, out=0: -math.sqrt(max(0, (hr + out) ** 2 - x * x - z * z))      # the front of the head at (x, z)
    for s in (-1, 1):
        ball((s * .14, surf(.14, 0) + .01, hz), .05, INK, f, scale=(1, .5, 1.25), rough=.2)
        ball((s * .25, surf(.25, -.12) + .01, hz - .12), .075, "#ff8fa8", f, scale=(1, .3, .8))
        if p.get("glasses"):
            bpy.ops.mesh.primitive_torus_add(major_radius=.1, minor_radius=.014, location=(s * .14, surf(.14, 0) - .03, hz), rotation=(rad(90), 0, 0))
            done(bpy.context.object, mat(INK, f, .3), f)
    if p.get("glasses"): tube((-.04, surf(0, 0) - .035, hz), (.04, surf(0, 0) - .035, hz), .012, INK, f, ends=False)
    ts = [rad(a) for a in range(205, 340, 15)]
    line([(.11 * math.cos(t), surf(.11 * math.cos(t), -.1 + .06 * math.sin(t), .005), hz - .1 + .06 * math.sin(t)) for t in ts], .014, "#c0392b", f)
    if p.get("mustache"):
        for s in (-1, 1): ball((s * .06, surf(.06, -.07) - .01, hz - .07), .06, "#bdbdbd" if p["hair"] != HAIR else HAIR, f, scale=(1.25, .45, .5), rot=(0, rad(s * 18), 0))

# ---------- a face, close up ----------
def face(on=(), man=False, mouth="smile"):
    L = lambda *parts: 2 if any(x in on for x in parts) else 0
    surf = lambda x, z, out=0: -math.sqrt(max(0, (1 + out) ** 2 - x * x - z * z))
    hl = L("hair")
    if not man: ball((0, .52, -.5), 1.02, HAIR, hl, scale=(1.1, .6, 1.22))
    tube((0, 0, -.8), (0, 0, -1.6), .33, SKIN2, L("neck"), ends=False)
    block((0, .05, -2.05), (2.5, .95, 1.0), .42, BLUE if man else PINK, 0)
    for s in (-1, 1):
        ball((s * .98, .05, -.05), .21, SKIN, L("ear"), scale=(.7, .6, 1))
        ball((s * 1.02, -.05, -.05), .1, SKIN2, L("ear"), scale=(.7, .5, 1))
    fl = L("face")
    ball((0, 0, 0), 1, SKIN, fl)
    ball((0, .13, .1), 1.025, HAIR, hl, scale=(1, 1, .96))
    if man:
        b = ball((0, -.03, -.03), 1.05, HAIR, L("beard"))
        cut(b, (0, -.7, -.82), (2.4, 1.5, 1.0))
        for s in (-1, 1): ball((s * .19, surf(.19, -.33) - .02, -.33), .2, HAIR, L("beard"), scale=(1.3, .45, .42), rot=(0, rad(s * 14), 0))
        ball((0, surf(0, -.52, .05) - .01, -.52), .14, "#e58a7b", L("beard"), scale=(1.2, .4, .5))
    for s in (-1, 1):
        e = L("eye", "face")
        ball((s * .36, surf(.36, .0) + .02, .0), .15, INK, e, scale=(1, .5, 1.28), rough=.2)
        ball((s * .36 + .055, surf(.36, .0) - .05, .07), .045, "#ffffff", 1 if e else 0, rough=.2)
        ball((s * .58, surf(.58, -.34) + .03, -.34), .19, "#ff8fa8", L("cheek", "face"), scale=(1, .3, .85))
        b = L("eyebrow", "face")
        pts = [(s * (.36 + .2 * t), .37 - .07 * t * t) for t in (-1, -.5, 0, .5, 1)]
        line([(x, surf(x, z, .02), z) for x, z in pts], .048, HAIR, b)
    ball((0, surf(0, -.24) + .03, -.24), .13, "#dd9f6c", L("nose", "face"), scale=(1, .8, 1.05))
    if man: return
    m = L("mouth", "face")
    if mouth == "smile":
        ts = [rad(a) for a in range(205, 340, 15)]
        line([(.29 * math.cos(t), surf(.29 * math.cos(t), -.47 + .14 * math.sin(t), .01), -.47 + .14 * math.sin(t)) for t in ts], .038, "#c0392b", m)
    elif mouth == "lips":
        ball((0, surf(0, -.53) + .02, -.53), .22, "#e5383b", m, scale=(1.3, .45, .3))
        ball((0, surf(0, -.64) + .02, -.64), .22, "#e5383b", m, scale=(1.12, .45, .36))
    else:
        wide = 1.3 if mouth == "teeth" else 1.05
        m = m or 1                                   # the mouth stays in color when the teeth or tongue are the point
        ball((0, surf(0, -.58) + .06, -.58), .27, "#8f1717", m, scale=(wide, .4, .72))
        if mouth == "open": ball((0, surf(0, -.67) + .02, -.67), .15, "#ff7a93", m, scale=(1, .5, .5))
        if mouth == "teeth": block((0, surf(0, -.5) - .0, -.5), (.54, .1, .17), .04, "#ffffff", L("teeth"), rough=.25)
        if mouth == "tongue": ball((0, surf(0, -.74) - .03, -.78), .17, "#ff7a93", L("tongue"), scale=(1, .6, 1.5))

# ---------- a hand, seen from the back ----------
def hand(on=()):
    L = lambda *parts: 2 if any(x in on for x in parts) else 0
    whole = L("hand")
    block((0, .02, -1.05), (.62, .34, 1.1), .15, SKIN2, 0)
    block((0, 0, 0), (1.02, .34, 1.0), .16, SKIN, whole or L("palm"))
    fingers = [("index", -.37, .78), ("middle", -.125, .92), ("ring", .125, .82), ("pinky", .37, .6)]
    def nail(tip, d, lit):
        mid = Vector(tip) - d * .06
        ball((mid.x, -.1, mid.z), .09, "#ffe9dc", lit, scale=(.92, .35, 1.2), rot=(0, -math.atan2(d.x, d.z), 0))
    for name, x, length in fingers:
        a, b = Vector((x, 0, .42)), Vector((x * 1.3, 0, .42 + length))
        lit = whole or L(name)
        tube(a, b, .118, SKIN, lit)
        nail(b, (b - a).normalized(), 2 if "nail" in on else lit)
    a, b = Vector((-.42, 0, -.22)), Vector((-.98, 0, .3))
    lit = whole or L("thumb")
    tube(a, b, .135, SKIN, lit)
    nail(b, (b - a).normalized(), 2 if "nail" in on else lit)

# ---------- a foot ----------
def foot(on=()):
    L = lambda *parts: 2 if any(x in on for x in parts) else 0
    tube((0, .5, .35), (0, .55, .95), .27, SKIN, 0, ends=False)
    ball((0, .5, .3), .34, SKIN, L("foot"))
    ball((0, -.05, .22), 1, SKIN, L("foot"), scale=(.42, .82, .22))
    toes = [(-.25, -.8, .17), (-.03, -.9, .13), (.14, -.86, .115), (.27, -.78, .105), (.37, -.67, .095)]
    for x, y, r in toes:
        t = L("toe", "foot")
        ball((x, y, r), r, SKIN, t)
        ball((x, y - r * .25, r * 1.75), r * .55, "#ffe9dc", t, scale=(1, 1, .35))

# ---------- things ----------
def box(x=0, y=0, w=1.1, h=.9, lit=1, open_=False):
    if not open_:
        block((x, y, h / 2), (w, w, h), .035, CARD, lit, rough=.7)
        block((x, y, h + .003), (.16, w * .99, .012), .004, TAPE, lit, rough=.6)
        block((x, y - w / 2 - .003, h * .85), (.16, .012, h * .3), .004, TAPE, lit, rough=.6)
        return
    t = .05
    block((x, y, t / 2), (w, w, t), .01, TAPE, lit, rough=.7)
    for sx, sy in ((-1, 0), (1, 0), (0, -1), (0, 1)):
        size = (t, w, h) if sx else (w, t, h)
        block((x + sx * (w - t) / 2, y + sy * (w - t) / 2, h / 2), size, .012, CARD, lit, rough=.7)
        # the flaps, folded out
        fs = (.42, w, t) if sx else (w, .42, t)
        block((x + sx * (w / 2 + .17), y + sy * (w / 2 + .17), h - .1), fs, .012, "#e3b274", lit, rough=.7, rot=(rad(-35 * sy), rad(35 * sx), 0))
def red_ball(x, y, z, r=.3, lit=1):
    return ball((x, y, z), r, RED, lit, rough=.25, shine=.6)
def table():
    block((0, 0, .98), (2.0, 1.2, .13), .045, WOOD, 1, rough=.55)
    for sx in (-1, 1):
        for sy in (-1, 1): block((sx * .84, sy * .44, .46), (.13, .13, .92), .03, WOOD2, 1, rough=.55)
def house(lit=1, cutaway=False):
    wall, inside = CREAM, "#fff3d6"
    if cutaway:
        block((0, .62, .6), (1.7, .06, 1.2), .0, inside, lit)
        for s in (-1, 1): block((s * .82, 0, .6), (.07, 1.3, 1.2), .0, wall, lit)
        block((0, 0, .03), (1.7, 1.3, .06), .0, "#d9a05b", lit)
        block((.42, .58, .68), (.42, .04, .4), .0, "#bde0fe", lit)
    else:
        block((0, 0, .6), (1.7, 1.3, 1.2), .03, wall, lit)
        block((.38, -.66, .34), (.36, .05, .68), .015, WOOD2, lit)
        ball((.27, -.7, .34), .03, "#ffd166", lit)
        block((-.38, -.66, .68), (.46, .04, .44), .012, "#ffffff", lit)
        block((-.38, -.68, .68), (.36, .04, .34), .008, "#8ecdf7", lit, rough=.25)
    e, r, d = 1.02, 1.95, .78       # half the width of the roof, the height of its top, half its depth
    verts = [(-e, -d, 1.17), (e, -d, 1.17), (0, -d, r), (-e, d, 1.17), (e, d, 1.17), (0, d, r)]
    solid(verts, [(0, 1, 2), (5, 4, 3), (0, 3, 4, 1), (1, 4, 5, 2), (2, 5, 3, 0)], "#d1495b", lit, rough=.6)
    block((.5, .2, 1.72), (.22, .22, .5), .02, "#a63446", lit)
def pin(x, y, scale=1):
    def make():
        cone((0, 0, 0), (0, 0, .55), 0, .035, "#8d99ae", 1)
        ball((0, 0, .68), .17, RED, 1, rough=.25, shine=.6)
        lathe([(0, .004), (.3, .004), (.3, 0), (0, 0)], YELLOW, 1, glow=1.2)
    group(make, (x, y, 0), scale)
def pencil(x, z, length, lit):
    r = .1
    tube((x, 0, z), (x + .12, 0, z), r * .98, "#ff8fab", lit, ends=False)
    tube((x + .12, 0, z), (x + .2, 0, z), r * 1.03, "#adb5bd", lit, ends=False)
    tube((x + .2, 0, z), (x + length - .26, 0, z), r, "#ffc300", lit, ends=False, sides=6)
    cone((x + length - .26, 0, z), (x + length - .07, 0, z), r, r * .28, "#f0c9a0", lit)
    cone((x + length - .07, 0, z), (x + length, 0, z), r * .28, 0, "#343a40", lit)
def plate(lit=1):
    lathe([(0, .02), (.62, .02), (.98, .12), (1.0, .1), (.64, 0), (0, 0)], "#f4f7fa", lit, rough=.3, shine=.4)
    lathe([(.9, .1), (.985, .125), (1.005, .1), (.9, .07)], "#74b8e8", lit, rough=.3)            # a blue edge, so a white plate shows on a white card
    lathe([(.58, .022), (.63, .026), (.66, .034), (.6, .018)], "#cfdde8", lit, rough=.3)
def door(open_=False, lit=1):
    frame = "#7a4a1e"
    block((-.52, 0, 1.0), (.1, .16, 2.0), .02, frame, lit)
    block((.52, 0, 1.0), (.1, .16, 2.0), .02, frame, lit)
    block((0, 0, 2.03), (1.14, .16, .1), .02, frame, lit)
    def leaf():
        block((.47, 0, .98), (.94, .07, 1.96), .02, WOOD, lit)
        block((.47, -.04, 1.45), (.66, .03, .7), .02, "#b56a22", lit)
        block((.47, -.04, .52), (.66, .03, .8), .02, "#b56a22", lit)
        ball((.82, -.07, 1.0), .05, "#ffd166", lit, rough=.25)
    if open_:
        block((0, .1, 1.0), (.94, .02, 1.96), 0, "#fff1cf", lit)
        group(leaf, (-.47, -.04, 0), 1, -72)
    else:
        group(leaf, (-.47, 0, 0), 1, 0)
def glass(level, lit=1):
    lathe([(0, 0), (.42, 0), (.56, 1.5), (.52, 1.5), (.39, .06), (0, .06)], "#cfe8fb", lit, rough=.15, alpha=.38)
    if level:
        top = .06 + 1.36 * level
        r = lambda z: .385 + .13 * (z - .06) / 1.44
        lathe([(0, .07), (r(.07), .07), (r(top), top), (0, top)], "#3db7f0", lit, rough=.2, alpha=.9)
def book(x, y, h, color, lit):
    block((x, y, h / 2), (1.5, 1.05, h), .02, color, lit)
    block((x + .05, y - .03, h / 2), (1.46, 1.05, h - .07), .0, "#fff8e7", lit)
def road(x, w, lit):
    block((x, 0, 0), (w, 3.4, .05), .01, "#5c677d", lit)
    if w > .8:
        for y in (-1.3, -.45, .4, 1.25): block((x, y, .03), (.07, .42, .012), 0, "#ffffff", lit)
def elephant(lit=1):
    """Nong Chang, the app's own elephant (just the head)."""
    c, c2, ear = "#8ecae6", "#5fa8d3", "#ffc8dd"
    for s in (-1, 1):
        ball((s * 1.02, .12, .12), .62, c2, lit, scale=(1, .32, 1.22))
        ball((s * 1.0, .0, .08), .42, ear, lit, scale=(1, .3, 1.25))
    ball((0, 0, 0), 1, c, lit, scale=(1, .92, .95))
    line([(-.06, -.05, .92), (.0, -.1, 1.12), (.14, -.05, 1.02)], .03, c2, lit)
    pts = [(0, -.82, -.08), (0, -1.05, -.5), (0, -1.02, -1.0), (.12, -.92, -1.32), (.42, -.9, -1.38), (.6, -.92, -1.16)]
    line(pts, .27, c, lit, radii=[1.05, 1, .95, .86, .78, .7])
    for s in (-1, 1):
        ball((s * .44, -.83, .12), .135, "#023047", lit, scale=(1, .5, 1.15), rough=.2)
        ball((s * .44 + .05, -.9, .19), .045, "#ffffff", lit, rough=.2)
        ball((s * .66, -.62, -.22), .17, "#ffafcc", lit, scale=(1, .3, .7))
    ts = [rad(a) for a in range(215, 330, 15)]
    line([(.42 + .15 * math.cos(t), -.86, -.42 + .1 * math.sin(t)) for t in ts], .028, "#023047", lit)

# ---------- the pictures ----------
P = {}
def pic(name, center, width, up=8, around=0, wide=1):
    def wrap(make):
        P[name] = lambda: (stage(center, width, up, around, wide), make())
        return make
    return wrap

# the body
KID = ((0, 0, 1.07), 2.4)
for name, on in dict(head=["head"], body=["all"], arm=["arm"], leg=["leg"], foot=["foot"], shoulder=["shoulder"], knee=["knee"]).items():
    pic(name, *KID, up=6)(lambda on=on: person("boy", on))
pic("back", *KID, up=6)(lambda: person("boy", ["torso"], back=True))
FACE = ((0, 0, -.42), 3.3)
pic("face", *FACE)(lambda: face(["face"]))
for name, kw in dict(hair={}, eye={}, ear={}, nose={}, cheek={}, eyebrow={}, neck={}, mouth=dict(mouth="open"), lips=dict(mouth="lips"),
                     teeth=dict(mouth="teeth"), tongue=dict(mouth="tongue"), beard=dict(man=True)).items():
    pic(name, *FACE)(lambda name=name, kw=kw: face(["mouth" if name == "lips" else name], **kw))
HAND = ((-.12, 0, -.12), 3.0)
pic("hand", *HAND)(lambda: hand(["hand"]))
pic("finger", *HAND)(lambda: hand(["index"]))
pic("thumb", *HAND)(lambda: hand(["thumb"]))
pic("nail", *HAND)(lambda: hand(["nail"]))
pic("toe", (0, -.15, .35), 2.3, up=56, around=-32)(lambda: foot(["toe"]))

# where things are
BOX = dict(up=24, around=-24)
pic("in", (0, 0, .5), 2.3, up=34, around=-24)(lambda: (box(open_=True), red_ball(0, 0, .5, .36)))
pic("on", (0, 0, .72), 2.2, **BOX)(lambda: (box(), red_ball(0, 0, 1.2)))
pic("under", (0, 0, .55), 2.6, up=14, around=-24)(lambda: (table(), red_ball(0, 0, .34, .34)))
pic("table", (0, 0, .55), 2.6, up=14, around=-24)(table)
pic("nextTo", (.38, 0, .5), 2.6, **BOX)(lambda: (box(), red_ball(1.02, -.1, .3)))
pic("behind", (-.2, .5, .6), 2.7, up=24, around=-14)(lambda: (red_ball(-.42, 1.25, .44, .44), box()))
pic("inFront", (0, -.3, .5), 2.6, up=24, around=-14)(lambda: (box(), red_ball(.05, -1.05, .32, .32)))
pic("between", (0, 0, .42), 3.1, up=22, around=-14)(lambda: (box(-1.0, 0, .85, .8), box(1.0, 0, .85, .8), red_ball(0, -.05, .32, .32)))
pic("inside", (0, 0, .98), 2.5, up=10, around=-12)(lambda: (house(cutaway=True), group(lambda: person("boy", ["all"]), (0, -.1, .06), .5)))
pic("outside", (.42, 0, .98), 3.2, up=10, around=-12)(lambda: (house(), group(lambda: person("boy", ["all"]), (1.55, -.3, 0), .62)))
pic("near", (.42, 0, .98), 3.2, up=10, around=-12)(lambda: (house(), group(lambda: person("boy"), (1.55, -.5, 0), .62), arrow((.72, -1.0, .05), (1.62, -1.0, .05), r=.05)))
pic("far", (-.2, 0, 1.3), 3.6, up=18, around=-12)(lambda: (group(house, (-1.05, 2.2, .5), .36), group(lambda: person("boy"), (.95, -1.4, 0), .68),
    dots([(-.7 + .23 * i + .22 * math.sin(i * .9), 1.75 - .36 * i, .42 - .045 * i) for i in range(9)])))
pic("here", (.22, 0, 1.1), 2.6, up=10)(lambda: (person("boy", hand=(.72, -.12, .78)), pin(.9, -.2, .95)))
pic("there", (.25, 0, 1.25), 2.75, up=16, around=-8)(lambda: (group(lambda: person("boy", hand=(.95, .1, 1.45)), (-.7, -1.0, 0), .8), pin(1.25, 2.3, .55),
    dots([(.2 + .13 * i, -.75 + .37 * i, 1.22 - .12 * i) for i in range(1, 8)])))

# opposites
pic("big", (.05, 0, -.2), 4.3)(lambda: (group(lambda: elephant(2), (-.45, 0, .25), 1), group(lambda: elephant(0), (1.5, -.3, -1.25), .36)))
pic("small", (.05, 0, -.2), 4.3)(lambda: (group(lambda: elephant(0), (-.45, 0, .25), 1), group(lambda: elephant(2), (1.5, -.3, -1.25), .36)))
pic("long", (0, 0, 0), 2.7, up=12)(lambda: (pencil(-1.2, .3, 2.4, 2), pencil(-1.2, -.3, 1.15, 0)))
pic("short", (0, 0, 0), 2.7, up=12)(lambda: (pencil(-1.2, .3, 2.4, 0), pencil(-1.2, -.3, 1.15, 2)))
pic("clean", (0, 0, .1), 2.5, up=52)(lambda: (plate(), sparkle((-.85, -.3, .75), .3), sparkle((.9, -.6, .1), .26), sparkle((.75, .2, .95), .16)))
def dirt():
    plate()
    for x, y, r, c in [(-.1, .05, .3, "#8d5a2b"), (.2, -.1, .22, "#7a4a1e"), (-.3, -.22, .16, "#a47148"), (.42, .28, .1, "#6a994e"), (-.55, .25, .07, "#bc4749"), (.1, .5, .06, "#6a994e"), (.6, -.35, .08, "#8d5a2b")]:
        ball((x, y, .03), r, c, 1, scale=(1, .8, .22), rough=.8)
pic("dirty", (0, 0, .1), 2.5, up=52)(dirt)
pic("open", (-.15, 0, 1.03), 2.5, up=6, around=-16)(lambda: door(True))
pic("closed", (0, 0, 1.03), 2.5, up=6, around=-16)(lambda: door(False))
GLASS = ((0, 0, .75), 2.0)
pic("full", *GLASS, up=16)(lambda: glass(1))
pic("empty", *GLASS, up=16)(lambda: glass(0))
pic("aLittle", *GLASS, up=16)(lambda: glass(.13))
BOOKS = dict(center=(0, 0, .25), width=3.6, up=22, around=-22)
pic("thick", **BOOKS)(lambda: (book(-.9, 0, .62, "#d1495b", 2), book(.95, 0, .14, BLUE, 0)))
pic("thin", **BOOKS)(lambda: (book(-.9, 0, .62, "#d1495b", 0), book(.95, 0, .14, BLUE, 2)))
ROADS = dict(center=(.1, 0, 0), width=3.4, up=48, around=0)
pic("wide", **ROADS)(lambda: (road(-.55, 1.5, 2), road(1.2, .5, 0)))
pic("narrow", **ROADS)(lambda: (road(-.55, 1.5, 0), road(1.2, .5, 2)))
def pit():
    for s in (-1, 1):
        block((s * 1.05, 0, 1.0), (.9, 1.0, 2.0), .03, "#b07a4a", 1, rough=.8)
        block((s * 1.05, 0, 2.03), (.92, 1.02, .12), .04, "#6a994e", 1, rough=.8)
    block((0, 0, .12), (1.3, 1.0, .24), .0, "#8d5a2b", 1, rough=.8)
    for z, h, c in ((1.55, .6, "#4cc9f0"), (.98, .6, "#219ebc"), (.46, .5, "#126782")): block((0, .02, z), (1.2, .96, h), 0, c, 1, rough=.2)
    arrow((0, -.52, .4), (0, -.52, 1.7), "#ffffff", .04)
pic("deep", (0, 0, 1.05), 3.2, up=8)(pit)

# people
def row(names, gap=1.2, shrink=1):
    """People side by side. A star after the name puts that person in color and the others in gray; no star at all means everyone is in color."""
    star = any(n.endswith("*") for n in names)
    x = -(len(names) - 1) * gap / 2
    for n in names:
        kind = n.rstrip("*")
        group(lambda: person(kind, ["all"] if n.endswith("*") else (["plain"] if not star else [])), (x, 0, 0), shrink)
        x += gap
FAMILY = dict(mother="woman*,girl,boy", father="man*,boy,girl", sister="boy,girl*", brother="girl,boy*", grandmother="grandma*,girl", grandfather="grandpa*,boy",
              baby="woman,baby*", daughter="man,woman,girl*", son="man,woman,boy*", family="grandpa,man,woman,girl,boy", husband="man*,woman", wife="man,woman*",
              parents="man*,woman*,girl,boy", children="man,woman,girl*,boy*")
for name, who in FAMILY.items():
    names = who.split(",")
    wide = max(1, (len(names) * 1.2 + .5) / 3.05)
    pic("family-" + name, (0, 0, 1.42), 3.05, up=6, wide=wide)(lambda names=names: row(names))
def queue(who):
    for i, kind in enumerate(["girl", "man", "boy"]):
        group(lambda: person(kind, ["all"] if who == i + 1 else []), (1.0 - i * 1.2, 0, 0), 1)
    block((2.3, .1, 1.25), (1.0, .12, 2.5), .03, "#7a4a1e", 1)
    block((2.3, .04, 1.2), (.8, .1, 2.3), .02, WOOD, 1)
    ball((2.02, -.03, 1.2), .05, "#ffd166", 1)
for i, name in enumerate(["first", "second", "last"]):
    pic(name, (.42, 0, 1.42), 3.05, up=6, wide=1.7)(lambda i=i: queue(i + 1))

# the mascot, and pieces that tools/blender/compose.py puts together with emoji pictures
pic("mascot", (0, -.3, -.25), 3.45)(lambda: elephant(1))

for name, make in P.items():
    if ONLY and name not in ONLY: continue
    make()
    shoot(name)
    print("made", name, flush=True)

# ---------- the big pictures behind the Find It scenes ----------
# Only the place is made here: a room, a kitchen, a farm, a town. The things to find are the course's own
# pictures, which the app lays on top (their places are listed under "scenes" in course/en.js).
# The camera sees 8 wide and 6 high and looks down a little. at(x, y) turns a spot in the finished picture
# (in percent from the left and from the top, as in course/en.js) into a place on the floor, so things can be
# built right where the app will put a picture.
UP, EYE = 20, 1.11
def at(x, y, z=0):
    """The place at height z that shows up x percent from the left and y percent from the top."""
    v = 3 - 6 * y / 100
    return (-4 + 8 * x / 100, (v - (z - EYE) * math.cos(rad(UP))) / math.sin(rad(UP)), z)
def backstage():
    stage((0, 0, EYE), 6, up=UP, wide=4 / 3)
    r = bpy.context.scene.render
    r.resolution_x, r.resolution_y = 1200, 900
def slab(x1, x2, y1, y2, z, color, thick=.04, rough=.7, round_=0):
    """A flat piece lying on the ground, between two x and two y positions; z is its top."""
    return block(((x1 + x2) / 2, (y1 + y2) / 2, z - thick / 2), (abs(x2 - x1), abs(y2 - y1), thick), round_, color, 1, rough=rough)
def disc(loc, rx, ry, color, h=.03, rough=.6, n=72):
    """A flat oval lying on the ground (a rug, a pond)."""
    ring = lambda z: [(loc[0] + rx * math.cos(2 * math.pi * i / n), loc[1] + ry * math.sin(2 * math.pi * i / n), loc[2] + z) for i in range(n)]
    faces = [tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    return solid(ring(0) + ring(h), faces, color, 1, rough=rough)
def room_shell(wall, band, floor, lines):
    """A back wall and a floor. The wall meets the floor 56 percent of the way down the picture."""
    block((0, 2.06, 2.4), (9, .12, 4.8), 0, wall, 1, rough=.9)
    block((0, 1.99, .55), (9, .04, 1.1), 0, band, 1, rough=.9)          # the lower part of the wall, in another color
    block((0, 1.96, 1.12), (9, .06, .07), .01, "#ffffff", 1, rough=.6)
    block((0, 1.95, .07), (9, .06, .14), .01, "#ffffff", 1, rough=.6)
    slab(-4.5, 4.5, -7, 2, 0, floor, .1, rough=.6)
    for i in range(1, 9): slab(-4.5, 4.5, 2 - i * 1.0 - .012, 2 - i * 1.0 + .012, .004, lines, .01)       # the gaps between the floor boards
def table4(x1, x2, y1, y2, h, color, legs):
    block(((x1 + x2) / 2, (y1 + y2) / 2, h - .06), (x2 - x1, y2 - y1, .12), .04, color, 1, rough=.5)
    for x in (x1 + .12, x2 - .12):
        for y in (y1 + .1, y2 - .1): block((x, y, (h - .12) / 2), (.12, .12, h - .12), .02, legs, 1, rough=.5)

B = {}
def backdrop(name):
    def keep(make): B[name] = make
    return keep

@backdrop("room")
def _():
    room_shell("#ffe9c7", "#ffd6a5", "#dba56b", "#b97f47")
    # a rug in the middle of the floor
    x, y, _z = at(50, 87)
    disc((x, y, .0), 2.0, 1.55, "#219ebc", .03)
    disc((x, y, .012), 1.75, 1.32, "#8ecae6", .03)
    disc((x, y, .024), 1.0, .72, "#bde0fe", .03)
    # a low cupboard for the TV to stand on
    block((0, 1.5, .4), (2.0, .8, .8), .04, WOOD, 1, rough=.5)
    for sx in (-1, 1):
        block((sx * .48, 1.085, .4), (.86, .03, .62), .03, "#b56a22", 1)
        ball((sx * .12, 1.06, .42), .04, "#ffd166", 1, rough=.3)
    # a hook on the wall for the bag
    ball((-4 + 8 * .69, 1.96, 2.52), .06, "#8d99ae", 1, rough=.3)

@backdrop("kitchen")
def _():
    room_shell("#e4f4ea", "#bfe3d0", "#f1e3c8", "#d5bf96")
    for i in range(-5, 6): block((i * .75, 1.955, .62), (.02, .02, .9), 0, "#ffffff", 1)          # lines on the lower wall, like tiles
    # a shelf on the wall
    block((0, 1.68, 2.36), (7.4, .7, .1), .03, WOOD, 1, rough=.5)
    for x in (-3.1, 0, 3.1): block((x, 1.9, 2.2), (.1, .3, .3), .02, WOOD2, 1)
    # the kitchen counter along the wall, with doors
    block((0, 1.3, .48), (7.7, 1.4, .96), .03, "#8ecae6", 1, rough=.5)
    block((0, 1.3, .98), (7.8, 1.5, .08), .03, "#fff8e7", 1, rough=.3)
    for i in range(5):
        x = -3.08 + i * 1.54
        block((x, .585, .46), (1.36, .03, .72), .04, "#bde0fe", 1, rough=.5)
        ball((x + .5, .56, .62), .045, "#ffffff", 1, rough=.3)
    # a table in front, and a mat on the floor
    a, b = at(18, 84, .75), at(64, 84, .75)
    table4(a[0], b[0], a[1] - .75, a[1] + .75, .75, WOOD, WOOD2)
    x, y, _z = at(79, 93)
    disc((x, y, 0), 1.15, .8, "#ffb703", .03)
    disc((x, y, .012), .95, .62, "#ffd98a", .03)

def outdoors(ground, far):
    """Grass (or a street) that runs back to a line of hills. The sky is added afterwards."""
    slab(-4.5, 4.5, -7, 4, 0, ground, .1, rough=.9)
    for x, r, h, c in ((-3.0, 2.6, 1.5, far), (.4, 3.2, 1.9, far), (3.4, 2.4, 1.3, far)):
        ball((x, 5.2, 0), 1, c, 1, scale=(r, 1, h), rough=.95)

@backdrop("farm")
def _():
    outdoors("#8fd16a", "#5faf63")
    # a fence along the far side of the field
    for i in range(12):
        x = -4.1 + i * .75
        block((x, 3.3, .32), (.1, .1, .64), .02, "#f4e3c1", 1)
    for z in (.2, .46): block((0, 3.3, z), (8.6, .05, .09), .02, "#fff3dc", 1)
    # a pond for the duck, a dirt path, and darker patches of grass
    x, y, _z = at(81, 89)
    disc((x, y, 0), 1.45, 1.05, "#d9c8a0", .03)
    disc((x, y, .012), 1.28, .9, "#6cc5ee", .03, rough=.15)
    disc((x - .3, y + .1, .024), .5, .3, "#a8e0f7", .03, rough=.15)
    for px, py, rx, ry in ((14, 58, 1.2, .5), (46, 62, 1.5, .55), (30, 92, 1.3, .6), (62, 96, 1.0, .5), (90, 66, .8, .35)):
        x, y, _z = at(px, py)
        disc((x, y, 0), rx, ry * 2.4, "#7cc45a", .012, rough=.9)
    x, y, _z = at(22, 62)
    for k in range(6):
        px, py, _z = at(17 + k * 1.2, 52 + k * 9)
        disc((px, py, .004), .42 + k * .05, .55, "#e0c48f", .012, rough=.95)

@backdrop("town")
def _():
    outdoors("#b7d98a", "#7fb8a4")
    # far-away buildings behind the hills
    for x, w, h, c in ((-3.4, .9, 3.0, "#a9c4e0"), (-2.2, .7, 2.3, "#c3d5ea"), (-.4, 1.0, 3.4, "#b4cbe4"), (1.3, .8, 2.6, "#c9dbee"), (2.9, 1.1, 3.1, "#aac3de")):
        block((x, 6.4, h / 2), (w, .5, h), .02, c, 1, rough=.9)
    y1, y2 = at(0, 82)[1], at(0, 55)[1]          # the road runs between these two lines
    slab(-4.5, 4.5, y2, y2 + 1.25, .012, "#e8e2d5", .02)                    # the far pavement
    slab(-4.5, 4.5, y1, y2, .02, "#5c677d", .02, rough=.8)                  # the road
    for y in (y1 + .06, y2 - .06): slab(-4.5, 4.5, y - .05, y + .05, .03, "#f8f9fa", .012)
    ym = (y1 + y2) / 2
    for i in range(7): slab(-4.2 + i * 1.3, -3.5 + i * 1.3, ym - .07, ym + .07, .03, "#ffd166", .012)
    slab(-4.5, 4.5, -7, y1, .012, "#e8e2d5", .02)                           # the near pavement
    for i in range(-4, 5): slab(i * 1.1 - .012, i * 1.1 + .012, -7, y1, .016, "#cfc8b8", .006)
    # a zebra crossing under the traffic light
    x = at(50, 0)[0]
    for i in range(6): slab(x - .55, x + .55, y1 + .32 + i * .68, y1 + .62 + i * .68, .032, "#f8f9fa", .012)

for name, make in B.items():
    if ONLY and "scene-" + name not in ONLY: continue
    backstage()
    make()
    s = bpy.context.scene
    s.render.filepath = os.path.join(OUT, "scene-" + name + ".png")
    bpy.ops.render.render(write_still=True)
    print("made scene", name, flush=True)
