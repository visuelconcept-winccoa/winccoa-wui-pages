// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * The marks on the floor of the machines in alert (layout/floor-marks.ts): around each one, a band like a factory's
 * safety tape — stripes at 45° of its state's colour and black, coloured edges, rounded corners — a faint glow beyond,
 * and a curtain of light rising from the band, fading upwards: seen from afar and from a low eye, over the machine
 * that hides part of the band (the stripes blend to their mean colour where they get finer than a pixel). A mark that
 * appears pulses for PULSE_SECONDS, its stripes running, then stays still; the mark of a machine in a fault breathes as
 * long as the fault lasts (BREATH_PERIOD). One instanced mesh for the bands, one for the curtains: two draw calls
 * whatever their number; the models are not touched. The view draws again only while one pulses or breathes.
 */
import {
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  Vector3
} from 'three';
import type { FloorRect } from '../layout/geometry.js';
import { PULSE_SECONDS, breath, pulsing, type MarkStarts } from '../layout/floor-marks.js';

/** A mark to draw: the machine's rectangle on the floor, its state's colour, and whether that state is a fault. */
export interface AlertMark {
  id: string;
  rect: FloorRect;
  color: string;
  fault: boolean;
}

/** Height of the marks over the floor: above the zones (layout-overlay.ts), under the footprints of the edit mode. */
const MARK_Y = 0.06;
/** The band around a machine's rectangle (m): its gap to the rectangle, its width, the radius of its corners. */
const GAP = 0.15;
const BAND = 0.42;
const RADIUS = 0.35;
/** The coloured edges of the band (m), the period of its stripes (m), the faint glow beyond it (m) and its strength. */
const RIM = 0.09;
const STRIPE = 0.55;
const GLOW = 0.7;
const GLOW_ALPHA = 0.4;
/** Room around the rectangle the plane of a mark covers: the band and its glow. */
const MARGIN = GAP + BAND + GLOW;
/** The curtain of light (m): its height, its opacity at its foot; it rises from the middle of the band. */
const CURTAIN_HEIGHT = 2;
const CURTAIN_ALPHA = 0.65;
/** Segments of a quarter of the curtain's rounded corners. */
const CORNER_SEGMENTS = 6;
/** Seconds of one pulse; stripes run this many periods a second while the mark pulses (a whole number in all). */
const PULSE_PERIOD = 1.2;
const STRIPE_SPEED = 0.75;
/** The brightness of a fault's mark at the bottom of its breath (1 at the top). */
const BREATH_LOW = 0.45;
const LONG_AGO = -1e6;

const f2 = (n: number): string => n.toFixed(3);

/** The brightness of a mark (GLSL, `age` and `aFault` in scope): its pulse, then still, or breathing in a fault. */
const BRIGHTNESS = /* glsl */ `
  age < ${PULSE_SECONDS.toFixed(1)}
    ? 0.65 + 0.35 * cos(age * 6.2831853 / ${f2(PULSE_PERIOD)})
    : (aFault > 0.5 ? ${f2(BREATH_LOW)} + ${f2(1 - BREATH_LOW)} * uBreath : 1.0)
`;

const BAND_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uBreath;
  attribute float aStart;
  attribute float aFault;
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
    vPulse = ${BRIGHTNESS};
    // The stripes run while the mark pulses, and stop where they started (PULSE_SECONDS × STRIPE_SPEED is whole).
    vRun = clamp(age, 0.0, ${PULSE_SECONDS.toFixed(1)}) * ${f2(STRIPE_SPEED)};
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;

const BAND_FRAGMENT = /* glsl */ `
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
    // A glow beyond the band, so a mark is seen from afar.
    float out_ = d - half_;
    float glow = out_ > 0.0 ? pow(1.0 - clamp(out_ / ${f2(GLOW)}, 0.0, 1.0), 2.0) * ${f2(GLOW_ALPHA)} : 0.0;
    float alpha = max(band, glow) * vPulse;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(mix(vColor, color, band), alpha);
  }
`;

const CURTAIN_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uBreath;
  attribute float aStart;
  attribute float aFault;
  attribute vec2 aHalf;
  attribute vec2 aCorner;
  attribute vec2 aDir;
  varying vec3 vColor;
  varying float vPulse;
  varying float vUp;
  void main() {
    // On the middle line of the band: the corner's centre, then out along the arc of its rounded corner.
    vec2 p = aCorner * (aHalf - ${f2(RADIUS)}) + aDir * ${f2(RADIUS)};
    vUp = position.y;
    vColor = instanceColor;
    float age = uTime - aStart;
    vPulse = ${BRIGHTNESS};
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(p.x, position.y * ${f2(CURTAIN_HEIGHT)}, p.y, 1.0);
  }
`;

const CURTAIN_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vPulse;
  varying float vUp;
  void main() {
    // Brightest at its foot, fading upwards; a touch of white low down, like light.
    float fade = pow(1.0 - vUp, 1.2);
    float alpha = ${f2(CURTAIN_ALPHA)} * fade * vPulse;
    if (alpha < 0.01) discard;
    gl_FragColor = vec4(mix(vColor, vec3(1.0), 0.18 * fade), alpha);
  }
`;

/**
 * The curtain's wall, once for every mark: a strip around a rounded rectangle, from the floor (y 0) to its top (y 1).
 * Each point gives its corner (signs of x and z) and its direction on that corner's arc; the shader places it from the
 * mark's half-size, so the corners keep their radius whatever the machine's size.
 */
function curtainGeometry(): BufferGeometry {
  const corners: [number, number][] = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  const position: number[] = [];
  const corner: number[] = [];
  const dir: number[] = [];
  corners.forEach(([sx, sz], c) => {
    for (let k = 0; k <= CORNER_SEGMENTS; k++) {
      const a = (c + k / CORNER_SEGMENTS) * (Math.PI / 2);
      for (const y of [0, 1]) {
        position.push(0, y, 0);
        corner.push(sx, sz);
        dir.push(Math.cos(a), Math.sin(a));
      }
    }
  });
  const points = position.length / 6;
  const index: number[] = [];
  for (let i = 0; i < points; i++) {
    const j = (i + 1) % points;
    index.push(2 * i, 2 * j, 2 * i + 1, 2 * i + 1, 2 * j, 2 * j + 1);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(position, 3));
  geometry.setAttribute('aCorner', new Float32BufferAttribute(corner, 2));
  geometry.setAttribute('aDir', new Float32BufferAttribute(dir, 2));
  geometry.setIndex(index);
  return geometry;
}

/** The per-mark attributes of one of the two meshes, grown together. */
interface Instances {
  starts: InstancedBufferAttribute;
  faults: InstancedBufferAttribute;
}

export class AlertMarks {
  /** The bands and the curtains, added to the scene together. */
  readonly group = new Group();
  private readonly bands: InstancedMesh<PlaneGeometry, ShaderMaterial>;
  private readonly curtains: InstancedMesh<BufferGeometry, ShaderMaterial>;
  private bandData: Instances;
  private curtainData: Instances;
  private halves: InstancedBufferAttribute;
  private shown: MarkStarts = new Map();
  private faults = 0;
  private readonly matrix = new Matrix4();
  private readonly turn = new Quaternion();
  private readonly at = new Vector3();
  private readonly size = new Vector3();
  private readonly one = new Vector3(1, 1, 1);
  private readonly color = new Color();
  private static readonly UP = new Vector3(0, 1, 0);
  private readonly time = { value: 0 };
  private readonly breathing = { value: 1 };
  /**
   * The clock's origin (seconds), moved to each update of the marks: the shader counts from it, as a float32 of seconds
   * since the page opened would make a pulse jerk in a view left open for weeks. A mark pulses only just after an
   * update (a new one is one), and an old one is still whatever its age.
   */
  private epoch = performance.now() / 1000;

  constructor(capacity = 64) {
    const uniforms = { uTime: this.time, uBreath: this.breathing };
    const common = { uniforms, transparent: true, depthWrite: false, fog: false };
    this.bands = new InstancedMesh(
      new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new ShaderMaterial({ ...common, vertexShader: BAND_VERTEX, fragmentShader: BAND_FRAGMENT }),
      capacity
    );
    this.curtains = new InstancedMesh(
      curtainGeometry(),
      new ShaderMaterial({ ...common, vertexShader: CURTAIN_VERTEX, fragmentShader: CURTAIN_FRAGMENT, side: DoubleSide }),
      capacity
    );
    this.bandData = this.instancesFor(this.bands, capacity);
    this.curtainData = this.instancesFor(this.curtains, capacity);
    this.halves = this.halvesFor(capacity);
    for (const [mesh, order, name] of [[this.bands, 1, 'mf-alert-marks'], [this.curtains, 2, 'mf-alert-curtains']] as const) {
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      mesh.name = name;
      this.group.add(mesh);
    }
  }

  /** The marks to draw, and when each appeared (seconds, floor-marks.ts). */
  set(marks: readonly AlertMark[], starts: MarkStarts): void {
    this.shown = starts;
    this.epoch = performance.now() / 1000;
    if (marks.length > this.bands.instanceMatrix.count) this.grow(marks.length);
    this.faults = 0;
    marks.forEach((mark, i) => {
      const { rect } = mark;
      this.turn.setFromAxisAngle(AlertMarks.UP, (rect.angle * Math.PI) / 180);
      this.at.set(rect.x, MARK_Y, rect.z);
      this.size.set(rect.w + 2 * MARGIN, 1, rect.d + 2 * MARGIN);
      this.bands.setMatrixAt(i, this.matrix.compose(this.at, this.turn, this.size));
      this.curtains.setMatrixAt(i, this.matrix.compose(this.at, this.turn, this.one));
      this.halves.setXY(i, rect.w / 2 + GAP + BAND / 2, rect.d / 2 + GAP + BAND / 2);
      this.color.setStyle(mark.color);
      this.bands.setColorAt(i, this.color);
      this.curtains.setColorAt(i, this.color);
      // Long ago rather than -Infinity, which a GPU need not keep.
      const start = Math.max((starts.get(mark.id)?.at ?? -Infinity) - this.epoch, LONG_AGO);
      for (const data of [this.bandData, this.curtainData]) {
        data.starts.setX(i, start);
        data.faults.setX(i, mark.fault ? 1 : 0);
      }
      if (mark.fault) this.faults++;
    });
    for (const mesh of [this.bands, this.curtains]) {
      mesh.count = marks.length;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    for (const data of [this.bandData, this.curtainData]) {
      data.starts.needsUpdate = true;
      data.faults.needsUpdate = true;
    }
    this.halves.needsUpdate = true;
  }

  /** Whether the curtains of light rise from the bands (`DisplayConfig.floorCurtain`). */
  setCurtains(shown: boolean): void {
    this.curtains.visible = shown;
  }

  /** The clock of the pulse and of the breath (seconds, as the starts). */
  setTime(now: number): void {
    this.time.value = now - this.epoch;
    this.breathing.value = breath(now);
  }

  /** Whether a mark shown moves at `now` — a new one pulses, a fault's breathes: the view then draws on. */
  animating(now: number): boolean {
    if (this.bands.count === 0 || !this.group.visible) return false;
    if (this.faults > 0) return true;
    for (const { at } of this.shown.values()) if (pulsing(at, now)) return true;
    return false;
  }

  dispose(): void {
    for (const mesh of [this.bands, this.curtains]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.dispose();
    }
  }

  private instancesFor(mesh: InstancedMesh, capacity: number): Instances {
    mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
    const attribute = (name: string): InstancedBufferAttribute => {
      const a = new InstancedBufferAttribute(new Float32Array(capacity), 1);
      a.setUsage(DynamicDrawUsage);
      mesh.geometry.setAttribute(name, a);
      return a;
    };
    return { starts: attribute('aStart'), faults: attribute('aFault') };
  }

  private halvesFor(capacity: number): InstancedBufferAttribute {
    const halves = new InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
    halves.setUsage(DynamicDrawUsage);
    this.curtains.geometry.setAttribute('aHalf', halves);
    return halves;
  }

  /** Room for more marks: the buffers made larger (instanced attributes cannot grow in place). */
  private grow(needed: number): void {
    const capacity = Math.max(needed, this.bands.instanceMatrix.count * 2);
    for (const mesh of [this.bands, this.curtains]) {
      mesh.instanceMatrix = new InstancedBufferAttribute(new Float32Array(capacity * 16), 16);
    }
    this.bandData = this.instancesFor(this.bands, capacity);
    this.curtainData = this.instancesFor(this.curtains, capacity);
    this.halves = this.halvesFor(capacity);
  }
}
