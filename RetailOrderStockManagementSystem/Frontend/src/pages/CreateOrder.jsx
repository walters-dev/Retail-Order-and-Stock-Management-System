import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth/authContext.jsx';
import { requestApi } from '../api/api.js';
import './CreateOrder.css';

const PAGE_SIZE = 50;
const MAX_QUANTITY = 2147483647;
const GUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const EMPTY_GUID = '00000000-0000-0000-0000-000000000000';
const RAND = new Intl.NumberFormat('en-ZA', { style: 'currency', currency: 'ZAR' });

const CUSTOMER_CATALOGUE = {
  path: '/api/customers',
  filter: 'isActive=true',
  label: 'customer',
  id: (item) => item.customerId,
  valid: (item) => typeof item.customerId === 'string' &&
    GUID.test(item.customerId) && item.customerId !== EMPTY_GUID &&
    typeof item.fullName === 'string' && item.fullName.trim() &&
    typeof item.mobileNumber === 'string' &&
    (item.email == null || typeof item.email === 'string'),
};

const PRODUCT_CATALOGUE = {
  path: '/api/products',
  filter: 'includeInactive=false',
  label: 'product',
  id: (item) => item.productId,
  valid: (item) => Number.isInteger(item.productId) &&
    item.productId > 0 && item.productId <= MAX_QUANTITY &&
    typeof item.sku === 'string' && item.sku.trim() &&
    typeof item.name === 'string' && item.name.trim() &&
    Number.isFinite(item.unitPrice) && item.unitPrice >= 0 &&
    Number.isInteger(item.stockQuantity) &&
    item.stockQuantity >= 0 && item.stockQuantity <= MAX_QUANTITY,
};

async function loadCatalogue(catalogue, token, signal) {
  const records = [];
  const seen = new Set();
  for (let page = 1; ; page += 1) {
    const rows = await requestApi(
      `${catalogue.path}?page=${page}&pageSize=${PAGE_SIZE}&${catalogue.filter}`,
      { token, signal }
    );
    if (!Array.isArray(rows) || rows.length > PAGE_SIZE) {
      throw new Error(`The server returned an invalid ${catalogue.label} page.`);
    }
    for (const item of rows) {
      if (!item || typeof item.isActive !== 'boolean' || !catalogue.valid(item)) {
        throw new Error(`The server returned incomplete or invalid ${catalogue.label} details.`);
      }
      const id = catalogue.id(item);
      if (seen.has(id)) throw new Error(`The ${catalogue.label} catalogue returned duplicate records.`);
      seen.add(id);
      if (item.isActive) records.push(item);
    }
    if (rows.length < PAGE_SIZE) return records;
  }
}

function useCatalogue(catalogue, token) {
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState(null);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    queueMicrotask(() => {
      if (signal.aborted) return;
      loadCatalogue(catalogue, token, signal).then(
        (records) => { if (!signal.aborted) setLoaded({ attempt, records }); },
        (error) => { if (!signal.aborted) setLoaded({ attempt, error }); }
      );
    });
    return () => controller.abort();
  }, [catalogue, token, attempt]);

  const result = loaded?.attempt === attempt ? loaded : null;
  return {
    records: result?.records ?? [],
    loading: !result,
    error: result?.error,
    retry: () => setAttempt((value) => value + 1),
  };
}

function CatalogueFeedback({ state, label }) {
  if (state.loading) return <p role="status" className="order-footnote">Loading {label}...</p>;
  if (state.error) {
    return (
      <div role="alert" className="order-error-banner">
        <p>{state.error.message}</p>
        {state.error.status !== 401 && state.error.status !== 403 && (
          <button type="button" className="order-btn-cancel" onClick={state.retry}>Retry {label}</button>
        )}
      </div>
    );
  }
  if (state.records.length === 0) return <p className="order-footnote">No active {label} are available.</p>;
  return null;
}

function newLine(id) {
  return { id, productId: '', quantity: '1', search: '' };
}

function quantityFromInput(value) {
  const quantity = Number(value);
  return /^\d+$/.test(value) && quantity >= 1 && quantity <= MAX_QUANTITY ? quantity : null;
}

export default function CreateOrder({ initialDraft, onGetQuote, onCancel }) {
  const { token, role } = useAuth();
  if (!token || (role !== 'Staff' && role !== 'Admin')) {
    return (
      <section className="order-builder">
        <div className="order-card">
          <h1 className="order-title">Create Order</h1>
          <p role="alert" className="order-error-banner">
            {!token
              ? 'Sign in to create an order.'
              : role == null
                ? 'Your session role is unavailable. Sign in again to create an order.'
                : 'Only Staff and Admin users can create orders.'}
          </p>
        </div>
      </section>
    );
  }
  return <OrderForm key={token} token={token} initialDraft={initialDraft} onGetQuote={onGetQuote} onCancel={onCancel} />;
}

function OrderForm({ token, initialDraft, onGetQuote, onCancel }) {
  const customers = useCatalogue(CUSTOMER_CATALOGUE, token);
  const products = useCatalogue(PRODUCT_CATALOGUE, token);
  const [selectedCustomerId, setSelectedCustomerId] = useState(() => initialDraft?.customerId ?? '');
  const [customerSearch, setCustomerSearch] = useState('');
  const customerInput = useRef(null);
  const today = new Date().toISOString().slice(0, 10);
  const [orderDate, setOrderDate] = useState(() => initialDraft?.orderDate ?? today);
  const [items, setItems] = useState(() => initialDraft?.items.map((item, id) => ({
    ...newLine(id),
    productId: String(item.productId),
    quantity: String(item.quantity),
  })) ?? [newLine(0)]);
  const nextLineId = useRef(items.length);
  const requestingQuote = useRef(false);
  const [quoteError, setQuoteError] = useState(null);
  const [isRequestingQuote, setIsRequestingQuote] = useState(false);
  const productsById = new Map(products.records.map((product) => [String(product.productId), product]));
  const customerQuery = customerSearch.trim().toLowerCase();
  const matchingCustomers = customers.records.filter((customer) =>
    [customer.fullName, customer.mobileNumber, customer.email].some(
      (value) => value?.toLowerCase().includes(customerQuery)
    )
  );
  const selectedCustomer = customers.records.find((customer) => customer.customerId === selectedCustomerId);
  const quantities = new Map();
  for (const item of items) {
    const quantity = quantityFromInput(item.quantity);
    if (item.productId && quantity !== null) {
      quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + quantity);
    }
  }

  const dataBlocked = customers.loading || products.loading || Boolean(customers.error || products.error);

  function updateLine(id, field, value) {
    setItems((previous) => previous.map((item) => item.id === id ? { ...item, [field]: value } : item));
    setQuoteError(null);
  }

  async function handleSubmitQuoteRequest(event) {
    event.preventDefault();
    if (requestingQuote.current || dataBlocked) return;
    setQuoteError(null);

    const customer = customers.records.find((item) => item.customerId === selectedCustomerId);
    if (!customer) {
      setQuoteError({ message: 'Please select an active customer.' });
      return;
    }
    if (items.length === 0) {
      setQuoteError({ message: 'Add at least one product before requesting a quote.' });
      return;
    }

    const requestItems = [];
    for (const item of items) {
      const product = productsById.get(item.productId);
      if (!product || product.stockQuantity === 0) {
        setQuoteError({ message: 'Select an in-stock product for every order line.' });
        return;
      }

      const quantity = quantityFromInput(item.quantity);
      if (quantity === null) {
        setQuoteError({ message: `Enter a whole quantity from 1 to ${MAX_QUANTITY} for "${product.name}".` });
        return;
      }

      const combined = quantities.get(item.productId);
      if (combined > product.stockQuantity) {
        setQuoteError({
          message: `The total requested for "${product.name}" is ${combined}. Only ${product.stockQuantity} are shown in stock.`,
        });
        return;
      }
      requestItems.push({ productId: product.productId, quantity });
    }

    requestingQuote.current = true;
    setIsRequestingQuote(true);
    try {
      // App uses the name for display and sends only customerId and items to the API.
      if (!orderDate || orderDate < new Date().toISOString().slice(0, 10)) {
        setQuoteError({ message: 'Select today or a future order date (UTC).' });
        return;
      }
      await onGetQuote({ customerId: customer.customerId, customerName: customer.fullName, orderDate, items: requestItems });
    } catch (error) {
      setQuoteError({
        message: error instanceof TypeError
          ? 'The server returned an invalid quote. Please try again.'
          : error.message || 'Unable to request a quote. Please try again.',
        fields: Object.values(error.fieldErrors ?? {}).flat(),
      });
    } finally {
      requestingQuote.current = false;
      setIsRequestingQuote(false);
    }
  }

  return (
    <section className="order-builder">
      <div className="order-card">
        <div className="order-header">
          <div>
            <h1 className="order-title">Create Order</h1>
            <p className="order-subtitle">Choose a customer, add products, then request a quote.</p>
          </div>
        </div>

        {quoteError && (
          <div className="order-error-banner" role="alert">
            {quoteError.message}
            {quoteError.fields?.filter((message) => message !== quoteError.message).map((message, index) => (
              <div key={`${index}-${message}`}>{message}</div>
            ))}
          </div>
        )}

        <form onSubmit={handleSubmitQuoteRequest} noValidate>
          <div className="order-form-group">
            <label htmlFor="order-date">Order date (UTC)</label>
            <input id="order-date" type="date" className="order-select" min={today} value={orderDate}
              onChange={(event) => setOrderDate(event.target.value)} disabled={isRequestingQuote} required />
          </div>
          <div className="order-form-group">
            <label htmlFor="order-customer-search">Find a customer</label>
            <input
              id="order-customer-search"
              ref={customerInput}
              type="search"
              className="order-select"
              placeholder="Search by name, mobile number, or email"
              value={selectedCustomer?.fullName ?? customerSearch}
              onChange={(event) => {
                setSelectedCustomerId('');
                setCustomerSearch(event.target.value);
                setQuoteError(null);
              }}
              disabled={isRequestingQuote || customers.loading || Boolean(customers.error)}
            />
            <CatalogueFeedback state={customers} label="customers" />
            {customerQuery && !selectedCustomer && matchingCustomers.length > 0 && (
              <ul className="order-customer-results" aria-label="Matching customers">
                {matchingCustomers.map((customer) => (
                  <li key={customer.customerId}>
                    <button
                      type="button"
                      disabled={isRequestingQuote}
                      onClick={() => {
                        setSelectedCustomerId(customer.customerId);
                        setCustomerSearch('');
                        setQuoteError(null);
                        customerInput.current?.focus();
                      }}
                    >
                      {customer.fullName}{customer.mobileNumber ? ` (${customer.mobileNumber})` : ''}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {customerQuery && !customers.loading && !customers.error && matchingCustomers.length === 0 && (
              <p role="status" className="order-footnote">No customers match your search.</p>
            )}
          </div>

          <CatalogueFeedback state={products} label="products" />
          {products.records.length > 0 && products.records.every((product) => product.stockQuantity === 0) && (
            <p className="order-footnote">No active products are currently in stock.</p>
          )}
          <div className="order-table-wrapper">
            <table className="order-table">
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Unit price</th>
                  <th>Qty</th>
                  <th>Estimated line total</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item, index) => {
                  const product = productsById.get(item.productId);
                  const productQuery = item.search.trim().toLowerCase();
                  const matchingProducts = products.records.filter((entry) =>
                    String(entry.productId) === item.productId ||
                    entry.sku.toLowerCase().includes(productQuery) ||
                    entry.name.toLowerCase().includes(productQuery)
                  );
                  const quantity = quantityFromInput(item.quantity);
                  const combined = quantities.get(item.productId) ?? 0;
                  const exceedsStock = product && combined > product.stockQuantity;
                  const label = `line ${index + 1}`;
                  const productsBlocked = isRequestingQuote || products.loading || Boolean(products.error);

                  return (
                    <tr key={item.id}>
                      <td style={{ width: '40%' }}>
                        <input
                          type="search"
                          className="order-select"
                          aria-label={`Find product for ${label}`}
                          placeholder="Search by SKU or name"
                          value={item.search}
                          onChange={(event) => updateLine(item.id, 'search', event.target.value)}
                          disabled={productsBlocked}
                        />
                        <select
                          className="order-select"
                          aria-label={`Product for ${label}`}
                          value={item.productId}
                          onChange={(event) => updateLine(item.id, 'productId', event.target.value)}
                          disabled={productsBlocked}
                        >
                          <option value="">Select a product...</option>
                          {matchingProducts.map((entry) => (
                            <option key={entry.productId} value={entry.productId} disabled={entry.stockQuantity === 0}>
                              {entry.name} ({entry.sku}){entry.stockQuantity === 0 ? ' — out of stock' : ''}
                            </option>
                          ))}
                        </select>
                        {products.records.length > 0 && matchingProducts.length === 0 && (
                          <span className="order-stock-label">No products match your search.</span>
                        )}
                        {product && (
                          <span className={`order-stock-label${exceedsStock ? ' order-stock-error' : ''}`}>
                            {product.stockQuantity} in stock{exceedsStock ? ` • ${combined} requested across all lines` : ''}
                          </span>
                        )}
                      </td>
                      <td>{product ? RAND.format(product.unitPrice) : '—'}</td>
                      <td>
                        <input
                          type="number"
                          aria-label={`Quantity for ${label}`}
                          className="order-qty-input"
                          min="1"
                          max={MAX_QUANTITY}
                          step="1"
                          value={item.quantity}
                          onChange={(event) => updateLine(item.id, 'quantity', event.target.value)}
                          disabled={isRequestingQuote}
                        />
                      </td>
                      <td style={{ fontWeight: 600 }}>
                        {product && quantity !== null ? RAND.format(product.unitPrice * quantity) : '—'}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="order-remove-btn"
                          aria-label={`Remove ${label}`}
                          title="Remove Line"
                          onClick={() => {
                            setItems((previous) => previous.filter((entry) => entry.id !== item.id));
                            setQuoteError(null);
                          }}
                          disabled={isRequestingQuote}
                        >
                          ×
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <button
            type="button"
            className="order-add-btn"
            onClick={() => {
              const line = newLine(nextLineId.current++);
              setItems((previous) => [...previous, line]);
              setQuoteError(null);
            }}
            disabled={isRequestingQuote}
          >
            + Add product
          </button>

          <div className="order-footer">
            <p className="order-footnote">The quote confirms current prices and stock. It does not reserve stock.</p>
            <div className="order-actions">
              <button type="button" className="order-btn-cancel" onClick={onCancel} disabled={isRequestingQuote}>
                Cancel
              </button>
              <button type="submit" className="order-btn-submit" disabled={isRequestingQuote || dataBlocked}>
                {isRequestingQuote ? 'Requesting...' : 'Request Quote'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </section>
  );
}
