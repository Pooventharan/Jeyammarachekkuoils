import { formRoute } from '../../../../lib/admin-http';
import { deletePack, updatePack } from '../../../../lib/admin';
import { FormError } from '../../../../lib/admin-errors';

export const POST = formRoute('/admin/products', (ctx, fd) => {
  const id = Number(ctx.params.id);
  if (!Number.isInteger(id)) throw new FormError('Pack size not found.');
  if (fd.get('_action') === 'delete') {
    const d = deletePack(id);
    return { to: `/admin/products/${d.productId}`, ok: d.kept ? `The ${d.label} pack is on past orders, so it was taken off sale instead of deleted.` : `The ${d.label} pack was deleted.` };
  }
  const productId = updatePack(id, fd);
  return { to: `/admin/products/${productId}`, ok: 'Pack size saved.' };
});
