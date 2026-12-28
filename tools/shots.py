# Screenshot the page in steps (the pinned rooms section breaks full-page captures).
#   python -I tools/shots.py <url> <outdir> [widths...] [--lang=en] [--webkit]   (one width per process runs well in parallel)
# Prints console errors and horizontal overflow per width; writes one contact sheet per width.
import sys, os
from playwright.sync_api import sync_playwright
from PIL import Image

url, out = sys.argv[1], sys.argv[2]
opts = [a for a in sys.argv[3:] if a.startswith("--")]
lang = next((a[7:] for a in opts if a.startswith("--lang=")), "fr")
widths = [int(w) for w in sys.argv[3:] if w not in opts] or [1440, 390]
os.makedirs(out, exist_ok=True)
SIZES = {360: 760, 390: 844, 430: 932, 768: 1024, 1024: 768, 1280: 800, 1440: 900, 1920: 1080}

with sync_playwright() as p:
    b = (p.webkit if "--webkit" in opts else p.chromium).launch()
    for w in widths:
        h = SIZES.get(w, 900)
        ctx = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=1, is_mobile=w < 768, has_touch=w < 768)
        page = ctx.new_page()
        errs = []
        page.on("console", lambda m: m.type == "error" and errs.append(m.text))
        page.on("pageerror", lambda e: errs.append(str(e)))
        page.add_init_script("sessionStorage.setItem('micassa-intro','1'); localStorage.setItem('micassa-lang','" + lang + "')")
        page.goto(url, wait_until="networkidle")
        page.wait_for_timeout(1600)
        total = page.evaluate("document.documentElement.scrollHeight")
        over = page.evaluate("document.documentElement.scrollWidth - innerWidth")
        # one quick pass plays every scroll reveal, then the screenshots need no long waits
        for y in range(0, total + 6000, int(h * .7)):
            page.evaluate(f"window.scrollTo(0,{y})"); page.wait_for_timeout(50)
        page.wait_for_timeout(1600)
        total = page.evaluate("document.documentElement.scrollHeight")
        frames, y, k = [], 0, 0
        while y < total and k < 40:
            page.evaluate(f"window.scrollTo(0,{y})")
            page.wait_for_timeout(350)
            f = f"{out}/{w}_{k:02d}.png"
            page.screenshot(path=f)
            frames.append(f)
            y += int(h * 0.9); k += 1
            total = page.evaluate("document.documentElement.scrollHeight")
        print(f"{w}px: {len(frames)} frames, overflow-x={over}px, errors={errs[:5]}")
        # contact sheet: 4 frames per row at 1/3 scale
        ims = [Image.open(f) for f in frames]
        s = 3 if w > 800 else 2
        tw, th = w // s, h // s
        cols = 4 if w > 800 else 6
        rows = (len(ims) + cols - 1) // cols
        sheet = Image.new("RGB", (cols * tw + (cols - 1) * 6, rows * th + (rows - 1) * 6), "white")
        for i, im in enumerate(ims):
            sheet.paste(im.resize((tw, th)), ((i % cols) * (tw + 6), (i // cols) * (th + 6)))
        sheet.save(f"{out}/sheet_{w}.jpg", quality=80)
        ctx.close()
    b.close()
