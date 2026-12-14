// Browser-only cart. Prices here are for display; the server re-prices every order (Phase 3).
export interface CartItem { packId: number; slug: string; name: string; nameTa?: string; label: string; pricePaise: number; qty: number }

const KEY = 'jm_cart_v1';
const MAX_QTY = 99;

function valid(i: unknown): i is CartItem {
  const o = i as CartItem;
  return !!o && Number.isInteger(o.packId) && typeof o.slug === 'string' && typeof o.name === 'string' &&
    typeof o.label === 'string' && Number.isInteger(o.pricePaise) && o.pricePaise > 0 &&
    Number.isInteger(o.qty) && o.qty > 0 && o.qty <= MAX_QTY;
}

export function getCart(): CartItem[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter(valid) : [];
  } catch { return []; }
}

function save(items: CartItem[]) {
  try { localStorage.setItem(KEY, JSON.stringify(items)); } catch { /* storage unavailable */ }
  window.dispatchEvent(new CustomEvent('cart:change'));
}

export function addItem(item: Omit<CartItem, 'qty'>, qty = 1) {
  const items = getCart();
  const found = items.find((i) => i.packId === item.packId);
  if (found) { found.qty = Math.min(MAX_QTY, found.qty + qty); found.pricePaise = item.pricePaise; found.nameTa = item.nameTa; }
  else items.push({ ...item, qty: Math.min(MAX_QTY, qty) });
  save(items);
}

export function setQty(packId: number, qty: number) {
  const items = getCart();
  const found = items.find((i) => i.packId === packId);
  if (!found) return;
  if (qty <= 0) save(items.filter((i) => i.packId !== packId));
  else { found.qty = Math.min(MAX_QTY, qty); save(items); }
}

export const cartCount = (items = getCart()) => items.reduce((n, i) => n + i.qty, 0);
export const cartTotal = (items = getCart()) => items.reduce((n, i) => n + i.qty * i.pricePaise, 0);

export function clearCart() { save([]); }
