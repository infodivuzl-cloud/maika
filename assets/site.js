/* Maika shared script: phone menu, product filter, cart drawer.
   The cart is kept on this device (localStorage "maika-cart") and read by /cart (checkout). */
(function () {
  // Before 1 January 2027 the site says "Orders open 1 January 2027". From that date, swap those lines for their data-after text.
  if (Date.now() >= Date.parse('2027-01-01T00:00:00+05:30')) {
    document.querySelectorAll('[data-after]').forEach(function (el) { el.textContent = el.getAttribute('data-after'); });
    // search engines read these too: products are in stock now, not pre-order
    document.querySelectorAll('script[type="application/ld+json"]').forEach(function (j) { j.textContent = j.textContent.split('schema.org/PreOrder').join('schema.org/InStock'); });
    document.querySelectorAll('meta[name="description"], meta[property="og:description"], meta[name="twitter:description"]').forEach(function (m) { m.content = m.content.replace(' Orders open 1 January 2027.', ' Order now for delivery on the date you pick.'); });
  }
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
  /* What goes in: slide the ribbon text along the wave, looping after one phrase */
  (function () {
    var run = document.getElementById('wgi-run'), meas = document.getElementById('wgi-measure');
    if (!run || !meas || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    var unit = 0, off = 0, last = 0;
    function step(t) {
      if (!unit) unit = meas.getComputedTextLength() || 0;
      if (last && unit) { off -= (t - last) * 0.055; if (off <= -unit) off += unit; run.setAttribute('startOffset', off.toFixed(1)); }
      last = t; requestAnimationFrame(step);
    }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { unit = 0; });  // re-measure once the ribbon font has loaded
    requestAnimationFrame(step);
  })();
  var fbtns = document.querySelectorAll('[data-filter]'), FILTER = 'all';
  function applyFilter() {
    var n = 0;
    document.querySelectorAll('.grid > li[data-cat]').forEach(function (li) {
      var show = !li.dataset.gone && (FILTER === 'all' || li.dataset.cat === FILTER); li.hidden = !show; if (show) n++;
    });
    var c = document.querySelector('[data-count]'); if (c) c.textContent = n + (n === 1 ? ' product' : ' products');
  }
  fbtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      FILTER = btn.dataset.filter;
      fbtns.forEach(function (b) { b.setAttribute('aria-pressed', b === btn ? 'true' : 'false'); });
      applyFilter();
    });
  });

  /* ---------- Catalogue: products, prices and photos come from the admin (/api/catalog) ---------- */
  /* Fallback list for the first moment; the last catalogue seen is kept on this device (maika-products) */
  var CATALOG = [
    { id: 'pinni', name: 'Pinni', price: 349 },
    { id: 'panjiri', name: 'Panjiri', price: 329 },
    { id: 'til-laddoo', name: 'Til Laddoo', price: 299 },
    { id: 'dry-fruit-laddoo', name: 'Dry Fruit Laddoo', price: 449 },
    { id: 'chikki', name: 'Chikki', price: 249 }
  ];
  var SHIP = { fee: 79, freeFrom: 999 }, PKEY = 'maika-products';
  function inr(n) { return '\u20b9' + Number(n).toLocaleString('en-IN'); }
  function product(id) { for (var i = 0; i < CATALOG.length; i++) if (CATALOG[i].id === id) return CATALOG[i]; return null; }
  /* sizes: the normal pack (250 g), and 500 g when the admin has set a 500 g price */
  function sz(i) { return i && i.size === '500' ? '500' : ''; }
  function unit(p, size) { return size === '500' && p.price500 ? p.price500 : p.price; }
  function packOf(p, size) { return size === '500' ? '500 g' : (p.pack || '250 g'); }
  function okItem(i) { var p = i && product(i.id); return Boolean(p && i.qty > 0 && (!sz(i) || p.price500)); }
  var LIVE = {};
  function useProducts(map) {
    Object.keys(map).forEach(function (id) {
      var live = map[id], p = product(id);
      if (!p) { p = { id: id }; CATALOG.push(p); }
      p.name = live.name; p.price = live.price; p.price500 = live.price500 || null; p.pack = live.pack; p.image = live.image; p.soldOut = live.available === false;
    });
    CATALOG.forEach(function (p) { if (!map[p.id]) p.soldOut = true; });
  }
  try { var cached = JSON.parse(localStorage.getItem(PKEY)); if (cached && typeof cached === 'object') useProducts(cached); } catch (e) {}

  /* Cards on the home and products pages: update the ones in the page, add new products, hide removed ones */
  function priceHtml(live) { return inr(live.price) + (live.mrp ? ' <s class="mrp">' + inr(live.mrp) + '</s>' : ''); }
  function setText(root, sel, text) { var e = root.querySelector(sel); if (e && text != null) e.textContent = text; }
  function fillCard(li, id, live) {
    li.id = 'card-' + id; li.dataset.cat = live.category || li.dataset.cat || 'classic'; delete li.dataset.gone;
    li.querySelectorAll('a[href^="/products#"]').forEach(function (a) { a.href = '/products#' + id; });
    var img = li.querySelector('.card__media img'); if (img && live.image && img.getAttribute('src') !== live.image && img.dataset.img !== live.image) img.src = live.image;
    setText(li, 'h3 a', live.name); setText(li, '.card__ing', live.ing);
    var media = li.querySelector('.card__media'), badge = media && media.querySelector('.card__badge');
    if (live.bestseller && media && !badge) { badge = el('span', 'card__badge', 'Best seller'); media.appendChild(badge); }
    if (!live.bestseller && badge) badge.remove();
    li.querySelectorAll('[data-price]').forEach(function (e) { e.dataset.price = id; e.innerHTML = priceHtml(live); });
    li.querySelectorAll('[data-pack]').forEach(function (e) { e.dataset.pack = id; e.textContent = live.pack; });
    li.querySelectorAll('[data-add]').forEach(function (b) { b.dataset.add = id; b.setAttribute('aria-label', 'Add ' + live.name + ' to cart'); });
    sizes(li, live);
  }
  function showSize(root, live, size) {
    root.querySelectorAll('[data-price]').forEach(function (e) { e.innerHTML = size === '500' ? inr(live.price500) : priceHtml(live); });
    root.querySelectorAll('[data-pack]').forEach(function (e) { e.textContent = size === '500' ? '500 g' : live.pack; });
  }
  function sizes(root, live) {
    var btn = root.querySelector('[data-add]'); if (!btn) return;
    var box = root.querySelector('.sizes');
    if (!live.price500) { if (box) box.remove(); delete btn.dataset.size; return; }
    if (!box) { box = el('div', 'sizes'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', 'Size'); btn.parentNode.insertBefore(box, btn); }
    var cur = btn.dataset.size || '';
    box.innerHTML = '';
    [['', live.pack || '250 g'], ['500', '500 g']].forEach(function (o) {
      var b = el('button', null, o[1]); b.type = 'button'; b.dataset.sizePick = o[0]; b.setAttribute('aria-pressed', String(cur === o[0])); box.appendChild(b);
    });
    showSize(root, live, cur);
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-size-pick]'); if (!b) return;
    var root = b.closest('li[id^="card-"], article.pd'), add = root && root.querySelector('[data-add]'); if (!add) return;
    var live = LIVE[add.dataset.add]; if (!live) return;
    add.dataset.size = b.dataset.sizePick;
    b.parentNode.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
    showSize(root, live, b.dataset.sizePick);
  });
  function fillDetail(a, id, live) {
    a.id = id; a.hidden = false; a.setAttribute('aria-labelledby', 'pd-' + id);
    var img = a.querySelector('.pd__media img'); if (img) { if (live.image && img.getAttribute('src') !== live.image && img.dataset.img !== live.image) img.src = live.image; img.alt = 'Maika ' + live.name + (live.gift ? '' : ' jar'); }
    var h2 = a.querySelector('h2'); if (h2) { h2.id = 'pd-' + id; h2.textContent = live.name; }
    var pdesc = a.querySelector('.pd__desc'); if (pdesc) { pdesc.textContent = live.desc || ''; pdesc.hidden = !live.desc; }
    a.querySelectorAll('dt').forEach(function (dt) {
      var dd = dt.nextElementSibling, k = dt.textContent.trim().toLowerCase(); if (!dd) return;
      if (k === 'inside' && live.ing) dd.textContent = live.ing;
      if (k === 'pack') dd.textContent = live.pack + (live.gift ? '' : ' jar');
    });
    var hb = a.querySelector('.pd__badge');
    if (live.bestseller && !hb && h2) { hb = el('span', 'pd__badge', 'Best seller'); h2.parentNode.insertBefore(hb, h2); }
    if (!live.bestseller && hb) hb.remove();
    a.querySelectorAll('[data-price]').forEach(function (e) { e.dataset.price = id; e.innerHTML = priceHtml(live); });
    a.querySelectorAll('[data-pack]').forEach(function (e) { e.dataset.pack = id; e.textContent = live.pack; });
    a.querySelectorAll('[data-add]').forEach(function (b) { b.dataset.add = id; b.setAttribute('aria-label', 'Add ' + live.name + ' to cart'); });
    sizes(a, live);
  }
  function syncPage(map) {
    var ids = Object.keys(map);
    document.querySelectorAll('ul.grid').forEach(function (grid) {
      /* new cards copy a plain product card, never a gift box card (it has its own flag and photo) */
      var tpl = grid.querySelector('li[id^="card-"]:not([data-cat="gift"])') || grid.querySelector('li[id^="card-"]'); if (!tpl) return;
      tpl = tpl.cloneNode(true); tpl.removeAttribute('data-until'); tpl.querySelectorAll('.card__flag').forEach(function (f) { f.remove(); });
      /* a grid can leave some products out (data-skip) and put some first (data-order), e.g. the home page */
      var skip = (grid.dataset.skip || '').split(','), order = (grid.dataset.order || '').split(',').filter(Boolean);
      var rank = function (id) { var i = order.indexOf(id); return i < 0 ? order.length : i; };
      var gids = ids.filter(function (id) { return skip.indexOf(id) < 0; }).sort(function (a, b) { return rank(a) - rank(b) || ids.indexOf(a) - ids.indexOf(b); });
      gids.forEach(function (id) {
        var li = grid.querySelector('#card-' + CSS.escape(id));
        if (!li) { li = tpl.cloneNode(true); var b = li.querySelector('.card__badge'); if (b) b.remove(); }
        fillCard(li, id, map[id]); grid.appendChild(li);
      });
      grid.querySelectorAll('li[id^="card-"]').forEach(function (li) { if (gids.indexOf(li.id.slice(5)) < 0) { li.dataset.gone = '1'; li.hidden = true; } });
    });
    var first = document.querySelector('article.pd:not(#lohri-box)') || document.querySelector('article.pd');
    if (first) {
      var box = first.parentNode, ptpl = first.cloneNode(true); ptpl.removeAttribute('data-until');
      ids.forEach(function (id) {
        var a = box.querySelector('article.pd#' + CSS.escape(id));
        if (!a) { a = ptpl.cloneNode(true); var b = a.querySelector('.pd__badge'); if (b) b.remove(); }
        fillDetail(a, id, map[id]); box.appendChild(a);
      });
      box.querySelectorAll('article.pd').forEach(function (a) { if (!map[a.id]) a.hidden = true; });
    }
    document.querySelectorAll('[data-add]').forEach(function (b) {
      var p = product(b.dataset.add), out = !p || p.soldOut;
      b.disabled = out; b.classList.toggle('is-soldout', out);
      if (out) b.textContent = 'Sold out';
      else if (b.classList.contains('is-soldout') || b.textContent === 'Sold out') b.textContent = '+ Add to cart';
    });
    applyFilter();
    if (location.hash && !syncPage.jumped) { syncPage.jumped = true; var t = document.getElementById(location.hash.slice(1)); if (t && !t.hidden && t.matches('article.pd')) t.scrollIntoView(); }
  }

  fetch('/api/catalog', { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(function (c) {
    if (!c || !c.products) return;
    LIVE = c.products;
    useProducts(c.products);
    try { localStorage.setItem(PKEY, JSON.stringify(c.products)); } catch (e) {}
    syncPage(c.products);
    if (c.delivery) SHIP = c.delivery;
    cart = cart.filter(okItem);
    if (drawer) render();
  }).catch(function () {});

  /* ---------- Cart ---------- */
  var KEY = 'maika-cart', cart = [];
  try { cart = JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { cart = []; }
  if (!Array.isArray(cart)) cart = [];
  cart = cart.filter(okItem);
  function save() { try { localStorage.setItem(KEY, JSON.stringify(cart)); } catch (e) {} }
  function find(id, size) { size = size || ''; for (var i = 0; i < cart.length; i++) if (cart[i].id === id && sz(cart[i]) === size) return cart[i]; return null; }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function jar(id) { var i = el('img'), p = product(id); i.src = (p && p.image) || '/images/jar-' + id + '.webp'; i.alt = ''; i.loading = 'lazy'; return i; }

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
    var sub = cart.reduce(function (t, i) { var p = product(i.id); return t + (p ? unit(p, sz(i)) * i.qty : 0); }, 0);
    document.getElementById('sum-items').textContent = n;
    document.getElementById('sum-sub').textContent = inr(sub);
    document.getElementById('sum-del').textContent = !cart.length ? inr(SHIP.fee) + ', free from ' + inr(SHIP.freeFrom) : (sub >= SHIP.freeFrom ? 'Free' : inr(SHIP.fee));
    list.textContent = '';
    cart.forEach(function (it) {
      var p = product(it.id), li = el('li', 'ci'), pic = el('div', 'ci__img'); pic.appendChild(jar(it.id));
      var s = sz(it), info = el('div'); info.appendChild(el('p', 'ci__name', p.name)); info.appendChild(el('p', 'ci__price', inr(unit(p, s) * it.qty) + ' \u00b7 ' + packOf(p, s)));
      if (p.price500) {
        var sw = el('div', 'sizes sizes--sm'); sw.setAttribute('role', 'group'); sw.setAttribute('aria-label', 'Size of ' + p.name);
        [['', packOf(p, '')], ['500', '500 g']].forEach(function (o) {
          var b = el('button', null, o[1]); b.type = 'button'; b.dataset.act = 'size'; b.dataset.id = it.id; b.dataset.size = s; b.dataset.to = o[0];
          b.setAttribute('aria-pressed', String(s === o[0])); sw.appendChild(b);
        });
        info.appendChild(sw);
      }
      var row = el('div', 'ci__row'), q = el('div', 'qty');
      var dec = el('button', null, '\u2212'), out = el('output', null, it.qty), inc = el('button', null, '+');
      dec.type = inc.type = 'button'; dec.dataset.act = 'dec'; inc.dataset.act = 'inc'; dec.dataset.id = inc.dataset.id = it.id; dec.dataset.size = inc.dataset.size = s;
      dec.setAttribute('aria-label', 'One less ' + p.name); inc.setAttribute('aria-label', 'One more ' + p.name);
      q.appendChild(dec); q.appendChild(out); q.appendChild(inc); row.appendChild(q); info.appendChild(row);
      var rm = el('button', 'ci__rm'); rm.type = 'button'; rm.dataset.act = 'remove'; rm.dataset.id = it.id; rm.dataset.size = s;
      rm.setAttribute('aria-label', 'Remove ' + p.name); rm.innerHTML = TRASH;
      li.appendChild(pic); li.appendChild(info); li.appendChild(rm); list.appendChild(li);
    });
    moreList.textContent = '';
    var others = CATALOG.filter(function (p) { return !cart.some(function (i) { return i.id === p.id; }) && !p.soldOut; });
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
  function add(id, size) {
    var p = product(id); if (!p || p.soldOut) return;
    size = size === '500' && p.price500 ? '500' : '';
    var it = find(id, size);
    if (it) it.qty++; else { it = { id: id, name: p.name, qty: 1 }; if (size) it.size = size; cart.push(it); }
    save(); render();
    if (window.mkTrack) window.mkTrack('AddToCart', { content_ids: [id], content_name: p.name, content_type: 'product', value: unit(p, size), currency: 'INR' });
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
    var id = b.dataset.id, act = b.dataset.act, size = b.dataset.size || '';
    if (act === 'add') { add(id); var nb = list.querySelector('button[data-act="inc"][data-id="' + id + '"]'); (nb || closeBtn).focus(); return; }
    var it = find(id, size); if (!it) return;
    if (act === 'size') {
      var to = b.dataset.to || ''; if (to === size) return;
      var other = find(id, to);
      if (other) { other.qty += it.qty; cart = cart.filter(function (x) { return x !== it; }); }
      else if (to) it.size = to; else delete it.size;
      size = to;
    }
    else if (act === 'inc') it.qty++; else if (act === 'dec') it.qty--;
    if (act === 'remove' || it.qty < 1) cart = cart.filter(function (x) { return x !== it; });
    save(); render();
    var again = list.querySelector('button[data-act="' + act + '"][data-id="' + id + '"][data-size="' + size + '"]');
    (again || list.querySelector('button') || drawer.querySelector('.more button') || closeBtn).focus();
  });
  /* one listener for every Add button, including cards added from the admin */
  document.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-add]'); if (!btn || btn.disabled) return;
    add(btn.dataset.add, btn.dataset.size);
    btn.classList.add('is-added'); btn.textContent = 'Added \u2713';
    clearTimeout(btn._t); btn._t = setTimeout(function () { btn.classList.remove('is-added'); btn.textContent = '+ Add to cart'; }, 1600);
  });
  /* keep tabs in step if the cart changes in another tab */
  window.addEventListener('storage', function (e) {
    if (e.key !== KEY) return;
    try { cart = (JSON.parse(e.newValue) || []).filter(okItem); } catch (err) { cart = []; }
    render();
  });
  render();
})();
