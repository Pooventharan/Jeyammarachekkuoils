import { formRoute } from '../../../../../lib/admin-http';
import { setOrderStatus } from '../../../../../lib/admin';

export const POST = formRoute('/admin/orders', (ctx, fd) => {
  const n = ctx.params.orderNumber ?? '';
  setOrderStatus(n, String(fd.get('status') ?? ''));
  return { to: `/admin/orders/${n}`, ok: `Status changed to ${fd.get('status')}.` };
});
