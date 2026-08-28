import { NextRequest, NextResponse } from 'next/server';
import { ERRORS } from '@/lib/errors';

// ── Auth middleware — enforces session on all protected API routes ──
// Uses Web Crypto API (Edge Runtime compatible) for HMAC verification
// Phase 6: SESSION_SECRET validation is done in config.ts (for Node routes) and here (for Edge)

// ── Edge-compatible SESSION_SECRET resolution ──
// In Edge Runtime, we can't import config.ts (which uses createLogger → console.* is fine,
// but the throw-on-startup could crash the edge worker). Instead, we resolve SESSION_SECRET
// directly here with strict validation.
const SESSION_SECRET_EDGE = process.env.SESSION_SECRET || '';
if (!SESSION_SECRET_EDGE) {
  if (process.env.NODE_ENV === 'production') {
    // In production: hard fail — tokens cannot be verified without a secret
    throw new Error('SESSION_SECRET env var is NOT set — middleware cannot verify tokens. Set SESSION_SECRET (min 32 chars) before deploying!');
  }
  // In dev: warn (can't use structured logger in Edge, so use console)
  console.error('⚠️ SESSION_SECRET env var is NOT set in Edge Runtime — using insecure dev fallback. NEVER deploy like this!');
}
if (SESSION_SECRET_EDGE && SESSION_SECRET_EDGE.length < 32) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error(`SESSION_SECRET is too short (${SESSION_SECRET_EDGE.length} chars) for production. Minimum: 32 chars.`);
  }
  console.warn(`⚠️ SESSION_SECRET is shorter than recommended (${SESSION_SECRET_EDGE.length} < 32 chars). Fix before production!`);
}

const RESOLVED_SECRET = SESSION_SECRET_EDGE || (process.env.NODE_ENV === 'production' ? '' : 'crm-dev-secret-key-insecure-do-not-deploy');
const TOKEN_EXPIRY_MS = 24 * 60 * 60 * 1000;
const ROTATION_INTERVAL_MS = 60 * 60 * 1000; // 1 hour — rotate tokens older than this

// ── Cookie settings (Edge Runtime can't import from config.ts) ──
const COOKIE_SECURE = process.env.NODE_ENV === 'production';
const COOKIE_SAME_SITE = 'lax' as const;
const COOKIE_MAX_AGE = 24 * 60 * 60; // 24 hours in seconds
const COOKIE_PATH = '/';

const PUBLIC_ROUTES = [
  '/api/',           // Root hello
  '/api/auth',       // Login endpoint
];

// ── Rate Limiting ──
// Production defaults: Auth 5/15min, General 300/1min
// Test environment: override via RATE_LIMIT_MAX / RATE_LIMIT_WINDOW_MS / GENERAL_RATE_LIMIT_MAX / GENERAL_RATE_LIMIT_WINDOW_MS env vars
// When E2E_TEST=true, rate limiting is skipped entirely for test stability.
// NOTE: no NODE_ENV check here — the standalone production server sets
// NODE_ENV=production internally, and the flag is only ever set on the
// Playwright test server (playwright.config.ts webServer env), so removing
// the NODE_ENV condition keeps the test path working while real deployments
// never set the flag and keep rate limiting on.
// Edge Runtime can't import from config.ts, so we read env vars directly here
const isE2ETest = process.env.E2E_TEST === 'true';
const AUTH_RATE_LIMIT_MAX = parseInt(process.env.RATE_LIMIT_MAX || '5', 10);
const AUTH_RATE_LIMIT_WINDOW_MS = parseInt(process.env.RATE_LIMIT_WINDOW_MS || String(15 * 60 * 1000), 10);
const GENERAL_RATE_LIMIT_MAX = parseInt(process.env.GENERAL_RATE_LIMIT_MAX || '300', 10);
const GENERAL_RATE_LIMIT_WINDOW_MS = parseInt(process.env.GENERAL_RATE_LIMIT_WINDOW_MS || String(60 * 1000), 10);

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const generalRateLimitMap = new Map<string, RateLimitEntry>();
const authRateLimitMap = new Map<string, RateLimitEntry>();

let lastGeneralCleanup = Date.now();
let lastAuthCleanup = Date.now();

function checkGeneralRateLimit(ip: string): boolean {
  const now = Date.now();
  // Periodic cleanup to prevent memory leaks
  if (now - lastGeneralCleanup > GENERAL_RATE_LIMIT_WINDOW_MS) {
    for (const [key, entry] of generalRateLimitMap) {
      if (now > entry.resetAt) generalRateLimitMap.delete(key);
    }
    lastGeneralCleanup = now;
  }

  const entry = generalRateLimitMap.get(ip);
  if (!entry || now > entry.resetAt) {
    generalRateLimitMap.set(ip, { count: 1, resetAt: now + GENERAL_RATE_LIMIT_WINDOW_MS });
    return true;
  }
  entry.count++;
  if (entry.count > GENERAL_RATE_LIMIT_MAX) {
    return false;
  }
  return true;
}

function checkAuthRateLimit(ip: string): boolean {
  const now = Date.now();
  // Periodic cleanup to prevent memory leaks
  if (now - lastAuthCleanup > AUTH_RATE_LIMIT_WINDOW_MS) {
    for (const [key, entry] of authRateLimitMap) {
      if (now > entry.resetAt) authRateLimitMap.delete(key);
    }
    lastAuthCleanup = now;
  }

  const entry = authRateLimitMap.get(ip);
  if (!entry || now > entry.resetAt) {
    authRateLimitMap.set(ip, { count: 1, resetAt: now + AUTH_RATE_LIMIT_WINDOW_MS });
    return true;
  }
  entry.count++;
  if (entry.count > AUTH_RATE_LIMIT_MAX) {
    return false;
  }
  return true;
}

// ── CSRF Protection ──
// For state-changing methods (POST, PUT, PATCH, DELETE), verify one of:
//   a. Valid Authorization header (Bearer token) — API clients already send this
//   b. Custom header X-Requested-With: XMLHttpRequest — for cookie-based form submissions
//   c. Origin/Referer header matches the server's own origin
const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function getServerOrigin(request: NextRequest): string {
  const host = request.headers.get('host') || 'localhost:3000';
  const protocol = request.headers.get('x-forwarded-proto') || 'http';
  return `${protocol}://${host}`;
}

// ── Client IP extraction for rate limiting ──
// The raw `x-forwarded-for`/`x-real-ip` headers are client-controllable, so trusting
// them blindly lets an attacker rotate a fake IP to bypass the brute-force limit.
// We harden this by:
//   1. Rejecting any value that is not a plausible IP literal (blocks header
//      injection / garbage that would previously be used as an arbitrary key).
//   2. When deployed behind a trusted reverse proxy (Caddy), the proxy overwrites
//      x-forwarded-for with the real client, so we take the leftmost valid entry
//      (the true origin). Set TRUSTED_PROXY=1 in that case.
//   3. Falling back to a stable per-deployment salt when no valid IP is present, so
//      misconfigured clients still share a consistent bucket instead of each spoofed
//      value creating an unlimited set of fresh keys.
const TRUSTED_PROXY = process.env.TRUSTED_PROXY === '1';
const RATE_LIMIT_SALT = process.env.RATE_LIMIT_SALT || process.env.SESSION_SECRET || 'crm';

function isValidIpLiteral(value: string): boolean {
  // IPv4 or IPv6 literal (basic validation — rejects non-IP garbage that would
  // otherwise be usable as an arbitrary rate-limit key).
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(value)) {
    return value.split('.').every(o => Number(o) >= 0 && Number(o) <= 255);
  }
  // Compiled IPv6 (with optional brackets / port strip not needed here)
  const v6 = value.replace(/^\[|\]$/g, '');
  return /^[0-9a-fA-F:]{2,}$/.test(v6) && v6.includes(':');
}

function getClientIp(request: NextRequest): string {
  const xff = request.headers.get('x-forwarded-for');
  const xRealIp = request.headers.get('x-real-ip');

  if (TRUSTED_PROXY && xff) {
    // Behind a trusted proxy: leftmost entry is the real client.
    const parts = xff.split(',').map(s => s.trim()).filter(s => isValidIpLiteral(s));
    if (parts.length > 0) return parts[0];
  }

  // Not behind a trusted proxy: only accept a real-IP literal; otherwise fall back
  // to a stable salted bucket so spoofing can't create unlimited fresh keys.
  if (xRealIp && isValidIpLiteral(xRealIp.trim())) return xRealIp.trim();
  if (xff) {
    const parts = xff.split(',').map(s => s.trim()).filter(s => isValidIpLiteral(s));
    if (parts.length > 0) return parts[parts.length - 1];
  }

  // Deterministic fallback — stable within a deployment, resets on restart.
  // Use a hash so the raw secret is not used as a key directly.
  let h = 0;
  const s = RATE_LIMIT_SALT;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return `unknown-${(h >>> 0).toString(36)}`;
}

function isOriginAllowed(request: NextRequest): boolean {
  const serverOrigin = getServerOrigin(request);
  const origin = request.headers.get('origin');
  const referer = request.headers.get('referer');

  // Check Origin header first (preferred for CSRF)
  if (origin) {
    return origin === serverOrigin;
  }

  // Fall back to Referer header
  if (referer) {
    try {
      const refererUrl = new URL(referer);
      const refererOrigin = `${refererUrl.protocol}//${refererUrl.host}`;
      return refererOrigin === serverOrigin;
    } catch {
      return false;
    }
  }

  // Neither origin nor referer provided — not allowed
  return false;
}

// ── CORS Headers ──
const CORS_ALLOW_METHODS = 'GET, POST, PUT, PATCH, DELETE, OPTIONS';
const CORS_ALLOW_HEADERS = 'Content-Type, Authorization, X-Requested-With';
const CORS_MAX_AGE = '86400';

function addCorsHeaders(response: NextResponse, origin: string): void {
  response.headers.set('Access-Control-Allow-Origin', origin);
  response.headers.set('Access-Control-Allow-Methods', CORS_ALLOW_METHODS);
  response.headers.set('Access-Control-Allow-Headers', CORS_ALLOW_HEADERS);
  response.headers.set('Access-Control-Max-Age', CORS_MAX_AGE);
}

// ── CSP Header ──
// Phase 11: Hardened CSP — removed unsafe-eval in production,
// added nonce-based approach for inline scripts.
// In development, we keep unsafe-inline/unsafe-eval for HMR.
// In production, we use strict-dynamic + nonce for scripts.
function generateNonce(): string {
  const array = new Uint8Array(16);
  crypto.getRandomValues(array);
  return Array.from(array).map(b => b.toString(16).padStart(2, '0')).join('');
}

// ── FIX (BUG-013): frame-ancestors / clickjacking policy ──
// `frame-ancestors 'none'` + X-Frame-Options: DENY blocked iframe embedding,
// which broke the live preview and any SSO/portal that embeds the CRM.
// Production stays locked (same-origin only) by default; dev/preview must be
// embeddable. Override with CSP_FRAME_ANCESTORS (space-separated origins).
function getFrameAncestors(): string {
  const overrides = (process.env.CSP_FRAME_ANCESTORS || '').trim();
  if (overrides) return overrides;
  return process.env.NODE_ENV === 'production' ? "'self'" : '*';
}

function getXFrameOptions(): string {
  const overrides = (process.env.CSP_FRAME_ANCESTORS || '').trim();
  // If a cross-origin allowlist is configured, X-Frame-Options can't express it
  // (only DENY/SAMEORIGIN), so rely on CSP frame-ancestors alone.
  if (overrides) return '';
  return process.env.NODE_ENV === 'production' ? 'SAMEORIGIN' : '';
}

function getCSPPolicy(nonce?: string): string {
  const isProduction = process.env.NODE_ENV === 'production';
  
  if (isProduction) {
    // Production CSP: strict-dynamic + nonce, no unsafe-inline/unsafe-eval
    const scriptNonce = nonce ? `'nonce-${nonce}'` : '';
    return [
      "default-src 'self'",
      `script-src 'self' ${scriptNonce} 'strict-dynamic'`,
      "style-src 'self' 'unsafe-inline'",  // unsafe-inline for styles needed by Tailwind/runtime CSS
      "img-src 'self' data: blob:",
      "font-src 'self' data:",
      "connect-src 'self'",
      `frame-ancestors ${getFrameAncestors()}`,
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; ');
  }
  
  // Development CSP: more permissive for HMR
  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "connect-src 'self' ws: wss:",  // Allow WebSocket for HMR
    `frame-ancestors ${getFrameAncestors()}`,
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; ');
}

// ── Edge-compatible HMAC-SHA256 signing using Web Crypto API ──
async function signPayloadEdge(payload: string): Promise<string> {
  const encoder = new TextEncoder();
  const keyData = encoder.encode(RESOLVED_SECRET);
  const key = await crypto.subtle.importKey('raw', keyData, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signed = await crypto.subtle.sign('HMAC', key, encoder.encode(payload));
  return Array.from(new Uint8Array(signed)).map(b => b.toString(16).padStart(2, '0')).join('');
}

// ── Edge-compatible token creation (for session rotation) ──
// Format must match src/lib/auth.ts createSessionToken:
//   {userId}:{role}:{mustChangePassword}:{timestamp}:{signature}
function boolToFlag(v: boolean): string {
  return v ? '1' : '0';
}
function flagToBool(v: string | undefined): boolean {
  return v === '1';
}
async function createTokenEdge(userId: string, role: string, mustChangePassword: boolean = false): Promise<string> {
  const timestamp = Date.now();
  const payload = `${userId}:${role}:${boolToFlag(mustChangePassword)}:${timestamp}`;
  const signature = await signPayloadEdge(payload);
  return `${payload}:${signature}`;
}

// ── Edge-compatible HMAC-SHA256 verification using Web Crypto API ──
async function verifyTokenEdge(token: string): Promise<{ userId: string; role: string; mustChangePassword: boolean; valid: boolean; timestamp: number } | null> {
  if (!token) return null;

  const parts = token.split(':');
  if (parts.length !== 5) return null;

  const [userId, role, mustChangePassword, timestampStr, signature] = parts;
  const payload = `${userId}:${role}:${mustChangePassword}:${timestampStr}`;
  const expectedSignature = await signPayloadEdge(payload);

  if (signature !== expectedSignature) return null;

  // Check expiry
  const timestamp = parseInt(timestampStr, 10);
  const tokenAge = Date.now() - timestamp;
  if (tokenAge > TOKEN_EXPIRY_MS) return null;

  return { userId, role, mustChangePassword: flagToBool(mustChangePassword), valid: true, timestamp };
}

// ── Check if token should be rotated ──
function shouldRotateTokenEdge(timestamp: number): boolean {
  const tokenAge = Date.now() - timestamp;
  return tokenAge > ROTATION_INTERVAL_MS;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const method = request.method;

  // ── Handle OPTIONS preflight requests ──
  if (method === 'OPTIONS') {
    const serverOrigin = getServerOrigin(request);
    const response = new NextResponse(null, { status: 204 });
    addCorsHeaders(response, serverOrigin);
    return response;
  }

  // Uploaded files are served through the `/uploads/:path*` rewrite (next.config.ts)
  // which lands on the `/api/uploads/:path*` handler. Without the `/uploads/` entry
  // in the matcher below, those requests were NEVER authenticated (the matcher only
  // matched `/api/*`), so anyone could download contract/ID attachments by guessing
  // the stored filename. Treat `/uploads/*` like an API route so the auth/CSRF/rate
  // limits below apply before the file is streamed.
  const isUploadPath = pathname.startsWith('/uploads/');

  // Allow non-API routes (pages, static assets) to pass through UNLESS they are
  // uploaded files, which must be authenticated.
  if (!pathname.startsWith('/api/')) {
    if (!isUploadPath) {
      return NextResponse.next();
    }
    // fall through — /uploads/* is authenticated like /api/*
  }

  // ── Rate Limiting ──
  // Skip rate limiting entirely when running E2E tests (E2E_TEST=true)
  // This prevents flaky test failures from rapid login attempts while
  // keeping production behavior unchanged (5/15min auth, 300/1min general)
  if (!isE2ETest) {
    const clientIp = getClientIp(request);

    // Auth routes get stricter rate limiting
    if (pathname === '/api/auth') {
      if (!checkAuthRateLimit(clientIp)) {
        return NextResponse.json(
          { error: ERRORS.AUTH_RATE_LIMITED },
          { status: 429 }
        );
      }
    } else {
      // General API rate limit for all other API routes
      if (!checkGeneralRateLimit(clientIp)) {
        return NextResponse.json(
          { error: 'تعداد درخواست‌ها بیش از حد مجاز است. لطفاً کمی بعد تلاش کنید' },
          { status: 429 }
        );
      }
    }
  }

  // Allow public API routes (no auth needed) — but still after rate limiting
  if (PUBLIC_ROUTES.some(route => pathname === route)) {
    // ── CSRF check for state-changing methods on public routes ──
    // Note: JSON content-type requests are inherently CSRF-safe because browsers
    // won't send cross-origin JSON requests without CORS preflight. So we only
    // enforce CSRF for non-JSON requests (form submissions, etc.).
    if (STATE_CHANGING_METHODS.has(method)) {
      const contentType = request.headers.get('Content-Type') || '';
      const isJsonRequest = contentType.includes('application/json');
      const hasAuthHeader = request.headers.get('Authorization')?.startsWith('Bearer ');
      const hasXRequestedWith = request.headers.get('X-Requested-With') === 'XMLHttpRequest';
      const originAllowed = isOriginAllowed(request);

      // JSON requests with auth header are safe (API clients, not browser forms)
      if (!isJsonRequest && !hasAuthHeader && !hasXRequestedWith && !originAllowed) {
        return NextResponse.json(
          { error: 'درخواست از منبع نامعتبر است' },
          { status: 403 }
        );
      }
    }

    const response = NextResponse.next();
    // Add security headers to public routes too
    const publicNonce = generateNonce();
    addSecurityHeaders(response, publicNonce);
    addCorsHeaders(response, getServerOrigin(request));
    return response;
  }

  // ── CSRF Protection for state-changing methods on protected routes ──
  // JSON content-type requests are inherently CSRF-safe (browsers enforce CORS preflight)
  // So we only enforce CSRF for non-JSON requests (form submissions, etc.)
  if (STATE_CHANGING_METHODS.has(method)) {
    const contentType = request.headers.get('Content-Type') || '';
    const isJsonRequest = contentType.includes('application/json');
    const hasAuthHeader = request.headers.get('Authorization')?.startsWith('Bearer ');
    const hasXRequestedWith = request.headers.get('X-Requested-With') === 'XMLHttpRequest';
    const originAllowed = isOriginAllowed(request);

    if (!isJsonRequest && !hasAuthHeader && !hasXRequestedWith && !originAllowed) {
      return NextResponse.json(
        { error: 'درخواست از منبع نامعتبر است' },
        { status: 403 }
      );
    }
  }

  // ── Extract session token ──
  // 1. Try Authorization header (Bearer token)
  const authHeader = request.headers.get('Authorization');
  let token: string | null = null;

  if (authHeader?.startsWith('Bearer ')) {
    token = authHeader.slice(7);
  } else {
    // 2. Try session_token cookie
    token = request.cookies.get('session_token')?.value || null;
  }

  // ── Verify token using Edge-compatible Web Crypto ──
  if (!token) {
    return NextResponse.json(
      { error: ERRORS.AUTH_REQUIRED },
      { status: 401 }
    );
  }

  const session = await verifyTokenEdge(token);
  if (!session?.valid) {
    return NextResponse.json(
      { error: ERRORS.AUTH_SESSION_EXPIRED },
      { status: 401 }
    );
  }

  // ── Inject session info into headers for downstream route handlers ──
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-session-userid', session.userId);
  requestHeaders.set('x-session-role', session.role);
  requestHeaders.set('x-session-mustchange', boolToFlag(session.mustChangePassword));

  const response = NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });

  // ── Session Rotation ──
  // If the token is older than ROTATION_INTERVAL_MS, issue a fresh token
  // and set it as the session cookie. This limits the window of exploitation
  // if a token is stolen — the old token still works until TOKEN_EXPIRY_MS
  // but the rotated cookie supersedes it.
  if (shouldRotateTokenEdge(session.timestamp)) {
    const newToken = await createTokenEdge(session.userId, session.role, session.mustChangePassword);
    response.cookies.set('session_token', newToken, {
      httpOnly: true,
      secure: COOKIE_SECURE,
      sameSite: COOKIE_SAME_SITE,
      maxAge: COOKIE_MAX_AGE,
      path: COOKIE_PATH,
    });
  }

  // ── Security headers ──
  // Phase 11: Generate nonce for CSP
  const cspNonce = generateNonce();
  addSecurityHeaders(response, cspNonce);
  addCorsHeaders(response, getServerOrigin(request));

  return response;
}

// ── Helper: add all security headers to a response ──
function addSecurityHeaders(response: NextResponse, cspNonce?: string): void {
  response.headers.set('X-Content-Type-Options', 'nosniff');
  // ── FIX (BUG-013): DENY blocked iframe embedding/preview. Set SAMEORIGIN for
  // production (clickjacking-safe, same-origin only) and allow framing in
  // dev/preview; X-Frame-Options is omitted when CSP frame-ancestors carries a
  // cross-origin allowlist (it can't express multiple origins).
  const xFrameOptions = getXFrameOptions();
  if (xFrameOptions) response.headers.set('X-Frame-Options', xFrameOptions);
  response.headers.set('X-XSS-Protection', '0');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  response.headers.set('Content-Security-Policy', getCSPPolicy(cspNonce));
  // Expose nonce for client-side use (e.g., inline scripts in layout)
  if (cspNonce) {
    response.headers.set('x-csp-nonce', cspNonce);
  }
  // HSTS — enforce HTTPS in production (1 year max-age, include subdomains, preload)
  if (process.env.NODE_ENV === 'production') {
    response.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  }
  // HTTP Cache headers for API responses
  // CRM data is session-specific and changes on every edit (leads, deals, contracts).
  // Caching API responses here caused browsers to show stale data for up to 5 minutes
  // after a save — and could leak one user's session data to another over a shared proxy.
  // Never cache authenticated API responses.
  if (!response.headers.has('Cache-Control')) {
    response.headers.set('Cache-Control', 'no-store');
  }
}

export const config = {
  matcher: ['/api/:path*', '/uploads/:path*'],
};
