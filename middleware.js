/* Vercel Routing Middleware: server-side gate for the academy admin panel.

   Runs before Vercel serves any admin page/asset or admin API. A request must
   carry a valid, unexpired session cookie signed with ADMIN_SESSION_SECRET.
   Fails closed when auth settings are absent.

   The matcher covers every path (not just /academy/admin/*) so a percent-
   encoded, duplicated-slash or dot-segment variant cannot slip past the
   matcher and then be decoded by the static file layer. Everything outside
   the admin tree passes straight through with next().
*/
import { next } from '@vercel/functions';
import {
  ADMIN_HOME_PATH,
  getSessionFromCookieHeader,
  isAdminApi,
  isAdminArea,
  isLoginAssetPath,
  isLoginDocumentPath,
  isPrivateRepoPath,
  loginRedirectPath
} from './lib/admin-auth.mjs';

export const config = {
  matcher: ['/(.*)']
};

const NO_INDEX = {
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff'
};

function redirect(location, status, extra) {
  return new Response(null, { status, headers: Object.assign({ Location: location }, extra || {}) });
}

function unauthorizedJson() {
  return new Response(JSON.stringify({ error: 'unauthorized', message: 'Authentication required.' }), {
    status: 401,
    headers: Object.assign({
      'Content-Type': 'application/json; charset=utf-8',
      'WWW-Authenticate': 'Cookie realm="Academy admin"'
    }, NO_INDEX)
  });
}

function decodedPathname(url) {
  let pathname = url.pathname || '/';
  try { pathname = decodeURIComponent(pathname); } catch (e) { /* keep raw */ }
  return pathname;
}

export default async function middleware(request) {
  const url = new URL(request.url);
  const pathname = decodedPathname(url);
  /* Never serve repo-only server sources, env files, QA tooling or agent config. */
  if (isPrivateRepoPath(pathname)) {
    return new Response('Not Found\n', {
      status: 404,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
      }
    });
  }
  const adminApi = isAdminApi(pathname);
  const adminArea = isAdminArea(pathname);
  const loginAsset = isLoginAssetPath(pathname);

  if (!adminApi && !adminArea) return next();

  const secret = String(process.env.ADMIN_SESSION_SECRET || '');
  const username = String(process.env.ADMIN_USERNAME || '').trim();
  const session = await getSessionFromCookieHeader(request.headers.get('cookie'), secret, username);

  if (adminApi) {
    if (!session) return unauthorizedJson();
    return next({ headers: NO_INDEX });
  }

  if (loginAsset) {
    if (session && isLoginDocumentPath(pathname)) {
      return redirect(new URL(ADMIN_HOME_PATH, url).toString(), 302, NO_INDEX);
    }
    return next({ headers: NO_INDEX });
  }

  if (session) return next({ headers: NO_INDEX });

  const method = request.method.toUpperCase();
  const accept = request.headers.get('accept') || '';
  const wantsHtml = (method === 'GET' || method === 'HEAD') && accept.includes('text/html');
  if (wantsHtml) {
    return redirect(new URL(loginRedirectPath(pathname, url.search), url).toString(), 302, NO_INDEX);
  }
  return new Response('Unauthorized\n', {
    status: 401,
    headers: Object.assign({
      'Content-Type': 'text/plain; charset=utf-8',
      'WWW-Authenticate': 'Cookie realm="Academy admin"'
    }, NO_INDEX)
  });
}
