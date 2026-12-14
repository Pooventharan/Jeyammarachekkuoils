import type { APIRoute } from 'astro';
import { authConfigured, checkCredentials, createSession, isSecureRequest, SESSION_COOKIE, sessionCookieOptions } from '../../../lib/auth';
import { allow } from '../../../lib/http';
import { flash } from '../../../lib/admin-http';

export const POST: APIRoute = async (ctx) => {
  const fail = (msg: string) => { flash(ctx, 'err', msg); return ctx.redirect('/admin/login', 303); };
  if (!authConfigured()) return fail('Admin login is not set up on this server. Set ADMIN_USERNAME, ADMIN_PASSWORD and SESSION_SECRET.');
  if (!allow(`login:${ctx.clientAddress}`, 5, 15 * 60_000)) return fail('Too many attempts. Wait 15 minutes and try again.');
  let username = '', password = '';
  try { const fd = await ctx.request.formData(); username = String(fd.get('username') ?? '').slice(0, 200); password = String(fd.get('password') ?? '').slice(0, 200); } catch { return fail('Enter your username and password.'); }
  if (!checkCredentials(username, password)) return fail('Wrong username or password.');
  ctx.cookies.set(SESSION_COOKIE, createSession(), sessionCookieOptions(isSecureRequest(ctx.url, ctx.request)));
  return ctx.redirect('/admin', 303);
};
