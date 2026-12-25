"""Renders the app's own 3D pictures with Blender: parts of the body, the family, where things are, opposites.
Run it through tools/make-art.sh, which starts Blender without a window, then adds the yellow glow.

For every picture these files are written into the folder given after "--":
  name.png          the picture, drawn twice as large as it is saved, which makes the edges smooth
  name.mask.png     only the parts that should glow (the glow is drawn around them afterwards)
  name.shadow.png   only for pictures that stand on the ground: the soft shadow they throw on it
tools/blender/glow.py puts the three together.

Every shape has a `lit` setting: 0 = gray (not what the word is about), 1 = in color, 2 = in color with a glow.
"""
import bpy, math, os, random, sys
from mathutils import Matrix, Vector

args = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = args[0] if args else "/tmp/art"
ONLY = set(args[1].split(",")) if len(args) > 1 and args[1] else None
SIZE = int(args[2]) if len(args) > 2 else 1024          # a third word after "--" makes quick small test pictures, e.g. 256
SAMPLES = 64 if SIZE >= 512 else 12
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
    v = round(238 - 1.45 * (255 - lum) ** .68)
    return "#%02x%02x%02x" % (v - 5, v - 1, v + 5)        # a little blue in it, like unpainted clay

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
def group(make, loc=(0, 0, 0), scale=1, turn=0, lean=(0, 0)):
    """Builds something, then moves, resizes and turns all of it together.
    lean: how far it is tipped, in degrees: (top toward the camera, top to the right)."""
    s = bpy.context.scene
    before = set(s.objects)
    make()
    e = bpy.data.objects.new("group", None)
    s.collection.objects.link(e)
    for o in set(s.objects) - before:
        if o is not e and o.parent is None: o.parent = e
    e.location, e.scale, e.rotation_euler = loc, (scale,) * 3, (rad(lean[0]), rad(lean[1]), rad(turn))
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
    e = s.eevee
    e.taa_render_samples = SAMPLES
    # soft shadows, and darker creases where shapes meet (under a chin, between fingers)
    for name, v in (("use_shadows", True), ("shadow_ray_count", 3), ("shadow_step_count", 8), ("use_raytracing", SIZE >= 512),
                    ("use_fast_gi", True), ("fast_gi_method", "GLOBAL_ILLUMINATION"), ("fast_gi_resolution", "1"), ("fast_gi_distance", width * .5)):
        try: setattr(e, name, v)
        except Exception: pass
    w = bpy.data.worlds.new("world")
    s.world = w
    try: w.use_nodes = True
    except Exception: pass
    bg = w.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (.96, .97, 1, 1)
    bg.inputs[1].default_value = .36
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
        try: d.use_shadow_jitter, d.shadow_jitter_overblur = True, 10
        except Exception: pass
        o = bpy.data.objects.new(name, d)
        s.collection.objects.link(o)
        o.location = Vector(center) + Vector(where) * (width / 2.4)
        o.rotation_mode = "QUATERNION"
        o.rotation_quaternion = (Vector(center) - o.location).to_track_quat("-Z", "Y")
    lamp("key", (-3, -5, 5.5), 430, (1, .96, .9), 5)
    lamp("fill", (4.5, -4, .5), 70, (1, .84, .93), 6)
    lamp("rim", (2.5, 5, 4), 340, (.8, .8, 1), 4)

def shoot(name, ground=None):
    """ground: the height of the floor the things stand on; None for things that hang in the air (a face, a hand)."""
    s = bpy.context.scene
    things = [o for o in s.objects if o.type in ("MESH", "CURVE")]
    s.render.filepath = os.path.join(OUT, name + ".png")
    bpy.ops.render.render(write_still=True)
    # Second shot: everything that does not glow is cut out, so only the glowing parts are left.
    for o in things: o.is_holdout = not o.get("glow", False)
    s.eevee.taa_render_samples = min(SAMPLES, 16)
    s.render.filepath = os.path.join(OUT, name + ".mask.png")
    bpy.ops.render.render(write_still=True)
    if ground is None: return
    # Third shot: only the floor, lit from straight above, with the things hidden but still throwing their shadow.
    for o in things: o.is_holdout, o.visible_camera = False, False
    for o in s.objects:
        if o.type == "LIGHT": o.hide_render = True
    s.world.node_tree.nodes["Background"].inputs[1].default_value = 0
    bpy.ops.mesh.primitive_plane_add(size=400, location=(0, 0, ground))
    floor = bpy.context.object
    floor.data.materials.append(mat("#ffffff", 1, rough=1))
    sun = bpy.data.lights.new("above", "SUN")
    sun.energy, sun.angle = 2.2, rad(50)
    try: sun.use_shadow_jitter, sun.shadow_jitter_overblur = True, 20
    except Exception: pass
    o = bpy.data.objects.new("above", sun)
    s.collection.objects.link(o)
    o.rotation_euler = (rad(-10), rad(6), 0)          # nearly straight down, so the shadow lies right under the feet
    s.eevee.taa_render_samples = SAMPLES
    s.render.resolution_percentage = 50
    s.render.filepath = os.path.join(OUT, name + ".shadow.png")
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
        ball((s * .14 + .017, surf(.14, 0) - .012, hz + .026), .015, "#ffffff", f, rough=.2)                  # a spark in the eye
        if f: ball((s * .25, surf(.25, -.12) + .01, hz - .12), .075, "#ff8fa8", f, scale=(1, .3, .8))          # gray people have no blush: it looked like a bruise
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
    cut(ball((0, .05, -2.2), 1, BLUE if man else PINK, 0, scale=(1.28, .52, .74)), (0, 0, -1.6), (4, 4, 1.2))     # the shoulders: a dome with a flat bottom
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
        ball((s * .36 + .055, surf(.36, .0) - .05, .07), .045, "#ffffff", e, rough=.2)
        if L("cheek", "face"): ball((s * .58, surf(.58, -.34) + .03, -.34), .19, "#ff8fa8", 2, scale=(1, .3, .85))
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
    palm = whole or L("palm")
    block((0, .03, -.74), (.58, .3, .56), .14, SKIN2, 0)                                    # the wrist
    block((0, 0, .02), (1.04, .36, .9), .17, SKIN, palm)
    ball((0, 0, -.36), .5, SKIN, palm, scale=(1.02, .36, .5))                               # the palm is round toward the wrist
    ball((-.33, -.01, -.2), .3, SKIN, palm, scale=(.95, .6, 1.2), rot=(0, rad(-28), 0))     # the soft part under the thumb
    def nail(tip, d, lit):
        mid = Vector(tip) - d * .05
        ball((mid.x, -.095, mid.z), .085, "#ffe9dc", lit, scale=(.9, .35, 1.2), rot=(0, -math.atan2(d.x, d.z), 0), rough=.3)
    def finger(a, b, r, lit):
        """Thicker where it leaves the hand than at the tip."""
        cone(a, b, r, r * .86, SKIN, lit)
        ball(a, r, SKIN, lit)
        ball(b, r * .86, SKIN, lit)
        nail(b, (b - a).normalized(), 2 if "nail" in on else lit)
    for name, x, length in [("index", -.37, .78), ("middle", -.125, .92), ("ring", .125, .82), ("pinky", .37, .6)]:
        finger(Vector((x, 0, .4)), Vector((x * 1.32, 0, .42 + length)), .128, whole or L(name))
    finger(Vector((-.4, 0, -.24)), Vector((-.98, 0, .3)), .15, whole or L("thumb"))

# ---------- a foot ----------
def foot(on=()):
    """A foot standing on the ground, toes toward the camera."""
    L = lambda *parts: 2 if any(x in on for x in parts) else 0
    f = L("foot")
    cone((0, .5, .4), (0, .56, 1.12), .25, .3, SKIN, 0)                 # the leg
    ball((0, .56, 1.12), .3, SKIN, 0, scale=(1, 1, .5))
    ball((0, .5, .38), .31, SKIN, f)                                    # the ankle
    ball((0, .52, .2), .3, SKIN, f, scale=(1.02, 1.1, .68))             # the heel
    ball((0, -.06, .2), 1, SKIN, f, scale=(.41, .82, .2))               # the flat of the foot
    ball((0, .14, .29), 1, SKIN, f, scale=(.33, .56, .23))              # it rises toward the ankle
    for x, y, r in [(-.25, -.8, .17), (-.03, -.9, .13), (.14, -.86, .115), (.27, -.78, .105), (.37, -.67, .095)]:
        t = L("toe", "foot")
        ball((x, y, r), r, SKIN, t)
        ball((x, y - r * .25, r * 1.75), r * .55, "#ffe9dc", t, scale=(1, 1, .35), rough=.3)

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
TRUNK_UP = [(0, -.82, -.08), (0, -1.22, .25), (.2, -1.3, .85), (.3, -1.12, 1.4), (.1, -.95, 1.8)]      # the trunk held up over the head (to write on the board)
def trunk_up(dx=0, dz=0):
    """The raised trunk with its tip moved sideways (dx) and up (dz): the lower parts follow a little."""
    return [(x + dx * w, y, z + dz * w) for (x, y, z), w in zip(TRUNK_UP, (0, .08, .32, .68, 1))]
def elephant(lit=1, glasses=False, trunk_up=None, oh=False, flap=0):
    """Nong Chang, the app's own elephant (just the head).
    trunk_up: the points of a raised trunk (from trunk_up()). flap: how far the ears are spread, for a moving picture."""
    c, c2, ear = "#8ecae6", "#5fa8d3", "#ffc8dd"
    for s in (-1, 1):
        ball((s * (1.02 + flap * .5), .12, .12), .62, c2, lit, scale=(1 + flap, .32, 1.22))
        ball((s * (1.0 + flap * .5), .0, .08), .42, ear, lit, scale=(1 + flap, .3, 1.25))
    ball((0, 0, 0), 1, c, lit, scale=(1, .92, .95))
    line([(-.06, -.05, .92), (.0, -.1, 1.12), (.14, -.05, 1.02)], .03, c2, lit)
    pts = [(0, -.82, -.08), (0, -1.05, -.5), (0, -1.02, -1.0), (.12, -.92, -1.32), (.42, -.9, -1.38), (.6, -.92, -1.16)]
    if trunk_up: line(trunk_up, .27, c, lit, radii=[1.05, 1, .92, .84, .76])
    else: line(pts, .27, c, lit, radii=[1.05, 1, .95, .86, .78, .7])
    for s in (-1, 1):
        ball((s * .44, -.83, .12), .135, "#023047", lit, scale=(1, .5, 1.15), rough=.2)
        ball((s * .44 + .05, -.9, .19), .045, "#ffffff", lit, rough=.2)
        ball((s * .66, -.62, -.22), .17, "#ffafcc", lit, scale=(1, .3, .7))
    ts = [rad(a) for a in range(215, 330, 15)]
    if oh: ball((.42, -.87, -.46), .085, "#023047", lit, scale=(1, .4, 1.25), rough=.3)        # a small round mouth: "oh!"
    else: line([(.42 + .15 * math.cos(t), -.86, -.42 + .1 * math.sin(t)) for t in ts], .028, "#023047", lit)
    if glasses:
        for s in (-1, 1):
            bpy.ops.mesh.primitive_torus_add(major_radius=.25, minor_radius=.03, major_segments=64, minor_segments=16,
                                             location=(s * .45, -.93, .13), rotation=(rad(90), 0, s * rad(24)))
            done(bpy.context.object, mat("#023047", lit, .3), lit)
        line([(-.21, -1.0, .19), (0, -1.06, .27), (.21, -1.0, .19)], .028, "#023047", lit)

def teacher(pose="teach", lit=1, step=0):
    """Nong Chang the teacher: the elephant standing up like a person, in a red jumper and round glasses.
    pose: "teach" (a pointer in one hand, an open book in the other), "cheer" (both arms up), "wave",
    "oops" (hands on his cheeks and a round mouth, for a wrong answer: surprised, not cross),
    or "write" and "erase": his trunk held up over his head with a piece of chalk or the board eraser in it.
    Those two are shown from behind in the lessons, where he stands at the chalkboard, so he also has a tail.
    (The trunk and not an arm, because it puts the chalk above the middle of him: he can then reach both ends
    of the board without stepping off the side of a phone screen.)
    step: for "write" and "erase", how far he is through one round of his movement (0 to 1). In one round he takes
    two steps and makes two strokes with the chalk (up and down) or the eraser (to and fro); his tail swings once."""
    turn = 2 * math.pi * step
    lift = {s: .2 * max(0, math.sin(turn + (0 if s == 1 else math.pi))) for s in (-1, 1)} if pose in ("write", "erase") else {-1: 0, 1: 0}
    c, nail, jumper, band = "#8ecae6", "#eef8fe", PINK, YELLOW        # red shows up on the yellow Continue button; yellow did not
    by = .1                                                             # the body stands a little behind the face
    def ring(z, r, thick, color, squash=.86):
        bpy.ops.mesh.primitive_torus_add(major_radius=r, minor_radius=thick, major_segments=64, minor_segments=16, location=(0, by, z))
        o = bpy.context.object
        o.scale = (1, squash, 1)
        done(o, mat(color, lit), lit)
    for s in (-1, 1):                                                   # legs, feet, toenails
        up = lift[s]
        tube((s * .34, by, -2.2), (s * .34, by, -2.72 + up), .26, c, lit, ends=False)
        ball((s * .36, by - .1, -2.8 + up), .31, c, lit, scale=(1.05, 1.3, .6))
        for k in (-1, 0, 1): ball((s * .36 + k * .15, by - .47 + abs(k) * .05, -2.88 + up), .075, nail, lit, scale=(1, .7, .9))
    ball((0, by, -1.66), .8, c, lit, scale=(1, .86, 1))                 # the body, which shows under the jumper
    cut(ball((0, by, -1.66), .83, jumper, lit, scale=(1, .86, 1)), (0, by, -1.2), (3, 3, 2))        # the jumper ends at its orange edge
    ball((0, by, -1.2), .62, jumper, lit, scale=(1.08, .88, .8))        # the chest
    ring(-2.2, .62, .09, band)                                          # the bottom edge of the jumper
    ring(-.9, .47, .1, "#fff8e7", .9)                                   # a collar
    def arm(s, hand, elbow=None):
        sh, h = Vector((s * .58, by, -1.08)), Vector(hand)
        if elbow:
            tube(sh, elbow, .2, jumper, lit)
            sh = Vector(elbow)
        d = (h - sh).normalized()
        tube(sh, h - d * .26, .2, jumper, lit)
        tube(h - d * .3, h - d * .18, .22, band, lit, ends=False)       # the cuff
        ball(h, .22, c, lit)
    if pose == "teach":
        hand = Vector((1.18, -.3, -1.02))
        arm(1, hand)
        d = Vector((.86, -.08, .5)).normalized()
        tube(hand - d * .28, hand + d * 1.0, .04, WOOD2, lit, rough=.4)             # the pointer
        sparkle(hand + d * 1.16, .26, lit)
        # An open book in the other hand. It rests on his hand with his thumb in the fold, the way people hold a book
        # they read from. (A shut book needs fingers to grip it, and he has none: it looked stuck to his fist.)
        hd = Vector((-1.1, -.46, -1.52))
        arm(-1, hd, (-.84, .06, -1.62))
        up, out = Vector((0, .57, .82)), Vector((0, -.82, .57))                 # up the page and out of the page: the book is tipped back 35 degrees
        fold = hd + Vector((0, -.1, .17))                                       # the bottom of the fold, just above his hand
        ball(fold + up * .1 + out * .07, .095, c, lit)                          # his thumb
        def book():
            for s in (-1, 1):
                def half(s=s):
                    block((s * .27, .03, 0), (.54, .035, .78), .012, GREEN, lit)                                        # the cover
                    block((s * .25, -.02, 0), (.48, .07, .72), .008, "#fff8e7", lit)                                    # the pages
                    for k in range(4): block((s * .25, -.058, .22 - k * .14), (.32, .008, .04), 0, "#b9ad92", lit)      # lines of writing
                group(half, turn=-s * 12)                                       # the two halves open toward the reader
            tube((0, .05, -.37), (0, .05, .37), .045, GREEN, lit)               # the spine
        group(book, fold + up * .39, 1, 8, (-35, 0))
    elif pose in ("write", "erase"):
        arm(1, (.98, 0, -1.72))
        arm(-1, (-.98, 0, -1.72))
        stroke = 2 * turn                                                   # two strokes in one round
        trunk = trunk_up(.07 * math.sin(stroke), .2 * math.cos(stroke)) if pose == "write" else trunk_up(.26 * math.sin(stroke), .05 * math.cos(stroke))
        tip = Vector(trunk[-1])
        d = (tip - Vector(trunk[-2])).normalized()
        if pose == "write": tube(tip + d * .05, tip + d * .62, .075, "#ffffff", lit, rough=.9)                # the chalk
        else:
            block(tip + Vector((0, .02, .27)), (.7, .16, .42), .035, WOOD, lit)                               # the eraser: wood, with felt underneath
            block(tip + Vector((0, -.12, .27)), (.7, .12, .42), .035, "#46566b", lit, rough=.95)
        sw = .2 * math.sin(turn)                                            # the tail swings
        line([(0, by + .6, -2.05), (.06 + sw * .45, by + .9, -2.2), (.16 + sw, by + 1.05, -2.0)], .06, c, lit, radii=[1.2, 1, .8])
        ball((.18 + sw * 1.1, by + 1.08, -1.95), .11, "#5fa8d3", lit)
    elif pose == "oops":                                                # both hands up to his cheeks
        arm(1, (.95, -.6, -.5))
        arm(-1, (-.95, -.6, -.5))
    elif pose == "cheer":
        arm(1, (1.16, -.12, -.52))
        arm(-1, (-1.16, -.12, -.52))
        for x, z, size in ((-1.75, .95, .2), (1.8, 1.0, .26), (1.5, -1.7, .16), (-1.55, -1.9, .22)): sparkle((x, -.3, z), size, lit)
    else:
        arm(1, (1.2, -.2, -.6))
        arm(-1, (-.98, 0, -1.72))
    if pose in ("write", "erase"): elephant(lit, glasses=True, trunk_up=trunk, flap=.05 * math.sin(turn * 2 + 1))
    else: elephant(lit, glasses=True, oh=pose == "oops")

# ---------- the pictures ----------
P, GROUND = {}, {}
def pic(name, center=(0, 0, 0), width=3, up=8, around=0, wide=1, ground=None):
    """ground: the height of the floor, for pictures where things stand on something; they get a soft shadow under them."""
    def wrap(make):
        P[name] = lambda: (stage(center, width, up, around, wide), make())
        GROUND[name] = ground
        return make
    return wrap

# the body
KID = ((0, 0, 1.07), 2.4)
for name, on in dict(head=["head"], body=["all"], arm=["arm"], leg=["leg"], foot=["foot"], shoulder=["shoulder"], knee=["knee"]).items():
    pic(name, *KID, up=6, ground=0)(lambda on=on: person("boy", on))
pic("back", *KID, up=6, ground=0)(lambda: person("boy", ["torso"], back=True))
FACE = ((0, 0, -.55), 3.7)
pic("face", *FACE)(lambda: face(["face"]))
for name, kw in dict(hair={}, eye={}, ear={}, nose={}, cheek={}, eyebrow={}, neck={}, mouth=dict(mouth="open"), lips=dict(mouth="lips"),
                     teeth=dict(mouth="teeth"), tongue=dict(mouth="tongue"), beard=dict(man=True)).items():
    pic(name, *FACE)(lambda name=name, kw=kw: face(["mouth" if name == "lips" else name], **kw))
HAND = ((-.22, 0, .26), 2.95)
pic("hand", *HAND)(lambda: hand(["hand"]))
pic("finger", *HAND)(lambda: hand(["index"]))
pic("thumb", *HAND)(lambda: hand(["thumb"]))
pic("nail", *HAND)(lambda: hand(["nail"]))
pic("toe", (0, -.12, .42), 2.45, up=38, around=-36, ground=0)(lambda: foot(["toe"]))

# where things are
BOX = dict(up=24, around=-24)
pic("in", (0, 0, .5), 2.3, up=34, around=-24, ground=0)(lambda: (box(open_=True), red_ball(0, 0, .5, .36)))
pic("on", (0, 0, .72), 2.2, **BOX, ground=0)(lambda: (box(), red_ball(0, 0, 1.2)))
pic("under", (0, 0, .55), 2.6, up=14, around=-24, ground=0)(lambda: (table(), red_ball(0, 0, .34, .34)))
pic("table", (0, 0, .55), 2.6, up=14, around=-24, ground=0)(table)
pic("nextTo", (.38, 0, .5), 2.6, **BOX, ground=0)(lambda: (box(), red_ball(1.02, -.1, .3)))
pic("behind", (-.2, .5, .6), 2.7, up=24, around=-14, ground=0)(lambda: (red_ball(-.42, 1.25, .44, .44), box()))
pic("inFront", (0, -.3, .5), 2.6, up=24, around=-14, ground=0)(lambda: (box(), red_ball(.05, -1.05, .32, .32)))
pic("between", (0, 0, .42), 3.1, up=22, around=-14, ground=0)(lambda: (box(-1.0, 0, .85, .8), box(1.0, 0, .85, .8), red_ball(0, -.05, .32, .32)))
pic("inside", (0, 0, .98), 2.5, up=10, around=-12, ground=0)(lambda: (house(cutaway=True), group(lambda: person("boy", ["all"]), (0, -.1, .06), .5)))
pic("outside", (.5, 0, .98), 3.55, up=10, around=-12, ground=0)(lambda: (house(), group(lambda: person("boy", ["all"]), (1.55, -.3, 0), .62)))
pic("near", (.5, 0, .98), 3.55, up=10, around=-12, ground=0)(lambda: (house(), group(lambda: person("boy"), (1.55, -.5, 0), .62), arrow((.72, -1.0, .05), (1.62, -1.0, .05), r=.05)))
pic("far", (-.08, 0, 1.3), 3.85, up=18, around=-12)(lambda: (group(house, (-1.05, 2.2, .5), .36), group(lambda: person("boy"), (.95, -1.4, 0), .68),
    dots([(-.7 + .23 * i + .22 * math.sin(i * .9), 1.75 - .36 * i, .42 - .045 * i) for i in range(9)])))
pic("here", (.22, 0, 1.1), 2.6, up=10, ground=0)(lambda: (person("boy", hand=(.72, -.12, .78)), pin(.9, -.2, .95)))
pic("there", (.15, 0, .75), 2.95, up=16, around=-8)(lambda: (group(lambda: person("boy", hand=(.95, .1, 1.45)), (-.7, -1.0, 0), .8), pin(1.25, 2.3, .55),
    dots([(.2 + .13 * i, -.75 + .37 * i, 1.22 - .12 * i) for i in range(1, 8)])))

# opposites
pic("big", (0, 0, -.2), 4.75)(lambda: (group(lambda: elephant(2), (-.45, 0, .25), 1), group(lambda: elephant(0), (1.5, -.3, -1.25), .36)))
pic("small", (0, 0, -.2), 4.75)(lambda: (group(lambda: elephant(0), (-.45, 0, .25), 1), group(lambda: elephant(2), (1.5, -.3, -1.25), .36)))
pic("long", (0, 0, 0), 2.7, up=12)(lambda: (pencil(-1.2, .3, 2.4, 2), pencil(-1.2, -.3, 1.15, 0)))
pic("short", (0, 0, 0), 2.7, up=12)(lambda: (pencil(-1.2, .3, 2.4, 0), pencil(-1.2, -.3, 1.15, 2)))
pic("clean", (0, 0, .1), 2.5, up=52, ground=0)(lambda: (plate(), sparkle((-.85, -.3, .75), .3), sparkle((.9, -.6, .1), .26), sparkle((.75, .2, .95), .16)))
def dirt():
    plate()
    for x, y, r, c in [(-.1, .05, .3, "#8d5a2b"), (.2, -.1, .22, "#7a4a1e"), (-.3, -.22, .16, "#a47148"), (.42, .28, .1, "#6a994e"), (-.55, .25, .07, "#bc4749"), (.1, .5, .06, "#6a994e"), (.6, -.35, .08, "#8d5a2b")]:
        ball((x, y, .03), r, c, 1, scale=(1, .8, .22), rough=.8)
pic("dirty", (0, 0, .1), 2.5, up=52, ground=0)(dirt)
pic("open", (-.15, 0, 1.03), 2.5, up=6, around=-16, ground=0)(lambda: door(True))
pic("closed", (0, 0, 1.03), 2.5, up=6, around=-16, ground=0)(lambda: door(False))
GLASS = ((0, 0, .75), 2.0)
pic("full", *GLASS, up=16, ground=0)(lambda: glass(1))
pic("empty", *GLASS, up=16, ground=0)(lambda: glass(0))
pic("aLittle", *GLASS, up=16, ground=0)(lambda: glass(.13))
BOOKS = dict(center=(0, 0, .25), width=3.95, up=22, around=-22)
pic("thick", **BOOKS, ground=0)(lambda: (book(-.9, 0, .62, "#d1495b", 2), book(.95, 0, .14, BLUE, 0)))
pic("thin", **BOOKS, ground=0)(lambda: (book(-.9, 0, .62, "#d1495b", 0), book(.95, 0, .14, BLUE, 2)))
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
pic("deep", (0, 0, 1.05), 3.5, up=13, around=-20, ground=0)(pit)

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
    wide = max(1, (len(names) * 1.2 + .7) / 3.2)
    pic("family-" + name, (0, 0, 1.38), 3.2, up=6, wide=wide, ground=0)(lambda names=names: row(names))
def queue(who):
    for i, kind in enumerate(["girl", "man", "boy"]):
        group(lambda: person(kind, ["all"] if who == i + 1 else []), (1.0 - i * 1.2, 0, 0), 1)
    block((2.3, .1, 1.25), (1.0, .12, 2.5), .03, "#7a4a1e", 1)
    block((2.3, .04, 1.2), (.8, .1, 2.3), .02, WOOD, 1)
    ball((2.02, -.03, 1.2), .05, "#ffd166", 1)
for i, name in enumerate(["first", "second", "last"]):
    pic(name, (.38, 0, 1.38), 3.2, up=6, wide=1.72, ground=0)(lambda i=i: queue(i + 1))

# the mascot, and pieces that tools/blender/compose.py puts together with emoji pictures
TEACHER = dict(width=4.75, up=5, around=-8, ground=-2.99)
pic("mascot-teach", (.28, 0, -.95), **TEACHER)(lambda: teacher("teach"))
pic("mascot-cheer", (0, 0, -.92), **TEACHER)(lambda: teacher("cheer"))
pic("mascot-wave", (0, 0, -.95), **TEACHER)(lambda: teacher("wave"))
pic("mascot-oops", (0, 0, -.95), **TEACHER)(lambda: teacher("oops"))
# From behind, at the chalkboard: two moving pictures, 8 pictures each ("mascot-writing.f0" to ".f7"), which
# glow.py puts side by side into one long picture (art-mascot-writing.webp); the app shows them one after the other.
# They are taller than the other mascot pictures (the trunk is up), with the floor at the same place:
# 6.2 across instead of 4.75, so the app shows them 6.2 / 4.75 = 1.305 times as big (style.css, ".teacher").
BOARD, REEL = dict(center=(0, 0, -.225), width=6.2, up=5, around=-8, ground=-2.99), 8
for pose, name in (("write", "writing"), ("erase", "erasing")):
    for k in range(REEL):
        pic(f"mascot-{name}.f{k}", **BOARD)(lambda pose=pose, k=k: group(lambda: teacher(pose, step=k / REEL), turn=180))
pic("mascot-head", (0, -.3, -.25), 3.45)(lambda: elephant(1, glasses=True))        # for the app icon

for name, make in P.items():
    if ONLY and name not in ONLY: continue
    make()
    shoot(name, GROUND[name])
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

# ---------- the jungle behind the whole app ----------
# Four pictures with nothing behind them, which style.css puts on top of each other (see ".jungle" there):
#   bg-far     far hills and tree tops, in pale misty colors. Its left side fits its right side, so it can repeat sideways.
#   bg-left    bamboo, big leaves and flowers for the bottom left corner of the screen
#   bg-right   a palm, wide leaves and flowers for the bottom right corner
#   bg-vines   leaves hanging down, for a top corner
LEAF = ["#2f9e6e", "#52b788", "#74c69d", "#3fae7c", "#8fd18a", "#b5d96a"]

def leaf(base, tip, width, color, lit=1, fold=.2, droop=.1, roll=0, long=False, rib=None, face=(0, -1, .25), rough=.5, n=12):
    """A leaf from base to tip, folded a little along its middle. long: the same width nearly all along (a banana leaf).
    roll: turns the leaf around its own middle line. rib: the color of a line along the middle."""
    base, tip = Vector(base), Vector(tip)
    d = tip - base
    length = d.length
    verts, faces, mid = [], [], []
    for i in range(n + 1):
        t = i / n
        if long: w = width / 2 * min(1, (t * 5) ** .7) * (1 - t ** 4) ** .6
        else: w = width / 2 * 2.55 * t ** .55 * (1 - t) ** .85
        z = -droop * length * t * t
        verts += [(-w, t * length, z + fold * w), (0, t * length, z), (w, t * length, z + fold * w)]
        mid.append((0, t * length * .96, z + .012))
    for i in range(n):
        a = 3 * i
        faces += [(a, a + 1, a + 4, a + 3), (a + 1, a + 2, a + 5, a + 4)]
    o = solid(verts, faces, color, lit, rough=rough, smooth=True)
    m = o.modifiers.new("thick", "SOLIDIFY")
    m.thickness, m.offset = max(.012, width * .05), 0
    y = d.normalized()
    z = Vector(face)
    z = (z - z.dot(y) * y).normalized()
    turn = Matrix((y.cross(z), y, z)).transposed().to_4x4() @ Matrix.Rotation(rad(roll), 4, "Y")
    parts = [o]
    if rib: parts.append(line(mid, max(.01, width * .045), rib, lit, radii=[1 - .7 * i / n for i in range(n + 1)]))
    for part in parts: part.matrix_world = Matrix.Translation(base) @ turn
    return o
def frond(base, ctrl, tip, color, n=9, size=.5, width=.14, stem="#3d8b5f", lit=1):
    """A palm or fern leaf: a bent stem with small leaves along both sides. It bends from base toward ctrl and ends at tip."""
    a, b, c = Vector(base), Vector(ctrl), Vector(tip)
    at = lambda u: a * (1 - u) ** 2 + b * 2 * u * (1 - u) + c * u * u
    along = lambda u: ((b - a) * (1 - u) + (c - b) * u).normalized()
    line([tuple(at(i / 10)) for i in range(11)], size * .06, stem, lit, radii=[1 - .7 * i / 10 for i in range(11)])
    for k in range(1, n + 1):
        u = .1 + .88 * k / n
        p, t = at(u), along(u)
        side = t.cross(Vector((0, -1, 0))).normalized()
        long_ = size * (1 - .7 * u ** 1.6)
        if k == n: leaf(p, p + t * long_ * 1.2, width * .8, color, lit, droop=.1)
        else:
            for sgn in (-1, 1): leaf(p, p + (side * sgn + t * .75).normalized() * long_, width, color, lit, droop=.12)
def bamboo(x, y, height, lean=.0, r=.08, color="#8fcf5f", knot="#5f9f48", leaves=3, rng=None):
    """One bamboo cane standing at (x, y), with a few thin leaves near the top."""
    rng = rng or random.Random(1)
    z, n = -.3, 0
    while z < height:
        top = min(height, z + .62)
        a, b = Vector((x + lean * z, y, z)), Vector((x + lean * top, y, top))
        tube(a, b, r, color, 1, rough=.35, ends=False)
        tube(b - Vector((0, 0, .025)), b + Vector((0, 0, .025)), r * 1.2, knot, 1, rough=.4, ends=False, sides=24)
        if top > height * .45 and n % 2 == 0:
            for k in range(leaves):
                sgn = 1 if (k + n // 2) % 2 == 0 else -1
                out = Vector((sgn * rng.uniform(.45, .7), rng.uniform(-.25, .05), rng.uniform(-.4, .2)))
                leaf(b, b + out * rng.uniform(.7, 1.0), .15, rng.choice(["#74c69d", "#8fd18a", "#52b788"]), droop=.2)
        z, n = top, n + 1
    cone((x + lean * height, y, height), (x + lean * (height + .3), y, height + .3), r * .9, 0, color, 1, rough=.35)      # the cane ends in a point
def flower(loc, size=.3, color="#fffdf2", heart="#ffc93c", petals=5, turn=0):
    """A flower that faces the camera. White with a yellow heart is dok champa, the flower of Laos."""
    x, y, z = loc
    for k in range(petals):
        a = rad(turn + 90 + 360 * k / petals)
        ball((x + math.cos(a) * size * .5, y + .02 * (k % 2), z + math.sin(a) * size * .5), size * .5, color, 1, scale=(1, .28, .62), rot=(0, -a, 0), rough=.4)
        ball((x + math.cos(a) * size * .24, y - size * .1, z + math.sin(a) * size * .24), size * .2, heart, 1, scale=(1, .3, .7), rot=(0, -a, 0), rough=.4)
    ball((x, y - size * .12, z), size * .13, heart, 1, scale=(1, .5, 1))
def bush(x, y, z, r, colors, rng, n=6):
    """A round bush or tree top: a heap of balls."""
    for k in range(n):
        a = rng.uniform(0, math.tau)
        ball((x + math.cos(a) * r * rng.uniform(.2, .7), y + rng.uniform(-.2, .2) * r, z + abs(math.sin(a)) * r * rng.uniform(.1, .6)),
             r * rng.uniform(.55, .8), rng.choice(colors), 1, rough=.8)

J = {}
def jungle(name, center, width, wide=1, pixels=1024, suns=False):
    def keep(make): J[name] = (make, center, width, wide, pixels, suns)
    return keep

@jungle("left", (2, 0, 2), 4)
def _():
    rng = random.Random(7)
    # Nothing may reach the top or the right side of this picture: those sides end in the middle of the screen.
    for x, y, h, lean, r in ((.25, .9, 3.55, .035, .095), (.66, .6, 3.2, .06, .08), (1.08, .3, 2.4, .1, .065)): bamboo(x, y, h, lean, r, rng=rng)
    # big banana leaves
    for tip, w, c, roll in (((1.75, -.3, 3.05), .78, LEAF[1], -18), ((2.75, -.4, 2.1), .7, LEAF[3], 14), ((3.45, -.5, .95), .6, LEAF[2], 24), ((.25, -.2, 2.5), .6, LEAF[0], -30)):
        leaf((.55, -.3, -.1), tip, w, c, long=True, droop=.16, roll=roll, rib="#c7ebb0", fold=.14)
    for ctrl, tip, c in (((1.9, -.7, 1.5), (2.9, -.7, 1.15), LEAF[4]), ((2.4, -.75, .9), (3.75, -.75, .35), LEAF[5]), ((1.2, -.8, 1.3), (1.55, -.8, 1.75), LEAF[2])):
        frond((1.5, -.7, -.1), ctrl, tip, c, n=9, size=.52)
    for x, r, c in ((.1, .62, LEAF[0]), (.95, .5, LEAF[3]), (1.8, .42, LEAF[0]), (2.65, .36, LEAF[1]), (3.4, .28, LEAF[3])):
        bush(x, -.35, -.22, r, [c, LEAF[1], LEAF[0]], rng)
    flower((1.25, -1.1, .62), .34)
    flower((2.25, -1.1, .3), .27, turn=30)
    flower((.42, -1.1, 1.18), .24, turn=12)

@jungle("right", (2, 0, 2), 4)
def _():
    rng = random.Random(11)
    # Nothing may reach the top or the left side of this picture.
    # a young palm in the corner
    for ctrl, tip, c in (((3.2, .2, 2.9), (1.55, .2, 2.75), LEAF[1]), ((3.55, .3, 3.2), (2.7, .3, 3.3), LEAF[0]), ((3.9, .2, 3.3), (4.3, .2, 3.4), LEAF[3]),
                         ((3.0, .1, 2.0), (1.2, .1, 1.5), LEAF[3]), ((3.6, .25, 2.6), (3.0, .25, 3.3), LEAF[2])):
        frond((3.75, .2, -.1), ctrl, tip, c, n=12, size=.82, width=.17)
    # wide leaves on stalks, like taro
    for foot, top, tip, w, c, roll in (((3.1, -.5, -.1), (2.55, -.5, 1.55), (1.75, -.6, .95), 1.0, LEAF[2], 10), ((3.4, -.4, -.1), (3.3, -.4, 2.1), (2.6, -.5, 1.4), 1.05, LEAF[1], -8),
                                       ((2.6, -.7, -.1), (1.75, -.7, .8), (.85, -.8, .5), .8, LEAF[4], 16), ((3.7, -.6, -.1), (3.85, -.6, 1.35), (3.25, -.7, .7), .9, LEAF[0], -14)):
        line([foot, ((foot[0] + top[0]) / 2 + .1, foot[1], (foot[2] + top[2]) / 2), top], .04, "#3d8b5f", 1)
        leaf(top, tip, w, c, droop=.08, roll=roll, rib="#d3f0c2", fold=.12)
    for x, r, c in ((3.9, .6, LEAF[0]), (3.1, .5, LEAF[3]), (2.3, .4, LEAF[0]), (1.5, .34, LEAF[1]), (.75, .26, LEAF[3])):
        bush(x, -.35, -.22, r, [c, LEAF[1], LEAF[0]], rng)
    flower((2.9, -1.2, .55), .34, "#ff7a93", "#ffd166", turn=20)
    flower((2.05, -1.2, .28), .26, "#ff9db0", "#ffd166")
    flower((3.6, -1.2, 1.2), .25, turn=8)
    flower((1.3, -1.2, .22), .2, turn=40)

@jungle("vines", (2, 0, 2), 4)
def _():
    rng = random.Random(5)
    # Nothing may reach the bottom or the right side of this picture.
    # big leaves that reach in from the corner
    for base, tip, w, c, roll in (((-.3, .2, 4.3), (1.9, .2, 3.25), .7, LEAF[1], 12), ((.4, .3, 4.5), (2.9, .3, 3.75), .62, LEAF[0], -10), ((-.4, .1, 3.9), (.9, .1, 2.2), .6, LEAF[3], 20)):
        leaf(base, tip, w, c, long=True, droop=.1, roll=roll, rib="#c7ebb0", fold=.14)
    # vines that hang down, with a leaf on one side, then the other
    for x, y, long_, sway, c in ((.35, -.2, 3.3, .16, LEAF[2]), (1.05, -.3, 2.3, -.12, LEAF[1]), (1.8, -.2, 1.55, .1, LEAF[4]), (2.6, -.3, .95, -.08, LEAF[2]), (3.3, -.2, .5, .05, LEAF[1])):
        n = max(3, round(long_ / .28))
        pts = [(x + sway * math.sin(k * 1.1) * (k / n), y, 4.15 - long_ * k / n) for k in range(n + 1)]
        line(pts, .028, "#3d8b5f", 1)
        for k in range(1, n + 1):
            px, py, pz = pts[k]
            sgn = 1 if k % 2 else -1
            size = rng.uniform(.3, .42) * (1 - .25 * k / n)
            leaf((px, py, pz), (px + sgn * size * .85, py - .08, pz - size * .55), size * .8, c if k % 3 else LEAF[5], droop=.1, fold=.16, roll=sgn * 10)
        if long_ > 1.4: flower((pts[-1][0], y - .25, pts[-1][2] - .12), .24, turn=rng.uniform(0, 60))

FAR_W = 14          # how wide bg-far is, in the units things are built in; everything is built three times so the sides fit together
@jungle("far", (0, 0, 2.0), 4.2, wide=FAR_W / 4.2, pixels=640, suns=True)
def _():
    rng = random.Random(3)
    def thrice(make, x):
        seed = rng.random()
        for dx in (-FAR_W, 0, FAR_W): make(x + dx, random.Random(seed))
    def spread(n, jitter):
        return [-FAR_W / 2 + FAR_W * (k + .5 + rng.uniform(-jitter, jitter)) / n for k in range(n)]
    def hill(x, rr, y, r, h, c):
        """A steep hill with a lower shoulder on each side, so no two look alike."""
        ball((x, y, 0), 1, c, 1, scale=(r, .8, h), rough=.95)
        ball((x - r * rr.uniform(.45, .7), y + .1, 0), 1, c, 1, scale=(r * rr.uniform(.5, .75), .8, h * rr.uniform(.45, .7)), rough=.95)
        ball((x + r * rr.uniform(.45, .7), y + .1, 0), 1, c, 1, scale=(r * rr.uniform(.4, .65), .8, h * rr.uniform(.3, .55)), rough=.95)
    def palm(x, rr, y, h, trunk, green):
        lean = rr.uniform(-.35, .35)
        top = Vector((x + lean, y, h))
        line([(x, y, 0), (x + lean * .25, y, h * .5), tuple(top)], .06, trunk, 1, radii=[1.2, 1, .8], rough=.8)
        for k in range(7):
            a = rad(-50 + 280 * k / 6 + rr.uniform(-10, 10))
            long_ = rr.uniform(.6, .85)
            leaf(top, top + Vector((math.cos(a), -.05, math.sin(a) * .8 + .1)) * long_, long_ * .3, green, long=True, droop=.3, fold=.2, rough=.8)
    def tree(x, rr, y, h, trunk, greens):
        tube((x, y, 0), (x + rr.uniform(-.1, .1), y, h), .09, trunk, 1, rough=.8, ends=False)
        bush(x, y, h, rr.uniform(.6, .8), greens, rr, n=5)
    def tuft(x, rr, y, greens):
        for k in range(rr.randint(3, 5)):
            a = rad(rr.uniform(35, 145))
            long_ = rr.uniform(.3, .55)
            leaf((x, y, .22), (x + math.cos(a) * long_, y - .05, .22 + math.sin(a) * long_), long_ * .32, rr.choice(greens), droop=.15, rough=.7)
    # the farthest: tall steep hills, as around Vang Vieng, almost lost in the mist
    for x in spread(8, .35):
        r, h, c = rng.uniform(.8, 1.3), rng.uniform(2.0, 3.3), rng.choice(["#cfe6e6", "#c6e0e2"])
        thrice(lambda x, rr, r=r, h=h, c=c: hill(x, rr, 9, r, h, c), x)
    for x in spread(6, .3):
        r, h = rng.uniform(1.8, 2.6), rng.uniform(1.4, 2.0)
        thrice(lambda x, rr, r=r, h=h: hill(x, rr, 7.5, r, h, "#b9dccb"), x)
    for x in spread(5, .4):
        h = rng.uniform(1.7, 2.2)
        thrice(lambda x, rr, h=h: tree(x, rr, 6, h, "#b7c7b0", ["#a9d8bb", "#b4dcc0"]), x)
    # two rows of tree tops, greener as they come nearer, with palms standing between them
    for x in spread(15, .4):
        r, z = rng.uniform(.6, .9), rng.uniform(.7, 1.05)
        thrice(lambda x, rr, r=r, z=z: bush(x, 5, z, r, ["#a3d5b6", "#99cfae", "#aedabb"], rr, n=5), x)
    for x in spread(6, .4):
        h = rng.uniform(1.8, 2.5)
        thrice(lambda x, rr, h=h: palm(x, rr, 4, h, "#a9bfa6", "#83c79f"), x)
    for x in spread(17, .4):
        r, z = rng.uniform(.5, .75), rng.uniform(.28, .5)
        thrice(lambda x, rr, r=r, z=z: bush(x, 3, z, r, ["#86cba3", "#7bc49b", "#90d0a6"], rr, n=5), x)
    # in front: grass, and a few flowers
    for x in spread(30, .45):
        thrice(lambda x, rr: tuft(x, rr, 1.6, ["#63ba8a", "#58b182", "#74c598"]), x)
    for x in spread(9, .45):
        c = rng.choice(["#fffdf2", "#fffdf2", "#ff9db0"])
        thrice(lambda x, rr, c=c: flower((x, 1.3, rr.uniform(.4, .6)), .2, c, "#ffd166", turn=rr.uniform(0, 70)), x)
    block((0, 6, -.4), (FAR_W * 3, 9.4, 1.4), 0, "#72c096", 1, rough=.9)          # the ground, so nothing shows through at the bottom

def shoot_jungle(name):
    make, center, width, wide, pixels, suns = J[name]
    stage(center, width, up=4, wide=wide)
    s = bpy.context.scene
    s.render.resolution_x, s.render.resolution_y = round(pixels * wide * SIZE / 1024), round(pixels * SIZE / 1024)
    if suns:
        # light that is the same everywhere, so the left side of the picture is lit like the right side
        for o in list(s.objects):
            if o.type == "LIGHT": bpy.data.objects.remove(o)
        for name_, power, color, turn in (("key", 2.1, (1, .96, .9), (rad(50), 0, rad(-28))), ("fill", .7, (1, .86, .94), (rad(70), 0, rad(40)))):
            d = bpy.data.lights.new(name_, "SUN")
            d.energy, d.color, d.angle = power, color, rad(20)
            o = bpy.data.objects.new(name_, d)
            s.collection.objects.link(o)
            o.rotation_euler = turn
        try: s.eevee.use_overscan, s.eevee.overscan_size = True, 10
        except Exception: pass
    make()
    s.render.filepath = os.path.join(OUT, "bg-" + name + ".png")
    bpy.ops.render.render(write_still=True)
    print("made jungle", name, flush=True)
for name in J:
    if ONLY and "bg-" + name not in ONLY: continue
    shoot_jungle(name)
