#!/usr/bin/env python3
"""Sample photos for Kasauti's judge demo (/demo): one 22K curb chain on dark cloth (4 angles and a
close-up of its clasp and hallmark tag), a close-up of a DIFFERENT chain (the impostor at release),
and three scale-display photos. Every file is a drawing, not a photo of a real piece; the angle and
scale shots carry a visible "DEMO SAMPLE" label, the close-ups do not (a shared label would give
the fingerprint matcher common features). Deterministic: fixed seeds.

    ~/.claude/brag-scaled-venv/bin/python public/demo/make-samples.py

Writes 960x720 JPEGs and 240x180 thumbnails (thumb/) next to this file. After changing closeup.jpg,
regenerate closeup.fingerprint.json (scripts/seed-demo.ts seeds Lender A's pledge with it).
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

W, H = 960, 720
OUT = Path(__file__).resolve().parent
LIGHT = np.array([-0.45, -0.62, 0.64])
LIGHT /= np.linalg.norm(LIGHT)
HALF = LIGHT + np.array([0.0, 0.0, 1.0])
HALF /= np.linalg.norm(HALF)


def font(size):
    return ImageFont.load_default(size=size)


def blur_np(a, radius):
    img = Image.fromarray(np.clip(a * 255, 0, 255).astype(np.uint8))
    return np.asarray(img.filter(ImageFilter.GaussianBlur(radius)), dtype=np.float32) / 255


def cloth(seed, base, w=W, h=H, weave=0.9):
    """Dark woven cloth: weave, soft folds, fibre noise, vignette. Float RGB 0..1."""
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    jitter = blur_np(rng.random((h, w)).astype(np.float32), 6) * 6
    weave_pat = 0.5 + 0.25 * np.sin(x * weave + jitter) + 0.25 * np.sin(y * weave * 1.07 + jitter * 0.7)
    folds = np.asarray(
        Image.fromarray((rng.random((h // 40 + 2, w // 40 + 2)) * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC),
        dtype=np.float32,
    ) / 255
    folds = blur_np(folds, 18)
    fibre = rng.normal(0, 1, (h, w)).astype(np.float32)
    lum = 0.62 + 0.18 * weave_pat + 0.55 * (folds - 0.5) + 0.07 * fibre
    cx, cy = w * 0.5, h * 0.45
    vig = 1 - 0.45 * (((x - cx) / w) ** 2 + ((y - cy) / h) ** 2) * 2.2
    return np.clip(np.array(base, np.float32)[None, None, :] / 255 * (lum * vig)[..., None], 0, 1)


def ring(a, b, thick, angle_deg, tone, scratches=0, rng=None, spec_power=38):
    """A metal ring link seen from above (an elliptical torus), shaded by one key light.
    Returns (rgb float HxWx3, alpha float HxW) on a square patch centred on the link."""
    s = int(2 * max(a, b) + 8)
    y, x = np.mgrid[0:s, 0:s].astype(np.float32)
    x -= s / 2
    y -= s / 2
    th = np.deg2rad(angle_deg)
    xr = x * np.cos(th) + y * np.sin(th)
    yr = -x * np.sin(th) + y * np.cos(th)
    am, bm = a - thick, b - thick
    phi = np.arctan2(yr, xr)
    rho = am * bm / np.sqrt((bm * np.cos(phi)) ** 2 + (am * np.sin(phi)) ** 2)
    dist = np.sqrt(xr**2 + yr**2)
    t = (dist - rho) / thick
    inside = np.abs(t) < 1
    tt = np.clip(t, -1, 1)
    # radial direction in image frame
    rx = np.cos(phi + th)
    ry = np.sin(phi + th)
    nz = np.sqrt(1 - tt**2)
    n = np.stack([tt * rx, tt * ry, nz], -1)
    diff = np.clip(n @ LIGHT, 0, 1)
    spec = np.clip(n @ HALF, 0, 1) ** spec_power
    # a soft reflected band, like the studio's second light in polished gold
    band = np.exp(-(((tt + 0.55) / 0.18) ** 2)) * 0.35
    tone = np.array(tone, np.float32) / 255
    dark = tone * np.array([0.32, 0.27, 0.2])
    rgb = dark + (tone - dark) * (diff[..., None] ** 0.85) + (np.array([1.0, 0.96, 0.84]) - tone) * (spec + band)[..., None]
    alpha = np.clip((1 - np.abs(t)) * thick * 0.9, 0, 1) * inside
    if scratches and rng is not None:
        img = Image.new("L", (s, s), 0)
        d = ImageDraw.Draw(img)
        for _ in range(scratches):
            x0, y0 = rng.uniform(0, s, 2)
            ang = rng.uniform(0, np.pi)
            ln = rng.uniform(s * 0.05, s * 0.22)
            d.line([(x0, y0), (x0 + np.cos(ang) * ln, y0 + np.sin(ang) * ln)], fill=int(rng.uniform(90, 200)), width=1)
        sc = np.asarray(img, np.float32)[..., None] / 255
        rgb = rgb * (1 - 0.55 * sc) + 0.55 * sc * np.where(rng.random() > 0.5, 1.0, 0.25)
    return np.clip(rgb, 0, 1), alpha


def paste(canvas, alpha_acc, rgb, alpha, cx, cy):
    s = rgb.shape[0]
    x0, y0 = int(round(cx - s / 2)), int(round(cy - s / 2))
    x1, y1 = x0 + s, y0 + s
    cx0, cy0 = max(x0, 0), max(y0, 0)
    cx1, cy1 = min(x1, canvas.shape[1]), min(y1, canvas.shape[0])
    if cx1 <= cx0 or cy1 <= cy0:
        return
    px0, py0 = cx0 - x0, cy0 - y0
    a = alpha[py0 : py0 + cy1 - cy0, px0 : px0 + cx1 - cx0, None]
    canvas[cy0:cy1, cx0:cx1] = canvas[cy0:cy1, cx0:cx1] * (1 - a) + rgb[py0 : py0 + cy1 - cy0, px0 : px0 + cx1 - cx0] * a
    alpha_acc[cy0:cy1, cx0:cx1] = np.maximum(alpha_acc[cy0:cy1, cx0:cx1], a[..., 0])


def path_points(ctrl, step):
    """Points every `step` px along a Catmull-Rom spline through ctrl, with tangent angles."""
    pts = []
    c = [ctrl[0]] + list(ctrl) + [ctrl[-1]]
    for i in range(1, len(c) - 2):
        p0, p1, p2, p3 = (np.array(c[j], np.float32) for j in range(i - 1, i + 3))
        for u in np.linspace(0, 1, 60, endpoint=False):
            pts.append(0.5 * ((2 * p1) + (-p0 + p2) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u**2 + (-p0 + 3 * p1 - 3 * p2 + p3) * u**3))
    pts.append(np.array(ctrl[-1], np.float32))
    out, acc = [pts[0]], 0.0
    for p, q in zip(pts, pts[1:]):
        acc += float(np.linalg.norm(q - p))
        if acc >= step:
            out.append(q)
            acc = 0.0
    res = []
    for i, p in enumerate(out):
        q = out[min(i + 1, len(out) - 1)]
        r = out[max(i - 1, 0)]
        res.append((p[0], p[1], np.degrees(np.arctan2(q[1] - r[1], q[0] - r[0]))))
    return res


def chain(canvas, ctrl, link, tone, seed, scratches=0):
    """Curb chain along a path: flat oval links, alternately tilted, overlapping."""
    rng = np.random.default_rng(seed)
    alpha_acc = np.zeros(canvas.shape[:2], np.float32)
    layer = canvas.copy()
    pts = path_points(ctrl, link * 1.25)
    for parity in (0, 1):
        for i, (x, y, ang) in enumerate(pts):
            if i % 2 != parity:
                continue
            tilt = 14 if i % 2 else -14
            rgb, al = ring(link, link * 0.64, link * 0.2, ang + tilt, tone, scratches, rng)
            paste(layer, alpha_acc, rgb, al, x, y)
    return layer, alpha_acc


def shadow(canvas, alpha, dx, dy, radius, strength):
    sh = np.roll(np.roll(alpha, dy, 0), dx, 1)
    sh = blur_np(sh, radius)
    return canvas * (1 - strength * sh[..., None])


def label(img, text="DEMO SAMPLE", where="br"):
    d = ImageDraw.Draw(img)
    f = font(22)
    tw = d.textlength(text, font=f)
    w, h = int(tw + 28), 38
    x = img.width - w - 18 if where == "br" else 18
    y = img.height - h - 18
    d.rounded_rectangle([x + 4, y + 4, x + w + 4, y + h + 4], 12, fill=(227, 169, 47))
    d.rounded_rectangle([x, y, x + w, y + h], 12, fill=(255, 248, 232), outline=(42, 32, 25), width=3)
    d.text((x + 14, y + 8), text, fill=(42, 32, 25), font=f)


def finish(arr, seed, grain=0.018):
    rng = np.random.default_rng(seed)
    arr = arr + rng.normal(0, grain, arr.shape).astype(np.float32)
    return Image.fromarray((np.clip(arr, 0, 1) * 255).astype(np.uint8))


def save(img, name):
    img.save(OUT / name, quality=86, optimize=True, progressive=True)
    (OUT / "thumb").mkdir(exist_ok=True)
    img.resize((240, 180), Image.LANCZOS).save(OUT / "thumb" / name, quality=82, optimize=True)


GOLD_22K = (226, 168, 56)

# 4 angles of the same chain ---------------------------------------------------------------------
ANGLES = [
    ([(120, 560), (260, 300), (480, 230), (700, 300), (830, 520), (640, 610), (420, 520)], 30, 11),
    ([(80, 360), (300, 220), (520, 400), (740, 240), (900, 380)], 34, 12),
    ([(200, 140), (300, 420), (480, 600), (700, 460), (780, 180), (560, 250)], 27, 13),
    ([(140, 620), (220, 280), (470, 160), (760, 220), (820, 470), (520, 470), (380, 330)], 38, 14),
]
for i, (ctrl, link, seed) in enumerate(ANGLES, 1):
    base = cloth(100 + i, (124, 78, 90))
    layer, al = chain(base, ctrl, link, GOLD_22K, seed)
    out = shadow(base, al, 9, 12, 7, 0.6)
    out = out * (1 - al[..., None]) + layer * al[..., None]
    img = finish(out, 200 + i)
    label(img)
    save(img, f"angle-{i}.jpg")

# Close-up: links with wear, a lobster clasp and the hallmark tag -----------------------------------
base = cloth(121, (112, 72, 82), weave=0.55)
layer, al = chain(base, [(-60, 560), (200, 500), (460, 450), (700, 420)], 120, GOLD_22K, 21, scratches=26)
jump_rgb, jump_al = ring(58, 58, 15, 0, GOLD_22K, 4, np.random.default_rng(23))
paste(layer, al, jump_rgb, jump_al, 742, 318)
out = shadow(base, al, 12, 16, 10, 0.65)
out = out * (1 - al[..., None]) + layer * al[..., None]
img = finish(out, 221)
# hallmark tag: a small plate, stamped BIS-style triangle, purity and a 6-character HUID
tag = Image.new("RGBA", (300, 150), (0, 0, 0, 0))
td = ImageDraw.Draw(tag)
td.rounded_rectangle([6, 6, 294, 144], 26, fill=(205, 158, 62), outline=(120, 84, 24), width=4)
td.rounded_rectangle([14, 14, 286, 60], 18, fill=(232, 196, 110))
td.ellipse([248, 22, 276, 50], fill=(60, 40, 22))
td.polygon([(36, 118), (62, 74), (88, 118)], outline=(70, 46, 18), width=5)
for dx, dy, col in ((2, 2, (240, 214, 140)), (0, 0, (70, 46, 18))):
    td.text((104 + dx, 70 + dy), "22K916", font=font(34), fill=col)
    td.text((104 + dx, 108 + dy), "DEMO42", font=font(26), fill=col)
tag = tag.rotate(-14, resample=Image.BICUBIC, expand=True)
tshadow = Image.new("RGBA", tag.size, (0, 0, 0, 0))
tshadow.putalpha(tag.getchannel("A").point(lambda v: int(v * 0.55)).filter(ImageFilter.GaussianBlur(8)))
img.paste((0, 0, 0), (548, 128), tshadow)
img.paste(tag, (530, 110), tag)
img = Image.fromarray(np.asarray(img)).filter(ImageFilter.UnsharpMask(2, 60, 2))
save(img, "closeup.jpg")

# The impostor: a different chain (rope weave, warmer alloy, navy cloth, other clasp) -------------
base = cloth(131, (72, 90, 134), weave=1.3)
rng = np.random.default_rng(31)
alpha_acc = np.zeros(base.shape[:2], np.float32)
layer = base.copy()
for k, (x, y, ang) in enumerate(path_points([(980, 140), (700, 260), (430, 330), (200, 470), (-40, 640)], 34)):
    rgb, a2 = ring(70, 26, 13, ang + 58, (226, 176, 92), 6, rng, spec_power=24)
    paste(layer, alpha_acc, rgb, a2, x + 10 * np.sin(k * 1.3), y)
sp_rgb, sp_al = ring(92, 92, 22, 0, (230, 184, 96), 10, rng)
paste(layer, alpha_acc, sp_rgb, sp_al, 240, 230)
out = shadow(base, alpha_acc, 10, 14, 9, 0.6)
out = out * (1 - alpha_acc[..., None]) + layer * alpha_acc[..., None]
img = finish(out, 231).filter(ImageFilter.UnsharpMask(2, 60, 2))
save(img, "closeup-other.jpg")

# Scale display photos ---------------------------------------------------------------------------
SEG = {  # a b c d e f g
    "0": "abcdef", "1": "bc", "2": "abged", "3": "abgcd", "4": "fgbc", "5": "afgcd",
    "6": "afgedc", "7": "abc", "8": "abcdefg", "9": "abcdfg",
}


def seven_seg(d, x, y, ch, w=86, h=150, t=17, col=(28, 34, 24), skew=0.1):
    """One 7-segment digit with its top-left at (x, y), slightly italic like real scale LCDs."""
    def poly(pts):
        d.polygon([(px + (y + h - py) * skew, py) for px, py in pts], fill=col)

    def hseg(px, py):
        poly([(px + t * 0.5, py), (px + w - t * 0.5, py), (px + w, py + t * 0.5), (px + w - t * 0.5, py + t), (px + t * 0.5, py + t), (px, py + t * 0.5)])

    def vseg(px, py, ln):
        poly([(px + t * 0.5, py), (px + t, py + t * 0.5), (px + t, py + ln - t * 0.5), (px + t * 0.5, py + ln), (px, py + ln - t * 0.5), (px, py + t * 0.5)])

    half = h / 2
    segs = {
        "a": lambda: hseg(x, y),
        "g": lambda: hseg(x, y + half - t / 2),
        "d": lambda: hseg(x, y + h - t),
        "f": lambda: vseg(x - t * 0.25, y + t * 0.6, half - t * 0.3),
        "b": lambda: vseg(x + w - t * 0.75, y + t * 0.6, half - t * 0.3),
        "e": lambda: vseg(x - t * 0.25, y + half + t * 0.1, half - t * 0.7),
        "c": lambda: vseg(x + w - t * 0.75, y + half + t * 0.1, half - t * 0.7),
    }
    for s in SEG[ch]:
        segs[s]()


def scale_photo(reading, seed):
    rng = np.random.default_rng(seed)
    bg = cloth(seed, (92, 78, 66), weave=1.6)  # wooden counter-ish
    img = finish(bg, seed + 1, 0.01).convert("RGB")
    body = Image.new("RGBA", (820, 560), (0, 0, 0, 0))
    bd = ImageDraw.Draw(body)
    bd.rounded_rectangle([0, 0, 819, 559], 48, fill=(46, 48, 52))
    bd.rounded_rectangle([10, 10, 809, 549], 42, fill=(58, 61, 66))
    noise = (rng.normal(0, 7, (560, 820)) + 128).clip(0, 255).astype(np.uint8)
    body = Image.composite(
        Image.merge("RGBA", [Image.fromarray(noise).point(lambda v: v - 70)] * 3 + [body.getchannel("A")]), body, Image.new("L", body.size, 40)
    )
    bd = ImageDraw.Draw(body)
    # LCD window
    bd.rounded_rectangle([70, 70, 750, 330], 22, fill=(24, 26, 28))
    lcd = Image.new("RGB", (640, 220), (163, 174, 146))
    lg = np.linspace(1.04, 0.9, 220, dtype=np.float32)[:, None, None]
    lcd = Image.fromarray((np.asarray(lcd, np.float32) * lg).clip(0, 255).astype(np.uint8))
    ld = ImageDraw.Draw(lcd)
    ghost = (157, 168, 140)
    digits = reading.replace(".", "")
    xs = [70, 180, 320, 430]  # 4 digit slots; the point sits after the second
    for gx in xs:
        seven_seg(ld, gx, 34, "8", col=ghost)
    pad = digits.rjust(4)
    for gx, ch in zip(xs, pad):
        if ch != " ":
            seven_seg(ld, gx, 34, ch)
    ld.ellipse([288, 168, 306, 186], fill=(28, 34, 24))
    ld.text((548, 120), "g", font=font(64), fill=(28, 34, 24))
    ld.text((548, 40), "STABLE", font=font(18), fill=(28, 34, 24))
    body.paste(lcd, (90, 90))
    # glare
    glare = Image.new("L", (640, 220), 0)
    ImageDraw.Draw(glare).polygon([(380, 0), (520, 0), (330, 220), (190, 220)], fill=46)
    glare = glare.filter(ImageFilter.GaussianBlur(18))
    body.paste((255, 255, 255), (90, 90), glare)
    for i, name in enumerate(("ON/OFF", "TARE", "MODE")):
        x = 130 + i * 210
        bd.rounded_rectangle([x, 400, x + 150, 470], 34, fill=(36, 38, 42), outline=(90, 94, 100), width=3)
        tw = bd.textlength(name, font=font(24))
        bd.text((x + 75 - tw / 2, 422), name, font=font(24), fill=(196, 200, 206))
    bd.text((84, 352), "MAX 200 g   d = 0.01 g", font=font(22), fill=(176, 180, 186))
    sh = Image.new("L", body.size, 0)
    sh.paste(body.getchannel("A"))
    sh = sh.point(lambda v: int(v * 0.6)).filter(ImageFilter.GaussianBlur(14))
    img.paste((0, 0, 0), (82, 104), sh)
    img.paste(body, (70, 80), body)
    # a slight hand-held perspective
    img = img.transform(img.size, Image.PERSPECTIVE, (1.02, 0.03, -18, -0.01, 1.03, -10, 0.00002, 0.00004), Image.BICUBIC, fillcolor=(66, 56, 48))
    label(img)
    return img


for reading, seed in (("10.48", 301), ("9.89", 302), ("9.25", 303)):
    save(scale_photo(reading, seed), f"scale-{reading}.jpg")

print("wrote", sorted(p.name for p in OUT.glob("*.jpg")))
