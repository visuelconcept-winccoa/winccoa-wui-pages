// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * The sky behind the 3D view: a vertical gradient across the canvas, soft blue-grey at the top, lighter
 * and slightly warm towards the bottom (the horizon's colour, which the fog takes too). A screen-wide
 * background, not a dome: the view looks down on the building (38° by default) and never reaches the
 * horizon — a dome seen from above is a bowl of rings. The terrain only takes the shadows
 * (building-builder.ts): the sky shows all around the building. A 2×256 texture, no cost per frame.
 *
 * Its colours come from the iX theme (light or dark): {@link skyColors} mixes the theme's tokens,
 * resolved by the page (`--theme-color-1`, `-2`, `-info`, `-warning`, `-std-text`). Kept muted, so
 * the machines' state colours stay what stands out.
 *
 * An atelier may choose another sky (building configuration): a ready-made one ({@link SKY_PRESETS}) or
 * two colours of its own; those do not follow the theme.
 */
import { CanvasTexture, Color, LinearFilter, SRGBColorSpace } from 'three';
import type { SkyConfig, SkyPreset } from '../types.js';

/** The theme's tokens, as CSS colours (computed values). */
export interface SkyTokens {
  /** --theme-color-1: the page background. */
  background: string;
  /** --theme-color-2: the panels' background. */
  surface: string;
  /** --theme-color-info: the blue the top leans to. */
  info: string;
  /** --theme-color-warning: the warmth of the horizon. */
  warm: string;
  /** --theme-color-std-text: the text colour (dark in the light theme, light in the dark one). */
  text: string;
}

export interface SkyColors {
  zenith: Color;
  horizon: Color;
}

/** Where the gradient reaches the horizon's colour, from the top of the canvas (0..1). */
export const HORIZON_AT = 0.75;
const HEIGHT = 256;

/** The ready-made skies (`#rrggbb`). */
export const SKY_PRESETS: Record<Exclude<SkyPreset, 'theme' | 'custom'>, { zenith: string; horizon: string }> = {
  day: { zenith: '#4f8fc9', horizon: '#dcebf5' },
  overcast: { zenith: '#8b98a5', horizon: '#d5dade' },
  sunset: { zenith: '#3f4a7a', horizon: '#f0b48a' },
  night: { zenith: '#070b18', horizon: '#26344f' }
};

/**
 * The two colours of an atelier's own sky; null when it follows the theme (no choice, or a value out of
 * shape: an atelier JSON is imported as it is).
 */
export function chosenSky(sky: SkyConfig | undefined): { zenith: string; horizon: string } | null {
  if (!sky || sky.preset === 'theme') return null;
  if (sky.preset !== 'custom') return Object.hasOwn(SKY_PRESETS, sky.preset) ? SKY_PRESETS[sky.preset] : null;
  const { zenith, horizon } = sky;
  return isHexColor(zenith) && isHexColor(horizon) ? { zenith, horizon } : null;
}

function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
}

/** Relative luminance of a colour (linear components). */
function luminance(c: Color): number {
  return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
}

/**
 * The sky of a theme. Light theme: the horizon is the page background, a touch warm; the top leans to
 * the info blue and a little to the text (darker). Dark theme: the horizon is the panels' colour
 * lightened towards the text, a touch warm; the top, the page background leaning to the info blue.
 */
export function skyColors(tokens: SkyTokens): SkyColors {
  const background = new Color(tokens.background);
  const surface = new Color(tokens.surface);
  const info = new Color(tokens.info);
  const warm = new Color(tokens.warm);
  const text = new Color(tokens.text);
  if (luminance(background) > 0.25) {
    const horizon = background.clone().lerp(warm, 0.07);
    const zenith = horizon.clone().lerp(info, 0.3).lerp(text, 0.1);
    return { zenith, horizon };
  }
  const horizon = surface.clone().lerp(text, 0.08).lerp(warm, 0.03);
  const zenith = background.clone().lerp(info, 0.12);
  return { zenith, horizon };
}

/** The gradient, as `scene.background` (drawn by three.js over the whole canvas, not tone-mapped). */
export class SkyBackdrop {
  readonly texture: CanvasTexture;
  private readonly canvas: HTMLCanvasElement;

  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 2;
    this.canvas.height = HEIGHT;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.minFilter = LinearFilter;
    this.texture.magFilter = LinearFilter;
    this.texture.generateMipmaps = false;
  }

  setColors(colors: SkyColors): void {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    // Mixed in linear light (smoother than the canvas' own sRGB gradient), written as sRGB.
    const c = new Color();
    for (let y = 0; y < HEIGHT; y++) {
      const t = Math.min(1, y / (HEIGHT * HORIZON_AT));
      const s = t * t * (3 - 2 * t);
      ctx.fillStyle = `#${c.copy(colors.zenith).lerp(colors.horizon, s).getHexString()}`;
      ctx.fillRect(0, y, 2, 1);
    }
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
  }
}
