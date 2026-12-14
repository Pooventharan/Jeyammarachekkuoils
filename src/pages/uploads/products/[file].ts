import type { APIRoute } from 'astro';
import { readUpload } from '../../../lib/uploads';

// Serves admin-uploaded product photos from UPLOAD_DIR (works for a persistent volume outside the build).
export const GET: APIRoute = ({ params }) => {
  const data = readUpload(params.file ?? '');
  if (!data) return new Response('Not found', { status: 404 });
  // File names are random UUIDs and never reused, so they can be cached forever. These are public product photos.
  return new Response(new Uint8Array(data), { headers: { 'Content-Type': 'image/webp', 'Cache-Control': 'public, max-age=31536000, immutable' } });
};
