// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Building fade, "as in management games": the building is opaque (cladding, columns, trusses,
 * roof) and what stands between the camera and the point looked at fades out, in a gradient.
 *
 * One rule for cladding, columns and trusses:
 * - the "front zone" — in front of the vertical plane through the orbit target, on the camera's
 *   side — and the walls seen face-on fade from full at the bottom to gone at the top
 *   (full up to ~0.9 m in a view from above, from the floor when the camera comes down);
 * - behind the target, back walls, columns and trusses stay whole.
 * The roof fades in the front zone, and as a whole once the camera rises above the eaves.
 *
 * Cladding (walls, roof) is truly blended; columns and trusses use an ordered dither so they stay
 * opaque (no sorting) and their shadows stay right. Each faded material carries a depth material
 * with the same rule (`customDepthMaterial`): what is faded casts no shadow.
 *
 * The uniforms are shared by every material of one building: {@link BuildingFade.update} once per
 * rendered frame is enough. GLSL injected through `onBeforeCompile` (three r169 chunks).
 */
import {
  type Material,
  MathUtils,
  MeshDepthMaterial,
  RGBADepthPacking,
  Vector2,
  Vector3,
  type WebGLProgramParametersWithUniforms
} from 'three';

/** How a material fades: the roof's rule, and true alpha blending (cladding) rather than dithering. */
export interface FadeOptions {
  roof?: boolean;
  blend?: boolean;
}

/** Key of the depth material that a faded material's meshes take as `customDepthMaterial`. */
export const FADE_DEPTH_KEY = 'mfFadeDepth';

/** Wall band (m): a wall seen face-on fades when the camera is beyond it by this angle (cosine). */
const FACE_COS_START = 0.05;
const FACE_COS_FULL = 0.35;
/** Front zone: from fully kept to fully faded across the target plane (m). */
const FRONT_FROM = -1.5;
const FRONT_TO = 1.5;
/** Roof: fully faded from the eaves + this (m), fully kept below the eaves − ROOF_BELOW. */
const ROOF_BELOW = 0.5;
const ROOF_ABOVE = 2.5;

const VERTEX_COMMON = '#include <common>\nvarying vec3 vMfWorld;';
/** World position of the vertex — through its instance matrix too, so instanced columns and trusses fade where they stand. */
const VERTEX_WORLD = `#include <project_vertex>
vec4 mfP = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
mfP = instanceMatrix * mfP;
#endif
vMfWorld = (modelMatrix * mfP).xyz;`;

const FRAGMENT_COMMON = `#include <common>
varying vec3 vMfWorld;
uniform vec3 uMfCam;
uniform vec3 uMfTarget;
uniform vec2 uMfHalf;
uniform float uMfRoofKeep;
// Within 0.6 m of a wall: faded by how squarely the camera sees that wall from outside.
float mfFace(float d, float c) { return d > 0.6 ? 0.0 : smoothstep(${FACE_COS_START.toFixed(2)}, ${FACE_COS_FULL.toFixed(2)}, c); }
float mfBayer(vec2 p) {
  int i = int(mod(p.x, 4.0)) + int(mod(p.y, 4.0)) * 4;
  float m[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.);
  return (m[i] + 0.5) / 16.0;
}`;

const FRAGMENT_FADE = `#include <clipping_planes_fragment>
  float mfKeep = 1.0;
  vec3 mfToCam = normalize(uMfCam - vMfWorld);
  vec2 mfDir = uMfCam.xz - uMfTarget.xz;
  mfDir = length(mfDir) > 0.01 ? normalize(mfDir) : vec2(0.0, 1.0);
  float mfFront = smoothstep(${FRONT_FROM.toFixed(1)}, ${FRONT_TO.toFixed(1)}, dot(vMfWorld.xz - uMfTarget.xz, mfDir));
#ifdef MF_ROOF
  mfKeep = min(uMfRoofKeep, 1.0 - mfFront);
#else
  float mfF = mfFront;
  mfF = max(mfF, mfFace(abs(vMfWorld.x - uMfHalf.x),  mfToCam.x));
  mfF = max(mfF, mfFace(abs(vMfWorld.x + uMfHalf.x), -mfToCam.x));
  mfF = max(mfF, mfFace(abs(vMfWorld.z - uMfHalf.y),  mfToCam.z));
  mfF = max(mfF, mfFace(abs(vMfWorld.z + uMfHalf.y), -mfToCam.z));
  float mfLo = 0.9 * smoothstep(2.0, 8.0, uMfCam.y);
  mfKeep = 1.0 - mfF * smoothstep(mfLo, mfLo + 2.9, vMfWorld.y);
#endif
#if defined(MF_DEPTH)
  if (mfKeep < 0.5) discard;
#elif defined(MF_BLEND)
  if (mfKeep < 0.01) discard;
#else
  if (mfKeep < mfBayer(gl_FragCoord.xy)) discard;
#endif`;

const FRAGMENT_ALPHA = '#include <dithering_fragment>\n#ifdef MF_BLEND\n  gl_FragColor.a *= mfKeep;\n#endif';

export class BuildingFade {
  private readonly uniforms = {
    uMfCam: { value: new Vector3() },
    uMfTarget: { value: new Vector3() },
    uMfHalf: { value: new Vector2(1, 1) },
    uMfRoofKeep: { value: 1 }
  };

  private signature = '';

  /**
   * Make `mat` fade by the building rule; its depth material (shadows) is left in
   * `mat.userData[FADE_DEPTH_KEY]`, to set as the meshes' `customDepthMaterial`.
   */
  apply<T extends Material>(mat: T, opts: FadeOptions = {}): T {
    this.patch(mat, Boolean(opts.roof), Boolean(opts.blend), false);
    const depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking });
    this.patch(depth, Boolean(opts.roof), false, true);
    mat.userData[FADE_DEPTH_KEY] = depth;
    return mat;
  }

  /**
   * Follow the camera: its position, the point it orbits around, the building's half-sizes and
   * eaves height. True when the fade changed — the shadow map must then be drawn again.
   */
  update(camera: Vector3, target: Vector3, halfLength: number, halfWidth: number, eaves: number): boolean {
    const u = this.uniforms;
    u.uMfCam.value.copy(camera);
    u.uMfTarget.value.copy(target);
    u.uMfHalf.value.set(halfLength, halfWidth);
    u.uMfRoofKeep.value = 1 - MathUtils.smoothstep(camera.y, eaves - ROOF_BELOW, eaves + ROOF_ABOVE);
    const sig = [camera.x, camera.y, camera.z, target.x, target.z, halfLength, halfWidth, eaves].map((v) => v.toFixed(2)).join();
    if (sig === this.signature) return false;
    this.signature = sig;
    return true;
  }

  private patch(mat: Material, roof: boolean, blend: boolean, depth: boolean): void {
    const key = `mf-fade${roof ? '-roof' : ''}${blend ? '-blend' : ''}${depth ? '-depth' : ''}`;
    if (blend) {
      mat.transparent = true;
      mat.depthWrite = false;
    }
    const defines: Record<string, string> = {};
    if (roof) defines['MF_ROOF'] = '';
    if (blend) defines['MF_BLEND'] = '';
    if (depth) defines['MF_DEPTH'] = '';
    (mat as Material & { defines?: Record<string, unknown> }).defines = {
      ...(mat as Material & { defines?: Record<string, unknown> }).defines,
      ...defines
    };
    mat.onBeforeCompile = (shader: WebGLProgramParametersWithUniforms): void => {
      Object.assign(shader.uniforms, this.uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', VERTEX_COMMON)
        .replace('#include <project_vertex>', VERTEX_WORLD);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', FRAGMENT_COMMON)
        .replace('#include <clipping_planes_fragment>', FRAGMENT_FADE)
        .replace('#include <dithering_fragment>', FRAGMENT_ALPHA);
    };
    mat.customProgramCacheKey = (): string => key;
  }
}
