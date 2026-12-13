"""Startfoto „Joghurt mit Haferflocken & Beeren“ mit Blender (bpy) rendern.

Draufsicht: Keramikschale auf Holztisch, Joghurt, geröstete Haferflocken, Heidelbeeren,
Walnüsse, Honigfaden, Zimt, Leinentuch, weiches Licht. Cycles auf dem Prozessor.

Aufruf:  <venv>/python scripts/render-photo.py [--samples 96] [--size 1600] [--out public/seed]
"""
import argparse
import math
import os
import random
import sys

import bpy
import bmesh
from mathutils import Vector, Euler

ap = argparse.ArgumentParser()
ap.add_argument('--samples', type=int, default=96)
ap.add_argument('--size', type=int, default=1600)
ap.add_argument('--out', default=os.path.join(os.path.dirname(__file__), '..', 'public', 'seed'))
ap.add_argument('--threads', type=int, default=max(2, (os.cpu_count() or 4) // 2))
args = ap.parse_args([a for a in sys.argv[1:] if not a.startswith('-b')])

rng = random.Random(7)

# ---------- Szene leeren ----------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------- Hilfen ----------

def link(obj):
    scene.collection.objects.link(obj)
    return obj


def mesh_obj(name, verts, faces, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.validate()
    if smooth:
        for p in me.polygons:
            p.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    return link(ob)


def principled(name, color, rough=0.5, **kw):
    m = bpy.data.materials.new(name)
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    for k, v in kw.items():
        if k in b.inputs:
            b.inputs[k].default_value = v
    return m, b


def srgb(hexstr):
    h = hexstr.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def add_noise_color(mat, bsdf, c1, c2, scale=8.0, detail=6.0):
    nt = mat.node_tree
    tex = nt.nodes.new('ShaderNodeTexNoise')
    tex.inputs['Scale'].default_value = scale
    tex.inputs['Detail'].default_value = detail
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].color = (*c1, 1)
    ramp.color_ramp.elements[1].color = (*c2, 1)
    nt.links.new(tex.outputs['Fac'], ramp.inputs['Fac'])
    nt.links.new(ramp.outputs['Color'], bsdf.inputs['Base Color'])
    return tex


def add_bump(mat, bsdf, scale=30.0, strength=0.2, kind='noise'):
    nt = mat.node_tree
    if kind == 'voronoi':
        tex = nt.nodes.new('ShaderNodeTexVoronoi')
        tex.inputs['Scale'].default_value = scale
        out = tex.outputs['Distance']
    else:
        tex = nt.nodes.new('ShaderNodeTexNoise')
        tex.inputs['Scale'].default_value = scale
        tex.inputs['Detail'].default_value = 8
        out = tex.outputs['Fac']
    bump = nt.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = strength
    nt.links.new(out, bump.inputs['Height'])
    nt.links.new(bump.outputs['Normal'], bsdf.inputs['Normal'])


# einfache, glatte Zufallsfunktion (Werte-Rauschen) für Höhen
_perm = list(range(256))
rng.shuffle(_perm)
_perm += _perm
_grad = [rng.uniform(-1, 1) for _ in range(256)]


def vnoise(x, y):
    xi, yi = math.floor(x), math.floor(y)
    xf, yf = x - xi, y - yi

    def v(i, j):
        return _grad[_perm[(_perm[(i) & 255] + j) & 255]]

    u = xf * xf * (3 - 2 * xf)
    w = yf * yf * (3 - 2 * yf)
    a = v(xi, yi) + (v(xi + 1, yi) - v(xi, yi)) * u
    b = v(xi, yi + 1) + (v(xi + 1, yi + 1) - v(xi, yi + 1)) * u
    return a + (b - a) * w


def fbm(x, y, oct=4):
    s, amp, f = 0.0, 0.5, 1.0
    for _ in range(oct):
        s += amp * vnoise(x * f, y * f)
        amp *= 0.5
        f *= 2.0
    return s


# ---------- Tisch (Holz, Dielen mit Maserung längs) ----------
bpy.ops.mesh.primitive_plane_add(size=8, location=(0, 0, 0))
table = bpy.context.active_object
wood, wb = principled('Holz', srgb('#a77a4f'), 0.5)
nt = wood.node_tree
coord = nt.nodes.new('ShaderNodeTexCoord')
sep = nt.nodes.new('ShaderNodeSeparateXYZ')
nt.links.new(coord.outputs['Object'], sep.inputs['Vector'])
PLANK = 0.92
# Diele: Nummer und Fuge
ydiv = nt.nodes.new('ShaderNodeMath'); ydiv.operation = 'DIVIDE'; ydiv.inputs[1].default_value = PLANK
nt.links.new(sep.outputs['Y'], ydiv.inputs[0])
pid = nt.nodes.new('ShaderNodeMath'); pid.operation = 'FLOOR'
nt.links.new(ydiv.outputs['Value'], pid.inputs[0])
frac = nt.nodes.new('ShaderNodeMath'); frac.operation = 'FRACT'
nt.links.new(ydiv.outputs['Value'], frac.inputs[0])
seam = nt.nodes.new('ShaderNodeMath'); seam.operation = 'PINGPONG'; seam.inputs[1].default_value = 0.5
nt.links.new(frac.outputs['Value'], seam.inputs[0])
seamc = nt.nodes.new('ShaderNodeMapRange')
seamc.inputs['From Min'].default_value = 0.0
seamc.inputs['From Max'].default_value = 0.012
nt.links.new(seam.outputs['Value'], seamc.inputs['Value'])
# je Diele eigener Versatz und Farbton
wn = nt.nodes.new('ShaderNodeTexWhiteNoise'); wn.noise_dimensions = '1D'
nt.links.new(pid.outputs['Value'], wn.inputs['W'])
comb = nt.nodes.new('ShaderNodeCombineXYZ')
offx = nt.nodes.new('ShaderNodeMath'); offx.operation = 'MULTIPLY_ADD'; offx.inputs[1].default_value = 37.0
nt.links.new(wn.outputs['Value'], offx.inputs[0]); nt.links.new(sep.outputs['X'], offx.inputs[2])
nt.links.new(offx.outputs['Value'], comb.inputs['X'])
nt.links.new(sep.outputs['Y'], comb.inputs['Y'])
mapn = nt.nodes.new('ShaderNodeMapping')
mapn.inputs['Scale'].default_value = (0.05, 1.0, 1.0)
nt.links.new(comb.outputs['Vector'], mapn.inputs['Vector'])
grain = nt.nodes.new('ShaderNodeTexWave')
grain.wave_type = 'BANDS'
grain.bands_direction = 'Y'
grain.inputs['Scale'].default_value = 1.6
grain.inputs['Distortion'].default_value = 7.0
grain.inputs['Detail'].default_value = 3
grain.inputs['Detail Scale'].default_value = 0.8
grain.inputs['Detail Roughness'].default_value = 0.55
nt.links.new(mapn.outputs['Vector'], grain.inputs['Vector'])
fine = nt.nodes.new('ShaderNodeTexNoise')
fine.inputs['Scale'].default_value = 40
fine.inputs['Detail'].default_value = 10
map2 = nt.nodes.new('ShaderNodeMapping')
map2.inputs['Scale'].default_value = (0.03, 1.4, 1.0)
nt.links.new(comb.outputs['Vector'], map2.inputs['Vector'])
nt.links.new(map2.outputs['Vector'], fine.inputs['Vector'])
m1 = nt.nodes.new('ShaderNodeMath'); m1.operation = 'MULTIPLY_ADD'; m1.inputs[1].default_value = 0.35
nt.links.new(grain.outputs['Fac'], m1.inputs[0]); nt.links.new(fine.outputs['Fac'], m1.inputs[2])
m2 = nt.nodes.new('ShaderNodeMath'); m2.operation = 'MULTIPLY_ADD'; m2.inputs[1].default_value = 0.35
nt.links.new(wn.outputs['Value'], m2.inputs[0]); nt.links.new(m1.outputs['Value'], m2.inputs[2])
ramp = nt.nodes.new('ShaderNodeValToRGB')
els = ramp.color_ramp.elements
els[0].position = 0.3
els[0].color = (*srgb('#6f4a2c'), 1)
els[1].position = 1.15 if False else 1.0
els[1].color = (*srgb('#c59a6a'), 1)
e = els.new(0.62); e.color = (*srgb('#9c6f45'), 1)
nt.links.new(m2.outputs['Value'], ramp.inputs['Fac'])
dark = nt.nodes.new('ShaderNodeMix'); dark.data_type = 'RGBA'
dark.inputs['B'].default_value = (*srgb('#3b2717'), 1)
inv = nt.nodes.new('ShaderNodeMath'); inv.operation = 'SUBTRACT'; inv.inputs[0].default_value = 1.0
nt.links.new(seamc.outputs['Result'], inv.inputs[1])
nt.links.new(inv.outputs['Value'], dark.inputs['Factor'])
nt.links.new(ramp.outputs['Color'], dark.inputs['A'])
nt.links.new(dark.outputs['Result'], wb.inputs['Base Color'])
bump = nt.nodes.new('ShaderNodeBump')
bump.inputs['Strength'].default_value = 0.15
hsum = nt.nodes.new('ShaderNodeMath'); hsum.operation = 'MULTIPLY'
nt.links.new(m1.outputs['Value'], hsum.inputs[0]); nt.links.new(seamc.outputs['Result'], hsum.inputs[1])
nt.links.new(hsum.outputs['Value'], bump.inputs['Height'])
nt.links.new(bump.outputs['Normal'], wb.inputs['Normal'])
table.data.materials.append(wood)

# ---------- Leinentuch ----------
cloth_verts, cloth_faces = [], []
NX, NY = 90, 70
W, Hh = 2.3, 1.7
for j in range(NY + 1):
    for i in range(NX + 1):
        x = (i / NX - 0.5) * W
        y = (j / NY - 0.5) * Hh
        z = 0.012 + 0.03 * max(0.0, fbm(x * 2.2 + 3, y * 1.4 - 2, 5)) + 0.012 * abs(vnoise(x * 6 + y * 2, y * 3)) + 0.003 * vnoise(x * 14, y * 14)
        cloth_verts.append((x, y, z))
for j in range(NY):
    for i in range(NX):
        a = j * (NX + 1) + i
        cloth_faces.append((a, a + 1, a + NX + 2, a + NX + 1))
cloth = mesh_obj('Tuch', cloth_verts, cloth_faces)
cloth.location = (1.15, -1.0, 0)
cloth.rotation_euler = (0, 0, math.radians(-24))
linen, lb = principled('Leinen', srgb('#d9cab2'), 0.9, **{'Sheen Weight': 0.6})
add_bump(linen, lb, scale=170, strength=0.5)
add_noise_color(linen, lb, srgb('#cfbea4'), srgb('#e0d3bf'), scale=3)
_nt = linen.node_tree
_tc = _nt.nodes.new('ShaderNodeTexCoord'); _sx = _nt.nodes.new('ShaderNodeSeparateXYZ')
_nt.links.new(_tc.outputs['Object'], _sx.inputs['Vector'])
_st = _nt.nodes.new('ShaderNodeMath'); _st.operation = 'PINGPONG'; _st.inputs[1].default_value = 1.0
_off = _nt.nodes.new('ShaderNodeMath'); _off.operation = 'ADD'; _off.inputs[1].default_value = 0.0
_nt.links.new(_sx.outputs['Y'], _off.inputs[0])
_band = _nt.nodes.new('ShaderNodeValToRGB')
_e = _band.color_ramp.elements
_band.color_ramp.interpolation = 'CONSTANT'
_e[0].position = 0.0; _e[0].color = (0, 0, 0, 1)
_e[1].position = 0.56; _e[1].color = (1, 1, 1, 1)
_e.new(0.6).color = (0, 0, 0, 1)
_e.new(0.66).color = (1, 1, 1, 1)
_e.new(0.68).color = (0, 0, 0, 1)
_mr = _nt.nodes.new('ShaderNodeMapRange')
_mr.inputs['From Min'].default_value = -0.85
_mr.inputs['From Max'].default_value = 0.85
_nt.links.new(_sx.outputs['Y'], _mr.inputs['Value'])
_nt.links.new(_mr.outputs['Result'], _band.inputs['Fac'])
_mx = _nt.nodes.new('ShaderNodeMix'); _mx.data_type = 'RGBA'
_mx.inputs['B'].default_value = (*srgb('#c8553a'), 1)
_nt.links.new(lb.inputs['Base Color'].links[0].from_socket, _mx.inputs['A'])
_bw = _nt.nodes.new('ShaderNodeSeparateColor')
_nt.links.new(_band.outputs['Color'], _bw.inputs['Color'])
_nt.links.new(_bw.outputs[0], _mx.inputs['Factor'])
_nt.links.new(_mx.outputs['Result'], lb.inputs['Base Color'])
cloth.data.materials.append(linen)

# ---------- Schale (gedrehtes Profil) ----------
BX, BY = -0.05, 0.12  # Schalenmitte
RIM_Z = 0.55
profile = []
for k in range(0, 15):  # innen vom Boden zum Rand
    a = (k / 14) * (math.pi / 2)
    profile.append((0.955 * math.sin(a), RIM_Z - 0.47 * math.cos(a)))
profile += [(0.972, RIM_Z + 0.014), (0.99, RIM_Z + 0.02), (1.008, RIM_Z + 0.014)]  # runder Rand
for k in range(14, 3, -1):  # außen nach unten
    a = (k / 14) * (math.pi / 2)
    profile.append((1.02 * math.sin(a), RIM_Z - 0.53 * math.cos(a)))
fr = profile[-1][0]
profile += [(fr - 0.01, 0.012), (fr - 0.03, 0.0), (0.33, 0.0), (0.31, 0.03), (0.0, 0.035)]
SEG = 128
verts, faces = [], []
ring_index = []
for (r, z) in profile:
    if r < 1e-6:
        ring_index.append([len(verts)])
        verts.append((0, 0, z))
    else:
        idx = []
        for s in range(SEG):
            t = 2 * math.pi * s / SEG
            idx.append(len(verts))
            verts.append((r * math.cos(t), r * math.sin(t), z))
        ring_index.append(idx)
for a, b in zip(ring_index, ring_index[1:]):
    if len(a) == 1:
        for s in range(SEG):
            faces.append((a[0], b[s], b[(s + 1) % SEG]))
    elif len(b) == 1:
        for s in range(SEG):
            faces.append((a[s], b[0], a[(s + 1) % SEG]))
    else:
        for s in range(SEG):
            faces.append((a[s], b[s], b[(s + 1) % SEG], a[(s + 1) % SEG]))
bowl = mesh_obj('Schale', verts, faces)
bowl.location = (BX, BY, 0)
sub = bowl.modifiers.new('Glatt', 'SUBSURF')
sub.levels = 1
sub.render_levels = 2
ceramic, cb = principled('Keramik', srgb('#3f3b39'), 0.38, **{'Coat Weight': 0.35, 'Coat Roughness': 0.25})
nt = ceramic.node_tree
vor = nt.nodes.new('ShaderNodeTexVoronoi')
vor.inputs['Scale'].default_value = 120
sp = nt.nodes.new('ShaderNodeMath'); sp.operation = 'LESS_THAN'; sp.inputs[1].default_value = 0.07
nt.links.new(vor.outputs['Distance'], sp.inputs[0])
glaze = nt.nodes.new('ShaderNodeMix'); glaze.data_type = 'RGBA'
glaze.inputs['A'].default_value = (*srgb('#3f3b39'), 1)
glaze.inputs['B'].default_value = (*srgb('#a39a90'), 1)
nt.links.new(sp.outputs['Value'], glaze.inputs['Factor'])
glz2 = nt.nodes.new('ShaderNodeTexNoise'); glz2.inputs['Scale'].default_value = 6
cl = nt.nodes.new('ShaderNodeMix'); cl.data_type = 'RGBA'; cl.inputs['Factor'].default_value = 0.25
nt.links.new(glaze.outputs['Result'], cl.inputs['A']); cl.inputs['B'].default_value = (*srgb('#57504a'), 1)
nt.links.new(glz2.outputs['Fac'], cl.inputs['Factor'])
tc = nt.nodes.new('ShaderNodeTexCoord'); sz = nt.nodes.new('ShaderNodeSeparateXYZ')
nt.links.new(tc.outputs['Object'], sz.inputs['Vector'])
rim = nt.nodes.new('ShaderNodeMapRange')
rim.inputs['From Min'].default_value = RIM_Z + 0.013
rim.inputs['From Max'].default_value = RIM_Z + 0.019
nt.links.new(sz.outputs['Z'], rim.inputs['Value'])
clay = nt.nodes.new('ShaderNodeMix'); clay.data_type = 'RGBA'
clay.inputs['B'].default_value = (*srgb('#a58c74'), 1)
nt.links.new(cl.outputs['Result'], clay.inputs['A'])
nt.links.new(rim.outputs['Result'], clay.inputs['Factor'])
nt.links.new(clay.outputs['Result'], cb.inputs['Base Color'])
bowl.data.materials.append(ceramic)

# ---------- Joghurt ----------
Y_R = 0.93
Y_Z = 0.405


def yog_h(x, y):
    r = math.hypot(x, y) / Y_R
    swirl = 0.016 * math.sin(5 * math.atan2(y, x) + 11 * r)
    return Y_Z + 0.06 * (1 - min(1, r) ** 2) + 0.022 * fbm(x * 2.2 + 7, y * 2.2 + 1, 5) + swirl * (1 - r)


yv, yf = [(0, 0, yog_h(0, 0))], []
RINGS, YSEG = 48, 160
for i in range(1, RINGS + 1):
    r = Y_R * i / RINGS
    for s in range(YSEG):
        t = 2 * math.pi * s / YSEG
        x, y = r * math.cos(t), r * math.sin(t)
        yv.append((x, y, yog_h(x, y)))
for s in range(YSEG):
    yf.append((0, 1 + s, 1 + (s + 1) % YSEG))
for i in range(RINGS - 1):
    a0 = 1 + i * YSEG
    b0 = 1 + (i + 1) * YSEG
    for s in range(YSEG):
        yf.append((a0 + s, b0 + s, b0 + (s + 1) % YSEG, a0 + (s + 1) % YSEG))
yog = mesh_obj('Joghurt', yv, yf)
yog.location = (BX, BY, 0)
yogm, yb = principled('Joghurt', srgb('#ece6da'), 0.3, **{'Subsurface Weight': 0.35, 'Subsurface Radius': (0.6, 0.5, 0.35), 'Subsurface Scale': 0.05, 'Coat Weight': 0.45, 'Coat Roughness': 0.12})
add_bump(yogm, yb, scale=14, strength=0.12)
yog.data.materials.append(yogm)


def on_yog(x, y):
    return Vector((BX + x, BY + y, yog_h(x, y)))


# ---------- Haferflocken ----------
oat_mats = []
for c in ['#d6aa68', '#c48f4c', '#e0b97c', '#b47f3e', '#cf9f5c']:
    m, b = principled('Hafer' + c, srgb(c), 0.68, **{'Subsurface Weight': 0.15, 'Subsurface Radius': (0.4, 0.3, 0.2), 'Subsurface Scale': 0.02})
    add_bump(m, b, scale=90, strength=0.35)
    oat_mats.append(m)
oat_srcs = []
for k in range(5):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3, radius=1)
    src = bpy.context.active_object
    src.name = 'Flocke%d' % k
    for v in src.data.vertices:
        p = v.co
        n = 1 + 0.32 * vnoise(p.x * 2.4 + 11 + k * 5, p.y * 2.4 + p.z * 2) + 0.1 * vnoise(p.x * 8 + k, p.z * 8 + 4)
        v.co = Vector((p.x * n, p.y * n * rng.uniform(0.7, 0.9), p.z * 0.12 * n + 0.04 * p.x * p.x))
    for p in src.data.polygons:
        p.use_smooth = True
    src.data.materials.append(oat_mats[0])
    scene.collection.objects.unlink(src)
    oat_srcs.append(src)


def oat(pos, size, tilt=0.35):
    o = rng.choice(oat_srcs).copy()
    o.scale = (size * rng.uniform(0.85, 1.15), size * rng.uniform(0.8, 1.1), size)
    o.rotation_euler = Euler((rng.uniform(-tilt, tilt), rng.uniform(-tilt, tilt), rng.uniform(0, math.tau)))
    o.location = pos
    link(o)
    o.material_slots[0].link = 'OBJECT'
    o.material_slots[0].material = rng.choice(oat_mats)
    return o


# Halbmond aus Flocken auf einer Seite der Schale, ein paar verstreut
for n in range(620):
    t = math.radians(rng.uniform(150, 330))
    rr = math.sqrt(rng.uniform(0.1, 0.78)) * 0.9
    edge = abs(math.sin((t - math.radians(150)) / math.radians(180) * math.pi))
    if rng.random() > 0.35 + 0.65 * edge:
        continue
    x, y = rr * math.cos(t), rr * math.sin(t)
    if math.hypot(x, y) > 0.86:
        continue
    p = on_yog(x, y) + Vector((0, 0, 0.012 + rng.uniform(0, 0.035)))
    oat(p, rng.uniform(0.042, 0.064))
for n in range(24):
    t = rng.uniform(0, math.tau)
    rr = rng.uniform(0.2, 0.82)
    x, y = rr * math.cos(t), rr * math.sin(t)
    oat(on_yog(x, y) + Vector((0, 0, 0.01)), rng.uniform(0.05, 0.07))

# ---------- Heidelbeeren ----------
berry_mat, bb = principled('Heidelbeere', srgb('#2c3157'), 0.58, **{'Coat Weight': 0.12, 'Coat Roughness': 0.4, 'Sheen Weight': 1.0, 'Sheen Roughness': 0.35, 'Sheen Tint': (0.55, 0.62, 0.8, 1)})
add_noise_color(berry_mat, bb, srgb('#22264a'), srgb('#4d5683'), scale=11)
crown_mat, _ = principled('Krone', srgb('#1b1a24'), 0.7)


def berry(pos, r):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=r, location=pos)
    b = bpy.context.active_object
    b.scale = (1, 1, 0.86)
    for v in b.data.vertices:
        if v.co.z > r * 0.82:  # Delle oben
            v.co.z -= (v.co.z - r * 0.82) * 1.6
    for p in b.data.polygons:
        p.use_smooth = True
    b.data.materials.append(berry_mat)
    b.rotation_euler = (rng.uniform(-0.6, 0.6), rng.uniform(-0.6, 0.6), rng.uniform(0, math.tau))
    # kleine Krone (Kelchrest)
    bpy.ops.mesh.primitive_torus_add(major_radius=r * 0.22, minor_radius=r * 0.06, location=(0, 0, r * 0.74))
    c = bpy.context.active_object
    c.data.materials.append(crown_mat)
    c.parent = b
    return b


cluster = (math.radians(55), 0.46)
placed = []
for n in range(40):
    t = cluster[0] + rng.gauss(0, 0.42)
    rr = min(0.84, max(0.1, cluster[1] + rng.gauss(0, 0.17)))
    x, y = rr * math.cos(t), rr * math.sin(t)
    r = rng.uniform(0.068, 0.088)
    if any(math.hypot(x - px, y - py) < (r + pr) * 0.92 for px, py, pr in placed):
        continue
    placed.append((x, y, r))
    berry(on_yog(x, y) + Vector((0, 0, r * 0.72)), r)
    if len(placed) >= 22:
        break

# ---------- Walnüsse ----------
nut_mat, nb = principled('Walnuss', srgb('#8f5f33'), 0.6)
add_noise_color(nut_mat, nb, srgb('#9b6a3a'), srgb('#d3a26c'), scale=18)
add_bump(nut_mat, nb, scale=35, strength=0.45, kind='voronoi')
_nt = nut_mat.node_tree
_geo = _nt.nodes.new('ShaderNodeNewGeometry')
_pr = _nt.nodes.new('ShaderNodeMapRange')
_pr.inputs['From Min'].default_value = 0.46
_pr.inputs['From Max'].default_value = 0.54
_nt.links.new(_geo.outputs['Pointiness'], _pr.inputs['Value'])
_mx = _nt.nodes.new('ShaderNodeMix'); _mx.data_type = 'RGBA'
_mx.inputs['A'].default_value = (*srgb('#4a2c14'), 1)
_src = nb.inputs['Base Color'].links[0].from_socket
_nt.links.new(_src, _mx.inputs['B'])
_nt.links.new(_pr.outputs['Result'], _mx.inputs['Factor'])
_nt.links.new(_mx.outputs['Result'], nb.inputs['Base Color'])


def walnut(pos, s):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=5, radius=1, location=pos)
    w = bpy.context.active_object
    for v in w.data.vertices:
        p = v.co.copy()
        th = math.atan2(p.y, p.x)
        d = 0.82 + 0.13 * abs(math.sin(4 * th + 3 * p.z)) + 0.11 * abs(vnoise(p.x * 4 + 5, p.y * 4 + p.z * 3)) + 0.05 * vnoise(p.x * 14, p.z * 14 + p.y * 5)
        q = Vector((p.x * d * 1.25, p.y * d * 0.9, p.z * d * 0.5))
        if q.z > 0:
            q.z -= 0.22 * math.exp(-(p.y / 0.13) ** 2) * q.z / 0.5
        w.data.vertices[v.index].co = q
    for p in w.data.polygons:
        p.use_smooth = True
    w.scale = (s, s, s)
    w.rotation_euler = (rng.uniform(-0.3, 0.3), rng.uniform(-0.3, 0.3), rng.uniform(0, math.tau))
    w.data.materials.append(nut_mat)
    return w


for (t, rr, s) in [(200, 0.18, 0.11), (245, 0.4, 0.1), (300, 0.12, 0.095), (120, 0.62, 0.09), (20, 0.68, 0.085), (175, 0.55, 0.1)]:
    a = math.radians(t)
    x, y = rr * math.cos(a), rr * math.sin(a)
    walnut(on_yog(x, y) + Vector((0, 0, s * 0.42)), s)

# ---------- Zimt ----------
cin_mat, _ = principled('Zimt', srgb('#a3602f'), 0.95)
bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=1)
dust = bpy.context.active_object
dust.data.materials.append(cin_mat)
scene.collection.objects.unlink(dust)
for n in range(1500):
    rr = abs(rng.gauss(0, 0.22))
    t = rng.uniform(0, math.tau)
    x, y = 0.05 + rr * math.cos(t), -0.1 + rr * math.sin(t)
    if math.hypot(x, y) > 0.85:
        continue
    d = dust.copy()
    s = rng.uniform(0.004, 0.009)
    d.scale = (s, s * rng.uniform(0.6, 1), s * 0.4)
    d.rotation_euler = (0, 0, rng.uniform(0, math.tau))
    d.location = on_yog(x, y) + Vector((0, 0, 0.002))
    link(d)

# ---------- Honigfaden ----------
honey, hb = principled('Honig', srgb('#f0a42c'), 0.03, **{'Transmission Weight': 1.0, 'IOR': 1.49, 'Coat Weight': 0.5})
nt = honey.node_tree
vol = nt.nodes.new('ShaderNodeVolumeAbsorption')
vol.inputs['Color'].default_value = (*srgb('#d98a1c'), 1)
vol.inputs['Density'].default_value = 2.5
nt.links.new(vol.outputs['Volume'], nt.nodes['Material Output'].inputs['Volume'])
curve = bpy.data.curves.new('Honigfaden', 'CURVE')
curve.dimensions = '3D'
curve.bevel_depth = 0.024
curve.bevel_resolution = 6
curve.use_fill_caps = True
spl = curve.splines.new('NURBS')
pts = []
for k in range(70):
    u = k / 69
    x = -0.62 + 1.2 * u
    y = 0.24 * math.sin(u * math.pi * 3.3 + 0.4) - 0.05 + 0.05 * math.sin(u * 17)
    z = (yog_h(x, y) + 0.03) / 0.55
    pts.append((BX + x, BY + y, z))
spl.points.add(len(pts) - 1)
for p, c in zip(spl.points, pts):
    p.co = (*c, 1)
    p.radius = 0.6 + 0.7 * abs(math.sin(c[0] * 7))
spl.use_endpoint_u = True
spl.order_u = 4
hob = bpy.data.objects.new('Honig', curve)
hob.scale = (1, 1, 0.55)
curve.materials.append(honey)
link(hob)
# Honigtropfen
for (u, r) in [(0.3, 0.035), (0.72, 0.03)]:
    x = -0.62 + 1.2 * u
    y = 0.24 * math.sin(u * math.pi * 3.3 + 0.4) - 0.05
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=r, location=on_yog(x, y) + Vector((0, 0, 0.03)))
    d = bpy.context.active_object
    d.scale = (1.3, 1, 0.45)
    for p in d.data.polygons:
        p.use_smooth = True
    d.data.materials.append(honey)

# ---------- Ein paar Beeren und Flocken auf dem Tisch ----------
for (x, y, r) in [(1.18, 0.82, 0.08), (1.32, 0.7, 0.075), (-1.25, -0.95, 0.082), (1.05, -0.5, 0.078)]:
    berry(Vector((x, y, r * 0.86 + (0.03 if x > 0.9 and y < 0 else 0))), r)
for n in range(16):
    x = rng.uniform(-1.6, -1.0)
    y = rng.uniform(-1.2, -0.6)
    oat(Vector((x, y, 0.012)), rng.uniform(0.055, 0.07), tilt=0.15)
for (x, y, s) in [(1.25, 1.05, 0.09), (-1.38, -0.7, 0.085)]:
    walnut(Vector((x, y, s * 0.45)), s)

# ---------- Licht und Kamera ----------
world = bpy.data.worlds.new('Welt')
scene.world = world
world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (*srgb('#fff4e6'), 1)
world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.22

key = bpy.data.lights.new('Fenster', 'AREA')
key.shape = 'RECTANGLE'
key.size = 5.0
key.size_y = 3.0
key.energy = 1300
key.color = srgb('#fff1e0')
ko = bpy.data.objects.new('Fenster', key)
ko.location = (-5.2, 3.4, 3.4)
ko.rotation_euler = (Vector((0, 0, 0)) - ko.location).to_track_quat('-Z', 'Y').to_euler()
link(ko)
fill = bpy.data.lights.new('Aufheller', 'AREA')
fill.size = 6
fill.energy = 140
fo = bpy.data.objects.new('Aufheller', fill)
fo.location = (4, -3, 4)
fo.rotation_euler = (Vector((0, 0, 0)) - fo.location).to_track_quat('-Z', 'Y').to_euler()
link(fo)

cam = bpy.data.cameras.new('Kamera')
cam.lens = 60
cam.dof.use_dof = True
cam.dof.aperture_fstop = 5.6
co = bpy.data.objects.new('Kamera', cam)
co.location = (0.12, -0.18, 5.55)
co.rotation_euler = (math.radians(4), 0, 0)
link(co)
scene.camera = co
focus = bpy.data.objects.new('Fokus', None)
focus.location = (BX, BY, 0.5)
link(focus)
cam.dof.focus_object = focus

# ---------- Rendern ----------
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = args.samples
scene.cycles.use_denoising = True
try:
    scene.cycles.denoiser = 'OPENIMAGEDENOISE'
except Exception:
    pass
scene.cycles.max_bounces = 8
scene.cycles.transmission_bounces = 8
scene.render.threads_mode = 'FIXED'
scene.render.threads = args.threads
scene.render.resolution_x = args.size
scene.render.resolution_y = args.size
scene.render.resolution_percentage = 100
try:
    scene.view_settings.view_transform = 'AgX'
except Exception:
    pass
for look in ('AgX - Medium High Contrast', 'Medium High Contrast', 'AgX - Base Contrast'):
    try:
        scene.view_settings.look = look
        print('Look:', look)
        break
    except Exception:
        pass
scene.view_settings.exposure = -0.2
out_dir = os.path.abspath(args.out)
os.makedirs(out_dir, exist_ok=True)
png = os.path.join(out_dir, '_render.png')
scene.render.image_settings.file_format = 'PNG'
scene.render.filepath = png
print(f'Rendere {args.size}x{args.size}, {args.samples} Samples, {args.threads} Threads …', flush=True)
bpy.ops.render.render(write_still=True)
print('fertig:', png, flush=True)
