# Functional checks in a real browser, three parts in parallel.   python -I tools/test.py <url> <shot-dir> [desktop|mobile|webkit]
import json, re, subprocess, sys, datetime as dt
from pathlib import Path
from urllib.parse import unquote
from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf-8")  # the message has → arrows
url, out = sys.argv[1], sys.argv[2]
part = sys.argv[3] if len(sys.argv) > 3 else None
if not part:
    Path(out).mkdir(parents=True, exist_ok=True)
    ps = [subprocess.Popen([sys.executable, "-I", __file__, url, out, x], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, encoding="utf-8") for x in ("desktop", "mobile", "webkit")]
    for q in ps: print(q.communicate()[0])
    sys.exit(any(q.returncode for q in ps))
fails = []
def check(ok, what):
    print(("ok   " if ok else "FAIL ") + what)
    if not ok: fails.append(what)

today = dt.date.today()
d_in, d_out = today + dt.timedelta(days=3), today + dt.timedelta(days=6)

HINT = {"fr": "Choisir une date", "en": "Choose a date", "ln": "Pona mokolo"}
DATE = """(i) => { const L = i.closest('label'), h = L.querySelector('.date__hint'), c = L.querySelector('.ic'), b = L.getBoundingClientRect(), r = h.getBoundingClientRect(), v = i.getBoundingClientRect();
    const pts = [[.03, .05], [.97, .05], [.5, .5], [.03, .93], [.97, .93]].map(([x, y]) => document.elementFromPoint(b.left + b.width * x, b.top + b.height * y));
    return { hint: getComputedStyle(h).visibility === 'visible' ? h.textContent : '', icon: c.getBoundingClientRect().width, hit: pts.every((e) => e === i), h: Math.min(b.bottom, v.bottom) - Math.max(b.top, v.top), fits: r.right <= b.right + .5 && r.left >= b.left,
        own: getComputedStyle(i).color === 'rgba(0, 0, 0, 0)' ? '' : 'visible', type: i.getAttribute('type') }; }  // attribute: WebKit on Windows has no date picker and reports 'text'"""


def date_fields(page, dev):
    """The empty date fields show our hint (once), the whole box is the native input, and the hint goes when a date is picked."""
    for l, want in (("en", HINT["en"]), ("ln", HINT["ln"]), ("fr", HINT["fr"])):
        page.evaluate("(l) => [...document.querySelectorAll(`[data-lang=${l}]`)].pop().click()", l); page.wait_for_timeout(1200)
        for f in ("#bar", "#form"):
            page.evaluate("(f) => document.querySelector(f + ' .date').scrollIntoView({ block: 'center' })", f); page.wait_for_timeout(900)
            for n in ("in", "out"):
                s = page.locator(f"{f} [name={n}]").evaluate(DATE)
                check(s["hint"] == want and s["fits"] and s["icon"] == 18 and s["own"] == "" and s["hit"] and s["h"] >= 44 and s["type"] == "date", f"{dev} {l} {f} {n}: hint shown once, whole box is the date input, {s['h']:.0f}px tall {'' if s['hit'] and s['fits'] else s}")
    for f in ("#bar", "#form"):
        for n, name in (("in", "Arrivée"), ("out", "Départ")):
            i = page.locator(f"{f} [name={n}]")
            check(f'"{name}"' in i.aria_snapshot(), f"{dev} {f} {n}: screen readers hear '{name}' {i.aria_snapshot()!r}")
            i.fill((dt.date.today() + dt.timedelta(days=3 if n == "in" else 5)).isoformat())
            s = i.evaluate(DATE); check(s["hint"] == "" and s["own"] == "visible", f"{dev} {f} {n}: hint gone once a date is chosen")
        page.locator(f"{f} [name=out]").fill(""); page.locator(f"{f} [name=out]").blur(); check(page.locator(f"{f} [name=out]").evaluate(DATE)["hint"] == HINT["fr"], f"{dev} {f}: hint back when the date is cleared")
        page.locator(f"{f} [name=in]").fill("")


with sync_playwright() as p:
    b = p.chromium.launch()
    if part == "desktop":
        # ---------- desktop
        ctx = b.new_context(viewport={"width": 1280, "height": 800})
        page = ctx.new_page()
        errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.add_init_script("sessionStorage.setItem('micassa-intro','1'); window.open = (u) => { window.__opened = u; }")
        page.goto(url, wait_until="networkidle"); page.wait_for_timeout(2500)
        h1 = lambda: page.inner_text("h1").replace("\n", " ").strip()
        check(h1() == "Votre maison à Kinshasa.", f"FR h1: {h1()!r}")
        check(page.get_attribute(".slider__btn", "aria-label") == "Photo précédente", "FR slider aria-label from JSON")
        check(page.get_attribute("img[data-alt]", "alt").startswith("Chambre"), "FR alt text")

        page.click(".hdr [data-lang=en]"); page.wait_for_timeout(1400)
        check(h1() == "Your home in Kinshasa.", f"EN h1: {h1()!r}")
        check(page.evaluate("document.documentElement.lang") == "en", "html lang=en")
        check("ROOMS" in page.inner_text(".nav").upper(), "EN nav")
        page.click(".hdr [data-lang=ln]"); page.wait_for_timeout(1400)
        check(h1() == "Ndako na yo na Kinshasa.", f"LN h1: {h1()!r}")
        check(page.evaluate("localStorage.getItem('micassa-lang')") == "ln", "lang saved")
        page.reload(wait_until="networkidle"); page.wait_for_timeout(2500)
        check(h1() == "Ndako na yo na Kinshasa.", "LN persists after reload")
        page.click(".hdr [data-lang=fr]"); page.wait_for_timeout(1400)

        # logo, new photos, team section
        check(page.title() == "Mi Cassa Hôtel & Restaurant · Kinshasa, N’sele", f"title {page.title()!r}")
        ld = json.loads(page.inner_text("script[type='application/ld+json']"))
        check(ld["name"] == "Mi Cassa Hotel & Restaurant", "schema name")
        check("Mi-Cassa" not in page.content(), "old spelling is gone from the page")
        for sel in (".hdr .logo__svg", ".menu__logo", ".foot__svg"):
            n = page.evaluate("(s) => [...document.querySelectorAll(document.querySelector(s + ' use').getAttribute('href') + ' use')].every((u) => document.querySelector(u.getAttribute('href')).getAttribute('d').length > 40)", sel)
            check(n, f"logo drawn in {sel}")
        box = page.evaluate("() => { const r = document.querySelector('.hdr .logo__svg').getBoundingClientRect(); return [r.width, r.height]; }")
        check(box[0] > 100 and abs(box[0] / box[1] - 1550 / 546) < .05, f"header logo size {box}")
        order = page.evaluate("[...document.querySelectorAll('main > section')].map((s) => s.className.split(' ')[0])")
        check(order == ["hero", "intro", "rooms", "resto", "svc", "team", "gal", "acc", "faq", "res"], f"section order {order}")
        nums = [x.strip() for x in page.locator("main .sec-num").all_inner_texts()]
        check(nums == [f"{i:02d}" for i in range(1, 9)], f"sections numbered {nums}")
        src = lambda s: page.get_attribute(s + " img", "src")
        check(src(".intro__ph") == "images/reception.webp" and src(".acc__fig--photo") == "images/exterior.webp" and src(".team__ph") == "images/team.webp", "new photos in intro, access and team")
        gal = page.evaluate("[...document.querySelectorAll('.gi img')].map((i) => i.getAttribute('src').slice(7, -5))")
        food = [g.startswith("stock-food") for g in gal]
        check(len(gal) == 14 and gal[:2] == ["reception", "exterior"] and food == sorted(food) and sum(food) == 4, f"gallery: real photos first, food last {gal}")
        check(not page.evaluate("performance.getEntriesByType('resource').some((r) => /stock-(reception|welcome)/.test(r.name))"), "replaced stock photos not requested")
        for l, cap, tag in (("en", "The hotel entrance is on the right side of the building", "Stay happy, dine happy."),
                            ("ln", None, None), ("fr", "L’entrée de l’hôtel est à droite du bâtiment", "Séjour Confortable, Service de Qualité")):
            page.click(f".hdr [data-lang={l}]"); page.wait_for_timeout(1200)
            got = (page.inner_text(".acc__fig--photo figcaption"), page.inner_text(".hero__tag"))
            check(got == (cap, tag) if cap else all(got), f"{l}: entrance caption and tagline {got}")
            check("Mi-Cassa" not in page.content() and not page.evaluate("[...document.images].some((i) => i.closest('main') && (!i.alt || i.alt.startsWith('alt.')))"), f"{l}: spelling and photo descriptions")
        bad = page.evaluate("[...document.querySelectorAll('a[href^=\"#\"]')].map((a) => a.getAttribute('href')).filter((h) => !document.querySelector(h))")
        check(not bad, f"every page link has a target {bad}")
        ext = sorted(set(page.evaluate("[...document.querySelectorAll('a[href]')].map((a) => a.href.split('?')[0]).filter((h) => !h.includes('#'))")))
        check(ext == ["https://wa.me/243984188271", "https://www.google.com/maps/dir/", "tel:+243984188271"], f"outside links {ext}")

        # booking
        page.fill("#form [name=in]", d_in.isoformat())
        page.fill("#form [name=out]", d_out.isoformat())
        page.fill("#form [name=name]", "Test Client")
        check(page.locator("#form [name=room]").count() == 0, "no room-type field")
        check(page.locator(".slider .slide").count() == 7, "room showcase has all 7 photos")
        body = page.inner_text("body")
        check("Familiale" not in body and "Rooftop" not in body and page.locator("#salle").count() == 0, "no family room / hall & rooftop")
        page.check("#form [name=pickIn]", force=True)
        page.wait_for_timeout(300)
        check(page.inner_text("[data-sum=total]") == "235", f"total 3 nights + 1 transfer = 235 ({page.inner_text('[data-sum=total]')})")
        page.check("#form [name=pickOut]", force=True)
        page.wait_for_timeout(300)
        check(page.inner_text("[data-sum=total]") == "260", f"total 3 nights + 2 transfers = 260 ({page.inner_text('[data-sum=total]')})")
        check(not page.is_visible(".form__late"), "no 24h note when arrival is 3 days away")
        page.fill("#form [name=out]", (d_in + dt.timedelta(days=13)).isoformat()); page.wait_for_timeout(900)
        check(page.inner_text("[data-sum=total]") == "960" == page.inner_text(".sum__big"), "13 nights + both transfers = 960 USD")
        page.fill("#form [name=out]", d_out.isoformat()); page.wait_for_timeout(300)
        check("espèces" in page.inner_text(".sum__pay").lower(), "cash payment in summary")
        check(page.get_attribute("#form [name=in]", "min") == today.isoformat(), "arrival min = today")
        check(page.get_attribute("#form [name=out]", "min") == (d_in + dt.timedelta(days=1)).isoformat(), "departure min = arrival + 1")
        page.click("#form button[type=submit]"); page.wait_for_timeout(300)
        opened = page.evaluate("window.__opened") or ""
        msg = unquote(opened.split("text=", 1)[-1])
        check(opened.startswith("https://wa.me/243984188271?text="), "WhatsApp URL")
        check("Nuits : 3" in msg and "Navette aéroport → hôtel : oui (25 USD)" in msg and "Navette hôtel → aéroport : oui (25 USD)" in msg
              and "260 USD" in msg and "espèces" in msg and "Test Client" in msg, "FR message filled")
        # arrival today + transfer: gentle note, sending still allowed
        page.fill("#form [name=in]", today.isoformat()); page.fill("#form [name=out]", d_out.isoformat()); page.wait_for_timeout(200)
        check(page.is_visible(".form__late"), "24h note when arrival is today")
        page.evaluate("window.__opened = null"); page.click("#form button[type=submit]"); page.wait_for_timeout(200)
        check(bool(page.evaluate("window.__opened")), "still sends with the 24h note")
        page.uncheck("#form [name=pickIn]", force=True); page.uncheck("#form [name=pickOut]", force=True); page.wait_for_timeout(200)
        check(not page.is_visible(".form__late"), "24h note hides with no transfer")
        page.fill("#form [name=in]", d_in.isoformat())
        print("---\n" + msg + "\n---")
        # bad order
        page.fill("#form [name=out]", d_in.isoformat()); page.wait_for_timeout(100)
        page.evaluate("window.__opened = null")
        page.click("#form button[type=submit]"); page.wait_for_timeout(200)
        check(page.evaluate("window.__opened") is None and page.inner_text(".form__err") != "", "blocks departure before arrival")

        # hero bar prefill
        page.evaluate("scrollTo(0,0)"); page.wait_for_timeout(800)
        page.fill("#bar [name=in]", d_in.isoformat()); page.fill("#bar [name=out]", (d_in + dt.timedelta(days=2)).isoformat())
        page.click("#bar button"); page.wait_for_timeout(1800)
        check(page.input_value("#form [name=out]") == (d_in + dt.timedelta(days=2)).isoformat(), "hero bar prefills form")

        # lightbox from gallery
        page.locator("button.gi").first.scroll_into_view_if_needed(); page.wait_for_timeout(1500)
        page.locator("button.gi").first.click(); page.wait_for_timeout(1300)
        check(page.is_visible(".lb"), "lightbox opens")
        page.screenshot(path=f"{out}/lightbox.png")
        page.keyboard.press("ArrowRight"); page.wait_for_timeout(900)
        check(page.inner_text(".lb__count").startswith("02"), "lightbox next")
        page.keyboard.press("Escape"); page.wait_for_timeout(700)
        check(not page.is_visible(".lb"), "Esc closes lightbox")

        # accordion
        page.locator(".acc-item button").first.click(); page.wait_for_timeout(900)
        check(page.get_attribute(".acc-item button", "aria-expanded") == "true" and page.is_visible("#faq-a1"), "accordion opens")

        # rooms snapped view
        page.evaluate("document.querySelector('#chambres').scrollIntoView()"); page.wait_for_timeout(300)
        page.mouse.wheel(0, 700); page.wait_for_timeout(2500)
        page.screenshot(path=f"{out}/rooms-snap.png")
        page.mouse.wheel(0, 1600); page.wait_for_timeout(2500)
        check(not page.inner_text(".slider__count").startswith("01"), f"scrolling the pinned showcase changes photo ({page.inner_text('.slider__count')})")
        page.screenshot(path=f"{out}/rooms-snap-2.png")
        check(not errs, f"no page errors {errs[:3]}")
        ctx.close()

    if part == "mobile":
        # ---------- mobile
        ctx = b.new_context(viewport={"width": 360, "height": 760}, is_mobile=True, has_touch=True)
        page = ctx.new_page()
        page.add_init_script("sessionStorage.setItem('micassa-intro','1')")
        page.goto(url, wait_until="networkidle"); page.wait_for_timeout(2500)
        page.click(".burger"); page.wait_for_timeout(1400)
        check(page.is_visible("#menu"), "mobile menu opens")
        page.screenshot(path=f"{out}/menu-360.png")
        page.keyboard.press("Escape"); page.wait_for_timeout(900)
        check(not page.is_visible("#menu"), "Esc closes menu")
        check(page.evaluate("document.documentElement.scrollWidth <= innerWidth"), "no horizontal overflow at 360")
        for sel, name in (("#chambres .room", "rooms-360"), (".room__groups", "amen-360"), ("#form", "form-360")):
            page.locator(sel).scroll_into_view_if_needed(); page.wait_for_timeout(1800)
            page.screenshot(path=f"{out}/{name}.png")
        ctx.close()

        # ---------- first visit: intro loader then hero
        ctx = b.new_context(viewport={"width": 1440, "height": 900})
        page = ctx.new_page()
        page.goto(url, wait_until="commit"); page.wait_for_selector(".has-loader .loader")
        ends = page.evaluate("Math.max(...document.querySelector('.loader').getAnimations({ subtree: true }).map((a) => a.effect.getComputedTiming().endTime))")
        check(ends <= 1400, f"intro lasts {ends} ms (max 1400)")
        for ms in (300, 420, 600, 800):  # frozen frames of the roof drawing itself
            page.evaluate("(t) => document.querySelector('.loader').getAnimations({ subtree: true }).forEach((a) => { a.pause(); a.currentTime = t; })", ms)
            page.screenshot(path=f"{out}/loader-{ms}.png")
        page.evaluate("document.querySelector('.loader').getAnimations({ subtree: true }).forEach((a) => a.play())")
        page.wait_for_timeout(2600)
        check(page.evaluate("!document.documentElement.classList.contains('has-loader')"), "loader finishes")
        page.screenshot(path=f"{out}/hero-after-loader.png")
        page.reload(); check(not page.evaluate("document.documentElement.classList.contains('has-loader')"), "intro plays once per session")
        ctx.close()

        # ---------- date fields in Chrome, phone and desktop
        for w, touch in ((360, True), (1440, False)):
            ctx = b.new_context(viewport={"width": w, "height": 800}, is_mobile=touch, has_touch=touch); page = ctx.new_page()
            page.add_init_script("sessionStorage.setItem('micassa-intro','1')"); page.goto(url, wait_until="load"); page.wait_for_timeout(1500)
            date_fields(page, f"Chrome {w}"); ctx.close()

        # ---------- reduced motion: no intro, no pin, everything ends up fully visible
        ctx = b.new_context(viewport={"width": 1440, "height": 900}, reduced_motion="reduce"); page = ctx.new_page()
        page.goto(url, wait_until="load"); check(not page.evaluate("document.documentElement.classList.contains('has-loader')"), "reduced motion: no intro")
        page.wait_for_timeout(1500)
        for _ in range(30): page.evaluate("scrollBy(0, 700)"); page.wait_for_timeout(50)
        page.wait_for_timeout(1500)
        check(page.evaluate("!document.querySelector('.is-pinned') && [...document.querySelectorAll('[data-reveal], .line > span, .ph, .gi, .slider')].every((e) => +getComputedStyle(e).opacity === 1)"), "reduced motion: no pin, nothing hidden")
        ctx.close()

        # ---------- no script libraries (CDN blocked): the page still shows everything
        ctx = b.new_context(viewport={"width": 390, "height": 844}); page = ctx.new_page()
        page.route("**/cdnjs.cloudflare.com/**", lambda r: r.abort()); page.goto(url, wait_until="load"); page.wait_for_timeout(1500)
        check(page.evaluate("[...document.querySelectorAll('[data-reveal], [data-split]')].every((e) => +getComputedStyle(e).opacity === 1 && getComputedStyle(e).visibility === 'visible') && !document.documentElement.classList.contains('has-loader')"), "without GSAP the whole page is visible")

    b.close()
    if part == "webkit":
        # ---------- Safari engine (WebKit): the iPhone bugs  (needs: python -m playwright install webkit)
        wk = p.webkit.launch()
        for dev in ("iPhone 13 Mini", "iPad Mini"):
            ctx = wk.new_context(**p.devices[dev]); page = ctx.new_page()
            page.add_init_script("sessionStorage.setItem('micassa-intro','1')")
            page.goto(url, wait_until="networkidle"); page.wait_for_timeout(1500)
            date_fields(page, dev)
            page.evaluate("document.querySelector('#form').scrollIntoView()"); page.wait_for_timeout(1200)
            for n, tr, want in ((1, 0, "70"), (13, 2, "960"), (30, 1, "2125")):
                page.fill("#form [name=in]", d_in.isoformat()); page.fill("#form [name=out]", (d_in + dt.timedelta(days=n)).isoformat())
                page.locator("#form [name=pickIn]").set_checked(tr >= 1, force=True); page.locator("#form [name=pickOut]").set_checked(tr >= 2, force=True)
                page.wait_for_timeout(1200)
                got = page.inner_text(".sum__big")
                check(got == want and page.inner_text("[data-sum=total]") == want, f"WebKit {dev}: total {n} nights + {tr} transfers = {want} ({got})")
            # nothing in the total row overlaps
            ov = page.evaluate("""() => { const r = [...document.querySelectorAll('.sum__total .sum__k, .sum__big, .sum__pay, #form button[type=submit]')].map((e) => e.getBoundingClientRect());
                return r.some((a, i) => r.some((b, j) => j > i && Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2)); }""")
            check(not ov, f"WebKit {dev}: summary total row has no overlap")
            # the sticky bar never covers the WhatsApp send button
            r = page.evaluate("""() => { const b = document.querySelector('#form button[type=submit]'); b.scrollIntoView({ block: 'end' });
                return [b.getBoundingClientRect().bottom, document.querySelector('.mbar').getBoundingClientRect().top]; }""")
            check(r[0] <= r[1] + 0.5, f"WebKit {dev}: sticky bar clear of the WhatsApp button ({r[0]:.0f} <= {r[1]:.0f})")
            check(page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"WebKit {dev}: no horizontal scroll")
            ctx.close()
        wk.close()


print(f"{part}: ALL OK" if not fails else f"{part}: {len(fails)} FAILED {fails}")
sys.exit(1 if fails else 0)
