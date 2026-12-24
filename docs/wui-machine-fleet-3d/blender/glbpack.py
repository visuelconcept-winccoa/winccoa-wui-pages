# SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
# SPDX-License-Identifier: AGPL-3.0-only
"""glbpack — compacte un GLB exporté par Blender pour Machine Fleet (voir ../BLENDER-MODELS.md).

À lancer DANS Blender (utilise la DLL meshopt livrée avec Blender) :
    exec(open(r"...\\tools\\glbpack.py").read()); pack(src, dst, pos_bits=14)

Étapes (équivalent léger de `gltfpack -cc`) :
  1. réordonne les sommets dans l'ordre d'usage des triangles (vertex fetch) ;
  2. quantifie positions (int16 normalisé + échelle/translation sur le nœud),
     normales (int8 normalisé) et, s'il y en a, couleurs de sommet COLOR_0
     (uint8 normalisé, RVB — l'occlusion ambiante précalculée) — KHR_mesh_quantization ;
  3. regroupe tout dans 3 ou 4 bufferViews (positions, normales, [couleurs], index) ;
  4. compresse ces flux avec meshopt — EXT_meshopt_compression, que
     Machine Fleet décode déjà (MeshoptDecoder dans scene-controller.ts) ;
  5. allège le JSON (arrondis, doubleSided retiré, asset minimal).
Les animations éventuelles sont réunies par nom (group_animations), leurs clés recopiées telles
quelles (flottants).
"""
import ctypes
import gzip
import json
import struct

import numpy as np
from io_scene_gltf2.io.com.library import dll_path

_lib = ctypes.CDLL(str(dll_path('bf_intern_meshopt_bridge', 'MeshOptimizer').resolve()))
_lib.encodeIndexVersion.argtypes = [ctypes.c_int]
_lib.encodeIndexVersion(1)
_lib.encodeVertexVersion.argtypes = [ctypes.c_int]
_lib.encodeVertexVersion(0)  # version 0 = compatible avec tous les MeshoptDecoder three.js
for _fn in ('encodeIndexBufferBound', 'encodeVertexBufferBound'):
    getattr(_lib, _fn).argtypes = [ctypes.c_size_t] * 2
    getattr(_lib, _fn).restype = ctypes.c_size_t
_lib.encodeIndexBuffer.argtypes = [ctypes.c_void_p, ctypes.c_size_t, ctypes.c_void_p, ctypes.c_size_t]
_lib.encodeIndexBuffer.restype = ctypes.c_size_t
_lib.encodeVertexBuffer.argtypes = [ctypes.c_void_p, ctypes.c_size_t, ctypes.c_void_p, ctypes.c_size_t, ctypes.c_size_t]
_lib.encodeVertexBuffer.restype = ctypes.c_size_t


def _enc_vtx(arr):
    arr = np.ascontiguousarray(arr)
    n, sz = arr.shape[0], arr.strides[0]
    bound = _lib.encodeVertexBufferBound(n, sz)
    buf = (ctypes.c_ubyte * bound)()
    return bytes(buf[:_lib.encodeVertexBuffer(buf, bound, arr.ctypes.data_as(ctypes.c_void_p), n, sz)])


def _enc_idx(idx):
    idx = np.ascontiguousarray(idx, dtype=np.uint32)
    bound = _lib.encodeIndexBufferBound(len(idx), int(idx.max()) + 1)
    buf = (ctypes.c_ubyte * bound)()
    return bytes(buf[:_lib.encodeIndexBuffer(buf, bound, idx.ctypes.data_as(ctypes.c_void_p), len(idx))])


_CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
_NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}


def _read_glb(path):
    d = open(path, 'rb').read()
    jl = struct.unpack('<I', d[12:16])[0]
    j = json.loads(d[20:20 + jl])
    off = 20 + jl
    bl = struct.unpack('<I', d[off:off + 4])[0]
    return j, d[off + 8:off + 8 + bl]


def _acc(j, b, i):
    a = j['accessors'][i]
    bv = j['bufferViews'][a['bufferView']]
    n = _NC[a['type']]
    return np.frombuffer(b, dtype=_CT[a['componentType']], count=a['count'] * n,
                         offset=bv.get('byteOffset', 0) + a.get('byteOffset', 0)).reshape(a['count'], n)


def _reorder(P, N, C, I):
    """Vertex-fetch order: sommets numérotés dans l'ordre où les triangles les utilisent."""
    remap = np.full(len(P), -1, np.int64)
    order = []
    for v in I:
        if remap[v] < 0:
            remap[v] = len(order)
            order.append(v)
    for v in range(len(P)):
        if remap[v] < 0:
            remap[v] = len(order)
            order.append(v)
    order = np.array(order)
    return P[order], N[order], C[order], remap[I]


def group_animations(anims, clip_name=None):
    """Blender exporte une animation par action : celles d'un même mouvement sont réunies en un clip.

    Le clip porte le début du nom de l'action, jusqu'au premier point : `mf-run`, `mf-run.porte` et
    `mf-run.001` forment `mf-run` ; `alarme.gyrophare` va dans `alarme`. Avec `clip_name`, tout est
    réuni sous ce seul nom (un modèle qui n'a que son cycle, aux actions nommées librement).
    """
    clips = {}
    for i, a in enumerate(anims):
        name = clip_name or a.get('name', '').split('.')[0] or f'clip-{i}'
        clip = clips.setdefault(name, {'name': name, 'channels': [], 'samplers': []})
        off = len(clip['samplers'])
        clip['samplers'].extend(a['samplers'])
        for ch in a['channels']:
            clip['channels'].append({**ch, 'sampler': ch['sampler'] + off})
    return list(clips.values())


def pack(src, dst, pos_bits=14, clip_name=None):
    j, b = _read_glb(src)
    if j.get('animations'):
        j['animations'] = group_animations(j['animations'], clip_name)
    qmax = (1 << (pos_bits - 1)) - 1
    mul = 32767 // qmax
    Ps, Ns, Cs, Is, accs = [], [], [], [], []
    # Couleurs de sommet : un flux pour tout le fichier dès qu'une primitive en a (blanc pour les autres).
    has_col = any('COLOR_0' in p['attributes'] for m in j['meshes'] for p in m['primitives'])
    n_vtx = 0
    n_idx = 0
    mesh_node = {n['mesh']: k for k, n in enumerate(j['nodes']) if 'mesh' in n}
    # Animations : on garde leurs données flottantes à part, recopiées non compressées.
    anim_blobs = []
    for anim in j.get('animations', []):
        for s in anim['samplers']:
            for key in ('input', 'output'):
                arr = _acc(j, b, s[key]).astype(np.float32)
                a = dict(j['accessors'][s[key]])
                anim_blobs.append((s, key, arr, a))
    for mi, m in enumerate(j['meshes']):
        allp = np.concatenate([_acc(j, b, p['attributes']['POSITION']) for p in m['primitives']]).astype(np.float64)
        lo, hi = allp.min(0), allp.max(0)
        s = np.maximum((hi - lo) / 2, 1e-6)
        c = (hi + lo) / 2
        for p in m['primitives']:
            P = _acc(j, b, p['attributes']['POSITION']).astype(np.float64)
            N = _acc(j, b, p['attributes']['NORMAL']).astype(np.float64)
            I = _acc(j, b, p['indices']).ravel().astype(np.int64)
            C = np.ones((len(P), 3))
            if 'COLOR_0' in p['attributes']:
                ca = j['accessors'][p['attributes']['COLOR_0']]
                raw = _acc(j, b, p['attributes']['COLOR_0']).astype(np.float64)
                if ca.get('normalized'):
                    raw /= np.iinfo(_CT[ca['componentType']]).max
                C = raw[:, :3]
            P, N, C, I = _reorder(P, N, C, I)
            q = (np.round((P - c) / s * qmax).astype(np.int32) * mul).astype(np.int16)
            q4 = np.zeros((len(q), 4), np.int16)
            q4[:, :3] = q
            N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
            n4 = np.zeros((len(N), 4), np.int8)
            n4[:, :3] = np.round(N * 127)
            Ps.append(q4)
            Ns.append(n4)
            c4 = np.zeros((len(C), 4), np.uint8)
            c4[:, :3] = np.round(np.clip(C, 0, 1) * 255)
            Cs.append(c4)
            Is.append(I.astype(np.uint16))
            accs.append({'bufferView': 0, 'byteOffset': n_vtx * 8, 'componentType': 5122, 'normalized': True,
                         'count': len(q4), 'type': 'VEC3', 'min': q.min(0).tolist(), 'max': q.max(0).tolist()})
            accs.append({'bufferView': 1, 'byteOffset': n_vtx * 4, 'componentType': 5120, 'normalized': True,
                         'count': len(n4), 'type': 'VEC3'})
            attrs = {'POSITION': len(accs) - 2, 'NORMAL': len(accs) - 1}
            if has_col:
                accs.append({'bufferView': 2, 'byteOffset': n_vtx * 4, 'componentType': 5121, 'normalized': True,
                             'count': len(c4), 'type': 'VEC3'})
                attrs['COLOR_0'] = len(accs) - 1
            accs.append({'bufferView': 3 if has_col else 2, 'byteOffset': n_idx * 2, 'componentType': 5123,
                         'count': len(I), 'type': 'SCALAR'})
            p['attributes'] = attrs
            p['indices'] = len(accs) - 1
            n_vtx += len(q4)
            n_idx += len(I)
        # Déquantification sur un nœud enfant dédié : la transformation d'origine du nœud reste intacte.
        nd = j['nodes'][mesh_node[mi]]
        qnode = {'mesh': nd.pop('mesh'),
                 'translation': [round(float(v), 5) for v in c],
                 'scale': [float(f'{v:.6g}') for v in s]}
        j['nodes'].append(qnode)
        nd.setdefault('children', []).append(len(j['nodes']) - 1)
    P = np.concatenate(Ps)
    N = np.concatenate(Ns)
    C = np.concatenate(Cs)
    I = np.concatenate(Is)
    # Bourrage par triangles dégénérés entiers : le codec d'index de meshopt travaille par
    # triangles (compte multiple de 3) et le bufferView uint16 doit rester aligné sur 4 octets.
    # Un seul index de bourrage (compte impair → +1) décalait le décodage : faces retournées.
    while len(I) % 6:
        I = np.append(I, np.uint16(0))
    comp = bytearray()
    views = []
    fb = 0
    streams = [(P, _enc_vtx(P), 8, 'ATTRIBUTES', 34962), (N, _enc_vtx(N), 4, 'ATTRIBUTES', 34962)]
    if has_col:
        streams.append((C, _enc_vtx(C), 4, 'ATTRIBUTES', 34962))
    streams.append((I, _enc_idx(I), 2, 'TRIANGLES', 34963))
    for data, enc, stride, mode, tgt in streams:
        while len(comp) % 4:
            comp.append(0)
        ext = {'buffer': 0, 'byteOffset': len(comp), 'byteLength': len(enc), 'byteStride': stride,
               'count': int(data.shape[0]), 'mode': mode}
        comp.extend(enc)
        v = {'buffer': 1, 'byteOffset': fb, 'byteLength': int(data.nbytes), 'target': tgt,
             'extensions': {'EXT_meshopt_compression': ext}}
        if mode == 'ATTRIBUTES':
            v['byteStride'] = stride
        views.append(v)
        fb += (data.nbytes + 3) // 4 * 4
    # Animations : flottants bruts dans le buffer 0 (petits, compressés par gzip au transport).
    for s, key, arr, a in anim_blobs:
        while len(comp) % 4:
            comp.append(0)
        views.append({'buffer': 0, 'byteOffset': len(comp), 'byteLength': arr.nbytes})
        comp.extend(arr.tobytes())
        na = {'bufferView': len(views) - 1, 'componentType': 5126, 'count': a['count'], 'type': a['type']}
        if 'min' in a:
            na['min'] = a['min']
            na['max'] = a['max']
        accs.append(na)
        s[key] = len(accs) - 1
    while len(comp) % 4:
        comp.append(0)
    for mt in j.get('materials', []):
        mt.pop('doubleSided', None)
        pb = mt.get('pbrMetallicRoughness', {})
        for k in ('metallicFactor', 'roughnessFactor'):
            if k in pb:
                pb[k] = round(pb[k], 3)
        if 'baseColorFactor' in pb:
            pb['baseColorFactor'] = [round(v, 4) for v in pb['baseColorFactor']]
        if 'emissiveFactor' in mt:
            mt['emissiveFactor'] = [round(v, 4) for v in mt['emissiveFactor']]
    for nd in j['nodes']:
        for k in ('translation', 'rotation'):
            if k in nd:
                nd[k] = [round(v, 5) for v in nd[k]]
    j['asset'] = {'version': '2.0'}
    j['accessors'] = accs
    j['bufferViews'] = views
    j['buffers'] = [{'byteLength': len(comp)},
                    {'byteLength': fb, 'extensions': {'EXT_meshopt_compression': {'fallback': True}}}]
    for k in ('extensionsUsed', 'extensionsRequired'):
        j[k] = sorted(set(j.get(k, [])) | {'KHR_mesh_quantization', 'EXT_meshopt_compression'})
    js = json.dumps(j, separators=(',', ':')).encode()
    while len(js) % 4:
        js += b' '
    glb = (struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(comp))
           + struct.pack('<II', len(js), 0x4E4F534A) + js
           + struct.pack('<II', len(comp), 0x004E4942) + bytes(comp))
    open(dst, 'wb').write(glb)
    return {'brut': len(glb), 'gzip': len(gzip.compress(glb, 9)), 'json': len(js), 'bin': len(comp)}
