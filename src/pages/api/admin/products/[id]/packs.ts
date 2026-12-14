import { formRoute } from '../../../../../lib/admin-http';
import { addPack } from '../../../../../lib/admin';
import { FormError } from '../../../../../lib/admin-errors';

export const POST = formRoute('/admin/products', (ctx, fd) => {
  const id = Number(ctx.params.id);
  if (!Number.isInteger(id)) throw new FormError('Product not found.');
  addPack(id, fd);
  return { to: `/admin/products/${id}`, ok: 'Pack size added.' };
});
