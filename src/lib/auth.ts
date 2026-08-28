import { db } from '@/lib/db';
import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { SESSION_SECRET, COOKIE_SECURE, COOKIE_SAME_SITE, COOKIE_MAX_AGE, COOKIE_PATH, TOKEN_EXPIRY_MS } from '@/lib/config';

// ── HMAC-SHA256 signed session token ──
// Format: {userId}:{role}:{mustChangePassword}:{timestamp}:{hmac-sha256-signature}
// Uses Node.js crypto for cryptographically secure signing
// Phase 6: SESSION_SECRET now comes from config.ts with strict validation (min 32 chars, no prod fallback)
//
// mustChangePassword is embedded so the middleware/proxy can surface it as a header
// (x-session-mustchange) and requirePermission can block a user who has not yet
// changed their forced first-login password. This keeps the flag available WITHOUT
// a per-request DB lookup on the middleware fast path.

// ── C2 FIX: HMAC-SHA256 signature (replaces weak DJB2 hash) ──
function createSignature(payload: string): string {
  return crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payload)
    .digest('hex');
}

function boolToFlag(v: boolean): string {
  return v ? '1' : '0';
}
function flagToBool(v: string | undefined): boolean {
  return v === '1';
}

export function createSessionToken(userId: string, role: string, mustChangePassword: boolean = false): string {
  const timestamp = Date.now();
  const payload = `${userId}:${role}:${boolToFlag(mustChangePassword)}:${timestamp}`;
  const signature = createSignature(payload);
  return `${payload}:${signature}`;
}

// ── Token verification ──
export function verifySessionToken(token: string): { userId: string; role: string; mustChangePassword: boolean; valid: boolean } | null {
  if (!token) return null;

  const parts = token.split(':');
  if (parts.length !== 5) return null;

  const [userId, role, mustChangePassword, timestamp, signature] = parts;
  const payload = `${userId}:${role}:${mustChangePassword}:${timestamp}`;
  const expectedSignature = createSignature(payload);

  if (signature !== expectedSignature) return null;

  // Check expiry
  const tokenAge = Date.now() - parseInt(timestamp);
  if (tokenAge > TOKEN_EXPIRY_MS) return null;

  return { userId, role, mustChangePassword: flagToBool(mustChangePassword), valid: true };
}

// ── Get authenticated user from request ──
export async function getSessionUser(request: NextRequest): Promise<{
  id: string;
  email: string;
  name: string;
  role: string;
  isActive: boolean;
  mustChangePassword: boolean;
} | null> {
  // 1. Try Authorization header (Bearer token)
  const authHeader = request.headers.get('Authorization');
  if (authHeader?.startsWith('Bearer ')) {
    const token = authHeader.slice(7);
    const session = verifySessionToken(token);
    if (session?.valid) {
      const user = await db.user.findUnique({
        where: { id: session.userId },
        select: { id: true, email: true, name: true, role: true, isActive: true, mustChangePassword: true },
      });
      if (user && user.isActive) return user;
    }
  }

  // 2. Try session_token cookie
  const cookieToken = request.cookies.get('session_token')?.value;
  if (cookieToken) {
    const session = verifySessionToken(cookieToken);
    if (session?.valid) {
      const user = await db.user.findUnique({
        where: { id: session.userId },
        select: { id: true, email: true, name: true, role: true, isActive: true, mustChangePassword: true },
      });
      if (user && user.isActive) return user;
    }
  }

  return null;
}

// ── Set session cookie on response ──
export function setSessionCookie(response: NextResponse, token: string): NextResponse {
  response.cookies.set('session_token', token, {
    httpOnly: true,
    secure: COOKIE_SECURE,
    sameSite: COOKIE_SAME_SITE,
    maxAge: COOKIE_MAX_AGE,
    path: COOKIE_PATH,
  });
  return response;
}

// ── Clear session cookie ──
export function clearSessionCookie(response: NextResponse): NextResponse {
  response.cookies.set('session_token', '', {
    httpOnly: true,
    secure: COOKIE_SECURE,
    sameSite: COOKIE_SAME_SITE,
    maxAge: 0, // Delete immediately
    path: COOKIE_PATH,
  });
  return response;
}

// ── Session Rotation ──
// If a token is stolen, rotation limits the window of exploitation.
// After ROTATION_INTERVAL_MS, a new token is issued and the old one is replaced
// in the cookie — the old token remains valid until TOKEN_EXPIRY_MS but the
// rotated cookie supersedes it on the next request.

export const ROTATION_INTERVAL_MS = 60 * 60 * 1000; // 1 hour

/**
 * Check whether a session token should be rotated based on its age.
 * Returns true if the token's embedded timestamp is older than ROTATION_INTERVAL_MS.
 */
export function shouldRotateToken(token: string): boolean {
  if (!token) return false;
  const parts = token.split(':');
  if (parts.length !== 5) return false;
  const timestamp = parseInt(parts[3], 10);
  if (isNaN(timestamp)) return false;
  const tokenAge = Date.now() - timestamp;
  return tokenAge > ROTATION_INTERVAL_MS;
}

/**
 * If the token needs rotation, create and return a new token with the same
 * identity (userId/role/mustChangePassword) but a fresh timestamp. Returns null
 * if rotation is not needed.
 */
export function rotateTokenIfNeeded(token: string): string | null {
  if (!shouldRotateToken(token)) return null;
  const parts = token.split(':');
  if (parts.length !== 5) return null;
  const [userId, role, mustChangePassword] = parts;
  return createSessionToken(userId, role, flagToBool(mustChangePassword));
}

// ── Role hierarchy, permission matrix and checks ──
// Imported from the shared, pure ./permissions module so the server-side
// matrix (auth.ts) and the client-side matrix (use-permissions.ts) can never
// drift. Re-exported here for existing callers (e.g. api-helpers re-exports
// PERMISSIONS from '@/lib/auth').
import { PERMISSIONS, ROLE_HIERARCHY, hasMinimumRole, checkPermission, type PermissionKey } from '@/lib/permissions';

export { PERMISSIONS, ROLE_HIERARCHY, hasMinimumRole } from '@/lib/permissions';
export type { PermissionKey, V11PermissionKey } from '@/lib/permissions';

// ── Check if user has specific permission ──
export function hasPermission(userRole: string, permission: PermissionKey): boolean {
  return checkPermission(userRole, permission);
}

// ── Auth error response ──
import { ERRORS } from '@/lib/errors';

export function authErrorResponse(message: string = ERRORS.AUTH_REQUIRED, status: number = 401) {
  return NextResponse.json({ error: message }, { status });
}

// ── Permission error response ──
export function permissionErrorResponse(message: string = ERRORS.PERMISSION_DENIED) {
  return NextResponse.json({ error: message }, { status: 403 });
}
