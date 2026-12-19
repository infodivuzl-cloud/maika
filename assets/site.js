/* Maika shared script: phone menu, product filter, cart drawer.
   The cart is kept on this device (localStorage "maika-cart") and read by /cart (checkout). */
(function () {
  var body = document.body;

  /* ---------- Menu (button on all screens) ---------- */
  var burger = document.querySelector('.burger'), mnav = document.getElementById('mobile-nav');
  function setMenu(open) {
    body.classList.toggle('menu-open', open);
    if (burger) { burger.setAttribute('aria-expanded', open ? 'true' : 'false'); burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu'); }
    if (mnav) mnav.setAttribute('aria-hidden', open ? 'false' : 'true');
    var h = document.querySelector('.site-header');
    if (h) document.documentElement.style.setProperty('--hdr', h.getBoundingClientRect().bottom + 'px');
  }
  if (burger && mnav) {
    burger.addEventListener('click', function () { setMenu(!body.classList.contains('menu-open')); });
    mnav.querySelectorAll('a').forEach(function (a) { a.addEventListener('click', function () { setMenu(false); }); });
    document.addEventListener('click', function (e) {
      if (body.classList.contains('menu-open') && !mnav.contains(e.target) && !burger.contains(e.target)) setMenu(false);
    });
  }

  /* ---------- Product filter (products page) ---------- */
  var fbtns = document.querySelectorAll('[data-filter]');
  fbtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var f = btn.dataset.filter, n = 0;
      fbtns.forEach(function (b) { b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'); });
      document.querySelectorAll('.grid > li[data-cat]').forEach(function (li) {
        var show = f === 'all' || li.dataset.cat === f; li.hidden = !show; if (show) n++;
      });
      var c = document.querySelector('[data-count]'); if (c) c.textContent = n + (n === 1 ? ' product' : ' products');
    });
  });

  /* ---------- Catalogue (from the cards on the page, then live prices from the API) ---------- */
  /* Fallback list; prices are refreshed from api/_catalog.js below */
  var CATALOG = [
    { id: 'pinni', name: 'Pinni', price: 349 },
    { id: 'panjiri', name: 'Panjiri', price: 329 },
    { id: 'til-laddoo', name: 'Til Laddoo', price: 299 },
    { id: 'dry-fruit-laddoo', name: 'Dry Fruit Laddoo', price: 449 },
    { id: 'chikki', name: 'Chikki', price: 249 }
  ];
  var SHIP = { fee: 79, freeFrom: 999 };
  function inr(n) { return '\u20b9' + Number(n).toLocaleString('en-IN'); }
  function product(id) { for (var i = 0; i < CATALOG.length; i++) if (CATALOG[i].id === id) return CATALOG[i]; return null; }
  fetch('/api/catalog', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (c) {
    if (!c) return;
    CATALOG.forEach(function (p) {
      var live = c.products && c.products[p.id];
      if (c.products) p.soldOut = !live || live.available === false;
      if (p.soldOut) document.querySelectorAll('[data-add="' + p.id + '"]').forEach(function (b) { b.disabled = true; b.textContent = 'Sold out'; b.classList.add('is-soldout'); });
      if (!live) return;
      p.price = live.price;
      document.querySelectorAll('[data-price="' + p.id + '"]').forEach(function (e) { e.textContent = inr(live.price); });
      document.querySelectorAll('[data-pack="' + p.id + '"]').forEach(function (e) { e.textContent = live.pack; });
    });
    if (c.delivery) SHIP = c.delivery;
    render();
  }).catch(function () {});

  /* ---------- Cart ---------- */
  var KEY = 'maika-cart', cart = [];
  try { cart = JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { cart = []; }
  if (!Array.isArray(cart)) cart = [];
  cart = cart.filter(function (i) { return i && product(i.id) && i.qty > 0; });
  function save() { try { localStorage.setItem(KEY, JSON.stringify(cart)); } catch (e) {} }
  function find(id) { for (var i = 0; i < cart.length; i++) if (cart[i].id === id) return cart[i]; return null; }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function jar(id) { var i = el('img'); i.src = '/images/jar-' + id + '.webp'; i.alt = ''; i.loading = 'lazy'; return i; }

  var drawer = document.getElementById('cart-drawer'), overlay = document.getElementById('cart-overlay');
  var counts = document.querySelectorAll('.cart-btn .count'), openers = document.querySelectorAll('[data-cart-open]');
  if (!drawer) return;
  var list = drawer.querySelector('.ci-list'), empty = drawer.querySelector('.cart-empty');
  var more = drawer.querySelector('.more'), moreList = more.querySelector('ul');
  var go = drawer.querySelector('.checkout'), closeBtn = drawer.querySelector('.drawer__close'), back = null;
  var TRASH = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 13h9l1-13M10 11v6M14 11v6"/></svg>';

  function render() {
    var n = cart.reduce(function (t, i) { return t + i.qty; }, 0), word = n === 1 ? ' item' : ' items';
    counts.forEach(function (c) { c.textContent = n; });
    openers.forEach(function (o) { o.setAttribute('aria-label', 'Cart, ' + n + word); });
    var sub = cart.reduce(function (t, i) { var p = product(i.id); return t + (p ? p.price * i.qty : 0); }, 0);
    document.getElementById('sum-items').textContent = n;
    document.getElementById('sum-sub').textContent = inr(sub);
    document.getElementById('sum-del').textContent = !cart.length ? inr(SHIP.fee) + ', free from ' + inr(SHIP.freeFrom) : (sub >= SHIP.freeFrom ? 'Free' : inr(SHIP.fee));
    list.textContent = '';
    cart.forEach(function (it) {
      var p = product(it.id), li = el('li', 'ci'), pic = el('div', 'ci__img'); pic.appendChild(jar(it.id));
      var info = el('div'); info.appendChild(el('p', 'ci__name', p.name)); info.appendChild(el('p', 'ci__price', inr(p.price * it.qty)));
      var row = el('div', 'ci__row'), q = el('div', 'qty');
      var dec = el('button', null, '\u2212'), out = el('output', null, it.qty), inc = el('button', null, '+');
      dec.type = inc.type = 'button'; dec.dataset.act = 'dec'; inc.dataset.act = 'inc'; dec.dataset.id = inc.dataset.id = it.id;
      dec.setAttribute('aria-label', 'One less ' + p.name); inc.setAttribute('aria-label', 'One more ' + p.name);
      q.appendChild(dec); q.appendChild(out); q.appendChild(inc); row.appendChild(q); info.appendChild(row);
      var rm = el('button', 'ci__rm'); rm.type = 'button'; rm.dataset.act = 'remove'; rm.dataset.id = it.id;
      rm.setAttribute('aria-label', 'Remove ' + p.name); rm.innerHTML = TRASH;
      li.appendChild(pic); li.appendChild(info); li.appendChild(rm); list.appendChild(li);
    });
    moreList.textContent = '';
    var others = CATALOG.filter(function (p) { return !find(p.id) && !p.soldOut; });
    others.forEach(function (p) {
      var li = el('li'), pic = el('div'); pic.appendChild(jar(p.id));
      var add = el('button', null, '+ Add'); add.type = 'button'; add.dataset.act = 'add'; add.dataset.id = p.id;
      add.setAttribute('aria-label', 'Add ' + p.name + ' to cart');
      li.appendChild(pic); li.appendChild(el('p', null, p.name)); li.appendChild(add); moreList.appendChild(li);
    });
    empty.hidden = cart.length > 0; list.hidden = !cart.length; more.hidden = !cart.length || !others.length;
    go.setAttribute('aria-disabled', cart.length ? 'false' : 'true');
    if (cart.length) go.removeAttribute('tabindex'); else go.setAttribute('tabindex', '-1');
  }
  function add(id) {
    var it = find(id), p = product(id); if (!p || p.soldOut) return;
    if (it) it.qty++; else cart.push({ id: id, name: p.name, qty: 1 });
    save(); render();
    if (window.mkTrack) window.mkTrack('AddToCart', { content_ids: [id], content_name: p.name, content_type: 'product', value: p.price, currency: 'INR' });
    counts.forEach(function (c) { c.classList.remove('bump'); void c.offsetWidth; c.classList.add('bump'); });
  }
  function open() {
    back = document.activeElement; overlay.hidden = false;
    requestAnimationFrame(function () { body.classList.add('cart-open'); });
    drawer.setAttribute('aria-hidden', 'false'); setTimeout(function () { closeBtn.focus({ preventScroll: true }); }, 60);
  }
  function close(restore) {
    body.classList.remove('cart-open'); drawer.setAttribute('aria-hidden', 'true');
    setTimeout(function () { if (!body.classList.contains('cart-open')) overlay.hidden = true; }, 300);
    if (restore !== false && back && back.focus) back.focus({ preventScroll: true });
  }
  openers.forEach(function (o) { o.addEventListener('click', function (e) { e.preventDefault(); setMenu(false); open(); }); });
  closeBtn.addEventListener('click', function () { close(); });
  overlay.addEventListener('click', function () { close(); });
  drawer.querySelector('.keep').addEventListener('click', function () { close(); });
  drawer.querySelector('.cart-empty .btn').addEventListener('click', function (e) {
    var target = document.getElementById('range');
    if (target) { e.preventDefault(); close(false); target.scrollIntoView({ behavior: 'smooth' }); }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && body.classList.contains('menu-open')) { setMenu(false); burger.focus(); return; }
    if (!body.classList.contains('cart-open')) return;
    if (e.key === 'Escape') { close(); return; }
    if (e.key === 'Tab') {
      var f = [].filter.call(drawer.querySelectorAll('button, a[href]:not([tabindex="-1"])'), function (x) { return x.offsetParent !== null; });
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  });
  drawer.querySelector('.drawer__body').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-act]'); if (!b) return;
    var id = b.dataset.id, act = b.dataset.act;
    if (act === 'add') { add(id); var nb = list.querySelector('button[data-act="inc"][data-id="' + id + '"]'); (nb || closeBtn).focus(); return; }
    var it = find(id); if (!it) return;
    if (act === 'inc') it.qty++; else if (act === 'dec') it.qty--;
    if (act === 'remove' || it.qty < 1) cart = cart.filter(function (x) { return x !== it; });
    save(); render();
    var again = list.querySelector('button[data-act="' + act + '"][data-id="' + id + '"]');
    (again || list.querySelector('button') || drawer.querySelector('.more button') || closeBtn).focus();
  });
  document.querySelectorAll('[data-add]').forEach(function (btn) {
    var label = btn.textContent;
    btn.addEventListener('click', function () {
      add(btn.dataset.add);
      btn.classList.add('is-added'); btn.textContent = 'Added \u2713';
      clearTimeout(btn._t); btn._t = setTimeout(function () { btn.classList.remove('is-added'); btn.textContent = label; }, 1600);
    });
  });
  /* keep tabs in step if the cart changes in another tab */
  window.addEventListener('storage', function (e) {
    if (e.key !== KEY) return;
    try { cart = (JSON.parse(e.newValue) || []).filter(function (i) { return i && product(i.id) && i.qty > 0; }); } catch (err) { cart = []; }
    render();
  });
  render();
})();
