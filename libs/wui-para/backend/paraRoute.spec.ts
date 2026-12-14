// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

// What the PARA API refuses of Application Security: its role assignments, and the
// datapoints and type that hold them. appSecurityGuard.ts is the real one (copied
// next to this file at deploy time, read from wui-app-security here).
import { describe, expect, it, vi } from 'vitest';
import type { Request } from 'ultimate-express';

vi.mock('ultimate-express', () => ({ Router: () => ({}), json: () => () => undefined }));
vi.mock('./appSecurityGuard', () => import('../../wui-app-security/backend/appSecurityGuard'));
vi.mock('./paraController', () => ({ ParaController: class {} }));
vi.mock('./dplController', () => ({ DplController: class {} }));

const { appSecurityBlock } = await import('./paraRoute');

const req = (body: unknown, params: Record<string, string> = {}): Request => ({ body, params }) as unknown as Request;

describe('dp/set', () => {
  it('refuses a role assignment, in either form', () => {
    expect(appSecurityBlock.set(req({ dpeName: 'AppSecurity_para.assignments', value: '{}' }))).toBe('AppSecurity_para.assignments');
    expect(appSecurityBlock.set(req({ dpeNames: ['Mosaic_A.json', 'System1:AppSecurity_users.assignments'], values: ['x', '{}'] }))).toBe(
      'System1:AppSecurity_users.assignments'
    );
  });

  it('lets a module register its roles, and every other datapoint through', () => {
    expect(appSecurityBlock.set(req({ dpeName: 'AppSecurity_para.roles', value: '{}' }))).toBeNull();
    expect(appSecurityBlock.set(req({ dpeName: 'AppSecurity_para.module', value: 'para' }))).toBeNull();
    expect(appSecurityBlock.set(req({ dpeNames: ['Mosaic_A.json'], values: ['x'] }))).toBeNull();
  });
});

describe('rename, delete, type', () => {
  it('refuses renaming an AppSecurity datapoint, or into one (a forged assignment)', () => {
    expect(appSecurityBlock.rename(req({ oldName: 'AppSecurity_para', newName: 'Old' }))).toBe('AppSecurity_para');
    expect(appSecurityBlock.rename(req({ oldName: 'Forged', newName: 'AppSecurity_para' }))).toBe('AppSecurity_para');
    expect(appSecurityBlock.rename(req({ oldName: 'A', newName: 'B' }))).toBeNull();
  });

  it('refuses deleting an AppSecurity datapoint (its URL-encoded name too)', () => {
    expect(appSecurityBlock.deleteDp(req({}, { name: 'System1%3AAppSecurity_para' }))).toBe('System1:AppSecurity_para');
    expect(appSecurityBlock.deleteDp(req({}, { name: 'Mosaic_A' }))).toBeNull();
  });

  it('refuses changing or deleting the AppSecurity_Module type, not the others', () => {
    expect(appSecurityBlock.changeType(req({ typeName: 'AppSecurity_Module' }))).toBe('AppSecurity_Module');
    expect(appSecurityBlock.deleteType(req({}, { name: 'AppSecurity_Module' }))).toBe('AppSecurity_Module');
    expect(appSecurityBlock.changeType(req({ typeName: 'Mosaic_Wall' }))).toBeNull();
  });
});
