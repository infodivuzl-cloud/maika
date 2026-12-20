// Customer accounts: log in with a mobile number and an OTP (sent by Firebase phone sign-in).
// Firebase proves the number on the customer's phone; this file checks Firebase's signed ID token
// and then keeps the customer logged in with our own signed, HttpOnly cookie.
// Login is required to order only when FIREBASE_API_KEY and FIREBASE_PROJECT_ID are set in Vercel.
const crypto = require('crypto');

const COOKIE = 'maika_c';
const DAYS = 90;
const CERTS_URL = process.env.FIREBASE_CERTS_URL || 'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

function config() {
  const apiKey = String(process.env.FIREBASE_API_KEY || '').trim();
  const projectId = String(process.env.FIREBASE_PROJECT_ID || '').trim();
  const on = Boolean(apiKey && projectId && secret());
  return {
    required: on,
    firebase: on ? {
      apiKey, projectId,
      authDomain: String(process.env.FIREBASE_AUTH_DOMAIN || projectId + '.firebaseapp.com').trim(),
      appId: String(process.env.FIREBASE_APP_ID || '').trim() || undefined,
    } : null,
  };
}

function secret() {
  return process.env.SESSION_SECRET || process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.ADMIN_PASSWORD || '';
}
const key = () => crypto.createHash('sha256').update('maika-customer|' + secret()).digest();
const bad = (msg, status) => Object.assign(new Error(msg), { status: status || 400 });

// ---------- Firebase ID token check (RS256, Google's rotating public certificates) ----------
let certs = null, certsUntil = 0;
async function getCerts() {
  if (certs && Date.now() < certsUntil) return certs;
  const r = await fetch(CERTS_URL);
  if (!r.ok) throw new Error('Could not load Firebase certificates (' + r.status + ')');
  const m = /max-age=(\d+)/.exec(r.headers.get('cache-control') || '');
  certs = await r.json(); certsUntil = Date.now() + (m ? Number(m[1]) : 3600) * 1000;
  return certs;
}

async function verifyIdToken(token) {
  const { firebase } = config();
  if (!firebase) throw bad('Login is not switched on.');
  const parts = String(token || '').split('.');
  if (parts.length !== 3) throw bad('Login failed. Please try again.');
  let head, claims;
  try { head = JSON.parse(Buffer.from(parts[0], 'base64url')); claims = JSON.parse(Buffer.from(parts[1], 'base64url')); }
  catch (e) { throw bad('Login failed. Please try again.'); }
  if (head.alg !== 'RS256' || !head.kid) throw bad('Login failed. Please try again.');
  let pem = (await getCerts())[head.kid];
  if (!pem) { certsUntil = 0; pem = (await getCerts())[head.kid]; }
  if (!pem) throw bad('Login failed. Please try again.');
  const ok = crypto.createVerify('RSA-SHA256').update(parts[0] + '.' + parts[1]).verify(crypto.createPublicKey(pem), Buffer.from(parts[2], 'base64url'));
  const now = Math.floor(Date.now() / 1000);
  if (!ok || claims.aud !== firebase.projectId || claims.iss !== 'https://securetoken.google.com/' + firebase.projectId ||
      !claims.sub || !(claims.exp > now) || !(claims.iat <= now + 300) || !(claims.auth_time <= now + 300)) {
    throw bad('Login expired. Please ask for a new OTP.');
  }
  const m = /^\+91([6-9]\d{9})$/.exec(String(claims.phone_number || ''));
  if (!m) throw bad('Please use an Indian mobile number.');
  return m[1];
}

// ---------- our session cookie ----------
function makeCookie(user) {
  const body = Buffer.from(JSON.stringify({ p: user.phone, n: user.name, x: Date.now() + DAYS * 864e5 })).toString('base64url');
  return body + '.' + crypto.createHmac('sha256', key()).update(body).digest('base64url');
}
function setCookie(res, value, maxAge) {
  res.setHeader('Set-Cookie', `${COOKIE}=${encodeURIComponent(value)}; Path=/api; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`);
}
function customerFrom(req) {
  if (!secret()) return null;
  const m = String(req.headers.cookie || '').split(/;\s*/).find(c => c.startsWith(COOKIE + '='));
  const [body, mac] = (m ? decodeURIComponent(m.slice(COOKIE.length + 1)) : '').split('.');
  if (!body || !mac) return null;
  const good = crypto.createHmac('sha256', key()).update(body).digest('base64url');
  if (mac.length !== good.length || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(good))) return null;
  let p; try { p = JSON.parse(Buffer.from(body, 'base64url').toString()); } catch (e) { return null; }
  if (!(p.x > Date.now()) || !/^[6-9]\d{9}$/.test(p.p)) return null;
  return { phone: p.p, name: String(p.n || '') };
}

const cleanName = n => String(n || '').replace(/\s+/g, ' ').trim().slice(0, 80);

// POST /api/order?action=login  { idToken, name? }
async function login(s, req, res, body) {
  const phone = await verifyIdToken(body.idToken);
  const saved = s ? await s.get('accounts', phone) : null;
  const name = cleanName(body.name) || (saved && saved.name) || '';
  if (!name) return res.status(200).json({ needName: true, phone });
  if (name.length < 2) throw bad('Please type your name.');
  const now = new Date().toISOString();
  if (s) await s.put('accounts', phone, Object.assign({}, saved || { phone, createdAt: now }, { name, lastLogin: now }));
  const user = { phone, name };
  setCookie(res, makeCookie(user), DAYS * 86400);
  return res.status(200).json({ ok: true, user });
}
function logout(res) { setCookie(res, '', 0); return res.status(200).json({ ok: true }); }

// Orders: when login is on, the order must come from a logged-in customer and uses their verified number.
function requireCustomer(req, body) {
  if (!config().required) return null;
  const user = customerFrom(req);
  if (!user) throw Object.assign(bad('Please log in with your mobile number to place your order.', 401), { needLogin: true });
  body.customer = Object.assign({}, body.customer || {}, { phone: user.phone });
  return user;
}

module.exports = { config, customerFrom, login, logout, requireCustomer, verifyIdToken };
