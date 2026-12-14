import { formRoute } from '../../../../lib/admin-http';
import { createProduct } from '../../../../lib/admin';

export const POST = formRoute('/admin/products', async (_ctx, fd) => {
  const id = await createProduct(fd);
  return { to: `/admin/products/${id}`, ok: 'Product created. It stays hidden from the shop until you add a pack size and switch it on.' };
});
