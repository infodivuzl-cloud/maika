// POST /api/razorpay-webhook: Razorpay tells us about payments, even if the customer closed the page before we could confirm.
// In Razorpay Dashboard > Webhooks, add https://www.maika.food/api/razorpay-webhook with the "payment.captured" and
// "order.paid" events, and put the same secret in Vercel as RAZORPAY_WEBHOOK_SECRET.
const crypto = require('crypto');
const { store } = require('./_store');
const { markPaid } = require('./_paid');

// The signature covers the exact bytes Razorpay sent, so read the raw stream before anything parses it.
async function rawBody(req) {
  const chunks = [];
  try { if (req.readable !== false) for await (const c of req) chunks.push(Buffer.from(c)); } catch (e) { /* already read */ }
  if (chunks.length) return Buffer.concat(chunks).toString('utf8');
  if (typeof req.body === 'string') return req.body;
  if (Buffer.isBuffer(req.body)) return req.body.toString('utf8');
  return req.body ? JSON.stringify(req.body) : '';
}

const handler = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return res.status(503).json({ error: 'Webhook secret not set.' });
  const raw = await rawBody(req);
  const sig = String(req.headers['x-razorpay-signature'] || '');
  const good = crypto.createHmac('sha256', secret).update(raw).digest('hex');
  if (!/^[a-f0-9]{64}$/.test(sig) || !crypto.timingSafeEqual(Buffer.from(sig, 'hex'), Buffer.from(good, 'hex'))) return res.status(400).json({ error: 'Bad signature.' });
  let ev = {}; try { ev = JSON.parse(raw); } catch (e) { return res.status(400).json({ error: 'Bad body.' }); }
  const pay = ev.payload && ev.payload.payment && ev.payload.payment.entity;
  const ord = ev.payload && ev.payload.order && ev.payload.order.entity;
  const orderId = (pay && pay.order_id) || (ord && ord.id);
  if ((ev.event === 'payment.captured' || ev.event === 'order.paid') && orderId) {
    try { await markPaid(store(), orderId, pay && pay.id, 'razorpay webhook'); }
    catch (e) { console.error('webhook', e && e.message); return res.status(500).json({ error: 'Try again.' }); }
  }
  return res.status(200).json({ ok: true });
};
handler.config = { api: { bodyParser: false } };
module.exports = handler;
