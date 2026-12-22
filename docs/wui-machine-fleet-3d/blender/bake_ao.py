# SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
# SPDX-License-Identifier: AGPL-3.0-only
"""bake_ao — occlusion ambiante précalculée dans un attribut de couleur « ao » (voir ../BLENDER-MODELS.md).

À lancer DANS Blender, sur la scène d'un modèle, modificateurs appliqués :
    exec(open(r"...\\blender\\bake_ao.py", encoding="utf-8").read()); print(bake(bpy.context.scene))
puis exporter avec `export_vertex_color="ACTIVE"` : glbpack garde COLOR_0, que three.js multiplie à la
couleur des matériaux — creux, joints et pied de la machine assombris sans aucun coût à l'affichage.

Lancer de rayons (BVH de mathutils) plutôt que le bake AO de Cycles : les modèles issus de la CAO ont
souvent des faces doublées à quelques millimètres, que Cycles compte comme une occlusion totale. Ici les
impacts à moins de `eps` sont ignorés. Le sol (z = 0) compte. Une valeur par sommet et par normale de
coin (les arêtes vives gardent leurs deux valeurs), adoucie par `curve` : l'occlusion brute est dure.
"""
import math
import random

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree


def _directions(k=64):
    """Directions cosinus-pondérées autour de +Z (déterministes)."""
    rnd = random.Random(7)
    out = []
    for i in range(k):
        u = (i + rnd.random()) / k
        phi = 2 * math.pi * ((i * 0.618034) % 1.0)
        r = math.sqrt(u)
        out.append(Vector((r * math.cos(phi), r * math.sin(phi), math.sqrt(max(0.0, 1 - u)))))
    return out


def curve(a, strength=0.6):
    """√ao (une fente ne vire pas au noir), assombrissement d'au plus `strength`."""
    return 1 - strength * (1 - math.sqrt(max(0.0, min(1.0, a))))


def bake(sc, dist=1.2, eps=0.02, rays=64, floor=True, skip=("mf-arc",), strength=0.6):
    """Écrit l'attribut « ao » (coin, octet) de chaque maillage de `sc` à l'image 1 ; rend la moyenne
    pondérée par l'aire de chacun. `dist` : portée en mètres (≈ un tiers de la taille du modèle, 1,2 au plus)."""
    sc.frame_set(1)
    dg = bpy.context.evaluated_depsgraph_get()
    dg.update()
    meshes = [o for o in sc.objects if o.type == "MESH" and not o.name.startswith(skip)]
    verts, polys = [], []
    for o in meshes:
        base = len(verts)
        verts += [o.matrix_world @ v.co for v in o.data.vertices]
        polys += [[base + i for i in p.vertices] for p in o.data.polygons]
    bvh = BVHTree.FromPolygons(verts, polys, epsilon=0.0)
    dirs = _directions(rays)
    result = {}
    for o in meshes:
        me, mw = o.data, o.matrix_world
        nm = mw.to_3x3().inverted().transposed()
        ca = me.color_attributes.get("ao") or me.color_attributes.new("ao", "BYTE_COLOR", "CORNER")
        me.color_attributes.active_color = ca
        me.color_attributes.render_color_index = me.color_attributes.find("ao")
        cache = {}
        for li, loop in enumerate(me.loops):
            n = (nm @ loop.normal).normalized()
            key = (loop.vertex_index, round(n.x, 2), round(n.y, 2), round(n.z, 2))
            a = cache.get(key)
            if a is None:
                p = mw @ me.vertices[loop.vertex_index].co
                rot = n.to_track_quat("Z", "Y").to_matrix()
                occ = 0.0
                for d0 in dirs:
                    d = rot @ d0
                    o0 = p + n * eps + d * eps
                    hit = bvh.ray_cast(o0, d, dist)
                    t = hit[3] if hit[0] is not None else None
                    if floor and d.z < -1e-4:
                        tf = -o0.z / d.z
                        if 0 <= tf < dist and (t is None or tf < t):
                            t = tf
                    if t is not None:
                        occ += 1 - t / dist
                a = curve(1 - occ / len(dirs), strength)
                cache[key] = a
            ca.data[li].color = (a, a, a, 1)
        area = sum(p.area for p in me.polygons) or 1
        result[o.name] = round(sum(p.area * sum(ca.data[i].color[0] for i in p.loop_indices) / p.loop_total
                                   for p in me.polygons) / area, 3)
    return result
