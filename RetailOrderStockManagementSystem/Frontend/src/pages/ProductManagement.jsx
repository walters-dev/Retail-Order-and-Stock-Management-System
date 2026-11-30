import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/authContext.jsx';
import { requestApi } from '../api/api.js';
import './ProductManagement.css';

const SERVER_PAGE_SIZE = 50;
const INITIAL_FORM = {
  sku: '',
  category: '',
  name: '',
  unitPrice: '',
  stockQuantity: '',
  isActive: true,
};
const SKU_PATTERN = /^[A-Za-z]{3}[0-9]{3}[A-Za-z]{2}$/;
const TEXT_PATTERN = /^[A-Za-z][A-Za-z'-]+([ A-Za-z][A-Za-z'-]+)*$/;
const PRICE_PATTERN = /^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/;
const RAND = new Intl.NumberFormat('en-ZA', { style: 'currency', currency: 'ZAR' });

function isProduct(product) {
  return product &&
    Number.isSafeInteger(product.productId) && product.productId > 0 &&
    [product.sku, product.name, product.category].every(
      (value) => typeof value === 'string' && value.trim()
    ) &&
    Number.isFinite(product.unitPrice) && product.unitPrice >= 0 &&
    Number.isSafeInteger(product.stockQuantity) && product.stockQuantity >= 0 &&
    typeof product.isActive === 'boolean';
}

async function loadManagementCatalogue(token, signal) {
  const products = new Map();
  for (let page = 1; ; page += 1) {
    const items = await requestApi(
      `/api/products?page=${page}&pageSize=${SERVER_PAGE_SIZE}&includeInactive=true`,
      { token, signal }
    );
    if (!Array.isArray(items) || items.length > SERVER_PAGE_SIZE || !items.every(isProduct)) {
      throw new Error('The server returned an invalid product catalogue.');
    }
    for (const item of items) {
      if (products.has(item.productId)) {
        throw new Error('The catalogue returned duplicate products. Please retry.');
      }
      products.set(item.productId, item);
    }
    if (items.length < SERVER_PAGE_SIZE) return [...products.values()];
  }
}

function validate(form) {
  const errors = {};
  if (!SKU_PATTERN.test(form.sku)) errors.sku = 'Enter a SKU with three letters, three digits, and two letters, such as ABC123XY.';
  if (!TEXT_PATTERN.test(form.name)) errors.name = 'Enter a product name using letters, spaces, apostrophes, or hyphens.';
  if (!TEXT_PATTERN.test(form.category)) errors.category = 'Enter a category using letters, spaces, apostrophes, or hyphens.';
  if (!PRICE_PATTERN.test(form.unitPrice) || Number(form.unitPrice) < 0.01 || Number(form.unitPrice) > 9999.99) {
    errors.unitPrice = 'Enter a price from R0.01 to R9,999.99 with up to two decimal places.';
  }
  if (!/^\d+$/.test(form.stockQuantity) || Number(form.stockQuantity) > 9999) {
    errors.stockQuantity = 'Enter a whole stock quantity from 0 to 9999.';
  }
  return errors;
}

export default function ProductManagement({ selectedProduct, onSelectProduct, onSaved, onCancel }) {
  const { token, role } = useAuth();
  if (!token || role !== 'Admin') {
    return (
      <section className="product-management">
        <div className="product-management-card">
          <h1 className="product-management-title">Product Management</h1>
          <p role="alert" className="product-management-message product-management-error">
            {!token
              ? 'Sign in as an Admin to manage products.'
              : role == null
                ? 'Your session role is unavailable. Sign in again to manage products.'
                : 'Only Admin users can manage products.'}
          </p>
        </div>
      </section>
    );
  }
  return (
    <ProductEditor
      token={token}
      selectedProduct={selectedProduct}
      onSelectProduct={onSelectProduct}
      onSaved={onSaved}
      onCancel={onCancel}
    />
  );
}

function ProductEditor({ token, selectedProduct, onSelectProduct, onSaved, onCancel }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [lookupQuery, setLookupQuery] = useState('');
  const [showInactiveProducts, setShowInactiveProducts] = useState(false);
  const [lookupAttempt, setLookupAttempt] = useState(0);
  const [catalogue, setCatalogue] = useState(null);
  const [selection, setSelection] = useState(() =>
    selectedProduct ? { id: selectedProduct.productId } : null
  );
  const [detail, setDetail] = useState(null);
  const [form, setForm] = useState(INITIAL_FORM);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [statusMessage, setStatusMessage] = useState(() => location.state?.productSaveMessage ?? '');
  const [pendingPayload, setPendingPayload] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const saving = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    queueMicrotask(() => {
      if (signal.aborted) return;
      loadManagementCatalogue(token, signal).then(
        (products) => {
          if (!signal.aborted) setCatalogue({ token, attempt: lookupAttempt, products });
        },
        (error) => {
          if (!signal.aborted) setCatalogue({ token, attempt: lookupAttempt, error });
        }
      );
    });
    return () => controller.abort();
  }, [token, lookupAttempt]);

  useEffect(() => {
    if (!selection) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function loadDetail() {
      try {
        if (!Number.isSafeInteger(selection.id) || selection.id <= 0) {
          throw new Error('The selected product has an invalid identifier.');
        }
        const product = await requestApi(`/api/products/${selection.id}`, { token, signal });
        if (!isProduct(product) || product.productId !== selection.id) {
          throw new Error('The server returned invalid product details.');
        }
        if (signal.aborted) return;
        setDetail({ selection, token, product });
        setForm({
          sku: product.sku,
          category: product.category,
          name: product.name,
          unitPrice: String(product.unitPrice),
          stockQuantity: String(product.stockQuantity),
          isActive: product.isActive,
        });
      } catch (error) {
        if (!signal.aborted) setDetail({ selection, token, error });
      }
    }
    queueMicrotask(() => {
      if (!signal.aborted) loadDetail();
    });
    return () => controller.abort();
  }, [selection, token]);

  const currentCatalogue = catalogue?.token === token && catalogue?.attempt === lookupAttempt ? catalogue : null;
  const products = currentCatalogue?.products ?? [];
  const categories = [...new Set(products.map((product) => product.category))].sort((a, b) => a.localeCompare(b));
  const query = lookupQuery.trim().toLowerCase();
  const matchingProducts = query
    ? products.filter((product) => product.sku.toLowerCase().includes(query) || product.name.toLowerCase().includes(query))
    : [];

  const inactiveProducts = products.filter((product) => !product.isActive);

  const isEditing = selection !== null;
  const currentDetail = detail?.selection === selection && detail?.token === token ? detail : null;
  const detailLoading = isEditing && !currentDetail;
  const formDisabled = isSaving || (isEditing && !currentDetail?.product);

  function clearFeedback() {
    setError('');
    setFieldErrors({});
    setStatusMessage('');
    setPendingPayload(null);
  }

  function selectProduct(product) {
    setShowInactiveProducts(false);
    setSelection({ id: product.productId });
    setLookupQuery(product.sku);
    setForm(INITIAL_FORM);
    clearFeedback();
  }

  function handleLookupChange(value) {
    setLookupQuery(value);
    setPendingPayload(null);
    const exact = value.trim().toLowerCase();
    if (!exact) return;
    const skuMatch = products.find((product) => product.sku.toLowerCase() === exact);
    const nameMatches = products.filter((product) => product.name.toLowerCase() === exact);
    const product = skuMatch ?? (nameMatches.length === 1 ? nameMatches[0] : null);
    if (product && product.productId !== selection?.id) selectProduct(product);
  }

  function handleResetNew() {
    setShowInactiveProducts(false);
    setLookupQuery('');
    setSelection(null);
    setForm(INITIAL_FORM);
    clearFeedback();
    onSelectProduct?.(null);
    if (location.state?.product) {
      navigate(location.pathname, { replace: true, state: null });
    }
  }

  function updateField(name, value) {
    setForm((previous) => ({ ...previous, [name]: value }));
    setFieldErrors((previous) => ({ ...previous, [name]: undefined }));
    setError('');
    setPendingPayload(null);
  }

  function handleFormSubmit(event) {
    event.preventDefault();
    if (formDisabled || saving.current) return;
    clearFeedback();

    const values = {
      sku: form.sku.trim(),
      name: form.name.trim(),
      category: form.category.trim(),
      unitPrice: form.unitPrice.trim(),
      stockQuantity: form.stockQuantity.trim(),
    };
    const original = currentDetail?.product;
    const statusOnly = original && original.isActive !== form.isActive &&
      ['sku', 'name', 'category', 'unitPrice', 'stockQuantity'].every((key) => form[key] === String(original[key]));
    if (statusOnly) {
      setPendingPayload({ id: original.productId, payload: { ...original, isActive: form.isActive }, statusOnly: true });
      return;
    }

    const errors = validate(values);
    if (Object.keys(errors).length) {
      setFieldErrors(errors);
      return;
    }

    const payload = {
      ...values,
      unitPrice: Number(values.unitPrice),
      stockQuantity: Number(values.stockQuantity),
      ...(isEditing ? { isActive: form.isActive } : {}),
    };
    setPendingPayload({ id: original?.productId, payload, statusOnly: false });
  }

  async function handleConfirmSave() {
    if (!pendingPayload || formDisabled || saving.current) return;
    const { id, payload, statusOnly } = pendingPayload;
    saving.current = true;
    setIsSaving(true);
    setError('');
    setFieldErrors({});
    try {
      const result = await requestApi(
        id ? `/api/products/${id}${statusOnly ? '/isActive' : ''}` : '/api/products',
        { method: id ? 'PUT' : 'POST', token, json: statusOnly ? payload.isActive : payload }
      );
      const returnsProduct = !id || statusOnly;
      if (returnsProduct && (!isProduct(result) || result.isActive !== (id ? payload.isActive : true) ||
          (id && result.productId !== id))) {
        setPendingPayload(null);
        setLookupAttempt((attempt) => attempt + 1);
        setError('The save may have succeeded. Check product lookup before submitting again.');
        return;
      }

      const message = `${id ? 'Updated' : 'Saved'} "${payload.name}" (${payload.sku}).`;
      setStatusMessage(message);
      setPendingPayload(null);
      setSelection(null);
      setForm(INITIAL_FORM);
      setLookupQuery('');
      setLookupAttempt((attempt) => attempt + 1);
      if (onSaved) {
        onSaved();
        // The shared callback can remount the editor under a different key.
        navigate(location.pathname, { replace: true, state: { productSaveMessage: message } });
      }
    } catch (error) {
      if (error.code === 'InvalidResponse' && error.status >= 200 && error.status < 300) {
        setPendingPayload(null);
        setLookupAttempt((attempt) => attempt + 1);
        setError('The save may have succeeded. Check product lookup before submitting again.');
      } else {
        setError(error.message || 'Unable to save the product. Please try again.');
        const fields = Object.fromEntries(Object.keys(INITIAL_FORM).flatMap((key) => {
          const errors = Object.entries(error.fieldErrors ?? {}).find(
            ([field]) => field.toLowerCase() === key.toLowerCase()
          );
          return errors ? [[key, errors[1].join(' ')]] : [];
        }));
        setFieldErrors(fields);
      }
    } finally {
      saving.current = false;
      setIsSaving(false);
    }
  }

  function fieldProps(name, id) {
    return {
      id,
      value: form[name],
      disabled: formDisabled,
      'aria-invalid': Boolean(fieldErrors[name]),
      'aria-describedby': fieldErrors[name] ? `${id}-error` : undefined,
      onChange: (event) => updateField(name, event.target.value),
    };
  }

  function fieldMessage(name, id) {
    return fieldErrors[name] && (
      <span id={`${id}-error`} className="product-management-field-error" role="alert">
        {fieldErrors[name]}
      </span>
    );
  }

  return (
    <section className="product-management">
      <div className="product-management-card">
        <div className="product-management-header">
          <div>
            <h1 className="product-management-title">Product Management</h1>
            <p className="product-management-subtitle">Create and update products in the catalog</p>
          </div>
          <div className="product-management-header-actions">
            <button
              type="button"
              className="product-management-secondary-button"
              onClick={() => {
                if (!showInactiveProducts) setLookupAttempt((attempt) => attempt + 1);
                setShowInactiveProducts(!showInactiveProducts);
              }}
              disabled={isSaving}
            >
              {showInactiveProducts ? 'Back to Product Management' : 'Inactive Products'}
            </button>
            {!showInactiveProducts && isEditing && (
              <button type="button" className="product-management-secondary-button" onClick={handleResetNew} disabled={isSaving}>
                + New Product
              </button>
            )}
          </div>
        </div>

        <div className="product-management-lookup">
          {showInactiveProducts ? (
            <h2 className="product-management-inactive-title">Inactive Products</h2>
          ) : (
            <>
              <label htmlFor="prod-lookup">Find product to edit (SKU or name)</label>
              <input
                id="prod-lookup"
                type="search"
                placeholder="Search by SKU or product name to auto-fill..."
                value={lookupQuery}
                onChange={(event) => handleLookupChange(event.target.value)}
                disabled={isSaving || !currentCatalogue?.products}
              />
            </>
          )}
          {!currentCatalogue && <p role="status" className="product-management-hint">Loading product lookup...</p>}
          {currentCatalogue?.error && (
            <div role="alert" className="product-management-message product-management-error">
              <p>{currentCatalogue.error.message}</p>
              <button type="button" className="product-management-secondary-button" onClick={() => setLookupAttempt((attempt) => attempt + 1)} disabled={isSaving}>
                Retry lookup
              </button>
            </div>
          )}
          {showInactiveProducts ? (
            currentCatalogue?.products && (inactiveProducts.length > 0 ? (
              <ul className="product-management-lookup-results product-management-inactive-results">
                {inactiveProducts.map((item) => (
                  <li key={item.productId} className="product-management-inactive-row">
                    <div>
                      <span className="product-management-sku">{item.sku}</span>{' '}
                      <span>{item.name}</span>
                    </div>
                    <button
                      type="button"
                      className="product-management-secondary-button"
                      aria-label={`Reactivate ${item.name} (${item.sku})`}
                      onClick={() => selectProduct(item)}
                    >
                      Reactivate
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="product-management-hint">No inactive products were returned by the server.</p>)
          ) : (
            <>
              {currentCatalogue?.products && (
                products.length === 0 ? (
                  <p className="product-management-hint">No products are available yet.</p>
                ) : query && matchingProducts.length === 0 && (
                  <p className="product-management-hint">No products match your search.</p>
                )
              )}
              {matchingProducts.length > 0 && (
                <ul className="product-management-lookup-results">
                  {matchingProducts.slice(0, 6).map((item) => (
                    <li key={item.productId}>
                      <button type="button" className="product-management-lookup-item" onClick={() => selectProduct(item)} disabled={isSaving}>
                        <span className="product-management-sku">{item.sku}</span>
                        <span>{item.name}</span>
                        <span className="product-management-lookup-meta">
                          {item.category} • {RAND.format(item.unitPrice)} • Stock: {item.stockQuantity} • {item.isActive ? 'Active' : 'Inactive'}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {matchingProducts.length > 6 && <p className="product-management-hint">Refine your search to see more specific matches.</p>}
            </>
          )}
        </div>

        {!showInactiveProducts && (
          <>
            {detailLoading && <p role="status" className="product-management-hint">Loading product details...</p>}
            {currentDetail?.error && (
              <div role="alert" className="product-management-message product-management-error">
                <p>{currentDetail.error.message}</p>
                <button type="button" className="product-management-secondary-button" onClick={() => setSelection({ id: selection.id })}>
                  Retry product details
                </button>
              </div>
            )}
            {error && <p role="alert" className="product-management-message product-management-error">{error}</p>}
            {statusMessage && <p role="status" className="product-management-message product-management-success">{statusMessage}</p>}

            <form onSubmit={handleFormSubmit} className="product-management-form" noValidate>
              <div className="product-management-fields">
                <div className="product-management-field">
                  <label htmlFor="prod-sku">SKU *</label>
                  <input type="text" placeholder="e.g. ABC123XY" maxLength={8} required {...fieldProps('sku', 'prod-sku')} />
                  {fieldMessage('sku', 'prod-sku')}
                </div>
                <div className="product-management-field">
                  <label htmlFor="prod-category">Category *</label>
                  <input type="text" list="product-category-options" required {...fieldProps('category', 'prod-category')} />
                  <datalist id="product-category-options">
                    {categories.map((category) => <option key={category} value={category} />)}
                  </datalist>
                  {fieldMessage('category', 'prod-category')}
                </div>
                <div className="product-management-field product-management-field-full">
                  <label htmlFor="prod-name">Product name *</label>
                  <input type="text" required {...fieldProps('name', 'prod-name')} />
                  {fieldMessage('name', 'prod-name')}
                </div>
                <div className="product-management-field">
                  <label htmlFor="prod-price">Unit price (R) *</label>
                  <input type="number" min="0.01" max="9999.99" step="0.01" required {...fieldProps('unitPrice', 'prod-price')} />
                  {fieldMessage('unitPrice', 'prod-price')}
                </div>
                <div className="product-management-field">
                  <label htmlFor="prod-stock">Stock quantity *</label>
                  <input type="number" min="0" max="9999" step="1" required {...fieldProps('stockQuantity', 'prod-stock')} />
                  {fieldMessage('stockQuantity', 'prod-stock')}
                </div>
              </div>

              {isEditing ? (
                <div className="product-management-active-row">
                  <input
                    id="prod-active"
                    type="checkbox"
                    checked={form.isActive}
                    disabled={formDisabled}
                    aria-invalid={Boolean(fieldErrors.isActive)}
                    aria-describedby={fieldErrors.isActive ? 'prod-active-error' : undefined}
                    onChange={(event) => updateField('isActive', event.target.checked)}
                  />
                  <label htmlFor="prod-active">Active</label>
                  {fieldMessage('isActive', 'prod-active')}
                </div>
              ) : (
                <p className="product-management-hint">New products are created as active.</p>
              )}

              {pendingPayload && (
                <div className="product-management-confirm-box" role="region" aria-label="Confirm product changes">
                  <p className="product-management-confirm-text">
                    Review before saving ({pendingPayload.payload.name} • Category: {pendingPayload.payload.category}
                    {' • Price: '}{RAND.format(pendingPayload.payload.unitPrice)} • Stock: {pendingPayload.payload.stockQuantity}
                    {' • '}{pendingPayload.payload.isActive === false ? 'Inactive' : 'Active'})
                  </p>
                  <div className="product-management-confirm-actions">
                    <button type="button" className="product-management-secondary-button" onClick={() => setPendingPayload(null)} disabled={isSaving}>Review Edits</button>
                    <button type="button" className="product-management-primary-button" onClick={handleConfirmSave} disabled={formDisabled}>
                      {isSaving ? 'Saving...' : 'Confirm & Save'}
                    </button>
                  </div>
                </div>
              )}

              <div className="product-management-footer-bar">
                <p className="product-management-hint">SKU must be unique. Enter a positive price and a whole stock quantity.</p>
                <div className="product-management-actions">
                  {onCancel && (
                    <button type="button" className="product-management-secondary-button" onClick={onCancel} disabled={isSaving}>Cancel</button>
                  )}
                  <button type="submit" className="product-management-primary-button" disabled={formDisabled}>
                    {isSaving ? 'Saving...' : isEditing ? 'Update Product' : 'Save Product'}
                  </button>
                </div>
              </div>
            </form>
          </>
        )}
      </div>
    </section>
  );
}
