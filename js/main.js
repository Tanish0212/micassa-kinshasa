/* Mi Cassa — interactions & motion. GSAP + ScrollTrigger, Lenis with a mouse only; everything degrades to a static page. */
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
  // One motion system, same values as --ease / --ease-io / --t1..3 in style.css. Text rises (EASE), photos and panels wipe (WIPE).
  const EASE = 'expo.out', WIPE = 'power3.inOut', T1 = 0.6, T2 = 0.9, T3 = 1.2;
  const OPEN = 'inset(0% 0% 0% 0%)';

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
      opacity: 0, duration: T1 / 2, ease: 'none', overwrite: 'auto',
      onComplete() { swap(); G.to(els, { opacity: 1, duration: T1, ease: EASE }); },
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
    if (motion && !el._shown) G.set($$('.line > span', el), reduce ? { opacity: 0 } : { yPercent: 140 });
  }

  function revealLines(el, delay = 0) {
    el._shown = true;
    const inner = $$('.line > span', el);
    if (reduce) return G.to(inner, { opacity: 1, duration: T1, delay, ease: 'none' });
    return G.to(inner, { yPercent: 0, duration: T3, stagger: 0.08, delay, ease: EASE });
  }

  /* ---------------- photos ---------------- */
  const SLOT_ICON = { exterior: 'building', reception: 'bell', restaurant: 'fork', food: 'plate', hall: 'hall', rooftop: 'sun' };
  const resolve = (key) => (key in P ? P[key] : key);

  const sizeOf = (name) => (P.size && P.size[name]) || [1600, 1200];
  const srcset = (name) => `images/${name}-800.webp 800w, images/${name}.webp ${sizeOf(name)[0]}w`;

  function imgHTML(name, sizes, altKey, eager) {
    return `<img src="images/${name}.webp" srcset="${srcset(name)}" sizes="${sizes}"`
      + ` alt="" data-alt="${altKey}" ${eager ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" draggable="false">`;
  }
  const slotHTML = (key) => `<div class="slot"><svg class="ic" aria-hidden="true"><use href="#i-${SLOT_ICON[key] || 'camera'}"/></svg>`
    + `<span class="slot__cap" data-i18n="slot.${key}"></span><span class="slot__soon" data-i18n="slot.soon"></span></div>`;
  const altFor = (key, name) => `alt.${name}`;  // every filled slot has its own alt.<photo> text, never the slot caption

  $$('[data-photo]').forEach((fig) => {
    const key = fig.dataset.photo, name = resolve(key);
    const img = fig.querySelector('img');
    if (img && name && img.getAttribute('src') === `images/${name}.webp`) return;  // hero is already in the HTML for a fast first paint
    fig.innerHTML = name ? imgHTML(name, fig.dataset.sizes || '100vw', altFor(key, name), fig.hasAttribute('data-eager')) : slotHTML(key);
  });

  // gallery: justified rows. Every photo keeps its own shape and each row fills the width, so all edges line up.
  const galAlbum = (P.gallery || []).map(resolve).filter((n) => n);
  const galGrid = $('.gal__grid');
  function buildGallery() {
    const wide = matchMedia('(min-width: 768px)').matches;
    if (galGrid._wide === wide) return;
    const first = galGrid._wide === undefined;
    galGrid._wide = wide;
    let i = 0, gi = 0, html = '';
    P.rows[wide ? 'wide' : 'narrow'].forEach((n) => {
      const row = P.gallery.slice(i, i += n).map((key) => { const name = resolve(key), [w, h] = sizeOf(name); return { key, name, r: w / h }; });
      const sum = row.reduce((a, x) => a + x.r, 0);
      html += `<div class="gal__row">${row.map(({ key, name, r }) => {
        const css = `style="flex: ${r.toFixed(4)} 1 0; aspect-ratio: ${r.toFixed(4)}"`;
        return name ? `<button class="gi" type="button" data-gi="${gi++}" ${css}>${imgHTML(name, `${Math.ceil(r / sum * 94)}vw`, altFor(key, name))}</button>`
          : `<div class="gi" ${css}>${slotHTML(key)}</div>`;
      }).join('')}</div>`;
    });
    galGrid.innerHTML = html;
    applyText(galGrid);
    if (motion && !first) { revealPhotos($$('.gi', galGrid)); ST.refresh(); }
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
      if (motion) G.to(bar, { scaleX: (i + 1) / n, duration: T2, ease: WIPE }); else bar.style.transform = `scaleX(${(i + 1) / n})`;
      if (card) card.classList.toggle('is-bath', names[i].startsWith('bath'));  // highlights the matching amenity list
    };
    // The new photo wipes in over the old one. Which photo shows is set by classes, so an interrupted wipe can never leave a gap.
    function go(to, dir = to > i ? 1 : -1) {
      to = (to + n) % n;
      if (to === i) return;
      const a = slides[i], b = slides[to], img = $('img', b);
      slides.forEach((s) => { s.classList.toggle('is-on', s === b); s.classList.toggle('is-under', s === a); });
      if (motion && !reduce) {
        G.killTweensOf([...slides, ...$$('img', el)]);
        G.set([...slides, ...$$('img', el)], { clearProps: 'clipPath,transform' });
        G.fromTo(b, { clipPath: dir > 0 ? 'inset(0% 0% 0% 100%)' : 'inset(0% 100% 0% 0%)' },
          { clipPath: OPEN, duration: T2, ease: WIPE, clearProps: 'clipPath', onComplete: () => a.classList.remove('is-under') });
        G.fromTo(img, { scale: 1.08 }, { scale: 1, duration: T3, ease: EASE, clearProps: 'transform' });
      }
      i = to; paint();
    }
    // when the showcase is pinned, scroll drives the photos, so the arrows scroll instead (el._nav)
    const step = (d) => (el._nav ? el._nav(i + d) : go(i + d, d));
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

  // images in the rooms start loading once the section is near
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
  let album = [], li = 0, opener = null, lbTok = 0;
  const albumOf = (k) => (k === 'gallery' ? galAlbum : P[k] || []);

  const lbLabel = () => { lbCount.textContent = `${String(li + 1).padStart(2, '0')} / ${String(album.length).padStart(2, '0')}`; };
  const fitLB = (nm) => { lbImg.style.maxWidth = `${sizeOf(nm)[0]}px`; lbImg.style.maxHeight = `${sizeOf(nm)[1]}px`; };  // never larger than the file
  function showLB(idx) {
    li = (idx + album.length) % album.length;
    const nm = album[li];
    lbImg.srcset = srcset(nm);
    lbImg.sizes = '90vw';
    lbImg.src = `images/${nm}.webp`;
    lbImg.dataset.alt = `alt.${nm}`;
    lbImg.alt = t(`alt.${nm}`);
    fitLB(nm); lbLabel();
  }
  const decoded = () => Promise.race([lbImg.decode().catch(() => {}), new Promise((r) => setTimeout(r, 800))]);

  async function openLB(key, idx, fromImg) {
    album = albumOf(key);
    if (!album.length) return;
    opener = document.activeElement;
    const quick = fromImg && (fromImg.currentSrc || fromImg.src), ui = '.lb__bg, .lb__btn, .lb__count';
    const tok = ++lbTok;
    lb.hidden = false;
    lenis && lenis.stop();
    root.style.overflow = 'hidden';
    if (motion && quick && !reduce) {
      li = idx; lbLabel(); fitLB(album[idx]);
      G.set(lbImg, { opacity: 0 });
      G.fromTo(ui, { opacity: 0 }, { opacity: 1, duration: T1, ease: EASE });
      lbImg.removeAttribute('srcset');
      lbImg.src = quick;
      lbImg.alt = t(`alt.${album[idx]}`);
      $('.lb__close').focus();
      await decoded();
      if (tok !== lbTok || lb.hidden) return;  // closed or stepped on while the photo was decoding
      // the <img> fills the frame with object-fit: contain, so measure the picture inside it
      const E = lbImg.getBoundingClientRect(), first = fromImg.getBoundingClientRect();
      const r = (lbImg.naturalWidth || 4) / (lbImg.naturalHeight || 3);
      const cw = Math.min(E.width, E.height * r), ch = cw / r;
      const s = Math.max(first.width / cw, first.height / ch);
      const ix = Math.max(0, (E.width - first.width / s) / 2 / E.width) * 100;
      const iy = Math.max(0, (E.height - first.height / s) / 2 / E.height) * 100;
      const dx = first.left + first.width / 2 - (E.left + E.width / 2);
      const dy = first.top + first.height / 2 - (E.top + E.height / 2);
      G.fromTo(lbImg, { opacity: 1, x: dx, y: dy, scale: s, clipPath: `inset(${iy}% ${ix}% ${iy}% ${ix}%)` },
        { x: 0, y: 0, scale: 1, clipPath: OPEN, duration: T2, ease: WIPE, onComplete: () => showLB(li) });
      return;
    }
    showLB(idx);
    if (motion) G.fromTo(lb, { opacity: 0 }, { opacity: 1, duration: T1, ease: EASE });
    $('.lb__close').focus();
  }

  function closeLB() {
    lbTok++;
    const done = () => {
      lb.hidden = true; root.style.overflow = ''; lenis && lenis.start();
      G && G.set([lb, lbImg], { clearProps: 'all' });
      opener && opener.focus && opener.focus({ preventScroll: true });
    };
    if (motion) { G.killTweensOf(lbImg); G.to(lb, { opacity: 0, duration: T1, ease: EASE, overwrite: true, onComplete: done }); } else done();
  }

  function stepLB(dir) {
    if (!motion || reduce) return showLB(li + dir);
    const tok = ++lbTok;
    li = (li + dir + album.length) % album.length; lbLabel();  // counted at once, so fast taps never get lost
    G.killTweensOf(lbImg);
    G.set(lbImg, { clipPath: 'none', scale: 1, y: 0 });
    G.to(lbImg, {
      opacity: 0, x: -dir * 24, duration: T1 / 2, ease: 'power2.in',
      async onComplete() {
        showLB(li);
        await decoded();
        if (tok === lbTok) G.fromTo(lbImg, { opacity: 0, x: dir * 24 }, { opacity: 1, x: 0, duration: T1, ease: EASE });
      },
    });
  }

  $('.lb__close').addEventListener('click', closeLB);
  $('.lb__bg').addEventListener('click', closeLB);
  $('.lb__prev').addEventListener('click', () => stepLB(-1));
  $('.lb__next').addEventListener('click', () => stepLB(1));
  let lx = null;
  lb.addEventListener('pointerdown', (e) => { lx = e.clientX; });
  lb.addEventListener('pointerup', (e) => { if (lx !== null && Math.abs(e.clientX - lx) > 50) stepLB(e.clientX < lx ? 1 : -1); lx = null; });
  lb.addEventListener('pointercancel', () => { lx = null; });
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
  // smooth scroll only with a mouse/trackpad; touch devices never even download it (it janks and breaks pinning on iOS)
  if (motion && !reduce && fine) {
    const s = document.createElement('script');
    s.src = 'https://unpkg.com/lenis@1.1.20/dist/lenis.min.js';
    s.onload = () => {
      lenis = new window.Lenis({ duration: T3, easing: (x) => Math.min(1, 1.001 - Math.pow(2, -10 * x)), smoothWheel: true });
      lenis.on('scroll', ST.update);
      G.ticker.add((time) => lenis.raf(time * 1000));
      G.ticker.lagSmoothing(0);
      if (root.style.overflow === 'hidden') lenis.stop();  // menu or lightbox already open
    };
    document.head.appendChild(s);
  }
  const hdr = $('.hdr'), menu = $('#menu'), burger = $('.burger');
  function scrollToEl(target) {
    const off = -(hdr.offsetHeight - 1);
    if (lenis) lenis.scrollTo(target, { offset: target === 0 ? 0 : off, duration: T3 });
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
      G.fromTo(menu, { clipPath: 'inset(0% 0% 100% 0%)' }, { clipPath: OPEN, duration: reduce ? 0.01 : T2, ease: WIPE, overwrite: true });
      G.fromTo('.menu__nav a > *', reduce ? { opacity: 0 } : { yPercent: 110, opacity: 0 }, { yPercent: 0, opacity: 1, duration: T2, stagger: 0.08, delay: 0.3, ease: EASE, overwrite: true });
      G.fromTo('.menu__logo, .menu__foot', { opacity: 0 }, { opacity: 1, duration: T1, delay: T1, ease: EASE, overwrite: true });
    }
    $('.menu__nav a').focus();
  }
  function closeMenu(then) {
    const done = () => {
      menu.hidden = true; burger.setAttribute('aria-expanded', 'false');
      root.style.overflow = ''; lenis && lenis.start();
      if (then) then(); else burger.focus();
    };
    if (motion && !reduce) G.to(menu, { clipPath: 'inset(0% 0% 100% 0%)', duration: T1, ease: WIPE, overwrite: true, onComplete: done }); else done();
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
  // The answer takes its space at once, then everything below slides from its old place (transform only, no height animation).
  let accTL = null;
  $$('.acc-item button').forEach((b) => b.addEventListener('click', () => {
    const p = document.getElementById(b.getAttribute('aria-controls')), item = b.closest('.acc-item');
    const open = b.getAttribute('aria-expanded') !== 'true';
    if (accTL) accTL.progress(1);  // finish the previous one first
    b.setAttribute('aria-expanded', String(open));
    if (!motion || reduce) { p.hidden = !open; motion && ST.refresh(); return; }
    const items = $$('.acc-item'), below = [...items.slice(items.indexOf(item) + 1), $('.res'), $('.foot')];
    if (open) p.hidden = false;
    const h = p.offsetHeight, shut = 'inset(0% 0% 100% 0%)';
    accTL = G.timeline({ defaults: { duration: T1, ease: WIPE }, onComplete() {
      accTL = null;
      if (!open) p.hidden = true;
      G.set([p, ...below], { clearProps: 'transform,clipPath' });
      ST.refresh();
    } });
    accTL.fromTo(p, { clipPath: open ? shut : OPEN }, { clipPath: open ? OPEN : shut }, 0)
      .fromTo(below, { y: open ? -h : 0 }, { y: open ? 0 : -h }, 0);
  }));

  /* ---------------- booking ---------------- */
  const form = $('#form'), bar = $('#bar'), err = $('.form__err');
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const parse = (v) => { if (!v) return null; const [y, m, d] = v.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
  const now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  // "Choose a date" shows while a date is empty (badInput = half typed, leave the browser's own text alone)
  const hint = (f) => [f.in, f.out].forEach((i) => i.parentNode.classList.toggle('is-empty', !i.value && !i.validity.badInput));
  function syncMin(f) {
    f.in.min = iso(today);
    const a = parse(f.in.value);
    f.out.min = iso(addDays(a && a >= today ? a : today, 1));
    if (f.out.value && f.out.value < f.out.min) f.out.value = '';
    hint(f);
  }
  [form, bar].forEach((f) => {
    syncMin(f); f.in.addEventListener('change', () => syncMin(f));
    ['input', 'change', 'focusout'].forEach((ev) => f.addEventListener(ev, () => hint(f)));
    addEventListener('pageshow', () => hint(f));  // dates the browser puts back after a reload
  });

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
    form.out.value = bar.out.value; form.guests.value = bar.guests.value; hint(form);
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
      const qx = G.quickTo(b, 'x', { duration: T1, ease: EASE }), qy = G.quickTo(b, 'y', { duration: T1, ease: EASE });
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
    const cx = G.quickTo(cur, 'x', { duration: T1, ease: EASE }), cy = G.quickTo(cur, 'y', { duration: T1, ease: EASE });
    addEventListener('mousemove', (e) => { cx(e.clientX); cy(e.clientY); }, { passive: true });
    galGrid.addEventListener('mouseover', (e) => { if (e.target.closest('button.gi')) G.to(cur, { scale: 1, duration: T1, ease: EASE }); });
    galGrid.addEventListener('mouseout', (e) => {
      const to = e.relatedTarget && e.relatedTarget.closest && e.relatedTarget.closest('button.gi');
      if (e.target.closest('button.gi') && !to) G.to(cur, { scale: 0, duration: T1, ease: EASE });
    });
  }

  /* ---------------- motion ---------------- */
  function revealPhotos(els) {
    els.forEach((el) => {
      const img = $('img', el);
      const scrollTrigger = { trigger: el, start: 'top 90%', once: true };
      const done = () => el.classList.add('is-in');  // hover zoom only starts once the reveal is over
      if (reduce) {
        G.fromTo(el, { opacity: 0 }, { opacity: 1, duration: T1, scrollTrigger, onComplete: done });
        return;
      }
      const tl = G.timeline({ scrollTrigger, onComplete: done });
      tl.fromTo(el, { clipPath: 'inset(100% 0% 0% 0%)' }, { clipPath: OPEN, duration: T2, ease: WIPE, clearProps: 'clipPath' });
      if (img) tl.fromTo(img, { scale: 1.08 }, { scale: 1, duration: T3, ease: EASE, clearProps: 'transform' }, 0);
    });
  }

  function initMotion() {
    // section titles & paragraphs
    $$('[data-split]').forEach((el) => {
      if (el.classList.contains('hero__title')) return;
      ST.create({ trigger: el, start: 'top 90%', once: true, onEnter: () => revealLines(el) });
    });
    ST.batch('[data-reveal]', {
      start: 'top 90%', once: true,
      onEnter: (b) => G.fromTo(b, { opacity: 0, y: reduce ? 0 : 24 }, { opacity: 1, y: 0, duration: T2, stagger: 0.08, ease: EASE, overwrite: true, clearProps: 'transform' }),
    });
    // photos
    const mm = G.matchMedia();
    revealPhotos($$('.ph, .gi'));

    // hero scroll: parallax photo, headline drifts up and fades
    if (!reduce) {
      G.to('.hero__media', { yPercent: small ? 5 : 10, ease: 'none', scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: true } });
      G.to('.hero__copy', { y: small ? -40 : -110, opacity: 0, ease: 'none', scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom 25%', scrub: true } });
    }

    // rooms: on large screens with a mouse the showcase pins and scrolling steps through every photo; normal stack + swipe elsewhere
    const PIN = '(min-width: 1180px) and (min-height: 760px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)';
    mm.add({ pin: PIN, any: 'all' }, (c) => {
      if (!c.conditions.pin) { revealPhotos([$('.slider')]); return undefined; }
      const rooms = $('.rooms'), sl = sliders.room, last = sl.n - 1;
      rooms.classList.add('is-pinned');
      const st = ST.create({
        trigger: '.rooms__pin', pin: true, start: 'top top', end: () => `+=${last * innerHeight * 0.65}`,
        invalidateOnRefresh: true, anticipatePin: 1,
        snap: last > 0 && { snapTo: 1 / last, duration: { min: 0.6, max: 0.9 }, delay: 0.12, ease: WIPE },
        onUpdate: (self) => sl.go(Math.round(self.progress * last)),
      });
      sl.el._nav = (to) => {
        const y = st.start + (st.end - st.start) * Math.max(0, Math.min(last, to)) / (last || 1);
        if (lenis) lenis.scrollTo(y, { duration: T2 }); else scrollTo({ top: y, behavior: 'smooth' });
      };
      G.from('.room__media', { clipPath: 'inset(100% 0% 0% 0%)', duration: T2, ease: WIPE, clearProps: 'clipPath', scrollTrigger: { trigger: '.rooms__pin', start: 'top 80%', once: true } });
      G.from('.room__info > *', { y: 24, opacity: 0, duration: T2, stagger: 0.08, ease: EASE, clearProps: 'transform,opacity', scrollTrigger: { trigger: '.rooms__pin', start: 'top 60%', once: true } });
      return () => { rooms.classList.remove('is-pinned'); delete sl.el._nav; };
    });
  }

  function heroIntro(delay) {
    const title = $('.hero__title');
    const tl = G.timeline({ delay, defaults: { ease: EASE, duration: T3 } });
    if (reduce) {
      tl.from('.hero__media, .hero__copy > *:not(h1), .bar, .hdr', { opacity: 0, duration: T1 });
      tl.add(revealLines(title), 0);
      return;
    }
    tl.fromTo('.hero__media img', { scale: 1.08 }, { scale: 1 }, 0)
      .from('.hero__eyebrow', { y: 24, opacity: 0, duration: T2 }, 0.1)
      .add(revealLines(title), 0.15)
      .from('.hero__tag', { y: 24, opacity: 0, duration: T2 }, 0.4)
      .from('.bar', { y: 24, opacity: 0, duration: T2 }, 0.5)
      .from('.hdr__in', { y: -24, opacity: 0, duration: T2 }, 0.3)
      .from('.hero__scroll', { opacity: 0, duration: T2 }, 0.6);
  }

  // The intro itself is pure CSS (1.4 s, starts at first paint). Returns how long the hero should still wait, in seconds.
  function loaderWait() {
    if (!root.classList.contains('has-loader')) return 0;
    const L = $('.loader'), end = () => root.classList.remove('has-loader');
    const a = L.getAnimations && L.getAnimations()[0];
    if (!a) { end(); return 0; }
    a.finished.then(end, end);
    return Math.max(0, (1400 - (a.currentTime || 0)) / 1000 - 0.4);  // text starts rising while the curtain lifts
  }

  /* ---------------- boot ---------------- */
  const fontsReady = Promise.race([document.fonts ? document.fonts.ready : Promise.resolve(), new Promise((r) => setTimeout(r, 1200))]);
  const langReady = setLang(lang, false);

  Promise.all([fontsReady, langReady]).then(() => {
    booted = true;  // text was applied by setLang; measure the split lines now that the real font is in
    const hero = $('.hero__title');
    splitLines(hero);
    if (!motion) return $$('[data-split]').forEach((el) => splitLines(el));
    heroIntro(loaderWait());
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
