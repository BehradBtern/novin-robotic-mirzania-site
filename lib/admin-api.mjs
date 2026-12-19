/* =========================================================================
   Academy admin API (Node request/response handlers).

   Exposed as Vercel Functions from `api/auth/*` and `api/admin/*`, and reused
   by the local preview servers so QA exercises the real auth code.

   Security model:
     - Credentials come from environment variables; only a PBKDF2-SHA256 hash
       of the password is stored server-side.
     - A successful sign-in sets an HMAC-SHA256 signed, HttpOnly, SameSite=Strict
       session cookie. Vercel deployments add Secure automatically.
     - Sign-in failures are rate-limited per client IP + username and per IP.
     - State-changing requests require a JSON body and a same-origin Origin /
       Sec-Fetch-Site; cross-site requests are refused.
     - Fail closed: if any auth setting is missing or malformed, sign-in is 503
       and admin pages stay locked.
   ========================================================================= */

import { randomUUID } from 'node:crypto';
import {
  ADMIN_COOKIE,
  DEFAULT_SESSION_TTL_SECONDS,
  MIN_SESSION_SECRET_LENGTH,
  buildClearCookie,
  buildSessionCookie,
  createSessionToken,
  getSessionFromCookieHeader,
  isAdminApi,
  isValidPasswordHash,
  parseCookieHeader,
  timingSafeEqualString,
  verifyPassword
} from './admin-auth.mjs';

const MAX_BODY_BYTES = 4096;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_ACCOUNT_FAILURES = 5;
const MAX_IP_FAILURES = 30;
const MAX_BUCKETS = 10000;

/* A valid-format placeholder hash so a wrong username still pays for PBKDF2. */
const DUMMY_PASSWORD_HASH = 'pbkdf2_sha256$210000$' + 'A'.repeat(22) + '$' + 'A'.repeat(43);

const buckets = new Map();

/* --------------------------------------------------------------- config */

function readConfig() {
  const username = String(process.env.ADMIN_USERNAME || '').trim();
  const passwordHash = String(process.env.ADMIN_PASSWORD_HASH || '').trim();
  const secret = String(process.env.ADMIN_SESSION_SECRET || '');
  const rawTtl = Number(process.env.ADMIN_SESSION_TTL_SECONDS || DEFAULT_SESSION_TTL_SECONDS);
  const ttlSeconds = Number.isFinite(rawTtl) && rawTtl >= 300 && rawTtl <= 86400
    ? Math.floor(rawTtl)
    : DEFAULT_SESSION_TTL_SECONDS;
  const configured = username.length >= 1 && username.length <= 120 &&
    isValidPasswordHash(passwordHash) &&
    secret.length >= MIN_SESSION_SECRET_LENGTH;
  return { username, passwordHash, secret, ttlSeconds, configured };
}

function isSecureRequest(req) {
  const override = String(process.env.ADMIN_COOKIE_SECURE || '').toLowerCase();
  if (override === '1' || override === 'true') return true;
  if (override === '0' || override === 'false') return false;
  if (process.env.VERCEL) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  return proto === 'https';
}

/* ------------------------------------------------------------- responses */

const BASE_HEADERS = {
  'Cache-Control': 'no-store',
  'Pragma': 'no-cache',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer'
};

function sendJson(res, status, body, extraHeaders) {
  if (res.writableEnded) return;
  const headers = Object.assign({
    'Content-Type': 'application/json; charset=utf-8'
  }, BASE_HEADERS, extraHeaders || {});
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
}

function methodNotAllowed(res, allow) {
  sendJson(res, 405, { error: 'method_not_allowed', message: 'Method not allowed.' }, { Allow: allow });
}

function unauthorized(res, clearCookie) {
  const extra = { 'WWW-Authenticate': 'Cookie realm="Academy admin"' };
  if (clearCookie) extra['Set-Cookie'] = clearCookie;
  sendJson(res, 401, { error: 'unauthorized', message: 'Authentication required.' }, extra);
}

/* ---------------------------------------------------------- request data */

function requestOriginAllowed(req) {
  const fetchSite = String(req.headers['sec-fetch-site'] || '').trim().toLowerCase();
  if (fetchSite && fetchSite !== 'same-origin' && fetchSite !== 'none') return false;
  const origin = req.headers.origin;
  if (origin === undefined || origin === '') return true; // non-browser client
  if (typeof origin !== 'string' || origin === 'null') return false;
  const forced = String(process.env.ADMIN_ORIGIN || '').trim();
  if (forced) return origin === forced;
  let parsed;
  try { parsed = new URL(origin); } catch (e) { return false; }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
  const hosts = [];
  for (const value of [req.headers['x-forwarded-host'], req.headers.host]) {
    if (!value) continue;
    for (const part of String(value).split(',')) {
      const host = part.trim().toLowerCase();
      if (host) hosts.push(host);
    }
  }
  return hosts.indexOf(parsed.host.toLowerCase()) !== -1;
}

function clientIp(req) {
  if (process.env.VERCEL) {
    const real = req.headers['x-real-ip'];
    if (typeof real === 'string' && real.trim()) return real.trim();
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string') {
      const first = forwarded.split(',')[0].trim();
      if (first) return first;
    }
  }
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const fail = (status, code) => reject(Object.assign(new Error(code), { status, code }));

    let raw = '';
    if (req.body !== undefined && req.body !== null) {
      if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
        resolve(req.body);
        return;
      }
      raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : String(req.body);
      if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) return fail(413, 'Payload too large.');
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fail(400, 'Invalid JSON body.');
        resolve(parsed);
      } catch (e) { fail(400, 'Invalid JSON body.'); }
      return;
    }

    let settled = false;
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        settled = true;
        try { req.resume(); } catch (e) { /* ignore */ }
        fail(413, 'Payload too large.');
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      raw = Buffer.concat(chunks).toString('utf8');
      if (!raw.trim()) return fail(400, 'Request body is required.');
      try {
        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return fail(400, 'Invalid JSON body.');
        resolve(parsed);
      } catch (e) { fail(400, 'Invalid JSON body.'); }
    });
    req.on('error', () => {
      if (settled) return;
      settled = true;
      fail(400, 'Could not read request body.');
    });
  });
}

/* ------------------------------------------------------------ rate limit */

function nowMs() { return Date.now(); }

function pruneBuckets(now) {
  if (buckets.size <= MAX_BUCKETS) return;
  for (const [key, entry] of buckets) {
    if (entry.resetAt <= now && entry.lockedUntil <= now) buckets.delete(key);
  }
  while (buckets.size > MAX_BUCKETS) {
    const first = buckets.keys().next();
    if (first.done) break;
    buckets.delete(first.value);
  }
}

function getBucket(key, now) {
  const entry = buckets.get(key);
  if (!entry) return null;
  if (entry.resetAt <= now && entry.lockedUntil <= now) {
    buckets.delete(key);
    return null;
  }
  return entry;
}

function retryAfterFor(keys) {
  const now = nowMs();
  let until = 0;
  for (const key of keys) {
    const entry = getBucket(key, now);
    if (entry && entry.lockedUntil > now && entry.lockedUntil > until) until = entry.lockedUntil;
  }
  return until > now ? Math.max(1, Math.ceil((until - now) / 1000)) : 0;
}

function recordFailure(key, limit) {
  const now = nowMs();
  pruneBuckets(now);
  let entry = getBucket(key, now);
  if (!entry) {
    entry = { count: 0, resetAt: now + RATE_WINDOW_MS, lockedUntil: 0 };
    buckets.set(key, entry);
  }
  entry.count += 1;
  if (entry.count >= limit) {
    entry.lockedUntil = now + RATE_WINDOW_MS;
    entry.resetAt = entry.lockedUntil + 1;
  }
  return entry;
}

function failureResponse(res, ip, accountKey) {
  const account = recordFailure(accountKey, MAX_ACCOUNT_FAILURES);
  const address = recordFailure(ip, MAX_IP_FAILURES);
  const now = nowMs();
  const until = Math.max(account.lockedUntil, address.lockedUntil);
  if (until > now) {
    const retryAfter = Math.max(1, Math.ceil((until - now) / 1000));
    sendJson(res, 429, {
      error: 'rate_limited',
      message: 'Too many sign-in attempts. Try again later.'
    }, { 'Retry-After': String(retryAfter) });
    return;
  }
  sendJson(res, 401, {
    error: 'invalid_credentials',
    message: 'Incorrect username or password.'
  });
}

/* Test-only reset so the acceptance suite can exercise lockout without
   leaking state into later sign-ins. Never exposed over HTTP. */
export function resetRateLimits() {
  buckets.clear();
}

/* -------------------------------------------------------------- handlers */

export async function handleLogin(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, 'POST');
  if (!requestOriginAllowed(req)) {
    return sendJson(res, 403, { error: 'forbidden', message: 'Request origin is not allowed.' });
  }
  const contentType = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (contentType !== 'application/json') {
    return sendJson(res, 415, { error: 'unsupported_media_type', message: 'Send JSON.' });
  }

  const config = readConfig();
  if (!config.configured) {
    console.error('[admin-auth] sign-in unavailable: ADMIN_USERNAME, ADMIN_PASSWORD_HASH or ADMIN_SESSION_SECRET is missing or invalid');
    return sendJson(res, 503, { error: 'not_configured', message: 'Admin sign-in is not configured on this deployment.' });
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (err) {
    const status = err && err.status ? err.status : 400;
    return sendJson(res, status, { error: 'invalid_request', message: status === 413 ? 'Payload too large.' : 'Invalid request body.' });
  }

  const username = typeof body.username === 'string' ? body.username.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  if (!username || !password || username.length > 120 || password.length > 256) {
    return sendJson(res, 400, { error: 'invalid_request', message: 'Enter your username and password.' });
  }

  const ip = clientIp(req);
  const ipKey = 'ip|' + ip;
  const accountKey = 'acct|' + ip + '|' + username.toLowerCase();
  const retryAfter = retryAfterFor([ipKey, accountKey]);
  if (retryAfter) {
    return sendJson(res, 429, {
      error: 'rate_limited',
      message: 'Too many sign-in attempts. Try again later.'
    }, { 'Retry-After': String(retryAfter) });
  }

  /* Always derive a PBKDF2 hash, even for an unknown username, so timing
     does not reveal which half was wrong. */
  const storedHash = isValidPasswordHash(config.passwordHash) ? config.passwordHash : DUMMY_PASSWORD_HASH;
  const passwordOk = await verifyPassword(password, storedHash);
  const usernameOk = timingSafeEqualString(username, config.username);
  if (!passwordOk || !usernameOk) {
    return failureResponse(res, ipKey, accountKey);
  }

  buckets.delete(accountKey);
  const now = Math.floor(nowMs() / 1000);
  const token = await createSessionToken(config.username, config.secret, {
    ttlSeconds: config.ttlSeconds,
    now,
    jti: randomUUID()
  });
  sendJson(res, 200, {
    ok: true,
    user: config.username,
    expiresAt: new Date((now + config.ttlSeconds) * 1000).toISOString()
  }, {
    'Set-Cookie': buildSessionCookie(token, {
      secure: isSecureRequest(req),
      maxAge: config.ttlSeconds,
      now: now * 1000
    })
  });
}

export function handleLogout(req, res) {
  if (req.method !== 'POST') return methodNotAllowed(res, 'POST');
  if (!requestOriginAllowed(req)) {
    return sendJson(res, 403, { error: 'forbidden', message: 'Request origin is not allowed.' });
  }
  sendJson(res, 200, { ok: true }, {
    'Set-Cookie': buildClearCookie({ secure: isSecureRequest(req) })
  });
}

export async function getRequestSession(req) {
  const config = readConfig();
  if (!config.configured) return null;
  if (!req || !req.headers) return null;
  return getSessionFromCookieHeader(req.headers.cookie, config.secret, config.username);
}

export async function handleSession(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return methodNotAllowed(res, 'GET, HEAD');
  const config = readConfig();
  if (!config.configured) {
    return sendJson(res, 503, { authenticated: false, error: 'not_configured' });
  }
  const session = await getSessionFromCookieHeader(req.headers.cookie, config.secret, config.username);
  if (!session) {
    const cookies = parseCookieHeader(req.headers.cookie || '');
    const hadCookie = Object.prototype.hasOwnProperty.call(cookies, ADMIN_COOKIE);
    if (req.method === 'HEAD') {
      res.writeHead(401, Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, BASE_HEADERS));
      res.end();
      return;
    }
    const extra = Object.assign({ 'WWW-Authenticate': 'Cookie realm="Academy admin"' }, hadCookie ? { 'Set-Cookie': buildClearCookie({ secure: isSecureRequest(req) }) } : {});
    sendJson(res, 401, { authenticated: false }, extra);
    return;
  }
  if (req.method === 'HEAD') {
    res.writeHead(200, Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, BASE_HEADERS));
    res.end();
    return;
  }
  sendJson(res, 200, {
    authenticated: true,
    user: session.sub,
    expiresAt: new Date(session.exp * 1000).toISOString()
  });
}

export async function handleAdminStatus(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return methodNotAllowed(res, 'GET, HEAD');
  const session = await getRequestSession(req);
  if (!session) {
    if (req.method === 'HEAD') {
      res.writeHead(401, BASE_HEADERS);
      res.end();
      return;
    }
    return unauthorized(res);
  }
  if (req.method === 'HEAD') {
    res.writeHead(200, Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, BASE_HEADERS));
    res.end();
    return;
  }
  sendJson(res, 200, {
    ok: true,
    scope: 'academy-admin',
    user: session.sub,
    expiresAt: new Date(session.exp * 1000).toISOString()
  });
}

/* Node-route dispatcher used by server.js and the QA static server. */
export async function handleAdminApi(req, res, pathname) {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/g, '') : pathname;
  if (path === '/api/auth/login') return handleLogin(req, res);
  if (path === '/api/auth/logout') return handleLogout(req, res);
  if (path === '/api/auth/session') return handleSession(req, res);

  if (isAdminApi(path)) {
    const session = await getRequestSession(req);
    if (!session) return unauthorized(res);
    if (path === '/api/admin/status') return handleAdminStatus(req, res);
    return sendJson(res, 404, { error: 'not_found', message: 'Not found.' });
  }

  if (path === '/api/auth' || path.startsWith('/api/auth/')) {
    return sendJson(res, 404, { error: 'not_found', message: 'Not found.' });
  }
  return sendJson(res, 404, { error: 'not_found', message: 'Not found.' });
}
