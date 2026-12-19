/* =========================================================================
   Academy admin authentication primitives.

   Shared by Vercel Routing Middleware (`middleware.js`), the Node functions
   under `api/`, and the local preview servers. Uses only Web-standard APIs
   (Web Crypto, TextEncoder, atob/btoa) so it runs unchanged on Node and at
   the edge.

   No credential or session secret is stored here. They come from the
   deployment environment:
     ADMIN_USERNAME        sign-in name
     ADMIN_PASSWORD_HASH   pbkdf2_sha256$<iterations>$<salt>$<hash> (base64url)
     ADMIN_SESSION_SECRET  random secret, at least 32 characters
   ========================================================================= */

export const ADMIN_COOKIE = 'nrm_admin_session';
export const ADMIN_HOME_PATH = '/academy/admin/';
export const LOGIN_PAGE_PATH = '/academy/admin/login';
export const DEFAULT_SESSION_TTL_SECONDS = 8 * 60 * 60;
export const MIN_SESSION_SECRET_LENGTH = 32;
export const PBKDF2_ITERATIONS = 210000;

const LOGIN_ASSET_PATHS = new Set([
  '/academy/admin/login',
  '/academy/admin/login.html',
  '/academy/admin/login.css',
  '/academy/admin/login.js'
]);
const LOGIN_DOCUMENT_PATHS = new Set(['/academy/admin/login', '/academy/admin/login.html']);

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const JWT_HEADER = '{"alg":"HS256","typ":"JWT"}';

/* ------------------------------------------------------------ base64url */

function bytesToBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(text) {
  if (typeof text !== 'string' || !/^[A-Za-z0-9_-]+$/.test(text)) return null;
  try {
    const padded = text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4);
    const binary = atob(padded);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
    return out;
  } catch (e) {
    return null;
  }
}

function utf8ToBase64Url(text) {
  return bytesToBase64Url(encoder.encode(text));
}

function base64UrlToUtf8(text) {
  const bytes = base64UrlToBytes(text);
  if (!bytes) return null;
  try { return decoder.decode(bytes); } catch (e) { return null; }
}

/* -------------------------------------------------------- constant time */

export function timingSafeEqualBytes(a, b) {
  if (!(a instanceof Uint8Array) || !(b instanceof Uint8Array)) return false;
  let diff = a.length ^ b.length;
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) diff |= (a[i] || 0) ^ (b[i] || 0);
  return diff === 0;
}

export function timingSafeEqualString(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  return timingSafeEqualBytes(encoder.encode(a), encoder.encode(b));
}

/* ----------------------------------------------------------- passwords */

function isValidIterations(value) {
  return Number.isInteger(value) && value >= 100000 && value <= 1000000;
}

export function isValidPasswordHash(stored) {
  if (typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') return false;
  const iterations = Number(parts[1]);
  if (!isValidIterations(iterations)) return false;
  const salt = base64UrlToBytes(parts[2]);
  const hash = base64UrlToBytes(parts[3]);
  return !!salt && salt.length >= 12 && !!hash && hash.length === 32;
}

export async function hashPassword(password, options = {}) {
  const iterations = options.iterations || PBKDF2_ITERATIONS;
  if (!isValidIterations(iterations)) throw new Error('Unsupported PBKDF2 iteration count');
  if (typeof password !== 'string' || password.length === 0) throw new Error('Password must be a non-empty string');
  let salt = options.salt;
  if (!salt) {
    salt = new Uint8Array(16);
    crypto.getRandomValues(salt);
  } else if (!(salt instanceof Uint8Array)) {
    throw new Error('Salt must be a Uint8Array');
  }
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    key,
    256
  );
  return 'pbkdf2_sha256$' + iterations + '$' + bytesToBase64Url(salt) + '$' + bytesToBase64Url(new Uint8Array(bits));
}

export async function verifyPassword(password, stored) {
  if (typeof password !== 'string' || !isValidPasswordHash(stored)) return false;
  const parts = stored.split('$');
  const iterations = Number(parts[1]);
  const salt = base64UrlToBytes(parts[2]);
  const expected = base64UrlToBytes(parts[3]);
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    key,
    256
  );
  return timingSafeEqualBytes(new Uint8Array(bits), expected);
}

/* ------------------------------------------------------------- sessions */

async function hmacKey(secret) {
  return crypto.subtle.importKey(
    'raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']
  );
}

function sessionSecretOk(secret) {
  return typeof secret === 'string' && secret.length >= MIN_SESSION_SECRET_LENGTH;
}

export async function createSessionToken(subject, secret, options = {}) {
  if (typeof subject !== 'string' || !subject) throw new Error('Session subject is required');
  if (!sessionSecretOk(secret)) throw new Error('Session secret is missing or too short');
  const now = options.now === undefined ? Math.floor(Date.now() / 1000) : options.now;
  const ttlSeconds = options.ttlSeconds || DEFAULT_SESSION_TTL_SECONDS;
  const payload = {
    sub: subject,
    iat: now,
    exp: now + ttlSeconds,
    jti: options.jti || crypto.randomUUID()
  };
  const head = utf8ToBase64Url(JWT_HEADER);
  const body = utf8ToBase64Url(JSON.stringify(payload));
  const data = head + '.' + body;
  const key = await hmacKey(secret);
  const signature = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(data)));
  return data + '.' + bytesToBase64Url(signature);
}

export async function verifySessionToken(token, secret, expectedSubject) {
  if (typeof token !== 'string' || token.length < 20 || token.length > 2048) return null;
  if (!sessionSecretOk(secret)) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const headText = base64UrlToUtf8(parts[0]);
  if (!headText) return null;
  let header;
  try { header = JSON.parse(headText); } catch (e) { return null; }
  if (!header || header.alg !== 'HS256' || header.typ !== 'JWT') return null;

  const supplied = base64UrlToBytes(parts[2]);
  if (!supplied || supplied.length !== 32) return null;
  const key = await hmacKey(secret);
  const expectedBuf = await crypto.subtle.sign('HMAC', key, encoder.encode(parts[0] + '.' + parts[1]));
  const expected = new Uint8Array(expectedBuf);
  if (!timingSafeEqualBytes(supplied, expected)) return null;

  const payloadText = base64UrlToUtf8(parts[1]);
  if (!payloadText) return null;
  let payload;
  try { payload = JSON.parse(payloadText); } catch (e) { return null; }
  if (!payload || typeof payload.sub !== 'string' || !payload.sub) return null;
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isInteger(payload.iat) || !Number.isInteger(payload.exp)) return null;
  if (payload.exp <= now) return null;
  if (payload.iat > now + 60) return null;
  if (typeof expectedSubject === 'string' && expectedSubject && payload.sub !== expectedSubject) return null;
  return payload;
}

/* -------------------------------------------------------------- cookies */

export function parseCookieHeader(header) {
  const out = {};
  if (typeof header !== 'string' || !header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 1) continue;
    const key = part.slice(0, idx).trim();
    if (!key || Object.prototype.hasOwnProperty.call(out, key)) continue;
    let value = part.slice(idx + 1).trim();
    if (value.length >= 2 && value[0] === '"' && value[value.length - 1] === '"') value = value.slice(1, -1);
    try { value = decodeURIComponent(value); } catch (e) { /* keep raw value */ }
    out[key] = value;
  }
  return out;
}

export function buildSessionCookie(token, options = {}) {
  const maxAge = Number.isInteger(options.maxAge) ? options.maxAge : DEFAULT_SESSION_TTL_SECONDS;
  const expires = new Date((options.now === undefined ? Date.now() : options.now) + maxAge * 1000).toUTCString();
  return ADMIN_COOKIE + '=' + token +
    '; Path=/; HttpOnly; SameSite=Strict; Max-Age=' + maxAge + '; Expires=' + expires +
    (options.secure ? '; Secure' : '');
}

export function buildClearCookie(options = {}) {
  return ADMIN_COOKIE + '=' +
    '; Path=/; HttpOnly; SameSite=Strict; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT' +
    (options.secure ? '; Secure' : '');
}

export async function getSessionFromCookieHeader(cookieHeader, secret, expectedSubject) {
  const cookies = parseCookieHeader(cookieHeader);
  const token = cookies[ADMIN_COOKIE];
  if (!token) return null;
  return verifySessionToken(token, secret, expectedSubject);
}

/* ------------------------------------------------------ path/redirects */

/* Canonical form for access checks: URL-style separators, dot segments and
   duplicate slashes resolved, lower-cased. Decoded backslashes, `//` and
   `..` can otherwise point a Windows preview server at the same admin file
   while a naive prefix check sees a different path. */
export function canonicalPath(pathname) {
  let raw = String(pathname || '/').replace(/\\/g, '/');
  const parts = [];
  for (const segment of raw.split('/')) {
    if (!segment || segment === '.') continue;
    if (segment === '..') { parts.pop(); continue; }
    parts.push(segment);
  }
  return ('/' + parts.join('/')).toLowerCase();
}

export function isAdminArea(pathname) {
  const p = canonicalPath(pathname);
  return p === '/academy/admin' || p.startsWith('/academy/admin/');
}

export function isAdminApi(pathname) {
  const p = canonicalPath(pathname);
  return p === '/api/admin' || p.startsWith('/api/admin/');
}

export function isLoginAssetPath(pathname) {
  return LOGIN_ASSET_PATHS.has(canonicalPath(pathname));
}

export function isLoginDocumentPath(pathname) {
  return LOGIN_DOCUMENT_PATHS.has(canonicalPath(pathname));
}

/* Repository files that are server-only or developer-only. They must never be
   served as static assets: `lib/` holds server code and `.env.local` /
   `.admin-credentials.local.txt` hold local secrets. `api/` is excluded here
   because Vercel routes real `/api/auth/*` and `/api/admin/*` functions under
   it; the local preview servers block `api/` statically after API dispatch. */
const PRIVATE_TOP_LEVEL = new Set(['lib', 'qa', 'tools', 'node_modules', '.git', '.vercel', '.agents']);
const PRIVATE_ROOT_FILES = new Set([
  '/server.js', '/middleware.js', '/package.json', '/package-lock.json',
  '/vercel.json', '/skills-lock.json', '/readme.md',
  '/.gitignore', '/.vercelignore', '/.openclaw_tmp_main.js'
]);
const PRIVATE_ACADEMY_FILES = new Set(['/academy/spec.md', '/academy/readme.md']);

export function isPrivateRepoPath(pathname) {
  const p = canonicalPath(pathname);
  const first = p.split('/')[1] || '';
  if (!first) return false;
  if (PRIVATE_TOP_LEVEL.has(first)) return true;
  /* root dotfiles and dot-directories: .env.local, .env.*, .admin-credentials.local.txt, … */
  if (first.startsWith('.')) return true;
  if (PRIVATE_ROOT_FILES.has(p) || PRIVATE_ACADEMY_FILES.has(p)) return true;
  return false;
}

/* Local static servers call this after routing the real API endpoints. */
export function isPrivateStaticPath(pathname) {
  const first = canonicalPath(pathname).split('/')[1] || '';
  return first === 'api' || isPrivateRepoPath(pathname);
}

export function loginRedirectPath(pathname, search) {
  const target = (isAdminArea(pathname) ? pathname : ADMIN_HOME_PATH) + (search || '');
  return LOGIN_PAGE_PATH + '?next=' + encodeURIComponent(target);
}

/* Validates a post-login `next` value; only same-origin admin paths pass. */
export function safeAdminNext(next) {
  if (typeof next !== 'string' || next.length < 1 || next.length > 512) return ADMIN_HOME_PATH;
  if (next[0] !== '/' || next[1] === '/' || next.indexOf('\\') !== -1) return ADMIN_HOME_PATH;
  let parsed;
  try { parsed = new URL(next, 'https://admin.invalid'); } catch (e) { return ADMIN_HOME_PATH; }
  if (parsed.origin !== 'https://admin.invalid') return ADMIN_HOME_PATH;
  if (!isAdminArea(parsed.pathname) || isLoginAssetPath(parsed.pathname)) return ADMIN_HOME_PATH;
  return parsed.pathname + parsed.search + parsed.hash;
}
