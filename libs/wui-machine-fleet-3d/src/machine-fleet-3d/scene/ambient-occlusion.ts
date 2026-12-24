// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Ambient occlusion (GTAO) of the 3D view: the corners, the feet of the machines and the parts close
 * to one another darken, as the room's light reaches them less.
 *
 * Kept cheap for an atelier of hundreds of machines: the scene is drawn ONCE, into a multisampled
 * half-float target with a depth texture (the canvas' antialiasing, kept); GTAO rebuilds the normals
 * from that depth — no second pass over the machines, which is where a large atelier spends its
 * frame — and works at half the resolution, denoised; the output pass then tone-maps the frame and
 * writes it to the canvas in sRGB. Perspective camera only: the 2D (orthographic) view draws as before.
 */
import {
  DepthTexture,
  HalfFloatType,
  type PerspectiveCamera,
  type Scene,
  Vector2,
  type WebGLRenderer,
  WebGLRenderTarget
} from 'three';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/** The occlusion, in metres: a machine's foot and its neighbour's side, not the whole hall. */
const AO_PARAMETERS = { radius: 1.6, distanceExponent: 1.5, thickness: 3, scale: 1, samples: 12 };
const DENOISE_PARAMETERS = { lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 };
/** How much the occlusion darkens the frame (0: none, 1: fully). */
const AO_INTENSITY = 0.9;

export class AmbientOcclusion {
  private readonly frame: WebGLRenderTarget;
  private readonly occluded: WebGLRenderTarget;
  private readonly gtao: GTAOPass;
  private readonly output = new OutputPass();
  private readonly size = new Vector2();

  /** True when the GPU can draw into half-float targets (WebGL2 with EXT_color_buffer_float or _half_float). */
  static supported(renderer: WebGLRenderer): boolean {
    return renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  }

  constructor(scene: Scene, camera: PerspectiveCamera) {
    this.frame = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: 4, depthTexture: new DepthTexture(1, 1) });
    this.occluded = new WebGLRenderTarget(1, 1, { type: HalfFloatType });
    this.gtao = new GTAOPass(scene, camera, 1, 1);
    // The frame's own depth, normals rebuilt from it: GTAO draws no G-buffer of its own.
    this.gtao.setGBuffer(this.frame.depthTexture ?? undefined, undefined);
    this.gtao.updateGtaoMaterial(AO_PARAMETERS);
    this.gtao.updatePdMaterial(DENOISE_PARAMETERS);
    this.gtao.blendIntensity = AO_INTENSITY;
    this.output.renderToScreen = true;
  }

  /** Draw the scene, its occlusion, and the result on the canvas. */
  render(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera): void {
    this.fit(renderer);
    renderer.setRenderTarget(this.frame);
    renderer.render(scene, camera);
    this.gtao.render(renderer, this.occluded, this.frame, 0, false);
    // renderToScreen: the canvas — the write buffer given is not used.
    this.output.render(renderer, this.frame, this.occluded, 0, false);
    renderer.setRenderTarget(null);
  }

  dispose(): void {
    this.frame.depthTexture?.dispose();
    this.frame.dispose();
    this.occluded.dispose();
    this.gtao.dispose();
    this.output.dispose();
  }

  /** The targets as large as the canvas' drawing buffer, the occlusion at half of it. */
  private fit(renderer: WebGLRenderer): void {
    renderer.getDrawingBufferSize(this.size);
    const { x, y } = this.size;
    if (this.frame.width === x && this.frame.height === y) return;
    this.frame.setSize(x, y);
    this.occluded.setSize(x, y);
    this.gtao.setSize(Math.max(1, Math.round(x / 2)), Math.max(1, Math.round(y / 2)));
  }
}
