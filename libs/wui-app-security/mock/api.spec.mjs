import { expect, test } from 'vitest';
import routes from './api.mjs';

test('the session user is the fixtures\' one, an administrator in every group', () => {
  expect(routes['GET /api/app-security/me']({ fixtures: { user: { userName: 'exploitant' } } })).toEqual({
    ok: true,
    username: 'exploitant',
    userId: 0,
    admin: true,
    groups: ['Administrateurs', 'Exploitants', 'Maintenance']
  });
  expect(routes['GET /api/app-security/me']({}).username).toBe('dev');
  expect(routes['GET /api/app-security/groups']().groups.map((group) => group.name)).toEqual(['Administrateurs', 'Exploitants', 'Maintenance']);
});

test('the assignments are accepted and normalized as the backend does; a malformed request is not', () => {
  expect(routes['POST /api/app-security/assignments']({ body: { module: 'para', assignments: { view: [' ops ', 'admins', 'ops'], edit: [] } } })).toEqual({
    ok: true,
    module: 'para',
    assignments: { view: ['admins', 'ops'] },
    mock: true
  });
  expect(() => routes['POST /api/app-security/assignments']({ body: { module: '../x', assignments: {} } })).toThrow(/expected/);
});
