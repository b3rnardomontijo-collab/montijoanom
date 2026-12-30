// @ts-check
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import vercel from '@astrojs/vercel';

// Vercel sets VERCEL=1 during its builds. Only then is the Vercel adapter
// loaded and the /api/[...path] function route registered (PostgreSQL via
// DATABASE_URL). Everywhere else — Freecode Worker preview/Publish, Wrangler,
// Cloudflare Pages — the build stays a plain static site in ./dist, and
// src/worker.ts serves the same API from D1.
const onVercel = Boolean(process.env.VERCEL);

/**
 * Registers the account API as a Vercel Function (see src/server/vercel-endpoint.ts).
 * @type {import('astro').AstroIntegration}
 */
const vercelApi = {
  name: 'montijoanom-vercel-api',
  hooks: {
    'astro:config:setup': ({ injectRoute }) => {
      injectRoute({
        pattern: '/api/[...path]',
        entrypoint: './src/server/vercel-endpoint.ts',
        prerender: false,
      });
    },
  },
};

export default defineConfig({
  site: 'https://montijoanom.vercel.app',
  output: 'static',
  trailingSlash: 'ignore',
  compressHTML: true,
  build: { inlineStylesheets: 'auto' },
  adapter: onVercel ? vercel() : undefined,
  integrations: onVercel ? [vercelApi] : [],
  vite: {
    plugins: [tailwindcss()],
  },
});
