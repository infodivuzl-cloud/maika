// Emails through Resend (resend.com). Needs RESEND_API_KEY in Vercel; EMAIL_FROM must use a domain verified in Resend.
// NOTIFY_EMAIL: who gets "new order" emails (comma-separated). Nothing is sent when these are missing.
const { orderText, niceDate, inr, STATUS_LABEL } = require('./_shop');

const SITE = 'https://www.maika.food';
const PANEL = 'https://panel.maika.food';
const WA = 'https://wa.me/919220660377';
const PHONE = '+91 92206 60377';
const CATALOG_IMG = ['pinni', 'panjiri', 'til-laddoo', 'dry-fruit-laddoo', 'chikki'];
const C = { red: '#C5120E', deep: '#640907', cream: '#F6DDB4', soft: '#FDF6EA', ink: '#1E1210', muted: '#5A4743', rule: '#EADCC8', green: '#1F7A3A' };
const FONT = "font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;";

const from = () => process.env.EMAIL_FROM || 'Maika <orders@maika.food>';
const replyTo = () => process.env.REPLY_TO || 'eat@maika.food';
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// ---------- building blocks (tables + inline styles so Gmail, Outlook and phones all show it the same) ----------
function layout({ preheader, title, intro, body, footerNote }) {
  return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>' + esc(title) + '</title></head>' +
    '<body style="margin:0;padding:0;background:' + C.soft + ';">' +
    '<div style="display:none;max-height:0;overflow:hidden;opacity:0;">' + esc(preheader || '') + '</div>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:' + C.soft + ';"><tr><td align="center" style="padding:24px 12px;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#FFFFFF;border-radius:14px;overflow:hidden;border:1px solid ' + C.rule + ';">' +
      '<tr><td align="center" style="background:' + C.red + ';padding:22px 24px;">' +
        '<a href="' + SITE + '" style="text-decoration:none;"><img src="' + SITE + '/images/email-logo.png" width="150" alt="Maika" style="display:block;border:0;width:150px;height:auto;color:#FFFFFF;' + FONT + 'font-size:26px;font-weight:bold;"></a>' +
      '</td></tr>' +
      '<tr><td style="padding:30px 28px 8px;' + FONT + 'color:' + C.ink + ';">' +
        '<h1 style="margin:0 0 10px;font-size:24px;line-height:1.25;font-weight:800;color:' + C.ink + ';">' + esc(title) + '</h1>' +
        (intro ? '<p style="margin:0;font-size:15px;line-height:1.6;color:' + C.muted + ';">' + intro + '</p>' : '') +
      '</td></tr>' +
      body +
      '<tr><td style="background:' + C.cream + ';padding:22px 28px;' + FONT + 'font-size:13px;line-height:1.6;color:' + C.deep + ';" align="center">' +
        '<b style="font-size:14px;">Ghar ka swad, ghar tak.</b><br>' + (footerNote || 'Homemade winter sweets from Bareilly, in small batches.') + '<br>' +
        '<a href="' + WA + '" style="color:' + C.deep + ';">WhatsApp ' + PHONE + '</a> &nbsp;·&nbsp; <a href="https://www.instagram.com/eatmaika/" style="color:' + C.deep + ';">@eatmaika</a> &nbsp;·&nbsp; <a href="' + SITE + '" style="color:' + C.deep + ';">maika.food</a><br>' +
        '<span style="font-size:11px;color:' + C.muted + ';">FSSAI Reg. No. 22726616000352</span>' +
      '</td></tr>' +
    '</table></td></tr></table></body></html>';
}
const section = inner => '<tr><td style="padding:18px 28px 0;' + FONT + 'color:' + C.ink + ';">' + inner + '</td></tr>';
const label = t => '<div style="' + FONT + 'font-size:11px;letter-spacing:.08em;text-transform:uppercase;font-weight:700;color:' + C.red + ';margin:0 0 6px;">' + esc(t) + '</div>';
function button(href, text) {
  return '<tr><td align="center" style="padding:24px 28px 30px;"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:' + C.red + ';border-radius:999px;">' +
    '<a href="' + href + '" style="display:inline-block;padding:13px 28px;' + FONT + 'font-size:15px;font-weight:700;color:#FFFFFF;text-decoration:none;">' + esc(text) + '</a></td></tr></table></td></tr>';
}
function box(inner, border) {
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:' + (border ? '#FFFFFF' : C.soft) + ';border-radius:10px;' + (border ? 'border:2px solid ' + border + ';' : '') + '"><tr><td style="padding:14px 16px;' + FONT + 'font-size:14px;line-height:1.55;color:' + C.ink + ';">' + inner + '</td></tr></table>';
}

function itemsTable(o) {
  const cell = 'border-bottom:1px solid ' + C.rule + ';vertical-align:middle;' + FONT;
  const rows = (o.lines || []).map(l => {
    const img = CATALOG_IMG.includes(l.id) ? '<img src="' + SITE + '/images/catalog/' + l.id + '.jpg" width="52" height="52" alt="" style="display:block;border:0;border-radius:8px;width:52px;height:52px;">' : '';
    return '<tr>' +
      '<td width="60" style="padding:10px 0;' + cell + '">' + img + '</td>' +
      '<td style="padding:10px 8px;' + cell + 'font-size:15px;line-height:1.35;color:' + C.ink + ';"><b>' + esc(l.name) + '</b><br><span style="font-size:13px;color:' + C.muted + ';">' + esc(l.pack || '') + ' · Qty ' + esc(l.qty) + (l.unit != null ? ' × ' + inr(l.unit) : '') + '</span></td>' +
      '<td align="right" style="padding:10px 0;' + cell + 'font-size:15px;color:' + C.ink + ';white-space:nowrap;">' + inr(l.total) + '</td></tr>';
  }).join('');
  const sum = (k, v, strong) => {
    const st = FONT + 'padding:5px 0;font-size:' + (strong ? '17px;font-weight:800;' : '14px;');
    return '<tr><td colspan="2" style="' + st + 'color:' + (strong ? C.ink : C.muted) + ';">' + k + '</td><td align="right" style="' + st + 'color:' + C.ink + ';white-space:nowrap;">' + v + '</td></tr>';
  };
  return '<table role="presentation" width="100%" cellpadding="0" cellspacing="0">' + rows +
    '<tr><td colspan="3" style="height:8px;line-height:8px;font-size:1px;">&nbsp;</td></tr>' +
    sum('Subtotal', inr(o.subtotal)) +
    (o.discount ? sum('Discount' + (o.coupon ? ' (' + esc(o.coupon) + ')' : ''), '−' + inr(o.discount)) : '') +
    sum('Delivery', o.delivery ? inr(o.delivery) : 'Free') +
    sum('Total', inr(o.total), true) + '</table>';
}
function payState(o) {
  if (o.paymentStatus === 'paid') return { kind: 'paid', short: 'Paid online', color: C.green };
  if (o.payment === 'cod' || o.paymentStatus === 'cod') return { kind: 'cod', short: 'Cash on delivery', color: C.deep };
  return { kind: 'unpaid', short: 'Not paid yet', color: C.red };
}
function deliveryBlock(o, forTeam) {
  const c = o.customer || {};
  return label('Delivery') + box(
    '<b>' + esc(niceDate(o.deliveryDate)) + '</b>' + (o.deliveryTime ? ', ' + esc(o.deliveryTime) : '') + '<br><br>' +
    '<b>' + esc(c.name) + '</b><br>' + esc(c.address || '') +
    (forTeam ? '<br><a href="tel:+91' + esc(c.phone) + '" style="color:' + C.red + ';">+91 ' + esc(c.phone) + '</a>' + (c.email ? ' · <a href="mailto:' + esc(c.email) + '" style="color:' + C.red + ';">' + esc(c.email) + '</a>' : '') : '') +
    (c.note ? '<br><br><span style="color:' + C.muted + ';">Note: ' + esc(c.note) + '</span>' : ''));
}
const plain = text => layout({ title: 'Maika', body: section('<p style="margin:0 0 24px;font-size:15px;line-height:1.6;white-space:pre-wrap;">' + esc(text) + '</p>') });

async function send(to, subject, text, htmlBody) {
  const key = process.env.RESEND_API_KEY;
  if (!key || !to || (Array.isArray(to) && !to.length)) return { sent: false };
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 6000);
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST', signal: ctl.signal,
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: from(), reply_to: replyTo(), to: Array.isArray(to) ? to : [to], subject, text, html: htmlBody || plain(text) }),
    });
    clearTimeout(t);
    if (!r.ok) console.error('email failed', r.status, (await r.text()).slice(0, 200));
    return { sent: r.ok };
  } catch (e) { console.error('email error', e && e.message); return { sent: false }; }
}
const team = () => String(process.env.NOTIFY_EMAIL || 'eat@maika.food').split(',').map(s => s.trim()).filter(Boolean);
const canEmail = () => Boolean(process.env.RESEND_API_KEY);
const jars = o => (o.lines || []).reduce((t, l) => t + (Number(l.qty) || 0), 0);
const askWa = o => WA + '?text=' + encodeURIComponent('Hi Maika, about my order ' + o.number);

// ---------- new order (to the team) ----------
function newOrderHtml(o) {
  const p = payState(o), c = o.customer || {}, n = jars(o);
  const payText = p.kind === 'paid' ? 'PAID ONLINE: ' + inr(o.total) + '. Collect nothing.'
    : p.kind === 'cod' ? 'CASH ON DELIVERY: collect ' + inr(o.total) + '.'
    : 'PAYMENT NOT RECEIVED YET (' + inr(o.total) + '). Check before making.';
  const waCustomer = 'https://wa.me/91' + encodeURIComponent(c.phone || '') + '?text=' + encodeURIComponent('Hi ' + (c.name || '') + ', this is Maika about your order ' + o.number + '.');
  return layout({
    preheader: p.short + ' · ' + inr(o.total) + ' · ' + n + ' jars for ' + niceDate(o.deliveryDate),
    title: 'New order ' + o.number,
    intro: esc(c.name) + ' ordered ' + n + (n === 1 ? ' jar' : ' jars') + ' for <b style="color:' + C.ink + ';">' + esc(niceDate(o.deliveryDate)) + '</b>.',
    body:
      section(box('<b style="font-size:16px;color:' + p.color + ';">' + payText + '</b>' + (o.razorpayPaymentId ? '<br><span style="font-size:12px;color:' + C.muted + ';">Razorpay ref: ' + esc(o.razorpayPaymentId) + '</span>' : ''), p.color)) +
      section(label('Items') + itemsTable(o)) +
      section(deliveryBlock(o, true)) +
      section('<a href="' + waCustomer + '" style="' + FONT + 'font-size:14px;color:' + C.red + ';font-weight:700;">Message ' + esc((c.name || 'the customer').split(' ')[0]) + ' on WhatsApp →</a>') +
      button(PANEL + '/orders/' + encodeURIComponent(o.number), 'Open order in panel'),
    footerNote: 'Sent to the Maika team for every new order.',
  });
}
function newOrder(o) {
  const how = o.paymentStatus === 'paid' ? 'PAID ' + inr(o.total) : 'Cash on delivery ' + inr(o.total);
  return send(team(), `New order ${o.number}: ${how}, ${niceDate(o.deliveryDate)}`, orderText(o) + '\n\nOpen the admin: ' + PANEL + '/orders/' + o.number, newOrderHtml(o));
}

// ---------- order confirmation (to the customer) ----------
function confirmationHtml(o) {
  const p = payState(o), c = o.customer || {};
  const first = (c.name || '').split(' ')[0] || 'there';
  const payText = p.kind === 'paid' ? 'Paid online: ' + inr(o.total) + '. Nothing to pay on delivery.'
    : p.kind === 'cod' ? 'Cash on delivery: please keep ' + inr(o.total) + ' ready.'
    : 'Payment pending: ' + inr(o.total) + '.';
  return layout({
    preheader: 'Order ' + o.number + ' for ' + niceDate(o.deliveryDate) + '. ' + p.short + '.',
    title: 'Thank you, ' + first + '!',
    intro: 'We have your order <b style="color:' + C.ink + ';">' + esc(o.number) + '</b>. Maa makes every batch by hand in Bareilly, and we will message you on WhatsApp before delivery.',
    body:
      section(box('<b style="color:' + p.color + ';">' + payText + '</b>', p.color)) +
      section(label('Your order') + itemsTable(o)) +
      section(deliveryBlock(o, false)) +
      section('<p style="margin:0;' + FONT + 'font-size:14px;line-height:1.6;color:' + C.muted + ';">Need to change the address or date? Message us on WhatsApp with your order number.</p>') +
      button(askWa(o), 'Chat with us on WhatsApp'),
  });
}
function confirmation(o) {
  if (!o.customer || !o.customer.email) return Promise.resolve({ sent: false });
  return send(o.customer.email, `Your Maika order ${o.number}`, `Hi ${o.customer.name},\n\nThank you for ordering from Maika. Here are your order details:\n\n${orderText(o)}\n\nWe'll message you on WhatsApp before delivery. Questions? Reply on WhatsApp: ${PHONE}.\n\nMaika`, confirmationHtml(o));
}

// ---------- status updates (to the customer) ----------
const STATUS_TEXT = {
  confirmed: 'Your order is confirmed. Maa will make it fresh for your delivery date.',
  made: 'Your sweets have been made, fresh in this batch.',
  packed: 'Your order is packed and ready to go out.',
  dispatched: 'Your order is on its way.',
  delivered: 'Your order has been delivered. We hope you love it!',
  cancelled: 'Your order has been cancelled. If you paid online, your refund is on its way to the same account.',
};
const STATUS_TITLE = { confirmed: 'Your order is confirmed', made: 'Your sweets are made', packed: 'Your order is packed', dispatched: 'Your order is on its way', delivered: 'Delivered. Enjoy!', cancelled: 'Your order is cancelled' };
const STEPS = ['confirmed', 'made', 'packed', 'dispatched', 'delivered'];
function stepsBar(status) {
  const at = STEPS.indexOf(status);
  if (at < 0) return '';
  const cells = STEPS.map((s, i) => '<td width="20%" align="center" style="padding:0 2px;' + FONT + 'font-size:11px;line-height:1.3;color:' + (i <= at ? C.red : '#B8A99A') + ';font-weight:' + (i === at ? '800' : '600') + ';">' +
    '<div style="height:6px;line-height:6px;font-size:1px;border-radius:3px;background:' + (i <= at ? C.red : C.rule) + ';margin:0 0 6px;">&nbsp;</div>' + esc(STATUS_LABEL[s]) + '</td>').join('');
  return section('<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>' + cells + '</tr></table>');
}
function statusHtml(o, status) {
  const track = status === 'dispatched' && o.tracking ? section(label('Tracking') + box((o.courier ? esc(o.courier) + ': ' : '') + '<b>' + esc(o.tracking) + '</b>')) : '';
  return layout({
    preheader: STATUS_TEXT[status],
    title: STATUS_TITLE[status] || ('Order ' + STATUS_LABEL[status]),
    intro: esc(STATUS_TEXT[status]),
    body: stepsBar(status) + track +
      section(label('Order ' + o.number) + itemsTable(o)) +
      (status === 'cancelled' || status === 'delivered' ? '' : section(deliveryBlock(o, false))) +
      button(askWa(o), status === 'delivered' ? 'Tell us how you liked it' : 'Questions? WhatsApp us'),
  });
}
function statusUpdate(o, status) {
  if (!o.customer || !o.customer.email || !STATUS_TEXT[status]) return Promise.resolve({ sent: false });
  const track = status === 'dispatched' && o.tracking ? `\nTracking: ${o.courier ? o.courier + ' ' : ''}${o.tracking}\n` : '';
  return send(o.customer.email, `Maika order ${o.number}: ${STATUS_LABEL[status]}`, `Hi ${o.customer.name},\n\n${STATUS_TEXT[status]}\n${track}\nOrder ${o.number}, delivery ${niceDate(o.deliveryDate)}.\n\nQuestions? WhatsApp us on ${PHONE}.\n\nMaika`, statusHtml(o, status));
}

module.exports = { send, newOrder, confirmation, statusUpdate, canEmail, team, _html: { newOrderHtml, confirmationHtml, statusHtml } };
