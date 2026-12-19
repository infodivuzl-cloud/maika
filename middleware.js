// Vercel Routing Middleware: panel.maika.food shows the admin at its own root, so the address stays "panel.maika.food".
export const config = { matcher: '/' };

export default function middleware(request) {
  const url = new URL(request.url);
  if (url.hostname === 'panel.maika.food') {
    return new Response(null, { headers: { 'x-middleware-rewrite': new URL('/admin', url).toString() } });
  }
  return new Response(null, { headers: { 'x-middleware-next': '1' } });
}
