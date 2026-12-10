import apiClient from './apiClient';

export const productService = {
  fetchProducts: async ({ category, query, tag, sort = 'name', inStock } = {}) => {
    const params = new URLSearchParams();
    if (category) params.append('category', category);
    if (query) params.append('q', query);
    if (tag) params.append('tag', tag);
    if (sort) params.append('sort', sort);
    if (inStock) params.append('inStock', 'true');

    const queryString = params.toString();
    const { data } = await apiClient.get(`/products${queryString ? `?${queryString}` : ''}`);
    return (data.products || []).map((product) => ({ ...product, image: product.imageUrl }));
  },
};

export default productService;
