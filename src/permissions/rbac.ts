import { ROLE_HOME_ROUTES, type AppRole, type PermissionCode } from '../constants';

export type PermissionEffect = 'allow' | 'deny';

export interface PermissionGrantInput {
  code: string;
  effect: PermissionEffect;
}

/**
 * Pure RBAC resolver mirroring PostgreSQL `public.has_permission()`.
 * Strict DENY precedence (§4.2):
 *   1. Explicit user-level `deny` ALWAYS returns false (cannot be bypassed).
 *   2. Super Admin returns true (unless explicitly denied by user rule above).
 *   3. Explicit user-level `allow` returns true.
 *   4. Any role-level `deny` returns false.
 *   5. Any role-level `allow` returns true.
 */
export function resolvePermission(
  permissionCode: string,
  roles: AppRole[],
  roleGrants: PermissionGrantInput[],
  userOverrides: PermissionGrantInput[] = []
): boolean {
  const userRule = userOverrides.find((u) => u.code === permissionCode);
  if (userRule?.effect === 'deny') return false;
  if (roles.includes('super_admin')) return true;
  if (userRule?.effect === 'allow') return true;

  const matchingRoleRules = roleGrants.filter((r) => r.code === permissionCode);
  if (matchingRoleRules.some((r) => r.effect === 'deny')) return false;
  return matchingRoleRules.some((r) => r.effect === 'allow');
}

export function canPerform(
  effectivePermissions: string[],
  roles: AppRole[],
  required: PermissionCode | string
): boolean {
  if (!roles.length) return false;
  return effectivePermissions.includes(required);
}

const ROLE_PRIORITY: AppRole[] = [
  'super_admin',
  'school_admin',
  'principal',
  'accountant',
  'teacher',
  'receptionist',
  'librarian',
  'parent',
  'student',
];

export function getPrimaryRole(roles: AppRole[]): AppRole | null {
  if (!roles.length) return null;
  for (const r of ROLE_PRIORITY) {
    if (roles.includes(r)) return r;
  }
  return roles[0];
}

export function getHomeRouteForRole(role: AppRole | null): string {
  if (!role) return '/(auth)/login';
  return ROLE_HOME_ROUTES[role] ?? '/(auth)/login';
}
