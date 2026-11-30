import { useRef } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../auth/authContext.jsx';
import './CreateOrder.css';

const RAND = new Intl.NumberFormat('en-ZA', { style: 'currency', currency: 'ZAR' });
const GUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const EMPTY_GUID = '00000000-0000-0000-0000-000000000000';
const MAX_INT = 2147483647;

function isOrderLine(line) {
  return line &&
    Number.isInteger(line.productId) && line.productId > 0 && line.productId <= MAX_INT &&
    Number.isInteger(line.quantity) && line.quantity > 0 && line.quantity <= MAX_INT;
}

function validQuote(quote) {
  return typeof quote?.customerId === 'string' &&
    GUID.test(quote.customerId) && quote.customerId !== EMPTY_GUID &&
    Array.isArray(quote.requestItems) && quote.requestItems.length > 0 &&
    quote.requestItems.every(isOrderLine) &&
    Array.isArray(quote.items) && quote.items.length > 0 &&
    quote.items.every((line) => isOrderLine(line) &&
      typeof line.productName === 'string' && line.productName.trim() &&
      [line.unitPrice, line.lineTotal].every((amount) => Number.isFinite(amount) && amount >= 0)
    ) &&
    [quote.subtotal, quote.discountPercent, quote.discountAmount, quote.finalTotal]
      .every((amount) => Number.isFinite(amount) && amount >= 0);
}

function QuoteNotice({ message, canCreateOrder = false }) {
  return (
    <section className="order-builder">
      <div className="order-card">
        <h1 className="order-title">Quote Summary</h1>
        <p className="order-error-banner" role="alert">{message}</p>
        {canCreateOrder && <Link className="order-btn-cancel" to="/create-order">Go to Create Order</Link>}
      </div>
    </section>
  );
}

export default function QuoteSummary({
  quote, confirmation, onSubmitOrder, onBack, onStartNewOrder, submitting = false, submissionError,
}) {
  const { token, role } = useAuth();
  if (!token || (role !== 'Staff' && role !== 'Admin')) {
    return (
      <QuoteNotice message={!token
        ? 'Sign in to view a quote.'
        : role == null
          ? 'Your session role is unavailable. Sign in again to view a quote.'
          : 'Only Staff and Admin users can view and submit quotes.'}
      />
    );
  }
  if (confirmation) return <SavedOrderConfirmation confirmation={confirmation} onStartNewOrder={onStartNewOrder} />;
  if (!quote && submitting) {
    return <QuoteNotice message="An earlier order submission is still in progress. Verify whether it was saved before submitting again." />;
  }
  if (!quote) return <QuoteNotice message="No quote generated yet. Create an order to request a quote." canCreateOrder />;
  if (!validQuote(quote)) {
    return <QuoteNotice message="This quote is incomplete. Return to Create Order to request a new quote." canCreateOrder />;
  }
  return (
    <QuoteReview
      quote={quote}
      onSubmitOrder={onSubmitOrder}
      onBack={onBack}
      submitting={submitting}
      submissionError={submissionError}
    />
  );
}

function QuoteReview({ quote, onSubmitOrder, onBack, submitting, submissionError }) {
  const submissionStarted = useRef(false);
  const customerName = typeof quote.customerName === 'string' ? quote.customerName.trim() : '';
  const rejected = submissionError && [400, 401, 403, 404, 409].includes(submissionError.status);
  const fields = rejected
    ? Object.values(submissionError.fieldErrors ?? {}).flat().filter((message) => message !== submissionError.message)
    : [];

  function handleConfirmSubmit() {
    if (submitting || submissionError || submissionStarted.current) return;
    submissionStarted.current = true;
    onSubmitOrder();
  }

  return (
    <section className="order-builder">
      <div className="order-card">
        <div className="order-header">
          <div>
            <h1 className="order-title">Quote Summary</h1>
            <p className="order-subtitle">Review the quote before submitting. The server checks prices and stock again when saving the order.</p>
          </div>
        </div>

        {rejected && (
          <div className="order-error-banner" role="alert">
            <p>{submissionError.message}</p>
            {fields.length > 0 && (
              <ul>{fields.map((message, index) => <li key={index}>{message}</li>)}</ul>
            )}
            <p>Return to Create Order and request a fresh quote before submitting again.</p>
          </div>
        )}
        {submissionError && !rejected && (
          <div className="order-error-banner" role="alert">
            <p>The save could not be verified. The order may have been created. Ask an Admin to verify it before submitting another order.</p>
            {submissionError.verificationOrderId && <p>Order ID returned by the server: {submissionError.verificationOrderId}</p>}
          </div>
        )}

        <div className="quote-summary-meta">
          {customerName && <>Customer: <strong>{customerName}</strong><br /></>}
          {quote.orderDate && <>Order date: <strong>{quote.orderDate}</strong><br /></>}
          Customer ID: <strong>{quote.customerId}</strong>
        </div>

        <OrderLines items={quote.items} />

        {quote.discountPercent > 0 && (
          <div className="quote-highlight-box">
            <h3 className="quote-highlight-title">{quote.discountPercent}% applied discount</h3>
          </div>
        )}

        <OrderTotals order={quote} />

        <div className="order-footer">
          <p className="order-footnote">Submitting creates a Pending order. Stock is reduced only when the order is confirmed.</p>
          <div className="order-actions">
            <button type="button" className="order-btn-cancel" onClick={onBack} disabled={submitting}>Back</button>
            <button
              type="button"
              className="order-btn-submit"
              onClick={handleConfirmSubmit}
              disabled={submitting || Boolean(submissionError)}
            >
              {submitting ? 'Submitting...' : 'Submit Order'}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

function OrderLines({ items }) {
  return (
    <div className="order-table-wrapper">
      <table className="order-table">
        <thead>
          <tr><th>Product</th><th>Qty</th><th>Unit price</th><th>Line total</th></tr>
        </thead>
        <tbody>
          {items.map((line) => (
            <tr key={line.orderLineItemId ?? line.productId}>
              <td>{line.productName}</td>
              <td>{line.quantity}</td>
              <td>{RAND.format(line.unitPrice)}</td>
              <td style={{ fontWeight: 600 }}>{RAND.format(line.lineTotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function OrderTotals({ order }) {
  return (
    <div className="quote-total-grid">
      <div className="quote-total-label">Subtotal</div>
      <div className="quote-total-value">{RAND.format(order.subtotal)}</div>
      <div className="quote-total-label">Applied discount ({order.discountPercent}%)</div>
      <div className="quote-total-value quote-total-discount">{RAND.format(order.discountAmount)}</div>
      <div className="quote-total-label quote-total-final-label">Final Total</div>
      <div className="quote-total-value quote-total-final-value">{RAND.format(order.finalTotal)}</div>
    </div>
  );
}

function SavedOrderConfirmation({ confirmation: { quoted, savedOrder }, onStartNewOrder }) {
  const quotedLines = new Map(quoted.items.map((line) => [line.productId, line]));
  const priceChanges = savedOrder.items.flatMap((line) => {
    const previous = quotedLines.get(line.productId);
    return previous && previous.unitPrice !== line.unitPrice ? [{ line, previous }] : [];
  });
  const linesChanged = savedOrder.items.length !== quoted.items.length || savedOrder.items.some((line) => {
    const previous = quotedLines.get(line.productId);
    return !previous || previous.quantity !== line.quantity || previous.lineTotal !== line.lineTotal;
  });
  const discountChanged = quoted.discountRuleId !== savedOrder.discountRuleId ||
    quoted.discountPercent !== savedOrder.discountPercent || quoted.discountAmount !== savedOrder.discountAmount;
  const pricingChanged = priceChanges.length > 0 || linesChanged || discountChanged ||
    quoted.subtotal !== savedOrder.subtotal || quoted.finalTotal !== savedOrder.finalTotal;

  return (
    <section className="order-builder">
      <div className="order-card">
        <h1 className="order-title">Order Created</h1>
        <p className="order-subtitle" role="status">The order was saved successfully.</p>
        <div className="quote-summary-meta">
          <p>Order ID: <strong>{savedOrder.orderId}</strong></p>
          <p>Order date: <strong>{savedOrder.orderDate}</strong></p>
          <p>Status: <strong>{savedOrder.status}</strong></p>
          <p>Customer ID: <strong>{savedOrder.customerId}</strong></p>
        </div>
        {pricingChanged && (
          <div className="quote-highlight-box">
            <h2 className="quote-highlight-title">The server recalculated the order at submission</h2>
            <p>Original quoted total: {RAND.format(quoted.finalTotal)}</p>
            <p>Actual saved total: {RAND.format(savedOrder.finalTotal)}</p>
            <p>Difference (saved minus quoted): {RAND.format(savedOrder.finalTotal - quoted.finalTotal)}</p>
            {discountChanged && (
              <p>Discount: {quoted.discountPercent}% ({RAND.format(quoted.discountAmount)}) quoted,{' '}
                {savedOrder.discountPercent}% ({RAND.format(savedOrder.discountAmount)}) saved.</p>
            )}
            {priceChanges.map(({ line, previous }) => (
              <p key={line.orderLineItemId}>
                {line.productName} unit price: {RAND.format(previous.unitPrice)} quoted, {RAND.format(line.unitPrice)} saved.
              </p>
            ))}
          </div>
        )}
        <OrderLines items={savedOrder.items} />
        {typeof savedOrder.discountRuleName === 'string' && savedOrder.discountRuleName.trim() && (
          <p className="order-footnote">Applied discount rule: <strong>{savedOrder.discountRuleName}</strong></p>
        )}
        <OrderTotals order={savedOrder} />
        <div className="order-footer">
          <p className="order-footnote">Pending order creation does not deduct stock.</p>
          <button type="button" className="order-btn-submit" onClick={onStartNewOrder}>Start New Order</button>
        </div>
      </div>
    </section>
  );
}
