import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  createBrowserRouter,
  Link,
  Navigate,
  NavLink,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router';
import Customers from './pages/Customers.jsx';
import Products from './pages/Products.jsx';
import ProductManagement from './pages/ProductManagement.jsx';
import CreateOrder from './pages/CreateOrder.jsx';
import QuoteSummary from './pages/QuoteSummary.jsx';
import Orders from './pages/Orders.jsx';
import OrderDetails from './pages/OrderDetails.jsx';
import './App.css';
import Login from './pages/Login.jsx';
import Reports from './pages/Reports.jsx';
import { AuthProvider, useAuth } from './auth/authContext.jsx';
import { requestApi } from './services/api.js';

function newOrderFlow(token, locationKey) {
  return {
    token, locationKey, quote: null, returningDraft: null, restoredDraft: null,
    confirmation: null, submittingQuote: null, submissionError: null,
  };
}

function isOrderQuote(quote, customerId) {
  return quote?.customerId === customerId &&
    Array.isArray(quote.items) && quote.items.length > 0 &&
    quote.items.every((item) =>
      item && Number.isInteger(item.productId) && item.productId > 0 &&
      typeof item.productName === 'string' && item.productName.trim() &&
      Number.isInteger(item.quantity) && item.quantity > 0 &&
      [item.unitPrice, item.lineTotal].every((amount) => Number.isFinite(amount) && amount >= 0)
    ) &&
    [quote.subtotal, quote.discountPercent, quote.discountAmount, quote.finalTotal]
      .every((amount) => Number.isFinite(amount) && amount >= 0);
}

function isOrderId(id) {
  return typeof id === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) &&
    id !== '00000000-0000-0000-0000-000000000000';
}

function isSavedOrder(order, customerId) {
  if (!isOrderQuote(order, customerId) || !isOrderId(order.orderId) || order.status !== 'Pending' ||
      typeof order.orderDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(order.orderDate) ||
      order.orderDate.startsWith('0000-')) {
    return false;
  }

  const date = new Date(`${order.orderDate}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === order.orderDate &&
    (order.discountRuleId === null || (Number.isInteger(order.discountRuleId) && order.discountRuleId > 0)) &&
    order.items.every((line) => Number.isInteger(line.orderLineItemId) && line.orderLineItemId > 0);
}

function AppWorkspace({ selectedProduct, setSelectedProduct }) {
  const { token } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [products, setProducts] = useState([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [productsError, setProductsError] = useState('');

  const [orderFlow, setOrderFlow] = useState(() => newOrderFlow(token, location.key));
  const quoteRequest = useRef(null);
  const orderSubmission = useRef(null);
  const orderScope = useRef(null);

  // A route transition consumes the explicit return draft once.
  if (orderFlow.token !== token) {
    setOrderFlow(newOrderFlow(token, location.key));
  } else if (orderFlow.locationKey !== location.key) {
    const isSummary = location.pathname === '/quote-summary';
    const keepQuote = isSummary && orderFlow.quote !== orderFlow.submittingQuote;
    setOrderFlow({
      ...newOrderFlow(token, location.key),
      quote: keepQuote ? orderFlow.quote : null,
      submissionError: keepQuote ? orderFlow.submissionError : null,
      confirmation: isSummary ? orderFlow.confirmation : null,
      submittingQuote: orderFlow.submittingQuote,
      restoredDraft: location.pathname === '/create-order' && location.state?.resumeOrderDraft === true
        ? orderFlow.returningDraft
        : null,
    });
  }

  useLayoutEffect(() => {
    const refreshController = new AbortController();
    orderScope.current = { refreshSignal: refreshController.signal };
    return () => {
      refreshController.abort();
      quoteRequest.current?.abort();
      quoteRequest.current = null;
      orderScope.current = null;
    };
  }, [token, location.key]);

  const fetchProducts = useCallback(async ({ signal } = {}) => {
    if (!token) {
      setProducts([]);
      setProductsError('');
      setLoadingProducts(false);
      return;
    }
    setLoadingProducts(true);
    setProductsError('');
    try {
      const data = await requestApi('/api/products', { token, signal });
      if (signal?.aborted) return;
      setProducts(Array.isArray(data) ? data : data?.items ?? []);
    } catch (err) {
      if (signal?.aborted) return;
      setProductsError(err.message || 'Unable to load products.');
    } finally {
      if (!signal?.aborted) setLoadingProducts(false);
    }
  }, [token]);

  useEffect(() => {
    const controller = new AbortController();
    // Skip the first load if React's development effect cleanup has already run.
    queueMicrotask(() => {
      if (!controller.signal.aborted) fetchProducts({ signal: controller.signal });
    });
    return () => controller.abort();
  }, [fetchProducts]);

  const categories = useMemo(() => {
    const unique = new Set(
      products
        .map((p) => String(p?.category ?? '').trim())
        .filter((c) => c && c !== 'ALL')
    );
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [products]);

  async function handleGetQuote(orderRequest) {
    if (!token || quoteRequest.current) return;
    const scope = orderScope.current;
    const controller = new AbortController();
    quoteRequest.current = controller;
    const { signal } = controller;
    try {
      const quote = await requestApi('/api/orders/quote', {
        method: 'POST',
        token,
        signal,
        json: { customerId: orderRequest.customerId, items: orderRequest.items },
      });
      if (signal.aborted || orderScope.current !== scope) return;
      if (!isOrderQuote(quote, orderRequest.customerId)) {
        throw new Error('The server returned an incomplete quote. Please try again.');
      }
      setOrderFlow((previous) => ({
        ...previous,
        quote: { ...quote, customerName: orderRequest.customerName, requestItems: orderRequest.items },
      }));
      navigate('/quote-summary');
    } catch (error) {
      if (!signal.aborted && orderScope.current === scope) throw error;
    } finally {
      if (quoteRequest.current === controller) quoteRequest.current = null;
    }
  }

  function returnToOrderDraft() {
    const quote = orderFlow.quote;
    if (!quote || orderFlow.submittingQuote) return;
    setOrderFlow((previous) => ({
      ...previous,
      quote: null,
      submissionError: null,
      returningDraft: { customerId: quote.customerId, items: quote.requestItems },
    }));
    navigate('/create-order', { state: { resumeOrderDraft: true } });
  }

  function cancelOrderDraft() {
    setOrderFlow((previous) => ({ ...newOrderFlow(token, location.key), submittingQuote: previous.submittingQuote }));
    navigate('/orders');
  }

  function startNewOrder() {
    setOrderFlow(newOrderFlow(token, location.key));
    navigate('/create-order');
  }

  async function handleSubmitOrder() {
    const quote = orderFlow.quote;
    if (!quote || orderFlow.submissionError || orderSubmission.current?.token === token) return;
    const scope = orderScope.current;
    if (!scope) return;
    const submission = { token };
    orderSubmission.current = submission;
    const { requestItems, ...quoted } = quote;

    setOrderFlow((previous) => ({ ...previous, submittingQuote: quote }));
    try {
      const savedOrder = await requestApi('/api/orders', {
        method: 'POST',
        token,
        json: {
          customerId: quote.customerId,
          items: requestItems,
        },
      });

      if (orderScope.current !== scope) return;
      if (!isSavedOrder(savedOrder, quote.customerId)) {
        throw Object.assign(new Error('The saved order response is incomplete.'), {
          verificationOrderId: savedOrder?.customerId === quote.customerId && isOrderId(savedOrder.orderId)
            ? savedOrder.orderId
            : null,
        });
      }

      setOrderFlow({
        ...newOrderFlow(token, location.key),
        confirmation: { quoted, savedOrder },
      });
      fetchProducts({ signal: scope.refreshSignal });
    } catch (error) {
      if (orderScope.current === scope) {
        setOrderFlow((previous) => ({ ...previous, submissionError: error }));
      }
    } finally {
      if (orderSubmission.current === submission) {
        orderSubmission.current = null;
        setOrderFlow((previous) => previous.token === token && previous.submittingQuote === quote
          ? { ...previous, submittingQuote: null }
          : previous);
      }
    }
  }

  const activeProduct = location.state?.product ?? selectedProduct;
  const editorKey = activeProduct?.productId ?? activeProduct?.id ?? 'new';

  return (
    <div className="app-content">
      <Routes>
        <Route path="/orders/:orderId" element={<OrderDetails />} />
        <Route path="/orders" element={<Orders />} />
        <Route path="/" element={<Navigate to="/customers" replace />} />
        <Route path="/customers" element={<Customers />} />
        <Route
          path="/products"
          element={
            <Products
              products={products}
              loading={loadingProducts}
              error={productsError}
              onRefresh={fetchProducts}
              onEditProduct={(product) => setSelectedProduct(product)}
            />
          }
        />
        <Route
          path="/product-management"
          element={
            <ProductManagement
              key={editorKey}
              products={products}
              categories={categories}
              selectedProduct={activeProduct}
              onSelectProduct={(product) => setSelectedProduct(product)}
              loading={loadingProducts}
              onRefresh={fetchProducts}
              onSaved={() => {
                setSelectedProduct(null);
                fetchProducts();
                navigate('/product-management', { replace: true, state: null });
              }}
              onCancel={() => {
                setSelectedProduct(null);
                navigate('/products', { state: null });
              }}
            />
          }
        />
        <Route
          path="/create-order"
          element={
            <CreateOrder
              key={location.key}
              initialDraft={orderFlow.restoredDraft}
              onGetQuote={handleGetQuote}
              onCancel={cancelOrderDraft}
            />
          }
        />
        <Route
          path="/quote-summary"
          element={
            <QuoteSummary
              quote={orderFlow.quote}
              confirmation={orderFlow.confirmation}
              onSubmitOrder={handleSubmitOrder}
              onBack={returnToOrderDraft}
              onStartNewOrder={startNewOrder}
              submitting={Boolean(orderFlow.submittingQuote)}
              submissionError={orderFlow.submissionError}
            />
          }
        />
        <Route path="/login" element={<Login />} />
        <Route path="/reports" element={<Reports />} />
        <Route
          path="*"
          element={
            <main>
              <h1>Page not found</h1>
              <Link to="/customers">Go to Customers</Link>
            </main>
          }
        />
      </Routes>
    </div>
  );
}

export default function App() {
  const [selectedProduct, setSelectedProduct] = useState(null);

  return (
    <div className="app-layout">
      <aside className="app-sidebar">
        <p className="sidebar-brand">
          Retail Order
          <br />
          &amp; Stock
        </p>

        <nav aria-label="Main navigation">
          <NavLink to="/customers" className="sidebar-link">
            Customers
          </NavLink>

          <NavLink to="/products" className="sidebar-link">
            Products
          </NavLink>

          <NavLink to="/product-management" className="sidebar-link">
            Product Management
          </NavLink>

          <NavLink to="/create-order" className="sidebar-link">
            Create Order
          </NavLink>

          <NavLink to="/quote-summary" className="sidebar-link">
            Quote Summary
          </NavLink>

          <NavLink to="/orders" className="sidebar-link">
            Orders
          </NavLink>

          <NavLink to="/reports" className="sidebar-link">
            Reports
          </NavLink>
        </nav>
      </aside>

      <AuthProvider>
        <AppWorkspace
          selectedProduct={selectedProduct}
          setSelectedProduct={setSelectedProduct}
        />
      </AuthProvider>
    </div>
  );
}

/* eslint-disable react-refresh/only-export-components */
export const router = createBrowserRouter([
  {
    path: '/*',
    element: <App />,
  },
]);
