// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/** Live subscriptions in lots of 100 and shared tables (winccoa-wui-pages#107). */
import { Observable, Subject, firstValueFrom, toArray } from 'rxjs';
import { describe, expect, it } from 'vitest';
import {
  DP_CONNECT_MAX,
  GroupedFollow,
  SharedFollowSet,
  connectChecked,
  connectLots,
  followShared,
  lots,
  sharedCount,
  type DpConnectApi,
  type DpEmission
} from './live-dps.js';

/** A scripted OaRxJsApi: each dpConnect is recorded with the subject that feeds it, and whether it was closed. */
function fakeApi(options: { throwFor?: (dps: string[]) => boolean } = {}) {
  const connects: { dps: string[]; answer: boolean; feed: Subject<DpEmission>; closed: boolean }[] = [];
  const api: DpConnectApi = {
    dpConnect: (dpName, answer) => {
      const dps = Array.isArray(dpName) ? dpName : [dpName];
      if (options.throwFor?.(dps)) throw new Error('backend not connected');
      const record = { dps, answer, feed: new Subject<DpEmission>(), closed: false };
      connects.push(record);
      return new Observable<DpEmission>((subscriber) => {
        const sub = record.feed.subscribe(subscriber);
        return () => {
          sub.unsubscribe();
          record.closed = true;
        };
      });
    }
  };
  return { api, connects };
}

const names = (n: number) => Array.from({ length: n }, (_, i) => `P${i}.value`);

describe('lots', () => {
  it('cuts a list in lots of at most 100, in order', () => {
    expect(DP_CONNECT_MAX).toBe(100);
    expect(lots(names(250)).map((l) => l.length)).toEqual([100, 100, 50]);
    expect(lots(names(100)).map((l) => l.length)).toEqual([100]);
    expect(lots(names(250))[1][0]).toBe('P100.value');
    expect(lots([])).toEqual([]);
    expect(lots(names(5), 2).map((l) => l.length)).toEqual([2, 2, 1]);
  });
});

describe('connectLots', () => {
  it('opens one dpConnect per lot of at most 100 datapoints, each name once', () => {
    const { api, connects } = fakeApi();
    const sub = connectLots(api, [...names(250), 'P0.value'], true).subscribe();
    expect(connects.map((c) => c.dps.length)).toEqual([100, 100, 50]);
    expect(connects.every((c) => c.answer)).toBe(true);
    sub.unsubscribe();
    expect(connects.every((c) => c.closed)).toBe(true);
  });

  it('merges the emissions of every lot, each as its lot sent it', () => {
    const { api, connects } = fakeApi();
    const seen: DpEmission[] = [];
    connectLots(api, names(150), false).subscribe((e) => seen.push(e));
    connects[1].feed.next({ dp: ['P120.value'], value: [7] });
    connects[0].feed.next({ dp: ['P3.value'], value: [1] });
    expect(seen).toEqual([
      { dp: ['P120.value'], value: [7] },
      { dp: ['P3.value'], value: [1] }
    ]);
  });

  it('leaves out the messages that are not { dp, value } arrays (a real server sends some)', () => {
    const { api, connects } = fakeApi();
    const seen: DpEmission[] = [];
    connectLots(api, names(2), true).subscribe((e) => seen.push(e));
    for (const odd of [{}, { value: [1] }, { dp: 'P0.value', value: 1 }, null, true]) {
      connects[0].feed.next(odd as unknown as DpEmission);
    }
    connects[0].feed.next({ dp: ['P0.value'], value: [3] });
    expect(seen).toEqual([{ dp: ['P0.value'], value: [3] }]);
  });

  it('a lot in error ends alone, the others go on, and the error is reported with its lot', () => {
    const { api, connects } = fakeApi();
    const errors: string[][] = [];
    const seen: unknown[] = [];
    let completed = false;
    connectLots(api, names(201), true, { onError: (dps) => errors.push(dps) }).subscribe({
      next: (e) => seen.push(e.value[0]),
      complete: () => (completed = true)
    });
    connects[1].feed.error(new Error('P150.value does not exist'));
    connects[0].feed.next({ dp: ['P1.value'], value: ['a'] });
    connects[2].feed.next({ dp: ['P200.value'], value: ['b'] });
    expect(errors.map((l) => l.length)).toEqual([100]);
    expect(errors[0][0]).toBe('P100.value');
    expect(seen).toEqual(['a', 'b']);
    expect(completed).toBe(false);
    connects[0].feed.complete();
    connects[2].feed.complete();
    expect(completed).toBe(true);
  });

  it('a lot that cannot be opened (backend not connected) is reported and ends alone', () => {
    const { api, connects } = fakeApi({ throwFor: (dps) => dps.includes('P0.value') });
    const errors: string[][] = [];
    const seen: unknown[] = [];
    connectLots(api, names(120), true, { onError: (dps) => errors.push(dps) }).subscribe((e) => seen.push(e.value[0]));
    expect(errors.map((l) => l.length)).toEqual([100]);
    expect(connects.map((c) => c.dps.length)).toEqual([20]);
    connects[0].feed.next({ dp: ['P110.value'], value: [3] });
    expect(seen).toEqual([3]);
  });

  it('completes at once for an empty list', async () => {
    const { api, connects } = fakeApi();
    expect(await firstValueFrom(connectLots(api, [], true).pipe(toArray()))).toEqual([]);
    expect(connects).toEqual([]);
  });
});

describe('followShared', () => {
  it('opens one dpConnect for the whole page, whatever the number of followers', () => {
    const { api, connects } = fakeApi();
    const a: unknown[] = [];
    const b: unknown[] = [];
    const stopA = followShared(api, 'stma/articles.', (v) => a.push(v));
    const stopB = followShared(api, 'stma/articles.', (v) => b.push(v));
    expect(connects.map((c) => c.dps)).toEqual([['stma/articles.']]);
    expect(connects[0].answer).toBe(true);
    connects[0].feed.next({ dp: ['System1:stma/articles.:_original.._value'], value: ['[{"id":"A"}]'] });
    expect(a).toEqual(['[{"id":"A"}]']);
    expect(b).toEqual(['[{"id":"A"}]']);
    stopA();
    stopB();
  });

  it('gives a late follower the last value at once, without a new dpConnect', () => {
    const { api, connects } = fakeApi();
    const stopA = followShared(api, 'T.', () => undefined);
    connects[0].feed.next({ dp: ['T.'], value: ['v1'] });
    const late: unknown[] = [];
    const stopB = followShared(api, 'T.', (v) => late.push(v));
    expect(late).toEqual(['v1']);
    expect(connects).toHaveLength(1);
    stopA();
    stopB();
  });

  it('closes the subscription with its last follower, and opens it anew for the next one', () => {
    const { api, connects } = fakeApi();
    const stopA = followShared(api, 'T.', () => undefined);
    const stopB = followShared(api, 'T.', () => undefined);
    stopA();
    stopA();
    expect(connects[0].closed).toBe(false);
    expect(sharedCount(api)).toBe(1);
    stopB();
    expect(connects[0].closed).toBe(true);
    expect(sharedCount(api)).toBe(0);
    const stopC = followShared(api, 'T.', () => undefined);
    expect(connects).toHaveLength(2);
    stopC();
  });

  it('a table that cannot be followed gives no value, and is opened anew by the next first follower', () => {
    const { api, connects } = fakeApi();
    const seen: unknown[] = [];
    const stopA = followShared(api, 'Missing.', (v) => seen.push(v));
    connects[0].feed.error(new Error('Missing. does not exist'));
    expect(seen).toEqual([]);
    expect(sharedCount(api)).toBe(0);
    stopA();
    const stopB = followShared(api, 'Missing.', () => undefined);
    expect(connects).toHaveLength(2);
    stopB();
  });

  it('keeps the tables of different APIs and datapoints apart', () => {
    const one = fakeApi();
    const two = fakeApi();
    const stops = [followShared(one.api, 'T1.', () => undefined), followShared(one.api, 'T2.', () => undefined), followShared(two.api, 'T1.', () => undefined)];
    expect(one.connects.map((c) => c.dps[0])).toEqual(['T1.', 'T2.']);
    expect(two.connects.map((c) => c.dps[0])).toEqual(['T1.']);
    for (const stop of stops) stop();
  });
});

describe('SharedFollowSet', () => {
  it('follows exactly the datapoints given, keeping those still needed without a new dpConnect', () => {
    const { api, connects } = fakeApi();
    const seen: [string, unknown][] = [];
    const set = new SharedFollowSet(api, (key, value) => seen.push([key, value]), (dp) => dp.toLowerCase());
    expect(set.sync(['A.', 'B.'])).toEqual([]);
    expect(connects.map((c) => c.dps[0])).toEqual(['A.', 'B.']);
    connects[0].feed.next({ dp: ['A.'], value: [1] });
    expect(seen).toEqual([['a.', 1]]);
    // 'b.' names B. as the view keys it: still followed, nothing opened again; A. let go.
    expect(set.sync(['b.', 'C.'])).toEqual(['a.']);
    expect(connects.map((c) => [c.dps[0], c.closed])).toEqual([
      ['A.', true],
      ['B.', false],
      ['C.', false]
    ]);
    set.stop();
    expect(connects.every((c) => c.closed)).toBe(true);
    expect(sharedCount(api)).toBe(0);
  });
});

/** A WinCC OA that refuses, before any answer, every dpConnect naming one of `missing` (it fails as a block). */
function refusingApi(missing: readonly string[]) {
  const connects: { dps: string[]; feed: Subject<DpEmission>; closed: boolean; refused: boolean }[] = [];
  const api: DpConnectApi = {
    dpConnect: (dpName) => {
      const dps = Array.isArray(dpName) ? dpName : [dpName];
      const refused = dps.some((d) => missing.includes(d));
      const record = { dps, feed: new Subject<DpEmission>(), closed: false, refused };
      connects.push(record);
      return new Observable<DpEmission>((subscriber) => {
        if (refused) {
          subscriber.error(new Error('datapoint does not exist'));
          return undefined;
        }
        const sub = record.feed.subscribe(subscriber);
        return () => {
          sub.unsubscribe();
          record.closed = true;
        };
      });
    }
  };
  return { api, connects };
}

describe('connectChecked (winccoa-wui-pages#109)', () => {
  it('follows the lots as connectLots does when every datapoint exists', () => {
    const { api, connects } = refusingApi([]);
    const sub = connectChecked(api, names(150), true).subscribe();
    expect(connects.map((c) => c.dps.length)).toEqual([100, 50]);
    sub.unsubscribe();
    expect(connects.every((c) => c.closed)).toBe(true);
  });

  it('cuts a refused lot in two until the missing datapoints are found, and follows the others', () => {
    const { api, connects } = refusingApi(['P2.value', 'P5.value']);
    const missing: string[] = [];
    const seen: unknown[] = [];
    connectChecked(api, names(8), true, { onMissing: (dps) => missing.push(...dps) }).subscribe((e) => seen.push(e.dp[0]));
    expect(missing.sort()).toEqual(['P2.value', 'P5.value']);
    const followed = connects.filter((c) => !c.refused).flatMap((c) => c.dps).sort();
    expect(followed).toEqual(['P0.value', 'P1.value', 'P3.value', 'P4.value', 'P6.value', 'P7.value']);
    // Each datapoint that exists is followed once.
    expect(new Set(followed).size).toBe(followed.length);
    const live = connects.find((c) => !c.refused && c.dps.includes('P7.value'));
    live?.feed.next({ dp: ['P7.value'], value: [1] });
    expect(seen).toEqual(['P7.value']);
  });

  it('leaves out the messages out of shape, which are no answer: a lot refused after one is still cut in two', () => {
    const { api, connects } = fakeApi();
    const seen: DpEmission[] = [];
    const missing: string[] = [];
    connectChecked(api, names(2), true, { onMissing: (dps) => missing.push(...dps) }).subscribe((e) => seen.push(e));
    connects[0].feed.next({} as unknown as DpEmission);
    connects[0].feed.error(new Error('P1.value does not exist'));
    expect(seen).toEqual([]);
    // Cut in two: each half opened anew.
    expect(connects.slice(1).map((c) => c.dps)).toEqual([['P0.value'], ['P1.value']]);
    expect(missing).toEqual([]);
  });

  it('does not cut a lot that fails once it has answered (channel dropped): it ends with onError', () => {
    const { api, connects } = fakeApi();
    const errors: number[] = [];
    const missing: string[] = [];
    connectChecked(api, names(4), true, { onError: (dps) => errors.push(dps.length), onMissing: (dps) => missing.push(...dps) }).subscribe();
    connects[0].feed.next({ dp: ['P0.value'], value: [1] });
    connects[0].feed.error(new Error('connection lost'));
    expect(errors).toEqual([4]);
    expect(missing).toEqual([]);
    expect(connects).toHaveLength(1);
  });

  it('without an answer, a failure ends its lot without being cut', () => {
    const { api, connects } = refusingApi(['P1.value']);
    const errors: number[] = [];
    connectChecked(api, names(4), false, { onError: (dps) => errors.push(dps.length) }).subscribe();
    expect(errors).toEqual([4]);
    expect(connects).toHaveLength(1);
  });

  it('a dpConnect that cannot be opened (backend not connected) ends with onError, nothing cut', () => {
    const { api, connects } = fakeApi({ throwFor: () => true });
    const errors: number[] = [];
    connectChecked(api, names(4), true, { onError: (dps) => errors.push(dps.length) }).subscribe();
    expect(errors).toEqual([4]);
    expect(connects).toHaveLength(0);
  });
});

describe('GroupedFollow (winccoa-wui-pages#109)', () => {
  it('opens one dpConnect per group and keeps a group whose datapoints did not change', () => {
    const { api, connects } = fakeApi();
    const seen: string[] = [];
    const follow = new GroupedFollow(api, (e) => seen.push(e.dp[0]));
    expect(follow.sync(new Map([['m1', ['A.x', 'A.y']], ['m2', ['B.x']]]))).toEqual(['m1', 'm2']);
    expect(connects.map((c) => c.dps)).toEqual([['A.x', 'A.y'], ['B.x']]);
    expect(connects.every((c) => c.answer)).toBe(true);
    // Same datapoints in another order: kept, nothing sent again; m2 changed: closed and opened anew.
    expect(follow.sync(new Map([['m1', ['A.y', 'A.x', 'A.y']], ['m2', ['B.z']]]))).toEqual(['m2']);
    expect(connects).toHaveLength(3);
    expect(connects[0].closed).toBe(false);
    expect(connects[1].closed).toBe(true);
    connects[2].feed.next({ dp: ['B.z'], value: [1] });
    expect(seen).toEqual(['B.z']);
    expect(follow.size).toBe(2);
  });

  it('closes the groups gone or left empty, and stop closes them all', () => {
    const { api, connects } = fakeApi();
    const follow = new GroupedFollow(api, () => undefined);
    follow.sync(new Map([['m1', ['A.x']], ['m2', ['B.x']], ['m3', ['C.x']]]));
    follow.sync(new Map([['m1', ['A.x']], ['m2', []]]));
    expect(connects.map((c) => c.closed)).toEqual([false, true, true]);
    expect(follow.size).toBe(1);
    follow.stop();
    expect(connects.every((c) => c.closed)).toBe(true);
    expect(follow.size).toBe(0);
  });

  it('reports the missing datapoints of a group and follows the rest of it', () => {
    const { api, connects } = refusingApi(['A.gone']);
    const missing: string[] = [];
    const follow = new GroupedFollow(api, () => undefined, { onMissing: (dps) => missing.push(...dps) });
    follow.sync(new Map([['m1', ['A.x', 'A.gone', 'A.y']]]));
    expect(missing).toEqual(['A.gone']);
    expect(connects.filter((c) => !c.refused).flatMap((c) => c.dps).sort()).toEqual(['A.x', 'A.y']);
  });
});

describe('GroupedFollow called back during a sync', () => {
  it('does not open a group twice when a missing datapoint makes its owner sync again at once', () => {
    const { api, connects } = refusingApi(['A.gone']);
    const groups = new Map([['m1', ['A.x', 'A.gone']]]);
    let follow: GroupedFollow | null = null;
    follow = new GroupedFollow(api, () => undefined, { onMissing: () => follow?.sync(groups) });
    follow.sync(groups);
    const live = connects.filter((c) => !c.refused);
    expect(live.map((c) => c.dps)).toEqual([['A.x']]);
    expect(follow.size).toBe(1);
    follow.stop();
    expect(live.every((c) => c.closed)).toBe(true);
  });
});
