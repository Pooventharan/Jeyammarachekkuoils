import type { APIRoute } from 'astro';
import { getDb } from '../../../../lib/db';
import { saveDelivery } from '../../../../lib/orders';
import { allow, handleError, json, readJson } from '../../../../lib/http';

export const PATCH: APIRoute = async ({ request, params, clientAddress }) => {
  try {
    if (!allow(`delivery:${clientAddress}`, 30, 10 * 60_000)) return json(429, { error: 'rate_limited', message: 'Too many attempts. Please wait a few minutes.' });
    saveDelivery(getDb(), params.orderNumber ?? '', await readJson(request));
    return json(200, { ok: true });
  } catch (e) { return handleError(e); }
};
