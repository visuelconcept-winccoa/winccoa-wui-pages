// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Icons of the fixed views of the navigation pad: a cube with the face looked at filled. iX has no such icon.
 * Drawn in the colour of the button's text.
 */
import { svg, type SVGTemplateResult } from 'lit';
import type { ViewPreset } from '../scene/orbit-controller.js';

/** A cube seen from the front, a little from above and the right; mirrored for the left. */
const FACES = {
  front: '3,9 15,9 15,21 3,21',
  top: '3,9 9,3 21,3 15,9',
  side: '15,9 21,3 21,15 15,21'
};
/** The cube standing on a corner. */
const ISO_FACES = ['12,3 20,7.5 12,12 4,7.5', '4,7.5 12,12 12,21 4,16.5', '12,12 20,7.5 20,16.5 12,21'];

function face(points: string, filled: boolean): SVGTemplateResult {
  return svg`<polygon points=${points} fill=${filled ? 'currentColor' : 'none'}></polygon>`;
}

function faces(preset: ViewPreset): SVGTemplateResult[] {
  if (preset === 'iso') return ISO_FACES.map((points) => face(points, false));
  const shown = preset === 'left' || preset === 'right' ? 'side' : preset;
  return Object.entries(FACES).map(([name, points]) => face(points, name === shown));
}

export function viewPresetIcon(preset: ViewPreset): SVGTemplateResult {
  return svg`<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <g
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linejoin="round"
      transform=${preset === 'left' ? 'matrix(-1 0 0 1 24 0)' : 'translate(0 0)'}
    >${faces(preset)}</g>
  </svg>`;
}
