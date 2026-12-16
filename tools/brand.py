# Logo (outlined SVG), favicon, touch icons and the Open Graph image.   python -I tools/brand.py
import io
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from PIL import Image, ImageDraw, ImageFont, ImageOps

INK, IVORY, BRASS = "#1C2230", "#F5EFE6", "#B8913F"
ROOF = "M1.5 15 20 2l18.5 13M29 8.6V3.5h3.6v7.6"  # 40x16 box, same as the site's mark


def instance(path, **axes):
    f = TTFont(path)
    f.flavor = None
    return instantiateVariableFont(f, axes)


def ttf_bytes(font):
    b = io.BytesIO(); font.save(b); b.seek(0); return b


roman = instance("fonts/fraunces-latin.woff2", wght=400, opsz=72)
light = instance("fonts/fraunces-latin.woff2", wght=300, opsz=144)
italic = instance("fonts/fraunces-italic-latin.woff2", wght=300, opsz=36)
sans = TTFont("fonts/instrument-latin.woff2"); sans.flavor = None
sans = instantiateVariableFont(sans, {"wght": 500})


def outline(font, text, size, tracking=0.0):
    """SVG path for text at font size `size`, baseline y=0; returns (d, width)."""
    gs, cmap, hmtx = font.getGlyphSet(), font.getBestCmap(), font["hmtx"]
    upm = font["head"].unitsPerEm
    sc = size / upm
    pen = SVGPathPen(gs)
    x = 0
    for ch in text:
        g = cmap[ord(ch)]
        gs[g].draw(TransformPen(pen, (sc, 0, 0, -sc, x, 0)))
        x += hmtx[g][0] * sc + tracking * size
    return pen.getCommands(), x - tracking * size


# --- logo.svg: roof mark centred over the wordmark, ink; the dot in brass
word_l, w1 = outline(roman, "MI", 40, .1)
dot, wd = outline(roman, "·", 40, .1)
word_r, w2 = outline(roman, "CASSA", 40, .1)
gap = 40 * .1
W = w1 + gap + wd + gap + w2
svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="-4 -26 {W + 8:.1f} 40" width="{W + 8:.0f}" height="40" role="img" aria-label="Mi-Cassa">
  <path d="{ROOF}" transform="translate({W / 2 - 20:.1f} -25)" fill="none" stroke="{INK}" stroke-width="1.6"/>
  <path d="{word_l}" fill="{INK}"/>
  <path d="{dot}" fill="{BRASS}" transform="translate({w1 + gap:.1f} 0)"/>
  <path d="{word_r}" fill="{INK}" transform="translate({w1 + gap + wd + gap:.1f} 0)"/>
</svg>
'''
open("images/logo.svg", "w").write(svg)

# --- favicon.svg: ink square, ivory roof + M
m, mw = outline(roman, "M", 19)
fav = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <rect width="32" height="32" rx="2" fill="{INK}"/>
  <path d="{ROOF}" transform="translate(7 5) scale(.45)" fill="none" stroke="{IVORY}" stroke-width="2.6"/>
  <path d="{m}" fill="{IVORY}" transform="translate({16 - mw / 2:.2f} 26)"/>
</svg>
'''
open("favicon.svg", "w").write(fav)


# --- PNG icons (drawn at 4x, then reduced)
def icon(px):
    S = px * 4
    im = Image.new("RGB", (S, S), INK)
    d = ImageDraw.Draw(im)
    k = S / 32
    pts = lambda seq: [(7 * k + x * .45 * k, 5 * k + y * .45 * k) for x, y in seq]
    d.line(pts([(1.5, 15), (20, 2), (38.5, 15)]), fill=IVORY, width=max(2, round(1.2 * k)), joint="curve")
    d.line(pts([(29, 8.6), (29, 3.5), (32.6, 3.5), (32.6, 11.1)]), fill=IVORY, width=max(2, round(1.2 * k)))
    f = ImageFont.truetype(ttf_bytes(roman), round(19 * k))
    d.text((16 * k, 26 * k), "M", font=f, fill=IVORY, anchor="ms")
    return im.resize((px, px), Image.LANCZOS)


icon(180).save("images/icon-180.png", optimize=True)
icon(32).save("images/icon-32.png", optimize=True)
icon(512).save("images/icon-512.png", optimize=True)

# --- og-image.jpg 1200x630: photo, flat ink layer, wordmark (baseline JPEG < 100 KB, no ICC profile)
W, H = 1200, 630
photo = Image.open("images/hero.webp").convert("RGB")
photo = ImageOps.fit(photo, (W, H), Image.LANCZOS, centering=(.5, .6))
shade = Image.new("RGB", (W, H), INK)
og = Image.blend(photo, shade, .5)
d = ImageDraw.Draw(og)
lab = ImageFont.truetype(ttf_bytes(sans), 17)
big = ImageFont.truetype(ttf_bytes(light), 150)
tag = ImageFont.truetype(ttf_bytes(italic), 38)
x0 = 84
d.text((x0, 112), "HÔTEL & RESTAURANT  ·  KINSHASA, N’SELE", font=lab, fill=IVORY)
# wordmark with tracking and a brass dot
x, base = x0 - 4, 372
for ch in "MI·CASSA":
    d.text((x, base), ch, font=big, fill=BRASS if ch == "·" else IVORY, anchor="ls")
    x += d.textlength(ch, font=big) + 150 * .02
# roof mark above the word
rw = x - x0
sc = 3.0
rx, ry = x0 + rw / 2 - 20 * sc, 178
d.line([(rx + 1.5 * sc, ry + 15 * sc), (rx + 20 * sc, ry + 2 * sc), (rx + 38.5 * sc, ry + 15 * sc)], fill=IVORY, width=3, joint="curve")
d.line([(rx + 29 * sc, ry + 8.6 * sc), (rx + 29 * sc, ry + 3.5 * sc), (rx + 32.6 * sc, ry + 3.5 * sc), (rx + 32.6 * sc, ry + 11.1 * sc)], fill=IVORY, width=3)
d.text((x0, 440), "Séjour Confortable, Service de Qualité", font=tag, fill=IVORY)
d.line([(x0, 520), (x0 + 64, 520)], fill=BRASS, width=2)
d.text((x0, 540), "8 CHAMBRES  ·  70 USD / NUIT  ·  PETIT-DÉJEUNER OFFERT", font=lab, fill=IVORY)
for q in range(88, 40, -4):
    b = io.BytesIO()
    og.save(b, "JPEG", quality=q, optimize=True, progressive=False)
    if b.tell() < 100_000:
        break
open("images/og-image.jpg", "wb").write(b.getvalue())
print("og-image", b.tell() // 1024, "KB q", q)
