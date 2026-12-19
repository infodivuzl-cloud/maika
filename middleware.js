// Vercel Routing Middleware: on panel.maika.food every admin address (/, /orders, /orders/MK-…, /batch, …)
// shows the admin page, so the address bar stays clean. Other hosts pass straight through.
const SECTIONS = ['/dashboard', '/orders', '/batch', '/customers', '/products', '/dates', '/coupons', '/reports', '/payments', '/team'];
export const config = { matcher: ['/', '/admin', '/dashboard', '/orders/:path*', '/batch/:path*', '/customers/:path*', '/products', '/dates', '/coupons', '/reports', '/payments', '/team'] };

export default function middleware(request) {
  const url = new URL(request.url);
  const p = url.pathname.replace(/\/+$/, '') || '/';
  if (url.hostname === 'panel.maika.food' && (p === '/' || p === '/admin' || SECTIONS.some(s => p === s || p.startsWith(s + '/')))) {
    return new Response(null, { headers: { 'x-middleware-rewrite': new URL('/admin', url).toString() } });
  }
  return new Response(null, { headers: { 'x-middleware-next': '1' } });
}
