// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/** The look shared by the tabs of the edit panel that are their own elements (mf-layout-panel.ts, mf-zones-panel.ts). */
import { css } from 'lit';

export const PART_STYLES = css`
  :host {
    display: flex;
    flex-direction: column;
    gap: 0.75rem;
  }
  .part {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
    padding: 0.75rem;
    border: 1px solid var(--theme-color-soft-bdr);
    border-radius: var(--theme-default-border-radius);
  }
  .part__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .hint {
    margin: 0;
    color: var(--theme-color-soft-text);
  }
  .alert {
    margin: 0;
    color: var(--theme-color-alarm);
  }
  .icons {
    display: flex;
    flex-wrap: wrap;
    gap: 0.25rem;
  }
  .grid2 {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 0.5rem;
  }
  ix-input,
  ix-select,
  ix-number-input,
  .part > ix-button {
    width: 100%;
    min-width: 0;
  }
  ul {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .item {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    padding: 0.4rem 0.5rem;
    font: inherit;
    text-align: left;
    color: var(--theme-color-std-text);
    background: var(--theme-color-1);
    border: 1px solid var(--theme-color-soft-bdr);
    border-radius: var(--theme-default-border-radius);
  }
  .item:focus-visible {
    outline: 1px solid var(--theme-color-focus-bdr);
    outline-offset: 1px;
  }
  .item__name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .item__note {
    flex-shrink: 0;
    color: var(--theme-color-soft-text);
  }
`;

/** Two decimals at most, as the fields show metres. */
export const metres = (v: number): number => Math.round(v * 100) / 100 || 0;
