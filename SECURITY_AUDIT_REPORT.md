# Security Audit Report — Living ASCII Portrait

**Date:** 11 December 2026  
**Scope:** Complete application, client-side processing pipeline, dependencies, HTTP headers, deployment config, Git history, and GitHub repository protections.

---

## 1. Executive Security Summary

Living ASCII Portrait is a **100% client-side static web application** (Vite + TypeScript) deployed on Vercel. It has **no backend server, no API endpoints, no database, no object storage service, and no authentication or user accounts**. User photos are decoded, rendered, and exported strictly inside the visitor's browser and never leave the device.

The initial audit found **no Critical or High vulnerabilities** and **no exposed secrets** in the working tree or Git history. It identified **2 Medium** gaps (missing browser security headers such as CSP/HSTS/clickjacking protection in `vercel.json`, and missing CI/CD secret & dependency scanning workflows) and **4 Low** hardening opportunities (production exposure of `window.__livingAscii` debug hooks and URL query overrides, file-upload validation relying on extension/MIME without magic-byte signature or pixel-dimension limits, one static `innerHTML` block in `src/ui/exportDialog.ts`, and a minimal `.gitignore`).

All code and repository-level fixes were implemented and verified with unit tests (`31/31` passing), ESLint, Prettier, production build (`vite build`), `npm audit` (`0 vulnerabilities`), and Playwright end-to-end tests (`8/8` passing, including live CSP enforcement).

---

## 2. Project Architecture Reviewed

| Layer                        | Technology / Files                                                         | Notes                                                                                    |
| ---------------------------- | -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| **Frontend SPA**             | Vite 8.4.2, TypeScript 6.0.3 (`index.html`, `src/`)                        | No UI framework; Canvas 2D (`src/render/canvas2d.ts`) and WebGL2 (`src/render/webgl.ts`) |
| **Client Media & Export**    | WebCodecs + `mediabunny@1.66.6`, `gifenc@1.0.3` Web Worker (`src/export/`) | Lazy-loaded; all frames processed locally in memory                                      |
| **Client Storage**           | `window.localStorage` (`src/app/settings.ts`, `src/ui/exportDialog.ts`)    | Stores non-sensitive UI preferences only; never stores photos                            |
| **Backend / APIs**           | None                                                                       | Static site (`dist/`). Zero serverless functions or API routes                           |
| **Database / Cloud Storage** | None                                                                       | No Supabase, SQL/NoSQL database, or S3/R2 buckets                                        |
| **Authentication**           | None                                                                       | Public-facing anonymous tool by design                                                   |
| **Hosting**                  | Vercel (`vercel.json`)                                                     | Static build (`npm run build` → `dist/`)                                                 |
| **Reference & CLI**          | `reference/` (read-only), `ascii_motion.py` (local terminal script)        | Not bundled into `dist/` or served by the web app                                        |

---

## 3. Vulnerabilities & Hardening Findings

| ID         | Finding                                                                                                                                       | Severity          | Affected Files / Config                                    | Status                                                               |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- | ---------------------------------------------------------- | -------------------------------------------------------------------- |
| **SEC-01** | Missing CSP, HSTS, clickjacking (`X-Frame-Options` / `frame-ancestors`), `Permissions-Policy`, and `Cross-Origin-Opener-Policy` headers       | **Medium**        | `vercel.json`                                              | **Fixed**                                                            |
| **SEC-02** | Missing CI/CD automated secret scanning, dependency vulnerability gate, and Dependabot alerts/PRs                                             | **Medium**        | `.github/workflows/security.yml`, `.github/dependabot.yml` | **Fixed (local files added; needs push)**                            |
| **SEC-03** | File upload validation trusted browser MIME/extension without inspecting magic bytes or enforcing post-decode pixel-dimension limits          | **Low**           | `src/image/loadImage.ts`                                   | **Fixed**                                                            |
| **SEC-04** | Debug/test helper (`window.__livingAscii`) and `?paused=1` / `?renderer=` overrides exposed unconditionally in production                     | **Low**           | `src/main.ts`                                              | **Fixed**                                                            |
| **SEC-05** | Static `innerHTML` markup assignment used to construct the export dialog                                                                      | **Low**           | `src/ui/exportDialog.ts`                                   | **Fixed**                                                            |
| **SEC-06** | Minimal `.gitignore` lacked rules for `.env*`, private keys (`*.pem`, `*.key`, `*.p12`, `*.pfx`), local DB dumps, `.vercel/`, and `coverage/` | **Low**           | `.gitignore`, `.env.example`                               | **Fixed**                                                            |
| **SEC-07** | Standalone local Python script `ascii_motion.py` interpolates `image_path` into a PowerShell command string                                   | **Informational** | `ascii_motion.py`                                          | **Documented (not part of web app; left untouched per build rules)** |
| **SEC-08** | Outdated non-vulnerable packages (`mediabunny` 1.66.6 → 1.66.7, `@playwright/test` 1.65.2 → 1.66.0, `typescript` 6.0.3 intentionally pinned)  | **Informational** | `package.json`                                             | **Documented (`npm audit` = 0 vulnerabilities)**                     |

---

## 4. Root Cause & Fixes Implemented

### SEC-01 — Missing HTTP Security Headers (`vercel.json`)

- **Root Cause:** `vercel.json` initially configured only `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer`.
- **Fix Implemented:** Added strict production headers to `vercel.json`:
  - `Content-Security-Policy`: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; worker-src 'self' blob:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests`
  - `Strict-Transport-Security`: `max-age=31536000; includeSubDomains`
  - `X-Frame-Options`: `DENY`
  - `Permissions-Policy`: `camera=(), microphone=(), geolocation=(), payment=(), usb=()`
  - `Cross-Origin-Opener-Policy`: `same-origin`

### SEC-02 — Missing Automated Secret & Dependency Scanning (`.github/`)

- **Root Cause:** No GitHub Actions workflow or Dependabot configuration existed to catch leaked secrets or vulnerable dependencies before merge/deploy.
- **Fix Implemented:** Added `.github/workflows/security.yml` (least-privilege `contents: read`, sensitive-file guard, Gitleaks secret scan, `npm audit --audit-level=high`, ESLint, Prettier, `tsc --noEmit && vite build`, `vitest run`) and `.github/dependabot.yml` (weekly `npm` and `github-actions` updates).

### SEC-03 — Upload Magic-Byte & Decompression-Bomb Protection (`src/image/loadImage.ts`)

- **Root Cause:** `validateImageFile` relied on `file.type` and filename extension (`ALLOWED_TYPES` / `ALLOWED_EXTENSIONS`), allowing disguised files (e.g. HTML or executables renamed `.jpg`) to reach image decoding, and imposed no post-decode pixel/side cap against decompression bombs.
- **Fix Implemented:**
  - Rejected empty (`<= 0` byte) files in `validateImageFile`.
  - Added `detectImageSignature` and `validateImageSignature` reading the first 16 bytes of the uploaded `Blob` to verify genuine JPEG, PNG, GIF87a/89a, WebP (`RIFF....WEBP`), or AVIF (`ftypavif`/`avis`) headers, while catching disguised HEIC/HEIF (`ftypheic`/`mif1`/etc.) with clear guidance.
  - Added `MAX_IMAGE_SIDE = 16_384` and `MAX_IMAGE_PIXELS = 100_000_000` checks immediately after `createImageBitmap`, closing oversized bitmaps immediately.

### SEC-04 — Production Debug Hook & URL Parameter Gating (`src/main.ts`)

- **Root Cause:** `window.__livingAscii` (including `simulateContextLoss()` and `renderAt()`) and `?paused=1` / `?renderer=` overrides ran on all hostnames.
- **Fix Implemented:** Gated URL overrides and `window.__livingAscii` behind `import.meta.env.DEV || isLoopbackHost` (`127.0.0.1`, `localhost`, `[::1]`).

### SEC-05 — Elimination of `innerHTML` (`src/ui/exportDialog.ts`)

- **Root Cause:** `ExportDialogController.buildDialog()` assembled modal markup using `dlg.innerHTML = ...`. Although static, `innerHTML` is a risky pattern if future edits introduce interpolations.
- **Fix Implemented:** Rebuilt the dialog using explicit `document.createElement` / `textContent` DOM helpers (`el`, `makeSelectRow`). Static scanning now finds **0** `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, or `new Function` occurrences across `src/`.

### SEC-06 — `.gitignore` & `.env.example`

- **Root Cause:** `.gitignore` covered only 6 paths and omitted standard secret/environment/key/dump patterns.
- **Fix Implemented:** Expanded `.gitignore` (preserving `package.json`, `package-lock.json`, `src/`, `public/`, `reference/`) and added `.env.example` with placeholders and a warning that `VITE_*` variables are public in browser bundles.

---

## 5. Security Tests Performed

| Check                               | Scope & Method                                                                                                                                        | Outcome                                                                                                                                                                                                     |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Dependency Vulnerability Audit**  | `npm audit` against npm registry                                                                                                                      | **0 vulnerabilities** (`found 0 vulnerabilities`)                                                                                                                                                           |
| **Static Sink & Secret Scan**       | `Select-String` across `src/`, `tests/`, `public/`, `reference/`, `index.html`, `vercel.json`, `vite.config.ts`, `ascii_motion.py`, plus `git log -p` | **0 secrets**; **0** `innerHTML` / `eval` / dangerous DOM sinks in `src/`                                                                                                                                   |
| **Source Map Exposure Check**       | Inspected `dist/` after `vite build`                                                                                                                  | **0** `.map` files emitted                                                                                                                                                                                  |
| **Unit Security Tests**             | `npm test` (`tests/security.test.ts` + 5 existing suites)                                                                                             | **6 files, 31/31 tests passed** (magic bytes, HTML/SVG spoofing rejection, HEIC signature rejection, empty/oversized checks)                                                                                |
| **CSP & Spoofed Upload E2E**        | `npm run test:e2e` (`tests/e2e/security.spec.ts` + 7 existing E2E specs)                                                                              | **8/8 passed** — injected full `vercel.json` headers into `vite preview`; verified 0 CSP violations, 0 console errors, spoofed `evil.jpg` rejected, and GIF Web Worker runs under `worker-src 'self' blob:` |
| **Same-Origin Isolation E2E**       | `tests/e2e/productShell.spec.ts`                                                                                                                      | Verified **0** external network requests during photo upload and rendering                                                                                                                                  |
| **Lint, Format & Production Build** | `npm run lint`, `npm run format:check`, `npm run build`                                                                                               | Passed with 0 errors                                                                                                                                                                                        |

---

## 6. Remaining Vulnerabilities & Tests Not Performed

- **Live Vercel Production Headers:** Tested `vercel.json` CSP/security headers locally via Playwright route injection on `vite preview`; live HTTPS headers (including `Strict-Transport-Security` and `upgrade-insecure-requests`) must be verified against the deployed `https://...vercel.app` domain after pushing and deploying.
- **Cross-Browser / Mobile Devices:** Automated Playwright QA verified Chromium 159 (desktop and `390×844` mobile emulation). Physical Safari (macOS/iOS), Firefox, and Android Chrome were not run locally.
- **Local CLI Script (`ascii_motion.py`):** Left unmodified per repository build rules; intended only for trusted local terminal usage, not web hosting.

---

## 7. Git & GitHub Security Audit

1. **Repository Security Status:** Clean working tree changes pending user approval to commit and push (`main` tracking `https://github.com/Aniket4477/Photocodemotion.git`, Private).
2. **Sensitive Files Detected:** None. Zero `.env*`, `.pem`, `.key`, `.sqlite`, or database dump files exist or are tracked.
3. **Secret Scanning Results:** Scanned all tracked files and full `git log -p` commit history (`12a2036` → `38a9d6d`) for private keys, cloud keys, tokens, and credentials — **0 matches**.
4. **Git History Findings:** Clean 7-commit history; no secrets were ever committed, so no history rewrite is needed.
5. **`.gitignore` Improvements:** Added rules for `.env`, `.env.*` (`!.env.example`), `*.log`, `coverage/`, `.cache/`, `.turbo/`, `.vercel/`, `*.sqlite*`, `*.db`, `*.bak`, `*.dump`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `.vscode/`, and `.idea/`.
6. **GitHub Settings Reviewed:** Cannot inspect or modify private GitHub repository settings directly via CLI (`gh` is not installed); manual checklist provided below.
7. **CI/CD Security Findings:** Added `.github/workflows/security.yml` (`permissions: { contents: read }`, Gitleaks, `npm audit --audit-level=high`, lint, format check, build, unit tests) and `.github/dependabot.yml`.
8. **Fixes Implemented:** `.gitignore`, `.env.example`, `.github/workflows/security.yml`, `.github/dependabot.yml`.
9. **Remaining Risks:** Until pushed, the GitHub remote does not yet have the CI workflow, Dependabot config, or hardened `vercel.json`.
10. **Manual Actions Requiring Approval / Owner Action:**
    - Approve committing and pushing these security updates to `origin/main` (triggering Vercel redeploy).
    - In GitHub **Settings → Code security and analysis**: enable **Secret scanning**, **Push protection**, **Dependabot alerts**, and **Dependabot security updates**.
    - In GitHub **Settings → Branches**: add branch protection on `main` (block force pushes, require the `Security & Quality Gate` status check before merging if collaborating).
    - In Vercel **Project Settings**: verify no sensitive secrets are added with a `VITE_` prefix, and update the canonical/OG URLs in `index.html`, `public/robots.txt`, and `public/sitemap.xml` once your final domain is chosen.
