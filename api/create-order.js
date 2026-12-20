// POST /api/create-order: checks and prices the order on the server, saves it (when the database is set up)
// and opens a Razorpay order for that exact amount.
const { store } = require('./_store');
const shop = require('./_shop');
const { clip } = shop;
const account = require('./_account');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Use POST.' }); }

  const keyId = process.env.RAZORPAY_KEY_ID, secret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !secret) return res.status(503).json({ error: 'Online payment is not switched on yet. Please choose another payment option.' });

  const body = typeof req.body === 'string' ? safeJson(req.body) : (req.body || {});
  const s = store();
  const method = body.customer && body.customer.method === 'upi' ? 'upi' : 'card';
  let order;
  try { account.requireCustomer(req, body); order = await shop.buildOrder(s, body, method); }
  catch (e) {
    if (e.status === 400) return res.status(400).json({ error: e.message });
    if (e.status === 401) return res.status(401).json({ error: e.message, needLogin: true });
    console.error('create-order build', e && e.message);
    return res.status(502).json({ error: 'Could not start the payment. Please try again in a minute.' });
  }

  // Razorpay notes: at most 15 keys, 256 characters each. These show up in the Razorpay dashboard and emails.
  const c = order.customer;
  const notes = {
    maika_order: s ? order.number : '',
    items: clip(order.lines.map(l => `${l.qty} x ${l.name} ${l.pack}`).join('; '), 256),
    customer: clip(c.name, 120),
    phone: '+91 ' + c.phone,
    email: clip(c.email, 120),
    address: clip(c.address, 256),
    delivery: clip(shop.niceDate(order.deliveryDate) + ', ' + order.deliveryTime, 120),
    note: clip(c.note, 256),
    subtotal_inr: String(order.subtotal),
    discount_inr: order.discount ? String(order.discount) : '',
    coupon: order.coupon,
    delivery_inr: String(order.delivery),
  };
  Object.keys(notes).forEach(k => { if (!notes[k]) delete notes[k]; });

  const base = process.env.RAZORPAY_API_BASE || 'https://api.razorpay.com';
  try {
    const r = await fetch(base + '/v1/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from(keyId + ':' + secret).toString('base64') },
      body: JSON.stringify({ amount: order.total * 100, currency: 'INR', receipt: s ? order.number : 'maika_' + Date.now(), notes }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data.id) {
      console.error('Razorpay order failed', r.status, data && data.error);
      return res.status(502).json({ error: 'Could not start the payment. Please try again in a minute.' });
    }
    if (s) {
      order.razorpayOrderId = data.id;
      try { await shop.saveNew(s, order); await s.put('rzp', data.id, { number: order.number }); }
      catch (e) { console.error('create-order save', e && e.message); }
    }
    return res.status(200).json({ orderId: data.id, amount: data.amount, currency: data.currency, keyId, number: s ? order.number : '', order: { lines: order.lines, subtotal: order.subtotal, discount: order.discount, delivery: order.delivery, total: order.total } });
  } catch (e) {
    console.error('Razorpay order error', e && e.message);
    return res.status(502).json({ error: 'Could not reach the payment service. Please try again in a minute.' });
  }
};

function safeJson(s) { try { return JSON.parse(s); } catch (e) { return {}; } }
