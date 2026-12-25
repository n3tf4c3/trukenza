"""Os personagens do Trukenza: corpo de malha contínua e rosto articulado.

    blender -b --factory-startup -P assets/blender/personagens.py [-- --previa caminho.png [--rosto] [--rascunho]]

`--rascunho` monta só os `--personagens` pedidos e não exporta: para olhar uma mudança em poucos segundos.

Gera apps/web/public/modelos/personagens.glb com, para cada personagem (`neymt`, `presuntinho`,
`moleti`, `baiaca`, `luistesoura`, `sardinha`, `gordodofusca`, `tiba`, `negon`):

- `corpo`: tronco, braços com mãos, pernas e sapatos numa malha só, em pose A (braços abertos em `ARM_ANGLE`).
  O jogo (`apps/web/src/scene/rig.ts`) põe os ossos e calcula os pesos pela posição, então ombro, cotovelo,
  pulso, quadril e joelho dobram sem emendas. As medidas do esqueleto vão nos `extras` do nó
  (`ombro`, `quadril`, `cabeca`): o jogo as lê de lá, sem repetir números;
- `cabeca`, `nariz`, `sobr_esq/dir`, `olho_esq/dir` (branco), `iris_esq/dir`, `palpebra_esq/dir` (de cima) e
  `palpebra_inf_esq/dir`: cada nó tem a origem no seu ponto de giro, em relação ao centro da cabeça. `bigode`
  e `cauda` só em quem tem. A boca é desenhada pelo jogo (`mouth.ts`), porque muda de forma o tempo todo.

Medidas (metros, origem no quadril): ombros a 0,52; braço 0,25 + antebraço 0,24; joelho a −0,42; tornozelo a
−0,84; sola a −0,93; pescoço a 0,62 e centro da cabeça em 0,62 + R.

O boneco olha para −z. Inspirações do briefing sem reproduzir pessoas reais, personagens ou marcas.
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bmesh  # noqa: E402
import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402
from mathutils.bvhtree import BVHTree  # noqa: E402

from lib import P, apply_all, box, cyl, export, join, lathe, mat, paint, reset, sphere as full_sphere, srgb, torus  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'apps', 'web', 'public', 'modelos', 'personagens.glb')

reset()

ARGV = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
DRAFT = '--rascunho' in ARGV
ONLY = ARGV[ARGV.index('--personagens') + 1].split(',') if '--personagens' in ARGV else None

SHOULDER_Y, UPPER_ARM, FOREARM = 0.52, 0.25, 0.24
KNEE_Y, ANKLE_Y, SOLE_Y = -0.42, -0.84, -0.93
ARM_ANGLE = math.radians(50)


def sphere(name, center, radii, material, **kw):
    """Peças pequenas vistas à distância da mesa: normais suaves sem centenas de faces invisíveis.

    Partes com resolução explícita (crânio, cabelo e detalhes de identidade) conservam seu orçamento.
    Só o elenco usa esta resolução; o helper dos cenários permanece intacto.
    """
    kw.setdefault('segments', 16)
    kw.setdefault('rings', 12)
    return full_sphere(name, center, radii, material, **kw)


def tube(name, points, radii, material, sides=10, **kw):
    """Tubo suave por uma sequência de pontos do jogo, com raio por ponto (sobrancelha, bigode, pena, alça)."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    pts = [Vector(p) for p in points]
    rings = []
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        ref = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
        u = t.cross(ref).normalized()
        v = t.cross(u).normalized()
        r = radii[i] if isinstance(radii, (list, tuple)) else radii
        rings.append([bm.verts.new(P(*(p + (u * math.cos(2 * math.pi * k / sides) + v * math.sin(2 * math.pi * k / sides)) * r)))
                      for k in range(sides)])
    for a, b in zip(rings, rings[1:]):
        for k in range(sides):
            bm.faces.new((a[k], a[(k + 1) % sides], b[(k + 1) % sides], b[k]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    for poly in me.polygons:
        poly.use_smooth = True
    o.data.materials.append(material)
    paint(o, kw.get('tint', (1, 1, 1)))
    return o


def arc(center, radius, a0, a1, n=8, plane='xy', bulge=0.0):
    """Pontos num arco (para tubos). `plane='xy'` fica de frente para a câmera; `bulge` empurra o meio para −z."""
    pts = []
    for i in range(n):
        t = i / (n - 1)
        a = a0 + (a1 - a0) * t
        x = center[0] + math.cos(a) * radius
        y = center[1] + math.sin(a) * radius
        z = center[2] - bulge * math.sin(math.pi * t)
        pts.append((x, y, z) if plane == 'xy' else (x, center[1], center[2] + math.sin(a) * radius))
    return pts


def paint_fn(obj, fn):
    """Cor por canto, calculada pela posição no jogo (xadrez, listras, macacão). Aplica os modificadores antes."""
    obj = apply_all([obj])[0]
    me = obj.data
    col = me.color_attributes.get('Col') or me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER')
    for poly in me.polygons:
        c = sum((me.vertices[v].co for v in poly.vertices), Vector()) / len(poly.vertices)
        g = (c.x, c.z, -c.y)
        rgb = fn(*g)
        for li in poly.loop_indices:
            col.data[li].color = (*rgb, 1.0) if len(rgb) == 3 else rgb
    me.color_attributes.active_color = col
    return obj


def lin(hexcolor):
    return srgb(hexcolor)[:3]


# ---------------------------------------------------------------- formas orgânicas
def loft(name, sections, material, verts=28):
    """Volume por seções elípticas empilhadas: [(y, meia largura, meia profundidade, z do centro)], de baixo para cima."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    rings = [[bm.verts.new(P(math.cos(2 * math.pi * k / verts) * rx, y, z + math.sin(2 * math.pi * k / verts) * rz))
              for k in range(verts)] for y, rx, rz, z in sections]
    for a, b in zip(rings, rings[1:]):
        for k in range(verts):
            bm.faces.new((a[k], a[(k + 1) % verts], b[(k + 1) % verts], b[k]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(material)
    paint(o, (1, 1, 1))
    return o


def union(name, objs, voxel=0.012, smooth=6, ratio=0.3, factor=0.7):
    """Funde volumes sobrepostos numa pele só, lisa e econômica (voxels, suavização e simplificação)."""
    o = join(name, objs)
    m = o.modifiers.new('fundir', 'REMESH')
    m.mode, m.voxel_size, m.use_smooth_shade = 'VOXEL', voxel, True
    if smooth:
        s = o.modifiers.new('amaciar', 'SMOOTH')
        s.factor, s.iterations = factor, smooth
    d = o.modifiers.new('simplificar', 'DECIMATE')
    d.ratio = ratio
    o = apply_all([o])[0]
    o.name = o.data.name = name
    for p in o.data.polygons:
        p.use_smooth = True
    paint(o, (1, 1, 1))
    return o


def game(co):
    """Blender → jogo."""
    return Vector((co.x, co.z, -co.y))


def shade(obj, spots):
    """Tinge suavemente a pele por vértice: [(centro, raio, cor)] (rubor, orelhas, ponta do nariz)."""
    me = obj.data
    col = me.color_attributes['Col']
    tones = []
    for v in me.vertices:
        g = game(v.co)
        rgb = [1.0, 1.0, 1.0]
        for c, r, tone in spots:
            k = math.exp(-((g - Vector(c)).length / r) ** 2 * 1.6)
            for i in range(3):
                rgb[i] *= 1 + (tone[i] - 1) * k
        tones.append(rgb)
    for loop in me.loops:
        col.data[loop.index].color = (*tones[loop.vertex_index], 1.0)
    return obj


def cut(obj, planes, region=None):
    """Corta a malha em planos (ponto, normal no jogo), só nas faces de `region`: listras de borda limpa."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    for co, no in planes:
        faces = [f for f in bm.faces if region is None or region(game(f.calc_center_median()))]
        geom = list({e for f in faces for e in f.edges} | {v for f in faces for v in f.verts}) + faces
        n = Vector(no)
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=P(*co), plane_no=P(*n), dist=1e-5)
        # Polígonos côncavos do corte anterior confundiriam o próximo plano e a cor pelo centro.
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bm.to_mesh(obj.data)
    bm.free()
    return obj


def surface(objs):
    """Superfície para apoiar detalhes: devolve z(x, y) da frente (ou das costas) do volume."""
    verts, polys = [], []
    for o in objs:
        base = len(verts)
        verts += [o.matrix_world @ v.co for v in o.data.vertices]
        polys += [[base + i for i in p.vertices] for p in o.data.polygons]
    tree = BVHTree.FromPolygons(verts, polys)

    def z(x, y, back=False):
        hit = tree.ray_cast(P(x, y, 2 if back else -2), P(0, 0, -1 if back else 1))[0]
        if hit is None:
            hit = tree.find_nearest(P(x, y, 0.2 if back else -0.2))[0]
        return game(hit).z
    return z


def pivot(obj, at):
    """Origem do objeto no ponto de giro `at` (jogo), sem mover a malha."""
    obj = apply_all([obj])[0]
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    obj.data.transform(__import__('mathutils').Matrix.Translation(-P(*at)))
    obj.location = P(*at)
    return obj


def ball(name, center, radii, material, n=20):
    """Esfera de apoio para fusões (a resolução final vem da simplificação)."""
    return full_sphere(name, center, radii, material, segments=n, rings=n - 6)


def on_arm(side, x, y, z, sx):
    """Do braço pendurado (origem no ombro, −y até a mão, polegar em −z) para a pose A."""
    a = side * ARM_ANGLE
    return (side * sx + x * math.cos(a) - y * math.sin(a), SHOULDER_Y + x * math.sin(a) + y * math.cos(a), z)


def arm_coords(g, sx):
    """Distância ao longo do braço a partir do ombro e afastamento acima do eixo dele."""
    dx, dy = abs(g.x) - sx, g.y - SHOULDER_Y
    return dx * math.sin(ARM_ANGLE) - dy * math.cos(ARM_ANGLE), dx * math.cos(ARM_ANGLE) + dy * math.sin(ARM_ANGLE)


def in_arm(g, sx):
    s, up = arm_coords(g, sx)
    return s > 0.055 and up > -0.1


SKIN_TONES = {'neymt': '#e9b48f', 'presuntinho': '#ffb3c1', 'moleti': '#e0a376', 'baiaca': '#7a4a2c',
              'luistesoura': '#d8a077', 'sardinha': '#84929d', 'gordodofusca': '#ad734d', 'tiba': '#c78c64', 'negon': '#633d2a'}
HEAD_R = {'neymt': 0.22, 'presuntinho': 0.25, 'moleti': 0.22, 'baiaca': 0.22, 'luistesoura': 0.23, 'sardinha': 0.235, 'gordodofusca': 0.25, 'tiba': 0.23, 'negon': 0.30}

# Silhueta de cada um: ombro e quadril (pivôs), largura, profundidade, barriga e grossura dos membros;
# rosto: largura do queixo, altura do queixo e tamanho das bochechas e do nariz.
SHAPE = {
    'neymt':        dict(sx=0.180, hx=0.090, w=0.94, d=0.95, belly=0.00, limb=0.94, jaw=0.92, chin=1.05, cheek=0.95, nose=0.95),
    'presuntinho':  dict(sx=0.212, hx=0.105, w=1.16, d=1.20, belly=0.05, limb=1.14, jaw=1.16, chin=0.90, cheek=1.25, nose=1.0),
    'moleti':       dict(sx=0.195, hx=0.095, w=1.02, d=1.00, belly=0.01, limb=1.00, jaw=1.02, chin=1.08, cheek=1.00, nose=1.12),
    'baiaca':       dict(sx=0.188, hx=0.095, w=0.98, d=0.98, belly=0.00, limb=0.97, jaw=0.98, chin=1.00, cheek=1.05, nose=1.15),
    'luistesoura':  dict(sx=0.186, hx=0.095, w=0.98, d=1.02, belly=0.02, limb=0.96, jaw=0.96, chin=1.02, cheek=1.05, nose=1.10),
    'sardinha':     dict(sx=0.172, hx=0.088, w=0.90, d=0.94, belly=0.01, limb=0.92, jaw=1.06, chin=0.86, cheek=1.10, nose=1.0),
    'gordodofusca': dict(sx=0.262, hx=0.125, w=1.42, d=1.42, belly=0.07, limb=1.28, jaw=1.16, chin=0.98, cheek=1.35, nose=1.20),
    'tiba':         dict(sx=0.204, hx=0.098, w=1.07, d=1.02, belly=0.00, limb=1.06, jaw=1.06, chin=1.06, cheek=0.95, nose=1.05),
    'negon':        dict(sx=0.154, hx=0.080, w=0.80, d=0.84, belly=0.00, limb=0.80, jaw=0.94, chin=1.00, cheek=1.00, nose=1.10),
}

parts = []
# Superfícies do personagem em montagem, para apoiar estampas, botões e barba.
front = back = face_z = None


def torso_volume(k, m):
    w, d, b = k['w'], k['d'], k['belly']
    rows = [(-0.062, .172, .134, .003), (-0.045, .178, .140, .004), (0.05, .172, .140, .002), (0.16, .166, .136, 0),
            (0.28, .176, .138, 0), (0.38, .184, .136, .002), (0.46, .172, .122, .006), (0.52, .135, .100, .008),
            (0.575, .080, .074, .008), (0.61, .060, .060, .006)]
    out = []
    for y, rx, rz, z in rows:
        fat = b * math.exp(-((y - 0.10) / 0.17) ** 2)
        blend = max(0.0, min(1.0, (0.60 - y) / 0.12))  # o pescoço não engorda junto
        out.append((y, rx * (1 + (w - 1) * blend) + fat * 0.5, rz * (1 + (d - 1) * blend) + fat * 0.5, z - fat * 0.55))
    return loft('tronco', out, m)


def hand(cid, side, sx, m, scale=1.0, paw=False):
    """Mão relaxada: palma, quatro dedos em concha e polegar."""
    q = lambda x, y, z: on_arm(side, x * scale, -(UPPER_ARM + FOREARM) + (y + UPPER_ARM + FOREARM) * scale, z * scale, sx)  # noqa: E731
    f = 1.25 if paw else 1.0
    v = [tube('pulso', [q(0, -0.40, 0), q(0, -0.47, 0), q(0, -0.52, 0)], [0.031 * scale, 0.029 * scale, 0.034 * scale], m, sides=12)]
    palm = [tube('palma', [q(0, -0.505, 0.018), q(-side * 0.004, -0.545, 0.02), q(-side * 0.008, -0.575, 0.018)], [0.026 * scale, 0.029 * scale, 0.024 * scale], m, sides=10),
            tube('palma', [q(0, -0.505, -0.016), q(-side * 0.004, -0.545, -0.018), q(-side * 0.008, -0.575, -0.016)], [0.026 * scale, 0.029 * scale, 0.024 * scale], m, sides=10)]
    v += palm
    zs = (-0.030, 0.0, 0.030) if paw else (-0.034, -0.0115, 0.0115, 0.033)
    for i, z in enumerate(zs):
        long = 1.0 if 0 < i < len(zs) - 1 else 0.88
        pts = [(-side * 0.004, -0.565), (-side * 0.010, -0.565 - 0.034 * long), (-side * 0.028, -0.565 - 0.058 * long), (-side * 0.046, -0.565 - 0.066 * long)]
        v.append(tube('dedo', [q(x, y, z * (1 + 0.12 * j)) for j, (x, y) in enumerate(pts)],
                      [0.0145 * f * scale, 0.0142 * f * scale, 0.0135 * f * scale, 0.0105 * f * scale], m, sides=8))
    v.append(tube('polegar', [q(0, -0.515, -0.026), q(-side * 0.012, -0.545, -0.052), q(-side * 0.026, -0.575, -0.060), q(-side * 0.032, -0.590, -0.058)],
                  [0.018 * f * scale, 0.0165 * f * scale, 0.0145 * f * scale, 0.011 * f * scale], m, sides=8))
    return union(f'{cid}_mao', v, voxel=0.0055, smooth=3, ratio=0.075, factor=0.5)


def eye_shell(name, r, material, upper, lash):
    """Pálpebra: meia esfera com o polo em ±y; girando em x ela desce sobre o olho. A de cima leva a linha dos cílios."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    sg = 1 if upper else -1
    rings = []
    for j in range(7):
        t = (math.pi / 2) * j / 6
        rings.append([bm.verts.new(P(r * math.sin(t) * math.sin(2 * math.pi * k / 20), sg * r * math.cos(t), -r * math.sin(t) * math.cos(2 * math.pi * k / 20)))
                      for k in range(20)] if j else [bm.verts.new(P(0, sg * r, 0))])
    for a, b in zip(rings, rings[1:]):
        for k in range(20):
            k2 = (k + 1) % 20
            bm.faces.new((a[0], b[k], b[k2]) if len(a) == 1 else (a[k], b[k], b[k2], a[k2]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    # A meia esfera é aberta: garante as normais para fora.
    if sum(f.normal.dot(f.calc_center_median()) for f in bm.faces) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(material)
    for p in me.polygons:
        p.use_smooth = True
    paint(o, (0.93, 0.86, 0.84))
    pts = [(r * 1.01 * math.sin(a), 0.0, -r * 1.01 * math.cos(a)) for a in [math.radians(-82 + 164 * i / 12) for i in range(13)]]
    rim = tube('borda', pts, [r * (0.045 + (0.055 if upper else 0.0) * math.sin(math.pi * i / 12)) for i in range(13)], material, sides=6,
               tint=lash if upper else (0.86, 0.72, 0.68))
    return join(name, [o, rim])


def iris_disc(name, r, material, color, slit=False):
    """Íris e pupila numa calota sobre o globo, com o brilho; cores nos vértices, um material só."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    n = 24
    angles = [0.0, 0.14, 0.27, 0.271, 0.40, 0.52, 0.521, 0.59]
    base = Vector(lin(color))
    tone = {0: (.004, .003, .003), 1: (.004, .003, .003), 2: (.004, .003, .003), 3: tuple(base * 1.35), 4: tuple(base), 5: tuple(base * .2), 6: tuple(base * .16)}
    if slit:
        tone.update({0: tuple(base * 1.5), 1: tuple(base * 1.4), 2: tuple(base * 1.4)})
    rings = [[bm.verts.new(P(0, 0, -r))]]
    for a in angles[1:]:
        rings.append([bm.verts.new(P(r * math.sin(a) * math.cos(2 * math.pi * k / n), r * math.sin(a) * math.sin(2 * math.pi * k / n), -r * math.cos(a))) for k in range(n)])
    colors = []

    def patch(ax, ay, rx, ry, lift, rgb, m=14):
        """Elipse apoiada no globo, centrada nos ângulos (ax, ay)."""
        def at(f, k):
            t = 2 * math.pi * k / m
            return bm.verts.new(P(*(Vector((math.sin(ax + f * rx * math.cos(t)), math.sin(ay + f * ry * math.sin(t)), -1)).normalized() * r * lift)))
        # Em anéis, para acompanhar a curva: um polígono só afundaria no globo e mostraria apenas o contorno.
        outer, inner, mid = [at(1, k) for k in range(m)], [at(0.5, k) for k in range(m)], at(0, 0)
        for k in range(m):
            k2 = (k + 1) % m
            bm.faces.new((outer[k], outer[k2], inner[k2], inner[k]))
            bm.faces.new((inner[k], inner[k2], mid))
            colors.extend((rgb, rgb))
    for j, (a, b) in enumerate(zip(rings, rings[1:])):
        for k in range(n):
            k2 = (k + 1) % n
            bm.faces.new((a[0], b[k], b[k2]) if len(a) == 1 else (a[k], b[k], b[k2], a[k2]))
            colors.append(tone[j])
    if slit:
        patch(0, 0, 0.17, 0.42, 1.012, (.004, .003, .003))
    patch(-0.17, 0.19, 0.105, 0.115, 1.03, (1.6, 1.6, 1.6))
    patch(0.16, -0.17, 0.05, 0.05, 1.03, (.8, .8, .8), 10)
    bm.faces.ensure_lookup_table()
    for f in bm.faces:
        if f.normal.length and True:
            f.normal_update()
            if f.normal.dot(f.calc_center_median()) < 0:
                f.normal_flip()
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(material)
    paint(o, (1, 1, 1))
    col = me.color_attributes['Col']
    for p, rgb in zip(me.polygons, colors):
        p.use_smooth = True
        for li in p.loop_indices:
            col.data[li].color = (*[min(1.0, c) for c in rgb], 1.0)
    return o


def build(cid, *, shirt, shirt_fn=None, cuts=None, sleeve_cuts=None, sleeve_fn=None, pants, shoe, sleeve_skin=False, extras_torso=None,
          extras_head=None, eye_color='#5a3a22', brow='#3a2414', boots=None, platform=False, feline=False, short_sleeves=False,
          whiskers=None, tail=None, blush=(1.0, 0.74, 0.70), brow_size=1.0, open_collar=False):
    global front, back, face_z
    if DRAFT and ONLY and cid not in ONLY:
        return
    R, k = HEAD_R[cid], SHAPE[cid]
    sx, hx, limb = k['sx'], k['hx'], k['limb']
    skin = mat(f'{cid}_pele', SKIN_TONES[cid], rough=0.72)
    shirt_m = mat(f'{cid}_camisa', '#ffffff' if shirt_fn else shirt[0], rough=shirt[1], metal=shirt[2] if len(shirt) > 2 else 0.0)
    pants_m = mat(f'{cid}_calca', pants, rough=0.8)
    shoe_m = mat(f'{cid}_sapato', shoe, rough=0.4, metal=0.6 if platform else 0.0)
    b = []

    # ---------- camisa: tronco, ombros e mangas numa peça só
    v = [torso_volume(k, shirt_m)]
    end = 0.155 if short_sleeves else 0.46
    for side in (-1, 1):
        v.append(ball('ombro', (side * (sx - 0.012), SHOULDER_Y - 0.012, 0.004), (0.074 * limb, 0.070 * limb, 0.074 * limb), shirt_m))
        v.append(ball('trapezio', (side * sx * 0.55, SHOULDER_Y + 0.012, 0.012), (0.085 * k['w'], 0.050, 0.062), shirt_m))
        ss = [0.0, 0.10, 0.155] if short_sleeves else [0.0, 0.10, 0.22, 0.27, 0.38, 0.46]
        rs = [0.068, 0.067, 0.070] if short_sleeves else [0.066, 0.061, 0.053, 0.053, 0.049, 0.044]
        v.append(tube('manga', [on_arm(side, 0, -s, 0, sx) for s in ss], [r * limb for r in rs], shirt_m, sides=16))
    torso = union('camisa', v, voxel=0.0125, smooth=7, ratio=0.15)
    front = back = None
    z_of = surface([torso])
    front, back = (lambda x, y: z_of(x, y)), (lambda x, y: z_of(x, y, True))
    if shirt_fn:  # a estampa muda de direção na costura da manga: borda limpa ali também
        for side in (-1, 1):
            cut(torso, [(on_arm(side, 0, -0.055, 0, sx), Vector((side * math.sin(ARM_ANGLE), -math.cos(ARM_ANGLE), 0)))],
                lambda g, side=side: g.x * side > 0 and arm_coords(g, sx)[1] > -0.13)
    if cuts:
        cut(torso, cuts, lambda g: not in_arm(g, sx))
    if sleeve_cuts:
        for side in (-1, 1):
            d = Vector((side * math.sin(ARM_ANGLE), -math.cos(ARM_ANGLE), 0))
            cut(torso, [(on_arm(side, 0, -s, 0, sx), d) for s in sleeve_cuts], lambda g, side=side: g.x * side > 0 and in_arm(g, sx))
    if shirt_fn:
        def color(x, y, z):
            g = Vector((x, y, z))
            return (sleeve_fn or (lambda s: shirt_fn(0, s, 0)))(arm_coords(g, sx)[0]) if in_arm(g, sx) else shirt_fn(x, y, z)
        torso = paint_fn(torso, color)
    b.append(torso)
    for side in (-1, 1):
        a = Vector(on_arm(side, 0, 0, 0, sx))
        d = Vector((side * math.sin(ARM_ANGLE), -math.cos(ARM_ANGLE), 0))
        if short_sleeves:
            ps = [0.10, 0.17, 0.26, 0.36, 0.45]
            b.append(tube('antebraco', [tuple(a + d * s) for s in ps], [r * limb for r in (0.047, 0.049, 0.043, 0.041, 0.033)], skin, sides=14))
            b.append(tube('barra_manga', [tuple(a + d * s) for s in (0.143, 0.150, 0.165, 0.171)], [r * limb for r in (0.066, 0.0715, 0.0715, 0.066)], mat('tiba_barra', '#202126'), sides=16))
        elif not sleeve_skin:
            b.append(tube('punho', [tuple(a + d * s) for s in (0.434, 0.440, 0.466, 0.472)], [r * limb for r in (0.040, 0.0475, 0.0475, 0.038)], shirt_m, sides=16,
                          tint=(0.82, 0.82, 0.82) if not shirt_fn else tuple(0.85 * c for c in (sleeve_fn or (lambda s: shirt_fn(0, s, 0)))(0.40))))
        b.append(hand(cid, side, sx, skin, scale=0.9 + 0.12 * limb, paw=feline))
    b.append(shade(tube('pescoco', [(0, 0.54, 0.008), (0, 0.60, 0.006), (0, 0.66, 0.0), (0, 0.72, 0.0)], [0.062, 0.056, 0.055, 0.058], skin, sides=18),
                   [((0, 0.68, -0.04), 0.07, (0.80, 0.70, 0.68))]))
    if extras_torso:
        b.extend(extras_torso(k))

    # ---------- calça e sapatos
    v = [ball('quadris', (0, -0.055, 0.004), (0.145 * k['w'] + k['belly'] * 0.3, 0.100, 0.120 * k['d'] + k['belly'] * 0.2), pants_m)]
    for side in (-1, 1):
        v.append(tube('perna', [(side * hx, 0.0, 0), (side * hx, -0.14, -0.002), (side * hx, -0.30, -0.004), (side * hx, KNEE_Y, -0.006), (side * hx, -0.56, 0.0),
                                (side * hx, -0.74, 0.002), (side * hx, -0.83, 0.002)],
                      [r * limb for r in (0.076, 0.081, 0.073, 0.067, 0.063, 0.060, 0.064)], pants_m, sides=16))
    b.append(union('calca', v, voxel=0.0145, smooth=6, ratio=0.18))
    for side in (-1, 1):
        x = side * hx
        if boots:
            boot_m = mat(f'{cid}_bota', boots, rough=0.45)
            b.append(tube('cano', [(x, -0.655, 0), (x, -0.66, 0), (x, -0.74, 0.002), (x, -0.86, 0.004)], [0.066, 0.079, 0.074, 0.066], boot_m, sides=16))
            shoe_m = boot_m
        lift = 0.028 if platform else 0.0
        v = [ball('calcanhar', (x, -0.875 + lift, 0.012), (0.049, 0.052, 0.058), shoe_m),
             ball('peito_pe', (x, -0.880 + lift, -0.045), (0.050, 0.046, 0.070), shoe_m),
             ball('bico', (x + side * 0.004, -0.893 + lift, -0.112), (0.056, 0.036, 0.064), shoe_m)]
        shoe_o = union('sapato', v, voxel=0.0105, smooth=4, ratio=0.16)
        sole = [ball('sola_a', (x, 0, 0.012), (0.054, 0.05, 0.062), mat('sola', '#2a1c14', rough=0.8)), ball('sola_b', (x + side * 0.004, 0, -0.108), (0.061, 0.05, 0.072), mat('sola', '#2a1c14')),
                ball('sola_c', (x, 0, -0.05), (0.053, 0.05, 0.075), mat('sola', '#2a1c14'))]
        sole = union('sola', sole, voxel=0.011, smooth=2, ratio=0.08)
        for vert in sole.data.vertices:  # sola chata, de borda reta
            vert.co.z = max(SOLE_Y, min(SOLE_Y + 0.022 + lift, SOLE_Y + 0.011 + lift / 2 + vert.co.z * (2 + 6 * lift / 0.028 * 0.5)))
        b += [shoe_o, sole]
    corpo = join(f'{cid}_corpo', b)
    corpo = pivot(corpo, (0, 0, 0))
    corpo['ombro'], corpo['quadril'], corpo['cabeca'] = sx, hx, R
    parts.append(corpo)
    if tail:
        parts.append(pivot(join(f'{cid}_cauda', tail()), (0, 0.03, 0.12)))

    # ---------- cabeça: crânio, maxilar, bochechas, queixo e orelhas numa pele só
    j, c, ch = k['jaw'], k['chin'], k['cheek']
    v = [ball('cranio', (0, 0.06 * R, 0.02 * R), (0.97 * R, 0.95 * R, 0.96 * R), skin, 28),
         ball('maxilar', (0, -0.36 * R * c, -0.10 * R), (0.76 * R * j, 0.62 * R, 0.76 * R), skin, 24),
         ball('queixo', (0, -0.74 * R * c, -0.46 * R), (0.32 * R * j, 0.22 * R, 0.28 * R), skin)]
    for side in (-1, 1):
        v.append(ball('bochecha', (side * 0.44 * R * j, -0.30 * R, -0.58 * R), (0.34 * R * ch, 0.29 * R * ch, 0.29 * R), skin))
        if not feline and cid != 'presuntinho':
            v.append(ball('orelha', (side * 0.99 * R, -0.02 * R, 0.08 * R), (0.10 * R, 0.25 * R, 0.17 * R), skin))
            v.append(ball('lobulo', (side * 0.95 * R, -0.20 * R, 0.04 * R), (0.08 * R, 0.11 * R, 0.10 * R), skin))
    head = union('pele_cabeca', v, voxel=0.0125, smooth=6, ratio=0.26)
    face_z = surface([head])
    shade(head, [((side * 0.50 * R, -0.28 * R, -0.80 * R), 0.34 * R, blush) for side in (-1, 1)]
          + [((side * 1.05 * R, -0.02 * R, 0.04 * R), 0.20 * R, blush) for side in (-1, 1)])
    h = [head]
    if extras_head:
        h.extend(extras_head(R, skin))

    # ---------- olhos: globo, íris que gira e duas pálpebras
    er = 0.056 * (R / 0.22) ** 0.75
    ex, ey = 0.385 * R, 0.13 * R
    ez = max(face_z(side * ex, ey) for side in (-1, 1)) + er * 0.52
    white = mat('olho_branco', '#fdfaf3', rough=0.2)
    iris_m = mat(f'{cid}_iris', '#ffffff', rough=0.2)
    lash = (0.10, 0.07, 0.07)
    names = {-1: 'esq', 1: 'dir'}
    for side in (-1, 1):
        at = P(side * ex, ey, ez)
        s = names[side]
        o = full_sphere(f'{cid}_olho_{s}', (0, 0, 0), (er, er, er), white, segments=20, rings=14)
        o.location = at
        i = iris_disc(f'{cid}_iris_{s}', er * 1.008, iris_m, eye_color, slit=feline)
        i.location = at
        up = eye_shell(f'{cid}_palpebra_{s}', er * 1.055, skin, True, lash)
        up.location = at
        low = eye_shell(f'{cid}_palpebra_inf_{s}', er * 1.045, skin, False, lash)
        low.location = at
        parts.extend([o, i, up, low])
        # Sobrancelha: arco cheio que afina para fora, com o giro no meio.
        bx, by = side * ex, ey + er * 1.42
        pts, rad = [], []
        for q in range(8):
            t = q / 7 - 0.5  # de dentro para fora
            x = bx + side * t * er * 1.95
            y = by + er * 0.30 * (0.25 - t * t) * 2 - er * 0.10 * t
            pts.append((x, y, face_z(x, y) - 0.005))
            rad.append(er * brow_size * (0.10 + 0.13 * math.sin(math.pi * min(1, (q + 1.6) / 8.2))))
        o = tube(f'{cid}_sobr_{s}', pts, rad, mat(f'{cid}_sobrancelha', brow, rough=0.9), sides=8)
        parts.append(pivot(o, (bx, by, face_z(bx, by))))

    # ---------- nariz (mexe sozinho) e bigode (acompanha a boca)
    nose = [o for o in h if o.name.startswith(('focinho', 'narina', 'nariz'))]
    h = [o for o in h if o not in nose]
    if not nose:
        s, ny = R * k['nose'], -0.17 * R
        nz = face_z(0, ny)
        nv = [ball('nariz_ponta', (0, ny, nz - 0.06 * s), (0.135 * s, 0.115 * s, 0.145 * s), skin),
              ball('nariz_ponte', (0, ny + 0.17 * s, nz + 0.01 * s), (0.075 * s, 0.17 * s, 0.075 * s), skin)]
        nv += [ball('nariz_asa', (side * 0.11 * s, ny - 0.02 * s, nz - 0.005 * s), (0.075 * s, 0.07 * s, 0.085 * s), skin) for side in (-1, 1)]
        nose = [shade(union('nariz', nv, voxel=0.0065, smooth=4, ratio=0.30), [((0, ny, nz - 0.2 * s), 0.17 * s, tuple((1 + x) / 2 for x in blush))])]
    parts.append(pivot(join(f'{cid}_nariz', nose), (0, -0.17 * R, face_z(0, -0.17 * R))))
    if whiskers:
        parts.append(pivot(join(f'{cid}_bigode', whiskers(R)), (0, -0.30 * R, face_z(0, -0.30 * R))))
    parts.append(pivot(join(f'{cid}_cabeca', h), (0, 0, 0)))


def on(x, y, off=0.006):
    """Ponto apoiado na frente da camisa."""
    return (x, y, front(x, y) - off)


def tuft(name, points, r, material, sides=8):
    """Mecha: grossa na raiz, fina na ponta."""
    n = len(points)
    return tube(name, points, [r * (1.0 - 0.82 * (i / (n - 1)) ** 1.5) for i in range(n)], material, sides=sides)


def ring(name, y, rx, rz, r, material, z=0.006, n=28, dip=0.0, **kw):
    """Gola: anel elástico em volta do pescoço, mais baixo na frente (`dip`)."""
    pts = [(math.sin(2 * math.pi * i / n) * rx, y - dip * (0.5 + 0.5 * math.cos(2 * math.pi * i / n)), z - math.cos(2 * math.pi * i / n) * rz) for i in range(n + 1)]
    return tube(name, pts, r, material, sides=8, **kw)


# ======================================================================== NeyMT
FEATHERS = ['#e63946', '#f4a261', '#ffd166', '#06d6a0', '#118ab2', '#9b5de5', '#f15bb5']
GOLD = mat('ouro', '#e8b43a', rough=0.25, metal=1.0)


def neymt_torso(k):
    out = []
    # Gola em V dourada, ombreiras teatrais e cinto.
    for sx in (-1, 1):
        out.append(tube('gola', [on(sx * x, y, 0.004) for x, y in ((0.078, 0.565), (0.060, 0.51), (0.034, 0.44), (0.0, 0.375))], [0.010, 0.014, 0.014, 0.011], GOLD, sides=8))
        out.append(ball('ombreira', (sx * 0.178, 0.566, 0.004), (0.074, 0.026, 0.070), GOLD))
    out.append(ring('cinto', 0.0, 0.176, 0.146, [0.018] * 29, GOLD, z=0.003))
    return out


def neymt_head(R, skin):
    hair = mat('neymt_cabelo', '#1d1410', rough=0.8)
    v = [ball('cabelo', (0, 0.085, 0.040), (R * 1.02, R * 0.76, R * 0.96), hair, 28), ball('nuca', (0, -0.03, 0.075), (R * 0.93, R * 0.70, R * 0.72), hair, 24)]
    for sx in (-1, 1):
        for i in range(3):
            v.append(tuft('mecha', [(sx * (0.10 + 0.045 * i), 0.165 - 0.03 * i, -0.165 + 0.035 * i), (sx * (0.13 + 0.042 * i), 0.13 - 0.03 * i, -0.178 + 0.045 * i), (sx * (0.165 + 0.032 * i), 0.085 - 0.03 * i, -0.150 + 0.05 * i)], 0.028, hair))
    out = [union('cabelo', v, voxel=0.0125, smooth=3, ratio=0.22)]
    out.append(torus('tiara', (0, 0.145, 0.012), R * 0.965, 0.020, GOLD, rot=(0.25, 0, 0)))
    for i, c in enumerate(FEATHERS):
        a = math.radians(-66 + i * 22)
        base = Vector((math.sin(a) * R * 0.75, 0.17 + math.cos(a) * 0.05, 0.06))
        d = Vector((math.sin(a) * 0.7, math.cos(a), 0.18)).normalized()
        pts = [tuple(base + d * (q * 0.062) + Vector((math.sin(a) * 0.006 * q * q, 0, 0.006 * q * q))) for q in range(6)]
        out.append(tube('pena', pts, [0.012, 0.03, 0.038, 0.035, 0.024, 0.006], mat(f'pena{i}', c, rough=0.6), sides=8))
    for sx in (-1, 1):
        out.append(torus('brinco', (sx * R * 1.02, -0.10, 0.012), 0.03, 0.006, GOLD, rot=(0, math.pi / 2, 0)))
    return out


build('neymt', shirt=('#6c22b8', 0.7, 0.08), pants='#2b1640', shoe='#e8b43a', platform=True,
      extras_torso=neymt_torso, extras_head=neymt_head, eye_color='#3f8a4a', brow='#1d1410')

# ======================================================================== Presuntinho
PINK = '#ffb3c1'
DENIM = lin('#3a7cc9')


def pig_shirt(x, y, z):
    # Macacão: quadril e peitilho azuis; braços e costas à mostra, rosados.
    return DENIM if (y < 0.30 or (z < -0.02 and abs(x) < 0.125 and y < 0.47)) else lin(PINK)


def pig_torso(k):
    denim = mat('presuntinho_macacao', '#3a7cc9', rough=0.8)
    out = []
    for sx in (-1, 1):
        pts = [on(sx * 0.10, 0.45, 0.008), on(sx * 0.108, 0.51, 0.010), (sx * 0.122, 0.578, -0.035), (sx * 0.125, 0.592, 0.02)]
        pts += [(sx * x, y, back(sx * x, y) + 0.008) for x, y in ((0.12, 0.53), (0.105, 0.42), (0.085, 0.31))]
        out.append(tube('alca', pts, 0.017, denim, sides=8))
        out.append(ball('botao', on(sx * 0.10, 0.445, 0.020), (0.019, 0.019, 0.010), GOLD, 14))
    out.append(applique('bolso_macacao', [(-0.065, 0.28), (0.065, 0.28), (0.065, 0.375), (-0.065, 0.375)], mat('presuntinho_bolso', '#5b97dc', rough=0.85), 0.005))
    pink = mat('presuntinho_pele', PINK)
    z0 = back(0, 0.10)
    out.append(tube('rabinho', [(0.026 * math.cos(q * 0.9), 0.10 + 0.026 * math.sin(q * 0.9), z0 - 0.01 + 0.0075 * q) for q in range(12)], [0.012 - 0.0005 * q for q in range(12)],
                    pink, sides=8))
    return out


def pig_head(R, skin):
    snout_m = mat('presuntinho_focinho', '#ff8fa8', rough=0.5)
    out = [cyl('focinho', (0, -0.045, face_z(0, -0.045) - 0.030), 0.078, 0.095, snout_m, axis='z', verts=28, bevel=0.028, segments=4, smooth=True)]
    nostril = mat('narina', '#7a2a3c', rough=0.6)
    for sx in (-1, 1):
        out.append(ball('narina', (sx * 0.029, -0.043, face_z(0, -0.045) - 0.077), (0.013, 0.020, 0.008), nostril, 12))
        # Orelhas largas, com a ponta dobrada para a frente.
        out.append(union('orelha_porco', [ball('o', (sx * 0.150, 0.200, -0.005), (0.062, 0.078, 0.034), skin), ball('o', (sx * 0.176, 0.252, -0.030), (0.048, 0.044, 0.034), skin),
                                          ball('o', (sx * 0.188, 0.240, -0.075), (0.032, 0.034, 0.028), skin), ball('o', (sx * 0.192, 0.215, -0.100), (0.017, 0.022, 0.018), skin)],
                         voxel=0.009, smooth=6, ratio=0.3))
        out.append(ball('orelha_interna', (sx * 0.146, 0.202, -0.030), (0.034, 0.042, 0.016), snout_m, 14))
    return out


# ======================================================================== Moleti
RED = lin('#c4432b')
YEL = lin('#e8b04a')
DARK = lin('#5a2418')


def plaid_cell(v, h):
    return DARK if v and h else YEL if v or h else RED


def plaid(x, y, z):
    return plaid_cell(((y + 1) / 0.055) % 4 < 1, ((x + 1.0137) / 0.055) % 2.5 < 0.5)


def plaid_sleeve(s):
    return YEL if ((s + 1) / 0.055) % 2 < 0.5 else RED


PLAID_CUTS = [((0, y, 0), (0, 1, 0)) for i in range(-2, 11) for y in (i * 0.055 - 1 + 18 * 0.055,) if ((y + 1) / 0.055 + 1e-6) % 4 < 1.01]
PLAID_CUTS += [((x, 0, 0), (1, 0, 0)) for n in range(5, 10) for x in (n * 2.5 * 0.055 - 1.0137, (n * 2.5 + 0.5) * 0.055 - 1.0137) if abs(x) < 0.25]
PLAID_CUTS += [((x, 0, 0), (1, 0, 0)) for n in range(-3, 4) for x0 in (7 * 2.5 * 0.055 - 1.0137 + n * 0.1375,) for x in (x0, x0 + 0.0275) if abs(x) < 0.25]
PLAID_SLEEVE = [n * 0.11 - 1 + e for n in range(9, 14) for e in (0, 0.0275) if 0.06 < n * 0.11 - 1 + e < 0.45]


def moleti_torso(k):
    collar = mat('moleti_gola', '#a83420', rough=0.85)
    out = [ring('cinto', 0.0, 0.186, 0.152, 0.021, mat('moleti_cinto', '#5a3018', rough=0.5), z=0.002),
           box('fivela', (0, 0.0, -0.170), (0.088, 0.060, 0.020), GOLD, bevel=0.012, segments=3)]
    for sx in (-1, 1):  # colarinho aberto em duas abas
        out.append(tube('colarinho', [(sx * 0.052, 0.612, 0.045), (sx * 0.074, 0.606, 0.0), (sx * 0.056, 0.588, -0.056), on(sx * 0.050, 0.535, 0.010)], [0.016, 0.019, 0.021, 0.009], collar, sides=8))
    for q in range(4):
        out.append(ball('botao', on(0, 0.47 - q * 0.11, 0.003), (0.011, 0.011, 0.006), mat('botao', '#f0e6d2'), 12))
    # Lenço de campanha no pescoço.
    scarf = mat('moleti_lenco', '#f3ead6', rough=0.95)
    out.append(ring('lenco', 0.592, 0.071, 0.069, 0.017, scarf, dip=0.022))
    out.append(ball('no_lenco', (0, 0.555, -0.094), (0.021, 0.018, 0.016), scarf, 12))
    for sx in (-1, 1):
        out.append(tuft('ponta_lenco', [(sx * 0.008, 0.55, -0.102), on(sx * 0.024, 0.505, 0.012), on(sx * 0.034, 0.462, 0.008)], 0.019, scarf))
    return out


def moleti_head(R, skin):
    hair = mat('moleti_cabelo', '#5b3719', rough=0.85)
    v = [ball('topo', (0, 0.120, 0.034), (R * 1.02, R * 0.60, R * 0.99), hair, 28), ball('nuca', (0, -0.07, 0.115), (0.185, 0.21, 0.125), hair, 24)]
    # Topete penteado de lado, em mechas.
    for i in range(6):
        x = -0.12 + i * 0.045
        v.append(tuft('topete', [(x - 0.03, 0.195 + 0.012 * math.sin(i), -0.09), (x, 0.245 - 0.004 * i, -0.150), (x + 0.045, 0.215 - 0.008 * i, -0.200), (x + 0.088, 0.160 - 0.010 * i, -0.195)], 0.044, hair))
    # O mullet: desce até a nuca e vira nas pontas.
    for i in range(7):
        a = math.radians(-78 + 26 * i)
        x, z = math.sin(a) * 0.165, 0.055 + math.cos(a) * 0.135
        v.append(tuft('ponta', [(x * 0.95, -0.12, z), (x * 1.02, -0.215, z + 0.012), (x * 1.14, -0.275, z + 0.030), (x * 1.30, -0.292, z + 0.055)], 0.046, hair))
    for sx in (-1, 1):
        v.append(tuft('costeleta', [(sx * R * 0.93, 0.06, -0.045), (sx * R * 0.95, -0.02, -0.055), (sx * R * 0.90, -0.085, -0.065)], 0.026, hair))
    return [union('cabelo', v, voxel=0.012, smooth=6, ratio=0.26)]


def moustache(name, color, w, y, r, droop):
    def make(R):
        m = mat(name, color, rough=0.9)
        out = []
        for sx in (-1, 1):
            pts = []
            for q in range(7):
                t = q / 6
                x, yy = sx * w * t, y - droop * t ** 1.8 + 0.006 * math.sin(math.pi * t)
                pts.append((x, yy, face_z(x, yy) - 0.004 - r * 0.55 * (1 - t * 0.6)))
            out.append(tube('fio', pts, [r * (0.72 + 0.55 * math.sin(math.pi * min(1, q / 5.2))) if q < 6 else r * 0.2 for q in range(7)], m, sides=8))
        return out
    return make


# ======================================================================== Baiaca
STRIPES = [lin('#d62828'), lin('#f2c21b'), lin('#2a9d3f'), lin('#1d1d1d')]


def stripes(x, y, z):
    return STRIPES[int((y + 1.0) / 0.06) % 4]


def baiaca_torso(k):
    out = []
    beads = ['#d62828', '#f2c21b', '#2a9d3f', '#fbf6ec']
    for q in range(26):  # fio de contas caindo sobre o peito
        a = 2 * math.pi * q / 26
        front_k = 0.5 + 0.5 * math.cos(a)
        x, y = math.sin(a) * (0.074 + 0.018 * front_k), 0.60 - 0.115 * front_k ** 1.5
        z = min(-math.cos(a) * 0.072, front(x, y) - 0.008) if front_k > 0.45 else 0.006 - math.cos(a) * 0.072
        out.append(full_sphere('conta', (x, y, z), (0.0125, 0.0125, 0.0125), mat(f'conta{q % 4}', beads[q % 4], rough=0.3), segments=8, rings=5))
    return out


def baiaca_head(R, skin):
    hair = mat('baiaca_cabelo', '#1a120d', rough=0.95)
    out = [ball('cabelo', (0, 0.045, 0.045), (R * 1.0, R * 0.80, R * 0.96), hair, 24)]
    # Boina de crochê em faixas, puxada para trás, com caimento.
    cap = lathe('boina', (0, 0.085, 0.045), [(R * 0.99, -0.012), (R * 1.03, 0.0), (R * 1.07, 0.035), (R * 1.22, 0.085), (R * 1.27, 0.12), (R * 1.12, 0.165), (R * 0.70, 0.20), (R * 0.25, 0.212), (0.012, 0.214)],
                mat('baiaca_boina', '#ffffff', rough=0.95), verts=32, subdiv=1)
    cap = paint_fn(cap, lambda x, y, z: STRIPES[[3, 2, 1, 0, 3][min(4, max(0, int((y - 0.071) / 0.045)))]])
    cap.rotation_euler = (math.radians(-13), 0, 0)
    out.append(cap)
    # Tranças curtas saindo da boina.
    for i in range(7):
        a = math.radians(-90 + 30 * i)
        x, z = math.sin(a) * 0.195, 0.05 + math.cos(a) * 0.170
        for j in range(5):
            out.append(full_sphere('tranca', (x * (1 + 0.02 * j), 0.015 - 0.041 * j, z + 0.004 * j), (0.022, 0.026, 0.022), hair, segments=7, rings=5))
    beard = mat('baiaca_barba', '#1a120d', rough=0.95)
    v = []
    for i in range(11):  # barba rente que contorna o queixo
        a = math.radians(-75 + 15 * i)
        x = math.sin(a) * 0.150
        y = -0.105 - 0.085 * math.cos(a) ** 0.8
        v.append(ball('fio', (x, y, face_z(x * 0.92, y) + 0.010), (0.030, 0.034 + 0.010 * math.cos(a), 0.024), beard, 14))
    v.append(ball('fio', (0, -0.205, face_z(0, -0.185) + 0.018), (0.055, 0.034, 0.045), beard, 16))
    out.append(union('barba', v, voxel=0.010, smooth=4, ratio=0.35))
    for sx in (-1, 1):
        out.append(full_sphere('brinco', (sx * R * 1.03, -0.062, 0.006), (0.012, 0.012, 0.012), GOLD, segments=12, rings=8))
    return out


# ======================================================================== Estampas apoiadas na camisa
def drape(me, off, flat=False):
    """Apoia os vértices (x, y) na superfície da camisa, com folga `off`."""
    for v in me.vertices:
        x, y = v.co.x, v.co.y
        v.co = P(x, y, front(x, y) - off)


def applique(name, outline, material, off=0.004):
    """Aplique fino que acompanha a curva da camisa; não fica suspenso diante do peito."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bm.faces.new([bm.verts.new((x, y, 0)) for x, y in outline])
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    size = max(max(p[i] for p in outline) - min(p[i] for p in outline) for i in (0, 1))
    if size > 0.03:
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=min(6, int(size / 0.025) + 1), use_grid_fill=True)
    bm.to_mesh(me)
    bm.free()
    drape(me, off)
    bm = bmesh.new()
    bm.from_mesh(me)
    for f in bm.faces:
        f.normal_update()
        if f.normal.dot(P(0, 0, -1)) < 0:
            f.normal_flip()
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(material)
    for p in me.polygons:
        p.use_smooth = True
    paint(o, (1, 1, 1))
    return o


build('presuntinho', shirt=('#ffffff', 0.7), shirt_fn=pig_shirt, sleeve_fn=lambda s: lin(PINK),
      cuts=[((0, 0.30, 0), (0, 1, 0)), ((0, 0.47, 0), (0, 1, 0)), ((0.125, 0, 0), (1, 0, 0)), ((-0.125, 0, 0), (1, 0, 0)), ((0, 0, -0.02), (0, 0, 1))],
      pants='#3a7cc9', shoe='#5a2e2e', sleeve_skin=True, extras_torso=pig_torso, extras_head=pig_head, eye_color='#3f78cf', brow='#a8485e',
      blush=(1.0, 0.62, 0.66), brow_size=0.85)

build('moleti', shirt=('#ffffff', 0.85), shirt_fn=plaid, sleeve_fn=plaid_sleeve, cuts=PLAID_CUTS, sleeve_cuts=PLAID_SLEEVE, pants='#2f4b7a', shoe='#6b3b1c', boots='#7a4420',
      extras_torso=moleti_torso, extras_head=moleti_head, eye_color='#5d8a35', brow='#3a210f', brow_size=1.15,
      whiskers=moustache('moleti_bigode', '#4a2a12', 0.088, -0.076, 0.020, 0.040))

build('baiaca', shirt=('#ffffff', 0.8), shirt_fn=stripes, sleeve_fn=lambda s: STRIPES[int((s + 1.02) / 0.06) % 4],
      cuts=[((0, i * 0.06 - 1.0, 0), (0, 1, 0)) for i in range(15, 28)], sleeve_cuts=[i * 0.06 - 1.02 for i in range(18, 25)], pants='#f2ede2', shoe='#6b3b1c',
      extras_torso=baiaca_torso, extras_head=baiaca_head, eye_color='#5a3820', brow='#1a120d', blush=(1.12, 0.78, 0.70))

# ======================================================================== Luis Tesoura
APRON = lin('#2f5068')
LINEN = lin('#f0e7d7')


def luis_shirt(x, y, z):
    # Avental sobre camisa de linho; as mangas usam só a cor do tecido.
    return APRON if z < 0.0 and (y < 0.30 or (abs(x) < 0.115 and y < 0.49)) else LINEN


def luis_torso(k):
    leather = mat('luis_couro', '#d99a52', rough=0.7)
    steel = mat('luis_aco', '#dce5eb', rough=0.25, metal=0.8)
    pocket = mat('luis_bolso', '#47708a', rough=0.85)
    out = []
    for sx in (-1, 1):
        pts = [on(sx * 0.095, 0.475), on(sx * 0.100, 0.525, 0.008), (sx * 0.108, 0.580, -0.03), (sx * 0.108, 0.590, 0.02)]
        pts += [(sx * x, y, back(sx * x, y) + 0.006) for x, y in ((0.10, 0.52), (0.075, 0.42), (0.03, 0.31))]
        out.append(tube('avental_alca', pts, 0.0125, leather, sides=8))
        out.append(full_sphere('avental_rebite', on(sx * 0.095, 0.468, 0.012), (0.012, 0.012, 0.006), GOLD, segments=10, rings=8))
    out.append(ring('gola_linho', 0.598, 0.066, 0.064, 0.015, mat('luis_linho', '#fbf4e6', rough=0.9), dip=0.012))
    out.append(applique('bolso_avental', [(-0.115, 0.12), (0.115, 0.12), (0.115, 0.275), (-0.115, 0.275)], pocket, 0.005))
    # Tesoura presa no peito: duas argolas, lâminas cruzadas e parafuso no eixo.
    for x in (-0.078, -0.014):
        out.append(torus('tesoura_argola', on(x, 0.330, 0.012), 0.022, 0.005, leather, rot=(math.pi / 2, 0, 0)))
    out.append(tube('tesoura_lamina', [on(-0.078, 0.352, 0.012), on(-0.046, 0.380, 0.016), on(0.0, 0.452, 0.012)], [0.007, 0.009, 0.001], steel, sides=6))
    out.append(tube('tesoura_lamina', [on(-0.014, 0.352, 0.015), on(-0.046, 0.380, 0.020), on(-0.090, 0.452, 0.014)], [0.007, 0.009, 0.001], steel, sides=6))
    out.append(full_sphere('tesoura_eixo', on(-0.046, 0.380, 0.027), (0.010, 0.010, 0.005), GOLD, segments=12, rings=8))
    comb = mat('luis_pente', '#c9544c', rough=0.55)
    zc = front(0.066, 0.33) - 0.012
    out.append(box('pente_dorso', (0.058, 0.335, zc), (0.012, 0.15, 0.012), comb, bevel=0.004))
    for q in range(9):
        out.append(box('pente_dente', (0.078, 0.274 + q * 0.0152, zc + 0.002), (0.036, 0.005, 0.010), comb, bevel=0.002))
    # Uma toalha pequena dobrada sobre um ombro, com caimento.
    towel = mat('luis_toalha', '#f6efdf', rough=1.0)
    for z in (-0.034, -0.012, 0.012, 0.034):
        pts = [on(0.128 + z * 0.35, 0.40 - abs(z) * 0.4, 0.012), on(0.130 + z * 0.35, 0.49, 0.014), (0.132 + z * 0.35, 0.570, -0.045), (0.132 + z * 0.35, 0.592, 0.01),
               (0.132 + z * 0.35, 0.555, back(0.13, 0.555) + 0.012), (0.130 + z * 0.35, 0.46, back(0.13, 0.46) + 0.012)]
        out.append(tube('toalha', pts, [0.013, 0.015, 0.016, 0.016, 0.015, 0.012], towel, sides=8))
    return out


build('luistesoura', shirt=('#ffffff', 0.85), shirt_fn=luis_shirt, sleeve_fn=lambda s: LINEN,
      cuts=[((0, 0.30, 0), (0, 1, 0)), ((0, 0.49, 0), (0, 1, 0)), ((0.115, 0, 0), (1, 0, 0)), ((-0.115, 0, 0), (1, 0, 0)), ((0, 0, 0), (0, 0, 1))],
      pants='#34495a', shoe='#51372a', extras_torso=luis_torso, eye_color='#6f9a58', brow='#4d3025',
      # Cabeça inteiramente careca: só sobrancelhas e um bigode curto bem aparado.
      whiskers=moustache('luis_bigode', '#4d3025', 0.066, -0.080, 0.0125, -0.004))


# ======================================================================== Sardinha
def cat_ear(sx, material, inset=False):
    """Orelha macia: cunha arredondada pela fusão, com o miolo rosado na frente."""
    if inset:
        return tube('orelha_interna', [(sx * 0.147, 0.185, -0.046), (sx * 0.163, 0.235, -0.041), (sx * 0.177, 0.285, -0.026)], [0.030, 0.021, 0.005], material, sides=10)
    return tube('orelha', [(sx * 0.125, 0.12, 0.0), (sx * 0.148, 0.19, -0.004), (sx * 0.167, 0.25, -0.004), (sx * 0.184, 0.318, 0.0)], [0.072, 0.056, 0.036, 0.008], material, sides=14)


def sardinha_head(R, skin):
    cream = mat('sardinha_focinho', '#eee6d4', rough=0.85)
    pink = mat('sardinha_rosa', '#e39aa6', rough=0.65)
    ink = mat('sardinha_bigode', '#3a4650', rough=0.85)
    out = []
    zf = face_z(0, -0.07)
    muzzle = [ball('m', (sx * 0.036, -0.082, zf + 0.004), (0.050, 0.040, 0.040), cream) for sx in (-1, 1)]
    muzzle.append(ball('m', (0, -0.135, face_z(0, -0.135) + 0.012), (0.062, 0.042, 0.032), cream))
    # `pele_`: a boca do jogo assenta também no focinho claro.
    out.append(union('pele_focinho', muzzle, voxel=0.008, smooth=4, ratio=0.3))
    for sx in (-1, 1):
        out.append(union('orelha_gato', [cat_ear(sx, skin)], voxel=0.010, smooth=3, ratio=0.3))
        out.append(cat_ear(sx, pink, inset=True))
        for q in range(3):
            out.append(tube('fio_gato', [(sx * 0.070, -0.075 - q * 0.013, zf - 0.024), (sx * 0.17, -0.062 - q * 0.022, zf - 0.030),
                                         (sx * 0.27, -0.048 - q * 0.034, zf + 0.006)], [0.0035, 0.003, 0.001], ink, sides=6))
        for q in range(2):  # listras de lado
            y = 0.02 - q * 0.05
            out.append(tube('marca_pelo', [(sx * x, y - 0.4 * abs(x - 0.18), face_z(sx * x, y) - 0.001) for x in (0.165, 0.185, 0.205)], [0.003, 0.008, 0.005], ink, sides=6))
    out.append(ball('nariz_gato', (0, -0.056, zf - 0.034), (0.023, 0.016, 0.014), pink, 14))
    for x in (-0.055, 0, 0.055):  # três marcas curtas no topo
        out.append(tube('marca_pelo', [(x * q, y, face_z(x * q, y) - 0.001) for q, y in ((1, 0.130), (0.86, 0.162), (0.72, 0.190))], [0.006, 0.011, 0.003], ink, sides=6))
    return out


def sardinha_torso(k):
    fish = mat('sardinha_peixe', '#ffb44a', rough=0.85)
    fin = mat('sardinha_barbatana', '#e98732', rough=0.85)
    ink = mat('sardinha_estampa_tinta', '#263e50', rough=0.9)
    y0 = 0.35
    out = [applique('peixe_corpo', [(0.022 + 0.085 * math.cos(q * math.pi / 12), y0 + 0.046 * math.sin(q * math.pi / 12)) for q in range(24)], fish, 0.005),
           applique('peixe_cauda', [(-0.056, y0), (-0.118, y0 + 0.045), (-0.118, y0 - 0.045)], fish, 0.005),
           applique('peixe_barbatana', [(-0.012, y0 + 0.038), (0.022, y0 + 0.078), (0.058, y0 + 0.036)], fin, 0.004)]
    out.append(full_sphere('peixe_olho', on(0.072, y0 + 0.012, 0.007), (0.009, 0.009, 0.004), ink, segments=12, rings=8))
    out.append(tube('peixe_guelra', [on(0.048, y0 + 0.024, 0.007), on(0.039, y0 + 0.001, 0.007), on(0.048, y0 - 0.021, 0.007)], 0.003, ink, sides=6))
    out.append(ring('gola_gato', 0.600, 0.064, 0.062, 0.014, mat('sardinha_gola', '#12616a', rough=0.9), dip=0.014))
    return out


def sardinha_tail():
    fur = mat('sardinha_pele', SKIN_TONES['sardinha'])
    ink = mat('sardinha_bigode', '#3a4650')
    ctrl = [Vector(p) for p in [(0, 0.03, 0.09), (0.03, 0.02, 0.20), (0.13, 0.08, 0.30), (0.22, 0.24, 0.31), (0.23, 0.42, 0.27), (0.17, 0.53, 0.25), (0.10, 0.53, 0.25)]]
    pts = []
    for i in range(len(ctrl) - 1):
        a, b, c, d = ctrl[max(0, i - 1)], ctrl[i], ctrl[i + 1], ctrl[min(len(ctrl) - 1, i + 2)]
        for q in range(6):
            t = q / 6
            pts.append(0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t))
    pts.append(ctrl[-1])
    n = len(pts)
    rad = [0.034 - 0.008 * (i / (n - 1)) for i in range(n)]
    out = [tube('cauda_gato', [tuple(p) for p in pts], rad, fur, sides=12), full_sphere('cauda_ponta', tuple(pts[-1]), (0.027, 0.027, 0.027), ink, segments=14, rings=10)]
    for i in (14, 19, 24, 29):
        out.append(tube('anel_cauda', [tuple(pts[i]), tuple(pts[i + 1]), tuple(pts[i + 2])], [rad[i] + 0.001, rad[i] + 0.003, rad[i] + 0.001], ink, sides=12))
    return out


build('sardinha', shirt=('#1f949b', 0.9), pants='#3f5a74', shoe='#84929d', extras_torso=sardinha_torso, tail=sardinha_tail,
      extras_head=sardinha_head, eye_color='#b6c953', brow='#3a4650', feline=True, blush=(1.05, 0.90, 0.90), brow_size=0.8)

# ======================================================================== Gordo do Fusca
def fusca_head(R, skin):
    hair = mat('fusca_cabelo', '#241a16', rough=0.95)
    curl = mat('fusca_cachos', '#3a291f', rough=1.0)
    out = [full_sphere('black_power_volume', (0, 0.205, 0.075), (0.315, 0.28, 0.255), hair, segments=28, rings=20)]
    # Cachos distribuídos deterministicamente pela superfície, sem cobrir o rosto.
    for q in range(125):
        y = 1 - 2 * (q + 0.5) / 125
        a = q * math.pi * (3 - math.sqrt(5))
        r = math.sqrt(1 - y * y)
        x, z = r * math.cos(a), r * math.sin(a)
        if y < -0.15 and z < -0.25:
            continue
        size = 0.040 + 0.006 * math.sin(q * 2.3)
        out.append(full_sphere('cacho', (x * 0.312, 0.205 + y * 0.275, 0.075 + z * 0.252), (size, size * 0.9, size), curl if q % 4 == 0 else hair, segments=7, rings=5))
    # Cavanhaque ralo no queixo.
    v = [ball('c', (x, y, face_z(x, y) + 0.004), (0.022, 0.018, 0.012), hair, 12) for x, y in ((-0.026, -0.188), (0, -0.194), (0.026, -0.188))]
    out.append(union('cavanhaque', v, voxel=0.007, smooth=3, ratio=0.35))
    return out


def fusca_torso(k):
    yellow = mat('fusca_estampa', '#f2c45b', rough=0.9)
    window = mat('fusca_janelas', '#344f57', rough=0.9)
    tire = mat('fusca_pneus', '#302c29', rough=1.0)
    cream = mat('fusca_detalhes', '#f7ead0', rough=0.9)
    dy = -0.06
    move = lambda pts: [(x * 0.92, y + dy) for x, y in pts]  # noqa: E731
    # Silhueta original de um carro antigo arredondado, sem emblemas ou logotipos.
    out = [applique('fusca_carro', move([(-0.21, 0.29), (-0.21, 0.32), (-0.19, 0.346), (-0.15, 0.36),
                    (-0.128, 0.388), (-0.105, 0.415), (-0.075, 0.437), (-0.04, 0.449), (0, 0.451),
                    (0.035, 0.443), (0.066, 0.426), (0.092, 0.40), (0.116, 0.365), (0.16, 0.355),
                    (0.192, 0.339), (0.207, 0.318), (0.21, 0.30), (0.20, 0.28), (-0.19, 0.28)]), yellow, 0.005)]
    for outline in [[(-0.112, 0.365), (-0.092, 0.403), (-0.068, 0.425), (-0.04, 0.433), (-0.023, 0.433), (-0.023, 0.365)],
                    [(-0.006, 0.365), (-0.006, 0.434), (0.028, 0.425), (0.053, 0.407), (0.082, 0.365)]]:
        out.append(applique('fusca_janela', move(outline), window, 0.008))
    for x in (-0.13, 0.135):
        out.append(applique('fusca_paralama', move([(x + 0.059 * math.cos(q * math.pi / 16), 0.291 + 0.06 * math.sin(q * math.pi / 16)) for q in range(17)]), cream, 0.007))
        for name, rad, m, off in [('pneu', 0.042, tire, 0.009), ('calota', 0.023, cream, 0.011)]:
            out.append(applique('fusca_' + name, move([(x + rad * math.cos(q * math.pi / 12), 0.287 + rad * math.sin(q * math.pi / 12)) for q in range(24)]), m, off))
    out.append(applique('fusca_farol', move([(0.183, 0.317), (0.202, 0.313), (0.197, 0.332), (0.18, 0.339)]), cream, 0.009))
    out.append(ring('gola_camiseta', 0.604, 0.070, 0.068, 0.014, cream, dip=0.018))
    return out


build('gordodofusca', shirt=('#c9593a', 0.95), pants='#3a5a76', shoe='#eee3cb', extras_torso=fusca_torso, extras_head=fusca_head,
      eye_color='#7a4f30', brow='#241a16', blush=(1.10, 0.74, 0.66), brow_size=1.1)

# ======================================================================== Tiba
def shirt_text(name, text, y, size, material):
    """Letras em malha apoiadas na curvatura da camisa, usando a fonte interna do Blender."""
    curve = bpy.data.curves.new(name, 'FONT')
    curve.body, curve.size, curve.align_x = text, size, 'CENTER'
    curve.offset = 0.0007
    curve.resolution_u = 3
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.convert(target='MESH')
    obj = bpy.context.object
    for v in obj.data.vertices:
        # A frente do personagem olha para -z: inverte x para a leitura não ficar espelhada.
        v.co = Vector((-v.co.x, v.co.y + y, 0))
    drape(obj.data, 0.006)
    obj.data.materials.append(material)
    paint(obj, (1, 1, 1))
    return obj


def tiba_torso(k):
    black = mat('tiba_preto', '#202126', rough=0.9)
    white = mat('tiba_branco', '#f5f2e9', rough=0.9)
    red = mat('tiba_escudo_vermelho', '#c63434', rough=0.85)
    out = [ring('gola_alvinegra', 0.602, 0.069, 0.067, 0.016, black, dip=0.016),
           shirt_text('nome_time', 'CORINTHIANS', 0.255, 0.045, black),
           shirt_text('nome_torcedor', 'TIBA', 0.18, 0.033, black)]
    # Escudo estilizado modelado aqui: âncora, remos, anel e bandeira em preto/branco/vermelho.
    # Pedido explícito de camisa do Corinthians; não usa imagens, patrocínios ou uniformes baixados.
    cx, cy = -0.085, 0.395
    for sx in (-1, 1):
        out.append(applique('remo', [(cx + sx * 0.040, cy + 0.060), (cx + sx * 0.049, cy + 0.054),
                        (cx - sx * 0.041, cy - 0.059), (cx - sx * 0.049, cy - 0.053)], red, 0.004))
    out.append(applique('ancora_haste', [(cx - 0.004, cy - 0.066), (cx + 0.004, cy - 0.066),
                                       (cx + 0.004, cy + 0.067), (cx - 0.004, cy + 0.067)], red, 0.0046))
    for sx in (-1, 1):
        out.append(applique('ancora_braco', [(cx, cy - 0.061), (cx + sx * 0.043, cy - 0.038),
                            (cx + sx * 0.045, cy - 0.024), (cx + sx * 0.035, cy - 0.036), (cx, cy - 0.052)], red, 0.0052))
    for name, r, m, off in [('anel', 0.045, black, 0.0062), ('centro', 0.034, white, 0.0076)]:
        out.append(applique('escudo_' + name, [(cx + r * math.cos(q * math.pi / 16), cy + r * math.sin(q * math.pi / 16)) for q in range(32)], m, off))
    for j in range(3):
        y = cy - 0.021 + j * 0.015
        out.append(applique('bandeira_faixa', [(cx - 0.024, y), (cx + 0.024, y), (cx + 0.024, y + 0.006), (cx - 0.024, y + 0.006)], black, 0.0090))
    out.append(applique('bandeira_canto', [(cx - 0.024, cy), (cx - 0.004, cy), (cx - 0.004, cy + 0.021), (cx - 0.024, cy + 0.021)], red, 0.0100))
    return out


def tiba_head(R, skin):
    hair = mat('tiba_cabelo', '#2e2520', rough=0.9)
    v = [ball('curto', (0, 0.100, 0.040), (R * 1.01, R * 0.66, R * 0.95), hair, 28), ball('nuca', (0, 0.0, 0.085), (R * 0.90, R * 0.62, R * 0.66), hair, 24)]
    for q in range(7):  # topete espetado para cima e para a frente
        x = -0.125 + q * 0.041
        v.append(tuft('topete', [(x, 0.165, -0.075), (x * 1.04, 0.225, -0.125), (x * 1.10 + 0.010, 0.268 + 0.010 * math.sin(q * 2.1), -0.145), (x * 1.18 + 0.026, 0.300 + 0.014 * math.sin(q * 2.1), -0.128)], 0.044, hair))
    for q in range(6):
        x = -0.10 + q * 0.04
        v.append(tuft('mecha', [(x, 0.21, 0.0), (x * 1.08, 0.262, -0.035), (x * 1.15 + 0.012, 0.290, -0.030)], 0.040, hair))
    out = [union('cabelo', v, voxel=0.012, smooth=3, ratio=0.24)]
    for sx in (-1, 1):
        for q, color in enumerate(['#202126', '#f5f2e9']):
            pts = [(sx * x, y - q * 0.021, face_z(sx * x, y - q * 0.021) - 0.0005) for x, y in ((0.100, -0.060), (0.128, -0.055), (0.155, -0.048))]
            out.append(tube('pintura_torcida', pts, [0.0075, 0.009, 0.0075], mat('tiba_pintura_' + str(q), color), sides=6))
    return out


build('tiba', shirt=('#f5f2e9', 0.9), pants='#33363c', shoe='#f5f2e9', short_sleeves=True, extras_torso=tiba_torso, extras_head=tiba_head,
      eye_color='#8f6236', brow='#29221e', brow_size=1.1)

# ======================================================================== Negon
def negon_head(R, skin):
    hair = mat('negon_cabelo', '#211a17', rough=0.96)
    out = [full_sphere('cabelo_rente', (0, 0.150, 0.040), (R * 0.985, R * 0.56, R * 0.93), hair, segments=32, rings=20)]
    for q in range(80):
        y = (q + 0.5) / 80
        a = q * math.pi * (3 - math.sqrt(5))
        r = math.sqrt(1 - y * y)
        size = 0.024 + 0.004 * math.sin(q * 1.7)
        out.append(full_sphere('cacho_curto', (r * math.cos(a) * R * 0.975, 0.150 + y * R * 0.55, 0.040 + r * math.sin(a) * R * 0.92), (size, size * 0.85, size), hair, segments=7, rings=5))
    return out


def negon_torso(k):
    trim = mat('negon_gola', '#f2c14e', rough=0.85)
    out = [ring('gola_dourada', 0.600, 0.064, 0.062, 0.013, trim, dip=0.014)]
    # Faixa clara no peito, para o casaco não ser um bloco azul.
    out.append(applique('faixa_peito', [(-0.125, 0.33), (0.125, 0.33), (0.125, 0.365), (-0.125, 0.365)], trim, 0.004))
    return out


build('negon', shirt=('#3f78d0', 0.85), pants='#2f4a6b', shoe='#eee5ce', extras_torso=negon_torso, extras_head=negon_head,
      eye_color='#8b5c31', brow='#211a17', blush=(1.14, 0.78, 0.70))

# ---------------------------------------------------------------- exportação
for o in parts:
    o.data.color_attributes.active_color = o.data.color_attributes['Col']
os.makedirs(os.path.dirname(OUT), exist_ok=True)
if not DRAFT:
    export(OUT, parts, export_extras=True)
tris = {o.name: sum(len(p.vertices) - 2 for p in o.data.polygons) for o in parts}
print(f'PERSONAGENS: {OUT} ({os.path.getsize(OUT) / 1e6:.2f} MB, {sum(tris.values())} triângulos, {len(parts)} peças)')
for cid in HEAD_R:
    print('  ', cid, sum(n for name, n in tris.items() if name.startswith(cid + '_')), {n.split('_', 1)[1]: t for n, t in tris.items() if n.startswith(cid + '_') and t > 900})

# Prévia lado a lado, em pose A. `--personagens luistesoura,sardinha` seleciona o elenco; `--rosto` aproxima.
if '--previa' in ARGV:
    path = ARGV[ARGV.index('--previa') + 1]
    face = '--rosto' in ARGV
    sc = bpy.context.scene
    preview_ids = ONLY or list(HEAD_R)
    step = 0.72 if face else 1.2
    shots = []
    for i, cid in enumerate(preview_ids):
        x0 = (i - (len(preview_ids) - 1) / 2) * step
        for src in [o for o in parts if o.name.startswith(cid + '_')]:
            piece = src.name[len(cid) + 1:]
            on_head = piece not in ('corpo', 'cauda')
            c = src.copy()
            c.location = src.location + P(x0, 0.93 + (0.62 + HEAD_R[cid] if on_head else 0), 0)
            if piece.startswith('palpebra'):  # olhos abertos, como no repouso do jogo
                c.rotation_euler = (-0.60 if 'inf' in piece else 0.55, 0, 0)
            sc.collection.objects.link(c)
            shots.append(c)
    for o in parts:
        o.hide_render = True
    cam_data = bpy.data.cameras.new('cam')
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = max(1.0 if face else 2.4, len(preview_ids) * step + 0.1)
    cam = bpy.data.objects.new('cam', cam_data)
    sc.collection.objects.link(cam)
    cam.location = P(0.15, 1.9 if face else 1.5, -5.5)
    target = P(0, 1.75 if face else 1.0, 0)
    # O render do Blender só mostra a cor por vértice se o material a ler (o glTF a exporta de qualquer jeito).
    for m in bpy.data.materials:
        if m.node_tree is None:
            continue
        nt = m.node_tree
        bsdf = nt.nodes['Principled BSDF']
        attr = nt.nodes.new('ShaderNodeVertexColor')
        attr.layer_name = 'Col'
        mix = nt.nodes.new('ShaderNodeMix')
        mix.data_type = 'RGBA'
        mix.blend_type = 'MULTIPLY'
        mix.inputs['Factor'].default_value = 1.0
        mix.inputs['A'].default_value = bsdf.inputs['Base Color'].default_value
        nt.links.new(attr.outputs['Color'], mix.inputs['B'])
        nt.links.new(mix.outputs['Result'], bsdf.inputs['Base Color'])
    cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()
    sc.camera = cam
    for name, loc, energy in [('chave', P(2, 3, -3), 700), ('recorte', P(-2.5, 2.5, 1.5), 300), ('preench', P(-2, 1, -3), 250)]:
        ld = bpy.data.lights.new(name, 'POINT')
        ld.energy = energy
        lo = bpy.data.objects.new(name, ld)
        lo.location = loc
        sc.collection.objects.link(lo)
    if sc.world is None:
        sc.world = bpy.data.worlds.new('mundo')
    sc.world.color = (0.25, 0.2, 0.17)
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = 24
    sc.render.resolution_x, sc.render.resolution_y = 1600, 620 if face or len(preview_ids) > 3 else 1200
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    print('PREVIA:', path)
