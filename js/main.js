/* Mi-Cassa — interactions & motion. GSAP + ScrollTrigger + Lenis; everything degrades to a static page. */
(() => {
  'use strict';
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const root = document.documentElement;
  const G = window.gsap, ST = window.ScrollTrigger;
  const motion = !!(G && ST);
  const reduce = root.classList.contains('reduce');
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const small = matchMedia('(max-width: 767px)').matches;
  const P = window.PHOTOS || {};
  const WA = '243984188271';
  const PRICE = 70, PICKUP = 25;
  const EXPO = 'expo.out', P3 = 'power3.out';

  window.__ready = true;
  if (!motion) root.classList.remove('anim', 'has-loader');
  // ignoreMobileResize: the iOS address bar showing/hiding must not re-measure (and jump) the page
  if (motion) { G.registerPlugin(ST); ST.config({ ignoreMobileResize: true }); }

  /* ---------------- i18n ---------------- */
  let dict = {}, lang = root.lang || 'fr', booted = false;  // booted: fonts are in, safe to measure lines
  const t = (k) => (k in dict ? dict[k] : k);
  // French is inline in the HTML (filled from lang/fr.json by tools/i18n.py); read it back as the starting dictionary.
  $$('[data-i18n]').forEach((el) => { dict[el.dataset.i18n] = el.innerHTML; });

  const LOCALES = { fr: 'fr-FR', en: 'en-GB', ln: 'ln-CD' };
  const fmtDate = (d) => {
    const o = { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' };
    let loc = LOCALES[lang];
    try { if (!Intl.DateTimeFormat.supportedLocalesOf(loc).length) loc = 'fr-FR'; } catch (e) { loc = 'fr-FR'; }
    return d.toLocaleDateString(loc, o);
  };

  function applyText(scope = document) {
    $$('[data-i18n]', scope).forEach((el) => {
      const v = t(el.dataset.i18n);
      if (el.hasAttribute('data-split')) { el._src = v; if (booted) splitLines(el); else el.innerHTML = v; }
      else if (el.innerHTML !== v) el.innerHTML = v;
    });
    $$('[data-i18n-attr]', scope).forEach((el) => {
      el.dataset.i18nAttr.split(',').forEach((p) => { const [a, k] = p.split('='); el.setAttribute(a, t(k)); });
    });
    $$('img[data-alt]', scope).forEach((img) => { img.alt = t(img.dataset.alt); });
    $$('[data-wa]', scope).forEach((a) => { a.href = `https://wa.me/${WA}?text=${encodeURIComponent(t(a.dataset.wa))}`; });
    $$('button.gi', scope).forEach((b) => b.setAttribute('aria-label', t('gal.open')));
  }

  function afterLang() {
    document.title = t('meta.title');
    root.lang = lang;
    $$('[data-lang]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.lang === lang)));
    cloneMarquee();
    updateSummary(false);
    if (motion) ST.refresh();
  }

  async function setLang(l, animate) {
    let d;
    try { d = await (await fetch(`lang/${l}.json`, { cache: 'no-cache' })).json(); }
    catch (e) { root.classList.remove('lang-pending'); return; }
    const swap = () => {
      dict = d; lang = l;
      try { localStorage.setItem('micassa-lang', l); } catch (e) {}
      applyText(); afterLang();
    };
    if (!animate || !motion) {
      swap();
      root.classList.remove('lang-pending');  // the hero intro and scroll reveals bring the text in
      return;
    }
    // fade only text that is on show; text still waiting for its scroll reveal just swaps
    const shown = (e) => e.offsetParent !== null && !e.closest('[hidden]')
      && [e, e.parentElement].every((x) => +getComputedStyle(x).opacity > 0.05);
    const els = $$('[data-i18n]').filter(shown);
    G.to(els, {
      opacity: 0, duration: 0.28, ease: 'power2.in', overwrite: 'auto',
      onComplete() { swap(); G.to(els, { opacity: 1, duration: 0.55, ease: P3, delay: 0.04 }); },
    });
  }

  $$('[data-lang]').forEach((b) => b.addEventListener('click', () => { if (b.dataset.lang !== lang) setLang(b.dataset.lang, true); }));

  /* ---------------- split lines ---------------- */
  // Wraps each rendered line in a mask so it can slide up from behind it.
  function splitLines(el) {
    if (el._src == null) el._src = el.innerHTML;
    const tmp = document.createElement('div');
    tmp.innerHTML = el._src;
    // words are split on whitespace only, so "<em>prévu</em>." stays one word
    const esc = (x) => x.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const words = [];
    let cur = '';
    const push = () => { if (cur) words.push(cur); cur = ''; };
    tmp.childNodes.forEach((n) => {
      if (n.nodeName === 'BR') { push(); words.push('\n'); return; }
      const tag = n.nodeType === 1 ? n.nodeName.toLowerCase() : null;
      n.textContent.split(/(\s+)/).forEach((part) => {
        if (!part) return;
        if (/^\s+$/.test(part)) push();
        else cur += tag ? `<${tag}>${esc(part)}</${tag}>` : esc(part);
      });
    });
    push();
    el.innerHTML = words.map((w) => (w === '\n' ? '<br>' : `<span class="w">${w}</span>`)).join(' ');
    const lines = [];
    let top = null;
    $$('.w', el).forEach((w) => {
      const y = w.offsetTop;
      if (top === null || Math.abs(y - top) > 4) { lines.push([]); top = y; }
      lines[lines.length - 1].push(w.innerHTML);
    });
    el.innerHTML = lines.map((l) => `<span class="line"><span>${l.join(' ')}</span></span>`).join('');
    el.style.visibility = 'visible';
    if (motion && !el._shown) G.set($$('.line > span', el), reduce ? { opacity: 0 } : { yPercent: 112 });
  }

  function revealLines(el, delay = 0) {
    el._shown = true;
    const inner = $$('.line > span', el);
    if (reduce) return G.to(inner, { opacity: 1, duration: 0.8, delay, ease: 'none' });
    return G.to(inner, { yPercent: 0, duration: 1.25, stagger: 0.11, delay, ease: EXPO });
  }

  /* ---------------- photos ---------------- */
  const SLOT_ICON = { exterior: 'building', reception: 'bell', restaurant: 'fork', food: 'plate', hall: 'hall', rooftop: 'sun' };
  const resolve = (key) => (key in P ? P[key] : key);
  const slotOf = (key) => (key in SLOT_ICON ? key : null);

  function imgHTML(name, sizes, altKey, eager) {
    const big = name === 'hero' ? 2400 : 1600;
    return `<img src="images/${name}.webp" srcset="images/${name}-800.webp 800w, images/${name}.webp ${big}w" sizes="${sizes}"`
      + ` alt="" data-alt="${altKey}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" draggable="false">`;
  }
  const slotHTML = (key) => `<div class="slot"><svg class="ic" aria-hidden="true"><use href="#i-${SLOT_ICON[key] || 'camera'}"/></svg>`
    + `<span class="slot__cap" data-i18n="slot.${key}"></span><span class="slot__soon" data-i18n="slot.soon"></span></div>`;
  const altFor = (key, name) => (slotOf(key) ? `slot.${key}` : `alt.${name}`);

  $$('[data-photo]').forEach((fig) => {
    const key = fig.dataset.photo, name = resolve(key);
    if (fig.dataset.ratio) fig.style.aspectRatio = fig.dataset.ratio;
    const img = fig.querySelector('img');
    if (img && name && img.getAttribute('src') === `images/${name}.webp`) return;  // hero is already in the HTML for a fast first paint
    fig.innerHTML = name ? imgHTML(name, fig.dataset.sizes || '100vw', altFor(key, name), fig.hasAttribute('data-eager')) : slotHTML(key);
  });

  // gallery: shortest-column masonry, 3 columns on desktop, 2 below
  const RATIOS = ['4/5', '1/1', '3/4', '4/3', '5/6', '1/1', '3/4', '4/5', '4/3', '1/1', '3/4', '4/5', '5/6'];
  const galAlbum = (P.gallery || []).map(resolve).filter((n) => n);
  const galGrid = $('.gal__grid');
  function buildGallery() {
    const n = matchMedia('(min-width: 1024px)').matches ? 3 : 2;
    if (galGrid._cols === n) return;
    galGrid._cols = n;
    const cols = Array.from({ length: n }, () => ({ h: 0, html: '' }));
    let gi = 0;
    (P.gallery || []).forEach((key, i) => {
      const name = resolve(key), r = RATIOS[i % RATIOS.length], [w, h] = r.split('/').map(Number);
      const col = cols.reduce((a, b) => (b.h < a.h ? b : a));
      col.h += h / w;
      col.html += name
        ? `<button class="gi" type="button" data-gi="${gi++}" style="aspect-ratio:${r}">${imgHTML(name, n === 3 ? '30vw' : '48vw', altFor(key, name))}</button>`
        : `<div class="gi" style="aspect-ratio:${r}">${slotHTML(key)}</div>`;
    });
    galGrid.innerHTML = cols.map((c) => `<div class="gal__col">${c.html}</div>`).join('');
    applyText(galGrid);
    if (motion && galGrid._built) { revealPhotos($$('.gi', galGrid)); ST.refresh(); }
    galGrid._built = true;
  }
  buildGallery();

  /* ---------------- sliders ---------------- */
  const sliders = {};
  $$('.slider').forEach((el) => {
    const set = el.dataset.set, names = P[set] || [], n = names.length;
    el.innerHTML = `<div class="slider__stage">${names.map((nm, i) => `<div class="slide${i ? '' : ' is-on'}">${imgHTML(nm, '(min-width: 1024px) 62vw, 100vw', `alt.${nm}`)}</div>`).join('')}</div>
      <div class="slider__ui">
        <button class="slider__btn" type="button" data-i18n-attr="aria-label=room.prev"><svg class="ic"><use href="#i-arrow-l"/></svg></button>
        <span class="slider__meta" aria-live="polite"><span class="slider__count">01 / ${String(n).padStart(2, '0')}</span><span class="slider__bar" aria-hidden="true"><i></i></span></span>
        <button class="slider__btn" type="button" data-i18n-attr="aria-label=room.next"><svg class="ic"><use href="#i-arrow"/></svg></button>
      </div>`;
    el.setAttribute('role', 'group');
    el.setAttribute('aria-roledescription', 'carousel');
    el.dataset.i18nAttr = 'aria-label=room.deluxe';
    const card = el.closest('.room');
    const slides = $$('.slide', el), bar = $('.slider__bar i', el), count = $('.slider__count', el);
    const [prev, next] = $$('.slider__btn', el);
    let i = 0;
    const paint = () => {
      count.textContent = `${String(i + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}`;
      if (motion) G.to(bar, { scaleX: (i + 1) / n, duration: 1, ease: EXPO }); else bar.style.transform = `scaleX(${(i + 1) / n})`;
      if (card) card.classList.toggle('is-bath', names[i].startsWith('bath'));  // highlights the matching amenity list
    };
    function go(to) {
      to = (to + n) % n;
      if (to === i) return;
      const a = slides[i], b = slides[to];
      a.classList.remove('is-on'); b.classList.add('is-on');
      if (motion) {
        G.killTweensOf([a, b]);
        G.to(a, { opacity: 0, duration: 1.1, ease: 'power2.out' });
        G.fromTo(b, { opacity: 0, scale: reduce ? 1 : 1.06 }, { opacity: 1, scale: 1, duration: 1.3, ease: EXPO });
      }
      i = to; paint();
    }
    // when the showcase is pinned, scroll drives the photos, so the arrows scroll instead (el._nav)
    const step = (d) => (el._nav ? el._nav(i + d) : go(i + d));
    prev.addEventListener('click', () => step(-1));
    next.addEventListener('click', () => step(1));
    // drag / swipe; a click without a drag opens the photo large
    const stage = $('.slider__stage', el);
    let x0 = null, moved = false;
    stage.addEventListener('pointerdown', (e) => { x0 = e.clientX; moved = false; stage.setPointerCapture(e.pointerId); });
    stage.addEventListener('pointermove', (e) => { if (x0 !== null && Math.abs(e.clientX - x0) > 8) moved = true; });
    stage.addEventListener('pointerup', (e) => {
      if (x0 === null) return;
      const dx = e.clientX - x0; x0 = null;
      if (Math.abs(dx) > 45) step(dx < 0 ? 1 : -1);
      else if (!moved) openLB(set, i, $('img', slides[i]));
    });
    stage.addEventListener('pointercancel', () => { x0 = null; });
    paint();
    sliders[set] = { el, n, go, get i() { return i; }, img: () => $('img', slides[i]) };
  });

  // images in the rooms (and the off-screen horizontal panels) start loading once the section is near
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return;
      $$('img[loading="lazy"]', e.target).forEach((img) => { img.loading = 'eager'; });
      const fr = $('iframe[data-src]', e.target);
      if (fr) { fr.src = fr.dataset.src; fr.removeAttribute('data-src'); }
      io.unobserve(e.target);
    }), { rootMargin: '120% 0px' });
    $$('.rooms, .acc__map').forEach((s) => io.observe(s));
  } else {
    $$('iframe[data-src]').forEach((f) => { f.src = f.dataset.src; });
  }

  /* ---------------- lightbox (FLIP from the clicked image) ---------------- */
  const lb = $('.lb'), lbImg = $('.lb__img'), lbCount = $('.lb__count');
  let album = [], li = 0, opener = null;
  const albumOf = (k) => (k === 'gallery' ? galAlbum : P[k] || []);

  function showLB(idx) {
    li = (idx + album.length) % album.length;
    const nm = album[li];
    lbImg.srcset = `images/${nm}-800.webp 800w, images/${nm}.webp ${nm === 'hero' ? 2400 : 1600}w`;
    lbImg.sizes = '90vw';
    lbImg.src = `images/${nm}.webp`;
    lbImg.dataset.alt = `alt.${nm}`;
    lbImg.alt = t(`alt.${nm}`);
    lbCount.textContent = `${String(li + 1).padStart(2, '0')} / ${String(album.length).padStart(2, '0')}`;
  }

  async function openLB(key, idx, fromImg) {
    album = albumOf(key);
    if (!album.length) return;
    opener = document.activeElement;
    lb.hidden = false;
    lenis && lenis.stop();
    root.style.overflow = 'hidden';
    const quick = fromImg && (fromImg.currentSrc || fromImg.src);
    if (motion && quick && !reduce) {
      lbImg.removeAttribute('srcset');
      lbImg.src = quick;
      try { await lbImg.decode(); } catch (e) {}
      // the <img> fills the frame with object-fit: contain, so measure the picture inside it
      const E = lbImg.getBoundingClientRect(), first = fromImg.getBoundingClientRect();
      const r = (lbImg.naturalWidth || 4) / (lbImg.naturalHeight || 3);
      const cw = Math.min(E.width, E.height * r), ch = cw / r;
      const s = Math.max(first.width / cw, first.height / ch);
      const ix = Math.max(0, (E.width - first.width / s) / 2 / E.width) * 100;
      const iy = Math.max(0, (E.height - first.height / s) / 2 / E.height) * 100;
      const dx = first.left + first.width / 2 - (E.left + E.width / 2);
      const dy = first.top + first.height / 2 - (E.top + E.height / 2);
      G.fromTo(lbImg, { x: dx, y: dy, scale: s, clipPath: `inset(${iy}% ${ix}% ${iy}% ${ix}%)` },
        { x: 0, y: 0, scale: 1, clipPath: 'inset(0% 0% 0% 0%)', duration: 1, ease: EXPO, onComplete: () => showLB(idx) });
      G.fromTo('.lb__bg', { opacity: 0 }, { opacity: 1, duration: 0.6, ease: 'power2.out' });
      G.fromTo('.lb__btn, .lb__count', { opacity: 0 }, { opacity: 1, duration: 0.6, delay: 0.35 });
      li = idx;
      lbCount.textContent = `${String(idx + 1).padStart(2, '0')} / ${String(album.length).padStart(2, '0')}`;
    } else {
      showLB(idx);
      if (motion) G.fromTo(lb, { opacity: 0 }, { opacity: 1, duration: 0.4 });
    }
    $('.lb__close').focus();
  }

  function closeLB() {
    const done = () => {
      lb.hidden = true; root.style.overflow = ''; lenis && lenis.start();
      G && G.set([lb, lbImg], { clearProps: 'all' });
      opener && opener.focus && opener.focus({ preventScroll: true });
    };
    if (motion) G.to(lb, { opacity: 0, duration: 0.45, ease: 'power2.inOut', onComplete: done }); else done();
  }

  function stepLB(dir) {
    if (!motion || reduce) return showLB(li + dir);
    G.to(lbImg, {
      opacity: 0, x: -dir * 40, duration: 0.3, ease: 'power2.in',
      onComplete() { showLB(li + dir); G.fromTo(lbImg, { opacity: 0, x: dir * 40 }, { opacity: 1, x: 0, duration: 0.7, ease: EXPO }); },
    });
  }

  $('.lb__close').addEventListener('click', closeLB);
  $('.lb__bg').addEventListener('click', closeLB);
  $('.lb__prev').addEventListener('click', () => stepLB(-1));
  $('.lb__next').addEventListener('click', () => stepLB(1));
  let lx = null;
  lb.addEventListener('pointerdown', (e) => { lx = e.clientX; });
  lb.addEventListener('pointerup', (e) => { if (lx !== null && Math.abs(e.clientX - lx) > 50) stepLB(e.clientX < lx ? 1 : -1); lx = null; });
  document.addEventListener('keydown', (e) => {
    if (lb.hidden) return;
    if (e.key === 'Escape') closeLB();
    else if (e.key === 'ArrowRight') stepLB(1);
    else if (e.key === 'ArrowLeft') stepLB(-1);
    else if (e.key === 'Tab') trap(e, $$('.lb__btn', lb));
  });
  function trap(e, items) {
    const first = items[0], last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    else if (!items.includes(document.activeElement)) { e.preventDefault(); first.focus(); }
  }

  galGrid.addEventListener('click', (e) => {
    const b = e.target.closest('button.gi');
    if (b) openLB('gallery', +b.dataset.gi, $('img', b));
  });
  $$('[data-album]').forEach((b) => b.addEventListener('click', () => {
    const s = sliders[b.dataset.album];
    openLB(b.dataset.album, s.i, s.img());
  }));

  /* ---------------- smooth scroll ---------------- */
  let lenis = null;
  // smooth scroll only with a mouse/trackpad; touch devices keep native scrolling (Lenis janks and breaks pinning on iOS)
  if (motion && window.Lenis && !reduce && fine) {
    lenis = new window.Lenis({ duration: 1.2, easing: (x) => Math.min(1, 1.001 - Math.pow(2, -10 * x)), smoothWheel: true });
    lenis.on('scroll', ST.update);
    G.ticker.add((time) => lenis.raf(time * 1000));
    G.ticker.lagSmoothing(0);
  }
  const hdr = $('.hdr'), menu = $('#menu'), burger = $('.burger');
  function scrollToEl(target) {
    const off = -(hdr.offsetHeight - 1);
    if (lenis) lenis.scrollTo(target, { offset: target === 0 ? 0 : off, duration: 1.4 });
    else if (target === 0) scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' });
    else scrollTo({ top: target.getBoundingClientRect().top + scrollY + off, behavior: reduce ? 'auto' : 'smooth' });
  }
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || a.getAttribute('href').length < 2) return;
    const id = a.getAttribute('href').slice(1);
    const target = id === 'top' ? 0 : document.getElementById(id);
    if (target === null) return;
    e.preventDefault();
    const go = () => {
      scrollToEl(target);
      const el = target || document.getElementById('main');
      if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '-1');
      el.focus({ preventScroll: true });
    };
    if (!menu.hidden) closeMenu(go); else go();
  });

  /* ---------------- header ---------------- */
  const hero = $('.hero'), fab = $('.fab');
  let lastY = scrollY;
  function onScroll() {
    const y = scrollY, heroEnd = hero.offsetHeight - hdr.offsetHeight;
    hdr.classList.toggle('is-solid', y > heroEnd);
    if (Math.abs(y - lastY) > 4) {
      hdr.classList.toggle('is-hidden', y > lastY && y > hdr.offsetHeight * 2 && menu.hidden);
      lastY = y;
    }
    fab.classList.toggle('is-on', y > hero.offsetHeight * 0.7);
  }
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* ---------------- mobile menu ---------------- */
  function openMenu() {
    menu.hidden = false; burger.setAttribute('aria-expanded', 'true');
    lenis && lenis.stop(); root.style.overflow = 'hidden';
    if (motion) {
      G.fromTo(menu, { clipPath: 'inset(0% 0% 100% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: reduce ? 0.01 : 0.9, ease: 'expo.inOut' });
      G.fromTo('.menu__nav a > *', reduce ? { opacity: 0 } : { yPercent: 110, opacity: 0 }, { yPercent: 0, opacity: 1, duration: 1, stagger: 0.07, delay: 0.3, ease: EXPO });
      G.fromTo('.menu__foot', { opacity: 0 }, { opacity: 1, duration: 0.8, delay: 0.6 });
    }
    $('.menu__nav a').focus();
  }
  function closeMenu(then) {
    const done = () => {
      menu.hidden = true; burger.setAttribute('aria-expanded', 'false');
      root.style.overflow = ''; lenis && lenis.start();
      if (then) then(); else burger.focus();
    };
    if (motion && !reduce) G.to(menu, { clipPath: 'inset(0% 0% 100% 0%)', duration: 0.7, ease: 'expo.inOut', onComplete: done }); else done();
  }
  burger.addEventListener('click', openMenu);
  $('.menu__close').addEventListener('click', () => closeMenu());
  menu.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeMenu();
    if (e.key === 'Tab') trap(e, $$('a, button', menu));
  });

  /* ---------------- marquee ---------------- */
  function cloneMarquee() {
    const track = $('.marquee__track'), list = $('.marquee__list', track);
    $$('.marquee__list', track).slice(1).forEach((l) => l.remove());
    const c = list.cloneNode(true);
    $$('[data-i18n]', c).forEach((n) => n.removeAttribute('data-i18n'));
    track.appendChild(c);
  }

  /* ---------------- accordion ---------------- */
  $$('.acc-item button').forEach((b) => b.addEventListener('click', () => {
    const p = document.getElementById(b.getAttribute('aria-controls'));
    const open = b.getAttribute('aria-expanded') !== 'true';
    b.setAttribute('aria-expanded', String(open));
    if (!motion) { p.hidden = !open; return; }
    if (open) { p.hidden = false; G.fromTo(p, { height: 0 }, { height: 'auto', duration: 0.8, ease: EXPO, onComplete: () => ST.refresh() }); }
    else G.to(p, { height: 0, duration: 0.55, ease: 'power3.inOut', onComplete: () => { p.hidden = true; G.set(p, { clearProps: 'height' }); ST.refresh(); } });
  }));

  /* ---------------- booking ---------------- */
  const form = $('#form'), bar = $('#bar'), err = $('.form__err');
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const parse = (v) => { if (!v) return null; const [y, m, d] = v.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  function syncMin(f) {
    f.in.min = iso(today);
    const a = parse(f.in.value);
    f.out.min = iso(addDays(a && a >= today ? a : today, 1));
    if (f.out.value && f.out.value < f.out.min) f.out.value = '';
  }
  [form, bar].forEach((f) => { syncMin(f); f.in.addEventListener('change', () => syncMin(f)); });

  function nights() {
    const a = parse(form.in.value), b = parse(form.out.value);
    if (!a || !b || b <= a) return 0;
    return Math.round((b - a) / 864e5);
  }

  // total: plain count-up (the old per-digit roll got stuck mid-roll in iOS Safari)
  const big = $('.sum__big'), totalSR = $('[data-sum="total"]');
  let shown = 0, totalTw = null;
  function setTotal(n, animate) {
    totalSR.textContent = n;
    if (totalTw) { totalTw.kill(); totalTw = null; }
    if (!motion || !animate || reduce || n === shown) { shown = n; big.textContent = n; return; }
    const o = { v: shown };
    totalTw = G.to(o, {
      v: n, duration: 0.6, ease: 'power2.out',
      onUpdate: () => { shown = Math.round(o.v); big.textContent = shown; },
      onComplete: () => { shown = n; big.textContent = n; totalTw = null; },
    });
  }

  // 25 USD per transfer trip, each way ticked separately
  const total = (n) => n * PRICE + PICKUP * (form.pickIn.checked + form.pickOut.checked);
  function updateSummary(animate) {
    const n = nights(), pin = form.pickIn.checked, pout = form.pickOut.checked;
    const stay = $('[data-sum="stay"]'), stayV = $('[data-sum="stayV"]');
    stay.parentElement.hidden = !n;
    $('[data-pick="in"]').hidden = !(n && pin);
    $('[data-pick="out"]').hidden = !(n && pout);
    $('.sum__empty').hidden = !!n;
    stay.textContent = `${n} ${n > 1 ? t('book.nights') : t('book.night')} × ${PRICE} USD`;
    stayV.textContent = `${n * PRICE} USD`;
    setTotal(n ? total(n) : 0, animate);
    // transfers need 24 h notice: gentle note (sending stays allowed) when arrival is today
    const a = parse(form.in.value);
    $('.form__late').hidden = !((pin || pout) && a && a < addDays(today, 1));
  }
  form.addEventListener('input', () => { err.textContent = ''; updateSummary(true); });
  form.addEventListener('change', () => { syncMin(form); updateSummary(true); });

  bar.addEventListener('submit', (e) => {
    e.preventDefault();
    form.in.value = bar.in.value; syncMin(form);
    form.out.value = bar.out.value; form.guests.value = bar.guests.value;
    updateSummary(true);
    scrollToEl($('#reservation'));
    setTimeout(() => (form.in.value ? form.name : form.in).focus({ preventScroll: true }), 900);
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const n = nights(), name = form.name.value.trim();
    if (!form.in.value || !form.out.value || parse(form.in.value) < today) { err.textContent = t('book.errDates'); return form.in.focus(); }
    if (!n) { err.textContent = t('book.errOrder'); return form.out.focus(); }
    if (!name) { err.textContent = t('book.errName'); return form.name.focus(); }
    const vals = {
      name,
      room: t('room.deluxe'),
      arrival: fmtDate(parse(form.in.value)),
      departure: fmtDate(parse(form.out.value)),
      nights: n,
      guests: form.guests.value,
      pickIn: t(form.pickIn.checked ? 'wa.yes' : 'wa.no'),
      pickOut: t(form.pickOut.checked ? 'wa.yes' : 'wa.no'),
      total: total(n),
    };
    const msg = t('wa.book').replace(/\{(\w+)\}/g, (_, k) => vals[k]);
    window.open(`https://wa.me/${WA}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
  });

  /* ---------------- magnetic buttons ---------------- */
  if (motion && fine && !reduce) {
    $$('.btn').forEach((b) => {
      const qx = G.quickTo(b, 'x', { duration: 0.6, ease: P3 }), qy = G.quickTo(b, 'y', { duration: 0.6, ease: P3 });
      b.addEventListener('mousemove', (e) => {
        const r = b.getBoundingClientRect();
        qx((e.clientX - r.left - r.width / 2) * 0.2);
        qy((e.clientY - r.top - r.height / 2) * 0.3);
      });
      b.addEventListener('mouseleave', () => { qx(0); qy(0); });
    });
  }

  /* ---------------- gallery cursor ---------------- */
  if (motion && fine) {
    const cur = $('.cursor');
    const cx = G.quickTo(cur, 'x', { duration: 0.5, ease: P3 }), cy = G.quickTo(cur, 'y', { duration: 0.5, ease: P3 });
    addEventListener('mousemove', (e) => { cx(e.clientX); cy(e.clientY); }, { passive: true });
    galGrid.addEventListener('mouseover', (e) => { if (e.target.closest('button.gi')) G.to(cur, { scale: 1, duration: 0.5, ease: P3 }); });
    galGrid.addEventListener('mouseout', (e) => {
      const to = e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('button.gi');
      if (e.target.closest('button.gi') && !to) G.to(cur, { scale: 0, duration: 0.4, ease: P3 });
    });
  }

  /* ---------------- motion ---------------- */
  function revealPhotos(els) {
    els.forEach((el) => {
      const img = $('img', el);
      if (reduce) {
        G.fromTo(el, { opacity: 0 }, { opacity: 1, duration: 0.8, scrollTrigger: { trigger: el, start: 'top 92%', once: true } });
        return;
      }
      const tl = G.timeline({ scrollTrigger: { trigger: el, start: 'top 88%', once: true }, onComplete: () => G.set(el, { clearProps: 'clipPath' }) });
      tl.fromTo(el, { clipPath: 'inset(100% 0% 0% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 1.4, ease: 'expo.inOut' });
      if (img) tl.fromTo(img, { scale: 1.15 }, { scale: 1, duration: 1.9, ease: EXPO }, 0);
    });
  }

  function initMotion() {
    // section titles & paragraphs
    $$('[data-split]').forEach((el) => {
      if (el.classList.contains('hero__title')) return;
      ST.create({ trigger: el, start: 'top 86%', once: true, onEnter: () => revealLines(el) });
    });
    ST.batch('[data-reveal]', {
      start: 'top 90%', once: true,
      onEnter: (b) => G.fromTo(b, { opacity: 0, y: reduce ? 0 : (small ? 14 : 26) }, { opacity: 1, y: 0, duration: 1.1, stagger: 0.08, ease: P3, overwrite: true }),
    });
    // section numbers count in
    $$('[data-count]').forEach((el) => {
      const to = +el.dataset.count, o = { v: 0 };
      el.textContent = '00';
      ST.create({
        trigger: el, start: 'top 88%', once: true,
        onEnter: () => G.to(o, { v: to, duration: 1.2, ease: 'power2.out', onUpdate: () => { el.textContent = String(Math.round(o.v)).padStart(2, '0'); } }),
      });
    });
    // photos
    const mm = G.matchMedia();
    revealPhotos($$('.ph:not(.acc__map), .gi'));
    revealPhotos([$('.acc__map')]);

    // hero scroll: parallax photo, headline drifts up and fades
    if (!reduce) {
      G.to('.hero__media', { yPercent: small ? 5 : 10, ease: 'none', scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: true } });
      G.to('.hero__copy', { y: small ? -40 : -110, opacity: 0, ease: 'none', scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom 25%', scrub: true } });
    }

    // rooms: on large screens the showcase pins and scrolling steps through every photo; normal stack + swipe elsewhere
    mm.add('(min-width: 1024px) and (min-height: 680px)', () => {
      const rooms = $('.rooms'), sl = sliders.room, last = sl.n - 1;
      rooms.classList.add('is-pinned');
      const st = ST.create({
        trigger: '.rooms__pin', pin: true, start: 'top top', end: () => `+=${last * innerHeight * 0.65}`,
        invalidateOnRefresh: true, anticipatePin: 1,
        snap: last > 0 && { snapTo: 1 / last, duration: { min: 0.35, max: 0.9 }, delay: 0.12, ease: 'power3.inOut' },
        onUpdate: (self) => sl.go(Math.round(self.progress * last)),
      });
      sl.el._nav = (to) => {
        const y = st.start + (st.end - st.start) * Math.max(0, Math.min(last, to)) / (last || 1);
        if (lenis) lenis.scrollTo(y, { duration: 1 }); else scrollTo({ top: y, behavior: reduce ? 'auto' : 'smooth' });
      };
      if (!reduce) {
        G.from('.room__media', { clipPath: 'inset(0% 0% 100% 0%)', duration: 1.4, ease: 'expo.inOut', clearProps: 'clipPath', scrollTrigger: { trigger: '.rooms__pin', start: 'top 75%' } });
        G.from('.room__info > *', { x: 70, opacity: 0, duration: 1, stagger: 0.06, ease: P3, scrollTrigger: { trigger: '.rooms__pin', start: 'top 60%' } });
      }
      return () => { rooms.classList.remove('is-pinned'); delete sl.el._nav; };
    });
    mm.add('(max-width: 1023px), (max-height: 679px)', () => { revealPhotos($$('.slider')); });
  }

  function heroIntro(delay) {
    const title = $('.hero__title');
    const tl = G.timeline({ delay, defaults: { ease: EXPO } });
    if (reduce) {
      tl.from('.hero__media, .hero__copy > *:not(h1), .bar, .hdr', { opacity: 0, duration: 0.8 });
      tl.add(revealLines(title), 0);
      return;
    }
    tl.fromTo('.hero__media img', { scale: 1.12 }, { scale: 1, duration: 2.4 }, 0)
      .from('.hero__eyebrow', { y: 20, opacity: 0, duration: 1.1 }, 0.15)
      .add(revealLines(title), 0.25)
      .from('.hero__tag', { y: 20, opacity: 0, duration: 1.1 }, 0.7)
      .from('.bar', { y: 40, opacity: 0, duration: 1.2 }, 0.75)
      .from('.hdr__in', { y: -20, opacity: 0, duration: 1 }, 0.5)
      .from('.hero__scroll, .hero__side', { opacity: 0, duration: 1.2 }, 1);
  }

  function loaderTL() {
    const L = $('.loader');
    const path = $('.loader__roof path');
    const len = path.getTotalLength();
    G.set(path, { strokeDasharray: len, strokeDashoffset: len });
    try { sessionStorage.setItem('micassa-intro', '1'); } catch (e) {}
    return G.timeline({ onComplete: () => root.classList.remove('has-loader') })
      .to(path, { strokeDashoffset: 0, duration: 0.65, ease: 'power2.inOut' }, 0)
      .from('.loader__word span', { yPercent: 110, duration: 0.6, stagger: 0.035, ease: EXPO }, 0.2)
      .to(L, { clipPath: 'inset(0% 0% 100% 0%)', duration: 0.6, ease: 'expo.inOut' }, 0.8);
  }

  /* ---------------- boot ---------------- */
  const fontsReady = Promise.race([document.fonts ? document.fonts.ready : Promise.resolve(), new Promise((r) => setTimeout(r, 1200))]);
  const langReady = setLang(lang, false);

  Promise.all([fontsReady, langReady]).then(() => {
    booted = true;  // text was applied by setLang; measure the split lines now that the real font is in
    const hero = $('.hero__title');
    splitLines(hero);
    if (!motion) return $$('[data-split]').forEach((el) => splitLines(el));
    const hasLoader = root.classList.contains('has-loader');
    if (hasLoader) loaderTL();
    heroIntro(hasLoader ? 0.95 : 0.05);
    // the rest waits a frame so the first paint is not one long task
    requestAnimationFrame(() => setTimeout(() => {
      $$('[data-split]').forEach((el) => { if (el !== hero) splitLines(el); });
      initMotion();
      ST.refresh();
    }, 0));
  });

  // late images/fonts can still move things: measure again once everything has loaded
  addEventListener('load', () => { if (motion) ST.refresh(); });

  let w = innerWidth, rt;
  addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(() => {
      buildGallery();
      if (innerWidth === w) return;
      w = innerWidth;
      $$('[data-split]').forEach((el) => splitLines(el));
      motion && ST.refresh();
    }, 200);
  });
})();
