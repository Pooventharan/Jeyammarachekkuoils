import type { APIRoute } from 'astro';
import { LANG_COOKIE } from '../../i18n';

export const prerender = false;

/** Only same-site paths: never an absolute URL or a protocol-relative "//host". */
function safeNext(raw: string | null, origin: string): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\')) return '/';
  try {
    const u = new URL(raw, origin);
    return u.origin === origin ? u.pathname + u.search + u.hash : '/';
  } catch { return '/'; }
}

// GET /api/lang?to=ta|en&next=/path remembers the choice for a year and sends the visitor back.
export const GET: APIRoute = ({ url, cookies, redirect }) => {
  const to = url.searchParams.get('to');
  if (to === 'ta' || to === 'en') cookies.set(LANG_COOKIE, to, { path: '/', maxAge: 60 * 60 * 24 * 365, sameSite: 'lax', httpOnly: true, secure: url.protocol === 'https:' });
  return redirect(safeNext(url.searchParams.get('next'), url.origin), 303);
};
