import { formRoute } from '../../../../lib/admin-http';
import { deleteProduct, updateProduct } from '../../../../lib/admin';
import { FormError } from '../../../../lib/admin-errors';

export const POST = formRoute('/admin/products', async (ctx, fd) => {
  const id = Number(ctx.params.id);
  if (!Number.isInteger(id)) throw new FormError('Product not found.');
  if (fd.get('_action') === 'delete') {
    const d = deleteProduct(id);
    return { to: '/admin/products', ok: d.kept ? `${d.name} is on past orders, so it was hidden from the shop instead of deleted.` : `${d.name} was deleted.` };
  }
  await updateProduct(id, fd);
  return { to: `/admin/products/${id}`, ok: 'Product saved.' };
});
