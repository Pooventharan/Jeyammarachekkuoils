import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { ADMIN_PASSWORD, ADMIN_USERNAME, SESSION_SECRET } from 'astro:env/server';

export const SESSION_COOKIE = 'jm_admin';
const TTL_SECONDS = 8 * 60 * 60;

/** Fail closed: no login is possible unless real credentials and a strong signing secret are configured. */
export const authConfigured = () =>
  !!ADMIN_USERNAME && !!ADMIN_PASSWORD && ADMIN_PASSWORD !== 'change-me' && !!SESSION_SECRET && SESSION_SECRET.length >= 32 && !SESSION_SECRET.startsWith('change-me');

const sign = (payload: string) => createHmac('sha256', SESSION_SECRET!).update(payload).digest('base64url');
const digest = (s: string) => createHash('sha256').update(s).digest();

export function createSession(): string {
  const payload = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + TTL_SECONDS, n: randomBytes(8).toString('hex') })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

export function verifySession(token: string | undefined): boolean {
  if (!token || !authConfigured()) return false;
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return false;
  const given = Buffer.from(parts[1]), expected = Buffer.from(sign(parts[0]));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return false;
  try {
    const { exp } = JSON.parse(Buffer.from(parts[0], 'base64url').toString());
    return typeof exp === 'number' && exp > Date.now() / 1000;
  } catch { return false; }
}

export function checkCredentials(username: string, password: string): boolean {
  if (!authConfigured()) return false;
  // Both comparisons always run, on fixed-length digests, so timing reveals nothing.
  const u = timingSafeEqual(digest(username), digest(ADMIN_USERNAME!));
  const p = timingSafeEqual(digest(password), digest(ADMIN_PASSWORD!));
  return u && p;
}

export const sessionCookieOptions = (secure: boolean) => ({ httpOnly: true, sameSite: 'strict' as const, secure, path: '/', maxAge: TTL_SECONDS });
export const isSecureRequest = (url: URL, request: Request) => url.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https';
