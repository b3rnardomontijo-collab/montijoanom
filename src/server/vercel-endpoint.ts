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
import { fail, handleApi, json } from './api';
import { createPostgresDb } from './postgres';
import type { ApiDb } from './api';

export const prerender = false;

const NO_DATABASE =
  'Accounts are not connected to a database yet. Add a Postgres database to this Vercel project (Storage / Marketplace → Neon or Postgres; it sets DATABASE_URL) and redeploy.';

let db: ApiDb | null = null;
let dbUrl = '';

/**
 * DATABASE_URL is what the Neon / Postgres marketplace integrations set.
 * POSTGRES_URL is the name Vercel Postgres stores use — accept it too so
 * either storage option works without renaming variables.
 */
function connectionString(): string {
  return (process.env.DATABASE_URL || process.env.POSTGRES_URL || '').trim();
}

function getDb(): ApiDb | null {
  const url = connectionString();
  if (!url) return null;
  if (!db || dbUrl !== url) {
    db = createPostgresDb(url);
    dbUrl = url;
  }
  return db;
}

export const ALL: APIRoute = async ({ request }) => {
  const database = getDb();

  // /api/health answers even without a database, and says which part is
  // missing so a failed check points straight at the fix.
  if (
    new URL(request.url).pathname.replace(/\/+$/, '') === '/api/health' &&
    (request.method === 'GET' || request.method === 'HEAD')
  ) {
    if (!database) {
      return json(
        {
          ok: false,
          db: false,
          reason:
            'No database URL is set for this environment. Add a Postgres database to the Vercel project (Storage / Marketplace → Neon or Postgres) for Production, then redeploy.',
        },
        503,
      );
    }
    try {
      await database.first('SELECT 1 AS ok');
      return json({ ok: true, db: true });
    } catch (error) {
      console.error('Health check: database did not answer', error);
      return json(
        {
          ok: false,
          db: false,
          reason:
            'A database URL is set, but the database did not answer. Check that the database is running and that DATABASE_URL is enabled for this environment (Production and Preview have separate variables), then redeploy.',
        },
        503,
      );
    }
  }

  if (!database) return fail(503, NO_DATABASE);

  try {
    return await handleApi(request, database);
  } catch (error) {
    console.error('API error', error);
    return fail(500, 'Something went wrong on our side. Try again in a moment.');
  }
};
