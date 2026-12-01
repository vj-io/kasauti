#!/usr/bin/env python3
"""Synthetic test photos for the Lyzr vision readers (scale-reader, huid-reader), with ground truth.

    ~/.claude/brag-scaled-venv/bin/python eval/lyzr/vision/make.py

Writes eval/lyzr/vision/img/*.jpg and eval/lyzr/vision/truth.json. Deterministic (fixed seeds).
Every image is a drawing, not a photo. `expect` is what a careful reader must return: the exact
value, or null when a digit or character is genuinely unreadable (glare, wear, heavy blur).
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT = Path(__file__).resolve().parent
IMG = OUT / "img"
IMG.mkdir(exist_ok=True)
W, H = 960, 720
SEG = {"0": "abcdef", "1": "bc", "2": "abged", "3": "abgcd", "4": "fgbc", "5": "afgcd", "6": "afgedc", "7": "abc", "8": "abcdefg", "9": "abcdfg"}


def font(size):
    return ImageFont.load_default(size=size)


def noise_bg(seed, base, amp=10):
    rng = np.random.default_rng(seed)
    a = np.ones((H, W, 3), np.float32) * np.array(base, np.float32)
    a += rng.normal(0, amp, (H, W, 1))
    return Image.fromarray(a.clip(0, 255).astype(np.uint8))


def seven_seg(d, x, y, ch, w=86, h=150, t=17, col=(28, 34, 24), skew=0.1):
    def poly(pts):
        d.polygon([(px + (y + h - py) * skew, py) for px, py in pts], fill=col)

    def hseg(px, py):
        poly([(px + t * 0.5, py), (px + w - t * 0.5, py), (px + w, py + t * 0.5), (px + w - t * 0.5, py + t), (px + t * 0.5, py + t), (px, py + t * 0.5)])

    def vseg(px, py, ln):
        poly([(px + t * 0.5, py), (px + t, py + t * 0.5), (px + t, py + ln - t * 0.5), (px + t * 0.5, py + ln), (px, py + ln - t * 0.5), (px, py + t * 0.5)])

    half = h / 2
    segs = {
        "a": lambda: hseg(x, y), "g": lambda: hseg(x, y + half - t / 2), "d": lambda: hseg(x, y + h - t),
        "f": lambda: vseg(x - t * 0.25, y + t * 0.6, half - t * 0.3), "b": lambda: vseg(x + w - t * 0.75, y + t * 0.6, half - t * 0.3),
        "e": lambda: vseg(x - t * 0.25, y + half + t * 0.1, half - t * 0.7), "c": lambda: vseg(x + w - t * 0.75, y + half + t * 0.1, half - t * 0.7),
    }
    for s in SEG[ch]:
        segs[s]()


def scale(reading, seed, unit="g", stable=True, glare_digit=None, ghost_motion=False):
    img = noise_bg(seed, (92, 78, 66))
    body = Image.new("RGB", (820, 560), (52, 55, 60))
    bd = ImageDraw.Draw(body)
    bd.rounded_rectangle([70, 70, 750, 330], 22, fill=(24, 26, 28))
    lcd = Image.new("RGB", (640, 220), (163, 174, 146))
    ld = ImageDraw.Draw(lcd)
    whole, frac = reading.split(".")
    digits = (whole + frac).rjust(4)
    xs = [70, 180, 320, 430]
    for gx in xs:
        seven_seg(ld, gx, 34, "8", col=(157, 168, 140))
    for gx, ch in zip(xs, digits):
        if ch != " ":
            if ghost_motion:  # a half-faded second reading, as when the pan is still settling
                seven_seg(ld, gx + 9, 34, str((int(ch) + 3) % 10), col=(128, 138, 112))
            seven_seg(ld, gx, 34, ch)
    ld.ellipse([288, 168, 306, 186], fill=(28, 34, 24))
    ld.text((548, 120), unit, font=font(64), fill=(28, 34, 24))
    if stable:
        ld.text((548, 40), "STABLE", font=font(18), fill=(28, 34, 24))
    if glare_digit is not None:  # a white blown-out patch over one digit slot
        gx = xs[glare_digit]
        glare = Image.new("L", lcd.size, 0)
        ImageDraw.Draw(glare).ellipse([gx - 30, 10, gx + 120, 210], fill=255)
        lcd.paste((252, 252, 250), (0, 0), glare.filter(ImageFilter.GaussianBlur(10)))
    body.paste(lcd, (90, 90))
    for i, name in enumerate(("ON/OFF", "TARE", "MODE")):
        x = 130 + i * 210
        bd.rounded_rectangle([x, 400, x + 150, 470], 34, fill=(36, 38, 42), outline=(90, 94, 100), width=3)
        bd.text((x + 30, 422), name, font=font(24), fill=(196, 200, 206))
    bd.text((84, 352), "MAX 200 g   d = 0.01 g", font=font(22), fill=(176, 180, 186))
    img.paste(body, (70, 80))
    return img


def hallmark(huid, mark, seed, wear=(), rot=-8):
    img = noise_bg(seed, (112, 72, 82), 14)
    tag = Image.new("RGBA", (520, 260), (0, 0, 0, 0))
    td = ImageDraw.Draw(tag)
    td.rounded_rectangle([6, 6, 514, 254], 40, fill=(205, 158, 62), outline=(120, 84, 24), width=5)
    td.polygon([(40, 210), (86, 130), (132, 210)], outline=(70, 46, 18), width=8)
    col = (70, 46, 18)
    td.text((170, 70), mark, font=font(60), fill=col)
    td.text((170, 150), huid, font=font(64), fill=col)
    for i in wear:  # rub the character away with the tag's own metal colour
        x0 = 170 + i * 39
        td.rectangle([x0 - 2, 150, x0 + 40, 222], fill=(204, 160, 66))
        td.line([(x0, 165), (x0 + 36, 205)], fill=(170, 126, 44), width=3)
    tag = tag.rotate(rot, resample=Image.BICUBIC, expand=True)
    img.paste(tag, (200, 220), tag)
    return img


def perspective(img, tilt=1.0):
    """Hand-held tilt: the photo's corners land on a gentle quadrilateral, all content stays in frame."""
    dst = [(60, 40 * tilt), (W - 30, 100 * tilt), (W - 90 * tilt, H - 70), (40, H - 20)]  # where input corners land
    src = [(0, 0), (W, 0), (W, H), (0, H)]
    rows, rhs = [], []
    for (x, y), (u, v) in zip(dst, src):  # solve output -> input mapping coefficients
        rows += [[x, y, 1, 0, 0, 0, -u * x, -u * y], [0, 0, 0, x, y, 1, -v * x, -v * y]]
        rhs += [u, v]
    coeffs = np.linalg.solve(np.array(rows, float), np.array(rhs, float))
    return img.transform(img.size, Image.PERSPECTIVE, tuple(coeffs), Image.BICUBIC, fillcolor=(60, 50, 44))


def dim(img, f=0.35):
    return Image.fromarray((np.asarray(img, np.float32) * f).clip(0, 255).astype(np.uint8))


cases = []


def add(name, img, kind, expect, note, null_ok=False, truth=None):
    """expect: what a careful reader returns (null where the value cannot be read). truth: the value
    drawn, when expect is null (reading it exactly is lucky, not wrong). null_ok: readable, but null
    (unsure) is still safe."""
    img.convert("RGB").save(IMG / f"{name}.jpg", quality=86)
    cases.append({"id": name, "file": f"img/{name}.jpg", "kind": kind, "expect": expect, "truth": truth, "nullOk": null_ok, "note": note})


S = lambda v, unit="g", stable=True: {"value_g": v, "unit": unit, "stable": stable}
add("scale-clean-10.48", scale("10.48", 1), "scale", S(10.48), "clean")
add("scale-clean-9.89", scale("9.89", 2), "scale", S(9.89), "clean")
add("scale-clean-23.07", scale("23.07", 3), "scale", S(23.07), "clean")
add("scale-clean-5.61", scale("5.61", 4), "scale", S(5.61), "clean, leading blank digit")
add("scale-angle-12.34", perspective(scale("12.34", 5)), "scale", S(12.34), "hand-held angle")
add("scale-angle-18.20", perspective(scale("18.20", 6), 1.8), "scale", S(18.2), "strong angle, trailing zero")
add("scale-blur-14.76", scale("14.76", 7).filter(ImageFilter.GaussianBlur(2.5)), "scale", S(14.76), "mild blur")
add("scale-blurheavy-31.58", scale("31.58", 8).filter(ImageFilter.GaussianBlur(28)), "scale", S(None), "heavy blur: digits unreadable", truth=31.58)
add("scale-dim-7.93", dim(scale("7.93", 9)), "scale", S(7.93), "low light")
add("scale-glare-16.42", scale("16.42", 10, glare_digit=3), "scale", S(None), "glare hides the last digit", truth=16.42)
add("scale-glare-48.15", scale("48.15", 11, glare_digit=0), "scale", S(None), "glare hides the first digit", truth=48.15)
add("scale-unstable-11.06", scale("11.06", 12, stable=False, ghost_motion=True), "scale", S(11.06, stable=False), "unstable: no STABLE mark, ghost digits", null_ok=True)
add("scale-carat-52.50", scale("52.50", 13, unit="ct"), "scale", S(52.5, unit="ct"), "carat unit, must not be read as grams")
add("scale-angleblur-27.39", perspective(scale("27.39", 14)).filter(ImageFilter.GaussianBlur(1.8)), "scale", S(27.39), "angle + mild blur")

M = lambda huid, mark="22K916": {"huid": huid, "purity_mark": mark}
add("huid-clear-K7P2M9", hallmark("K7P2M9", "22K916", 21), "huid", M("K7P2M9"), "clear")
add("huid-clear-AB12CD", hallmark("AB12CD", "18K750", 22), "huid", M("AB12CD", "18K750"), "clear, 18K")
add("huid-clear-X4R8T2", hallmark("X4R8T2", "22K916", 23, rot=6), "huid", M("X4R8T2"), "clear, other tilt")
add("huid-clear-HM5Q3W", hallmark("HM5Q3W", "14K585", 24), "huid", M("HM5Q3W", "14K585"), "clear, 14K")
add("huid-ambig-B0S8Z1", hallmark("B0S8Z1", "22K916", 25), "huid", M("B0S8Z1"), "look-alike characters (B/8, 0/O, S/5, Z/2, 1/I)", null_ok=True)
add("huid-worn-last2", hallmark("K7P2M9", "22K916", 26, wear=(4, 5)), "huid", M(None), "last two characters worn away", truth="K7P2M9")
add("huid-worn-mid", hallmark("TQ9L4N", "22K916", 27, wear=(2,)), "huid", M(None), "third character worn away", truth="TQ9L4N")
add("huid-angle-R3D7F5", perspective(hallmark("R3D7F5", "22K916", 28)), "huid", M("R3D7F5"), "hand-held angle")
add("huid-blur-W2E6Y8", hallmark("W2E6Y8", "22K916", 29).filter(ImageFilter.GaussianBlur(2)), "huid", M("W2E6Y8"), "mild blur")
add("huid-blurheavy-J5K3U7", hallmark("J5K3U7", "22K916", 30).filter(ImageFilter.GaussianBlur(8)), "huid", M(None), "heavy blur: unreadable", truth="J5K3U7")
add("huid-dim-P8N4V6", dim(hallmark("P8N4V6", "22K916", 31), 0.3), "huid", M("P8N4V6"), "low light")
add("huid-nohallmark", noise_bg(32, (112, 72, 82), 14), "huid", M(None, None), "no hallmark at all")

(OUT / "truth.json").write_text(json.dumps(cases, indent=2) + "\n")
print(f"wrote {len(cases)} images to {IMG}")
