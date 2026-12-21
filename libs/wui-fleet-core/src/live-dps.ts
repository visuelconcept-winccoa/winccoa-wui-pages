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
 * - **No read before following** (`connectChecked`, winccoa-wui-pages#109): the answer of a `dpConnect` already
 *   brings the values; a lot refused before answering (a datapoint that does not exist) is cut in two until the
 *   datapoints refused alone are found, the others followed.
 * - **One subscription per group** (`GroupedFollow`, winccoa-wui-pages#109), e.g. per machine: a change sends the
 *   values of its group only, and a group whose datapoints did not change stays open when the others are redone.
 */
import { EMPTY, Observable, Subscription, catchError, defer, filter, merge, tap } from 'rxjs';

/** Most datapoints a single `dpConnect` is given. */
export const DP_CONNECT_MAX = 100;

/** One emission of a `dpConnect`: the datapoints and their values, positionally aligned. */
export interface DpEmission {
  dp: string[];
  value: unknown[];
}

/**
 * An emission in the shape announced (`dp` and `value` arrays). OaRxJsApi's `dpConnect` passes the server message's
 * `data` on as it is, and a real WinCC OA also sends some that are not in that shape: every consumer that folds `dp`
 * by position threw on them (winccoa-fra-msp-stma: thousands of errors on the fleet overview). They carry no value of
 * a datapoint, and are left out here, for every page at once.
 */
export function isDpEmission(e: unknown): e is DpEmission {
  if (typeof e !== 'object' || e === null) return false;
  const { dp, value } = e as Partial<DpEmission>;
  return Array.isArray(dp) && Array.isArray(value);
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
      filter(isDpEmission),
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

export interface ConnectCheckedOptions extends ConnectLotsOptions {
  /** Datapoints refused alone (missing, not readable): left out, the others followed. */
  onMissing?: (dps: string[]) => void;
}

/**
 * Follow `dps` as {@link connectLots} does, without reading each one first (winccoa-wui-pages#109): the answer of a
 * `dpConnect` brings the values. A lot refused before its first answer — one datapoint that does not exist fails its
 * whole `dpConnect` — is cut in two and each half tried again, until the datapoints refused alone are found: given to
 * `onMissing`, the others followed. A lot that fails once it has answered (channel dropped), or one that could not be
 * opened at all (backend not connected), ends with `onError`. Without `answer` nothing tells the two apart: a failure
 * ends its lot.
 */
export function connectChecked(api: DpConnectApi, dps: readonly string[], answer: boolean, options: ConnectCheckedOptions = {}): Observable<DpEmission> {
  const streams = lots([...new Set(dps)], options.max).map((lot) => checkedLot(api, lot, answer, options));
  return streams.length > 0 ? merge(...streams) : EMPTY;
}

function checkedLot(api: DpConnectApi, lot: string[], answer: boolean, options: ConnectCheckedOptions): Observable<DpEmission> {
  return defer(() => {
    let source: Observable<DpEmission>;
    try {
      source = api.dpConnect(lot, answer);
    } catch (err: unknown) {
      options.onError?.(lot, err);
      return EMPTY;
    }
    let answered = false;
    return source.pipe(
      // A message out of shape is no answer: a lot refused afterwards is still cut in two.
      filter(isDpEmission),
      tap(() => {
        answered = true;
      }),
      catchError((err: unknown) => {
        if (answered || !answer) {
          options.onError?.(lot, err);
          return EMPTY;
        }
        if (lot.length === 1) {
          options.onMissing?.(lot);
          return EMPTY;
        }
        const half = Math.ceil(lot.length / 2);
        return merge(checkedLot(api, lot.slice(0, half), answer, options), checkedLot(api, lot.slice(half), answer, options));
      })
    );
  });
}

/** A group's datapoints, as compared from one sync to the next (order and repeats left out). */
function groupKey(dps: readonly string[]): string {
  return [...new Set(dps)].sort().join('\n');
}

/**
 * Live datapoints followed by group (winccoa-wui-pages#109), e.g. one group per machine: each group is its own
 * {@link connectChecked} (answer on), so that a change sends the values of its group only. `sync` keeps a group whose
 * datapoints did not change — nothing sent again —, closes the groups gone or changed, and opens the new or changed
 * ones. Every emission goes to `onData`.
 */
export class GroupedFollow {
  private readonly open = new Map<string, { key: string; subscription: Subscription }>();

  constructor(
    private readonly api: DpConnectApi,
    private readonly onData: (emission: DpEmission) => void,
    private readonly options: ConnectCheckedOptions = {}
  ) {}

  /** Follow exactly `groups` (name → datapoints, an empty one followed by nothing); returns the names (re)opened. */
  sync(groups: ReadonlyMap<string, readonly string[]>): string[] {
    for (const [name, group] of this.open) {
      const dps = groups.get(name);
      if (dps && dps.length > 0 && groupKey(dps) === group.key) continue;
      group.subscription.unsubscribe();
      this.open.delete(name);
    }
    const opened: string[] = [];
    for (const [name, dps] of groups) {
      if (this.open.has(name) || dps.length === 0) continue;
      // Known as open before its dpConnect starts: a sync called back meanwhile (a datapoint found missing) keeps it.
      const group = { key: groupKey(dps), subscription: new Subscription() };
      this.open.set(name, group);
      group.subscription.add(connectChecked(this.api, dps, true, this.options).subscribe({ next: (e) => this.onData(e) }));
      opened.push(name);
    }
    return opened;
  }

  /** Close every group. */
  stop(): void {
    for (const group of this.open.values()) group.subscription.unsubscribe();
    this.open.clear();
  }

  /** Groups open now (tests, diagnosis). */
  get size(): number {
    return this.open.size;
  }
}
