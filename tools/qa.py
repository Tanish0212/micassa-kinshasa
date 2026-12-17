# Full Safari-engine (WebKit) QA sweep: every device x language, slow scroll with screenshots,
# then layout checks.   python -I tools/qa.py <url> <out-dir> [--quick]
# One device only: --dev="iPad Mini landscape" (run several in parallel).   (needs: python -m playwright install webkit)
import sys, json, datetime as dt
from pathlib import Path
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8")
url, out = sys.argv[1], Path(sys.argv[2])
quick = "--quick" in sys.argv
DEVICES = ["iPhone 13 Mini", "iPhone 15 Pro Max", "iPad Mini", "iPad Mini landscape",
           "iPad Pro 11", "iPad Pro 11 landscape", "Desktop 1280", "Desktop 1440"]
LANGS = ["fr", "en", "ln"]
only = [a.split("=", 1)[1] for a in sys.argv if a.startswith("--dev=")]
if only: DEVICES = only
issues = []

# Runs in the page once the whole page has been scrolled and animations have had time to end.
CHECKS = r"""() => {
  const R = [], vw = innerWidth;
  const fixed = '.hdr, .mbar, .fab, .cursor, .lb, .menu, .loader, .skip, .marquee, [hidden]';
  const vis = (e) => { const s = getComputedStyle(e); const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && !e.closest(fixed) && !e.closest('[hidden]'); };
  const name = (e) => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.trim().split(/\s+/).join('.') : '')
    + ' "' + (e.textContent || '').trim().slice(0, 40) + '"';
  // 1. horizontal overflow
  if (document.documentElement.scrollWidth > vw + 1) R.push(['overflow-x', 'page scrollWidth ' + document.documentElement.scrollWidth + ' > ' + vw]);
  // text leaves: elements with their own text
  const leaves = [...document.querySelectorAll('body *')].filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && vis(e));
  leaves.forEach((e) => {
    const r = e.getBoundingClientRect();
    if (r.right > vw + 1 || r.left < -1) R.push(['off-screen', name(e) + ` [${Math.round(r.left)}..${Math.round(r.right)}]`]);
    if (e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).overflowX !== 'visible' && !e.closest('.line') && !e.matches('.sr')) R.push(['clipped', name(e)]);
  });
  // 2. text overlapping other text (document coordinates; fixed layers excluded)
  // inner 60% of each line box only: tight display leading makes line boxes overlap without the letters touching
  const rects = leaves.filter((e) => !e.matches('.sr')).map((e) => [e, [...e.getClientRects()].map((r) => ({ left: r.left, right: r.right, top: r.top + r.height * .2, bottom: r.bottom - r.height * .2 }))]);
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const [a, ra] = rects[i], [b, rb] = rects[j];
    if (a.contains(b) || b.contains(a)) continue;
    let hit = false;
    for (const x of ra) for (const y of rb) {
      const w = Math.min(x.right, y.right) - Math.max(x.left, y.left), h = Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top);
      if (w > 3 && h > 3) hit = true;
    }
    if (hit) R.push(['overlap', name(a) + '  <>  ' + name(b)]);
  }
  // 3. animations left half-way
  document.querySelectorAll('[data-reveal]').forEach((e) => { if (vis(e) && +getComputedStyle(e).opacity < 0.99) R.push(['stuck-opacity', name(e)]); });
  document.querySelectorAll('[data-split]').forEach((e) => { if (getComputedStyle(e).visibility === 'hidden') R.push(['stuck-split-hidden', name(e)]); });
  document.querySelectorAll('.line > span').forEach((e) => { const m = new DOMMatrix(getComputedStyle(e).transform); if (Math.abs(m.m42) > 1 || +getComputedStyle(e).opacity < 0.99) R.push(['stuck-line', name(e.closest('[data-split]'))]); });
  document.querySelectorAll('.ph, .gi, .slider, .room__media, .acc__map').forEach((e) => { const c = getComputedStyle(e).clipPath; if (vis(e) && c !== 'none' && !/^inset\(0(px|%)?( 0(px|%)?)*\)$/.test(c)) R.push(['stuck-clip', name(e) + ' ' + c]); });
  document.querySelectorAll('[data-count]').forEach((e) => { if (e.textContent !== String(e.dataset.count).padStart(2, '0')) R.push(['stuck-count', name(e)]); });
  document.querySelectorAll('.room__info > *').forEach((e) => { if (+getComputedStyle(e).opacity < 0.99) R.push(['stuck-opacity', name(e)]); });
  // 4. iOS zoom: form controls under 16px
  document.querySelectorAll('input:not([type=checkbox]), select, textarea').forEach((e) => { if (parseFloat(getComputedStyle(e).fontSize) < 16) R.push(['ios-zoom', name(e) + ' ' + getComputedStyle(e).fontSize]); });
  return R;
}"""

# tap targets under 44 px (touch devices only); a label wrapping the control counts as its target
TAPS = r"""() => {
  const R = [];
  document.querySelectorAll('a[href], button, select, input, label').forEach((e) => {
    if (e.closest('[hidden], .lb, .menu, .loader') || e.matches('.skip')) return;
    const t = e.closest('label') || e;
    if (e.matches('input[type=checkbox]')) return;  // visually hidden, its label is the target
    const r = t.getBoundingClientRect(); const s = getComputedStyle(t);
    if (!r.width || s.visibility === 'hidden' || s.display === 'none') return;
    const b = getComputedStyle(t, '::before');  // invisible enlarged hit area
    const ex = b.content !== 'none' && b.position === 'absolute' ? [-parseFloat(b.left) * 2 || 0, -parseFloat(b.top) * 2 || 0] : [0, 0];
    if (r.height + ex[1] < 43.5 || r.width + ex[0] < 43.5) R.push(['tap<44', `${t.tagName.toLowerCase()}.${[...t.classList].join('.')} "${t.textContent.trim().slice(0, 30)}" ${Math.round(r.width)}x${Math.round(r.height)}`]);
  });
  return [...new Map(R.map((x) => [x[1], x])).values()];
}"""

def ctx_for(p, b, dev, lang):
    o = dict(p.devices[dev]) if not dev.startswith("Desktop") else {"viewport": {"width": int(dev[-4:]), "height": 800 if dev.endswith("1280") else 900}}
    ctx = b.new_context(**o)
    ctx.add_init_script(f"sessionStorage.setItem('micassa-intro','1'); localStorage.setItem('micassa-lang','{lang}'); window.open = (u) => {{ window.__opened = u; }}")
    return ctx

def add(dev, lang, kind, what):
    issues.append((dev, lang, kind, what)); print(f"  ISSUE [{dev} {lang}] {kind}: {what}", flush=True)

with sync_playwright() as p:
    b = p.webkit.launch()
    for dev in DEVICES:
        for lang in (["fr"] if quick else LANGS):
            ctx = ctx_for(p, b, dev, lang); pg = ctx.new_page()
            errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
            pg.goto(url, wait_until="networkidle"); pg.wait_for_timeout(1800)
            touch = bool(ctx.pages and pg.evaluate("matchMedia('(pointer: coarse)').matches"))
            d = out / f"{dev.replace(' ', '-')}-{lang}"; d.mkdir(parents=True, exist_ok=True)
            # slow scroll through the whole page, one screenshot per screen
            vh = pg.evaluate("innerHeight"); y = 0; k = 0
            while True:
                pg.mouse.wheel(0, vh * 0.8) if not touch else pg.evaluate(f"scrollBy(0, {int(vh * 0.8)})")
                pg.wait_for_timeout(650); k += 1
                if lang == "fr" or "iPhone 13" in dev or dev == "iPad Mini":
                    pg.screenshot(path=str(d / f"{k:02d}.png"))
                ny = pg.evaluate("scrollY")
                if ny <= y + 2 or k > 80: break
                y = ny
            pg.wait_for_timeout(2500)
            for kind, what in pg.evaluate(CHECKS): add(dev, lang, kind, what)
            if touch and lang == "fr":
                for kind, what in pg.evaluate(TAPS): add(dev, lang, kind, what)
            # sticky bar must not cover the end of the page
            cov = pg.evaluate("""() => { const m = document.querySelector('.mbar'); if (getComputedStyle(m).display === 'none') return null;
                scrollTo(0, document.documentElement.scrollHeight); const c = document.querySelector('.foot__copy').getBoundingClientRect();
                return [Math.round(c.bottom), Math.round(m.getBoundingClientRect().top)]; }""")
            if cov and cov[0] > cov[1]: add(dev, lang, "bar-covers", f"footer bottom {cov[0]} > bar top {cov[1]}")
            if errs: add(dev, lang, "js-error", errs[:2])
            ctx.close()

        # booking totals + summary layout, once per device (FR)
        ctx = ctx_for(p, b, dev, "fr"); pg = ctx.new_page()
        pg.goto(url, wait_until="networkidle"); pg.wait_for_timeout(1500)
        pg.evaluate("document.querySelector('#form').scrollIntoView()"); pg.wait_for_timeout(1500)
        t0 = dt.date.today() + dt.timedelta(days=3)
        for n in (1, 2, 13, 30):
            for t in (0, 1, 2):
                pg.fill("#form [name=in]", t0.isoformat()); pg.fill("#form [name=out]", (t0 + dt.timedelta(days=n)).isoformat())
                pg.locator("#form [name=pickIn]").set_checked(t >= 1, force=True); pg.locator("#form [name=pickOut]").set_checked(t >= 2, force=True)
                pg.wait_for_timeout(1300)
                want = str(n * 70 + 25 * t)
                shown = pg.evaluate("(document.querySelector('.sum__big') || document.querySelector('[data-sum=total]')).textContent.trim()")
                sr = pg.inner_text("[data-sum=total]")
                if sr != want or shown != want: add(dev, "fr", "total", f"{n} nights {t} transfers: shown {shown!r} sr {sr!r} want {want}")
        pg.locator(".sum__total").scroll_into_view_if_needed(); pg.wait_for_timeout(400)
        pg.locator(".sum").screenshot(path=str(out / f"{dev.replace(' ', '-')}-summary.png"))
        # the send button, scrolled into view, must be clear of the sticky bar
        r = pg.evaluate("""() => { const btn = document.querySelector('#form button[type=submit]'); btn.scrollIntoView({ block: 'end' });
            const m = document.querySelector('.mbar'); if (getComputedStyle(m).display === 'none') return null;
            return [Math.round(btn.getBoundingClientRect().bottom), Math.round(m.getBoundingClientRect().top)]; }""")
        if r and r[0] > r[1]: add(dev, "fr", "bar-covers", f"WhatsApp send button bottom {r[0]} > bar top {r[1]}")
        ctx.close()

        # touch interactions (phones / tablets)
        if dev.startswith("Desktop"): continue
        ctx = ctx_for(p, b, dev, "fr"); pg = ctx.new_page()
        pg.goto(url, wait_until="networkidle"); pg.wait_for_timeout(1500)
        if pg.is_visible(".burger"):
            pg.tap(".burger"); pg.wait_for_timeout(1400)
            if not pg.is_visible("#menu"): add(dev, "fr", "touch", "menu does not open")
            pg.tap(".menu__close"); pg.wait_for_timeout(1000)
            if pg.is_visible("#menu"): add(dev, "fr", "touch", "menu does not close")
        pg.locator(".slider").scroll_into_view_if_needed(); pg.wait_for_timeout(1200)
        before = pg.inner_text(".slider__count")
        pg.evaluate("""() => { const s = document.querySelector('.slider__stage'), r = s.getBoundingClientRect(), y = r.top + r.height / 2;
            const ev = (t, x) => s.dispatchEvent(new PointerEvent(t, { pointerId: 7, pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
            ev('pointerdown', r.left + r.width * .8); ev('pointermove', r.left + r.width * .5); ev('pointerup', r.left + r.width * .2); }""")
        pg.wait_for_timeout(1500)
        if pg.inner_text(".slider__count") == before: add(dev, "fr", "touch", f"slider swipe did not move ({before})")
        pg.locator("button.gi").first.scroll_into_view_if_needed(); pg.wait_for_timeout(1500)
        pg.locator("button.gi").first.tap(); pg.wait_for_timeout(1400)
        if not pg.is_visible(".lb"): add(dev, "fr", "touch", "lightbox does not open")
        else:
            pg.tap(".lb__next"); pg.wait_for_timeout(1100)
            if not pg.inner_text(".lb__count").startswith("02"): add(dev, "fr", "touch", "lightbox next")
            pg.tap(".lb__close"); pg.wait_for_timeout(900)
            if pg.is_visible(".lb"): add(dev, "fr", "touch", "lightbox does not close")
        pg.locator(".acc-item button").first.scroll_into_view_if_needed(); pg.wait_for_timeout(1000)
        pg.locator(".acc-item button").first.tap(); pg.wait_for_timeout(1100)
        if not pg.is_visible("#faq-a1"): add(dev, "fr", "touch", "accordion does not open")
        # fast flick from top to bottom: nothing may stay half-animated
        pg.evaluate("scrollTo(0, 0)"); pg.wait_for_timeout(600)
        for _ in range(12): pg.evaluate("scrollBy(0, innerHeight * 2)"); pg.wait_for_timeout(60)
        pg.wait_for_timeout(3000)
        for kind, what in pg.evaluate(CHECKS):
            if kind.startswith("stuck"): add(dev, "fr", "fast-" + kind, what)
        ctx.close()
    b.close()

(out / f"issues-{'_'.join(only).replace(' ', '-') or 'all'}.json").write_text(json.dumps(issues, ensure_ascii=False, indent=1), encoding="utf-8")
print(f"\n{len(issues)} issue(s)")
