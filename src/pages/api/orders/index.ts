import type { APIRoute } from 'astro';
import { getDb } from '../../../lib/db';
import { createOrder } from '../../../lib/orders';
import { allow, handleError, json, readJson } from '../../../lib/http';

export const POST: APIRoute = async ({ request, clientAddress }) => {
  try {
    if (!allow(`order:${clientAddress}`, 10, 10 * 60_000)) return json(429, { error: 'rate_limited', message: 'Too many orders from this device. Please wait a few minutes.' });
    const result = createOrder(getDb(), await readJson(request));
    return json(201, result);
  } catch (e) { return handleError(e); }
};
