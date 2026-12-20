// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

import { MeshDepthMaterial, MeshStandardMaterial, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { BuildingFade, FADE_DEPTH_KEY } from './building-fade.js';

describe('BuildingFade', () => {
  it('gives a faded material its rule, its program key and a depth material with the same rule', () => {
    const fade = new BuildingFade();
    const wall = fade.apply(new MeshStandardMaterial(), { blend: true });
    const roof = fade.apply(new MeshStandardMaterial(), { roof: true, blend: true });
    const column = fade.apply(new MeshStandardMaterial());

    expect(wall.transparent).toBe(true);
    expect(wall.depthWrite).toBe(false);
    expect(wall.defines).toMatchObject({ STANDARD: '', MF_BLEND: '' });
    expect(roof.defines).toMatchObject({ MF_ROOF: '', MF_BLEND: '' });
    // Columns and trusses are dithered: opaque, written to the depth buffer.
    expect(column.transparent).toBe(false);
    expect(column.defines).not.toHaveProperty('MF_BLEND');
    // One program per variant, not one per material.
    expect(wall.customProgramCacheKey()).toBe('mf-fade-blend');
    expect(roof.customProgramCacheKey()).toBe('mf-fade-roof-blend');
    expect(column.customProgramCacheKey()).toBe('mf-fade');

    const depth = roof.userData[FADE_DEPTH_KEY] as MeshDepthMaterial;
    expect(depth).toBeInstanceOf(MeshDepthMaterial);
    expect(depth.customProgramCacheKey()).toBe('mf-fade-roof-depth');
  });

  it('injects the fade into the shader chunks it replaces', () => {
    const fade = new BuildingFade();
    const mat = fade.apply(new MeshStandardMaterial());
    const shader = {
      uniforms: {},
      vertexShader: '#include <common>\n#include <project_vertex>',
      fragmentShader: '#include <common>\n#include <clipping_planes_fragment>\n#include <dithering_fragment>'
    };
    mat.onBeforeCompile(shader as never, undefined as never);
    expect(Object.keys(shader.uniforms)).toEqual(['uMfCam', 'uMfTarget', 'uMfHalf', 'uMfRoofKeep']);
    expect(shader.vertexShader).toContain('vMfWorld = (modelMatrix * mfP)');
    // Instanced columns and trusses fade where each instance stands, not at their mesh's origin.
    expect(shader.vertexShader).toContain('mfP = instanceMatrix * mfP');
    expect(shader.fragmentShader).toContain('mfBayer(gl_FragCoord.xy)');
    expect(shader.fragmentShader).toContain('gl_FragColor.a *= mfKeep');
  });

  it('reports a change only when the camera, the target or the building moved', () => {
    const fade = new BuildingFade();
    const cam = new Vector3(60, 40, 60);
    const target = new Vector3(0, 0, 0);
    expect(fade.update(cam, target, 120, 80, 18)).toBe(true);
    expect(fade.update(cam, target, 120, 80, 18)).toBe(false);
    expect(fade.update(cam.clone().setY(41), target, 120, 80, 18)).toBe(true);
    expect(fade.update(cam.clone().setY(41), target.clone().setX(5), 120, 80, 18)).toBe(true);
    expect(fade.update(cam.clone().setY(41), target.clone().setX(5), 120, 80, 20)).toBe(true);
  });
});
