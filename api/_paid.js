// Marks a saved online order as paid (from /api/verify-payment or the Razorpay webhook). Safe to call twice.
const { moveStock } = require('./_shop');
const notify = require('./_notify');

async function markPaid(s, rzpOrderId, paymentId, via) {
  if (!s) return null;
  const link = await s.get('rzp', rzpOrderId);
  if (!link) return null;
  const o = await s.get('orders', link.number);
  if (!o) return null;
  if (o.paymentStatus === 'paid') return o;
  o.paymentStatus = 'paid';
  o.razorpayPaymentId = paymentId || o.razorpayPaymentId || '';
  o.paidAt = new Date().toISOString();
  o.history = (o.history || []).concat({ at: o.paidAt, by: via || 'razorpay', note: 'Paid online' + (paymentId ? ' (' + paymentId + ')' : '') });
  if (!o.stockTaken) { await moveStock(s, o, 1); o.stockTaken = true; }
  await s.put('orders', o.number, o);
  await Promise.all([notify.newOrder(o), notify.confirmation(o)]);
  return o;
}

module.exports = { markPaid };
