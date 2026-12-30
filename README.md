# montijoanom

An independent, evidence-tagged reconstruction of the Incogni product surface: a public marketing site and an interactive protection dashboard, built with Astro, TypeScript, and Tailwind CSS v4.

- Public site: `/`
- Dashboard: `/dashboard`
- Production domain (after deploy): https://montijoanom.vercel.app/

Not affiliated with Incogni, Surfshark, or DeleteMe. Figures are a December 2026 snapshot and change over time.

## Stack

- Astro 5 with `output: 'static'`, TypeScript in strict mode, Tailwind CSS v4 through `@tailwindcss/vite`.
- Design tokens live in `src/styles/tokens.css` and are mapped into Tailwind with `@theme inline` in `src/styles/global.css`; shared component classes sit in Tailwind's `components` layer so utilities can override them.
- Interactivity is small vanilla TypeScript modules in `src/scripts/`. No UI framework, no animation library, no external fonts or scripts.
- Content lives in `src/data/*.json` and is read through `src/lib/adapters.ts`.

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
├── astro.config.mjs          # Static build, site URL, Tailwind Vite plugin
├── vercel.json               # Vercel: framework astro, build `npm run build`, output `dist`
├── wrangler.jsonc            # Serves ./dist as Worker static assets (preview / Cloudflare)
├── public/
│   └── favicon.svg
└── src/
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
    │   └── validation.ts     # Custom removal validation (used by the drawer)
    ├── pages/
    │   ├── index.astro       # Marketing site
    │   └── dashboard.astro   # Interactive dashboard (noindex)
    ├── components/           # SiteHeader, Hero, TrustStrip, OperatingTimeline, ComparisonCards,
    │                         # PricingSection, LimitsSection, FaqAccordion, Footer, DashboardHeader,
    │                         # MetricsGrid, MetricCard, RequestTracker, ModalDrawer, ArchitectureDiagram…
    ├── scripts/
    │   ├── reveal.ts         # Scroll reveal, stagger, progress fills, timeline rail, accordions, toast bus
    │   ├── header.ts         # Sticky header state, mobile menu, scroll-spy
    │   ├── pricing.ts        # Monthly / annual billing toggle
    │   └── tracker.ts        # Tracker: filter, search, sort, rows, drawer, demo toggles
    └── styles/
        ├── tokens.css        # Color, type, space, radius, shadow, motion tokens
        └── global.css        # Tailwind import, theme mapping, base + component classes
```

## Routes

| Route | Source | Contents |
|:--|:--|:--|
| `/` | `src/pages/index.astro` | Header, hero with dashboard preview, trust strip, how-it-works timeline, Incogni vs DeleteMe cards and matrix, pricing with monthly/annual toggle, limitations, FAQ, closing CTA, sources |
| `/dashboard` | `src/pages/dashboard.astro` | Four hero metric cards, 6-step operating timeline, broker & request tracker, preferences and demo toggles, five-layer architecture diagram, limitations |

`/dashboard` carries `<meta name="robots" content="noindex">`.

## How the interactive parts work

- Every page loads `reveal.ts` and `header.ts` through `BaseLayout.astro`. The pricing toggle loads only on `/`; `tracker.ts` loads only on `/dashboard` (imported from `RequestTracker.astro`).
- **Pricing**: `pricing.ts` reads monthly, yearly, and intro prices from `data-*` attributes rendered out of `src/data/pricing.json` and swaps the card copy when the billing toggle changes.
- **Tracker**: `tracker.ts` owns filter pills (with live counts), search, sort, expandable rows, the empty state, the loading-skeleton demo, compact rows, notification toasts, and the custom removal drawer. Rows are rebuilt with DOM APIs and `textContent`, never `innerHTML` for user data.
- **Custom removal drawer**: validated client-side with `validateCustomRemoval` (`src/lib/validation.ts`), turned into a record with `createCustomRemoval` (`src/lib/adapters.ts`), prepended to the table, and persisted in `sessionStorage` under the key `montijoanom.customRequests`.
- There is no backend. Nothing typed into the dashboard leaves the browser; clearing the session or closing the tab resets custom requests.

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

Any static host works. The build settings are the same everywhere:

- **Build command:** `npm run build`
- **Output directory:** `dist`
- **Node:** 20 or newer
- **Environment variables:** none

### Cloudflare Pages

1. Create a Pages project connected to the repository (or upload `dist/` with Direct Upload).
2. Framework preset: **Astro** (or none).
3. Build command: `npm run build`. Build output directory: `dist`.
4. If the build image defaults to an older Node, set `NODE_VERSION=20`.

The output is fully static, so no Pages Functions or bindings are required. `wrangler.jsonc` in the repo simply serves `./dist` as Worker static assets for local previews and Wrangler-based deploys.

### Vercel

1. Import the repository into Vercel. `vercel.json` already sets framework **astro**, build command `npm run build`, and output directory `dist`.
2. Name the project **`montijoanom`** so the production URL is https://montijoanom.vercel.app/ (if the subdomain is taken, Vercel will ask for a variant — update `site` in `astro.config.mjs` and `domain` in `src/config/site.ts` to match).
3. No environment variables are needed.

If the project is hosted somewhere other than `montijoanom.vercel.app`, update `site` in `astro.config.mjs` and `domain` in `src/config/site.ts` so canonical and Open Graph URLs stay correct.
