// POST /api/order?action=place   saves a cash-on-delivery order and returns its order number
// POST /api/order?action=coupon  checks a discount code against the cart
// POST /api/order?action=account | login | logout   customer login with mobile number + OTP (see _account.js)
const { store } = require('./_store');
const shop = require('./_shop');
const notify = require('./_notify');
const account = require('./_account');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ error: 'Use POST.' }); }
  const action = String((req.query && req.query.action) || '');
  let body = req.body || {};
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const s = store();

  try {
    if (action === 'account') {
      const c = account.config();
      return res.status(200).json({ required: c.required, firebase: c.firebase, user: c.required ? account.customerFrom(req) : null });
    }
    if (action === 'login') return await account.login(s, req, res, body);
    if (action === 'logout') return account.logout(res);

    if (action === 'coupon') {
      const products = await shop.loadProducts(s), del = await shop.loadDelivery(s);
      const pre = shop.priceItems(body.items, products, del, null);
      const phone = /^[6-9]\d{9}$/.test(String(body.phone || '')) ? String(body.phone) : '';
      const coupon = await shop.applyCoupon(s, body.code, phone, pre.subtotal);
      if (!coupon) return res.status(400).json({ error: 'Please type a code.' });
      const price = shop.priceItems(body.items, products, del, coupon);
      return res.status(200).json({ ok: true, coupon, price });
    }

    if (action === 'place') {
      if (body.website) return res.status(400).json({ error: 'Please try again.' }); // bots fill the hidden field
      account.requireCustomer(req, body);
      const order = await shop.buildOrder(s, body, 'cod');
      if (!s) return res.status(200).json({ saved: false, order: { total: order.total, discount: order.discount, delivery: order.delivery } });
      await shop.saveNew(s, order);
      await shop.moveStock(s, order, 1);
      order.stockTaken = true;
      await s.put('orders', order.number, order);
      await Promise.all([notify.newOrder(order), notify.confirmation(order)]);
      return res.status(200).json({ saved: true, number: order.number, total: order.total, discount: order.discount, delivery: order.delivery });
    }

    return res.status(404).json({ error: 'Unknown action.' });
  } catch (e) {
    if (e.status === 400) return res.status(400).json({ error: e.message });
    if (e.status === 401) return res.status(401).json({ error: e.message, needLogin: true });
    console.error('order', action, e && e.message);
    return res.status(502).json({ error: 'Could not save your order. Please try again, or order on WhatsApp.' });
  }
};
