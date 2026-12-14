import sharp from 'sharp';
import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, unlinkSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { FormError } from './admin-errors';

export const UPLOAD_DIR = () => resolve(process.env.UPLOAD_DIR ?? './public/uploads/products');
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const ALLOWED_FORMATS = new Set(['jpeg', 'png', 'webp']);
export const UPLOAD_NAME = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$/;

/**
 * Validates by actually decoding the image (not by trusting the file name or declared MIME type),
 * then re-encodes to a clean WebP. This strips EXIF/metadata and any payload hidden in the file.
 */
export async function saveProductImage(file: File): Promise<string> {
  if (!file || file.size === 0) throw new FormError('Choose a photo to upload.');
  if (file.size > MAX_UPLOAD_BYTES) throw new FormError('That photo is larger than 4 MB. Choose a smaller one.');
  const input = Buffer.from(await file.arrayBuffer());
  let meta;
  try { meta = await sharp(input, { limitInputPixels: 40_000_000 }).metadata(); }
  catch { throw new FormError('That file is not a valid image. Use a JPEG, PNG or WebP photo.'); }
  if (!meta.format || !ALLOWED_FORMATS.has(meta.format)) throw new FormError('Only JPEG, PNG or WebP photos are allowed.');
  if ((meta.width ?? 0) < 200 || (meta.height ?? 0) < 200) throw new FormError('The photo is too small. Use at least 200 × 200 pixels.');
  let out: Buffer;
  try { out = await sharp(input, { limitInputPixels: 40_000_000 }).rotate().resize({ width: 1600, withoutEnlargement: true }).webp({ quality: 80 }).toBuffer(); }
  catch { throw new FormError('That photo could not be processed. Try another one.'); }
  const dir = UPLOAD_DIR();
  mkdirSync(dir, { recursive: true });
  const name = `${randomUUID()}.webp`;
  writeFileSync(join(dir, name), out);
  return `/uploads/products/${name}`;
}

/** Deletes an uploaded file. Only ever touches files this module created (strict name check). */
export function deleteUploaded(publicPath: string | null | undefined) {
  const m = /^\/uploads\/products\/([^/]+)$/.exec(publicPath ?? '');
  if (!m || !UPLOAD_NAME.test(m[1])) return;
  const full = join(UPLOAD_DIR(), m[1]);
  try { if (existsSync(full)) unlinkSync(full); } catch { /* already gone */ }
}

export function readUpload(name: string): Buffer | null {
  if (!UPLOAD_NAME.test(name)) return null;
  try { return readFileSync(join(UPLOAD_DIR(), name)); } catch { return null; }
}
