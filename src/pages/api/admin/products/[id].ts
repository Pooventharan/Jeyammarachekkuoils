import { formRoute } from '../../../../lib/admin-http';
import { updateProduct } from '../../../../lib/admin';
import { FormError } from '../../../../lib/admin-errors';

export const POST = formRoute('/admin/products', async (ctx, fd) => {
  const id = Number(ctx.params.id);
  if (!Number.isInteger(id)) throw new FormError('Product not found.');
  await updateProduct(id, fd);
  return { to: `/admin/products/${id}`, ok: 'Product saved.' };
});
