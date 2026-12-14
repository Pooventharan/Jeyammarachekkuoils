import { formRoute } from '../../../../lib/admin-http';
import { updatePack } from '../../../../lib/admin';
import { FormError } from '../../../../lib/admin-errors';

export const POST = formRoute('/admin/products', (ctx, fd) => {
  const id = Number(ctx.params.id);
  if (!Number.isInteger(id)) throw new FormError('Pack size not found.');
  const productId = updatePack(id, fd);
  return { to: `/admin/products/${productId}`, ok: 'Pack size saved.' };
});
