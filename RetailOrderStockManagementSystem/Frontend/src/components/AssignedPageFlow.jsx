import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/authContext.jsx';
import { requestApi } from '../api/api.js';

function newOrderFlow(token, locationKey) {
  return {
    token,
    locationKey,
    quote: null,
    returningDraft: null,
    restoredDraft: null,
    confirmation: null,
    submittingQuote: null,
    submissionError: null,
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
  return typeof id === 'string' &&
    /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) &&
    id !== '00000000-0000-0000-0000-000000000000';
}

function isSavedOrder(order, customerId) {
  if (!isOrderQuote(order, customerId) || !isOrderId(order.orderId) ||
      order.status !== 'Pending' || typeof order.orderDate !== 'string' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(order.orderDate) || order.orderDate.startsWith('0000-')) {
    return false;
  }

  const date = new Date(`${order.orderDate}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === order.orderDate &&
    (order.discountRuleId === null || (Number.isInteger(order.discountRuleId) && order.discountRuleId > 0)) &&
    order.items.every((line) => Number.isInteger(line.orderLineItemId) && line.orderLineItemId > 0);
}

function useAssignedPageFlow() {
  const { token, role } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const [selectedProduct, setSelectedProduct] = useState(null);
  const [orderFlow, setOrderFlow] = useState(() => newOrderFlow(token, location.key));
  // A new draft or quote must not clear an unverified save.
  const [unverifiedSave, setUnverifiedSave] = useState(null);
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
      return;
    }

    try {
      await requestApi('/api/products', { token, signal });
    } catch {
      // Each catalogue owns its loading and error feedback.
    }
  }, [token]);

  useEffect(() => {
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) fetchProducts({ signal: controller.signal });
    });
    return () => controller.abort();
  }, [fetchProducts]);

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
        json: { customerId: orderRequest.customerId, orderDate: orderRequest.orderDate, items: orderRequest.items },
      });

      if (signal.aborted || orderScope.current !== scope) return;
      if (!isOrderQuote(quote, orderRequest.customerId)) {
        throw new Error('The server returned an incomplete quote. Please try again.');
      }

      setOrderFlow((previous) => ({
        ...previous,
        quote: { ...quote, customerName: orderRequest.customerName, orderDate: orderRequest.orderDate, requestItems: orderRequest.items },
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
      returningDraft: { customerId: quote.customerId, orderDate: quote.orderDate, items: quote.requestItems },
    }));
    navigate('/create-order', { state: { resumeOrderDraft: true } });
  }

  function cancelOrderDraft() {
    setOrderFlow((previous) => ({
      ...newOrderFlow(token, location.key),
      submittingQuote: previous.submittingQuote,
    }));
    navigate(role === 'Admin' ? '/orders' : '/customers');
  }

  function startNewOrder() {
    setOrderFlow(newOrderFlow(token, location.key));
    navigate('/create-order');
  }

  async function handleSubmitOrder() {
    const quote = orderFlow.quote;
    if (!quote || orderFlow.submissionError || unverifiedSave ||
        orderSubmission.current?.token === token) return;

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
        json: { customerId: quote.customerId, orderDate: quote.orderDate, items: requestItems },
      });

      if (!isSavedOrder(savedOrder, quote.customerId)) {
        throw Object.assign(new Error('The saved order response is incomplete.'), {
          verificationReceiptId: savedOrder?.customerId === quote.customerId &&
            Number.isInteger(savedOrder.receiptId) && savedOrder.receiptId > 0
            ? savedOrder.receiptId
            : null,
        });
      }

      if (orderScope.current !== scope) return;

      setOrderFlow({
        ...newOrderFlow(token, location.key),
        confirmation: { quoted, savedOrder },
      });
      fetchProducts({ signal: scope.refreshSignal });
    } catch (error) {
      const explicitlyRejected = [400, 401, 403, 404, 409].includes(error.status);
      if (!explicitlyRejected) {
        setUnverifiedSave(error);
      }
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

  return {
    token,
    role,
    productProps: {
      onEditProduct: setSelectedProduct,
    },
    editorKey,
    editorProps: {
      selectedProduct: activeProduct,
      onSelectProduct: setSelectedProduct,
      onSaved: () => {
        setSelectedProduct(null);
        fetchProducts();
        navigate('/product-management', { replace: true, state: null });
      },
      onCancel: () => {
        setSelectedProduct(null);
        navigate('/products', { state: null });
      },
    },
    draftKey: location.key,
    draftProps: {
      initialDraft: orderFlow.restoredDraft,
      onGetQuote: handleGetQuote,
      onCancel: cancelOrderDraft,
    },
    quoteProps: {
      quote: orderFlow.quote,
      confirmation: orderFlow.confirmation,
      onSubmitOrder: handleSubmitOrder,
      onBack: returnToOrderDraft,
      onStartNewOrder: startNewOrder,
      submitting: Boolean(orderFlow.submittingQuote),
      submissionError: unverifiedSave ?? orderFlow.submissionError,
    },
  };
}

export function AssignedPageFlow({ children }) {
  const flow = useAssignedPageFlow();
  return children(flow);
}
