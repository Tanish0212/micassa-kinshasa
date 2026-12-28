# Full QA sweep: 8 widths x 3 languages x Safari engine (WebKit) + Chrome: scrolls the whole page, checks layout, then
# booking totals and touch.   python -I tools/qa.py <url> <out-dir> [--engine=webkit|chromium] [--w=390] [--lang=fr] [--jobs=8]
# Runs itself in parallel, one process per width and language.   (needs: python -m playwright install webkit)
import sys, subprocess, datetime as dt
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8")
url, out = sys.argv[1], Path(sys.argv[2])
opt = dict(a[2:].split("=", 1) for a in sys.argv[3:])
SIZES = {360: 760, 390: 844, 430: 932, 768: 1024, 1024: 768, 1280: 800, 1440: 900, 1920: 1080}  # up to 1024 = touch device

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
  document.querySelectorAll('.ph, .gi, .slider, .slide, .room__media').forEach((e) => { const c = getComputedStyle(e).clipPath; if (vis(e) && c !== 'none' && !/^inset\(0(px|%)?( 0(px|%)?)*\)$/.test(c)) R.push(['stuck-clip', name(e) + ' ' + c]); });
  document.querySelectorAll('.room__info > *').forEach((e) => { if (+getComputedStyle(e).opacity < 0.99) R.push(['stuck-opacity', name(e)]); });
  document.querySelectorAll('.ph img, .gi img, .slide.is-on img, .hero__media img').forEach((e) => { const m = new DOMMatrix(getComputedStyle(e).transform); if (Math.abs(m.a - 1) > .002) R.push(['stuck-scale', e.src]); if (!e.complete || !e.naturalWidth) R.push(['image-missing', e.src]); });
  if (document.querySelectorAll('.slide.is-under').length) R.push(['stuck-slide', 'old photo still under the new one']);
  // the hotel's own 1280-1536 px photos are never blown up
  document.querySelectorAll('.ph img, .gi img').forEach((e) => { const n = e.src.split('/').pop().replace('.webp', ''), s = PHOTOS.size[n]; if (s && e.getBoundingClientRect().width > s[0] + 1) R.push(['upscaled', n + ' ' + Math.round(e.getBoundingClientRect().width)]); });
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

def new_page(b, w, lang):
    touch = w <= 1024
    ctx = b.new_context(viewport={"width": w, "height": SIZES[w]}, is_mobile=touch, has_touch=touch)
    ctx.add_init_script(f"sessionStorage.setItem('micassa-intro','1'); localStorage.setItem('micassa-lang','{lang}'); window.open = (u) => {{ window.__opened = u; }}")
    pg = ctx.new_page()
    errs = []
    pg.on("pageerror", lambda e: "maps.googleapis.com" in (e.stack or "") or errs.append(str(e)))  # Google's own map script complains about fullscreen in WebKit
    pg.goto(url, wait_until="load")
    pg.wait_for_function("getComputedStyle(document.querySelector('.hero__title')).visibility === 'visible'")
    pg.wait_for_timeout(1500)
    return pg, errs


def run(engine, w, lang):
    issues = []
    add = lambda kind, what: issues.append(f"[{engine} {w} {lang}] {kind}: {what}")
    d = out / f"{engine}-{w}-{lang}"; d.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p:
        b = getattr(p, engine).launch()
        pg, errs = new_page(b, w, lang)
        touch, vh = w <= 1024, SIZES[w]
        # scroll through the page at reading speed, let everything finish, then check
        for _ in range(90):
            y = pg.evaluate("scrollY")
            pg.evaluate(f"scrollBy(0, {int(vh * .6)})"); pg.wait_for_timeout(120)
            if pg.evaluate("scrollY") <= y + 2: break
        pg.wait_for_timeout(1700)
        for k, what in pg.evaluate(CHECKS): add(k, what)
        if touch:
            for k, what in pg.evaluate(TAPS): add(k, what)
            if pg.evaluate("!!document.querySelector('.is-pinned') || !!window.Lenis"): add("touch", "pinning or smooth scroll active on a touch device")
        # one picture per section
        for i, s in enumerate(pg.query_selector_all("main > section, footer")):
            s.evaluate("e => scrollTo(0, e.getBoundingClientRect().top + scrollY - 40)"); pg.wait_for_timeout(250)
            pg.screenshot(path=str(d / f"{i:02d}.png"))
        # the bottom bar must not cover the end of the page or the send button
        cov = pg.evaluate("""() => { const m = document.querySelector('.mbar'); if (getComputedStyle(m).display === 'none') return [];
            const top = () => m.getBoundingClientRect().top, bot = (s) => document.querySelector(s).getBoundingClientRect().bottom;
            scrollTo(0, document.documentElement.scrollHeight); const a = bot('.foot__copy') - top();
            document.querySelector('#form button[type=submit]').scrollIntoView({ block: 'end' }); return [a, bot('#form button[type=submit]') - top()]; }""")
        if any(c > 0.5 for c in cov): add("bar-covers", cov)

        # booking totals, and nothing in the total row overlaps
        pg.evaluate("document.querySelector('#form').scrollIntoView()")
        t0 = dt.date.today() + dt.timedelta(days=3)
        for n, t in ((1, 0), (2, 1), (13, 2), (30, 1)):
            pg.fill("#form [name=in]", t0.isoformat()); pg.fill("#form [name=out]", (t0 + dt.timedelta(days=n)).isoformat())
            pg.locator("#form [name=pickIn]").set_checked(t >= 1, force=True); pg.locator("#form [name=pickOut]").set_checked(t >= 2, force=True)
            pg.wait_for_timeout(800)
            got, want = (pg.inner_text(".sum__big"), pg.inner_text("[data-sum=total]")), str(n * 70 + 25 * t)
            if got != (want, want): add("total", f"{n} nights {t} transfers: {got} want {want}")
            if pg.evaluate("""() => { const r = [...document.querySelectorAll('.sum__total .sum__k, .sum__big, .sum__pay, #form button[type=submit]')].map((e) => e.getBoundingClientRect());
                return r.some((a, i) => r.some((b, j) => j > i && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2)); }"""): add("overlap", f"summary at {n} nights")

        if lang == "fr":  # touch and clicks work the same in every language
            if touch:
                pg.evaluate("scrollTo(0, 0)"); pg.wait_for_timeout(700)
                pg.tap(".burger"); pg.wait_for_timeout(1900)
                if not pg.is_visible("#menu"): add("touch", "menu does not open")
                pg.screenshot(path=str(d / "menu.png"))
                pg.tap(".menu__close"); pg.wait_for_timeout(800)
                if pg.is_visible("#menu"): add("touch", "menu does not close")
                pg.locator(".slider").scroll_into_view_if_needed(); pg.wait_for_timeout(300)
                before = pg.inner_text(".slider__count")
                pg.evaluate("""() => { const s = document.querySelector('.slider__stage'), r = s.getBoundingClientRect(), y = r.top + r.height / 2;
                    const ev = (t, x) => s.dispatchEvent(new PointerEvent(t, { pointerId: 7, pointerType: 'touch', clientX: x, clientY: y, bubbles: true }));
                    s.setPointerCapture = () => {}; ev('pointerdown', r.left + r.width * .8); ev('pointermove', r.left + r.width * .5); ev('pointerup', r.left + r.width * .2); }""")
                pg.wait_for_timeout(1300)
                if pg.inner_text(".slider__count") == before: add("touch", "slider swipe did not move")
                pg.locator(".slider__btn").last.scroll_into_view_if_needed()
                for _ in range(5): pg.locator(".slider__btn").last.tap()  # fast taps while a wipe is running
                pg.wait_for_timeout(1300)
                if not pg.inner_text(".slider__count").startswith("07"): add("touch", f"5 fast taps: {pg.inner_text('.slider__count')}")
            pg.locator("button.gi").first.scroll_into_view_if_needed(); pg.wait_for_timeout(300)
            press = (lambda l: l.tap()) if touch else (lambda l: l.click())
            press(pg.locator("button.gi").first); pg.wait_for_timeout(1300)
            if not pg.is_visible(".lb"): add("touch", "lightbox does not open")
            else:
                for _ in range(3): press(pg.locator(".lb__next"))
                pg.wait_for_timeout(1500)
                st = pg.evaluate("() => { const s = getComputedStyle(document.querySelector('.lb__img')); return [+s.opacity, new DOMMatrix(s.transform).isIdentity]; }")
                if not pg.inner_text(".lb__count").startswith("04") or st != [1, True]: add("touch", f"lightbox after 3 fast taps: {pg.inner_text('.lb__count')} {st}")
                pg.screenshot(path=str(d / "lightbox.png"))
                press(pg.locator(".lb__close")); pg.wait_for_timeout(800)
                if pg.is_visible(".lb"): add("touch", "lightbox does not close")
            qs = pg.locator(".acc-item button"); qs.first.scroll_into_view_if_needed(); pg.wait_for_timeout(300)
            press(qs.first); press(qs.nth(1)); press(qs.nth(1)); pg.wait_for_timeout(900)
            if not pg.is_visible("#faq-a1") or pg.is_visible("#faq-a2"): add("touch", "accordion state wrong after fast taps")
            if pg.evaluate("[...document.querySelectorAll('.acc-item, .acc-item__p, .res, .foot')].some((e) => { const s = getComputedStyle(e); return s.transform !== 'none' || s.clipPath !== 'none'; })"): add("stuck", "accordion left a transform")

        # fresh page, thrown from top to bottom and back: nothing may stay half shown
        pg2, errs2 = new_page(b, w, lang)
        for dy in [2.5] * 14 + [-3] * 6 + [4] * 12: pg2.evaluate(f"scrollBy(0, innerHeight * {dy})"); pg2.wait_for_timeout(40)
        pg2.wait_for_timeout(2300)
        for k, what in pg2.evaluate(CHECKS):
            if k.startswith("stuck"): add("fast-" + k, what)
        if errs + errs2: add("js-error", (errs + errs2)[:2])
        b.close()
    return issues


if {"engine", "w", "lang"} <= opt.keys():
    found = run(opt["engine"], int(opt["w"]), opt["lang"])
    print("\n".join(found)); sys.exit(1 if found else 0)

out.mkdir(parents=True, exist_ok=True)
jobs = [(e, w, l) for e in ([opt["engine"]] if "engine" in opt else ["webkit", "chromium"])
        for w in ([int(opt["w"])] if "w" in opt else SIZES) for l in ([opt["lang"]] if "lang" in opt else ["fr", "en", "ln"])]
def spawn(j):
    r = subprocess.run([sys.executable, "-I", __file__, url, str(out), f"--engine={j[0]}", f"--w={j[1]}", f"--lang={j[2]}"],
                       capture_output=True, text=True, encoding="utf-8")
    txt = r.stdout.strip() or (f"[{' '.join(map(str, j))}] CRASH: " + r.stderr.strip()[-400:] if r.returncode else "")
    if txt: print(txt, flush=True)
    return txt
with ThreadPoolExecutor(int(opt.get("jobs", 8))) as ex:
    bad = [t for t in ex.map(spawn, jobs) if t]
print(f"{len(jobs)} runs, {sum(t.count(chr(10)) + 1 for t in bad)} issue(s)")
sys.exit(1 if bad else 0)
