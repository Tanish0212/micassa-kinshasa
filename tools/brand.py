# images/logo.svg is the master (redrawn from the sign on the reception wall). This makes everything else from it:
# logo-light.svg, logo-mark.svg, favicon.svg, the PNG icons, og-image.jpg and the logo paths inside index.html.
#   python -I tools/brand.py
import base64, io, re
from pathlib import Path
from PIL import Image
from playwright.sync_api import sync_playwright

NAVY, IVORY, GOLD = "#13265E", "#F5EFE6", "#DB930F"
MARK = "205 20 1550 546"  # roof + Mi Cassa
master = Path("images/logo.svg").read_text(encoding="utf-8")
d = dict(re.findall(r'<path id="(\w+)"[^>]* d="([^"]+)"', master))
assert d.keys() == {"roof", "window", "word", "tag", "swoosh"}, d.keys()


def write(path, text):
    Path(path).write_text(text, encoding="utf-8", newline="\n")


write("images/logo-light.svg", master.replace(NAVY, IVORY))
write("images/logo-mark.svg", f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{MARK}" role="img" aria-label="Mi Cassa">'
      f'<path fill="{NAVY}" d="{d["roof"]}{d["window"]}{d["word"]}"/></svg>\n')

# square icon: the roof, its window and the gold swoosh (the words are unreadable this small)
fav = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" fill="{NAVY}"/>
  <path fill="{IVORY}" transform="translate(-31.2 13.4) scale(.0669)" d="{d["roof"]}{d["window"]}"/>
  <path fill="{GOLD}" transform="translate(4.7 4.6) scale(.0296 .06)" d="{d["swoosh"]}"/>
</svg>
'''
write("favicon.svg", fav)

# logo paths used by the header, intro, menu and footer
html = Path("index.html").read_text(encoding="utf-8")
paths = "".join(f'\n    <path id="lp-{k}" d="{d[k]}"/>' for k in ("roof", "window", "word", "tag", "swoosh"))
html, n = re.subn(r"(<!-- logo paths: tools/brand.py -->).*?(\n\s*<!-- /logo paths -->)", lambda m: m[1] + paths + m[2], html, flags=re.S)
assert n == 1, "logo markers missing in index.html"
write("index.html", html)

uri = lambda p, mime: f"data:{mime};base64," + base64.b64encode(Path(p).read_bytes()).decode()
og = f'''<style>
@font-face {{ font-family: F; font-style: italic; src: url({uri("fonts/fraunces-italic-latin.woff2", "font/woff2")}); }}
@font-face {{ font-family: S; src: url({uri("fonts/instrument-latin.woff2", "font/woff2")}); }}
body {{ margin: 0; width: 1200px; height: 630px; position: relative; color: {IVORY}; background: url({uri("images/hero.webp", "image/webp")}) 50% 60% / cover; }}
i {{ position: absolute; inset: 0; background: {NAVY}; opacity: .66; }}
div {{ position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; gap: 34px; }}
img {{ width: 600px; }} p {{ margin: 0; font: italic 300 36px/1 F; }} small {{ font: 500 19px/1 S; letter-spacing: .12em; }}
</style><i></i><div><img src="{uri("images/logo-light.svg", "image/svg+xml")}"><p>Séjour Confortable, Service de Qualité</p>
<small>8 CHAMBRES · 70 USD / NUIT · PETIT-DÉJEUNER OFFERT</small></div>'''

with sync_playwright() as p:
    b = p.chromium.launch()
    for px in (32, 180, 512):
        pg = b.new_page(viewport={"width": px, "height": px})
        pg.set_content(f"<style>body{{margin:0}}svg{{display:block;width:{px}px;height:{px}px}}</style>{fav}")
        pg.screenshot(path=f"images/icon-{px}.png")
    pg = b.new_page(viewport={"width": 1200, "height": 630})
    pg.set_content(og); pg.evaluate("document.fonts.ready"); pg.wait_for_timeout(300)
    shot = Image.open(io.BytesIO(pg.screenshot())).convert("RGB")
    b.close()
for q in range(88, 40, -4):  # WhatsApp previews want a small baseline JPEG
    buf = io.BytesIO()
    shot.save(buf, "JPEG", quality=q, optimize=True)
    if buf.tell() < 100_000:
        break
Path("images/og-image.jpg").write_bytes(buf.getvalue())
print("og-image", buf.tell() // 1024, "KB q", q)
