/**
 * Cloudflare Worker entry for montijoanom (Freecode preview/Publish, Wrangler).
 *
 * - `/api/*`  → account + removal-workspace JSON API, handled by the shared
 *               router in src/server/api.ts and backed by D1 (binding `DB`).
 * - anything else → the static Astro build in ./dist via the `ASSETS` binding.
 *
 * Vercel does not run this file: there the same API runs as a Vercel Function
 * (src/server/vercel-endpoint.ts) on PostgreSQL. See README → Deploying.
 */
import { fail, handleApi } from './server/api';
import { createD1Db, type D1Database } from './server/d1';

interface Env {
  DB: D1Database;
  ASSETS: { fetch(request: Request): Promise<Response> };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      try {
        return await handleApi(request, createD1Db(env.DB));
      } catch (error) {
        console.error('API error', error);
        return fail(500, 'Something went wrong on our side. Try again in a moment.');
      }
    }

    return env.ASSETS.fetch(request);
  },
};
