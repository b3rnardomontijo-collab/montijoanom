/**
 * Vercel Function entry for the account API.
 *
 * Astro only builds this route when the @astrojs/vercel adapter is active
 * (see astro.config.mjs — enabled when the VERCEL environment variable is set),
 * so on Vercel every `/api/*` request runs here as a Node.js function backed by
 * PostgreSQL (DATABASE_URL). Freecode/Wrangler builds never include it; there
 * src/worker.ts + D1 handle the same routes.
 */
import type { APIRoute } from 'astro';
import { fail, handleApi } from './api';
import { createPostgresDb } from './postgres';
import type { ApiDb } from './api';

export const prerender = false;

const NO_DATABASE =
  'Accounts are not connected to a database yet. Add a Postgres database to this Vercel project (it sets DATABASE_URL) and redeploy.';

let db: ApiDb | null = null;
let dbUrl = '';

function getDb(): ApiDb | null {
  const connectionString = (process.env.DATABASE_URL ?? '').trim();
  if (!connectionString) return null;
  if (!db || dbUrl !== connectionString) {
    db = createPostgresDb(connectionString);
    dbUrl = connectionString;
  }
  return db;
}

export const ALL: APIRoute = async ({ request }) => {
  const path = new URL(request.url).pathname.replace(/\/+$/, '');

  const database = getDb();
  if (!database) {
    if (path === '/api/health') return jsonUnavailable();
    return fail(503, NO_DATABASE);
  }

  try {
    return await handleApi(request, database);
  } catch (error) {
    console.error('API error', error);
    return fail(500, 'Something went wrong on our side. Try again in a moment.');
  }
};

function jsonUnavailable(): Response {
  return new Response(JSON.stringify({ ok: false, db: false }), {
    status: 503,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
