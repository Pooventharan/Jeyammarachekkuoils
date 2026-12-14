import { defineMiddleware } from 'astro:middleware';
import { SESSION_COOKIE, verifySession } from './lib/auth';
import { LANG_COOKIE, toLang } from './i18n';

// Customer, order and admin responses must never be stored by browsers, proxies or the service worker.
const PRIVATE = [/^\/api(\/|$)/, /^\/checkout(\/|$)/, /^\/order(\/|$)/, /^\/admin(\/|$)/];
const ADMIN_PAGE = /^\/admin(\/|$)/;
const ADMIN_API = /^\/api\/admin(\/|$)/;
const OPEN = new Set(['/admin/login', '/api/admin/login']); // the only admin URLs reachable without a session

export const onRequest = defineMiddleware(async (context, next) => {
  const path = context.url.pathname.replace(/\/+$/, '') || '/';
  // Tamil unless the visitor chose English. Pages read this; nothing about the choice is personal data.
  context.locals.lang = toLang(context.cookies.get(LANG_COOKIE)?.value);
  const isAdminPage = ADMIN_PAGE.test(path), isAdminApi = ADMIN_API.test(path);

  if ((isAdminPage || isAdminApi) && !OPEN.has(path)) {
    if (!verifySession(context.cookies.get(SESSION_COOKIE)?.value)) {
      const denied = isAdminApi
        ? new Response(JSON.stringify({ error: 'unauthorized', message: 'Admin login required.' }), { status: 401, headers: { 'Content-Type': 'application/json' } })
        : context.redirect('/admin/login');
      denied.headers.set('Cache-Control', 'no-store');
      return denied;
    }
    context.locals.admin = true;
  }

  const response = await next();
  if (PRIVATE.some((re) => re.test(path))) {
    response.headers.set('Cache-Control', 'no-store');
    response.headers.set('X-Robots-Tag', 'noindex, nofollow');
  }
  // The same URL renders differently per language, so shared caches must not mix them.
  response.headers.append('Vary', 'Cookie');
  response.headers.set('Content-Language', context.locals.lang);
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('Referrer-Policy', 'same-origin');
  return response;
});
