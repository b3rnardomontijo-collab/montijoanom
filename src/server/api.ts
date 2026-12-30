/**
 * Account + removal-workspace JSON API, shared by both runtimes:
 *
 *   - src/worker.ts                 → Cloudflare Worker + D1 (Freecode preview/Publish, wrangler)
 *   - src/server/vercel-endpoint.ts → Vercel Function + PostgreSQL (Vercel deployment)
 *
 * Nothing in here touches a specific database driver: every query goes through
 * the small `ApiDb` interface below, and each runtime supplies its adapter
 * (src/server/d1.ts, src/server/postgres.ts).
 *
 * SQL rules so the same statements run on SQLite (D1) and PostgreSQL:
 *   - use `?` placeholders (the Postgres adapter rewrites them to $1, $2, …);
 *   - wrap COUNT(*) in CAST(… AS INTEGER) so both return a JS number;
 *   - no `?` inside string literals or operators;
 *   - the one INSERT that needs "ignore duplicates" is written per dialect
 *     (see insertIgnoreSql).
 *
 * Accounts store an email, a PBKDF2 password hash, the identifiers the user
 * adds, and the per-broker request statuses they record. Nothing is sent to
 * brokers from here — the workspace only helps prepare and track requests.
 */
import brokersRaw from '../data/brokers.json';

/* ------------------------------------------------------------------ */
/* Database boundary                                                   */
/* ------------------------------------------------------------------ */

export interface DbStatement {
  sql: string;
  params?: unknown[];
}

export interface ApiDb {
  /** 'sqlite' for D1, 'postgres' for the Vercel database. */
  dialect: 'sqlite' | 'postgres';
  all<T>(sql: string, params?: unknown[]): Promise<T[]>;
  first<T>(sql: string, params?: unknown[]): Promise<T | null>;
  run(sql: string, params?: unknown[]): Promise<void>;
  /** Runs all statements atomically: either every one succeeds or none is kept. */
  batch(statements: DbStatement[]): Promise<void>;
}

type Kind = 'name' | 'email' | 'phone' | 'username' | 'location';
type RequestStatus = 'to_send' | 'sent' | 'confirmed' | 'not_found' | 'needs_attention';

const KINDS: Kind[] = ['name', 'email', 'phone', 'username', 'location'];
const STATUSES: RequestStatus[] = ['to_send', 'sent', 'confirmed', 'not_found', 'needs_attention'];
const KIND_LIMITS: Record<Kind, number> = { name: 4, email: 6, phone: 4, username: 8, location: 4 };
const KIND_MAX_LENGTH: Record<Kind, number> = { name: 80, email: 254, phone: 24, username: 60, location: 80 };

interface BrokerInfo {
  id: string;
  broker: string;
  category: string;
  coverage: string;
}

const BROKERS: BrokerInfo[] = ((brokersRaw as { brokers: BrokerInfo[] }).brokers ?? []).map((b) => ({
  id: b.id,
  broker: b.broker,
  category: b.category,
  coverage: b.coverage,
}));

/* ------------------------------------------------------------------ */
/* Schema                                                              */
/* ------------------------------------------------------------------ */

const SQLITE_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    display_name TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`,
  `CREATE TABLE IF NOT EXISTS identifiers (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    value TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(user_id, kind, value COLLATE NOCASE)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_identifiers_user ON identifiers(user_id)`,
  `CREATE TABLE IF NOT EXISTS removal_requests (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    broker_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'to_send',
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(user_id, broker_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_removal_requests_user ON removal_requests(user_id)`,
];

const POSTGRES_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    display_name TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`,
  `CREATE TABLE IF NOT EXISTS identifiers (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    value TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  // Mirrors SQLite's UNIQUE(user_id, kind, value COLLATE NOCASE).
  `CREATE UNIQUE INDEX IF NOT EXISTS idx_identifiers_unique ON identifiers (user_id, kind, lower(value))`,
  `CREATE INDEX IF NOT EXISTS idx_identifiers_user ON identifiers(user_id)`,
  `CREATE TABLE IF NOT EXISTS removal_requests (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    broker_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'to_send',
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    UNIQUE(user_id, broker_id)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_removal_requests_user ON removal_requests(user_id)`,
];

let schemaReady: Promise<void> | null = null;

function ensureSchema(db: ApiDb): Promise<void> {
  if (!schemaReady) {
    const statements = (db.dialect === 'postgres' ? POSTGRES_SCHEMA : SQLITE_SCHEMA).map((sql) => ({ sql }));
    schemaReady = db.batch(statements).catch((error) => {
      schemaReady = null;
      throw error;
    });
  }
  return schemaReady;
}

/* ------------------------------------------------------------------ */
/* Crypto helpers (Web Crypto only — present in Workers and Node 20+)  */
/* ------------------------------------------------------------------ */

const enc = new TextEncoder();
// Kept at 100,000 so hashes are portable between all runtimes. Cloudflare
// Workers' WebCrypto also rejects PBKDF2 counts above 100,000.
const PBKDF2_ITERATIONS = 100_000;
const SESSION_COOKIE = 'mj_session';
const SESSION_DAYS = 30;

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}

function toBase64Url(bytes: Uint8Array): string {
  return toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return bytes;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(value));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: PBKDF2_ITERATIONS },
    key,
    256,
  );
  return `pbkdf2-sha256$${PBKDF2_ITERATIONS}$${toBase64(salt)}$${toBase64(new Uint8Array(bits))}`;
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2-sha256') return false;
  const iterations = Number(parts[1]);
  if (!Number.isFinite(iterations) || iterations < 1000 || iterations > 2_000_000) return false;
  try {
    const salt = fromBase64(parts[2]);
    const expected = fromBase64(parts[3]);
    const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
      key,
      expected.length * 8,
    );
    return timingSafeEqual(new Uint8Array(bits), expected);
  } catch {
    return false;
  }
}

/* ------------------------------------------------------------------ */
/* Sessions                                                            */
/* ------------------------------------------------------------------ */

interface SessionUser {
  id: string;
  email: string;
  display_name: string;
  created_at: string;
}

function sessionCookie(token: string, maxAgeSeconds: number): string {
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get('Cookie') ?? '';
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    if (part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return null;
}

async function createSession(db: ApiDb, userId: string): Promise<string> {
  const token = toBase64Url(randomBytes(32));
  const now = Date.now();
  await db.run('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)', [
    await sha256Hex(token),
    userId,
    new Date(now).toISOString(),
    new Date(now + SESSION_DAYS * 86_400_000).toISOString(),
  ]);
  return token;
}

async function currentUser(request: Request, db: ApiDb): Promise<SessionUser | null> {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const tokenHash = await sha256Hex(token);
  const row = await db.first<SessionUser & { expires_at: string }>(
    `SELECT u.id AS id, u.email AS email, u.display_name AS display_name, u.created_at AS created_at, s.expires_at AS expires_at
     FROM sessions s JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = ?`,
    [tokenHash],
  );
  if (!row) return null;
  if (Date.parse(row.expires_at) <= Date.now()) {
    await db.run('DELETE FROM sessions WHERE token_hash = ?', [tokenHash]);
    return null;
  }
  return { id: row.id, email: row.email, display_name: row.display_name, created_at: row.created_at };
}

/* ------------------------------------------------------------------ */
/* Small HTTP + validation helpers                                     */
/* ------------------------------------------------------------------ */

export function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
  });
}

export function fail(status: number, error: string, field?: string): Response {
  return json(field ? { error, field } : { error }, status);
}

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  const declared = Number(request.headers.get('Content-Length') ?? '0');
  if (declared > 32_768) return null;
  try {
    const text = await request.text();
    if (text.length > 32_768) return null;
    const parsed: unknown = JSON.parse(text || '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('Origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}

function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function str(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

/* In-memory login throttle (best effort per serverless instance). */
const failures = new Map<string, { count: number; resetAt: number }>();

function throttleKey(request: Request, email: string): string {
  const forwarded = request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim();
  const ip = request.headers.get('CF-Connecting-IP') ?? forwarded ?? 'local';
  return `${ip}|${email}`;
}

function isThrottled(key: string): boolean {
  const entry = failures.get(key);
  return Boolean(entry && entry.resetAt > Date.now() && entry.count >= 8);
}

function recordFailure(key: string) {
  const now = Date.now();
  const entry = failures.get(key);
  if (!entry || entry.resetAt <= now) failures.set(key, { count: 1, resetAt: now + 10 * 60_000 });
  else entry.count += 1;
  if (failures.size > 5000) {
    for (const [k, v] of failures) if (v.resetAt <= now) failures.delete(k);
  }
}

/* ------------------------------------------------------------------ */
/* Identifier + workspace helpers                                      */
/* ------------------------------------------------------------------ */

function normalizeIdentifier(kind: Kind, raw: string): string {
  const value = raw.replace(/\s+/g, ' ').trim();
  if (kind === 'email') return value.toLowerCase();
  if (kind === 'phone') return value.replace(/[^\d+\-() .]/g, '').replace(/\s+/g, ' ').trim();
  return value;
}

function validateIdentifier(kind: Kind, value: string): string | null {
  if (value.length < 2) return 'Enter a little more detail.';
  if (value.length > KIND_MAX_LENGTH[kind]) return `Keep this under ${KIND_MAX_LENGTH[kind]} characters.`;
  if (kind === 'email' && !EMAIL_RE.test(value)) return 'Enter a valid email address.';
  if (kind === 'phone' && (value.match(/\d/g)?.length ?? 0) < 6) return 'Enter a phone number with at least 6 digits.';
  if (kind === 'name' && !/\p{L}/u.test(value)) return 'Enter a name using letters.';
  return null;
}

interface IdentifierRow {
  id: string;
  kind: Kind;
  value: string;
  created_at: string;
}

interface RequestRow {
  id: string;
  broker_id: string;
  status: RequestStatus;
  note: string;
  created_at: string;
  updated_at: string;
}

async function getWorkspace(db: ApiDb, user: SessionUser) {
  const identifiers = await db.all<IdentifierRow>(
    'SELECT id, kind, value, created_at FROM identifiers WHERE user_id = ? ORDER BY created_at ASC',
    [user.id],
  );
  const rows = await db.all<RequestRow>(
    'SELECT id, broker_id, status, note, created_at, updated_at FROM removal_requests WHERE user_id = ? ORDER BY created_at ASC',
    [user.id],
  );

  const order = new Map(BROKERS.map((broker, index) => [broker.id, index]));
  const requests = [] as {
    id: string;
    brokerId: string;
    broker: string;
    category: string;
    coverage: string;
    status: RequestStatus;
    note: string;
    createdAt: string;
    updatedAt: string;
  }[];

  for (const row of rows) {
    const broker = BROKERS.find((item) => item.id === row.broker_id);
    if (!broker) continue;
    requests.push({
      id: row.id,
      brokerId: row.broker_id,
      broker: broker.broker,
      category: broker.category,
      coverage: broker.coverage,
      status: row.status,
      note: row.note,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  }
  requests.sort((a, b) => (order.get(a.brokerId) ?? 0) - (order.get(b.brokerId) ?? 0));

  const summary: Record<RequestStatus | 'total', number> = {
    total: requests.length,
    to_send: 0,
    sent: 0,
    confirmed: 0,
    not_found: 0,
    needs_attention: 0,
  };
  for (const request of requests) summary[request.status] += 1;

  return {
    user: { email: user.email, displayName: user.display_name, createdAt: user.created_at },
    identifiers,
    requests,
    summary,
    registrySize: BROKERS.length,
  };
}

async function deleteUserData(db: ApiDb, userId: string) {
  await db.batch([
    { sql: 'DELETE FROM removal_requests WHERE user_id = ?', params: [userId] },
    { sql: 'DELETE FROM identifiers WHERE user_id = ?', params: [userId] },
    { sql: 'DELETE FROM sessions WHERE user_id = ?', params: [userId] },
    { sql: 'DELETE FROM users WHERE id = ?', params: [userId] },
  ]);
}

/* ------------------------------------------------------------------ */
/* Route handlers                                                      */
/* ------------------------------------------------------------------ */

async function handleRegister(request: Request, db: ApiDb): Promise<Response> {
  const body = await readJson(request);
  if (!body) return fail(400, 'Invalid request body.');

  const email = normalizeEmail(str(body.email));
  const password = str(body.password);
  const displayName = str(body.displayName).trim().slice(0, 80);

  if (!EMAIL_RE.test(email) || email.length > 254) return fail(400, 'Enter a valid email address.', 'email');
  if (password.length < 8) return fail(400, 'Use a password with at least 8 characters.', 'password');
  if (password.length > 200) return fail(400, 'Keep the password under 200 characters.', 'password');

  const existing = await db.first<{ id: string }>('SELECT id FROM users WHERE email = ?', [email]);
  if (existing) return fail(409, 'An account with this email already exists. Sign in instead.', 'email');

  const id = crypto.randomUUID();
  const createdAt = new Date().toISOString();
  const passwordHash = await hashPassword(password);

  try {
    await db.run('INSERT INTO users (id, email, password_hash, display_name, created_at) VALUES (?, ?, ?, ?, ?)', [
      id,
      email,
      passwordHash,
      displayName,
      createdAt,
    ]);
  } catch {
    return fail(409, 'An account with this email already exists. Sign in instead.', 'email');
  }

  const token = await createSession(db, id);
  const user: SessionUser = { id, email, display_name: displayName, created_at: createdAt };
  return json(await getWorkspace(db, user), 201, { 'Set-Cookie': sessionCookie(token, SESSION_DAYS * 86_400) });
}

async function handleLogin(request: Request, db: ApiDb): Promise<Response> {
  const body = await readJson(request);
  if (!body) return fail(400, 'Invalid request body.');

  const email = normalizeEmail(str(body.email));
  const password = str(body.password);
  const key = throttleKey(request, email);

  if (isThrottled(key)) return fail(429, 'Too many attempts. Wait a few minutes and try again.');

  const row = await db.first<SessionUser & { password_hash: string }>(
    'SELECT id, email, password_hash, display_name, created_at FROM users WHERE email = ?',
    [email],
  );

  const valid = row ? await verifyPassword(password, row.password_hash) : false;
  if (!row || !valid) {
    recordFailure(key);
    return fail(401, 'Email or password is incorrect.');
  }

  const token = await createSession(db, row.id);
  const user: SessionUser = { id: row.id, email: row.email, display_name: row.display_name, created_at: row.created_at };
  return json(await getWorkspace(db, user), 200, { 'Set-Cookie': sessionCookie(token, SESSION_DAYS * 86_400) });
}

async function handleLogout(request: Request, db: ApiDb): Promise<Response> {
  const token = readCookie(request, SESSION_COOKIE);
  if (token) await db.run('DELETE FROM sessions WHERE token_hash = ?', [await sha256Hex(token)]);
  return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0) });
}

async function handleAddIdentifier(request: Request, db: ApiDb, user: SessionUser): Promise<Response> {
  const body = await readJson(request);
  if (!body) return fail(400, 'Invalid request body.');

  const kind = str(body.kind) as Kind;
  if (!KINDS.includes(kind)) return fail(400, 'Choose a valid type.', 'kind');

  const value = normalizeIdentifier(kind, str(body.value));
  const problem = validateIdentifier(kind, value);
  if (problem) return fail(400, problem, 'value');

  const countRow = await db.first<{ count: number }>(
    'SELECT CAST(COUNT(*) AS INTEGER) AS count FROM identifiers WHERE user_id = ? AND kind = ?',
    [user.id, kind],
  );
  if ((countRow?.count ?? 0) >= KIND_LIMITS[kind]) {
    return fail(400, `You can add up to ${KIND_LIMITS[kind]} of this type. Remove one first.`, 'value');
  }

  try {
    await db.run('INSERT INTO identifiers (id, user_id, kind, value, created_at) VALUES (?, ?, ?, ?, ?)', [
      crypto.randomUUID(),
      user.id,
      kind,
      value,
      new Date().toISOString(),
    ]);
  } catch {
    return fail(409, 'That identifier is already on your list.', 'value');
  }

  return json(await getWorkspace(db, user), 201);
}

async function handleDeleteIdentifier(db: ApiDb, user: SessionUser, id: string): Promise<Response> {
  await db.run('DELETE FROM identifiers WHERE id = ? AND user_id = ?', [id, user.id]);
  return json(await getWorkspace(db, user));
}

/** INSERT that silently skips rows that already exist (one per broker + user). */
function insertIgnoreSql(db: ApiDb): string {
  const columns = `(id, user_id, broker_id, status, note, created_at, updated_at) VALUES (?, ?, ?, 'to_send', '', ?, ?)`;
  return db.dialect === 'postgres'
    ? `INSERT INTO removal_requests ${columns} ON CONFLICT (user_id, broker_id) DO NOTHING`
    : `INSERT OR IGNORE INTO removal_requests ${columns}`;
}

async function handleBuildPlan(db: ApiDb, user: SessionUser): Promise<Response> {
  const countRow = await db.first<{ count: number }>(
    'SELECT CAST(COUNT(*) AS INTEGER) AS count FROM identifiers WHERE user_id = ?',
    [user.id],
  );
  if ((countRow?.count ?? 0) === 0) {
    return fail(400, 'Add at least your full name (and any other identifiers) before building the plan.');
  }

  // One atomic batch: either every broker gets a request or none do.
  const now = new Date().toISOString();
  const sql = insertIgnoreSql(db);
  await db.batch(BROKERS.map((broker) => ({ sql, params: [crypto.randomUUID(), user.id, broker.id, now, now] })));

  return json(await getWorkspace(db, user));
}

async function handleUpdateRequest(request: Request, db: ApiDb, user: SessionUser, id: string): Promise<Response> {
  const body = await readJson(request);
  if (!body) return fail(400, 'Invalid request body.');

  const existing = await db.first<{ id: string; broker_id: string; status: RequestStatus; note: string }>(
    'SELECT id, broker_id, status, note FROM removal_requests WHERE id = ? AND user_id = ?',
    [id, user.id],
  );
  if (!existing) return fail(404, 'Request not found.');

  const status = body.status === undefined ? existing.status : (str(body.status) as RequestStatus);
  if (!STATUSES.includes(status)) return fail(400, 'Choose a valid status.', 'status');

  const note = body.note === undefined ? existing.note : str(body.note).trim().slice(0, 500);

  await db.run('UPDATE removal_requests SET status = ?, note = ?, updated_at = ? WHERE id = ? AND user_id = ?', [
    status,
    note,
    new Date().toISOString(),
    id,
    user.id,
  ]);

  return json(await getWorkspace(db, user));
}

async function handleDeleteAccount(request: Request, db: ApiDb, user: SessionUser): Promise<Response> {
  const body = await readJson(request);
  if (!body) return fail(400, 'Invalid request body.');

  const row = await db.first<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = ?', [user.id]);
  const password = str(body.password);
  if (!row || !(await verifyPassword(password, row.password_hash))) {
    return fail(401, 'Password is incorrect. Nothing was deleted.', 'password');
  }

  await deleteUserData(db, user.id);
  return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie('', 0) });
}

/* ------------------------------------------------------------------ */
/* Router                                                              */
/* ------------------------------------------------------------------ */

export async function handleApi(request: Request, db: ApiDb): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();

  if (method !== 'GET' && method !== 'HEAD' && !sameOrigin(request)) {
    return fail(403, 'Cross-origin requests are not allowed.');
  }

  if (path === '/api/health' && method === 'GET') {
    try {
      await db.first('SELECT 1 AS ok');
      return json({ ok: true, db: true });
    } catch {
      return json({ ok: false, db: false }, 503);
    }
  }

  await ensureSchema(db);

  if (path === '/api/auth/register' && method === 'POST') return handleRegister(request, db);
  if (path === '/api/auth/login' && method === 'POST') return handleLogin(request, db);
  if (path === '/api/auth/logout' && method === 'POST') return handleLogout(request, db);

  const user = await currentUser(request, db);

  if (path === '/api/workspace' && method === 'GET') {
    if (!user) return fail(401, 'Not signed in.');
    return json(await getWorkspace(db, user));
  }

  if (path === '/api/identifiers' && method === 'POST') {
    if (!user) return fail(401, 'Not signed in.');
    return handleAddIdentifier(request, db, user);
  }

  const identifierMatch = path.match(/^\/api\/identifiers\/([A-Za-z0-9-]+)$/);
  if (identifierMatch && method === 'DELETE') {
    if (!user) return fail(401, 'Not signed in.');
    return handleDeleteIdentifier(db, user, identifierMatch[1]);
  }

  if (path === '/api/plan' && method === 'POST') {
    if (!user) return fail(401, 'Not signed in.');
    return handleBuildPlan(db, user);
  }

  const requestMatch = path.match(/^\/api\/requests\/([A-Za-z0-9-]+)$/);
  if (requestMatch && method === 'PATCH') {
    if (!user) return fail(401, 'Not signed in.');
    return handleUpdateRequest(request, db, user, requestMatch[1]);
  }

  if (path === '/api/account' && method === 'DELETE') {
    if (!user) return fail(401, 'Not signed in.');
    return handleDeleteAccount(request, db, user);
  }

  return fail(404, 'Not found.');
}
