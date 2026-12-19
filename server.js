/* Zero-dependency local preview server.
   Usage: node server.js   (then open http://localhost:8080/)
   Change the port with the PORT environment variable.

   Mirrors Vercel's clean URLs for HTML pages and runs the shared admin auth
   gate (lib/admin-server.mjs) before any /academy/admin resource is served. */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleAdminRequest } from './lib/admin-server.mjs';
import { isAdminArea, isPrivateStaticPath } from './lib/admin-auth.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = process.env.PORT ? Number(process.env.PORT) : 8080;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.woff2': 'font/woff2',
  '.md': 'text/markdown; charset=utf-8'
};

/* Load local-only secrets (ignored by git and Vercel) without overwriting
   values already set in the process environment. */
function loadLocalEnv() {
  const file = path.join(ROOT, '.env.local');
  if (!fs.existsSync(file)) return;
  let text = '';
  try { text = fs.readFileSync(file, 'utf8'); } catch (e) { return; }
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!match) continue;
    const key = match[1];
    if (process.env[key] !== undefined) continue;
    let value = match[2].trim();
    if (value.length >= 2 && ((value[0] === '"' && value.endsWith('"')) || (value[0] === "'" && value.endsWith("'")))) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}

function resolveFile(pathname) {
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch (e) { return null; }
  if (decoded.indexOf('\0') !== -1) return null;
  const base = path.normalize(path.join(ROOT, decoded));
  if (base !== ROOT && !base.startsWith(ROOT + path.sep)) return null;

  const candidates = [];
  if (decoded === '/' || decoded.endsWith('/')) {
    candidates.push(path.join(base, 'index.html'));
  } else {
    candidates.push(base);
    if (!path.extname(base)) {
      candidates.push(base + '.html');
      candidates.push(path.join(base, 'index.html'));
    }
  }
  for (const candidate of candidates) {
    try {
      if (fs.statSync(candidate).isFile()) return { file: candidate, pathname: decoded };
    } catch (e) { /* try the next candidate */ }
  }
  return null;
}

function sendBranded404(res) {
  fs.readFile(path.join(ROOT, '404.html'), (err, page) => {
    res.writeHead(404, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    });
    res.end(err ? 'Not found' : page);
  });
}

loadLocalEnv();

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');

    /* API routes and the server-side admin gate run before static files. */
    if (await handleAdminRequest(req, res, url)) return;

    let staticPath = url.pathname;
    try { staticPath = decodeURIComponent(staticPath); } catch (e) { /* keep raw */ }
    if (isPrivateStaticPath(staticPath)) { sendBranded404(res); return; }

    const resolved = resolveFile(url.pathname);
    if (!resolved) {
      const wantsHtml = (req.headers.accept || '').includes('text/html');
      const noExtension = !path.extname(url.pathname);
      if (wantsHtml && noExtension) { sendBranded404(res); return; }
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end('Not found: ' + url.pathname);
      return;
    }

    fs.readFile(resolved.file, (err, data) => {
      if (err) {
        res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Server error');
        return;
      }
      const headers = {
        'Content-Type': MIME[path.extname(resolved.file).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-store'
      };
      if (isAdminArea(resolved.pathname)) {
        headers['Cache-Control'] = 'private, no-store';
        headers['X-Robots-Tag'] = 'noindex, nofollow';
      }
      res.writeHead(200, headers);
      res.end(data);
    });
  } catch (e) {
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Server error');
  }
});

server.listen(PORT, () => {
  console.log('Serving ' + ROOT + ' on http://localhost:' + PORT + '/');
});
