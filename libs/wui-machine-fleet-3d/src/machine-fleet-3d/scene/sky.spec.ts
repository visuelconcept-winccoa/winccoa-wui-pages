// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest';
import type { Color } from 'three';
import { SKY_PRESETS, chosenSky, skyColors } from './sky.js';

const lum = (c: Color): number => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

// Token values of the kind iX resolves (light and dark themes).
const LIGHT = { background: 'rgb(243, 243, 240)', surface: 'rgb(255, 255, 255)', info: 'rgb(0, 126, 177)', warm: 'rgb(230, 179, 0)', text: 'rgb(0, 0, 40)' };
const DARK = { background: 'rgb(15, 22, 25)', surface: 'rgb(35, 48, 55)', info: 'rgb(0, 190, 220)', warm: 'rgb(255, 210, 0)', text: 'rgb(245, 252, 255)' };

describe('skyColors', () => {
  for (const [name, tokens] of [['light', LIGHT], ['dark', DARK]] as const) {
    it(`${name} theme: the zenith is darker and bluer than the horizon`, () => {
      const { zenith, horizon } = skyColors(tokens);
      expect(lum(zenith)).toBeLessThan(lum(horizon));
      expect(zenith.b - zenith.r).toBeGreaterThan(horizon.b - horizon.r);
    });

    it(`${name} theme: the horizon is slightly warm (red above blue)`, () => {
      const { horizon } = skyColors(tokens);
      expect(horizon.r).toBeGreaterThanOrEqual(horizon.b);
    });
  }

  it('light theme: the horizon stays the light page background', () => {
    expect(lum(skyColors(LIGHT).horizon)).toBeGreaterThan(0.7);
  });
});

describe('chosenSky', () => {
  it('follows the theme without a choice', () => {
    expect(chosenSky(undefined)).toBeNull();
    expect(chosenSky({ preset: 'theme' })).toBeNull();
  });

  it('gives the colours of a ready-made sky, and the user’s own', () => {
    expect(chosenSky({ preset: 'night' })).toEqual(SKY_PRESETS.night);
    expect(chosenSky({ preset: 'custom', zenith: '#102030', horizon: '#A0B0C0' })).toEqual({ zenith: '#102030', horizon: '#A0B0C0' });
  });

  it('follows the theme for a value out of shape', () => {
    expect(chosenSky({ preset: 'custom', zenith: '#102030' })).toBeNull();
    expect(chosenSky({ preset: 'custom', zenith: 'red;', horizon: '#a0b0c0' })).toBeNull();
    expect(chosenSky({ preset: 'toString' as 'day' })).toBeNull();
  });
});
