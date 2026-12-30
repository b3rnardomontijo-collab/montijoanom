# montijoanom

An independent, evidence-tagged reconstruction of the Incogni product surface: a public marketing site, an interactive protection dashboard, and an account-based removal workspace, built with Astro, TypeScript, and Tailwind CSS v4.

- Public site: `/`
- Demo dashboard: `/dashboard` (sample data, no account)
- Removal workspace: `/account` (real account; runs as a Cloudflare Worker + D1 on Freecode/Wrangler, or as a Vercel Function + PostgreSQL on Vercel — same API code)
- Static demo deploy: https://montijoanom.vercel.app/

Not affiliated with Incogni, Surfshark, or DeleteMe. Figures are a December 2026 snapshot and change over time.

### What the removal workspace is — and is not

`/account` lets a person create an account, list the details brokers might hold about them (name, email, phone, username, city/region), build a plan with one request per broker in the 24-broker registry, prepare a deletion letter for each broker, and record what happened after they send it.

- **It does not send anything to brokers.** There is no mail server and no automated submission. The workspace prepares letters and tracks what the account holder reports.
- **Statuses are recorded by the user, not verified.** "Sent", "Confirmed removed", "No listing found" and "Needs attention" are the user's own notes.
- **It cannot sign in to or delete accounts on other services** (Google, Instagram, shops…) and cannot force a broker to delete anything. Broker deletion takes time and depends on each broker.
- Passwords for other services are never requested or stored; the only password kept is the workspace's own, as a PBKDF2-SHA256 hash.

## Stack

- Astro 5 with `output: 'static'`, TypeScript in strict mode, Tailwind CSS v4 through `@tailwindcss/vite`.
- Design tokens live in `src/styles/tokens.css` and are mapped into Tailwind with `@theme inline` in `src/styles/global.css`; shared component classes sit in Tailwind's `components` layer so utilities can override them.
- Interactivity is small vanilla TypeScript modules in `src/scripts/`. No UI framework, no animation library, no external fonts or scripts.
- Content lives in `src/data/*.json` and is read through `src/lib/adapters.ts`.
- The account API is one runtime-neutral module, `src/server/api.ts`, with two thin adapters:
  - **Cloudflare Worker + D1** (Freecode preview/Publish, Wrangler): `src/worker.ts` (`main` in `wrangler.jsonc`) sends `/api/*` to `handleApi()` through `src/server/d1.ts` (D1 binding `DB`); every other request is served from the static build in `dist/` through the `ASSETS` binding.
  - **Vercel Function + PostgreSQL**: `src/server/vercel-endpoint.ts` is compiled as a Vercel Function at `/api/[...path]` (Astro endpoint, `prerender = false`) and talks to Postgres through `src/server/postgres.ts` (`pg`), using `DATABASE_URL`. The `@astrojs/vercel` adapter is only enabled when Vercel builds the project (`VERCEL` env var).
  - Tables are created on first use in both databases; there is no migration step. The Worker path needs no secrets; Vercel needs only `DATABASE_URL`.

## Requirements

Node.js 20 or newer and npm.

## Commands

| Command | What it does |
|:--|:--|
| `npm install` | Install dependencies |
| `npm run dev` | Start the dev server at `http://localhost:4321` |
| `npm run build` | Build the static site into `dist/` |
| `npm run preview` | Serve the built `dist/` locally |
| `npm run check` | Run Astro and TypeScript diagnostics |

## Project structure

```
.
├── astro.config.mjs          # Static build, site URL, Tailwind plugin; Vercel adapter + /api function only when VERCEL is set
├── vercel.json               # Vercel: framework astro, build `npm run build`, security headers
├── wrangler.jsonc            # Worker entry, assets binding (./dist), D1 binding DB
├── public/
│   └── favicon.svg
└── src/
    ├── worker.ts             # Cloudflare Worker entry: /api/* → shared API (D1), everything else → ASSETS
    ├── server/
    │   ├── api.ts            # Shared /api/* router: accounts, sessions, identifiers, plan, requests, delete (dialect-neutral SQL)
    │   ├── d1.ts             # ApiDb adapter for Cloudflare D1
    │   ├── postgres.ts       # ApiDb adapter for PostgreSQL (pg Pool, ? → $n, transactional batch)
    │   └── vercel-endpoint.ts# Vercel Function entry (Astro endpoint) reading DATABASE_URL
    ├── config/
    │   ├── site.ts           # Brand, nav, footer copy, evidence legend, canonical URL
    │   └── sources.ts        # Public sources linked in the footer
    ├── data/                 # metrics, workflow, brokers, comparison, limitations, pricing, faq, architecture
    ├── layouts/
    │   └── BaseLayout.astro  # <head>, meta, skip link, toast region, shared scripts
    ├── lib/
    │   ├── adapters.ts       # The only data access layer (swap JSON for an API here)
    │   ├── types.ts          # Shared data contracts
    │   ├── labels.ts         # Status/category/coverage/evidence label maps
    │   ├── format.ts         # Currency and date formatting
    │   ├── validation.ts     # Custom removal validation (used by the drawer)
    │   └── removal-prompt.ts # All wording sent on the user's behalf: request subject, email body, AI prompt
    ├── pages/
    │   ├── index.astro       # Marketing site
    │   ├── account.astro     # Removal workspace: sign up / in, identifiers, plan, tracker (noindex)
    │   └── dashboard.astro   # Interactive dashboard (noindex)
    ├── components/           # SiteHeader, Hero, TrustStrip, OperatingTimeline, ComparisonCards,
    │                         # PricingSection, LimitsSection, FaqAccordion, Footer, DashboardHeader,
    │                         # MetricsGrid, MetricCard, RequestTracker, ModalDrawer, ArchitectureDiagram…
    ├── scripts/
    │   ├── reveal.ts         # Scroll reveal, stagger, progress fills, timeline rail, accordions, toast bus
    │   ├── header.ts         # Sticky header state, mobile menu, scroll-spy
    │   ├── pricing.ts        # Monthly / annual billing toggle
    │   ├── tracker.ts        # Tracker: filter, search, sort, rows, drawer, demo toggles
    │   └── account.ts        # /account client: auth, identifiers, plan, letters, status updates, delete
    └── styles/
        ├── tokens.css        # Color, type, space, radius, shadow, motion tokens
        └── global.css        # Tailwind import, theme mapping, base + component classes
```

## Routes

| Route | Source | Contents |
|:--|:--|:--|
| `/` | `src/pages/index.astro` | Header, hero with dashboard preview, trust strip, how-it-works timeline, Incogni vs DeleteMe cards and matrix, pricing with monthly/annual toggle, limitations, FAQ, closing CTA, sources |
| `/dashboard` | `src/pages/dashboard.astro` | Four hero metric cards, 6-step operating timeline, broker & request tracker, preferences and demo toggles, five-layer architecture diagram, limitations |
| `/account` | `src/pages/account.astro` + `src/scripts/account.ts` | Sign up / sign in, identifier list, removal plan (one request per registry broker), per-broker letters, user-recorded request statuses, filters and summary, account deletion |
| `/api/*` | `src/server/api.ts` (via `src/worker.ts` + D1, or `src/server/vercel-endpoint.ts` + Postgres on Vercel) | Account JSON API (see below) |

`/dashboard` and `/account` carry `<meta name="robots" content="noindex">`.

## How the interactive parts work

- Every page loads `reveal.ts` and `header.ts` through `BaseLayout.astro`. The pricing toggle loads only on `/`; `tracker.ts` loads only on `/dashboard` (imported from `RequestTracker.astro`); `account.ts` loads only on `/account`.
- **Pricing**: `pricing.ts` reads monthly, yearly, and intro prices from `data-*` attributes rendered out of `src/data/pricing.json` and swaps the card copy when the billing toggle changes.
- **Tracker**: `tracker.ts` owns filter pills (with live counts), search, sort, expandable rows, the empty state, the loading-skeleton demo, compact rows, notification toasts, and the custom removal drawer. Rows are rebuilt with DOM APIs and `textContent`, never `innerHTML` for user data.
- **Custom removal drawer**: validated client-side with `validateCustomRemoval` (`src/lib/validation.ts`), turned into a record with `createCustomRemoval` (`src/lib/adapters.ts`), prepended to the table, and persisted in `sessionStorage` under the key `montijoanom.customRequests`.
- The marketing site and the demo dashboard have no backend. Nothing typed into the dashboard leaves the browser; clearing the session or closing the tab resets custom requests. Only `/account` talks to a server (below).

## Account workspace (shared API, D1 or Postgres)

`src/server/api.ts` holds the whole API as `handleApi(request, db)` and does not know which database it runs on. `src/worker.ts` passes a D1 adapter (`src/server/d1.ts`) and serves everything else from the static `ASSETS` binding; on Vercel, `src/server/vercel-endpoint.ts` passes a Postgres adapter (`src/server/postgres.ts`) and reads `DATABASE_URL` (or `POSTGRES_URL`). Tables are created lazily on the first API call (`ensureSchema`). If no database URL is set on Vercel, `/api/*` answers 503 `Accounts are not connected to a database yet…` and `/api/health` returns `{ "ok": false, "db": false, "reason": "…" }` explaining which part is missing.

| Route | Method | Purpose |
|:--|:--|:--|
| `/api/health` | GET | Liveness + database probe |
| `/api/auth/register` | POST | Create account (email + password ≥ 8 chars), set session cookie, return workspace |
| `/api/auth/login` | POST | Sign in, set session cookie, return workspace |
| `/api/auth/logout` | POST | Delete session, clear cookie |
| `/api/workspace` | GET | Current user, identifiers, requests, summary counts, registry size |
| `/api/identifiers` | POST | Add an identifier (`name`, `email`, `phone`, `username`, `location`) |
| `/api/identifiers/:id` | DELETE | Remove an identifier |
| `/api/plan` | POST | Create one `to_send` request per registry broker (idempotent, one atomic batch) |
| `/api/requests/:id` | PATCH | Record a status (`to_send`, `sent`, `confirmed`, `not_found`, `needs_attention`) and optional note |
| `/api/account` | DELETE | Delete the account, identifiers, requests and sessions after re-entering the password |

- **Data model:** `users`, `sessions` (SHA-256 hash of a 32-byte random token, 30-day `HttpOnly; Secure; SameSite=Lax` cookie `mj_session`), `identifiers` (limits: 4 names, 6 emails, 4 phones, 8 usernames, 4 locations; unique per user and type, case-insensitive), `removal_requests` (one per user + broker, unique).
- **Passwords:** PBKDF2-SHA256 with a 16-byte salt and 100,000 iterations (Cloudflare's WebCrypto cap), stored as `pbkdf2-sha256$<iters>$<salt>$<hash>` and compared in constant time.
- **Hardening:** same-origin check on non-GET requests, 32 KB JSON body cap, in-memory login throttle (8 failures per 10 minutes per IP + email), generic sign-in errors, `Cache-Control: no-store` on API responses.
- **Client:** `src/scripts/account.ts` builds every dynamic node with DOM APIs and `textContent`. Letters are composed from the user's identifiers and today's date; copies use the Clipboard API with a manual-copy fallback toast.
- **Wording to edit:** `src/lib/removal-prompt.ts` holds every word sent on the user's behalf — `REQUEST_SUBJECT`, `letterBodyLines()` (the email each broker receives), `buildRequestEmail()` and `buildAiPrompt()` (the step 3 prompt for the user's preferred AI assistant). It is plain strings with no DOM or network access; `account.ts` only calls it. The prompt's sender is set by `sendingName()` and `sendingAddress()`: the first full name and the first email the user added in step 1 (sender name + From address), each with a fallback line telling the assistant to ask the user when that identifier is missing.
- **Scope limits shown in the UI:** the page states that nothing is sent to brokers automatically, that statuses are user-recorded and unverified, and that the workspace cannot sign in to or delete accounts on other services.

## Data and evidence model

- Each file in `src/data/` carries a `meta` block (`asOf`, `source`, and notes). Every record that makes a factual claim has an `evidenceStatus` of `verified`, `company_claim`, or `inferred`, plus an `asOf` date where relevant.
- `src/lib/adapters.ts` is the single entry point for reading data, so the JSON files can later be replaced by an API without touching components.
- `src/data/brokers.json` uses real public data-broker names with simulated demo statuses (`meta.demoState: true`); these do not describe any real person's case.
- `src/data/architecture.json` is a logical model only. No private APIs, endpoints, or internal infrastructure are described.
- Brand copy, navigation, footer text, and the canonical domain live in `src/config/site.ts`.

## Motion

All durations and easings come from tokens in `src/styles/tokens.css`:

| Token | Value | Used for |
|:--|:--|:--|
| `--ease-standard` | `cubic-bezier(0.4, 0, 0.2, 1)` | Micro-interactions (0.15s), reveals, overlays, accordions (0.3s) |
| `--ease-progress` | `cubic-bezier(0.22, 0.61, 0.36, 1)` | Progress bars and timeline rail fill (1.2s, 0.15s / 0.3s stagger) |
| `--dur-toggle` | `0.15s linear` | Switch knobs and the billing toggle thumb |
| `--enter-shift` | `10px` | Slide-up distance for entrances (8–12px + fade) |

Only compositor-friendly properties (`opacity`, `transform`) and the progress `width` / accordion `grid-template-rows` are animated. `prefers-reduced-motion: reduce` removes animation and shows all revealed content immediately.

## Deploying

The site, demo dashboard and account workspace all run on the same code, on two hosts:

- **Vercel** — full site including `/account`: a Vercel Function for `/api/*` plus a PostgreSQL database.
- **Cloudflare Worker (Freecode / Wrangler)** — full site including `/account`: the Worker serves `dist/` and the same API from D1.
- A plain static host (Cloudflare Pages, etc.) serves the site and demo dashboard only; `/account` loads but its API calls fail.

Required on every host: build command `npm run build`, Node 20 or newer, and the installed dependencies from `package.json` (`npm install` runs automatically on Vercel).

### Vercel (site + account workspace on PostgreSQL)

1. Import the repository into Vercel (Framework preset **Astro**; `vercel.json` keeps the build command `npm run build` and security headers). Vercel sets `VERCEL=1` during the build, which switches `astro.config.mjs` to the `@astrojs/vercel` adapter and registers `/api/[...path]` as a Function (bundled with `pg`). Nothing extra to configure for the routing.
2. Add a Postgres database to the project: **Storage / Marketplace → Neon (or any Postgres) → Connect**, so Vercel sets the `DATABASE_URL` environment variable for Production (and Preview if you want `/account` to work on preview deployments too).
3. Redeploy (env changes only apply to new deployments). The tables are created on first use — no migration step.
4. Check `https://<your-project>.vercel.app/api/health` → `{"ok":true,"db":true}`. A 503 answers `{"ok":false,"db":false,"reason":"…"}`: `reason` says whether no database URL is set for that environment (add the database for Production, then redeploy) or a URL is set but the database did not answer (check the database is running and the variable is enabled for that environment).
   - `DATABASE_URL` and `POSTGRES_URL` are both accepted (Neon / Postgres marketplace integrations set `DATABASE_URL`; Vercel Postgres stores set `POSTGRES_URL`).

Notes:
- Name the project **`montijoanom`** so the production URL is https://montijoanom.vercel.app/ (if the subdomain is taken, Vercel will ask for a variant — update `site` in `astro.config.mjs` and `domain` in `src/config/site.ts` to match).
- Database accounts are separate from the Freecode preview D1 database; create a fresh account on Vercel.
- Never commit the database URL; it is set in the Vercel project settings (Storage → your database → Connect), not in this repository.

### Cloudflare Worker + D1 (Freecode Publish / Wrangler)

- **Freecode Publish** (the workspace this project was built in) compiles `src/worker.ts`, serves `dist/` through the `ASSETS` binding and provisions the D1 database bound as `DB` (`database_name: "montijoanom-accounts"` in `wrangler.jsonc`). No secrets needed. Preview storage and published storage are separate, so create a fresh account after publishing.
- **Wrangler / Cloudflare** works the same way: create the database (`wrangler d1 create montijoanom-accounts`), put its `database_id` in `wrangler.jsonc`, then `wrangler deploy`. The schema creates itself on first use; no migrations to run.

Notes:
- Freecode/Worker builds stay static (`npm run build` → `dist/`, no Vercel adapter) because `VERCEL` is not set there. To check the Vercel output locally, run `VERCEL=1 npm run build` and look for the `/api` route in `.vercel/output/config.json`; delete `.vercel/` and rebuild normally afterwards.
- If `dist/` is stale, `/account` returns 404 on the Worker — run `npm run build` (or the compute job with outputs `dist`) before previewing or deploying.

### Static hosting (site + demo dashboard only)

#### Cloudflare Pages

1. Create a Pages project connected to the repository (or upload `dist/` with Direct Upload).
2. Framework preset: **Astro** (or none).
3. Build command: `npm run build`. Build output directory: `dist`.
4. If the build image defaults to an older Node, set `NODE_VERSION=20`.

If the project is hosted somewhere other than `montijoanom.vercel.app`, update `site` in `astro.config.mjs` and `domain` in `src/config/site.ts` so canonical and Open Graph URLs stay correct.
