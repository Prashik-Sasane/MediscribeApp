import apiClient from './apiClient';

const cartData = (data) => ({ entries: Object.fromEntries((data.cart?.items || []).map((entry) => [entry.product.id, { product: { ...entry.product, image: entry.product.imageUrl }, quantity: entry.quantity }])), totals: data.cart?.totals || { subtotal: 0, deliveryFee: 0, tax: 0, total: 0 } });

export const cartService = {
  fetchCart: async () => cartData((await apiClient.get('/cart')).data),
  setQuantity: async (productId, quantity) => cartData((await apiClient.put(`/cart/items/${productId}`, { quantity })).data),
  remove: async (productId) => cartData((await apiClient.delete(`/cart/items/${productId}`)).data),
  clear: async () => cartData((await apiClient.delete('/cart')).data),
};

export default cartService;
