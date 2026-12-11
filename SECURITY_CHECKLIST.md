# Security Checklist — Living ASCII Portrait

Legend: `[x]` Completed · `[!]` Requires manual action · `[ ]` Pending · `[-]` Not applicable (no backend/database/auth in this architecture)

## 1. Architecture & Scope

- [x] Verified architecture is a 100% client-side static Vite + TypeScript SPA with zero backend, zero API endpoints, zero database, and zero login/session system.
- [x] Verified user photos remain in browser memory and never leave the device (Playwright same-origin network check passes).

## 2. Frontend Security

- [x] Eliminated `innerHTML` in `src/ui/exportDialog.ts` using safe `document.createElement` / `textContent` DOM helpers (`0` `innerHTML`/`eval` hits in `src/`).
- [x] Gated `window.__livingAscii` debug helper and URL query overrides (`?paused=1`, `?renderer=`) to `DEV` and loopback hosts (`127.0.0.1`, `localhost`, `[::1]`) in `src/main.ts`.
- [x] Verified `localStorage` usage (`src/app/settings.ts`, `src/ui/exportDialog.ts`) stores UI preferences only, wrapped in `try/catch` and strictly sanitized on read.
- [x] Verified production build (`dist/`) emits zero `.map` source maps and zero hardcoded API keys or secrets.

## 3. API & Backend Security

- [-] Server-side API input validation, rate limiting, CORS, SQL/NoSQL injection, SSRF, and IDOR checks (no backend or serverless functions exist).

## 4. Database & Cloud Storage Security

- [-] Supabase RLS, `service_role` protection, database functions/RPC permissions, and cloud storage bucket policies (no database or cloud storage exists).

## 5. Forms, Inputs & File Upload Security

- [x] Added magic-byte signature validation (`detectImageSignature`, `validateImageSignature`) in `src/image/loadImage.ts` for JPEG, PNG, GIF, WebP, and AVIF (rejecting disguised HTML/SVG/executables and HEIC/HEIF).
- [x] Added empty-file rejection, 25 MB size cap, 32 px minimum side, and post-decode limits (`16,384 px` max side, `100 MP` max pixels) against decompression bombs.
- [x] Verified transparent PNG compositing onto `#000000` before luminance extraction.

## 6. Security Headers & Browser Protection

- [x] Configured `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, and `Cross-Origin-Opener-Policy` in `vercel.json`.
- [x] Verified `vercel.json` CSP locally in Playwright (`tests/e2e/security.spec.ts`) with 0 CSP violations across rendering, theme previews, uploads, and GIF Web Worker export.
- [!] Verify live HTTPS response headers on the deployed `*.vercel.app` URL after pushing and redeploying.

## 7. Dependencies & Supply Chain

- [x] Audited dependency tree (`npm audit`: 0 vulnerabilities; `npm outdated` reviewed; exact dependency versions pinned in `package.json`).
- [x] Configured weekly Dependabot security & dependency update PRs in `.github/dependabot.yml`.

## 8. Git, GitHub & CI/CD Protection

- [x] Expanded `.gitignore` for `.env*`, private keys, logs, `.vercel/`, `coverage/`, and local database/backup files while preserving `package.json` and `package-lock.json`.
- [x] Added `.env.example` documenting that no secrets are needed and warning against secrets in `VITE_*` variables.
- [x] Scanned working tree and full `git log -p` history for exposed credentials (0 findings).
- [x] Added `.github/workflows/security.yml` with `permissions: { contents: read }`, Gitleaks secret scanning, `npm audit --audit-level=high`, lint, formatting, build, and unit tests.
- [!] Review and approve committing and pushing the security changes to `origin/main`.
- [!] Enable **Secret scanning**, **Push protection**, **Dependabot alerts**, and **main branch protection** in GitHub Repository Settings.
- [!] Replace placeholder `https://living-ascii.vercel.app/` canonical/OG URLs in `index.html`, `public/robots.txt`, and `public/sitemap.xml` once final production domain is set.
