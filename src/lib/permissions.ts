// ── Shared Permission Matrix (single source of truth) ──
// Pure, framework-agnostic module with NO Node.js / Prisma / crypto imports,
// so it can be safely used BOTH server-side (src/lib/auth.ts) and client-side
// (src/hooks/use-permissions.ts). Previously the matrix was copy-pasted in
// three places (auth.ts, use-permissions.ts, types/crm-v11.ts), which made the
// server and client permission checks drift apart. Consolidating here means a
// change is made exactly once and both sides stay in sync.

import type { V11PermissionKey } from '@/types/crm-v11';

// Re-export the canonical permission-key type so callers can import it from a
// single module alongside the matrix it describes.
export type { V11PermissionKey } from '@/types/crm-v11';

export const PERMISSIONS: Record<V11PermissionKey, readonly string[]> = {
  // Customer permissions
  CUSTOMER_CREATE: ['ADMIN', 'MANAGER', 'CONSULTANT'],
  CUSTOMER_READ: ['ADMIN', 'MANAGER', 'CONSULTANT', 'VIEWER'],
  CUSTOMER_UPDATE: ['ADMIN', 'MANAGER', 'CONSULTANT'],
  CUSTOMER_DELETE: ['ADMIN', 'MANAGER'],

  // Property permissions
  PROPERTY_CREATE: ['ADMIN', 'MANAGER', 'CONSULTANT'],
  PROPERTY_READ: ['ADMIN', 'MANAGER', 'CONSULTANT', 'VIEWER'],
  PROPERTY_UPDATE: ['ADMIN', 'MANAGER', 'CONSULTANT'],
  PROPERTY_DELETE: ['ADMIN', 'MANAGER'],

  // Requirement permissions
  REQUIREMENT_CREATE: ['ADMIN', 'MANAGER', 'CONSULTANT'],
  REQUIREMENT_READ: ['ADMIN', 'MANAGER', 'CONSULTANT', 'VIEWER'],
  REQUIREMENT_UPDATE: ['ADMIN', 'MANAGER', 'CONSULTANT'],
  REQUIREMENT_DELETE: ['ADMIN', 'MANAGER'],

  // Contract permissions
  CONTRACT_CREATE: ['ADMIN', 'MANAGER', 'CONSULTANT'],
  CONTRACT_READ: ['ADMIN', 'MANAGER', 'CONSULTANT', 'VIEWER'],
  CONTRACT_UPDATE: ['ADMIN', 'MANAGER'],
  CONTRACT_DELETE: ['ADMIN'],

  // Follow-up permissions
  FOLLOWUP_CREATE: ['ADMIN', 'MANAGER', 'CONSULTANT'],
  FOLLOWUP_READ: ['ADMIN', 'MANAGER', 'CONSULTANT', 'VIEWER'],
  FOLLOWUP_UPDATE: ['ADMIN', 'MANAGER', 'CONSULTANT'],
  FOLLOWUP_DELETE: ['ADMIN', 'MANAGER'],

  // Contact log permissions
  CONTACT_LOG_CREATE: ['ADMIN', 'MANAGER', 'CONSULTANT'],
  CONTACT_LOG_READ: ['ADMIN', 'MANAGER', 'CONSULTANT', 'VIEWER'],
  CONTACT_LOG_UPDATE: ['ADMIN', 'MANAGER', 'CONSULTANT'],
  CONTACT_LOG_DELETE: ['ADMIN', 'MANAGER'],

  // User management permissions
  USER_CREATE: ['ADMIN'],
  USER_READ: ['ADMIN', 'MANAGER'],
  USER_UPDATE: ['ADMIN'],
  USER_DELETE: ['ADMIN'],

  // Region management
  REGION_CREATE: ['ADMIN', 'MANAGER'],
  REGION_UPDATE: ['ADMIN', 'MANAGER'],
  REGION_DELETE: ['ADMIN'],

  // Dashboard
  DASHBOARD_READ: ['ADMIN', 'MANAGER', 'CONSULTANT', 'VIEWER'],

  // Search
  SEARCH_USE: ['ADMIN', 'MANAGER', 'CONSULTANT', 'VIEWER'],

  // Export
  EXPORT_DATA: ['ADMIN', 'MANAGER'],

  // Settings
  SETTINGS_READ: ['ADMIN', 'MANAGER'],
  SETTINGS_UPDATE: ['ADMIN'],

  // Audit logs
  AUDIT_LOG_READ: ['ADMIN', 'MANAGER'],

  // Notifications
  NOTIFICATION_READ: ['ADMIN', 'MANAGER', 'CONSULTANT', 'VIEWER'],
  NOTIFICATION_UPDATE: ['ADMIN', 'MANAGER', 'CONSULTANT', 'VIEWER'],

  // Match actions
  MATCH_APPROVE: ['ADMIN', 'MANAGER', 'CONSULTANT'],
  MATCH_REJECT: ['ADMIN', 'MANAGER', 'CONSULTANT'],
  MATCH_INTRODUCE: ['ADMIN', 'MANAGER', 'CONSULTANT'],

  // Lead permissions
  LEAD_CREATE: ['ADMIN', 'MANAGER', 'CONSULTANT'],
  LEAD_READ: ['ADMIN', 'MANAGER', 'CONSULTANT', 'VIEWER'],
  LEAD_UPDATE: ['ADMIN', 'MANAGER', 'CONSULTANT'],
  LEAD_DELETE: ['ADMIN', 'MANAGER'],
  LEAD_CONVERT: ['ADMIN', 'MANAGER', 'CONSULTANT'],

  // Deal permissions
  DEAL_CREATE: ['ADMIN', 'MANAGER', 'CONSULTANT'],
  DEAL_READ: ['ADMIN', 'MANAGER', 'CONSULTANT', 'VIEWER'],
  DEAL_UPDATE: ['ADMIN', 'MANAGER', 'CONSULTANT'],
  DEAL_DELETE: ['ADMIN', 'MANAGER'],
  DEAL_STAGE_CHANGE: ['ADMIN', 'MANAGER', 'CONSULTANT'],
  DEAL_REPORT: ['ADMIN', 'MANAGER'],

  // Activity permissions
  ACTIVITY_CREATE: ['ADMIN', 'MANAGER', 'CONSULTANT'],
  ACTIVITY_READ: ['ADMIN', 'MANAGER', 'CONSULTANT', 'VIEWER'],
  ACTIVITY_UPDATE: ['ADMIN', 'MANAGER', 'CONSULTANT'],
  ACTIVITY_DELETE: ['ADMIN', 'MANAGER'],

  // Task permissions
  TASK_CREATE: ['ADMIN', 'MANAGER', 'CONSULTANT'],
  TASK_READ: ['ADMIN', 'MANAGER', 'CONSULTANT', 'VIEWER'],
  TASK_UPDATE: ['ADMIN', 'MANAGER', 'CONSULTANT'],
  TASK_DELETE: ['ADMIN', 'MANAGER'],
  TASK_ASSIGN: ['ADMIN', 'MANAGER'],
};

export type PermissionKey = keyof typeof PERMISSIONS;

// ── All permission keys (for iteration) ──
export const V11_PERMISSION_KEYS = Object.keys(PERMISSIONS) as V11PermissionKey[];

// ── Role hierarchy (for minimum-role checks) ──
export const ROLE_HIERARCHY: Record<string, number> = {
  ADMIN: 4,
  MANAGER: 3,
  CONSULTANT: 2,
  VIEWER: 1,
};

export function hasMinimumRole(userRole: string, requiredRole: string): boolean {
  const userLevel = ROLE_HIERARCHY[userRole] || 0;
  const requiredLevel = ROLE_HIERARCHY[requiredRole] || 0;
  return userLevel >= requiredLevel;
}

// ── Core permission check (non-hook, can be used anywhere) ──
export function checkPermission(userRole: string | undefined | null, permission: V11PermissionKey): boolean {
  if (!userRole) return false;
  const allowedRoles = PERMISSIONS[permission];
  return allowedRoles.includes(userRole);
}
