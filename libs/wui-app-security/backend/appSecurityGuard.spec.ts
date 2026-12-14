// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

// Which names address the Application Security datapoints — what the PARA API
// refuses to write, rename or delete — and who calls: the WebUI token's user,
// else the webserver session, never a name the client declares.
import { describe, expect, it, vi } from 'vitest';
import type { Request } from 'ultimate-express';

import { bearerToken, identityWith, isAppSecurityDp, isRoleAssignmentsDpe, roleGranted } from './appSecurityGuard';

describe('isRoleAssignmentsDpe', () => {
  it.each([
    'AppSecurity_para.assignments',
    'System1:AppSecurity_para.assignments',
    'AppSecurity_para.assignments:_original.._value',
    'System1:AppSecurity_app-security.assignments:_online.._value',
    'appsecurity_para.Assignments',
    'AppSecurity_para.assignments.'
  ])('%s is a role assignment', (name) => expect(isRoleAssignmentsDpe(name)).toBe(true));

  it.each([
    'AppSecurity_para.roles',
    'AppSecurity_para.module',
    'Mosaic_Wall.json',
    'MyAppSecurity_para.assignments',
    'Other.AppSecurity_para.assignments',
    'AppSecurity_para.assignments_old',
    ''
  ])('%s is not', (name) => expect(isRoleAssignmentsDpe(name)).toBe(false));
});

describe('isAppSecurityDp', () => {
  it('knows the datapoint whatever the system, element or config', () => {
    expect(isAppSecurityDp('AppSecurity_para')).toBe(true);
    expect(isAppSecurityDp('System1:AppSecurity_para')).toBe(true);
    expect(isAppSecurityDp('AppSecurity_para.roles:_original.._value')).toBe(true);
    expect(isAppSecurityDp('AppSecurity_para:_alert_hdl.._type')).toBe(true);
  });

  it('leaves the other datapoints alone', () => {
    expect(isAppSecurityDp('Mosaic_Wall')).toBe(false);
    expect(isAppSecurityDp('System1:Para_AppSecurity_x')).toBe(false);
  });
});

describe('roleGranted (server)', () => {
  const user = { username: 'alice', userId: 12, admin: false, groups: ['ops'] };
  const anonymous = { username: '', userId: -1, admin: false, groups: [] };
  const root = { username: 'root', userId: 0, admin: true, groups: [] };

  it('opens an unassigned role, grants an assigned one to its groups and to root', () => {
    expect(roleGranted({}, 'manage', anonymous)).toBe(true);
    expect(roleGranted({ manage: ['ops'] }, 'manage', user)).toBe(true);
    expect(roleGranted({ manage: ['admins'] }, 'manage', user)).toBe(false);
    expect(roleGranted({ manage: ['admins'] }, 'manage', root)).toBe(true);
    expect(roleGranted({ manage: ['ops'] }, 'manage', anonymous)).toBe(false);
  });
});

describe('identityWith — who calls', () => {
  const request = (headers: Record<string, string> = {}, session = ''): Request =>
    ({ headers, user: session ? { username: session } : undefined }) as unknown as Request;
  const tokens: Record<string, string> = { 'tok-alice': 'alice', 'tok-bob': 'bob' };
  const decode = vi.fn(async (jwt: string) => tokens[jwt] ?? '');

  it('reads the Bearer token only', () => {
    expect(bearerToken(request({ authorization: 'Bearer abc.def' }))).toBe('abc.def');
    expect(bearerToken(request({ authorization: 'bearer abc' }))).toBe('abc');
    expect(bearerToken(request({ authorization: 'Basic YWxpY2U6eA==' }))).toBe('');
    expect(bearerToken(request())).toBe('');
  });

  it("takes the verified token's user before the session", async () => {
    expect((await identityWith(request({ authorization: 'Bearer tok-alice' }, 'bob'), decode)).username).toBe('alice');
  });

  it('falls back to the session for a token that does not verify', async () => {
    expect((await identityWith(request({ authorization: 'Bearer forged' }, 'bob'), decode)).username).toBe('bob');
    expect((await identityWith(request({ authorization: 'Bearer forged' }), decode)).username).toBe('');
  });

  it('is anonymous without token or session, and never takes a name from the body or a header', async () => {
    const req = { headers: { 'x-user': 'root' }, body: { user: 'root', username: 'root' } } as unknown as Request;
    expect(await identityWith(req, decode)).toEqual({ username: '', userId: -1, admin: false, groups: [] });
  });

  it('lets the session decide when the token check fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const broken = async (): Promise<string> => {
      throw new Error('CTRL unavailable');
    };
    expect((await identityWith(request({ authorization: 'Bearer tok-broken' }, 'bob'), broken)).username).toBe('bob');
  });

  it('checks a token once for a polling page, not once per request', async () => {
    decode.mockClear();
    await identityWith(request({ authorization: 'Bearer tok-bob' }), decode);
    await identityWith(request({ authorization: 'Bearer tok-bob' }), decode);
    expect(decode).toHaveBeenCalledTimes(1);
  });
});
