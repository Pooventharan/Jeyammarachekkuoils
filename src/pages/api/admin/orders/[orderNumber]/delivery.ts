import { formRoute } from '../../../../../lib/admin-http';
import { adminSaveDelivery } from '../../../../../lib/admin';

export const POST = formRoute('/admin/orders', (ctx, fd) => {
  const n = ctx.params.orderNumber ?? '';
  adminSaveDelivery(n, fd);
  return { to: `/admin/orders/${n}`, ok: 'Delivery details updated on this order.' };
});
