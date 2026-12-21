// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

// The WebUI token on a page's calls: added when the shell has one, never invented.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const shell = vi.hoisted(() => ({ token: '' as string | null, registered: true }));

vi.mock('@wincc-oa/wui-iam-data/token-service.js', () => ({ TokenService: class {} }));
vi.mock('tsyringe', () => ({
  container: {
    resolve: () => {
      if (!shell.registered) throw new Error('TokenService not registered');
      return { getStoredToken: () => shell.token };
    }
  }
}));

const { authHeaders, withAuth } = await import('./auth.js');

describe('authHeaders / withAuth', () => {
  beforeEach(() => {
    shell.token = 'abc.def.ghi';
    shell.registered = true;
  });

  it("adds the logged-in user's token", () => {
    expect(authHeaders()).toEqual({ Authorization: 'Bearer abc.def.ghi' });
    const init = withAuth({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const headers = new Headers(init.headers);
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{}');
    expect(headers.get('Authorization')).toBe('Bearer abc.def.ghi');
    expect(headers.get('Content-Type')).toBe('application/json');
  });

  it('keeps an Authorization the caller set', () => {
    const headers = new Headers(withAuth({ headers: { Authorization: 'Bearer other' } }).headers);
    expect(headers.get('Authorization')).toBe('Bearer other');
  });

  it('adds nothing without a shell or a token', () => {
    shell.token = null;
    expect(authHeaders()).toEqual({});
    const init = { method: 'GET' };
    expect(withAuth(init)).toBe(init);
    shell.registered = false;
    expect(authHeaders()).toEqual({});
    expect(withAuth()).toEqual({});
  });
});
