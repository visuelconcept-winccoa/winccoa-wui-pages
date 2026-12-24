// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * The marks on the floor of the machines in alert (layout/floor-marks.ts): around each one, a band like a factory's
 * safety tape — stripes at 45° of its state's colour and black, coloured edges, rounded corners — and a faint glow
 * beyond, readable on a light floor as on a dark one, near and from afar (the stripes blend to their mean colour where
 * they get finer than a pixel). While it pulses, its stripes run. One instanced mesh for them all, one draw call
 * whatever their number; the models are not touched. A mark that appears pulses for PULSE_SECONDS, then stays still:
 * the view draws again only while one pulses.
 */
import {
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  Vector3
} from 'three';
import type { FloorRect } from '../layout/geometry.js';
import { PULSE_SECONDS, pulsing, type MarkStarts } from '../layout/floor-marks.js';

/** A mark to draw: the machine's rectangle on the floor and its state's colour. */
export interface AlertMark {
  id: string;
  rect: FloorRect;
  color: string;
}

/** Height of the marks over the floor: above the zones (layout-overlay.ts), under the footprints of the edit mode. */
const MARK_Y = 0.06;
/** The band around a machine's rectangle (m): its gap to the rectangle, its width, the radius of its corners. */
const GAP = 0.15;
const BAND = 0.42;
const RADIUS = 0.35;
/** The coloured edges of the band (m), the period of its stripes (m), the faint glow beyond it (m). */
const RIM = 0.06;
const STRIPE = 0.55;
const GLOW = 0.7;
/** Room around the rectangle the plane of a mark covers: the band and its glow. */
const MARGIN = GAP + BAND + GLOW;
/** Seconds of one pulse; stripes run this many periods a second while the mark pulses (a whole number in all). */
const PULSE_PERIOD = 1.2;
const STRIPE_SPEED = 0.75;
const LONG_AGO = -1e6;

const f2 = (n: number): string => n.toFixed(3);

const VERTEX = /* glsl */ `
  uniform float uTime;
  attribute float aStart;
  varying vec2 vPos;
  varying vec2 vHalf;
  varying vec3 vColor;
  varying float vPulse;
  varying float vRun;
  void main() {
    vec2 size = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[2].xyz));
    vPos = position.xz * size;
    vHalf = size * 0.5 - ${f2(MARGIN)};
    vColor = instanceColor;
    float age = uTime - aStart;
    vPulse = age < ${PULSE_SECONDS.toFixed(1)} ? 0.65 + 0.35 * cos(age * 6.2831853 / ${f2(PULSE_PERIOD)}) : 1.0;
    // The stripes run while the mark pulses, and stop where they started (PULSE_SECONDS × STRIPE_SPEED is whole).
    vRun = clamp(age, 0.0, ${PULSE_SECONDS.toFixed(1)}) * ${f2(STRIPE_SPEED)};
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  varying vec2 vPos;
  varying vec2 vHalf;
  varying vec3 vColor;
  varying float vPulse;
  varying float vRun;
  float sdRoundBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  }
  void main() {
    // Distance (m) to the middle line of the band, around the machine's rectangle with rounded corners.
    float d = sdRoundBox(vPos, vHalf + ${f2(GAP + BAND / 2)}, ${f2(RADIUS)});
    float aa = max(fwidth(d), 0.001);
    float half_ = ${f2(BAND / 2)};
    float band = 1.0 - smoothstep(half_ - aa, half_ + aa, abs(d));
    float core = 1.0 - smoothstep(half_ - ${f2(RIM)} - aa, half_ - ${f2(RIM)} + aa, abs(d));
    // Safety-tape stripes at 45°: the state's colour and black, blended to their mean where they get finer than a pixel.
    float s = (vPos.x + vPos.y) / ${f2(STRIPE)} - vRun;
    float tri = abs(fract(s) - 0.5) * 2.0;
    float w = clamp(fwidth(s) * 2.0, 0.0001, 0.5);
    float stripe = smoothstep(0.5 - w, 0.5 + w, tri);
    vec3 dark = vec3(0.06);
    vec3 tape = mix(dark, vColor, stripe);
    vec3 color = mix(vColor, tape, core);
    // A faint glow beyond the band, so a mark is seen from afar.
    float out_ = d - half_;
    float glow = out_ > 0.0 ? pow(1.0 - clamp(out_ / ${f2(GLOW)}, 0.0, 1.0), 2.0) * 0.28 : 0.0;
    float alpha = max(band * 0.95, glow) * vPulse;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(mix(vColor, color, band), alpha);
  }
`;

export class AlertMarks {
  readonly mesh: InstancedMesh<PlaneGeometry, ShaderMaterial>;
  private starts: InstancedBufferAttribute;
  private shown: MarkStarts = new Map();
  private readonly matrix = new Matrix4();
  private readonly turn = new Quaternion();
  private readonly at = new Vector3();
  private readonly size = new Vector3();
  private readonly color = new Color();
  private static readonly UP = new Vector3(0, 1, 0);
  private readonly time = { value: 0 };
  /**
   * The clock's origin (seconds), moved to each update of the marks: the shader counts from it, as a float32 of seconds
   * since the page opened would make a pulse jerk in a view left open for weeks. A mark pulses only just after an
   * update (a new one is one), and an old one is still whatever its age.
   */
  private epoch = performance.now() / 1000;

  constructor(capacity = 64) {
    const geometry = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const material = new ShaderMaterial({
      uniforms: { uTime: this.time },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      fog: false
    });
    this.mesh = new InstancedMesh(geometry, material, capacity);
    this.starts = this.startsFor(capacity);
    this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.name = 'mf-alert-marks';
  }

  /** The marks to draw, and when each appeared (seconds, floor-marks.ts). */
  set(marks: readonly AlertMark[], starts: MarkStarts): void {
    this.shown = starts;
    this.epoch = performance.now() / 1000;
    if (marks.length > this.mesh.instanceMatrix.count) this.grow(marks.length);
    marks.forEach((mark, i) => {
      const { rect } = mark;
      this.turn.setFromAxisAngle(AlertMarks.UP, (rect.angle * Math.PI) / 180);
      this.at.set(rect.x, MARK_Y, rect.z);
      this.size.set(rect.w + 2 * MARGIN, 1, rect.d + 2 * MARGIN);
      this.mesh.setMatrixAt(i, this.matrix.compose(this.at, this.turn, this.size));
      this.mesh.setColorAt(i, this.color.setStyle(mark.color));
      // Long ago rather than -Infinity, which a GPU need not keep.
      this.starts.setX(i, Math.max((starts.get(mark.id)?.at ?? -Infinity) - this.epoch, LONG_AGO));
    });
    this.mesh.count = marks.length;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.starts.needsUpdate = true;
  }

  /** The clock of the pulse (seconds, as the starts). */
  setTime(now: number): void {
    this.time.value = now - this.epoch;
  }

  /** Whether a mark shown pulses at `now`: the view then draws on. */
  pulsing(now: number): boolean {
    if (this.mesh.count === 0 || !this.mesh.visible) return false;
    for (const { at } of this.shown.values()) if (pulsing(at, now)) return true;
    return false;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }

  private startsFor(capacity: number): InstancedBufferAttribute {
    const starts = new InstancedBufferAttribute(new Float32Array(capacity), 1);
    starts.setUsage(DynamicDrawUsage);
    this.mesh.geometry.setAttribute('aStart', starts);
    return starts;
  }

  /** Room for more marks: the buffers made larger (instanced attributes cannot grow in place). */
  private grow(needed: number): void {
    const capacity = Math.max(needed, this.mesh.instanceMatrix.count * 2);
    this.mesh.instanceMatrix = new InstancedBufferAttribute(new Float32Array(capacity * 16), 16);
    this.mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    this.starts = this.startsFor(capacity);
  }
}
