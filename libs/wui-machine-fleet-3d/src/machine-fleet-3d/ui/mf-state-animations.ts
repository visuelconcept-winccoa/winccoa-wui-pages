// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * What a GLB model plays in each state, one row per state of the mapping (edit panel, Symbol tab): automatic (the run
 * animation while producing), held still, or one of the model's animations, in a loop or once. Keeps nothing; tells
 * `wui:animation` ({ state, animation }: undefined = automatic) and `wui:try` (state to play now, null to stop).
 */
import { IXCoreStyles } from '@wincc-oa/wui-shared/styles/ix-core.js';
import { LitElement, css, html, nothing, type TemplateResult } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import type { StateAnimation, StateDef } from '../types.js';
import { MSG, localize } from '../i18n.js';

const AUTO = 'auto';
const HELD = 'held';
/** Before a clip's name in the list's values: a clip may be named as one of the two above. */
const CLIP = 'clip:';

@customElement('mf-state-animations')
export class MfStateAnimations extends LitElement {
  static override readonly styles = [
    IXCoreStyles,
    css`
      :host {
        display: flex;
        flex-direction: column;
        gap: 0.75rem;
      }
      .state {
        display: flex;
        align-items: center;
        gap: 0.4rem;
        margin-bottom: 0.25rem;
      }
      .dot {
        flex-shrink: 0;
        width: 0.6rem;
        height: 0.6rem;
        border-radius: 50%;
      }
      .choice {
        display: flex;
        align-items: center;
        gap: 0.25rem;
      }
      .choice ix-select {
        flex: 1;
        min-width: 0;
      }
      ix-checkbox {
        margin-top: 0.35rem;
      }
    `
  ];

  @property({ attribute: false }) states: StateDef[] = [];
  /** Names of the model's animations. */
  @property({ attribute: false }) clips: string[] = [];
  @property({ attribute: false }) chosen: Record<string, StateAnimation> = {};
  /** The state whose animation is being tried out, or null. */
  @property({ attribute: false }) trying: string | null = null;

  override render(): TemplateResult {
    return html`${this.states.map((s) => this.renderState(s))}`;
  }

  private renderState(state: StateDef): TemplateResult {
    const animation = this.chosen[state.key];
    // An animation no longer in the model (replaced since) plays nothing: shown as automatic, as it behaves.
    const clip = animation && this.clips.includes(animation.clip) ? animation.clip : undefined;
    const held = animation?.clip === '';
    const value = clip === undefined ? (held ? HELD : AUTO) : CLIP + clip;
    const playing = this.trying === state.key;
    return html`<div>
      <div class="state"><span class="dot" style="background: ${state.color}"></span>${state.label}</div>
      <div class="choice">
        <ix-select
          aria-label=${state.label}
          .value=${value}
          @valueChange=${(e: CustomEvent<string>) => {
            if (e.detail && e.detail !== value) this.tell(state.key, toAnimation(String(e.detail), animation?.once));
          }}
        >
          <ix-select-item label=${localize(MSG.edit.animAuto)} value=${AUTO}></ix-select-item>
          <ix-select-item label=${localize(MSG.edit.animHeld)} value=${HELD}></ix-select-item>
          ${this.clips.map((c) => html`<ix-select-item label=${c} value=${CLIP + c}></ix-select-item>`)}
        </ix-select>
        <ix-icon-button
          ghost
          icon=${playing ? 'stop' : 'play'}
          title=${localize(playing ? MSG.edit.animStop : MSG.edit.animTry)}
          ?disabled=${clip === undefined}
          @click=${() => this.emit('try', playing ? null : state.key)}
        ></ix-icon-button>
      </div>
      ${clip === undefined
        ? nothing
        : html`<ix-checkbox
            label=${localize(MSG.edit.animOnce)}
            .checked=${Boolean(animation?.once)}
            @checkedChange=${(e: CustomEvent<boolean>) => {
              if (e.detail !== Boolean(animation?.once)) this.tell(state.key, toAnimation(value, e.detail));
            }}
          ></ix-checkbox>`}
    </div>`;
  }

  private tell(state: string, animation: StateAnimation | undefined): void {
    this.emit('animation', { state, animation });
  }

  private emit(name: string, detail: unknown): void {
    this.dispatchEvent(new CustomEvent(`wui:${name}`, { detail }));
  }
}

function toAnimation(value: string, once = false): StateAnimation | undefined {
  if (value === HELD) return { clip: '' };
  if (!value.startsWith(CLIP)) return undefined;
  const clip = value.slice(CLIP.length);
  return once ? { clip, once } : { clip };
}
