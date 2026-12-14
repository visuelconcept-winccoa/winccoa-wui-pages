// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

// The anti-lockout rule, against the kit's real roleGranted (only its shell
// dependencies are stubbed).
import { describe, expect, it, vi } from 'vitest';

vi.mock('@etm-professional-control/oa-rx-js-api', () => ({ OaRxJsApi: class {} }));
vi.mock('@wincc-oa/wui-iam-data/user-service.js', () => ({ WuiUserService: class {} }));
vi.mock('@wincc-oa/wui-iam-data/token-service.js', () => ({ TokenService: class {} }));
vi.mock('tsyringe', () => ({ container: { resolve: () => null } }));

const { lockoutOf } = await import('./lockout.js');

const user = (groups: string[], userId = 12) => ({ username: 'alice', userId, admin: userId === 0, groups });
const root = { username: 'root', userId: 0, admin: true, groups: [] };

describe('lockoutOf', () => {
  it('leaves the other modules alone', () => {
    expect(lockoutOf('para', { view: ['nobody'] }, user(['ops']))).toBe('none');
  });

  it('refuses to take manage away from its author', () => {
    expect(lockoutOf('app-security', { manage: ['admins'] }, user(['ops']))).toBe('self');
  });

  it('lets the author keep manage through one of their groups', () => {
    expect(lockoutOf('app-security', { manage: ['admins', 'ops'] }, user(['ops']))).toBe('none');
  });

  it('never locks OA root out, whatever the groups', () => {
    expect(lockoutOf('app-security', { manage: ['nobody'] }, root)).toBe('none');
  });

  it('accepts clearing manage: open to every connected user', () => {
    expect(lockoutOf('app-security', {}, user([]))).toBe('none');
    expect(lockoutOf('app-security', { manage: [] }, user([]))).toBe('none');
  });

  it('refuses an assigned manage when the identity is unknown', () => {
    expect(lockoutOf('app-security', { manage: ['admins'] }, null)).toBe('unknown-identity');
  });

  it('only looks at manage: another role of this page does not lock', () => {
    expect(lockoutOf('app-security', { other: ['nobody'] }, user(['ops']))).toBe('none');
  });
});
