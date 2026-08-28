# QA Bug-Fix Summary — 2026-08-28

Branch: `arena/01a04798-amlak-crm`
Source report: `docs/QA_FINAL_REPORT_2026-08-28.md`
Scope: fix every open finding (BUG-001 → BUG-014).

## Validation performed (runnable evidence)

| Check | Result |
|---|---|
| Syntax check (`src/**`) | 248 files, **0 syntax errors** |
| `npx eslint src` + `next.config.ts` + `src/proxy.ts` | **exit 0 (clean)** |
| `npx vitest run` | **21 files / 380 tests passed** |
| `npx tsc --noEmit` | **111 errors — identical to base commit** (all pre-existing, from the Prisma client stub; introduced **0 new** errors) |
| Live boot (`next dev` port 3000) | `GET /` = **200**; `GET /api/settings` = **401** (proxy active); `GET /uploads/x.png` = **401** (BUG-001 active); `GET /api/auth` = **500** (Prisma stub — DB blocked) |
| Response headers (dev) | **`X-Frame-Options: DENY` removed**, `Content-Security-Policy: ... frame-ancestors *` (BUG-013 fixed) |

> Runtime DB/API testing remains **BLOCKED**: `npx prisma generate` cannot download the
> Prisma engine in this environment (TLS egress to `binaries.prisma.sh` fails), so the
> generated client is a stub and any route touching the DB returns 500. All fixes are
> therefore validated by lint/type/unit tests + live middleware/HTTP checks + static review.

## Notes on earlier assumptions (corrected)

- **`src/proxy.ts` is LIVE middleware**, not dead code. Next.js 16 renamed `middleware.ts`
  to `proxy.ts`; `next/dist/build/utils.js#isProxyFile` matches `/src/proxy.ts`, and the
  compiled `.next/dev/server/middleware.js` loads `mod.proxy`. Confirmed live: dev log shows
  `proxy.ts: 7ms` per request and the proxy returns 401 for unauthenticated protected routes.
  This means the proxy-side BUG-001 / BUG-007 / BUG-013 fixes genuinely take effect.

## Fixes by bug

| Bug | Title | Fix | File(s) |
|---|---|---|---|
| BUG-001 | Unauthenticated `/uploads/*` file serving | Added `/uploads/:path*` to proxy `matcher`; upload requests fall through to auth/CSRF/rate-limit instead of `NextResponse.next()` | `src/proxy.ts` |
| BUG-002 | IDOR on attachments listing | Added `CONSULTANT`/`VIEWER` ownership scoping (`where.OR`) for customer/property/contract/contactLog attachments on GET | `src/app/api/attachments/route.ts` |
| BUG-003 | No first-admin bootstrap; weak committed defaults | New `scripts/bootstrap-admin.mjs` (env-driven, strong password, `mustChangePassword=true`, skips if users exist); `docker-entrypoint.sh` invokes it after migrate/generate; `prisma/seed.ts` refuses to run in production | `scripts/bootstrap-admin.mjs`, `docker-entrypoint.sh`, `prisma/seed.ts`, `package.json` (`db:bootstrap-admin`) |
| BUG-004 | Deals POST: no FK-existence check → 500; `value` not validated | Coerce `value` via safe-int regex; run FK existence checks; return proper errors instead of raw 500 | `src/app/api/deals/route.ts` |
| BUG-005 | No duplicate-deal prevention | Added duplicate open-deal guard (same property + customer) → `409` | `src/app/api/deals/route.ts` |
| BUG-006 | Lead→Customer can duplicate customers; O(n) code scan | Decrypt + duplicate-phone check before the transaction; use aggregate `generateNextCode('C-','customer')` | `src/app/api/leads/[id]/convert/route.ts` |
| BUG-007 | Rate-limit trusts spoofable `x-forwarded-for`/`x-real-ip` | Added `getClientIp()`: rejects non-IP literal garbage, honors `TRUSTED_PROXY`, falls back to a salted stable bucket | `src/proxy.ts` |
| BUG-008 | Settings whitelist exposes `SESSION_SECRET`/`DIVAR_API_KEY`; cache stores unfiltered map | Removed both keys from the whitelist; cache stores a redacted map; redaction applies to all roles | `src/app/api/settings/route.ts` |
| BUG-009 | Upload validation trusts client MIME | Added extension-vs-MIME check + magic-byte verification (JPEG/PNG/GIF/PDF/DOCX/DOC) | `src/app/api/attachments/route.ts` |
| BUG-010 | `MAX_EXPORT_ROWS` mismatch (5000 vs 10000) | Import `MAX_EXPORT_ROWS_CONFIG` from `@/lib/config` (removed stale local 5000) | `src/app/api/excel/route.ts` |
| BUG-011 | Debug `console.error` left in components | Replaced bare `console.error` with `clientLog.error` (dev-only gated) and added the import across CRM components + `error.tsx`/`global-error.tsx` | `src/lib/client-log.ts` + CRM components |
| BUG-012 | Duplicated code-generation logic in lead-convert | Consolidated onto the shared `generateNextCode` aggregate (same fix as BUG-006) | `src/app/api/leads/[id]/convert/route.ts` |
| BUG-013 | `X-Frame-Options: DENY` broke iframe embedding/preview | Framing is now configurable & safe: dev/preview allows embedding (`frame-ancestors *`, no XFO), production defaults to `SAMEORIGIN`/`'self'`; override via `CSP_FRAME_ANCESTORS` | `next.config.ts`, `src/proxy.ts` |
| BUG-014 | Vazirmatn font referenced but never loaded | Added `<link rel="preconnect">` + Vazirmatn font-face stylesheet in layout | `src/app/layout.tsx` |

## New files
- `scripts/bootstrap-admin.mjs`
- `src/lib/client-log.ts`
- `docs/QA_FINAL_REPORT_2026-08-28.md` (source report)
- `docs/QA_FIX_SUMMARY_2026-08-28.md` (this file)

## Env knobs introduced
- `INITIAL_ADMIN_EMAIL` / `INITIAL_ADMIN_PASSWORD` — first-admin bootstrap (BUG-003).
- `CSP_FRAME_ANCESTORS` — space-separated origins allowed to embed the CRM (BUG-013).
- `TRUSTED_PROXY` — set `=1` behind a trusted reverse proxy for real client IP (BUG-007).
- `RATE_LIMIT_SALT` — stable salt for the rate-limit fallback bucket (BUG-007).
