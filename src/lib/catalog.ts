import { getDb } from './db';

export interface Pack { id: number; label: string; pricePaise: number }
export interface Product {
  id: number; slug: string; name: string; nameTa: string | null;
  description: string; descriptionTa: string | null; imagePath: string | null; packs: Pack[];
}

interface ProductRow { id: number; slug: string; name: string; name_ta: string | null; description: string; description_ta: string | null; image_path: string | null }
interface PackRow { id: number; product_id: number; label: string; price_paise: number }

function attachPacks(rows: ProductRow[]): Product[] {
  const db = getDb();
  const packStmt = db.prepare('SELECT id, product_id, label, price_paise FROM pack_sizes WHERE product_id = ? AND is_active = 1 ORDER BY sort_order, id');
  return rows
    .map((r) => ({
      id: r.id, slug: r.slug, name: r.name, nameTa: r.name_ta, description: r.description, descriptionTa: r.description_ta, imagePath: r.image_path,
      packs: (packStmt.all(r.id) as PackRow[]).map((p) => ({ id: p.id, label: p.label, pricePaise: p.price_paise })),
    }))
    .filter((p) => p.packs.length > 0);
}

export function listProducts(): Product[] {
  const rows = getDb().prepare('SELECT id, slug, name, name_ta, description, description_ta, image_path FROM products WHERE is_active = 1 ORDER BY sort_order, id').all() as ProductRow[];
  return attachPacks(rows);
}

export function getProduct(slug: string): Product | undefined {
  const row = getDb().prepare('SELECT id, slug, name, name_ta, description, description_ta, image_path FROM products WHERE slug = ? AND is_active = 1').get(slug) as ProductRow | undefined;
  return row ? attachPacks([row])[0] : undefined;
}
