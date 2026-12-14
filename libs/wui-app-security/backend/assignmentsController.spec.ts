// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

// POST /assignments against a scripted WinCC OA: the datapoints (in place of the
// webserver's WinccoaManager) and the caller (in place of the WebUI token check).
// The grant rules are the real ones (appSecurityGuard.ts).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Request, Response } from 'ultimate-express';

const oa = vi.hoisted(() => ({
  /** DPE → value; a DP exists when one of its DPEs is listed. */
  values: new Map<string, string>(),
  writes: [] as [string, string][],
  who: { username: '', userId: -1, admin: false, groups: [] as string[] },
  identityFails: false
}));

vi.mock('@winccoa/backend', () => ({
  WsjServerGlobal: {
    winccoa: {
      dpExists: (dp: string) => [...oa.values.keys()].some((dpe) => dpe.startsWith(`${dp}.`)),
      dpGet: async (dpe: string) => oa.values.get(dpe) ?? '',
      dpSetWait: async (dpe: string, value: string) => {
        oa.writes.push([dpe, value]);
        oa.values.set(dpe, value);
        return true;
      }
    }
  }
}));
vi.mock('./appSecurityGuard', async (original) => ({
  ...(await original<typeof import('./appSecurityGuard')>()),
  identityOf: async () => {
    if (oa.identityFails) throw new Error('user directory unreadable');
    return oa.who;
  }
}));

const { AssignmentsController, parseAssignmentsRequest } = await import('./assignmentsController');

const alice = { username: 'alice', userId: 12, admin: false, groups: ['ops'] };
const bob = { username: 'bob', userId: 13, admin: false, groups: ['viewers'] };
const root = { username: 'root', userId: 0, admin: true, groups: [] };

async function post(body: unknown): Promise<{ status: number; body: { ok?: boolean; reason?: string; assignments?: unknown } }> {
  let status = 200;
  let json: unknown;
  const res = {
    status(code: number) {
      status = code;
      return this;
    },
    json(value: unknown) {
      json = value;
      return this;
    }
  } as unknown as Response;
  await new AssignmentsController().save({ body, headers: {} } as unknown as Request, res);
  return { status, body: json as { ok?: boolean; reason?: string } };
}

beforeEach(() => {
  oa.values = new Map([
    ['AppSecurity_app-security.assignments', JSON.stringify({ manage: ['ops'] })],
    ['AppSecurity_para.assignments', '']
  ]);
  oa.writes = [];
  oa.who = alice;
  oa.identityFails = false;
});

describe('POST /assignments', () => {
  it('writes for a holder of manage, normalized', async () => {
    const res = await post({ module: 'para', assignments: { view: [' ops ', 'admins', 'ops'], edit: [] } });
    expect(res.status).toBe(200);
    expect(oa.writes).toEqual([['AppSecurity_para.assignments', JSON.stringify({ view: ['admins', 'ops'] })]]);
  });

  it('refuses a caller without manage (403), and writes nothing', async () => {
    oa.who = bob;
    expect(await post({ module: 'para', assignments: {} })).toMatchObject({ status: 403, body: { reason: 'forbidden' } });
    expect(oa.writes).toEqual([]);
  });

  it('refuses an unknown caller (401) — even while manage is still open', async () => {
    oa.who = { username: '', userId: -1, admin: false, groups: [] };
    oa.values.set('AppSecurity_app-security.assignments', '');
    expect(await post({ module: 'para', assignments: {} })).toMatchObject({ status: 401, body: { reason: 'unknown' } });
    expect(oa.writes).toEqual([]);
  });

  it('lets anyone identified write while manage is unassigned (open by default)', async () => {
    oa.who = bob;
    oa.values.set('AppSecurity_app-security.assignments', '');
    expect((await post({ module: 'para', assignments: { view: ['viewers'] } })).status).toBe(200);
  });

  it('refuses to take manage away from its author (409)', async () => {
    expect(await post({ module: 'app-security', assignments: { manage: ['admins'] } })).toMatchObject({ status: 409, body: { reason: 'lockout' } });
    expect(oa.writes).toEqual([]);
  });

  it('accepts manage kept through one of the author groups, or cleared', async () => {
    expect((await post({ module: 'app-security', assignments: { manage: ['admins', 'ops'] } })).status).toBe(200);
    expect((await post({ module: 'app-security', assignments: {} })).status).toBe(200);
  });

  it('never locks root out, and root always holds manage', async () => {
    oa.who = root;
    oa.values.set('AppSecurity_app-security.assignments', JSON.stringify({ manage: ['admins'] }));
    expect((await post({ module: 'app-security', assignments: { manage: ['nobody'] } })).status).toBe(200);
  });

  it('fails closed when the caller cannot be looked up (503)', async () => {
    oa.identityFails = true;
    expect((await post({ module: 'para', assignments: {} })).status).toBe(503);
    expect(oa.writes).toEqual([]);
  });

  it('fails closed when the current assignments are unreadable (503)', async () => {
    oa.values.set('AppSecurity_app-security.assignments', '{not json');
    expect((await post({ module: 'para', assignments: {} })).status).toBe(503);
  });

  it('answers 404 for a module without its datapoint', async () => {
    expect((await post({ module: 'ghost', assignments: {} })).status).toBe(404);
  });

  it('answers 400 for a malformed request', async () => {
    expect((await post({ module: '../x', assignments: {} })).status).toBe(400);
    expect((await post({ module: 'para', assignments: [] })).status).toBe(400);
    expect((await post({ module: 'para', assignments: { view: 'ops' } })).status).toBe(400);
  });
});

describe('parseAssignmentsRequest', () => {
  it('drops the roles without groups: they are open to all', () => {
    expect(parseAssignmentsRequest({ module: 'para', assignments: { view: ['', '  '], edit: ['ops'] } })).toEqual({ module: 'para', assignments: { edit: ['ops'] } });
  });
});
