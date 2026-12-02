# Darve frontend performance audit (Phase P0)

Date: 2026-12-02 · Branch: `design/founder` · Scope: **frontend audit only** (no code changes in this phase).

## How to read this document

This audit separates work into:

- **SAFE** — presentation / HTML / CSS / font loading / env-gating demo UI. Does **not** change API URLs, payloads, auth, payments, routes, or `vendor/contracts`.
- **DEEP** — needs Leonid / careful service review (polling, SSE, Query defaults, idempotency, route graph). **Out of scope** until you explicitly approve a deeper phase.

---

## 1. Stack summary

| Layer                 | Choice                                                                                 |
| --------------------- | -------------------------------------------------------------------------------------- |
| UI                    | React 19 + TypeScript                                                                  |
| Bundler               | Vite 8 (Rolldown options) + Tailwind 4 Vite plugin                                     |
| Router                | React Router 7 (browser/data router, lazy route modules)                               |
| Server state          | TanStack Query 5                                                                       |
| Local state           | React state / URL filters (no Redux/Zustand)                                           |
| Motion                | GSAP + Framer Motion (via `motion/` only) + Lenis on landing                           |
| Contracts             | Pinned `@darve/contracts` tarball under `vendor/contracts`                             |
| Entries               | `index.html` (app) · `overlay.html` (OBS, isolated) · staff via `vite.staff.config.ts` |
| Design preview        | `vite.design.config.ts` + `tools/design` (**not** product build)                       |
| Tests already present | Vitest, Playwright, architecture/contract CI gates                                     |

Architecture layers (`app` → `routes` → `features` → `services` / `entities`) are enforced by ESLint. Backend remains sole authority for permissions, money, and rules.

---

## 2. Production build — bundle sizes (gzip9 estimate)

Measured from local `dist/` after `npm run build` on this branch. Gzip = Node `zlib.gzip` level 9 (approx. CDN gzip; brotli usually a bit smaller).

### Entry HTML wiring

- App: `dist/index.html` → `main-*.js` + shared chunks
- Overlay: `dist/overlay.html` → `overlay-*.js` + shared chunks  
  Overlay is a **separate Vite input** (good). It still shares a large vendor chunk with the app.

### Approximate initial JS (modulepreload + entry)

| Surface                     | Approx. initial JS (gzip)             | Budget (plan) | Hit?                                                   |
| --------------------------- | ------------------------------------- | ------------- | ------------------------------------------------------ |
| Overlay entry               | **~136 KB**                           | ≤ 60 KB       | **No**                                                 |
| App shell (`main`)          | **~176 KB**                           | ≤ 250 KB      | Yes                                                    |
| Landing lazy chunk (`home`) | ~32 KB JS (+ GSAP ~27 KB when pulled) | ≤ 180 KB page | Likely OK for JS alone                                 |
| Contribution lazy chunk     | ~11 KB JS (+ CSS ~4 KB)               | ≤ 120 KB page | Likely OK for feature chunk; full page = shell + chunk |

### Largest modules (raw → gzip9)

| Asset                        | Raw     | Gzip9   | Notes                                                                                |
| ---------------------------- | ------- | ------- | ------------------------------------------------------------------------------------ |
| `darve-logo-*.png`           | ~801 KB | ~801 KB | **Uncompressed PNG** — huge transfer                                                 |
| Chunk named `latin-700-*.js` | ~439 KB | ~131 KB | Despite the name, contents are **React runtime** (shared vendor), not a font file    |
| `overlay-scene-*.js`         | ~552 KB | ~136 KB | Immersive/Three scene path (lazy for non-immersive hopefully; still heavy when used) |
| `collection-*.js`            | ~169 KB | ~54 KB  | Large creator collection feature                                                     |
| `main-*.js`                  | ~138 KB | ~46 KB  | App bootstrap                                                                        |
| `legal-*.js`                 | ~100 KB | ~33 KB  | Legal copy bundled as JS                                                             |
| `home-*.js`                  | ~93 KB  | ~32 KB  | Landing                                                                              |
| `gsap-*.js`                  | ~70 KB  | ~27 KB  | Motion                                                                               |

**Overlay budget reality:** ~131 KB of the ~136 KB “initial overlay JS” is the shared React vendor chunk. Hitting ≤ 60 KB gzip **without** replacing React or shipping a separate micro-runtime is **not a SAFE change** — mark as structural / DEEP.

### CSS

Total CSS in `dist/assets` ≈ **60 KB gzip**. Overlay CSS ≈ **8–9 KB gzip** (reasonable).

### Fonts shipped in `dist/assets`

~**268 KB** of woff/woff2 (Geist variable subsets + Syne 400/500/600/700 as both woff2 **and** woff). Overlay imports Geist + Geist Mono + **four Syne weights**.

---

## 3. Lighthouse (mobile, throttled)

**Not run in P0.** Running Lighthouse needs either a one-off CLI (`npx lighthouse`) or Chrome DevTools. No new dependency was installed (per your rule).

**When you approve:** measure Landing `/`, Contribution public page, Dashboard `/dashboard`, Overlay `/overlay/:id` with Slow 4G + mobile viewport. Record LCP / INP / CLS / transfer.

---

## 4. Polling & realtime inventory

### TanStack Query `refetchInterval` (feature layer)

| Location                                  | Interval                                     | Visibility / stop notes                                                     |
| ----------------------------------------- | -------------------------------------------- | --------------------------------------------------------------------------- |
| `collection/dashboard-collection.tsx`     | 1000 ms while round awaits update            | `refetchIntervalInBackground: false`; also gated by `isCollectionVisible()` |
| `collection/round.tsx`                    | 1000 ms same pattern                         | same                                                                        |
| `suggestion-review/review.tsx`            | 2000 ms while pending/queued/running         | `refetchIntervalInBackground: false`                                        |
| `suggestion-review/acceptance-status.tsx` | 1500–2000 ms bounded window                  | stops after `pollUntil`                                                     |
| `reporting/challenge.tsx`                 | 5000 ms while funding pending (≤ 24 updates) | stops after cap / error                                                     |
| `contributions/contribution.tsx`          | 5000 ms pending funding (≤ 24)               | same                                                                        |
| `contributions/receipt.tsx`               | 5000 ms until confirmed/classified           | **checks `visible`**                                                        |
| `contributions/stripe-embedded.tsx`       | 4000 ms while checking                       | time-bounded                                                                |

**SAFE later:** only UI copy like “Last updated…” using existing query timestamps.  
**DEEP:** changing intervals, jitter, backoff, or Query client defaults in `services/`.

### SSE / realtime (`services/` — do not touch in SAFE work)

| Owner                                             | Transport                         | Notes from code                                            |
| ------------------------------------------------- | --------------------------------- | ---------------------------------------------------------- |
| `services/realtime/overlay-subscription.ts`       | SSE (`Accept: text/event-stream`) | reconnect phases; 250 ms publish tick; visibility listener |
| `services/overlay/reader.ts`                      | wraps overlay scope               | **pauses when document hidden / OBS inactive**             |
| `services/realtime/analysis-live-subscription.ts` | SSE                               | collection analysis live                                   |
| `services/support/subscription.ts`                | SSE                               | creator support hints                                      |
| `services/staff-support/subscription.ts`          | SSE                               | staff desk                                                 |

No raw `WebSocket` usage found in `src/` (SSE-based).

---

## 5. Timers / animation loops (cleanup snapshot)

| Location                                    | Kind                             | Cleanup observed?                                |
| ------------------------------------------- | -------------------------------- | ------------------------------------------------ |
| `collection/use-display-clock.ts`           | `setInterval` 250 ms             | yes (unmount)                                    |
| `reporting/current-challenge.tsx`           | `setInterval` countdown          | yes                                              |
| `reporting/funding-close-time.tsx`          | `setInterval`                    | yes                                              |
| `contributions/challenge-summary.tsx`       | `setInterval` 250 ms             | yes                                              |
| `templates/templates.tsx`                   | `setInterval` 1 s                | yes                                              |
| `coins/coins.tsx`                           | `requestAnimationFrame` count-up | yes                                              |
| `landing/particle-field.tsx`                | rAF loop                         | pauses on `visibilitychange`; cleans up          |
| `motion/landing-scroll.ts`                  | rAF notify                       | yes                                              |
| `motion/overlay-scene.tsx`                  | rAF loop                         | resumes on visibility; removeListener on cleanup |
| `services/realtime/overlay-subscription.ts` | `setInterval` 250 ms publish     | cleared on terminate                             |
| `app/preview/showcase.tsx`                  | 1 s tick                         | **fixture only**                                 |

---

## 6. Fonts

| Surface                        | What loads                                                           |
| ------------------------------ | -------------------------------------------------------------------- |
| Design tokens / many routes    | Geist variable + Geist Mono + Syne 700 (`fonts.css` / route imports) |
| Overlay display                | Geist + Geist Mono + Syne **400/500/600/700**                        |
| Landing / wizard / legal       | Same Geist stack + Syne 700                                          |
| `overlay.html` source          | Still **`<link rel="preload" href="/fonts/inter-latin.woff2">`**     |
| `tests/fixtures/showcase.html` | Same Inter preload (**fixture only**)                                |

**Important:** Overlay CSS uses **Geist / Syne**, not Inter. The Inter preload on `overlay.html` looks **dead** for rendering, but `public/fonts/inter-latin.woff2` is still listed in **overlay template custody** (`tools/template-assets.mjs`). Removing the _file_ is DEEP/custody; removing the unused _preload link_ is SAFE HTML.

`font-display`: comes from `@fontsource*` CSS (typically `swap`). Overlay does not use `optional` yet.

---

## 7. Design states / demo controls vs production

| Item                                               | Production?                                                                                                                                                                                                                                   |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Design state switcher (`tools/design/switcher.ts`) | **No** — only design Vite server injects `/__design/*`                                                                                                                                                                                        |
| `npm run dev:design`                               | Separate config; product `vite.config.ts` rejects `mode === 'design'`                                                                                                                                                                         |
| “Collect +40 demo coins”                           | **Risk** — `features/coins/coins.tsx` always passes `onCollect` that mutates local `balance-store`. Looks like a **design-lane control left wired for all builds**. **SAFE fix:** gate with design/dev flag so production never shows/runs it |

Console sweep across every Design state was **not** automated in P0 (would need long browser pass on `:5178`). Recommend a focused pass in the first SAFE implementation phase.

---

## 8. Top 10 risks (ranked)

1. **Overlay initial JS ≫ 60 KB budget** because React shared vendor (~131 KB gzip) loads with overlay — structural.
2. **OBS overlay must stay light for hours** — immersive `overlay-scene` (~136 KB gzip) + `backdrop-filter` blur in immersive CSS can tax GPU while gaming.
3. **Dead Inter preload on overlay** — extra font fetch on stream PCs for a font the overlay CSS does not use.
4. **Landing hero PNG ~801 KB** — dominates transfer; hurts LCP on marketing.
5. **Overlay loads four Syne weights** — likely more than above-the-fold needs.
6. **Syne ships woff + woff2** — duplicate weight downloads on browsers that only need woff2.
7. **Collection polls every 1s** while active — fine for one creator; many concurrent creators = server load (**DEEP** to change).
8. **Demo +40 coins control** may ship in production UI if not env-gated.
9. **Contribution money page** still shares app shell weight; payment SDKs need lazy confirmation in a later phase (**mostly DEEP**).
10. **No Lighthouse baseline yet** — cannot claim LCP/INP/CLS numbers until measured.

---

## 9. SAFE next work (recommended order after you say go)

Only these are approved for the “don’t touch deep frontend/backend” path:

1. **Remove unused Inter preload** from `overlay.html` (keep `public/fonts/inter-latin.woff2` for custody for now).
2. **Env-gate “Collect +40 demo coins”** so it never appears outside design/dev.
3. **Font trim (presentation only):** stop importing unused Syne weights on overlay if visual check passes; prefer woff2-only where `@fontsource` allows.
4. **Compress / replace huge `darve-logo` PNG** used as favicon/brand (modern format or smaller PNG) without changing routes/API.
5. **Optional overlay CSS:** reduce or static-ize expensive `backdrop-filter` on immersive if it doesn’t change the approved look much.
6. **Eyeball Design states** for console errors (report only; fix only if SAFE).

Explicitly **skipped** until you approve DEEP work: Query/SSE changes, polling jitter/backoff, idempotency keys, route splitting surgery beyond what already exists, new dependencies, Sentry, soak harness that talks to APIs differently.

---

## 10. Files / systems **not** modified in P0

No application code, contracts, services, or backend files were changed. This file is the only P0 deliverable.
