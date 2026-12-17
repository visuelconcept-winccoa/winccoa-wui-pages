// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Live datapoint subscriptions of the fleet views (winccoa-wui-pages#107), over the shell's OaRxJsApi WebSocket.
 *
 * - **At most {@link DP_CONNECT_MAX} datapoints per `dpConnect`** (`connectLots`): a list is cut into lots, one
 *   `dpConnect` each, merged into one stream. Each emission of a `dpConnect` carries the values of ALL its
 *   datapoints, not only the one that changed (oa-rx-js-api README): a long list makes every change carry it whole.
 *   A lot that fails (a name that does not exist fails its whole `dpConnect`) ends alone; the others go on.
 * - **One subscription per table for the whole page** (`followShared`): a table (a line's `lookup`, e.g. the article
 *   catalogue) is one datapoint holding a whole JSON document. In a lot, it would travel in full at each change of any
 *   other datapoint of the lot; alone, it travels when it changes. Every line and every view of the page that needs
 *   it shares that subscription, closed with the last one; a late follower gets the last value at once.
 */
import { EMPTY, Observable, Subscription, catchError, defer, merge } from 'rxjs';

/** Most datapoints a single `dpConnect` is given. */
export const DP_CONNECT_MAX = 100;

/** One emission of a `dpConnect`: the datapoints and their values, positionally aligned. */
export interface DpEmission {
  dp: string[];
  value: unknown[];
}

/** The part of OaRxJsApi these subscriptions use. */
export interface DpConnectApi {
  dpConnect(dpName: string | string[], answer: boolean): Observable<DpEmission>;
}

/** `list` in lots of at most `size` items, in order (none for an empty list). */
export function lots<T>(list: readonly T[], size = DP_CONNECT_MAX): T[][] {
  const step = Math.max(1, Math.floor(size));
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += step) out.push(list.slice(i, i + step));
  return out;
}

export interface ConnectLotsOptions {
  /** Most datapoints per `dpConnect` (default {@link DP_CONNECT_MAX}). */
  max?: number;
  /** A lot whose `dpConnect` failed (or could not be opened): it is over, the other lots go on. */
  onError?: (dps: string[], err: unknown) => void;
}

/**
 * Follow `dps` live, one `dpConnect` per lot of at most `max` datapoints, merged: each emission is one lot's
 * `{ dp, value }` (a consumer folds it by name). Completes once every lot has ended; unsubscribing closes them all.
 */
export function connectLots(api: DpConnectApi, dps: readonly string[], answer: boolean, options: ConnectLotsOptions = {}): Observable<DpEmission> {
  const streams = lots([...new Set(dps)], options.max).map((lot) =>
    defer(() => api.dpConnect(lot, answer)).pipe(
      catchError((err: unknown) => {
        options.onError?.(lot, err);
        return EMPTY;
      })
    )
  );
  return streams.length > 0 ? merge(...streams) : EMPTY;
}

interface SharedEntry {
  followers: Set<(value: unknown) => void>;
  subscription: Subscription | null;
  last?: { value: unknown };
}

/** The shared subscriptions, per API (one shell API per page). */
const shared = new WeakMap<DpConnectApi, Map<string, SharedEntry>>();

/** Shared subscriptions currently open for `api` (tests, diagnosis). */
export function sharedCount(api: DpConnectApi): number {
  return shared.get(api)?.size ?? 0;
}

/**
 * Follow the value of one datapoint (a table) through a single `dpConnect` for the whole page, whatever the number of
 * followers: `onValue` gets each value received, at once the last one when it was already received. Returns the
 * function that stops following; the subscription is closed when its last follower stops. A datapoint that cannot be
 * followed (missing, channel dropped) gives no value and is opened anew by the next first follower.
 */
export function followShared(api: DpConnectApi, dp: string, onValue: (value: unknown) => void): () => void {
  let registry = shared.get(api);
  if (!registry) {
    registry = new Map();
    shared.set(api, registry);
  }
  const reg = registry;
  let entry = reg.get(dp);
  if (!entry) {
    const created: SharedEntry = { followers: new Set(), subscription: null };
    reg.set(dp, created);
    entry = created;
    created.subscription = connectLots(api, [dp], true).subscribe({
      next: (e) => {
        const value = e.value[0];
        created.last = { value };
        for (const follower of [...created.followers]) follower(value);
      },
      complete: () => {
        // Over (missing datapoint, channel dropped): the next first follower opens it anew.
        if (reg.get(dp) === created) reg.delete(dp);
      }
    });
  }
  const current = entry;
  current.followers.add(onValue);
  if (current.last) onValue(current.last.value);
  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    current.followers.delete(onValue);
    if (current.followers.size > 0) return;
    current.subscription?.unsubscribe();
    if (reg.get(dp) === current) reg.delete(dp);
  };
}

/**
 * The tables one view follows ({@link followShared}), kept across the view's resubscriptions: `sync` follows exactly
 * the datapoints given — one still needed stays followed (nothing sent again), a new one is followed, one no longer
 * needed is let go —, `stop` lets them all go. `key` names a datapoint as the view keys its values (e.g. normalized).
 */
export class SharedFollowSet {
  private readonly follows = new Map<string, () => void>();

  constructor(
    private readonly api: DpConnectApi,
    private readonly onValue: (key: string, value: unknown) => void,
    private readonly key: (dp: string) => string = (dp) => dp
  ) {}

  /** Follow exactly `dps`; returns the keys let go. */
  sync(dps: Iterable<string>): string[] {
    const wanted = new Map<string, string>();
    for (const dp of dps) wanted.set(this.key(dp), dp);
    const released: string[] = [];
    for (const [key, stop] of this.follows) {
      if (wanted.has(key)) continue;
      stop();
      this.follows.delete(key);
      released.push(key);
    }
    for (const [key, dp] of wanted) {
      if (!this.follows.has(key)) this.follows.set(key, followShared(this.api, dp, (value) => this.onValue(key, value)));
    }
    return released;
  }

  /** Let every datapoint go. */
  stop(): void {
    for (const stop of this.follows.values()) stop();
    this.follows.clear();
  }
}
