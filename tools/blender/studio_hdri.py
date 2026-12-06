# Builds the lighting the cover is lit by: a small photographic studio (a large softbox, a strip
# light, a kicker, a bounce card), rendered with Cycles as a 360-degree panorama in linear light.
#
# From that one panorama come the two things the page needs:
#   studio.png   the panorama itself, for reflections (RGBM in 8 bits: colour in rgb, range in alpha)
#   studio.json  nine spherical-harmonic coefficients of it, for the soft light on paper
#
#   blender -b -P tools/blender/studio_hdri.py
#
# Directions are given in the page's space (x right, y up, z towards the viewer) and converted
# to Blender's (z up) in one place, so the lights here and the key light in hero.js agree.

import bpy, math, json, os, sys
import numpy as np
from mathutils import Vector

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "out")
os.makedirs(OUT, exist_ok=True)
W, H = 1024, 512

def to_blender(v):
    """Page space (x right, y up, z towards viewer) to Blender (z up)."""
    x, y, z = v
    return Vector((x, -z, y))

# The key light's direction, shared with hero.js (KEY_DIR there must match).
KEY_DIR = Vector((-0.52, 0.74, 0.43)).normalized()

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
scene.cycles.samples = 96
scene.cycles.use_denoising = False
scene.cycles.max_bounces = 2
scene.render.resolution_x = W
scene.render.resolution_y = H
scene.render.resolution_percentage = 100
scene.render.film_transparent = False
try:
    scene.cycles.device = "CPU"
except Exception:
    pass

def emitter(name, direction, distance, size, color, strength, spread=1.0, round_=False):
    """A flat light facing the centre of the studio."""
    pos = to_blender(Vector(direction).normalized() * distance)
    if round_:
        bpy.ops.mesh.primitive_circle_add(vertices=48, radius=size[0] / 2, fill_type="NGON", location=pos)
    else:
        bpy.ops.mesh.primitive_plane_add(size=1, location=pos)
    ob = bpy.context.active_object
    ob.name = name
    if not round_:
        ob.scale = (size[0], size[1], 1)
    # Face the origin: the plane's +Z looks at the centre.
    ob.rotation_euler = (-pos).to_track_quat("Z", "Y").to_euler()
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission")
    em.inputs["Color"].default_value = (*color, 1)
    em.inputs["Strength"].default_value = strength
    # A softbox is brightest at its centre and falls off towards its edges.
    if spread < 1.0:
        tc = nt.nodes.new("ShaderNodeTexCoord")
        mp = nt.nodes.new("ShaderNodeMapping")
        mp.inputs["Location"].default_value = (-0.5, -0.5, 0)
        gr = nt.nodes.new("ShaderNodeTexGradient")
        gr.gradient_type = "SPHERICAL"
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position = 0.0
        ramp.color_ramp.elements[0].color = (spread, spread, spread, 1)
        ramp.color_ramp.elements[1].position = 0.55
        ramp.color_ramp.elements[1].color = (1, 1, 1, 1)
        mul = nt.nodes.new("ShaderNodeMath")
        mul.operation = "MULTIPLY"
        mul.inputs[1].default_value = strength
        nt.links.new(tc.outputs["UV"], mp.inputs["Vector"])
        nt.links.new(mp.outputs["Vector"], gr.inputs["Vector"])
        nt.links.new(gr.outputs["Fac"], ramp.inputs["Fac"])
        nt.links.new(ramp.outputs["Color"], mul.inputs[0])
        nt.links.new(mul.outputs["Value"], em.inputs["Strength"])
    nt.links.new(em.outputs["Emission"], out.inputs["Surface"])
    ob.data.materials.append(mat)
    return ob

# The key: a large warm softbox, high and to the left, a little in front.
emitter("key", KEY_DIR, 5.0, (4.6, 3.4), (1.0, 0.955, 0.895), 11.0, spread=0.55)
# The fill: a tall cool strip to the right and slightly behind, for a long vertical reflection.
emitter("strip", (0.93, 0.18, -0.32), 5.2, (0.7, 5.2), (0.82, 0.9, 1.0), 6.5, spread=0.75)
# The kicker: a small round light behind and above, the bright dot that makes glass look like glass.
emitter("kicker", (0.28, 0.62, -0.74), 5.6, (1.3, 1.3), (1.0, 0.93, 0.84), 16.0, round_=True)
# A low warm card in front, so the underside of things is not dead.
emitter("bounce", (0.1, -0.86, 0.5), 5.0, (7.0, 4.0), (1.0, 0.9, 0.78), 0.55)
# A wide dim panel behind the camera: the room.
emitter("room", (0.0, 0.1, 1.0), 7.0, (10.0, 6.0), (0.9, 0.92, 1.0), 0.32)

world = bpy.data.worlds.new("studio")
world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (0.045, 0.043, 0.042, 1)
bg.inputs["Strength"].default_value = 1.0
scene.world = world

cam_data = bpy.data.cameras.new("pano")
cam_data.type = "PANO"
for holder in (cam_data, getattr(cam_data, "cycles", None)):
    if holder is None:
        continue
    try:
        holder.panorama_type = "EQUIRECTANGULAR"
    except Exception:
        pass
cam = bpy.data.objects.new("pano", cam_data)
scene.collection.objects.link(cam)
# Centre of the panorama looks along the page's -z (away from the viewer), up is the page's +y.
cam.rotation_euler = (math.radians(90), 0, 0)
scene.camera = cam

scene.render.image_settings.file_format = "OPEN_EXR"
scene.render.image_settings.color_depth = "32"
scene.render.image_settings.color_mode = "RGB"
exr = os.path.join(OUT, "studio.exr")
scene.render.filepath = exr
bpy.ops.render.render(write_still=True)

# ── read it back in linear light ──
img = bpy.data.images.load(exr)
px = np.array(img.pixels[:], dtype=np.float32).reshape(H, W, 4)[:, :, :3]  # rows run bottom to top
px = np.nan_to_num(px, nan=0.0, posinf=64.0, neginf=0.0)

# Directions for every pixel, in page space.
vs = (np.arange(H) + 0.5) / H  # 0 at the bottom row
us = (np.arange(W) + 0.5) / W
lat = (vs - 0.5) * math.pi  # -pi/2 at the bottom
lon = (us - 0.5) * 2 * math.pi  # 0 at the centre, positive to the right
cl = np.cos(lat)[:, None]
dx = cl * np.sin(lon)[None, :]
dy = np.sin(lat)[:, None] * np.ones((1, W))
dz = -cl * np.cos(lon)[None, :]
solid = (cl * (math.pi / H) * (2 * math.pi / W)) * np.ones((1, W))

# ── nine spherical-harmonic coefficients, pre-multiplied for irradiance (Ramamoorthi & Hanrahan) ──
basis = [
    0.282095 * np.ones_like(dx),
    0.488603 * dy, 0.488603 * dz, 0.488603 * dx,
    1.092548 * dx * dy, 1.092548 * dy * dz, 0.315392 * (3 * dz * dz - 1), 1.092548 * dx * dz, 0.546274 * (dx * dx - dy * dy),
]
band = [math.pi, 2 * math.pi / 3, 2 * math.pi / 3, 2 * math.pi / 3, math.pi / 4, math.pi / 4, math.pi / 4, math.pi / 4, math.pi / 4]
sh = []
for b, a in zip(basis, band):
    c = (px * (b * solid)[:, :, None]).sum(axis=(0, 1)) * a / math.pi  # divide by pi: irradiance to outgoing radiance of a white diffuse surface
    sh.append([float(x) for x in c])

# Where the key light actually is in the picture (a check on the direction convention).
lum = px @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
r, c = np.unravel_index(np.argmax(lum * (lum > lum.max() * 0.5)), lum.shape)
bright = lum > lum.max() * 0.6
cx = float((dx * bright).sum() / bright.sum()); cy = float((dy * bright).sum() / bright.sum()); cz = float((dz * bright).sum() / bright.sum())
n = math.sqrt(cx * cx + cy * cy + cz * cz)

# ── the panorama at half size, as RGBM ──
small = px.reshape(H // 2, 2, W // 2, 2, 3).mean(axis=(1, 3))
RANGE = 16.0
m = np.clip(small.max(axis=2) / RANGE, 1.0 / 255.0, 1.0)
m = np.ceil(m * 255.0) / 255.0
rgb = np.sqrt(np.clip(small / (m[:, :, None] * RANGE), 0.0, 1.0))  # square-root curve keeps the dim parts smooth
rgbm = np.concatenate([rgb, m[:, :, None]], axis=2).astype(np.float32)

out = bpy.data.images.new("studio_rgbm", W // 2, H // 2, alpha=True, float_buffer=False)
out.colorspace_settings.name = "Non-Color"
out.alpha_mode = "STRAIGHT"
out.pixels = rgbm.ravel().tolist()
out.filepath_raw = os.path.join(OUT, "studio.png")
out.file_format = "PNG"
out.save()

meta = {
    "range": RANGE,
    "width": W // 2,
    "height": H // 2,
    "sh": sh,
    "keyDir": [KEY_DIR.x, KEY_DIR.y, KEY_DIR.z],
    "keyFound": [cx / n, cy / n, cz / n],
    "peak": float(px.max()),
    "mean": [float(x) for x in px.reshape(-1, 3).mean(axis=0)],
}
with open(os.path.join(OUT, "studio.json"), "w") as f:
    json.dump(meta, f, indent=1)
print("STUDIO", json.dumps({k: meta[k] for k in ("keyDir", "keyFound", "peak", "mean")}))
