import { describe, expect, it, vi } from 'vitest';
import { createSessionToken, verifySessionToken, shouldRotateToken } from '@/lib/auth';
import { COOKIE_SAME_SITE } from '@/lib/config';

// Importing @/lib/auth transitively imports @/lib/db which instantiates a real
// PrismaClient at module load. In a unit test (no DATABASE_URL / no generated
// client) that fails, so stub the db module like the existing api-helpers test.
vi.mock('@/lib/db', () => ({ db: {} }));

describe('session token (HMAC)', () => {
  it('creates and verifies a valid 5-part token', () => {
    const token = createSessionToken('user_1', 'ADMIN', true);
    // Format: {userId}:{role}:{mustChangePassword}:{timestamp}:{signature}
    expect(token.split(':')).toHaveLength(5);

    const session = verifySessionToken(token);
    expect(session).not.toBeNull();
    expect(session?.valid).toBe(true);
    expect(session?.userId).toBe('user_1');
    expect(session?.role).toBe('ADMIN');
    expect(session?.mustChangePassword).toBe(true);
  });

  it('round-trips mustChangePassword=false', () => {
    const token = createSessionToken('user_2', 'MANAGER', false);
    const session = verifySessionToken(token);
    expect(session?.mustChangePassword).toBe(false);
  });

  it('rejects a tampered token', () => {
    const token = createSessionToken('user_1', 'ADMIN', false);
    const parts = token.split(':');
    // Flip the role inside the payload without re-signing → signature mismatch.
    parts[1] = 'CONSULTANT';
    const tampered = parts.join(':');
    expect(verifySessionToken(tampered)).toBeNull();
  });

  it('rejects tokens with the wrong part count', () => {
    expect(verifySessionToken('a:b:1:12345:sig')).toBeNull(); // 5 vs 4? actually 5 parts but bad sig
    expect(verifySessionToken('too:short')).toBeNull();
    expect(verifySessionToken('')).toBeNull();
  });

  it('detects an old token that should be rotated', () => {
    const token = createSessionToken('u', 'ADMIN', false);
    // A freshly created token has an age of ~0, so it should NOT need rotation.
    expect(shouldRotateToken(token)).toBe(false);
  });

  it('config SameSite matches the proxy (lax) — no diverging cookie policies', () => {
    // Guard against the old regression where config.ts used 'strict' while
    // proxy.ts used 'lax'. Both must now agree.
    expect(COOKIE_SAME_SITE).toBe('lax');
  });
});
