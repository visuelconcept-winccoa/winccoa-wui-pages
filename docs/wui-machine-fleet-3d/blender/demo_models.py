# SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
# SPDX-License-Identifier: AGPL-3.0-only
#
# The models of the demonstration atelier (furnaces, positioner, lathe, mill, saw, broaching machine,
# penetrant-test table) — see ../BLENDER-MODELS.md § 8. Sizes follow the procedural models they
# replace, so the demo layout stays as it is. Runs inside Blender, with example_models.py and
# glbpack.py beside it:
#   p = r"<repo>/docs/wui-machine-fleet-3d/blender/demo_models.py"
#   ns = {"__file__": p}; exec(open(p, encoding="utf-8").read(), ns)
#   print(ns["build_all"]())                      # builds the scene MF_Demo
#   print(ns["export_all"](r"<repo>/docs/wui-machine-fleet-3d/blender/models/demo"))
import os

HERE = os.path.dirname(os.path.abspath(__file__))
exec(open(os.path.join(HERE, "example_models.py"), encoding="utf-8").read(), globals())

SCENE = "MF_Demo"
N = 192  # one run cycle: 8 s at 24 fps; every animation of a model starts and ends on the same pose

# mf-accent's colour per model: the colour of the procedural model it replaces (a machine with a
# colour of its own recolours it).
ACCENTS = {
    "four-600": 0xC64D3A, "four-300": 0xC64D3A, "positionneur": 0x3B82F6, "tour-l": 0x2F6E4F,
    "fraiseuse": 0x4B5563, "scie": 0xF59E0B, "brocheuse": 0x334155, "ressuage": 0x0EA5E9,
}


def demo_materials():
    M = materials()
    M.update({
        "penetrant": mat("mf-penetrant", 0xD62839, 0.15, 0.0),
        "water": mat("mf-water", 0x5AA9E6, 0.08, 0.0),
        "developer": mat("mf-developer", 0xF2F2F2, 0.9, 0.0),
        "uv": mat("mf-uv", 0x7C3AED, 0.3, 0.0, 4.0),
        "grid": mat("mf-grid", 0x6B7280, 0.6, 0.6),
    })
    return M


def linear(obj):
    for fc in _fcurves(obj.animation_data.action):
        for k in fc.keyframe_points:
            k.interpolation = "LINEAR"


def spin(obj, index, turns):
    """`turns` whole turns over the cycle, at a constant speed (8 keys a turn)."""
    steps = turns * 8
    for k in range(steps + 1):
        obj.rotation_euler[index] = 2 * math.pi * turns * k / steps
        obj.keyframe_insert("rotation_euler", index=index, frame=1 + k * (N - 1) / steps)
    linear(obj)


def clip(obj, name, path, frames, index=None):
    """Another animation of `obj`, in the clip `name`: its own action, stashed in an NLA track (what the exporter
    takes besides the active action), the active action and the pose left as they were."""
    ad = obj.animation_data_create()
    action, slot = ad.action, ad.action_slot
    pose = getattr(obj, path).copy()
    ad.action = None
    keys(obj, path, frames, index)
    ad.action.name = f"{name}.{obj.name}"
    track = ad.nla_tracks.new()
    track.name = ad.action.name
    track.strips.new(ad.action.name, int(ad.action.frame_range[0]), ad.action)
    track.mute = True
    ad.action = action
    if action:
        ad.action_slot = slot
    setattr(obj, path, pose)


def cabinet(s, M, x, y, rot90=False, h=2.0):
    """Control cabinet facing the front (−Y) with its screen and button; returns its LED position."""
    w, d = (1.2, 0.6) if not rot90 else (0.6, 1.2)
    s.box((w, d, h), (x, y, h / 2), M["dark"], 0.03)
    s.box((0.55, 0.03, 0.36), (x, y - d / 2 - 0.02, h * 0.72), M["screen"], 0)
    s.box((0.1, 0.08, 0.1), (x + 0.3, y - d / 2 - 0.03, h * 0.52), M["safety"], 0.01)
    return signal_tower(s, M, x - w / 2 + 0.15, y + d / 2 - 0.15, h, 0.7)


# ---------------------------------------------------------------- four (600 T / 300 T)
def build_four(M, name, w, d, h):
    c = collection("MF_" + name)
    root = empty("mf-" + name, c)
    s = Part("mf-" + name)
    s.box((w + 2, d + 2, 0.4), (0, 0, 0.2), M["base"], 0.05)
    s.box((w, d, h), (0, 0, 0.4 + h / 2), M["accent"], 0.08)
    for f in (0.25, 0.75):
        s.box((w + 0.14, d + 0.14, 0.25), (0, 0, 0.4 + h * f), M["dark"], 0.03)
    for x in (-w / 2, w / 2):
        for y in (-d / 2, d / 2):
            s.box((0.32, 0.32, h + 0.06), (x, y, 0.4 + h / 2), M["dark"], 0.03)
    s.box((w * 0.7, d * 0.55, 0.5), (-w * 0.08, d * 0.12, 0.4 + h + 0.25), M["dark"], 0.05)
    for k in range(4):  # side vents
        s.box((0.06, 1.2, 0.12), (w / 2 + 0.03, d * 0.2, 0.4 + h * 0.3 + k * 0.22), M["dark"], 0)
    # chimney
    cx, cy, top = w / 3, d * 0.15, 0.4 + h
    s.cyl(0.95, 0.25, (cx, cy, top + 0.12), M["dark"], seg=20)
    s.cyl(0.62, 8.0, (cx, cy, top + 4.0), M["dark"], r2=0.52, seg=20)
    s.cyl(0.95, 0.6, (cx, cy, top + 8.3), M["dark"], r2=0.1, seg=20)
    # door opening, guillotine rails, top beam, hoist motor
    z0, dh = 0.4 + h * 0.45, h * 0.8
    s.box((w * 0.72, 0.2, h * 0.84), (0, -d / 2 - 0.1, z0), M["dark"], 0.03)
    s.box((w * 0.62, 0.05, h * 0.7), (0, -d / 2 - 0.22, z0), M["glow"], 0)
    for x in (-w * 0.37, w * 0.37):
        s.box((0.26, 0.32, h * 1.72), (x, -d / 2 - 0.36, 0.4 + h * 0.86), M["dark"], 0.02)
    s.box((w * 0.8, 0.42, 0.42), (0, -d / 2 - 0.36, 0.4 + h * 1.72), M["dark"], 0.03)
    s.cyl(0.3, 0.9, (w * 0.16, -d / 2 - 0.36, 0.4 + h * 1.72 + 0.5), M["metal"], axis="X", seg=16)
    s.box((0.55, 0.45, 0.45), (w * 0.16 - 0.7, -d / 2 - 0.36, 0.4 + h * 1.72 + 0.5), M["dark"], 0.03)
    # control cabinet, its pipe to the furnace, signal tower
    led = cabinet(s, M, -w / 2 - 1.7, -d / 4)
    s.cyl(0.1, 1.0, (-w / 2 - 0.6, -d / 4 + 0.2, 0.55), M["metal"], axis="X", seg=10, bevel=0)
    s.obj(c, root)
    empty("mf-led", c, led, root)
    # guillotine door (animated): open, load, close, heat
    door = empty("mf-door", c, (0, -d / 2 - 0.46, z0), root)
    p = Part("mf-door-" + name)
    p.box((w * 0.68, 0.3, h * 0.8), (0, 0, 0), M["metal"], 0.05)
    for z in (-0.3, 0.0, 0.3):
        p.box((w * 0.66, 0.06, 0.14), (0, -0.17, z * h), M["dark"], 0.01)
    p.cyl(0.35, 0.05, (0, -0.19, h * 0.12), M["glow"], axis="Y", seg=20, bevel=0)
    p.cyl(0.46, 0.06, (0, -0.17, h * 0.12), M["dark"], axis="Y", seg=20, bevel=0.01)
    p.obj(c, door)
    keys(door, "location", [(1, z0), (24, z0), (48, z0 + dh), (120, z0 + dh), (144, z0), (N, z0)], index=2)
    # the other animations, given to states in the edit panel: the door left open (played once), and an alarm —
    # the beacon on the top beam turns, the door knocks at the floor
    clip(door, "door-open", "location", [(1, z0), (48, z0 + dh)], index=2)
    clip(door, "alarm", "location", [(1, z0), (6, z0 + dh * 0.06), (12, z0), (48, z0)], index=2)
    beacon = empty("mf-beacon", c, (-w * 0.3, -d / 2 - 0.36, 0.4 + h * 1.72 + 0.21), root)
    b = Part("mf-beacon-" + name)
    b.cyl(0.34, 0.12, (0, 0, 0.06), M["dark"], seg=16, bevel=0)
    b.cyl(0.26, 0.4, (0, 0, 0.32), M["safety"], seg=16, bevel=0)
    b.box((0.5, 0.3, 0.34), (0.2, 0, 0.32), M["glow"], 0.02)
    b.obj(c, beacon)
    clip(beacon, "alarm", "rotation_euler", [(1 + k * 6, math.pi / 4 * k) for k in range(9)], index=2)
    return c


# ---------------------------------------------------------------- positionneur
def build_positionneur(M):
    c = collection("MF_positionneur")
    root = empty("mf-positionneur", c)
    s = Part("mf-positionneur")
    ax = 2.4  # height of the rotation axis
    s.box((4.6, 3.2, 0.3), (0, 0, 0.15), M["base"], 0.04)
    s.box((0.9, 1.3, ax + 0.6), (-1.9, 0, 0.3 + (ax + 0.3) / 2), M["accent"], 0.05)   # headstock
    s.box((0.7, 1.1, ax + 0.2), (1.9, 0, 0.3 + (ax - 0.1) / 2), M["accent"], 0.05)    # tailstock
    s.box((0.8, 0.9, 0.7), (-1.9, 0.55, ax + 0.75), M["dark"], 0.03)                    # motor
    s.cyl(0.25, 0.6, (-1.9, 0.55, ax + 1.3), M["dark"], seg=14)
    for x in (-1.45, 1.55):
        s.cyl(0.32, 0.3, (x, 0, ax), M["metal"], axis="X", seg=20)
    # welding torch on its boom, and the arc
    s.box((0.25, 0.25, 3.4), (0.3, 1.5, 0.3 + 1.7), M["dark"], 0.02)
    s.box((0.2, 1.7, 0.2), (0.3, 0.7, 3.5), M["dark"], 0.02)
    s.cyl(0.07, 0.6, (0.3, -0.1, 3.15), M["metal"], r2=0.03, seg=10, bevel=0)
    s.cyl(0.06, 0.06, (0.3, -0.1, 2.88), M["glow"], seg=10, bevel=0)
    # yellow guard rail at the front
    for x in (-2.2, 0, 2.2):
        s.box((0.08, 0.08, 1.1), (x, -1.6, 0.85), M["safety"], 0.01)
    s.box((4.5, 0.08, 0.08), (0, -1.6, 1.38), M["safety"], 0.01)
    led = cabinet(s, M, 2.9, 1.0, h=1.7)
    s.obj(c, root)
    empty("mf-led", c, led, root)
    # rotating faceplates and the welded frame between them (animated)
    rot = empty("mf-rotor", c, (0, 0, ax), root)
    p = Part("mf-rotor")
    for x in (-1.2, 1.3):
        p.cyl(0.85, 0.12, (x, 0, 0), M["metal"], axis="X", seg=28)
    for y in (-0.42, 0.42):
        for z in (-0.42, 0.42):
            p.box((2.4, 0.14, 0.14), (0.05, y, z), M["part"], 0.01)
    for x in (-0.6, 0.05, 0.7):
        p.box((0.12, 0.98, 0.12), (x, -0.42, 0), M["part"], 0.01)
        p.box((0.12, 0.12, 0.98), (x, 0.42, 0), M["part"], 0.01)
    p.obj(c, rot)
    spin(rot, 0, 1)
    return c


# ---------------------------------------------------------------- tour (CNC lathe, L)
def build_tour(M):
    c = collection("MF_tour-l")
    root = empty("mf-tour-l", c)
    s = Part("mf-tour-l")
    L, top = 12.0, 1.5
    s.box((L + 1, 3.0, 0.5), (0, 0, 0.25), M["base"], 0.04)
    s.box((L, 1.8, 1.0), (0, 0, 1.0), M["accent"], 0.06)
    for y in (-0.5, 0.5):
        s.box((L - 0.4, 0.14, 0.08), (0, y, top + 0.04), M["metal"], 0.01)
    s.box((L - 1.0, 0.9, 0.15), (0.3, -1.05, 0.62), M["dark"], 0.02)              # chip tray
    s.box((2.4, 2.0, 1.9), (-L / 2 + 1.2, 0, top + 0.95), M["accent"], 0.06)      # headstock
    s.box((1.8, 1.2, 0.6), (-L / 2 + 1.2, 0.4, top + 2.2), M["dark"], 0.04)       # motor cover
    s.box((1.4, 1.4, 1.2), (L / 2 - 1.0, 0, top + 0.6), M["dark"], 0.04)          # tailstock
    s.cyl(0.18, 0.9, (L / 2 - 1.95, 0, 2.4), M["metal"], axis="X", seg=14)        # quill
    s.box((L - 1.5, 0.08, 1.4), (0.5, 0.98, top + 0.7), M["dark"], 0.01)          # rear guard
    s.box((2.0, 1.1, 0.7), (1.5, 1.6, 0.35), M["dark"], 0.03)                     # coolant tank
    # control panel on its pedestal, at the right front
    s.box((0.2, 0.2, 1.3), (L / 2 + 0.2, -1.4, 0.65), M["dark"], 0.01)
    s.box((1.0, 0.3, 1.0), (L / 2 + 0.2, -1.4, 1.75), M["dark"], 0.03)
    s.box((0.6, 0.03, 0.4), (L / 2 + 0.2, -1.56, 1.9), M["screen"], 0)
    led = signal_tower(s, M, -L / 2 + 0.3, 0.7, top + 1.9, 0.7)
    s.obj(c, root)
    empty("mf-led", c, led, root)
    # spindle: chuck, jaws, bar (animated, turning)
    sp = empty("mf-spindle", c, (-L / 2 + 2.4, 0, 2.4), root)
    p = Part("mf-spindle")
    p.cyl(0.6, 0.5, (0.25, 0, 0), M["metal"], axis="X", seg=24)
    for a in range(3):
        t = a * 2 * math.pi / 3
        p.box((0.3, 0.16, 0.3), (0.55, 0.38 * math.cos(t), 0.38 * math.sin(t)), M["dark"], 0.01)
    p.cyl(0.2, 6.2, (3.6, 0, 0), M["metal"], axis="X", seg=14)
    p.cyl(0.26, 1.2, (1.6, 0, 0), M["metal"], axis="X", seg=14)
    p.obj(c, sp)
    spin(sp, 0, 12)
    # carriage with its turret (animated, along the bed)
    ca = empty("mf-carriage", c, (0, 0, top), root)
    q = Part("mf-carriage")
    q.box((1.6, 2.0, 0.35), (0, 0, 0.18), M["dark"], 0.03)
    q.box((1.0, 1.3, 0.3), (0, -0.2, 0.5), M["accent"], 0.03)
    q.cyl(0.42, 0.3, (0, -0.45, 0.82), M["metal"], seg=8)
    q.box((0.12, 0.5, 0.12), (0, -0.25, 0.9), M["dark"], 0.01)
    q.obj(c, ca)
    keys(ca, "location", [(1, -1.2), (100, 3.2), (150, 3.2), (N, -1.2)], index=0)
    return c


# ---------------------------------------------------------------- fraiseuse (vertical mill)
def build_fraiseuse(M):
    c = collection("MF_fraiseuse")
    root = empty("mf-fraiseuse", c)
    s = Part("mf-fraiseuse")
    s.box((5.0, 4.0, 0.4), (0, 0, 0.2), M["base"], 0.04)
    s.box((1.8, 1.4, 4.6), (0, 1.2, 2.7), M["accent"], 0.06)                      # column
    s.box((2.2, 2.0, 0.9), (0, -0.4, 0.85), M["accent"], 0.05)                    # knee
    s.box((1.6, 1.6, 0.3), (0, -0.4, 1.45), M["dark"], 0.03)                      # saddle
    s.box((1.0, 2.4, 0.9), (0, 0.3, 4.6), M["accent"], 0.05)                      # overarm
    s.box((1.0, 1.0, 1.3), (0, -0.55, 3.75), M["accent"], 0.05)                   # head
    s.cyl(0.35, 0.8, (0, 0.6, 5.45), M["dark"], seg=18)                           # motor
    s.box((4.6, 0.06, 1.2), (0, -2.0, 1.0), M["metal"], 0.01)                     # splash guard
    s.box((0.12, 0.12, 2.0), (2.1, -1.2, 1.4), M["dark"], 0.01)                   # pendant arm
    s.box((0.9, 0.3, 0.8), (2.1, -1.35, 2.6), M["dark"], 0.03)
    s.box((0.55, 0.03, 0.36), (2.1, -1.51, 2.7), M["screen"], 0)
    led = signal_tower(s, M, -0.6, 1.6, 5.0, 0.7)
    s.obj(c, root)
    empty("mf-led", c, led, root)
    # table with its vise and the part (animated, along X)
    tb = empty("mf-table", c, (0, -0.4, 1.75), root)
    p = Part("mf-table")
    p.box((3.8, 1.2, 0.3), (0, 0, 0), M["metal"], 0.02)
    for y in (-0.3, 0.0, 0.3):
        p.box((3.7, 0.06, 0.02), (0, y, 0.16), M["dark"], 0)
    p.box((0.9, 0.7, 0.35), (0, 0, 0.32), M["dark"], 0.02)
    p.box((0.6, 0.45, 0.25), (0, 0, 0.62), M["part"], 0.02)
    p.obj(c, tb)
    keys(tb, "location", [(1, -0.8), (80, 0.8), (100, 0.8), (180, -0.8), (N, -0.8)], index=0)
    # spindle and cutter (animated, turning)
    sp = empty("mf-spindle", c, (0, -0.55, 2.95), root)
    q = Part("mf-spindle")
    q.cyl(0.22, 0.4, (0, 0, 0.1), M["metal"], seg=16)
    q.cyl(0.09, 0.45, (0, 0, -0.3), M["dark"], seg=10, bevel=0)
    q.box((0.24, 0.05, 0.3), (0, 0, -0.32), M["metal"], 0)
    q.obj(c, sp)
    spin(sp, 2, 16)
    return c


# ---------------------------------------------------------------- scie (horizontal band saw)
def build_scie(M):
    c = collection("MF_scie")
    root = empty("mf-scie", c)
    s = Part("mf-scie")
    s.box((4.4, 2.4, 0.3), (0.5, 0, 0.15), M["base"], 0.04)
    s.box((2.8, 1.8, 0.8), (0.6, 0, 0.7), M["dark"], 0.04)                        # stand
    s.box((2.8, 1.0, 0.12), (0.6, -0.1, 1.16), M["metal"], 0.02)                  # table
    s.box((0.2, 0.25, 0.45), (0.0, 0.25, 1.45), M["dark"], 0.02)                  # vise jaws
    s.box((0.2, 0.25, 0.45), (0.0, -0.45, 1.45), M["dark"], 0.02)
    s.cyl(0.15, 4.6, (-1.4, -0.1, 1.37), M["part"], axis="X", seg=14)             # bar stock
    # infeed roller conveyor
    s.box((2.4, 0.08, 0.12), (-2.6, 0.28, 1.1), M["dark"], 0.01)
    s.box((2.4, 0.08, 0.12), (-2.6, -0.48, 1.1), M["dark"], 0.01)
    for x in (-3.5, -2.9, -2.3, -1.7):
        s.cyl(0.09, 0.7, (x, -0.1, 1.13), M["metal"], axis="Y", seg=12, bevel=0)
    for x in (-3.6, -1.6):
        for y in (0.28, -0.48):
            s.box((0.08, 0.08, 1.05), (x, y, 0.55), M["dark"], 0.01)
    # hinge pillar at the rear, coolant tank, control box
    s.box((0.5, 0.4, 1.0), (0.6, 0.85, 1.6), M["dark"], 0.03)
    s.box((1.4, 0.6, 0.5), (1.3, 0.85, 0.55), M["dark"], 0.02)
    s.box((0.6, 0.4, 0.8), (2.3, -0.9, 1.4), M["dark"], 0.03)
    s.box((0.4, 0.03, 0.3), (2.3, -1.11, 1.5), M["screen"], 0)
    led = signal_tower(s, M, 2.45, -0.8, 1.8, 0.6)
    s.obj(c, root)
    empty("mf-led", c, led, root)
    # saw bow, hinged at the rear (animated: comes down through the bar, goes back up)
    bow = empty("mf-bow", c, (0.6, 0.85, 2.0), root)
    p = Part("mf-bow")
    p.box((3.4, 0.4, 0.5), (0, -0.85, 0.35), M["accent"], 0.05)
    for x in (-1.55, 1.55):
        p.cyl(0.55, 0.4, (x, -0.85, 0.1), M["accent"], axis="Y", seg=24)
    p.box((3.1, 0.03, 0.14), (0, -0.85, -0.42), M["metal"], 0)                    # blade
    p.box((0.3, 0.3, 0.9), (1.55, -0.85, -0.15), M["dark"], 0.02)                 # blade guides
    p.box((0.3, 0.3, 0.9), (-0.9, -0.85, -0.15), M["dark"], 0.02)
    p.cyl(0.25, 0.5, (1.9, -0.4, 0.4), M["dark"], axis="Y", seg=14)               # motor
    p.obj(c, bow)
    up, down = -0.45, 0.05
    keys(bow, "rotation_euler", [(1, up), (20, up), (150, down), (166, down), (N, up)], index=0)
    return c


# ---------------------------------------------------------------- brocheuse (vertical broaching)
def build_brocheuse(M):
    c = collection("MF_brocheuse")
    root = empty("mf-brocheuse", c)
    s = Part("mf-brocheuse")
    s.box((3.6, 3.4, 0.5), (0, 0, 0.25), M["base"], 0.04)
    s.box((2.0, 1.6, 7.0), (0, 0.6, 4.0), M["accent"], 0.08)                      # column
    s.box((1.6, 1.0, 0.9), (0, -0.8, 0.95), M["dark"], 0.04)                      # pedestal
    s.box((2.4, 1.4, 0.4), (0, -0.8, 1.6), M["dark"], 0.03)                       # table
    s.box((0.7, 0.7, 0.35), (0, -0.8, 1.98), M["metal"], 0.02)                    # fixture
    for x in (-0.55, 0.55):
        s.box((0.12, 0.12, 4.6), (x, -0.25, 4.1), M["metal"], 0.01)               # ram guides
    # hydraulic power unit and its pipes
    s.box((1.3, 1.1, 1.3), (2.3, 0.6, 1.15), M["dark"], 0.04)
    s.cyl(0.3, 0.6, (2.3, 0.6, 2.1), M["metal"], seg=14)
    s.cyl(0.06, 5.2, (1.12, 1.0, 4.4), M["metal"], seg=8, bevel=0)
    # top platform with yellow railing, ladder at the back
    s.box((2.6, 2.2, 0.1), (0, 0.6, 7.55), M["grid"], 0.01)
    for x in (-1.25, 1.25):
        for y in (-0.45, 1.65):
            s.box((0.06, 0.06, 1.0), (x, y, 8.1), M["safety"], 0.005)
        s.box((0.06, 2.1, 0.06), (x, 0.6, 8.6), M["safety"], 0.005)
    s.box((2.5, 0.06, 0.06), (0, -0.45, 8.6), M["safety"], 0.005)
    for x in (-0.3, 0.3):
        s.box((0.06, 0.06, 7.1), (x, 1.5, 4.0), M["safety"], 0.005)
    for z in range(1, 14):
        s.box((0.6, 0.05, 0.05), (0, 1.5, 0.5 * z + 0.4), M["safety"], 0)
    led = cabinet(s, M, -2.0, -1.2, h=1.6)
    s.obj(c, root)
    empty("mf-led", c, led, root)
    # ram and broach (animated: the stroke down, back up)
    ram = empty("mf-ram", c, (0, -0.25, 5.2), root)
    p = Part("mf-ram")
    p.box((0.9, 0.5, 3.0), (0, 0, 0), M["metal"], 0.03)
    p.box((1.3, 0.6, 0.3), (0, 0, -1.6), M["dark"], 0.02)
    p.cyl(0.08, 1.4, (0, -0.55, -2.4), M["dark"], seg=10, bevel=0)
    p.box((0.3, 0.6, 0.2), (0, -0.3, -1.75), M["dark"], 0.01)
    p.obj(c, ram)
    keys(ram, "location", [(1, 5.2), (30, 5.2), (100, 4.1), (116, 4.1), (170, 5.2), (N, 5.2)], index=2)
    return c


# ---------------------------------------------------------------- ressuage (penetrant-test line)
def build_ressuage(M):
    c = collection("MF_ressuage")
    root = empty("mf-ressuage", c)
    s = Part("mf-ressuage")
    s.box((6.6, 3.2, 0.2), (0, 0, 0.1), M["base"], 0.03)
    xs = (-2.0, 0.0, 2.0)
    for x, liquid in zip(xs, ("penetrant", "water", "developer")):
        s.box((1.8, 2.2, 0.9), (x, 0, 0.65), M["metal"], 0.03)
        s.box((1.6, 2.0, 0.02), (x, 0, 1.11), M[liquid], 0)  # the tank is solid: the liquid on its top
    s.box((6.1, 0.12, 0.12), (0, -1.16, 1.16), M["accent"], 0.01)                 # rim
    s.box((6.1, 0.12, 0.12), (0, 1.16, 1.16), M["accent"], 0.01)
    # hoist: two portal frames and a beam along the line
    for x in (-3.15, 3.15):
        for y in (-1.4, 1.4):
            s.box((0.18, 0.18, 3.3), (x, y, 1.85), M["accent"], 0.02)
        s.box((0.18, 3.0, 0.22), (x, 0, 3.5), M["accent"], 0.02)
    s.box((6.5, 0.24, 0.3), (0, 0, 3.4), M["dark"], 0.02)
    # UV lamp over the developer tank, control box at the end
    s.box((1.6, 0.5, 0.12), (2.0, 0.9, 2.9), M["dark"], 0.01)
    s.box((1.4, 0.3, 0.02), (2.0, 0.9, 2.83), M["uv"], 0)
    s.box((0.08, 0.08, 0.6), (2.0, 1.1, 3.2), M["dark"], 0.005)
    led = cabinet(s, M, -3.7, -0.6, rot90=True, h=1.6)
    s.obj(c, root)
    empty("mf-led", c, led, root)
    # trolley along the beam, its cable and the basket (animated: dip in each tank in turn)
    tr = empty("mf-trolley", c, (xs[0], 0, 3.15), root)
    p = Part("mf-trolley")
    p.box((0.6, 0.5, 0.3), (0, 0, 0), M["dark"], 0.02)
    p.obj(c, tr)
    cb = empty("mf-cable", c, (0, 0, -0.15), tr)
    q = Part("mf-cable")
    q.cyl(0.025, 1.0, (0, 0, -0.5), M["dark"], seg=6, bevel=0)
    q.obj(c, cb)
    bk = empty("mf-basket", c, (0, 0, -1.2), tr)
    b = Part("mf-basket")
    b.box((1.0, 1.2, 0.04), (0, 0, -0.25), M["grid"], 0)
    for x in (-0.5, 0.5):
        b.box((0.04, 1.2, 0.5), (x, 0, 0), M["grid"], 0)
    for y in (-0.6, 0.6):
        b.box((1.0, 0.04, 0.5), (0, y, 0), M["grid"], 0)
    b.box((0.04, 1.2, 0.04), (0, 0, 0.25), M["grid"], 0)
    b.box((0.4, 0.3, 0.2), (0, 0, -0.13), M["part"], 0.01)
    b.obj(c, bk)
    hi, lo = -1.2, -2.5
    z_keys = [(1, hi), (12, lo), (40, lo), (52, hi), (68, hi), (80, lo), (108, lo), (120, hi),
              (136, hi), (148, lo), (168, lo), (176, hi), (N, hi)]
    keys(tr, "location", [(1, xs[0]), (52, xs[0]), (68, xs[1]), (120, xs[1]), (136, xs[2]),
                          (176, xs[2]), (N, xs[0])], index=0)
    keys(bk, "location", z_keys, index=2)
    # the cable reaches the basket's top (0.25 above its centre)
    keys(cb, "scale", [(f, -z - 0.15 - 0.25) for f, z in z_keys], index=2)
    for o in (tr, bk, cb):
        linear(o)
    return c


BUILDERS = [
    ("four-600", lambda M: build_four(M, "four-600", 14, 10, 6)),
    ("four-300", lambda M: build_four(M, "four-300", 9, 7, 5)),
    ("positionneur", build_positionneur),
    ("tour-l", build_tour),
    ("fraiseuse", build_fraiseuse),
    ("scie", build_scie),
    ("brocheuse", build_brocheuse),
    ("ressuage", build_ressuage),
]


def build_all():
    sc = setup_scene()
    sc.frame_start, sc.frame_end = 1, N
    M = demo_materials()
    out, x = [], 0.0
    for name, build in BUILDERS:
        col = build(M)
        roots = [o for o in col.objects if o.parent is None]
        for o in roots:
            o.location.x = x
        x += 20
        tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in col.objects if o.type == "MESH")
        out.append(f"{col.name}: {tris} triangles")
    return "\n".join(out)


def export_all(out_dir, only=None):
    """Export each model alone (its root at the origin, mf-accent in its colour), then glbpack it (`only`: these names)."""
    ns = {}
    exec(open(os.path.join(HERE, "glbpack.py"), encoding="utf-8").read(), ns)
    os.makedirs(out_dir, exist_ok=True)
    accent = bpy.data.materials["mf-accent"]
    bsdf = next(n for n in accent.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    out = []
    for name, _ in BUILDERS:
        if only and name not in only:
            continue
        col = bpy.data.collections["MF_" + name]
        # the active actions are the run cycle
        for o in col.objects:
            if o.animation_data and o.animation_data.action:
                o.animation_data.action.name = f"mf-run.{o.name}"
        root = next(o for o in col.objects if o.parent is None)
        led = next(o for o in col.objects if o.name.startswith("mf-led"))
        # one mf-led per file: the others step aside during this export
        for o in bpy.data.objects:
            if o.name == "mf-led" and o is not led:
                o.name = "mf-led-aside"
        led.name = "mf-led"
        x = root.location.x
        root.location.x = 0
        bsdf.inputs["Base Color"].default_value = (*srgb(ACCENTS[name]), 1)
        # the exporter also takes what is selected in the file's other scenes
        for sc in bpy.data.scenes:
            for vl in sc.view_layers:
                for o in sc.objects:
                    o.select_set(False, view_layer=vl)
        for o in col.all_objects:
            o.select_set(True)
        raw = os.path.join(out_dir, name + "-raw.glb")
        bpy.ops.export_scene.gltf(filepath=raw, export_format="GLB", use_selection=True, export_apply=True,
                                  export_yup=True, export_animations=True, export_cameras=False,
                                  export_lights=False, export_materials="EXPORT")
        root.location.x = x
        out.append(f"{name}: {ns['pack'](raw, os.path.join(out_dir, name + '.glb'))}")
        os.remove(raw)
    return "\n".join(out)
