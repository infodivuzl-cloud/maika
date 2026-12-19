// /api/admin?action=...  Maika admin API.
// Logins: each team member has their own email + password (owner or staff). ADMIN_PASSWORD (Vercel) is the master
// owner login, used to set things up and if everyone is locked out. Data lives in the store (api/_store.js).
const crypto = require('crypto');
const { store } = require('./_store');
const shop = require('./_shop');
const notify = require('./_notify');
const { PRODUCTS, CATEGORIES } = require('./_catalog');

const COOKIE = 'maika_admin';
const ADMIN_EMAIL = () => String(process.env.ADMIN_EMAIL || 'eat@maika.food').trim().toLowerCase(); // owner login with ADMIN_PASSWORD
const SESSION_HOURS = 12;
const OWNER_ONLY = ['refund', 'capture', 'product-save', 'product-delete', 'product-image', 'delivery-save', 'coupon-save', 'coupon-delete', 'staff-save', 'staff-reset', 'staff-delete', 'backup', 'test-email'];

const env = () => ({
  pw: process.env.ADMIN_PASSWORD || '',
  keyId: process.env.RAZORPAY_KEY_ID || '',
  secret: process.env.RAZORPAY_KEY_SECRET || '',
  base: process.env.RAZORPAY_API_BASE || 'https://api.razorpay.com',
});
const bad = shop.bad;
const now = () => new Date().toISOString();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sha = v => crypto.createHash('sha256').update(String(v)).digest();
const same = (a, b) => crypto.timingSafeEqual(sha(a), sha(b));
const cleanEmail = v => String(v || '').trim().toLowerCase().slice(0, 120);
const validEmail = v => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v);

// ---------- passwords (scrypt) ----------
function hashPw(pw) { const salt = crypto.randomBytes(16).toString('hex'); return 'scrypt$' + salt + '$' + crypto.scryptSync(String(pw), salt, 64).toString('hex'); }
function checkPw(pw, stored) {
  const [kind, salt, hex] = String(stored || '').split('$');
  if (kind !== 'scrypt' || !salt || !hex) return false;
  const got = crypto.scryptSync(String(pw), salt, 64), want = Buffer.from(hex, 'hex');
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}
function tempPassword() {
  const words = ['gur', 'ghee', 'til', 'pinni', 'chikki', 'kaju', 'badam', 'atta', 'laddoo', 'panjiri', 'jaggery', 'sesame'];
  const b = crypto.randomBytes(4);
  return words[b[0] % words.length] + '-' + words[b[1] % words.length] + '-' + (1000 + (b.readUInt16BE(2) % 9000));
}
const checkNewPw = pw => { if (String(pw || '').length < 10) throw bad('Use at least 10 characters for the password.'); };

// ---------- session (signed, HttpOnly cookie; a password change or turning a login off ends its sessions) ----------
function sessionKey() { const e = env(); return sha('maika-admin|' + e.pw + '|' + e.secret + '|' + (process.env.SESSION_SECRET || '')); }
const pwVer = u => (u && u.hash ? sha(u.hash).toString('hex').slice(0, 12) : 'x');
function makeToken(email, ver) {
  const body = Buffer.from(JSON.stringify({ e: email, v: ver, x: Date.now() + SESSION_HOURS * 3600e3 })).toString('base64url');
  return body + '.' + crypto.createHmac('sha256', sessionKey()).update(body).digest('base64url');
}
async function userFrom(req, s) {
  const e = env(); if (e.pw.length < 10) return null;
  const m = String(req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='));
  const t = m ? decodeURIComponent(m.slice(COOKIE.length + 1)) : '';
  const [body, mac] = t.split('.');
  if (!body || !mac) return null;
  const good = crypto.createHmac('sha256', sessionKey()).update(body).digest('base64url');
  if (mac.length !== good.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(good))) return null;
  let p; try { p = JSON.parse(Buffer.from(body, 'base64url').toString()); } catch (err) { return null; }
  if (!(p.x > Date.now())) return null;
  if (p.e === '*master') return { email: ADMIN_EMAIL(), name: ADMIN_EMAIL(), role: 'owner', master: true };
  if (!s) return null;
  const u = await s.get('staff', p.e);
  if (!u || !u.active || pwVer(u) !== p.v) return null;
  return { email: u.id, name: u.name || u.id, role: u.role === 'owner' ? 'owner' : 'staff' };
}
function setCookie(res, value, maxAge) {
  res.setHeader('Set-Cookie', `${COOKIE}=${encodeURIComponent(value)}; Path=/api/admin; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`);
}
const publicStaff = u => ({ email: u.id, name: u.name || '', role: u.role, active: Boolean(u.active), createdAt: u.createdAt || u._created, lastLogin: u.lastLogin || '' });

// ---------- Razorpay ----------
async function rz(method, path, body) {
  const e = env();
  const r = await fetch(e.base + path, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from(e.keyId + ':' + e.secret).toString('base64') },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) { const msg = (data && data.error && data.error.description) || ('Razorpay error ' + r.status); const err = new Error(msg); err.status = r.status; throw err; }
  return data;
}
function shapePayment(o) {
  const pays = ((o.payments && o.payments.items) || []).map(p => ({
    id: p.id, status: p.status, method: p.method, amount: p.amount / 100, refunded: (p.amount_refunded || 0) / 100,
    captured: !!p.captured, vpa: p.vpa || '', bank: p.bank || '', wallet: p.wallet || '',
    card: p.card ? (p.card.network || '') + ' ' + (p.card.last4 ? '•' + p.card.last4 : '') : '', created: p.created_at,
  }));
  return { id: o.id, created: o.created_at, amount: o.amount / 100, paid: (o.amount_paid || 0) / 100, status: o.status, receipt: o.receipt, notes: o.notes && !Array.isArray(o.notes) ? o.notes : {}, payments: pays };
}

// ---------- order changes ----------
async function changeStatus(s, o, status, by) {
  if (!shop.STATUSES.includes(status)) throw bad('Unknown status.');
  if (o.status === status) return false;
  const was = o.status;
  o.status = status;
  o.history = (o.history || []).concat({ at: now(), by, status, note: shop.STATUS_LABEL[was] + ' → ' + shop.STATUS_LABEL[status] });
  if (status === 'cancelled' && o.stockTaken) { await shop.moveStock(s, o, -1); o.stockTaken = false; }
  if (was === 'cancelled' && !o.stockTaken && (o.paymentStatus === 'cod' || o.paymentStatus === 'paid')) { await shop.moveStock(s, o, 1); o.stockTaken = true; }
  return true;
}

const num = (v, min, max) => { if (v === '' || v == null) return null; const n = Math.round(Number(v)); if (!Number.isFinite(n) || n < min || n > max) throw bad('Please check the numbers.'); return n; };
const slug = v => String(v || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
// A product photo: one of the site's own images, an uploaded one (/api/catalog?image=...) or an https link.
const cleanImage = v => { v = String(v || '').trim().slice(0, 400); return /^\/(images\/[\w./-]+|api\/catalog\?image=[\w-]+)$/.test(v) || /^https:\/\/[^\s"'<>]+$/.test(v) ? v : ''; };
const imageKey = url => (/^\/api\/catalog\?image=([\w-]+)$/.exec(url || '') || [])[1];
async function dropImage(s, url) { const k = imageKey(url); if (k) await s.del('images', k).catch(() => {}); }

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  const action = String((req.query && req.query.action) || new URL(req.url || '/', 'http://x').searchParams.get('action') || '');
  let body = req.body || {};
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  const e = env(), s = store();
  const isPost = req.method === 'POST';

  // state-changing calls must come from the admin page itself (JSON + custom header; cookie is SameSite=Strict)
  if (isPost && req.headers['x-maika-admin'] !== '1') return res.status(403).json({ error: 'Forbidden.' });

  try {
    // ---------- no login needed ----------
    if (action === 'login') {
      if (!isPost) return res.status(405).json({ error: 'Use POST.' });
      if (!e.pw || e.pw.length < 10) return res.status(503).json({ error: 'Admin is not set up yet: add ADMIN_PASSWORD (at least 10 characters) in Vercel and redeploy.' });
      const email = cleanEmail(body.email), pw = String(body.password || '');
      if (email && s) {
        const u = await s.get('staff', email);
        if (u && u.lockUntil && u.lockUntil > Date.now()) { await sleep(600); return res.status(429).json({ error: 'Too many wrong tries. Wait 15 minutes, or use "Forgot password".' }); }
        if (u && u.active && checkPw(pw, u.hash)) {
          await s.put('staff', u.id, Object.assign({}, u, { fails: 0, lockUntil: 0, lastLogin: now() }));
          setCookie(res, makeToken(u.id, pwVer(u)), SESSION_HOURS * 3600);
          return res.status(200).json({ ok: true });
        }
        if (u) { const fails = (u.fails || 0) + 1; await s.put('staff', u.id, Object.assign({}, u, { fails: fails >= 8 ? 0 : fails, lockUntil: fails >= 8 ? Date.now() + 15 * 60e3 : 0 })); }
      }
      if (same(pw, e.pw)) { setCookie(res, makeToken('*master', 'm'), SESSION_HOURS * 3600); return res.status(200).json({ ok: true }); }
      await sleep(900);
      return res.status(401).json({ error: 'Wrong email or password.' });
    }
    if (action === 'logout') { setCookie(res, '', 0); return res.status(200).json({ ok: true }); }

    if (action === 'forgot' && isPost) {
      const email = cleanEmail(body.email);
      const msg = 'If this email has a login, a 6-digit code is on its way. It works for 15 minutes. No email? Ask the owner to reset your password.';
      if (!s || !validEmail(email) || !notify.canEmail()) { await sleep(500); return res.status(200).json({ ok: true, message: msg }); }
      const u = await s.get('staff', email);
      if (u && u.active && !(u.resetSent && Date.now() - u.resetSent < 60e3)) {
        const code = String(100000 + crypto.randomInt(900000));
        await s.put('staff', u.id, Object.assign({}, u, { resetHash: sha(email + '|' + code).toString('hex'), resetExp: Date.now() + 15 * 60e3, resetTries: 0, resetSent: Date.now() }));
        await notify.send(email, 'Your Maika admin code: ' + code, `Your code to set a new Maika admin password is ${code}.\nIt works for 15 minutes.\n\nIf you didn't ask for this, ignore this email.`);
      } else await sleep(500);
      return res.status(200).json({ ok: true, message: msg });
    }
    if (action === 'reset' && isPost) {
      const email = cleanEmail(body.email), code = String(body.code || '').trim();
      checkNewPw(body.password);
      const u = s && validEmail(email) ? await s.get('staff', email) : null;
      const ok = u && u.active && u.resetHash && u.resetExp > Date.now() && (u.resetTries || 0) < 5 && same(sha(email + '|' + code).toString('hex'), u.resetHash);
      if (!ok) {
        if (u && u.resetHash) await s.put('staff', u.id, Object.assign({}, u, { resetTries: (u.resetTries || 0) + 1 }));
        await sleep(700); return res.status(400).json({ error: 'That code is wrong or has expired. Ask for a new one.' });
      }
      const nu = Object.assign({}, u, { hash: hashPw(body.password), resetHash: '', resetExp: 0, resetTries: 0, fails: 0, lockUntil: 0, mustChange: false });
      await s.put('staff', u.id, nu);
      return res.status(200).json({ ok: true });
    }

    const user = await userFrom(req, s);
    if (action === 'session') {
      return res.status(200).json({
        loggedIn: Boolean(user), user, setUp: e.pw.length >= 10,
        setup: { db: Boolean(s), dbKind: s ? s.kind : '', payments: Boolean(e.keyId && e.secret), live: e.keyId.startsWith('rzp_live_'), email: notify.canEmail(), notify: notify.team().join(', '), webhook: Boolean(process.env.RAZORPAY_WEBHOOK_SECRET) },
      });
    }
    if (!user) return res.status(401).json({ error: 'Please log in again.' });
    if (OWNER_ONLY.includes(action) && user.role !== 'owner') return res.status(403).json({ error: 'Only an owner can do this.' });

    // ---------- Razorpay payments (works without the database) ----------
    if (action === 'payments' && !isPost) {
      if (!e.keyId || !e.secret) return res.status(503).json({ error: 'Razorpay keys are not set in Vercel.' });
      const out = [];
      for (let skip = 0; skip < 500; skip += 100) {
        const page = await rz('GET', `/v1/orders?count=100&skip=${skip}&expand[]=payments`);
        const items = page.items || [];
        out.push(...items.map(shapePayment));
        if (items.length < 100) break;
      }
      return res.status(200).json({ payments: out, fetched: Date.now() });
    }
    if (action === 'capture' && isPost) {
      const pid = String(body.paymentId || ''); const amount = Math.round(Number(body.amount) * 100);
      if (!/^pay_\w+$/.test(pid) || !(amount > 0)) return res.status(400).json({ error: 'Bad payment.' });
      const p = await rz('POST', `/v1/payments/${pid}/capture`, { amount, currency: 'INR' });
      return res.status(200).json({ ok: true, status: p.status });
    }
    if (action === 'password' && isPost) {
      if (user.master) return res.status(400).json({ error: 'The master password is changed in Vercel (ADMIN_PASSWORD).' });
      const u = await s.get('staff', user.email);
      if (!checkPw(body.current || '', u.hash)) { await sleep(700); return res.status(400).json({ error: 'Your current password is wrong.' }); }
      checkNewPw(body.password);
      const nu = Object.assign({}, u, { hash: hashPw(body.password), mustChange: false });
      await s.put('staff', u.id, nu);
      setCookie(res, makeToken(u.id, pwVer(nu)), SESSION_HOURS * 3600);
      return res.status(200).json({ ok: true });
    }

    if (!s) return res.status(503).json({ error: 'The database is not set up yet. Add SUPABASE_URL and SUPABASE_SERVICE_KEY in Vercel.', needsDb: true });

    // ---------- everything the admin screens need, in one go ----------
    if (action === 'data' && !isPost) {
      const [orders, products, delivery, coupons, staff] = await Promise.all([
        s.list('orders'), shop.loadProducts(s), shop.loadDelivery(s), s.list('coupons'), user.role === 'owner' ? s.list('staff') : Promise.resolve([]),
      ]);
      const me = !user.master ? staff.find(x => x.id === user.email) || await s.get('staff', user.email) : null;
      return res.status(200).json({
        orders: orders.map(o => { const c = Object.assign({}, o); delete c._updated; return c; }),
        products: Object.values(products), delivery, coupons, staff: staff.map(publicStaff),
        today: shop.todayIST(), mustChange: Boolean(me && me.mustChange), fetched: Date.now(),
      });
    }

    // ---------- orders ----------
    if (action === 'order-update' && isPost) {
      const o = await s.get('orders', String(body.number || ''));
      if (!o) return res.status(404).json({ error: 'Order not found.' });
      const by = user.name || user.email || 'owner';
      let emailed = false;
      if (body.status) {
        const changed = await changeStatus(s, o, String(body.status), by);
        if (changed && body.notify !== false) emailed = (await notify.statusUpdate(o, o.status)).sent;
      }
      if (typeof body.tracking === 'string') o.tracking = shop.clip(body.tracking, 120);
      if (typeof body.courier === 'string') o.courier = shop.clip(body.courier, 60);
      if (typeof body.staffNote === 'string') o.staffNote = shop.clip(body.staffNote, 1000);
      if (typeof body.cashCollected === 'boolean' && body.cashCollected !== o.cashCollected) {
        o.cashCollected = body.cashCollected;
        o.history = (o.history || []).concat({ at: now(), by, note: body.cashCollected ? 'Cash collected ' + shop.inr(o.total) : 'Cash marked not collected' });
      }
      if (body.deliveryDate && body.deliveryDate !== o.deliveryDate) {
        if (!shop.isIso(body.deliveryDate)) throw bad('Bad date.');
        o.history = (o.history || []).concat({ at: now(), by, note: 'Delivery date ' + shop.niceDate(o.deliveryDate) + ' → ' + shop.niceDate(body.deliveryDate) });
        o.deliveryDate = body.deliveryDate;
      }
      if (typeof body.deliveryTime === 'string' && body.deliveryTime) o.deliveryTime = shop.clip(body.deliveryTime, 60);
      await s.put('orders', o.number, o);
      return res.status(200).json({ ok: true, order: o, emailed });
    }
    if (action === 'order-add' && isPost) {
      const paid = body.paid === true;
      const o = await shop.buildOrder(s, body, paid ? 'upi' : 'cod', { admin: true });
      o.source = ['whatsapp', 'phone', 'instagram', 'in person'].includes(body.source) ? body.source : 'whatsapp';
      o.paymentStatus = paid ? 'paid' : 'cod';
      o.history = [{ at: now(), by: user.name || 'owner', note: 'Added by the team (' + o.source + ')' + (paid ? ', already paid' : ', cash on delivery') }];
      await shop.saveNew(s, o);
      await shop.moveStock(s, o, 1); o.stockTaken = true;
      await s.put('orders', o.number, o);
      return res.status(200).json({ ok: true, order: o });
    }
    if (action === 'refund' && isPost) {
      const o = await s.get('orders', String(body.number || ''));
      if (!o || !o.razorpayPaymentId) return res.status(400).json({ error: 'This order has no online payment to refund.' });
      if (body.confirm !== 'REFUND') return res.status(400).json({ error: 'Type REFUND to confirm.' });
      if (o.paymentStatus === 'refunded') return res.status(400).json({ error: 'Already refunded.' });
      const r = await rz('POST', `/v1/payments/${o.razorpayPaymentId}/refund`, { notes: { reason: 'Refunded from Maika admin', order: o.number } });
      o.paymentStatus = 'refunded'; o.refundId = r.id;
      o.history = (o.history || []).concat({ at: now(), by: user.name || 'owner', note: 'Refunded ' + shop.inr(r.amount / 100) + ' (' + r.id + ')' });
      await changeStatus(s, o, 'cancelled', user.name || 'owner');
      await s.put('orders', o.number, o);
      await notify.statusUpdate(o, 'cancelled');
      return res.status(200).json({ ok: true, order: o });
    }

    // ---------- products ----------
    if (action === 'product-save' && isPost) {
      const all = await shop.loadProducts(s), isNew = body.isNew === true;
      let id = String(body.id || '');
      if (isNew) {
        id = slug(body.id || body.name);
        if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(id)) throw bad('Please give the product a name (letters and numbers).');
        if (all[id]) throw bad('There is already a product called "' + all[id].name + '". Please use another name.');
      } else if (!all[id]) return res.status(404).json({ error: 'This product was not found. Please reload the page.' });
      const p = all[id] || {}, v = k => (k in body ? body[k] : p[k]);  // a field left out keeps its current value
      const next = {
        name: shop.clip(v('name'), 60), pack: shop.clip(v('pack'), 30) || '250 g',
        price: num(v('price'), 1, 100000), mrp: num(v('mrp'), 1, 100000), price500: num(v('price500'), 1, 100000), stock: num(v('stock'), 0, 100000),
        category: CATEGORIES.includes(v('category')) ? v('category') : 'classic',
        ing: shop.clip(v('ing'), 120), desc: shop.clip(v('desc'), 500), image: cleanImage(v('image')) || p.image || '',
        bestseller: v('bestseller') === true, active: v('active') !== false, soldOut: v('soldOut') === true,
        sort: num(v('sort'), 0, 999), deleted: false,
      };
      if (!next.name) throw bad('Please add the product name.');
      if (next.price == null) throw bad('Please add a price.');
      if (next.mrp != null && next.mrp < next.price) throw bad('MRP is the price before discount, so it should be more than the selling price. Leave it empty if there is no discount.');
      if (next.sort == null) next.sort = isNew ? Math.max(0, ...Object.values(all).map(x => Number(x.sort) || 0)) + 1 : (p.sort || 1);
      await s.put('products', id, next);
      if (p.image && p.image !== next.image) await dropImage(s, p.image);
      return res.status(200).json({ ok: true, id, product: Object.assign({ id }, next) });
    }
    if (action === 'product-delete' && isPost) {
      const all = await shop.loadProducts(s), id = String(body.id || ''), p = all[id];
      if (!p) return res.status(404).json({ error: 'This product was not found. Please reload the page.' });
      if (PRODUCTS[id]) await s.put('products', id, { deleted: true });  // a starting product: remember it was removed
      else await s.del('products', id);
      await dropImage(s, p.image);
      return res.status(200).json({ ok: true });
    }
    if (action === 'product-image' && isPost) {
      const type = String(body.type || ''), data = String(body.data || '').replace(/^data:[^,]*,/, '');
      if (!['image/webp', 'image/jpeg', 'image/png'].includes(type)) throw bad('Please choose a JPG, PNG or WebP photo.');
      if (!data || data.length > 2800000 || !/^[A-Za-z0-9+/=]+$/.test(data)) throw bad('This photo is too big. Please choose a smaller one.');
      const key = 'p-' + Date.now().toString(36) + '-' + crypto.randomBytes(3).toString('hex');
      await s.put('images', key, { type, b64: data });
      return res.status(200).json({ ok: true, url: '/api/catalog?image=' + key });
    }

    // ---------- delivery days ----------
    if (action === 'delivery-save' && isPost) {
      const closed = Array.isArray(body.closed) ? [...new Set(body.closed.filter(shop.isIso))].sort().slice(0, 400) : [];
      const d = {
        firstDate: shop.isIso(body.firstDate) ? body.firstDate : '', leadDays: num(body.leadDays, 0, 30) || 0, chipDays: num(body.chipDays, 3, 10) || 5,
        dailyJars: num(body.dailyJars, 0, 10000) || 0, closed, fee: num(body.fee, 0, 5000), freeFrom: num(body.freeFrom, 0, 100000),
      };
      if (d.fee == null || d.freeFrom == null) throw bad('Please add the delivery fee and the free-delivery amount.');
      await s.put('settings', 'delivery', d);
      return res.status(200).json({ ok: true, delivery: d });
    }

    // ---------- coupons ----------
    if (action === 'coupon-save' && isPost) {
      const code = String(body.code || '').toUpperCase().replace(/\s+/g, '');
      if (!/^[A-Z0-9_-]{3,30}$/.test(code)) throw bad('Codes are 3 to 30 letters or numbers, no spaces.');
      const old = await s.get('coupons', code);
      if (body.isNew && old) throw bad('That code already exists.');
      if (!['percent', 'amount', 'free_delivery'].includes(body.kind)) throw bad('Choose the kind of discount.');
      const c = {
        code, kind: body.kind, value: body.kind === 'free_delivery' ? 0 : num(body.value, 1, body.kind === 'percent' ? 90 : 100000),
        minOrder: num(body.minOrder, 0, 100000) || 0, maxDiscount: num(body.maxDiscount, 0, 100000) || 0,
        usageLimit: num(body.usageLimit, 0, 1000000) || 0, perCustomerLimit: num(body.perCustomerLimit, 0, 1000) || 0,
        expiresAt: shop.isIso(body.expiresAt) ? body.expiresAt : '', active: body.active !== false, note: shop.clip(body.note, 200),
        createdAt: old ? old.createdAt : now(), createdBy: old ? old.createdBy : (user.name || 'owner'),
      };
      if (c.kind !== 'free_delivery' && !c.value) throw bad('Please add the discount amount.');
      await s.put('coupons', code, c);
      return res.status(200).json({ ok: true });
    }
    if (action === 'coupon-delete' && isPost) {
      const code = String(body.code || '');
      if ((await shop.couponUse(s, code)).length) throw bad('This code has been used on orders, so it can only be switched off.');
      await s.del('coupons', code);
      return res.status(200).json({ ok: true });
    }

    // ---------- team logins ----------
    if (action === 'staff-save' && isPost) {
      const email = cleanEmail(body.email);
      if (!validEmail(email)) throw bad('Please add a valid email.');
      const old = await s.get('staff', email);
      if (body.isNew && old) throw bad('This email already has a login.');
      if (!body.isNew && !old) throw bad('Login not found.');
      if (!user.master && email === user.email && (body.role !== 'owner' || body.active === false)) throw bad('You cannot remove your own owner access.');
      const role = body.role === 'owner' ? 'owner' : 'staff';
      let temp = '';
      const u = Object.assign({}, old || { createdAt: now() }, { name: shop.clip(body.name, 60), role, active: body.active !== false });
      if (!old) { temp = tempPassword(); u.hash = hashPw(temp); u.mustChange = true; }
      await s.put('staff', email, u);
      return res.status(200).json({ ok: true, tempPassword: temp });
    }
    if (action === 'staff-reset' && isPost) {
      const u = await s.get('staff', cleanEmail(body.email));
      if (!u) throw bad('Login not found.');
      const temp = tempPassword();
      await s.put('staff', u.id, Object.assign({}, u, { hash: hashPw(temp), mustChange: true, fails: 0, lockUntil: 0 }));
      return res.status(200).json({ ok: true, tempPassword: temp });
    }
    if (action === 'staff-delete' && isPost) {
      const email = cleanEmail(body.email);
      if (email === user.email) throw bad('You cannot delete your own login.');
      await s.del('staff', email);
      return res.status(200).json({ ok: true });
    }

    // ---------- backup and email test ----------
    if (action === 'backup' && !isPost) {
      const [orders, products, coupons, settings, staff] = await Promise.all([s.list('orders'), s.list('products'), s.list('coupons'), s.list('settings'), s.list('staff')]);
      res.setHeader('Content-Disposition', `attachment; filename="maika-backup-${shop.todayIST()}.json"`);
      return res.status(200).json({ exported: now(), by: user.name, orders, products, coupons, settings, staff: staff.map(publicStaff) });
    }
    if (action === 'test-email' && isPost) {
      const to = notify.team();
      if (!notify.canEmail() || !to.length) throw bad('Add RESEND_API_KEY in Vercel first.');
      const r = await notify.send(to, 'Maika admin test email', 'Order emails from the Maika admin are working.');
      if (!r.sent) throw bad('Resend did not accept the email. Check the key and that maika.food is verified in Resend.');
      return res.status(200).json({ ok: true, to: to.length });
    }

    return res.status(404).json({ error: 'Unknown action.' });
  } catch (err) {
    if (err.status === 400) return res.status(400).json({ error: err.message });
    console.error('admin', action, err && err.message);
    return res.status(err.status && err.status < 500 ? 400 : 502).json({ error: err.message || 'Something went wrong.' });
  }
};
