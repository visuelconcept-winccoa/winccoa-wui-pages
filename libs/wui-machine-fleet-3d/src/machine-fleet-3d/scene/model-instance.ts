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
 *   The atelier may choose another of the model's animations for a state (`Atelier.modelAnimations`);
 *   one gives way to the other in a short fade.
 *
 * Nothing is required: a GLB without these names shows as it is, still and unrecoloured.
 *
 * The scene freezes the instance's matrices once it is placed (`render-budget.ts`): `advance`
 * composes those of the nodes the animation moves, the others are never composed again.
 */
import {
  type AnimationAction,
  type AnimationClip,
  AnimationMixer,
  Color,
  CylinderGeometry,
  type Group,
  LoopOnce,
  LoopRepeat,
  type Material,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  PropertyBinding
} from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { SHARED_KEY } from './dispose.js';
import type { LoadedModel } from './model-cache.js';
import type { StateAnimation } from '../types.js';

export const ACCENT_MATERIAL = 'mf-accent';
export const LED_NODE = 'mf-led';
export const RUN_CLIP = 'mf-run';

/** Time (s) an animation takes to give way to the next one. */
const FADE_S = 0.4;

/** What the model does: a clip, played or held, in a loop or once; `null`: it holds the pose it has. */
interface Motion {
  clip: string;
  once: boolean;
  paused: boolean;
}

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
  private readonly clips: readonly AnimationClip[];
  private readonly led: Mesh | null = null;
  private action: AnimationAction | null = null;
  /** Animations giving way to the current one, and the time left (s). */
  private readonly fading = new Set<AnimationAction>();
  private fadeLeft = 0;
  /** The nodes a clip moves: their matrices are composed at each step. */
  private readonly nodes = new Map<AnimationClip, Object3D[]>();
  /** What the state asks for (undefined: no state yet), and what is tried out instead (the edit panel). */
  private wanted: Motion | null | undefined;
  private tried: Motion | null = null;
  private shown = '';

  constructor(model: LoadedModel, accent?: string) {
    this.clips = model.animations;
    this.root = cloneSkinned(model.scene) as Group;
    if (accent) this.recolor(accent);

    const anchor = this.root.getObjectByName(LED_NODE);
    if (anchor) {
      this.led = new Mesh(sharedLedGeometry(), ledMaterial('#808080'));
      anchor.add(this.led);
    }

    if (model.animations.length > 0) this.mixer = new AnimationMixer(this.root);
  }

  /** True while the model moves: an animation plays, or gives way to another. */
  get animating(): boolean {
    return this.fadeLeft > 0 || Boolean(this.action && !this.action.paused);
  }

  /**
   * Show the machine's state: the LED colour, and the animation the atelier chose for it — else (none chosen, or no
   * longer in the model) the run animation, played only while producing.
   */
  setState(color: string, running: boolean, chosen?: StateAnimation): void {
    if (this.led) this.led.material = ledMaterial(color);
    const first = this.wanted === undefined;
    if (chosen?.clip === '') this.wanted = null;
    else if (chosen && this.clip(chosen.clip)) this.wanted = { clip: chosen.clip, once: Boolean(chosen.once), paused: false };
    else {
      const run = this.clip(RUN_CLIP) ?? this.clips[0];
      this.wanted = run ? { clip: run.name, once: false, paused: !running } : null;
    }
    if (!this.tried) this.show(this.wanted, first);
  }

  /** Play an animation whatever the state, to see it (`null`: back to the state's). */
  tryOut(animation: StateAnimation | null): void {
    this.tried = animation && this.clip(animation.clip) ? { clip: animation.clip, once: Boolean(animation.once), paused: false } : null;
    this.shown = '';
    this.show(this.tried ?? this.wanted ?? null, false);
  }

  /** Advance the animations by `dt` seconds, and compose the matrices of the nodes they moved. */
  advance(dt: number): void {
    if (!this.animating) return;
    this.mixer?.update(dt);
    const moved = [...this.fading];
    this.fadeLeft = Math.max(0, this.fadeLeft - dt);
    if (this.fadeLeft === 0) {
      // Out of the mix: the nodes only they moved are back where the model has them.
      for (const action of this.fading) action.stop();
      this.fading.clear();
    }
    if (this.action) moved.push(this.action);
    for (const action of moved) for (const node of this.nodesOf(action.getClip())) node.updateMatrix();
  }

  private clip(name: string): AnimationClip | undefined {
    return this.clips.find((c) => c.name === name);
  }

  /** `first`: the state the machine is in when it appears — a clip played once is already over. */
  private show(motion: Motion | null, first: boolean): void {
    const key = motion ? `${motion.clip}|${motion.once}|${motion.paused}` : '-';
    if (key === this.shown) return;
    this.shown = key;
    if (!motion) {
      if (this.action) this.action.paused = true;
      return;
    }
    const clip = this.clip(motion.clip);
    if (!clip || !this.mixer) return;
    const next = this.mixer.clipAction(clip);
    const before = this.action;
    const resumed = next === before && !motion.once && next.loop === LoopRepeat;
    if (!resumed) {
      next.reset();
      next.setLoop(motion.once ? LoopOnce : LoopRepeat, motion.once ? 1 : Infinity);
      next.clampWhenFinished = true;
      next.setEffectiveWeight(1);
      next.play();
      // In a loop from the start: identical machines do not move in step.
      if (!motion.once && !before) next.time = Math.random() * clip.duration;
      if (before && before !== next) {
        this.fading.delete(next);
        this.fading.add(before);
        before.fadeOut(FADE_S);
        next.fadeIn(FADE_S);
        this.fadeLeft = FADE_S;
      }
    }
    next.paused = motion.paused;
    this.action = next;
    if (motion.once && first) {
      next.time = clip.duration;
      next.paused = true;
      this.mixer.update(0);
      for (const node of this.nodesOf(clip)) node.updateMatrix();
    }
  }

  private nodesOf(clip: AnimationClip): Object3D[] {
    let nodes = this.nodes.get(clip);
    if (!nodes) {
      const names = new Set(clip.tracks.map((t) => PropertyBinding.parseTrackName(t.name).nodeName));
      nodes = [...names].map((name) => this.root.getObjectByName(name)).filter((n): n is Object3D => Boolean(n));
      this.nodes.set(clip, nodes);
    }
    return nodes;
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
