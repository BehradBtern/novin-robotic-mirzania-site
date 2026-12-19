/* Node-request gate shared by server.js and qa/lib.mjs's static server.

   Returns true when it has answered the request (API call, redirect or 401),
   false when a static file may be served. Keeping this in one place means the
   local preview, the QA harness and the production middleware enforce the same
   access rules.
*/
import {
  ADMIN_HOME_PATH,
  getSessionFromCookieHeader,
  isAdminApi,
  isAdminArea,
  isLoginAssetPath,
  isLoginDocumentPath,
  loginRedirectPath
} from './admin-auth.mjs';
import { handleAdminApi, getRequestSession } from './admin-api.mjs';

const AUTH_CONFIG_ERROR = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
const NO_INDEX = {
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff'
};

function decodePathname(pathname) {
  try { return decodeURIComponent(pathname); } catch (e) { return pathname; }
}

function redirect(res, location, status, extra) {
  res.writeHead(status, Object.assign({ Location: location }, extra || {}));
  res.end();
}

export async function handleAdminRequest(req, res, url) {
  const pathname = decodePathname(url.pathname || '/');
  const isApi = pathname === '/api/auth' || pathname.startsWith('/api/auth/') || isAdminApi(pathname);

  if (isApi) {
    /* Protect unknown /api/admin/* paths too; the dispatcher would otherwise
       reveal whether an endpoint exists to an unauthenticated caller. */
    if (isAdminApi(pathname)) {
      const session = await getRequestSession(req);
      if (!session) {
        res.writeHead(401, Object.assign({
          'Content-Type': 'application/json; charset=utf-8',
          'WWW-Authenticate': 'Cookie realm="Academy admin"'
        }, AUTH_CONFIG_ERROR));
        res.end(JSON.stringify({ error: 'unauthorized', message: 'Authentication required.' }));
        return true;
      }
    }
    await handleAdminApi(req, res, pathname);
    return true;
  }

  if (!isAdminArea(pathname)) return false;

  const session = await getRequestSession(req);

  if (isLoginAssetPath(pathname)) {
    if (session && isLoginDocumentPath(pathname)) {
      redirect(res, ADMIN_HOME_PATH, 302, NO_INDEX);
      return true;
    }
    return false;
  }

  if (session) return false;

  const method = String(req.method || 'GET').toUpperCase();
  const accept = String(req.headers.accept || '');
  const wantsHtml = (method === 'GET' || method === 'HEAD') && accept.includes('text/html');
  if (wantsHtml) {
    redirect(res, loginRedirectPath(pathname, url.search || ''), 302, NO_INDEX);
    return true;
  }

  res.writeHead(401, Object.assign({
    'Content-Type': 'text/plain; charset=utf-8',
    'WWW-Authenticate': 'Cookie realm="Academy admin"'
  }, NO_INDEX));
  res.end('Unauthorized\n');
  return true;
}

/* Used by static handlers that want to mark authenticated admin files. */
export function adminFileHeaders(pathname) {
  return isAdminArea(pathname) ? NO_INDEX : null;
}
