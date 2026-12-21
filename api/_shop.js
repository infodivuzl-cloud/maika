// Shop rules shared by checkout and admin: live products, delivery dates, coupons, pricing and saving orders.
const { PRODUCTS, CATEGORIES, DELIVERY, MAX_QTY } = require('./_catalog');

const STATUSES = ['new', 'confirmed', 'made', 'packed', 'dispatched', 'delivered', 'cancelled'];
const STATUS_LABEL = { new: 'New', confirmed: 'Confirmed', made: 'Made', packed: 'Packed', dispatched: 'Dispatched', delivered: 'Delivered', cancelled: 'Cancelled' };
const DEFAULT_DELIVERY = { firstDate: '2027-01-01', leadDays: 1, chipDays: 5, dailyJars: 0, closed: [], fee: DELIVERY.fee, freeFrom: DELIVERY.freeFrom };

const clip = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n);
const inr = n => '\u20b9' + Number(n).toLocaleString('en-IN');
const bad = msg => { const e = new Error(msg); e.status = 400; return e; };

// ---------- dates (India time) ----------
const todayIST = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const isIso = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !isNaN(Date.parse(s + 'T00:00:00Z'));
const DAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const niceDate = iso => { if (!isIso(iso)) return String(iso || ''); const d = new Date(iso + 'T00:00:00Z'); return DAY[d.getUTCDay()] + ', ' + d.getUTCDate() + ' ' + MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); };

// ---------- products ----------
// Products: the starting list in _catalog.js, changed by what the admin saved (store "products").
// A product added in the admin lives only in the store; a starting product deleted in the admin is saved as { deleted: true }.
const TEXT = ['name', 'pack', 'category', 'ing', 'desc', 'image'];
const jarImage = id => '/images/jar-' + id + '.webp';
async function loadProducts(s) {
  const out = {};
  const base = (id, sort) => ({ id, sort, active: true, soldOut: false, stock: null, mrp: null, price500: null, bestseller: false, category: 'classic', ing: '', desc: '', image: '' });
  Object.keys(PRODUCTS).forEach((id, i) => { out[id] = Object.assign(base(id, i + 1), PRODUCTS[id], { image: PRODUCTS[id].image || jarImage(id) }); });
  if (s) (await s.list('products')).forEach(p => {
    if (!p || !p.id) return;
    if (p.deleted) { delete out[p.id]; return; }
    const saved = Object.assign({}, p);
    TEXT.forEach(k => { if (saved[k] == null || saved[k] === '') delete saved[k]; });  // empty text keeps the starting text
    delete saved._created; delete saved._updated; delete saved.deleted;
    out[p.id] = Object.assign(out[p.id] || base(p.id, 100), saved, { id: p.id });
  });
  const list = Object.values(out).filter(p => p.name && Number(p.price) > 0);
  const today = todayIST();
  list.forEach(p => {
    if (!CATEGORIES.includes(p.category)) p.category = 'classic';
    if (!p.image) p.image = '/images/maika-jars-900.webp';
    if (isIso(p.orderBy) && today > p.orderBy) p.active = false;   // ordering window is over (e.g. the Lohri box)
    p.available = Boolean(p.active && !p.soldOut && (p.stock == null || p.stock > 0));
  });
  // a gift box is only available while every jar inside it is
  list.forEach(p => {
    const b = bundleOf(p); if (!b) return;
    if (Object.keys(b).some(id => { const c = out[id]; return !c || !c.available; })) p.available = false;
  });
  list.sort((a, b) => (Number(a.sort) || 0) - (Number(b.sort) || 0) || a.name.localeCompare(b.name));
  const sorted = {}; list.forEach(p => { sorted[p.id] = p; });
  return sorted;
}
// Jars inside a gift box: { productId: count }, or null for a normal product.
function bundleOf(p) {
  const b = p && (p.bundle || (PRODUCTS[p.id] && PRODUCTS[p.id].bundle));
  return b && typeof b === 'object' && Object.keys(b).length ? b : null;
}
const jarsIn = id => { const b = bundleOf(Object.assign({ id }, PRODUCTS[id] || {})); return b ? Object.values(b).reduce((t, n) => t + n, 0) : 1; };
const publicProduct = p => ({
  name: p.name, pack: p.pack, price: p.price, mrp: Number(p.mrp) > Number(p.price) ? Number(p.mrp) : null,
  price500: Number(p.price500) > 0 ? Number(p.price500) : null,
  category: p.category, ing: p.ing || '', desc: p.desc || '', image: p.image, bestseller: Boolean(p.bestseller),
  available: p.available, left: p.stock != null && p.stock > 0 && p.stock <= 5 ? p.stock : null,
  orderBy: isIso(p.orderBy) ? p.orderBy : null, deliverBy: isIso(p.deliverBy) ? p.deliverBy : null, gift: Boolean(bundleOf(p)),
});

// ---------- delivery settings and dates ----------
async function loadDelivery(s) {
  const d = s ? await s.get('settings', 'delivery') : null;
  const out = Object.assign({}, DEFAULT_DELIVERY, d || {});
  delete out.id; delete out._created; delete out._updated;
  return out;
}
const counts = o => o.status !== 'cancelled' && (o.paymentStatus === 'cod' || o.paymentStatus === 'paid');
const jarsOf = o => (o.lines || []).reduce((t, l) => t + (l.qty || 0) * jarsIn(l.id), 0);
async function dateInfo(s, del) {
  const today = todayIST();
  let first = addDays(today, Math.max(0, Number(del.leadDays) || 0));
  if (isIso(del.firstDate) && del.firstDate > first) first = del.firstDate;
  const closed = (del.closed || []).filter(d => d >= today).sort();
  const jars = {}, full = [];
  if (s && Number(del.dailyJars) > 0) {
    (await s.list('orders', { where: [['deliveryDate', 'gte', today]] })).filter(counts).forEach(o => { jars[o.deliveryDate] = (jars[o.deliveryDate] || 0) + jarsOf(o); });
    Object.keys(jars).forEach(d => { if (jars[d] >= Number(del.dailyJars)) full.push(d); });
  }
  return { first, closed, full: full.sort(), jars, limit: Number(del.dailyJars) || 0, chipDays: Number(del.chipDays) || 5 };
}
function checkDate(date, info, newJars) {
  if (!isIso(date)) throw bad('Please choose a delivery date.');
  if (date < info.first) throw bad('The earliest delivery date is ' + niceDate(info.first) + '. Please choose another date.');
  if (date > addDays(info.first, 120)) throw bad('Please choose a delivery date in the next few months.');
  if (info.closed.includes(date)) throw bad('We are not delivering on ' + niceDate(date) + '. Please choose another date.');
  if (info.limit && (info.jars[date] || 0) + newJars > info.limit) throw bad(niceDate(date) + ' is fully booked. Please choose another date.');
}

// ---------- coupons ----------
async function couponUse(s, code) { return (await s.list('orders', { where: [['coupon', 'eq', code]] })).filter(counts); }
async function applyCoupon(s, rawCode, phone, subtotal) {
  const code = clip(rawCode, 30).toUpperCase().replace(/\s+/g, '');
  if (!code) return null;
  if (!s) throw bad('Codes are not available right now.');
  const c = await s.get('coupons', code);
  if (!c || !c.active) throw bad('This code is not valid.');
  if (c.expiresAt && todayIST() > c.expiresAt) throw bad('This code has expired.');
  if (c.minOrder && subtotal < c.minOrder) throw bad('Add ' + inr(c.minOrder - subtotal) + ' more to use this code (minimum order ' + inr(c.minOrder) + ').');
  if (c.usageLimit || c.perCustomerLimit) {
    const used = await couponUse(s, code);
    if (c.usageLimit && used.length >= c.usageLimit) throw bad('This code has been fully used.');
    if (c.perCustomerLimit && phone && used.filter(o => o.customer && o.customer.phone === phone).length >= c.perCustomerLimit) throw bad('You have already used this code.');
  }
  let discount = 0;
  if (c.kind === 'percent') discount = Math.floor(subtotal * Number(c.value) / 100);
  else if (c.kind === 'amount') discount = Math.min(Number(c.value) || 0, subtotal);
  if (c.maxDiscount && discount > c.maxDiscount) discount = Number(c.maxDiscount);
  const label = c.kind === 'percent' ? c.value + '% off' : c.kind === 'amount' ? inr(c.value) + ' off' : 'Free delivery';
  return { code, kind: c.kind, discount, freeDelivery: c.kind === 'free_delivery', label };
}

// ---------- pricing ----------
// Sizes: every product comes in its normal pack (250 g); it also comes in 500 g once a 500 g price is set in the admin.
const BIG = '500', BIG_LABEL = '500 g';
function priceItems(items, products, del, coupon) {
  if (!Array.isArray(items) || items.length === 0) throw bad('Your cart is empty.');
  const lines = [], seen = {}, jars = {};
  for (const it of items) {
    const p = products[it && it.id], qty = Number(it && it.qty), big = it && String(it.size) === BIG;
    if (!p || !p.active) throw bad('A product in your cart is no longer available.');
    if (big && !(Number(p.price500) > 0)) throw bad(p.name + ' is not available in ' + BIG_LABEL + ' right now. Please choose another size.');
    const key = it.id + (big ? ':' + BIG : '');
    if (seen[key]) throw bad('Please check your cart and try again.');
    seen[key] = 1;
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) throw bad('Please choose between 1 and ' + MAX_QTY + ' of each product.');
    if (!p.available) throw bad(p.name + ' is sold out right now. Please remove it from your cart.');
    jars[it.id] = (jars[it.id] || 0) + qty;  // stock counts jars of any size
    if (p.stock != null && jars[it.id] > p.stock) throw bad('Only ' + p.stock + ' ' + p.name + ' left. Please lower the quantity.');
    const b = bundleOf(p);
    if (b) Object.keys(b).forEach(cid => {   // a gift box also uses jars of each sweet inside it
      const c = products[cid]; jars[cid] = (jars[cid] || 0) + qty * b[cid];
      if (c && c.stock != null && jars[cid] > c.stock) throw bad('Only ' + c.stock + ' ' + c.name + ' left for the ' + p.name + '. Please lower the quantity.');
    });
    const unit = big ? Number(p.price500) : p.price;
    lines.push(Object.assign({ id: it.id, name: p.name, pack: big ? BIG_LABEL : p.pack, qty, unit, total: unit * qty }, big ? { size: BIG } : {}));
  }
  const subtotal = lines.reduce((t, l) => t + l.total, 0);
  const discount = coupon ? Math.min(coupon.discount || 0, subtotal) : 0;
  const delivery = subtotal >= Number(del.freeFrom) || (coupon && coupon.freeDelivery) ? 0 : Number(del.fee);
  return { lines, subtotal, discount, delivery, total: subtotal - discount + delivery };
}

// ---------- customer ----------
function readCustomer(c, admin) {
  c = c || {};
  const cust = {
    name: clip(c.name, 80), phone: clip(c.phone, 10), email: clip(c.email, 120).toLowerCase(),
    city: clip(c.city, 60), pin: clip(c.pin, 6), street: clip(c.street, 160), house: clip(c.house, 60),
    floor: clip(c.floor, 20), flat: clip(c.flat, 20), note: clip(c.note, 400),
  };
  if (!cust.name || !/^[6-9]\d{9}$/.test(cust.phone)) throw bad('Please add your name and a 10-digit mobile number.');
  if (cust.email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(cust.email)) throw bad('Please check your email address.');
  if (!admin && (!cust.city || !/^[1-9]\d{5}$/.test(cust.pin) || !cust.street || !cust.house)) throw bad('Please fill in your full address.');
  cust.address = [cust.house, cust.floor && 'Floor ' + cust.floor, cust.flat && 'Flat ' + cust.flat, cust.street,
    [cust.city === 'other' ? 'Other city' : cust.city, cust.pin].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  return cust;
}

// ---------- orders ----------
const CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function orderNumber() {
  let r = ''; const b = require('crypto').randomBytes(4);
  for (let i = 0; i < 4; i++) r += CHARS[b[i] % CHARS.length];
  return 'MK-' + todayIST().slice(2).replace(/-/g, '') + '-' + r;
}

// Checks everything and returns a ready-to-save order (not saved yet).
// opts.admin: an order typed in by the team (phone or WhatsApp), so the address can be partial and date limits don't apply.
async function buildOrder(s, body, payment, opts) {
  const admin = Boolean(opts && opts.admin);
  const products = await loadProducts(s), del = await loadDelivery(s);
  const customer = readCustomer(body.customer, admin);
  const pre = priceItems(body.items, products, del, null);
  const coupon = await applyCoupon(s, body.coupon, customer.phone, pre.subtotal);
  const price = priceItems(body.items, products, del, coupon);
  const deliveryDate = clip(body.deliveryDate, 10);
  if (admin) { if (!isIso(deliveryDate)) throw bad('Please choose a delivery date.'); }
  else {
    checkDate(deliveryDate, await dateInfo(s, del), price.lines.reduce((t, l) => t + l.qty * jarsIn(l.id), 0));
    price.lines.forEach(l => { const p = products[l.id];
      if (p && isIso(p.deliverBy) && deliveryDate > p.deliverBy) throw bad('The ' + p.name + ' is delivered by ' + niceDate(p.deliverBy) + '. Please choose a date up to then.'); });
  }
  const now = new Date().toISOString();
  return {
    number: orderNumber(), createdAt: now, source: 'website',
    payment, paymentStatus: payment === 'cod' ? 'cod' : 'pending',
    customer, deliveryDate, deliveryTime: clip(body.deliveryTime, 60) || 'Any time',
    lines: price.lines, subtotal: price.subtotal, discount: price.discount, coupon: coupon ? coupon.code : '', couponLabel: coupon ? coupon.label : '',
    delivery: price.delivery, total: price.total,
    status: 'new', history: [{ at: now, by: 'customer', note: payment === 'cod' ? 'Order placed (cash on delivery)' : 'Checkout started (' + payment + ')' }],
    tracking: '', courier: '', cashCollected: false, staffNote: '', stockTaken: false,
  };
}
async function saveNew(s, order) {
  for (let i = 0; i < 5; i++) {
    if (await s.add('orders', order.number, order)) return order;
    order.number = orderNumber();
  }
  throw new Error('Could not save the order.');
}

// Stock: taken when an order is placed (cash) or paid (online), returned when it is cancelled.
async function moveStock(s, order, sign) {
  const take = {};
  for (const l of order.lines || []) {
    take[l.id] = (take[l.id] || 0) + l.qty;
    const b = bundleOf(Object.assign({ id: l.id }, PRODUCTS[l.id] || {}, (await s.get('products', l.id)) || {}));
    if (b) Object.keys(b).forEach(cid => { take[cid] = (take[cid] || 0) + l.qty * b[cid]; });   // gift box: its jars too
  }
  for (const id of Object.keys(take)) {
    const p = await s.get('products', id);
    if (p && p.stock != null) await s.put('products', id, Object.assign({}, p, { stock: Math.max(0, Number(p.stock) - sign * take[id]) }));
  }
}

function orderText(o) {
  const lines = (o.lines || []).map(l => `${l.qty} x ${l.name} (${l.pack})  ${inr(l.total)}`);
  return [
    'Order ' + o.number, '',
    ...lines, '',
    'Subtotal: ' + inr(o.subtotal),
    o.discount ? 'Discount (' + o.coupon + '): -' + inr(o.discount) : '',
    'Delivery: ' + (o.delivery ? inr(o.delivery) : 'Free'),
    'Total: ' + inr(o.total) + (o.paymentStatus === 'paid' ? ' (paid online)' : o.payment === 'cod' ? ' (cash on delivery)' : ''),
    '',
    'Deliver on: ' + niceDate(o.deliveryDate) + ', ' + o.deliveryTime,
    'Name: ' + o.customer.name, 'Phone: +91 ' + o.customer.phone,
    o.customer.email ? 'Email: ' + o.customer.email : '',
    'Address: ' + o.customer.address,
    o.customer.note ? 'Note: ' + o.customer.note : '',
  ].filter(x => x !== '').join('\n');
}

module.exports = {
  STATUSES, STATUS_LABEL, MAX_QTY, clip, inr, bad, todayIST, addDays, isIso, niceDate,
  loadProducts, publicProduct, jarImage, loadDelivery, dateInfo, checkDate, counts, jarsOf, couponUse, applyCoupon, priceItems,
  readCustomer, buildOrder, saveNew, moveStock, orderText,
};
