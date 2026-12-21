// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * One machine's instance of a shared GLB model (`model-cache.ts`), and the conventions a model
 * made in Blender follows (docs/wui-machine-fleet-3d/BLENDER-MODELS.md):
 *
 * - material **`mf-accent`**: the machine's paint — recoloured with `MachineDef.color` (this
 *   instance gets its own copy of that material only);
 * - empty **`mf-led`**: where the state light goes — a small emissive cylinder in the colour of
 *   the machine's state is added there (one geometry for every machine, one material per colour);
 * - animation **`mf-run`** (else the first clip): played while the machine is producing, paused
 *   otherwise. Each instance starts at a random time so identical machines do not move in step.
 *
 * Nothing is required: a GLB without these names shows as it is, still and unrecoloured.
 *
 * The scene freezes the instance's matrices once it is placed (`render-budget.ts`): `advance`
 * composes those of the nodes the animation moves, the others are never composed again.
 */
import {
  type AnimationAction,
  AnimationMixer,
  Color,
  CylinderGeometry,
  type Group,
  type Material,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  PropertyBinding
} from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { SHARED_KEY } from './dispose.js';
import type { LoadedModel } from './model-cache.js';

export const ACCENT_MATERIAL = 'mf-accent';
export const LED_NODE = 'mf-led';
export const RUN_CLIP = 'mf-run';

const LED_RADIUS = 0.075;
const LED_LENGTH = 0.24;
const LED_GLOW = 2.4;

/** The state light's geometry, and its material by colour: shared by every machine of every view, never freed. */
let ledGeometry: CylinderGeometry | null = null;
const ledMaterials = new Map<string, MeshStandardMaterial>();

function sharedLedGeometry(): CylinderGeometry {
  if (!ledGeometry) {
    ledGeometry = new CylinderGeometry(LED_RADIUS, LED_RADIUS, LED_LENGTH, 14);
    ledGeometry.userData[SHARED_KEY] = true;
  }
  return ledGeometry;
}

function ledMaterial(color: string): MeshStandardMaterial {
  let material = ledMaterials.get(color);
  if (!material) {
    material = new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: LED_GLOW, roughness: 0.3 });
    material.userData[SHARED_KEY] = true;
    ledMaterials.set(color, material);
  }
  return material;
}

export class ModelInstance {
  readonly root: Group;
  private readonly mixer: AnimationMixer | null = null;
  private readonly action: AnimationAction | null = null;
  private readonly led: Mesh | null = null;
  /** The nodes the animation moves: their matrices are composed at each step. */
  private readonly moved: Object3D[] = [];

  constructor(model: LoadedModel, accent?: string) {
    this.root = cloneSkinned(model.scene) as Group;
    if (accent) this.recolor(accent);

    const anchor = this.root.getObjectByName(LED_NODE);
    if (anchor) {
      this.led = new Mesh(sharedLedGeometry(), ledMaterial('#808080'));
      anchor.add(this.led);
    }

    const clip = model.animations.find((a) => a.name === RUN_CLIP) ?? model.animations[0];
    if (clip) {
      this.mixer = new AnimationMixer(this.root);
      this.action = this.mixer.clipAction(clip);
      this.action.play();
      this.action.time = Math.random() * clip.duration;
      this.action.paused = true;
      const names = new Set(clip.tracks.map((t) => PropertyBinding.parseTrackName(t.name).nodeName));
      for (const name of names) {
        const node = this.root.getObjectByName(name);
        if (node) this.moved.push(node);
      }
    }
  }

  /** True while the model moves (producing, with an animation). */
  get animating(): boolean {
    return Boolean(this.action && !this.action.paused);
  }

  /** Show the machine's state: the LED colour, and the animation running only while producing. */
  setState(color: string, running: boolean): void {
    if (this.led) this.led.material = ledMaterial(color);
    if (this.action) this.action.paused = !running;
  }

  /** Advance the animation by `dt` seconds, and compose the matrices of the nodes it moved. */
  advance(dt: number): void {
    if (!this.animating) return;
    this.mixer?.update(dt);
    for (const node of this.moved) node.updateMatrix();
  }

  /** Stop the animation; the meshes are disposed with the scene (shared ones excepted). */
  dispose(): void {
    this.mixer?.stopAllAction();
    this.mixer?.uncacheRoot(this.root);
  }

  /** This instance's own copy of the `mf-accent` material(s), in the machine's colour. */
  private recolor(accent: string): void {
    const own = new Map<Material, Material>();
    this.root.traverse((obj: Object3D) => {
      const mesh = obj as Mesh;
      if (!mesh.isMesh) return;
      const swap = (m: Material): Material => {
        if (m.name !== ACCENT_MATERIAL) return m;
        let copy = own.get(m);
        if (!copy) {
          copy = m.clone();
          delete copy.userData[SHARED_KEY];
          (copy as MeshStandardMaterial).color?.set(new Color(accent));
          own.set(m, copy);
        }
        return copy;
      };
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(swap) : swap(mesh.material);
    });
  }
}
