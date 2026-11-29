import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { useAuth } from '../auth/authContext.jsx';
import { requestApi } from '../services/api.js';
import './Products.css';

const LOW_STOCK_THRESHOLD = 50;
const PAGE_SIZE = 10;
const SERVER_PAGE_SIZE = 50;
const EMPTY_PRODUCTS = [];
const rand = new Intl.NumberFormat('en-ZA', {
  style: 'currency',
  currency: 'ZAR',
});

function isProduct(product) {
  return product &&
    Number.isSafeInteger(product.productId) && product.productId > 0 &&
    typeof product.sku === 'string' && product.sku.trim() &&
    typeof product.name === 'string' && product.name.trim() &&
    typeof product.category === 'string' && product.category.trim() &&
    Number.isFinite(product.unitPrice) && product.unitPrice >= 0 &&
    Number.isSafeInteger(product.stockQuantity) && product.stockQuantity >= 0 &&
    typeof product.isActive === 'boolean';
}

async function loadCatalogue(token, signal) {
  const products = [];
  const seenIds = new Set();
  for (let page = 1; ; page += 1) {
    const items = await requestApi(
      `/api/products?page=${page}&pageSize=${SERVER_PAGE_SIZE}&includeInactive=false`,
      { token, signal }
    );

    if (!Array.isArray(items) || items.length > SERVER_PAGE_SIZE) {
      throw new Error('The server returned an invalid catalogue page.');
    }
    for (const product of items) {
      if (!isProduct(product)) {
        throw new Error('The server returned incomplete or invalid product details.');
      }
      if (seenIds.has(product.productId)) {
        throw new Error('The catalogue returned duplicate products. Please retry.');
      }
      seenIds.add(product.productId);
      if (product.isActive) products.push(product);
    }
    if (items.length < SERVER_PAGE_SIZE) return products;
  }
}

export default function Products({ onEditProduct }) {
  const { token, role } = useAuth();
  if (!token || (role !== 'Staff' && role !== 'Admin')) {
    const message = !token
      ? 'Sign in to view products.'
      : role == null
        ? 'Your session role is unavailable. Sign in again to view products.'
        : 'You do not have permission to view products.';
    return (
      <section className="products-page">
        <div className="products-card">
          <h1 className="products-title">Products</h1>
          <p role="alert" className="products-error">{message}</p>
        </div>
      </section>
    );
  }

  return <ProductCatalogue token={token} canEdit={role === 'Admin'} onEditProduct={onEditProduct} />;
}

function ProductCatalogue({ token, canEdit, onEditProduct }) {
  const navigate = useNavigate();
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    // React's development cleanup can cancel the first effect before it starts.
    queueMicrotask(() => {
      if (signal.aborted) return;
      loadCatalogue(token, signal).then(
        (products) => {
          if (!signal.aborted) setResult({ token, attempt, products });
        },
        (error) => {
          if (!signal.aborted) setResult({ token, attempt, error });
        }
      );
    });
    return () => controller.abort();
  }, [token, attempt]);

  const currentResult = result?.token === token && result?.attempt === attempt ? result : null;
  const loading = !currentResult;
  const error = currentResult?.error;
  const products = currentResult?.products ?? EMPTY_PRODUCTS;

  const categories = useMemo(() => {
    const unique = new Set(products.map((p) => p.category));
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [products]);
  const activeCategory = categories.includes(selectedCategory) ? selectedCategory : '';

  const filteredProducts = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();

    return products.filter((product) => {
      const matchesCategory =
        !activeCategory || product.category === activeCategory;

      if (!matchesCategory) return false;
      if (!query) return true;

      return (
        product.sku.toLowerCase().includes(query) ||
        product.name.toLowerCase().includes(query)
      );
    });
  }, [products, searchTerm, activeCategory]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);

  const paginatedProducts = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredProducts.slice(start, start + PAGE_SIZE);
  }, [filteredProducts, safePage]);

  const lowStockCount = products.filter(
    (product) => product.stockQuantity <= LOW_STOCK_THRESHOLD
  ).length;

  function handleSearchChange(value) {
    setSearchTerm(value);
    setCurrentPage(1);
  }

  function handleCategoryChange(value) {
    setSelectedCategory(value);
    setCurrentPage(1);
  }

  function handleNavigateToEdit(product = null) {
    onEditProduct?.(product);
    navigate('/product-management', {
      state: product ? { product } : undefined,
    });
  }

  return (
    <section className="products-page">
      <div className="products-card">
        <div className="products-header">
          <div>
            <h1 className="products-title">Products</h1>
            {!loading && !error && (
              <p className="products-subtitle">
                Active products and current stock ({products.length} active -{' '}
                {lowStockCount} low stock)
              </p>
            )}
          </div>

          {canEdit && (
            <div className="products-header-actions">
              <button
                type="button"
                className="products-secondary-btn"
                onClick={() => handleNavigateToEdit(null)}
                disabled={loading}
              >
                Add Products
              </button>
            </div>
          )}
        </div>

        <div className="products-toolbar">
          <input
            type="search"
            className="products-search"
            placeholder="Search by SKU or name"
            aria-label="Search by SKU or name"
            value={searchTerm}
            onChange={(e) => handleSearchChange(e.target.value)}
            disabled={loading || Boolean(error)}
          />

          <select
            className="products-category-select"
            aria-label="Filter by category"
            value={activeCategory}
            onChange={(e) => handleCategoryChange(e.target.value)}
            disabled={loading || Boolean(error)}
          >
            <option value="">All categories</option>
            {categories.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </div>

        {loading && (
          <p role="status" className="products-loading">Loading products...</p>
        )}

        {!loading && error && (
          <div role="alert" className="products-error">
            <p>{error.message}</p>
            {error.status !== 401 && error.status !== 403 && (
              <button
                type="button"
                className="products-secondary-btn"
                onClick={() => setAttempt((value) => value + 1)}
              >
                Retry
              </button>
            )}
          </div>
        )}

        {!loading && !error && (
          <>
            <div className="products-table-wrap">
              <table className="products-table">
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>Product</th>
                    <th>Category</th>
                    <th>Price</th>
                    <th>Stock</th>
                    <th>Status</th>
                    {canEdit && <th>Action</th>}
                  </tr>
                </thead>
                <tbody>
                  {paginatedProducts.length === 0 ? (
                    <tr>
                      <td colSpan={canEdit ? 7 : 6} className="products-empty">
                        {products.length === 0
                          ? 'No active products are available.'
                          : 'No products match your search or category filter.'}
                      </td>
                    </tr>
                  ) : (
                    paginatedProducts.map((product) => {
                      const isLowStock =
                        product.stockQuantity <= LOW_STOCK_THRESHOLD;

                      return (
                        <tr key={product.productId}>
                          <td className="products-sku">{product.sku}</td>
                          <td>{product.name}</td>
                          <td>{product.category}</td>
                          <td>{rand.format(product.unitPrice)}</td>
                          <td
                            className={isLowStock ? 'products-stock-low' : ''}
                          >
                            {product.stockQuantity}
                          </td>
                          <td>
                            <span className="products-status-pill products-status-active">
                              Active
                            </span>
                          </td>
                          {canEdit && (
                            <td>
                              <button
                                type="button"
                                className="products-row-edit-btn"
                                onClick={() => handleNavigateToEdit(product)}
                              >
                                Edit Product
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {filteredProducts.length > 0 && (
              <div className="products-pagination">
                <button
                  type="button"
                  className="products-secondary-btn"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={safePage <= 1}
                >
                  Previous
                </button>

                <span className="products-page-info">
                  Page {safePage} of {totalPages} ({filteredProducts.length}{' '}
                  items)
                </span>

                <button
                  type="button"
                  className="products-secondary-btn"
                  onClick={() =>
                    setCurrentPage((p) => Math.min(totalPages, p + 1))
                  }
                  disabled={safePage >= totalPages}
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}

        <p className="products-footnote">
          <span className="products-footnote-low">Red stock = low stock</span>{' '}
          {canEdit
            ? `(≤${LOW_STOCK_THRESHOLD})`
            : `(≤${LOW_STOCK_THRESHOLD}). View only: product changes are made by the Admin.`}
        </p>
      </div>
    </section>
  );
}
