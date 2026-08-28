import type { NextConfig } from "next";

// ── FIX (BUG-013) + P3: page security headers ──
// Modern browsers honor CSP `frame-ancestors` over the older X-Frame-Options
// header, so we set both consistently. Allowing framing is necessary for the
// live preview iframe and for legitimate embedding (SSO/portal).
function getFrameAncestors(): string {
  const overrides = (process.env.CSP_FRAME_ANCESTORS || "").trim();
  if (overrides) return overrides;
  // Dev/preview must be embeddable; production stays same-origin-only by default.
  return process.env.NODE_ENV === "production" ? "'self'" : "*";
}

function getXFrameOptions(): string {
  const override = (process.env.CSP_FRAME_ANCESTORS || "").trim();
  // If a cross-origin allowlist is configured, X-Frame-Options cannot express it
  // (it only supports DENY/SAMEORIGIN), so rely on CSP frame-ancestors alone.
  if (override) return "";
  return process.env.NODE_ENV === "production" ? "SAMEORIGIN" : "";
}

// Page-level security headers (pages pass through the proxy's early NextResponse.next(),
// so this static config is the actual source of page headers). The CSP emitted here
// intentionally contains ONLY `frame-ancestors` (no `default-src`/`script-src`):
// setting `default-src 'self'` here would block the inline theme <script> in
// layout.tsx and Next's own inline hydration scripts, because next.config headers
// cannot carry a per-request nonce. The API routes get their full CSP from the proxy.
function buildFrameHeaders(): { key: string; value: string }[] {
  const headers: { key: string; value: string }[] = [];
  const xfo = getXFrameOptions();
  if (xfo) headers.push({ key: 'X-Frame-Options', value: xfo });
  headers.push({ key: 'Content-Security-Policy', value: `frame-ancestors ${getFrameAncestors()}` });
  // ── FIX (P3): HSTS on pages in production (proxy already does this for API routes,
  //   but pages pass through to the static headers below). HSTS is HTTPS-only, so it
  //   is set only when NODE_ENV=production.
  if (process.env.NODE_ENV === 'production') {
    headers.push({ key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains; preload' });
  }
  return headers;
}

// NOTE: dev/build scripts (package.json) run Next with `--webpack` because Turbopack
// (the Next 16 default) deterministically corrupts the generated CSS for Tailwind v4.1
// `data-[state=...]:fade-in-0/fade-out-0` arbitrary variants on this machine (NUL bytes
// in the emitted selector -> "Parsing CSS source code failed" -> every page 500s).
// Standalone PostCSS produces clean output, so webpack is the safe path. Keep --webpack!
const nextConfig: NextConfig = {
  output: "standalone",

  /* ── Dev-origin protection (Next 16) ──
     Allow local loopback origins in dev, otherwise Next blocks the webpack-HMR
     socket and font requests for clients that report a cross-origin Origin
     (e.g. a proxied preview webview), leaving the SPA unhydrated. Dev-only. */
  allowedDevOrigins: ["localhost", "127.0.0.1"],

  /* ── TypeScript ── */
  typescript: {
    ignoreBuildErrors: false,
  },

  /* ── React ── */
  // ── A3 FIX: Enable React strict mode for better development warnings ──
  reactStrictMode: true,

  /* ── SPA Fallback — all non-API, non-static routes return the same HTML shell ──
     Note: Removed fallback rewrite to prevent interference with API routes.
     The SPA is a single-page app that loads on /, and the client-side router
     handles navigation. API routes are handled by their own route handlers. */

  /* ── Uploads — serve files from the stable UPLOADS_DIR (outside the build) ──
     Uploaded files are stored in <repo>/data/uploads (or $UPLOADS_DIR) instead of
     public/uploads, so rebuilds never wipe them. The DB keeps the old
     /uploads/<name> URLs, so this rewrite maps them to the streaming route. */
  rewrites: async () => [
    {
      source: '/uploads/:path*',
      destination: '/api/uploads/:path*',
    },
  ],

  /* ── Security headers — now handled by middleware.ts (Edge Runtime) ──
     CSP, CORS, CSRF, and other security headers are set in middleware
     to ensure they apply consistently to all API routes with proper
     Edge Runtime compatibility. The next.config.ts headers() function
     is kept as a fallback for non-API routes only. */
  headers: async () => [
    {
      source: '/(.*)',
      headers: [
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        // ── FIX (BUG-013): X-Frame-Options: DENY broke iframe embedding, which
        //   blocked the live preview and any SSO/portal that embeds the CRM.
        //   Keep the site clickjacking-safe but allow legitimate embedding:
        //   - Production (default): SAMEORIGIN — only this site may frame it.
        //   - Dev (default):        allow framing so the live preview works.
        //   Override with CSP_FRAME_ANCESTORS (space-separated origins), e.g.
        //   'https://app.crm.example.com https://admin.example.com'.
        // An empty value means "omit" — build the array without invalid empty headers.
        ...buildFrameHeaders(),
        { key: 'X-XSS-Protection', value: '0' },
        { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
      ],
    },
  ],

  /* ── Package Import Optimization ──
     Enables tree-shaking for barrel-import packages.
     Instead of bundling the entire package, Next.js only
     includes the specific exports actually used. */
  experimental: {
    optimizePackageImports: [
      'framer-motion',     // ~30KB gzip — used in 29 files
      'lucide-react',      // tree-shakeable icons — used in many files
      'recharts',          // ~70KB gzip — used in dashboard
      'date-fns',          // date utility — used across app
      '@radix-ui/react-dialog',
      '@radix-ui/react-dropdown-menu',
      '@radix-ui/react-popover',
      '@radix-ui/react-select',
      '@radix-ui/react-tabs',
      '@radix-ui/react-accordion',
    ],
  },
};

export default nextConfig;
