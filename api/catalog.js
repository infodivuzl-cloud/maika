// GET /api/catalog: live prices and availability, delivery rule and dates, whether codes and online payment are on,
// and the Meta Pixel ID (if set). Prices and stock come from the admin when the database is set up, else api/_catalog.js.
const { MAX_QTY } = require('./_catalog');
const { store } = require('./_store');
const shop = require('./_shop');

// GET /api/catalog?image=<key>: a product photo uploaded in the admin (saved in the store, never changes once saved).
async function image(req, res) {
  const key = String(req.query.image || ''), s = store();
  const img = /^[\w-]{1,80}$/.test(key) && s ? await s.get('images', key).catch(() => null) : null;
  if (!img || !img.b64) { res.setHeader('Cache-Control', 'public, max-age=60'); return res.status(404).send('Not found'); }
  res.setHeader('Content-Type', img.type || 'image/webp');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  return res.status(200).send(Buffer.from(img.b64, 'base64'));
}

module.exports = async (req, res) => {
  if (req.query && req.query.image) return image(req, res);
  const pixelId = /^\d{10,20}$/.test(process.env.META_PIXEL_ID || '') ? process.env.META_PIXEL_ID : '';
  const keyId = process.env.RAZORPAY_KEY_ID || '';
  const enabled = Boolean(keyId && process.env.RAZORPAY_KEY_SECRET);
  let s = store(), products, del, info, couponsOn = false;
  try {
    products = await shop.loadProducts(s); del = await shop.loadDelivery(s); info = await shop.dateInfo(s, del);
    if (s) couponsOn = (await s.list('coupons')).some(c => c.active);
  } catch (e) {
    console.error('catalog', e && e.message); s = null;
    products = await shop.loadProducts(null); del = await shop.loadDelivery(null); info = await shop.dateInfo(null, del);
  }
  const out = {};
  Object.values(products).filter(p => p.active).forEach(p => { out[p.id] = shop.publicProduct(p); });
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=20, stale-while-revalidate=60');
  res.status(200).json({
    products: out,
    delivery: { fee: Number(del.fee), freeFrom: Number(del.freeFrom) },
    dates: { first: info.first, chipDays: info.chipDays, closed: info.closed, full: info.full },
    maxQty: MAX_QTY,
    orders: { saved: Boolean(s), coupons: couponsOn },
    payments: { enabled, provider: 'razorpay', keyId: enabled ? keyId : '' },
    meta: { pixelId },  // Meta Pixel: off until META_PIXEL_ID is set in Vercel; loads only after the visitor accepts
  });
};
