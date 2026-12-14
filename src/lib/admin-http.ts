import type { APIContext, APIRoute } from 'astro';
import { FormError } from './admin-errors';
import { OrderError } from './orders';

export const FLASH = 'jm_flash';
const MAX_BODY = 6 * 1024 * 1024;

/** Only same-site admin paths are valid redirect targets (prevents open redirects). */
export const safeBack = (v: unknown, fallback: string) =>
  typeof v === 'string' && /^\/admin(\/[A-Za-z0-9_\-./]*)?(\?[A-Za-z0-9_\-=&%.]*)?$/.test(v) && !v.includes('//') ? v : fallback;

export function flash(ctx: Pick<APIContext, 'cookies'>, type: 'ok' | 'err', message: string) {
  ctx.cookies.set(FLASH, JSON.stringify({ t: type, m: message }), { path: '/admin', maxAge: 60, httpOnly: true, sameSite: 'strict' });
}

/**
 * Wraps an admin form POST: parses the form, runs the handler, then redirects back with a one-time message.
 * Authentication is enforced by src/middleware.ts before this ever runs; cross-site form posts are
 * rejected by Astro's Origin check, and the session cookie is SameSite=Strict.
 */
export function formRoute(fallback: string, handler: (ctx: APIContext, fd: FormData) => Promise<{ to?: string; ok: string }> | { to?: string; ok: string }): APIRoute {
  return async (ctx) => {
    let back = fallback, fd: FormData | undefined;
    try {
      const len = Number(ctx.request.headers.get('content-length') ?? 0);
      if (len > MAX_BODY) throw new FormError('That upload is too large.');
      fd = await ctx.request.formData();
      back = safeBack(fd.get('_back'), fallback);
      const r = await handler(ctx, fd);
      flash(ctx, 'ok', r.ok);
      return ctx.redirect(r.to ?? back, 303);
    } catch (e) {
      if (e instanceof FormError || e instanceof OrderError) { flash(ctx, 'err', e.message); return ctx.redirect(back, 303); }
      if (e instanceof TypeError) { flash(ctx, 'err', 'The form could not be read. Please try again.'); return ctx.redirect(back, 303); }
      console.error(e);
      flash(ctx, 'err', 'Something went wrong. Nothing was saved.');
      return ctx.redirect(back, 303);
    }
  };
}

/** Reads and clears the one-time message left by the last form action. Call from a page's frontmatter. */
export function takeFlash(cookies: APIContext['cookies']): { t: 'ok' | 'err'; m: string } | null {
  const c = cookies.get(FLASH);
  if (!c) return null;
  cookies.delete(FLASH, { path: '/admin' });
  try { const v = c.json() as { t?: string; m?: string }; return v && typeof v.m === 'string' ? { t: v.t === 'err' ? 'err' : 'ok', m: v.m } : null; } catch { return null; }
}
