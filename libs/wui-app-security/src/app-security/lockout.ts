// SPDX-FileCopyrightText: 2026 VISUEL CONCEPT
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Anti-lockout: this page protects itself with its own `manage` role, so an
 * assignment of that role can lock its author out of the page: no one but OA root
 * could then give it back, from WinCC OA itself. The page refuses such a save.
 *
 * OA root (`UserId 0`) holds every role whatever the assignments: never locked out.
 * An unknown identity cannot be proven to keep the role: refused too.
 */
import {
  roleGranted,
  type AppRoleAssignments,
  type AppSecurityIdentity
} from '@visuelconcept-winccoa/wui-kit/data/app-security.js';

/** This page's module id and the role that protects it. */
export const SELF_MODULE = 'app-security';
export const SELF_ROLE = 'manage';

export type Lockout = 'none' | 'self' | 'unknown-identity';

/**
 * Whether saving `next` as the assignments of `module` would take this page's
 * `manage` role away from `who` — `self` — or cannot be checked — `unknown-identity`.
 */
export function lockoutOf(module: string, next: AppRoleAssignments, who: AppSecurityIdentity | null): Lockout {
  if (module !== SELF_MODULE) return 'none';
  if (roleGranted(next, SELF_ROLE, who)) return 'none';
  return who ? 'self' : 'unknown-identity';
}
