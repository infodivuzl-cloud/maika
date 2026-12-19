// Emails through Resend (resend.com). Needs RESEND_API_KEY in Vercel; EMAIL_FROM must use a domain verified in Resend.
// NOTIFY_EMAIL: who gets "new order" emails (comma-separated). Nothing is sent when these are missing.
const { orderText, niceDate, inr, STATUS_LABEL } = require('./_shop');

const from = () => process.env.EMAIL_FROM || 'Maika <orders@maika.food>';
const replyTo = () => process.env.REPLY_TO || 'eat@maika.food';
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const html = text => '<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#1E1210;white-space:pre-wrap">' + esc(text) + '</div>';

async function send(to, subject, text) {
  const key = process.env.RESEND_API_KEY;
  if (!key || !to || (Array.isArray(to) && !to.length)) return { sent: false };
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 6000);
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST', signal: ctl.signal,
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: from(), reply_to: replyTo(), to: Array.isArray(to) ? to : [to], subject, text, html: html(text) }),
    });
    clearTimeout(t);
    if (!r.ok) console.error('email failed', r.status, (await r.text()).slice(0, 200));
    return { sent: r.ok };
  } catch (e) { console.error('email error', e && e.message); return { sent: false }; }
}
const team = () => String(process.env.NOTIFY_EMAIL || 'eat@maika.food').split(',').map(s => s.trim()).filter(Boolean);
const canEmail = () => Boolean(process.env.RESEND_API_KEY);

function newOrder(o) {
  const how = o.paymentStatus === 'paid' ? 'PAID ' + inr(o.total) : 'Cash on delivery ' + inr(o.total);
  return send(team(), `New order ${o.number}: ${how}, ${niceDate(o.deliveryDate)}`, orderText(o) + '\n\nOpen the admin: https://panel.maika.food/admin#orders/' + o.number);
}
function confirmation(o) {
  if (!o.customer || !o.customer.email) return Promise.resolve({ sent: false });
  return send(o.customer.email, `Your Maika order ${o.number}`, `Hi ${o.customer.name},\n\nThank you for ordering from Maika. Here are your order details:\n\n${orderText(o)}\n\nWe'll message you on WhatsApp before delivery. Questions? Reply on WhatsApp: +91 92206 60377.\n\nMaika`);
}
const STATUS_TEXT = {
  confirmed: 'Your order is confirmed. Maa will make it fresh for your delivery date.',
  made: 'Your sweets have been made, fresh in this batch.',
  packed: 'Your order is packed and ready to go out.',
  dispatched: 'Your order is on its way.',
  delivered: 'Your order has been delivered. We hope you love it!',
  cancelled: 'Your order has been cancelled. If you paid online, your refund is on its way to the same account.',
};
function statusUpdate(o, status) {
  if (!o.customer || !o.customer.email || !STATUS_TEXT[status]) return Promise.resolve({ sent: false });
  const track = status === 'dispatched' && o.tracking ? `\nTracking: ${o.courier ? o.courier + ' ' : ''}${o.tracking}\n` : '';
  return send(o.customer.email, `Maika order ${o.number}: ${STATUS_LABEL[status]}`, `Hi ${o.customer.name},\n\n${STATUS_TEXT[status]}\n${track}\nOrder ${o.number}, delivery ${niceDate(o.deliveryDate)}.\n\nQuestions? WhatsApp us on +91 92206 60377.\n\nMaika`);
}

module.exports = { send, newOrder, confirmation, statusUpdate, canEmail, team };
