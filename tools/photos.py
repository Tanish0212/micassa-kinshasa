# Grades the raw phone photos into web WebPs.  Run from the site folder:  python -I tools/photos.py
# Warmer white balance, lifted shadows, a touch brighter; crops hide the bathroom wiring.
import io
import numpy as np
from PIL import Image, ImageOps

# name: (crop box as fractions x0,y0,x1,y1, keystone, long side)
JOBS = {
    "hero":          ("room-wide",     (0, .02, 1, 1),        0,   2400),
    "room-bed":      ("room-bed",      (0, 0, 1, 1),          0,   1600),
    "room-window":   ("room-window",   (0, 0, 1, 1),          0,   1600),
    "room-wardrobe": ("room-wardrobe", (0, 0, 1, 1),          0,   1600),
    "balcony":       ("balcony",       (.03, 0, .97, 1),      .07, 1600),
    "bath-full":     ("bath-full",     (.02, .34, .82, .985), 0,   1600),  # below the heater cables
    "bath-sink":     ("bath-sink",     (.20, .37, .86, .975), 0,   1600),  # below the wires on the mirror
    "restaurant":    ("restaurant",    (0, 0, 1, 1),          0,   1600),  # real photo from the hotel, toned down by tame()
    # real photos from the hotel, 28 Dec 2026 (1280-1536 px wide: never upscale)
    "exterior":   ("exterior",   (0, 0, 1, 1),            0, 1600),
    "reception":  ("reception",  (0, 0, 1, 1),            0, 1600),
    "team":       ("team",       (0, 0, 1, 748 / 1024),   0, 1600),  # above the poster's printed banner
    # STOCK (Unsplash, see PHOTOS-STOCK.txt) — replace with real hotel photos
    "stock-food-1":      ("stock-food-1",      (0, 0, 1, 1), 0, 1600),
    "stock-food-2":      ("stock-food-2",      (0, 0, 1, 1), 0, 1600),
    "stock-food-3":      ("stock-food-3",      (0, 0, 1, 1), 0, 1600),
    "stock-food-4":      ("stock-food-4",      (0, .08, 1, .92), 0, 1600),
}
TAME = {"restaurant": .12, "exterior": .24, "reception": .24, "team": .16}  # overall desaturation, on top of the yellow fix
ONLY = __import__("sys").argv[1:]  # optional: names to (re)make, e.g.  python -I tools/photos.py restaurant


def keystone(im, k):
    """Pull the top corners outward by k of the width so leaning verticals stand up."""
    if not k:
        return im
    w, h = im.size
    d = w * k
    # PERSPECTIVE maps output -> input; solve the 8 coefficients from 4 point pairs
    src = [(-d, 0), (w + d, 0), (w, h), (0, h)]
    dst = [(0, 0), (w, 0), (w, h), (0, h)]
    A, b = [], []
    for (x, y), (u, v) in zip(dst, src):
        A += [[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]]
        b += [u, v]
    c = np.linalg.solve(np.array(A, float), np.array(b, float))
    im = im.transform((w, h), Image.PERSPECTIVE, tuple(c), Image.BICUBIC)
    m = int(d * 0.9)  # trim the empty wedges at the top corners
    return im.crop((m, 0, w - m, h))


def grade(im):
    a = np.asarray(im, np.float32) / 255
    a *= np.array([1.045, 1.0, 0.94], np.float32)        # warmer white balance
    a = np.clip(a, 0, 1)
    a = a + 0.22 * a * (1 - a) ** 2                        # lift shadows/low mids, highlights untouched
    a = np.clip(a * 1.035, 0, 1)                           # a touch brighter
    return Image.fromarray((a * 255 + .5).astype(np.uint8))


def tame(im, base):
    """Hotel's own edited photos: calm the yellow glow and saturation, no warming (they are already warm)."""
    a = np.asarray(im, np.float32) / 255
    lum = (a @ np.array([.299, .587, .114], np.float32))[..., None]
    yellow = np.clip((np.minimum(a[..., :1], a[..., 1:2]) - a[..., 2:]) * 2.5, 0, 1) * np.clip(lum * 1.6 - .6, 0, 1)
    a = a + (lum - a) * (base + .45 * yellow)             # calmer overall, up to -45% more on bright yellow glow
    a = a - lum * .03                                       # tiny exposure pull so the lit ceiling isn't the brightest thing
    return Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8))


def save(im, path, cap):
    for q in range(84, 40, -4):
        buf = io.BytesIO()
        im.save(buf, "WEBP", quality=q, method=6)
        if buf.tell() < cap:
            break
    open(path, "wb").write(buf.getvalue())
    return q, buf.tell()


for out, (src, (x0, y0, x1, y1), k, long) in JOBS.items():
    if ONLY and out not in ONLY:
        continue
    im = ImageOps.exif_transpose(Image.open(f"raw/{src}.jpg")).convert("RGB")
    w, h = im.size
    im = keystone(im.crop((int(x0 * w), int(y0 * h), int(x1 * w), int(y1 * h))), k)
    im = tame(im, TAME[out]) if out in TAME else grade(im)
    for size, suffix in ((long, ""), (800, "-800")):
        r = im.copy()
        if suffix:  # mobile file is 800 px *wide*, so its srcset "800w" descriptor is true
            r = r.resize((800, round(800 * r.height / r.width)), Image.LANCZOS)
        else:
            r.thumbnail((size, size), Image.LANCZOS)
        q, n = save(r, f"images/{out}{suffix}.webp", 245_000 if not suffix else 90_000)
        print(f"images/{out}{suffix}.webp {r.size} q{q} {n // 1024} KB")
