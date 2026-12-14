import { OrderError } from './orders';

export const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

/** Requires application/json (browsers can't send it cross-site without a CORS preflight) and a small body. */
export async function readJson(request: Request): Promise<unknown> {
  if (!(request.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) throw new OrderError('bad_content_type', 'Send JSON.', 415);
  const text = await request.text();
  if (text.length > 20_000) throw new OrderError('too_large', 'Request too large.', 413);
  try { return JSON.parse(text); } catch { throw new OrderError('bad_json', 'Invalid JSON.'); }
}

export function handleError(e: unknown) {
  if (e instanceof OrderError) return json(e.status, { error: e.code, message: e.message, ...e.extra });
  console.error(e);
  return json(500, { error: 'server_error', message: 'Something went wrong. Please try again.' });
}

const hits = new Map<string, number[]>();
/** Tiny in-memory limiter (single-process deployment). Returns true if the call is allowed. */
export function allow(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) { hits.set(key, recent); return false; }
  recent.push(now); hits.set(key, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
  return true;
}
