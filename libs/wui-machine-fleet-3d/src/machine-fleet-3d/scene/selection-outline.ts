// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * The outline of the selected machine, drawn over the frame — seen through the walls and the other
 * machines, so the machine the detail card speaks of is found at a glance.
 *
 * Two passes after the frame, and only while a machine is selected: the machine's meshes, put on
 * `OUTLINE_LAYER`, drawn white into a mask (one draw per mesh of that machine); then a quad over the
 * canvas paints, around the mask, a band `OUTLINE_PX` CSS pixels wide. Both are clipped (scissor) to
 * the machine's box on screen, so their cost follows the machine's size in view, not the canvas'.
 * The canvas keeps its own antialiasing: nothing of the frame is drawn again.
 */
import {
  Box3,
  Color,
  type Camera,
  MeshBasicMaterial,
  type Object3D,
  type Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  type WebGLRenderer,
  WebGLRenderTarget
} from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

/**
 * The layer the selected machine's meshes are put on, besides the default one. The scene's lights
 * must be on it too: a mask pass that saw no light would change three.js' lights state, and every
 * lit material would check its program again at the next frame.
 */
export const OUTLINE_LAYER = 1;
/** Width of the outline, in CSS pixels, and its look: a soft white line, not a vivid colour. */
const OUTLINE_PX = 3;
const OUTLINE_COLOR = 0xFF_FF_FF;
const OUTLINE_OPACITY = 0.9;

const VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/** Dilate the mask on two rings of 12 samples; paint what lies around it, never on it. */
const FRAGMENT = /* glsl */ `
uniform sampler2D tMask;
uniform vec2 texel;
uniform float width;
uniform vec3 color;
uniform float opacity;
varying vec2 vUv;
void main() {
  float inside = texture2D(tMask, vUv).r;
  float near = 0.0;
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 0.5235988;
    vec2 d = vec2(cos(a), sin(a)) * texel * width;
    near = max(near, texture2D(tMask, vUv + d).r);
    near = max(near, texture2D(tMask, vUv + d * 0.5).r);
  }
  float alpha = near * (1.0 - inside) * opacity;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(color, alpha);
  #include <colorspace_fragment>
}`;

export class SelectionOutline {
  private mask: WebGLRenderTarget | null = null;
  private marked: Object3D | null = null;
  private readonly maskMaterial = new MeshBasicMaterial({ color: 0xFF_FF_FF, fog: false });
  private readonly material = new ShaderMaterial({
    uniforms: {
      tMask: { value: null },
      texel: { value: new Vector2() },
      width: { value: OUTLINE_PX },
      color: { value: new Color(OUTLINE_COLOR) },
      opacity: { value: OUTLINE_OPACITY }
    },
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    transparent: true,
    depthTest: false,
    depthWrite: false
  });
  private readonly quad = new FullScreenQuad(this.material);
  private readonly box = new Box3();
  private readonly corner = new Vector3();
  private readonly bufferSize = new Vector2();
  private readonly clearColor = new Color();
  private readonly rect = new Vector4();

  /**
   * Outline `root` (null: nothing) on the frame just drawn on the canvas. Its meshes are put on
   * OUTLINE_LAYER each time: a GLB arriving replaces the machine's children.
   */
  render(renderer: WebGLRenderer, scene: Scene, camera: Camera, root: Object3D | null): void {
    if (root !== this.marked) {
      this.marked?.traverse((o) => o.layers.disable(OUTLINE_LAYER));
      this.marked = root;
    }
    if (!root?.visible) return;
    root.traverse((o) => o.layers.enable(OUTLINE_LAYER));

    renderer.getDrawingBufferSize(this.bufferSize);
    const pixelRatio = renderer.getPixelRatio();
    const band = OUTLINE_PX * pixelRatio;
    // The machine's box on screen, in drawing-buffer pixels; nothing when it is out of view.
    if (!this.screenRect(root, camera, band * 2)) return;
    const mask = this.maskTarget();

    // 1. The mask: the machine alone, white on black, inside its box (and a band around it, read by pass 2).
    const background = scene.background;
    const override = scene.overrideMaterial;
    const layers = camera.layers.mask;
    const autoMatrices = scene.matrixWorldAutoUpdate;
    const alpha = renderer.getClearAlpha();
    renderer.getClearColor(this.clearColor);
    scene.background = null;
    scene.overrideMaterial = this.maskMaterial;
    // The frame just composed the world matrices: not again.
    scene.matrixWorldAutoUpdate = false;
    camera.layers.set(OUTLINE_LAYER);
    mask.scissor.copy(this.rect);
    mask.scissorTest = true;
    renderer.setRenderTarget(mask);
    renderer.setClearColor(0x00_00_00, 0);
    renderer.clear();
    renderer.render(scene, camera);
    camera.layers.mask = layers;
    scene.matrixWorldAutoUpdate = autoMatrices;
    scene.overrideMaterial = override;
    scene.background = background;
    renderer.setClearColor(this.clearColor, alpha);
    renderer.setRenderTarget(null);

    // 2. The band, over the canvas — scissor in CSS pixels, one band narrower than the mask's.
    const uniforms = this.material.uniforms;
    uniforms['tMask'].value = mask.texture;
    (uniforms['texel'].value as Vector2).set(1 / this.bufferSize.x, 1 / this.bufferSize.y);
    uniforms['width'].value = band;
    const { x, y, z: w, w: h } = this.rect;
    const inner = (v: number): number => Math.max(0, v) / pixelRatio;
    renderer.setScissor(inner(x + band), inner(y + band), inner(w - 2 * band), inner(h - 2 * band));
    renderer.setScissorTest(true);
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    this.quad.render(renderer);
    renderer.autoClear = autoClear;
    renderer.setScissorTest(false);
  }

  dispose(): void {
    this.marked?.traverse((o) => o.layers.disable(OUTLINE_LAYER));
    this.marked = null;
    this.mask?.dispose();
    this.maskMaterial.dispose();
    this.material.dispose();
    this.quad.dispose();
  }

  /** The mask, as large as the canvas' drawing buffer. */
  private maskTarget(): WebGLRenderTarget {
    const { x, y } = this.bufferSize;
    if (!this.mask) this.mask = new WebGLRenderTarget(x, y, { depthBuffer: true });
    else if (this.mask.width !== x || this.mask.height !== y) this.mask.setSize(x, y);
    return this.mask;
  }

  /**
   * `rect` ← the root's box on screen (x, y from the bottom left, width, height; drawing-buffer pixels),
   * grown by `margin` and clamped to the canvas; the whole canvas when a corner is behind the camera.
   * False when the box is out of view.
   */
  private screenRect(root: Object3D, camera: Camera, margin: number): boolean {
    const { x: bw, y: bh } = this.bufferSize;
    this.box.setFromObject(root);
    if (this.box.isEmpty()) return false;
    let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (let i = 0; i < 8; i++) {
      this.corner.set(
        i & 1 ? this.box.max.x : this.box.min.x,
        i & 2 ? this.box.max.y : this.box.min.y,
        i & 4 ? this.box.max.z : this.box.min.z
      ).project(camera);
      if (this.corner.z > 1) {
        this.rect.set(0, 0, bw, bh);
        return true;
      }
      x1 = Math.min(x1, this.corner.x);
      x2 = Math.max(x2, this.corner.x);
      y1 = Math.min(y1, this.corner.y);
      y2 = Math.max(y2, this.corner.y);
    }
    const left = Math.max(0, Math.floor(((x1 + 1) / 2) * bw - margin));
    const bottom = Math.max(0, Math.floor(((y1 + 1) / 2) * bh - margin));
    const right = Math.min(bw, Math.ceil(((x2 + 1) / 2) * bw + margin));
    const top = Math.min(bh, Math.ceil(((y2 + 1) / 2) * bh + margin));
    if (right <= left || top <= bottom) return false;
    this.rect.set(left, bottom, right - left, top - bottom);
    return true;
  }
}
