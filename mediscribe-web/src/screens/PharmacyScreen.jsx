import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Pill, Search, Plus, Minus, ShoppingCart, Package, X, AlertCircle, RefreshCw, ShieldCheck } from 'lucide-react';
import Card from '../components/common/Card';
import Button from '../components/common/Button';
import Loader from '../components/common/Loader';
import ProductImage from '../components/common/ProductImage';
import { productService } from '../services/productService';
import useAppStore from '../store/useAppStore';

const categories = ['All Products', 'Medicines', 'Supplements', 'Medical Devices', 'Personal Care'];

const PharmacyScreen = () => {
  const { addToCart, cart, updateQuantity, cartCount, cartError } = useAppStore();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All Products');
  const [sortBy, setSortBy] = useState('name');
  const [notice, setNotice] = useState('');

  const loadProducts = useCallback(async () => {
    setLoading(true); setError('');
    try { setProducts(await productService.fetchProducts({ sort: 'name' })); }
    catch (e) { setError(e.response?.data?.message || 'We could not load the pharmacy catalog. Check your connection and try again.'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { loadProducts(); }, [loadProducts]);

  const filteredProducts = useMemo(() => {
    let result = products.filter((product) => {
      const matchesCategory = selectedCategory === 'All Products' || product.category === (selectedCategory === 'Medical Devices' ? 'Devices' : selectedCategory);
      const q = searchQuery.trim().toLowerCase();
      return matchesCategory && (!q || product.name.toLowerCase().includes(q) || product.category.toLowerCase().includes(q) || product.tags?.some((tag) => tag.toLowerCase().includes(q)));
    });
    if (sortBy === 'price-low') result = [...result].sort((a, b) => a.price - b.price);
    if (sortBy === 'price-high') result = [...result].sort((a, b) => b.price - a.price);
    if (sortBy === 'name') result = [...result].sort((a, b) => a.name.localeCompare(b.name));
    return result;
  }, [products, selectedCategory, searchQuery, sortBy]);

  const handleAdd = async (product) => {
    const ok = await addToCart(product);
    setNotice(ok ? `${product.name} added to your cart.` : cartError || 'Could not add this product.');
    window.setTimeout(() => setNotice(''), 2800);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7 lg:py-10">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-8">
        <div>
          <div className="flex items-center gap-3 mb-2">
            <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center"><Pill className="w-6 h-6" /></div>
            <div><p className="text-sm font-semibold text-emerald-700">MEDISCRIBE PHARMACY</p><h1 className="text-3xl font-bold text-text-primary dark:text-text-dark-primary">Everyday healthcare</h1></div>
          </div>
          <p className="text-text-secondary dark:text-text-dark-secondary">Browse medicines, supplements, devices and personal care.</p>
          <p className="text-xs text-text-secondary mt-1">Catalog prices and inventory are configurable pharmacy data.</p>
        </div>
        <Link to="/cart"><Button variant="secondary"><ShoppingCart className="w-4 h-4 mr-2" />Cart <span className="ml-2 rounded-full bg-primary-light text-white px-2 py-0.5 text-xs">{cartCount}</span></Button></Link>
      </div>

      <div className="flex flex-col md:flex-row gap-3 mb-5">
        <div className="flex-1 flex items-center gap-3 rounded-xl border border-border dark:border-border-dark bg-white dark:bg-surface-dark px-4">
          <Search className="w-5 h-5 text-text-secondary" />
          <input aria-label="Search pharmacy products" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder="Search products by name" className="w-full py-3 bg-transparent outline-none" />
          {searchQuery && <button onClick={() => setSearchQuery('')} aria-label="Clear search"><X className="w-4 h-4" /></button>}
        </div>
        <label className="sr-only" htmlFor="product-sort">Sort products</label>
        <select id="product-sort" value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="input-field md:w-56">
          <option value="name">Name: A to Z</option><option value="price-low">Price: Low to High</option><option value="price-high">Price: High to Low</option>
        </select>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-3 mb-4">
        {categories.map((category) => <button key={category} onClick={() => setSelectedCategory(category)} className={`px-4 py-2 rounded-full whitespace-nowrap text-sm font-medium border ${selectedCategory === category ? 'bg-emerald-700 border-emerald-700 text-white' : 'bg-white dark:bg-surface-dark border-border dark:border-border-dark text-text-secondary'}`}>{category}</button>)}
      </div>

      {(notice || cartError) && <div role="status" className="mb-4 rounded-lg bg-emerald-50 text-emerald-800 px-4 py-3 text-sm">{cartError || notice}</div>}
      <div className="flex items-center justify-between mb-4"><p className="text-sm text-text-secondary">{filteredProducts.length} products</p><p className="text-xs text-text-secondary flex items-center gap-1"><ShieldCheck className="w-4 h-4" /> Prescription checks at checkout</p></div>

      {loading ? <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">{Array.from({ length: 8 }, (_, i) => <div key={i} className="animate-pulse rounded-2xl bg-white dark:bg-surface-dark p-4 h-80"><div className="h-40 rounded-xl bg-gray-100 dark:bg-gray-800 mb-4"/><div className="h-4 rounded bg-gray-100 dark:bg-gray-800 mb-3"/><div className="h-4 w-2/3 rounded bg-gray-100 dark:bg-gray-800"/></div>)}</div>
      : error ? <Card className="p-12 text-center"><AlertCircle className="mx-auto mb-3 text-red-500"/><p className="mb-4">{error}</p><Button onClick={loadProducts}><RefreshCw className="w-4 h-4 mr-2"/>Try again</Button></Card>
      : filteredProducts.length === 0 ? <Card className="p-14 text-center"><Package className="mx-auto mb-4 w-12 h-12 text-gray-300"/><h2 className="font-semibold text-lg mb-2">No products found</h2><p className="text-text-secondary">Try a different search or category.</p></Card>
      : <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
        {filteredProducts.map((product) => {
          const quantity = cart[product.id]?.quantity || 0;
          const available = product.stock > 0;
          return <Card key={product.id} className="overflow-hidden p-0 flex flex-col">
            <div className="h-52 bg-white flex items-center justify-center p-4 border-b border-gray-100"><ProductImage src={product.imageUrl} fallbackSrc={product.fallbackImageUrl} alt={product.name} className="w-full h-full object-contain" /></div>
            <div className="p-5 flex flex-col flex-1">
              <div className="flex justify-between items-center gap-2 mb-2"><span className="text-xs font-medium text-emerald-700">{product.category === 'Devices' ? 'Medical Devices' : product.category}</span><span className={`text-xs font-medium ${available ? 'text-green-700' : 'text-red-600'}`}>{available ? `In stock · ${product.stock}` : 'Out of stock'}</span></div>
              <h2 className="font-bold text-text-primary dark:text-text-dark-primary min-h-12">{product.name}</h2>
              {product.requiresPrescription && <p className="text-xs text-amber-700 bg-amber-50 rounded px-2 py-1 mt-2 w-fit">Prescription required</p>}
              <div className="flex items-center justify-between mt-auto pt-5"><div><p className="text-xl font-bold">₹{product.price}</p>{product.mrp > product.price && <p className="text-xs text-text-secondary">MRP ₹{product.mrp}</p>}</div>
                {quantity ? <div className="flex items-center gap-2 rounded-lg bg-gray-100 p-1"><button disabled={quantity <= 1} onClick={() => updateQuantity(product.id, quantity - 1)} aria-label={`Decrease ${product.name}`} className="w-8 h-8 rounded bg-white disabled:opacity-40"><Minus className="w-4 h-4 mx-auto"/></button><span className="min-w-5 text-center">{quantity}</span><button disabled={quantity >= product.stock} onClick={() => updateQuantity(product.id, quantity + 1)} aria-label={`Increase ${product.name}`} className="w-8 h-8 rounded bg-emerald-700 text-white disabled:opacity-40"><Plus className="w-4 h-4 mx-auto"/></button></div>
                : <Button size="sm" disabled={!available} onClick={() => handleAdd(product)}><Plus className="w-4 h-4 mr-1"/>Add to Cart</Button>}
              </div>
            </div>
          </Card>;
        })}
      </div>}
    </div>
  );
};

export default PharmacyScreen;
