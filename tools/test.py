# Functional checks in a real browser.   python -I tools/test.py <url> <shot-dir>
import sys, datetime as dt
from urllib.parse import unquote
from playwright.sync_api import sync_playwright

url, out = sys.argv[1], sys.argv[2]
fails = []
def check(ok, what):
    print(("ok   " if ok else "FAIL ") + what)
    if not ok: fails.append(what)

today = dt.date.today()
d_in, d_out = today + dt.timedelta(days=3), today + dt.timedelta(days=6)

with sync_playwright() as p:
    b = p.chromium.launch()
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

    # booking
    page.fill("#form [name=in]", d_in.isoformat())
    page.fill("#form [name=out]", d_out.isoformat())
    page.fill("#form [name=name]", "Test Client")
    page.check("#form [name=pickup]", force=True)
    page.wait_for_timeout(300)
    check(page.inner_text("[data-sum=total]") == "235", f"total 3 nights + pickup = 235 ({page.inner_text('[data-sum=total]')})")
    check(page.get_attribute("#form [name=in]", "min") == today.isoformat(), "arrival min = today")
    check(page.get_attribute("#form [name=out]", "min") == (d_in + dt.timedelta(days=1)).isoformat(), "departure min = arrival + 1")
    page.click("#form button[type=submit]"); page.wait_for_timeout(300)
    opened = page.evaluate("window.__opened") or ""
    msg = unquote(opened.split("text=", 1)[-1])
    check(opened.startswith("https://wa.me/243984188271?text="), "WhatsApp URL")
    check("Nuits : 3" in msg and "Navette aéroport : oui (25 USD)" in msg and "235 USD" in msg and "Test Client" in msg, "FR message filled")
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
    check(not errs, f"no page errors {errs[:3]}")
    ctx.close()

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
    ctx.close()

    # ---------- first visit: intro loader then hero
    ctx = b.new_context(viewport={"width": 1440, "height": 900})
    page = ctx.new_page()
    page.goto(url); page.wait_for_timeout(450)
    page.screenshot(path=f"{out}/loader.png")
    page.wait_for_timeout(2600)
    check(page.evaluate("!document.documentElement.classList.contains('has-loader')"), "loader finishes")
    page.screenshot(path=f"{out}/hero-after-loader.png")
    b.close()

print("ALL OK" if not fails else f"{len(fails)} FAILED")
sys.exit(1 if fails else 0)
