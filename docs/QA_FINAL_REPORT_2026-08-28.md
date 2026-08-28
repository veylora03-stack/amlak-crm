# AMLAK CRM — QA FINAL REPORT

> **Subject:** `veylora03-stack/amlak-crm`
> **Target branch:** `arena/01a04798-amlak-crm` (commits `51d339b`, `5ca07db`)
> **Date:** 2026‑08‑28
> **Tester role:** Senior QA Lead / Full‑Stack + API + DB + Security + DevOps
> **Method:** Live run (as far as the sandbox allows) + full static/code‑level analysis + running the existing test suites.

---

## 1. Executive Summary

This is a feature‑rich Next.js 16 + React 19 + Prisma 6 + SQLite/PostgreSQL CRM with a large surface (customers, properties, leads, pipeline/deals, contracts, tasks, activities, dashboard, exports, settings, users, audit logs, attachments, backups, automation, matching engine).

**The single most important limitation of this test run:** `npx prisma generate` could **not** run in the sandbox (download of the Prisma engine binaries from `binaries.prisma.sh` is blocked — `Client network socket disconnected before secure TLS connection was established`), and the generated Prisma client is a **mandatory** runtime dependency (every API route imports `@/lib/db`, which instantiates `PrismaClient` at module load). Because of that, **all live database/API/UI‑driven E2E testing is BLOCKED** (every `/api/*` route returns `500` at module load with `@prisma/client did not initialize yet`). I therefore relied heavily on **source‑code evidence** (which Rule 4 explicitly accepts) and on the **existing unit tests** (which passed), and I did run the dev server to confirm the app boots and the SPA renders.

Notable quality: the route layer generally has good input validation (required fields, enum checks, IRAN phone validation, string‑length/range checks, FK existence checks on properties, duplicate‑phone‑hash detection, soft deletes, consultant scoping on customers/leads/deals, audit logging, session HMAC signing, CSP on API routes, RBAC on most endpoints). The permission matrix is now centralized (this branch) and SameSite/timezone/version issues were fixed in this branch.

However, several **High‑severity security/authorization gaps** and **business‑logic/validation gaps** are present, plus a **deployment bootstrap gap** that means a fresh production install has **no way to log in** until someone manually seeds weak default credentials.

**Decision: 🔴 NOT READY FOR PRODUCTION** (details in the Release Decision section).

---

## 2. Tested Commit / Branch

- Branch: `arena/01a04798-amlak-crm`
- HEAD: `5ca07db` — `fix: consolidate permissions, align session/SameSite/timezone, enforce forced password change`
- Previous: `51d339b` — `fix(api): repair broken customers GET handler and add defect audit`
- Base: `2cdb084`

---

## 3. Environment

| Component | Value |
|---|---|
| OS | Linux (sandbox), Node 22.22.3, npm 10.9.8 |
| Next.js | 16.2.12 (webpack) |
| React | 19.0.0 |
| Prisma | `@prisma/client` 6.19.2, `prisma` 6.19.3 |
| DB (local) | SQLite (`file:../db/custom.db`) — **not initialized** |
| DB (prod/Docker) | PostgreSQL 16 |
| Reverse proxy | Caddy 2 (Docker) |
| Tests | Vitest 4.1.10 (jsdom), Playwright 1.62 (E2E) |

**Key env facts:** `.env` is gitignored (good). `.env.example` documents `SESSION_SECRET` and `ENCRYPTION_KEY` correctly. I created a local `.env` (not committed) to boot the app.

---

## 4. Application Architecture

- **Frontend:** Next.js App Router SPA (`src/app`), heavy use of `next/dynamic` lazy modules (`src/components/crm/*`, `src/features/*`), Zustand store (`src/lib/store.ts`), a client `usePermissions` hook, RTL + Tailwind v4 + shadcn/ui, sonner toasts, framer‑motion.
- **Backend:** Next.js API route handlers under `src/app/api/**` (REST‑ish). Auth is **custom HMAC‑SHA256 stateless session tokens** (NOT NextAuth) in `src/lib/auth.ts`; edge auth in `src/proxy.ts` (= Next 16 middleware renamed). Rate limiting, CSRF and security headers are in `src/proxy.ts`.
- **Database:** Prisma, SQLite for local (`prisma/schema.prisma`), PostgreSQL for prod (`prisma/schema.production.prisma`). DB wrapper `src/lib/db.ts` serializes writes (SQLite single‑writer). Migrations in `prisma/migrations` (sqlite) and `prisma/migrations_pg` (postgres).
- **API helpers:** `src/lib/api-helpers.ts` (auth, pagination, validation, code generation), `src/lib/errors.ts` (Persian error dict), `src/lib/audit.ts`, `src/lib/logger.ts`.
- **File storage:** Files stored on disk (`data/uploads`), served via `/uploads/*` rewrite → `/api/uploads/*`.
- **Deployment:** Dockerfile (multi‑stage, Next standalone) + docker-compose (PostgreSQL + app + Caddy) + Caddyfile, entrypoint runs `prisma migrate deploy` then `generate`.

---

## 5. Modules Tested

Static/logic review performed on: Auth, Roles/Permissions, Dashboard, Properties (rental/sale), Customers, Leads, Deals/Pipeline, Contracts, Tasks, Activities, Follow‑ups, Search, Exports, Settings, Users, Audit logs, Attachments/uploads, Region/neighborhood, Backup, Matching engine, Automation engine, Import (customers/leads/properties), Excel.

Live interaction achieved: dev server boots `✓ Ready in 396ms`; `GET /` returns **200** with the correct Persian `<title>`; `proxy.ts` compiles/runs. All `/api/*` and `/healthz` return **500** in the sandbox **solely** because the Prisma client is not generated (BLOCKED, not a code bug).

---

## 6. Test Cases Executed

- **Unit tests (Vitest):** ran the full suite → **21 files / 380 tests, all PASS** (includes the 275 permission tests and the new `auth-token` tests added this branch). ⚠️ Many component tests import `@/lib/db` at module load and would fail if the Prisma client were absent — they passed here because they mock/stub DB or don't touch it; the DB‑dependent paths are not covered by unit tests.
- **TypeScript (`tsc --noEmit`):** no syntax errors; 111 errors remain, **all** attributable to the missing generated Prisma client (e.g. `Prisma.sql`, untyped `$transaction` callbacks, missing model types). No new type errors were introduced by the changes.
- **ESLint (**`eslint src`**):** clean (0 errors, 0 warnings).
- **Build/Startup:** dev server booted; page served. `next build` / Playwright E2E **could not be exercised** (see BLOCKED).

---

## 7. Bugs Found

> Confirmation basis for each: **S** = Source‑code evidence, **R** = Reproduction, **T** = Failing/Passing test, **B** = Blocked.

### Critical

*(None that I could reproduce live given the blocked DB; the critical‑grade items are captured under High below because they depend on source evidence, not a reproduced exploit.)*

### High

#### BUG‑001 — Unauthenticated file serving via `/uploads/*` rewrite (Broken Access Control / Sensitive Data Exposure)

- **Title:** Attachments/documents served publicly without authentication via `/uploads/*`
- **Severity:** High
- **Priority:** P1
- **Module:** File/Attachment (uploads)
- **API:** `GET /api/uploads/[filename]` (served via rewrite `GET /uploads/*`)
- **Evidence (S):** `next.config.ts` rewrites `source:'/uploads/:path*'` → `destination:'/api/uploads/:path*'` (lines 37‑38). `src/proxy.ts` matcher is **only** `['/api/:path*']` (line 443); for any non‑`/api` path the proxy returns `NextResponse.next()` **without** auth. The `uploads/[filename]/route.ts` handler does **not** call `requireAuth`/`requirePermission` (it's in the list of routes with no auth). The file's own comment admits `/uploads/*` is "no auth — filenames are unguessable".
- **Actual result:** Anyone who can guess/know a stored filename (`base_<Date.now()>.<ext>`) can download the file without a session. Contract/PDF/ID images are sensitive.
- **Expected:** Files should be served only to authenticated users authorized for the owning entity, or via a signed URL.
- **Root cause:** The rewrite is matched *after* the proxy matcher in Next.js; the matcher only protects `/api/*`, so `/uploads/*` is never authenticated.
- **Suggested fix:** Add `/uploads/:path*` to the proxy matcher, or serve uploads through an authenticated route that checks the owning entity's permission, and remove the public rewrite.
- **Regression risk:** Low‑medium (must keep the SPA’s `<img>`/download URLs working; update the DB `filePath` scheme if the public path is dropped).

#### BUG‑002 — IDOR on attachments listing (horizontal privilege escalation)

- **Title:** A consultant/viewer can list any customer’s/property’s attachments by ID
- **Severity:** High
- **Priority:** P1
- **Module:** Attachment
- **API:** `GET /api/attachments?customerId=…`
- **Evidence (S):** In `attachments/route.ts` GET, it captures `authUserId`/`authRole`, but the `where`/`findMany` are built solely from query params (`customerId`, `propertyId`, …) — neither `authRole` nor `authUserId` is used to scope to the consultant’s own records. Any role with `CUSTOMER_READ` (incl. CONSULTANT/VIEWER) can pass another customer’s ID.
- **Actual result:** Data disclosure of another consultant’s filed attachments.
- **Expected:** Consultant/Viewer should only see attachments attached to their own customers/properties.
- **Root cause:** Missing ownership scoping in the attachments GET (mirrors the customer/lead/deal scoping that IS present elsewhere).
- **Suggested fix:** When role is CONSULTANT/VIEWER, filter attachments by the set of customer/property IDs the user owns (mirror the OR scope used in customers GET).
- **Regression risk:** Medium (must preserve admin/manager full access).

#### BUG‑003 — Production has no way to create the first login; seeded default credentials are weak and committed (deployment + security)

- **Title:** Fresh production DB boots to a state with no users at all; the only seed uses hardcoded weak passwords (`admin123`, etc.)
- **Severity:** High
- **Priority:** P1
- **Module:** Deployment / Auth bootstrap
- **Evidence (S):** `docker-entrypoint.sh` runs only `prisma migrate deploy` + `prisma generate`; **no seed**. `prisma/seed.ts` hardcodes `admin@crm.ir / admin123`, `manager123`, `cons123`, `view123`. E2E specs and `scripts/smoke-test.sh` also embed `admin123`.
- **Actual result:** After `docker compose up`, the DB has no users → the login screen can never succeed (no “first admin” setup flow). The only path to log in is to manually run the seed, creating accounts with **publicly‑known default passwords** that an operator may forget to change.
- **Expected:** A first‑run admin bootstrap (env‑driven initial admin, forced password change) or an explicit, documented seed step that creates a strong password, and default creds must not be committed.
- **Root cause:** No seed/bootstrapping in the container and no “create first admin” flow; default credentials baked into committed scripts.
- **Suggested fix:** Add a first‑run bootstrap (e.g. read `INITIAL_ADMIN_EMAIL/PASSWORD` from env), force `mustChangePassword=true`, and stop committing default passwords.
- **Regression risk:** Medium (auth flows must remain stable).

### Medium

#### BUG‑004 — Deals POST: no FK‑existence validation → 500 on bad IDs; `value` not validated (BigInt throw)

- **Severity:** Medium
- **Priority:** P2
- **Module:** Deals
- **API:** `POST /api/deals`
- **Evidence (S):** `deals/route.ts` POST creates the deal with `leadId`/`customerId`/`propertyId`/`assignedUserId` directly from body with **no** `validateActiveFK` (unlike properties POST). A non‑existent `propertyId` triggers a Prisma foreign‑key error → 500. `value: body.value ? BigInt(body.value) : BigInt(0)` — a non‑integer/`NaN`/decimal `value` makes `BigInt()` throw → 500 instead of a clean 400.
- **Actual result:** Client gets a generic 500 for bad reference IDs or malformed money values.
- **Expected:** 400/404 with a clear Persian message.
- **Suggested fix:** Validate FK existence for lead/customer/property/assigned user and coerce/validate `value` (and other money fields) as a safe integer.
- **Regression risk:** Low.

#### BUG‑005 — No duplicate‑deal prevention

- **Severity:** Medium
- **Priority:** P2
- **Module:** Deals
- **Evidence (S):** `ERRORS.DEAL_ALREADY_EXISTS` exists in `errors.ts` but is **never used**; deals POST has no check for an existing open deal on the same property/customer. Duplicate deals can be created (double‑click / concurrent submits).
- **Expected:** Reject a duplicate active deal for the same property+customer (or document that multiples are allowed).
- **Suggested fix:** Add a uniqueness/duplicate check (propertyId+customerId+not in terminal stage) before create, and guard on the UI against double‑submit.
- **Regression risk:** Low.

#### BUG‑006 — Lead→Customer conversion can create duplicate customers and uses an O(n) code scan

- **Severity:** Medium
- **Priority:** P2
- **Module:** Leads (convert)
- **Evidence (S):** `leads/[id]/convert/route.ts`: (a) no duplicate‑phone check against existing customers (unlike customer POST), so converting a lead whose phone already belongs to a customer creates a second customer; (b) it re‑implements code generation with `findMany({ code: { startsWith:'C-' } })` + JS loop + `parseInt` (O(n) transfer over *all* customer codes) instead of the `MAX(CAST(SUBSTR(...)))` aggregate used by `generateNextCode`.
- **Expected:** One customer per phone; O(1)‑ish code generation.
- **Suggested fix:** Add a `phoneHash` duplicate check; use `generateNextCode`/the aggregate SQL.
- **Regression risk:** Low (convert flow only).

#### BUG‑007 — Rate‑limiting trusts spoofable `x-forwarded-for` / `x-real-ip`

- **Severity:** Medium
- **Priority:** P2
- **Module:** Auth/Proxy
- **Evidence (S):** `src/proxy.ts` takes the client IP from `x-forwarded-for`/`x-real-ip` (client‑controllable) with no trust boundary. An attacker can vary the header to bypass the 5‑attempt brute‑force limit, and can also force CSP/CORS behavior keyed to origin.
- **Expected:** Rate limit by the real socket peer or a trusted proxy address list.
- **Suggested fix:** Use `request.cf`/trusted proxy config, and validate the IP is a real address; refuse obviously‑malformed headers.
- **Regression risk:** Low.

#### BUG‑008 — Settings whitelist stores/exposes `SESSION_SECRET` and `DIVAR_API_KEY`; cache returns the unfiltered map

- **Severity:** Medium
- **Priority:** P2
- **Module:** Settings
- **Evidence (S):** `settings/route.ts`: `ALLOWED_SETTING_KEYS` includes `SESSION_SECRET`, `DIVAR_API_KEY`; `GET` hides them **only** from MANAGER (ADMIN always sees real values); `SESSION_SECRET` in the DB has no effect because runtime auth secret comes from `config.ts` (env), so the stored value is misleading. The LRU cache stores the full unfiltered map and serves it to any non‑MANAGER, and MANAGER is the only role that bypasses the cache (so it is not currently leaking to unauthorized roles, but the design is fragile and secrets are persisted in DB).
- **Expected:** Never store/persist `SESSION_SECRET` via a settings endpoint; mask secrets for all roles that don’t need them; don’t cache unredacted secrets.
- **Suggested fix:** Remove `SESSION_SECRET`/`DIVAR_API_KEY` from the whitelist (or strictly redact for everyone and store the Divar key in env only).
- **Regression risk:** Medium (settings UI/dashboard reads).

#### BUG‑009 — Upload validation trusts client‑supplied MIME type (no extension/magic‑byte check)

- **Severity:** Medium (Potential)
- **Priority:** P2
- **Module:** Attachment upload
- **Evidence (S):** `attachments/route.ts` validates only `file.type` (client‑controlled) against a MIME whitelist; the saved filename extension is taken from the (sanitized) original filename. A file named `x.html` uploaded with `type=image/jpeg` passes validation. (It is later served as `application/octet-stream` + `nosniff`, so direct XSS is mitigated, but it is still an unsafe‑upload gap.)
- **Expected:** Validate by file extension whitelist and ideally magic bytes; store an extension derived from the verified type.
- **Suggested fix:** Map allowed MIME→expected extension; reject mismatches; verify magic bytes (e.g. via `file-type`/`sharp`).
- **Regression risk:** Low.

### Low

#### BUG‑010 — `MAX_EXPORT_ROWS` mismatch (5000 in the Excel route vs 10000 in `config.ts`)
#### BUG‑011 — Debug `console.error` left in components (contracts.tsx, customers.tsx, dashboard.tsx, followups.tsx, etc.)
#### BUG‑012 — Duplicated code‑generation logic in lead‑convert (perf debt) — see BUG‑006b
#### BUG‑013 — `X-Frame-Options: DENY` on pages can break iframe embedding/preview (minor)
#### BUG‑014 — Vazirmatn font referenced in inline style but never loaded (`next/font`/`<link>` absent) → fallback font in some environments

### Fixed in this branch (regression‑status note, not open bugs)

- Customers `GET` syntax error (blocked build) — fixed in `51d339b`.
- Permission matrix duplicated 3× → centralized (`src/lib/permissions.ts`) — fixed.
- SameSite strict vs lax → unified `lax` — fixed.
- `getIranToday()` timezone bug → UTC‑safe +3:30 — fixed.
- Version mismatch `/api` vs `/healthz` → unified via `src/lib/version.ts` — fixed.
- Login never persisted session flag → `setSession` always called — fixed.
- `mustChangePassword` only client‑side → now enforced server‑side via token flag + header + `requirePermission` — fixed.

---

## 8. Security Findings

| # | Finding | Severity |
|---|---|---|
| SEC‑1 | Unauthenticated file serving via `/uploads/*` rewrite | High |
| SEC‑2 | IDOR on attachments listing | High |
| SEC‑3 | Hardcoded weak default credentials committed (`seed.ts`, e2e, smoke-test) + no first‑admin bootstrap | High |
| SEC‑4 | Rate‑limit/CSRF keyed on spoofable `x-forwarded-for`/origin | Medium |
| SEC‑5 | Stateless session tokens cannot be revoked server‑side (logout clears the cookie only) | Medium |
| SEC‑6 | Secrets (`SESSION_SECRET`, `DIVAR_API_KEY`) persist in the settings table & cache | Medium |
| SEC‑7 | Upload validation trusts client MIME | Medium (p) |
| SEC‑8 | Attachments DELETE permission depends on entity type but no ownership check (role‑based only) | Medium (p) |
| SEC‑9 | CSP/HSTS set at proxy for `/api/*` only, not SPA pages (`next.config` has no CSP) | Medium (p — mitigated by Caddy in Docker) |
| SEC‑10 | `/healthz` returns `SESSION_SECRET: '✓ set'` (existence only, not value) | Info |

Positive: no hardcoded secrets in `src/`, `.env` gitignored, phone/nationalId encrypted at rest with hash for lookups, per‑role RBAC on most endpoints, HMAC‑SHA256 signatures, `nosniff`, JSON‑request CSRF mitigation.

---

## 9. Frontend Findings

- Features breadth is strong; lazy‑loading + skeletons are used well; RTL + Persian labels are consistent.
- Login/session persistence bug (fixed this branch).
- The client `usePermissions` matrix now imports from the shared module (no drift).
- Some modules still use raw `console.error` (debug debt).
- Double‑submit: LoginForm disables the button with `loading`; other create forms use a `loading` state in most components (needs live verification for all).

## 10. Backend Findings

- Good central validation helpers (`validatePhone`, `validateEnum`, `validateStringLength`, `validateRange`, `validateMinMax`, `parseBigIntFilter`, `safeParseInt`).
- `src/lib/db.ts` write‑serialization + `busy_timeout` is a solid SQLite concurrency approach.
- Gaps: deals FK validation absent; some `BigInt()` coercions unguarded; `mustChangePassword` now enforced (this branch); settings secret handling fragile.

## 11. API Findings

- Routes are generally authenticated via `requirePermission`; `/api` root and `/api/uploads/*` are the only handlers without in‑handler auth (upload relies on proxy/bypasses it for `/uploads/*`).
- Status codes mostly correct: 400 validation, 401 auth, 403 permission, 404 not‑found, 409 duplicate (customer phone/user email), 201 create, 200 success.
- **500s are returned for expected bad input** on deals (FK / BigInt) — should be 4xx. (Phase 20 violation, confirmed by source.)

## 12. Database Findings

- Schema is well‑designed: FKs, indexes on FK/soft‑delete/search columns, `@@index`, enums, `onDelete: SetNull/Cascade`, soft‑delete fields (`deletedAt`), encrypted PII columns, `phoneHash`/`nationalIdHash` lookup columns.
- Can’t runtime‑verify (BLOCKED): create/update/delete, cascades, transactions, duplicate/orphan integrity.
- Two schema providers (sqlite/prod) must be kept in sync — safer to document the local generate command.

## 13. Business Logic Findings

- Duplicate deals allowed (no guard).
- Lead→customer conversion may duplicate customers by phone.
- Property status transitions (sold/rented/re‑listing) **could not be runtime‑verified** (blocked); no explicit transition guard was found in the property PUT (would need live test).
- Matching/automation engine exists (Rich), but is broad and not unit‑covered.

## 14. UX/UI Findings

- Dark/light theme toggle with rehydration guard; RTL; sonner toasts; error boundary (page + global); loading skeletons; empty‑state components in features.
- Needs live verification for all loading/empty/error states, modal a11y (`aria-describedby` warnings were emitted in tests for several `DialogContent`s — a real a11y defect, Low/Medium).

## 15. Responsive Findings

- Sidebar is hidden on mobile with an overlay + slide animation; responsive max‑widths on dialogs (`max-w-[95vw] md:max-w-3xl`). Static review only (BLOCKED for live breakpoint testing).

## 16. RTL/Persian Findings

- `dir="rtl"`, `lang="fa"`, Persian labels/errors via `errors.ts`, Persian digits formatting via `toPersianDigits`, Jalali date picker present. Good. Font not loaded (see BUG‑014).

## 17. Performance Findings

- `lib/db.ts` serializes only writes; reads are concurrent (good).
- Lead‑convert O(n) code scan (perf debt).
- Excel export caps rows at 5000 (vs 10000 config) — potential truncation/confusion.
- Dashboard queries are heavy (many counts) but use Promise.all + caching. BLOCKED for measurement.

## 18. Accessibility Findings

- Several `DialogContent` usages emit “Missing `Description` or `aria-describedby`” warnings (from shadcn dialog). Beta/alpha.
- Keyboard/focus/contrast/screen‑reader: not live‑tested (BLOCKED).
- `aria-label` present on desktop sidebar; theme script fine.

## 19. Docker/Deployment Findings

- Dockerfile multi‑stage, non‑root, healthcheck; compose with resource limits, no exposed DB port, Caddy TLS; Caddyfile has security headers + CSP + SPA `handle`/static caching.
- **Gaps:** no seed/first‑admin bootstrap (BUG‑003); `prisma/migrations_pg` directory uses a different migrations layout (a `migration_lock.toml` was not present in `migrations_pg`); Docker `npm ci` may fail to fetch Prisma engines offline (same egress risk as sandbox); healthcheck depends on a healthy DB.
- **BLOCKED:** actual `docker build`/`compose up` could not be exercised (no Docker + Prisma engine download blocked).

## 20. Missing Features

- No “first‑login admin bootstrap” (blocker).
- No server‑side session revocation store (tokens are stateless).
- No property status‑transition state machine (transitions appear free‑form).
- No CI/CD workflow file found (only `.github` present; no build/test pipeline configured).

## 21. Technical Debt

- Duplicated permission logic resolved; remaining: duplicated code‑generation in convert, leftover `console.error` debug lines, 111 Prisma‑type errors only resolvable after `prisma generate`, version/XSS/HSTS on pages, `.env.example` lacks full production example.

## 22. Blocked Tests

| Phase | Reason (BLOCKED) |
|---|---|
| Build (`next build`), Playwright E2E, Start prod (`standalone/server.js`) | Prisma client not generated (engine download blocked); `npm run build`/server boot fails at `new PrismaClient`. |
| All live DB flows (Phases 5,6,7,8,9,10,11,14,15,16,17,19,20,21,22,30,31,39) | Every `/api/*` returns 500 at module load (`@prisma/client did not initialize yet`); cannot exercise UI→API→DB→Response without the runtime. |
| Docker/Caddy runtime (26,27) | No Docker daemon + engine download blocked. |
| Browser/remote/performance/accessibility live (32–38) | No headless browser with working DB; only static/unit evidence. |

## 23. Regression Risks

- The token format change (5‑part) invalidates all pre‑existing sessions on upgrade; users must re‑login (acceptable for dev, note for prod rollout).
- `requirePermission` now blocks `mustChangePassword` users from data endpoints — ensure the forced‑change dialog can still call `/api/auth/change-password` (it does, via `getSessionUser`).
- Centralizing the permission matrix: no semantic change verified (62 keys identical between old copies; 275 tests pass).
- `/uploads` change (if applied) must keep the SPA file URLs working.

## 24. Recommended Fix Order

1. **P0/P1‑security:** Fix unauthenticated `/uploads` serving (SEC‑1) and attachments IDOR (SEC‑2).
2. **P1‑deployment:** Bootstrap first admin (env‑driven, forced password change) and remove committed default passwords (SEC‑3/BUG‑003).
3. **P2‑correctness:** Validate FK + money on deals (BUG‑004), add duplicate‑deal guard (BUG‑005), add duplicate‑customer guard on convert (BUG‑006), use the aggregate code generator.
4. **P2‑security:** Only rate‑limit on a real peer IP (BUG‑007); remove `SESSION_SECRET`/`DIVAR_API_KEY` from settings whitelist & unredacted cache (BUG‑008); strengthen upload MIME/extension validation (BUG‑009).
5. **P3:** export row‑limit consistency, remove debug `console.error`, add CSP/HSTS to pages (with nonce for the theme script), fix Dialog `aria-describedby`, load Vazirmatn via `next/font`.

---

# FINAL SCORE

| Category | Score | Notes |
|---|--:|---|
| Functionality | 10/20 | Broad features, but DB‑driven paths unverifiable (BLOCKED) + logic gaps (duplicates) |
| Backend/API | 9/15 | Good validation & RBAC; bad‑input 500s on deals; no FK checks there |
| Database | 6/10 | Strong schema (FKs/indexes/cascades); runtime integrity BLOCKED |
| Security | 5/15 | High: unauth file serving, IDOR, weak committed defaults, spoofable rate‑limit |
| Business Logic | 5/10 | Duplicate deals/customers; transitions unverified |
| Frontend/UI | 7/10 | Solid RTL SPA; a11y Dialog warnings; debug logs |
| UX | 3/5 | Good skeletons/toasts; states not live‑verified |
| Performance | 3/5 | Read concurrency good; O(n) convert; export limit mismatch |
| Accessibility | 3/5 | Dialog `aria-describedby` gaps; not live‑tested |
| Deployment/DevOps | 3/5 | Docker/Caddy present; no first‑admin bootstrap; offline engine risk |
| **TOTAL** | **54/100** | |

---

# RELEASE DECISION

**🔴 NOT READY FOR PRODUCTION**

Reasoning: There are **High‑severity broken‑access‑control / sensitive‑data‑exposure** issues (unauthenticated `/uploads` file serving, IDOR on attachments), a **deployment blocker** (a fresh install has no login and the only seed uses committed weak default passwords), and **data‑integrity / business‑logic** gaps (duplicate deals, duplicate customers on convert, missing FK validation → 500s). The runtime could not be fully exercised in this sandbox because the Prisma engine download is blocked, so live DB/UI flows remain BLOCKED until that is resolved in a proper environment (or via a local `prisma generate`).

Once the deployment bootstrap, the two High security items, and the duplicate/FK gaps are fixed — and after a successful `prisma generate` → `migrate` → `seed` → live E2E pass in a real environment — the project can be re‑evaluated for release.
