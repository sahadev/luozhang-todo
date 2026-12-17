#!/usr/bin/env python3
"""Self-made textures for 落章 (desk, paper, stamp, ink pad, ink noise, wallpaper)."""
import os
import warnings
import numpy as np
from PIL import Image
from scipy import ndimage

warnings.filterwarnings('ignore', category=DeprecationWarning)

OUT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets'))
os.makedirs(OUT, exist_ok=True)


def fbm(h, w, base=4, octaves=4, seed=0, gain=0.5):
    out = np.zeros((h, w), np.float32)
    amp, tot = 1.0, 0.0
    for o in range(octaves):
        cells = base * (2 ** o)
        g = np.random.default_rng(seed + o * 17).random((cells + 1, cells + 1)).astype(np.float32)
        z = ndimage.zoom(g, (h / cells, w / cells), order=3, mode='nearest')[:h, :w]
        out += np.clip(z, 0, 1) * amp
        tot += amp
        amp *= gain
    return out / tot


def save_webp(arr_rgba, name, quality=86):
    im = Image.fromarray(np.clip(arr_rgba, 0, 255).astype(np.uint8), 'RGBA')
    path = os.path.join(OUT, name)
    im.save(path, 'WEBP', quality=quality, method=6)
    print(name, os.path.getsize(path))


# ---------------- wood desk ----------------
def make_desk():
    W, H = 1080, 1920
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    u = x / W
    v = y / H
    warp = fbm(H, W, 3, 3, 5, 0.55) - 0.5
    warp2 = fbm(H, W, 5, 4, 9, 0.55) - 0.5
    g1 = 0.5 + 0.5 * np.sin((u * 26 + warp * 5.2 + v * 1.2) * 2 * np.pi)
    g2 = 0.5 + 0.5 * np.sin((u * 67 + warp2 * 2.4 + v * 0.4) * 2 * np.pi)
    fine = fbm(H, W, 14, 4, 21, 0.6) - 0.5
    grain = g1 ** 3 * 0.55 + g2 ** 3 * 0.22 + fine * 0.34
    dark = np.array([74, 49, 32], np.float32)
    light = np.array([146, 104, 68], np.float32)
    t = np.clip(0.42 + grain * 0.75, 0, 1)[..., None]
    img = dark + (light - dark) * t
    lightmap = 0.86 + 0.26 * np.exp(-(((u - 0.28) ** 2) * 3 + ((v - 0.2) ** 2) * 2.6))
    img *= lightmap[..., None]
    pores = (np.random.default_rng(3).random((H, W)) > 0.9965).astype(np.float32)
    pores = ndimage.gaussian_filter(pores, (1.1, 0.4)) * 3.2
    img *= (1 - np.clip(pores, 0, 0.42))[..., None]
    vig = 1 - 0.34 * np.clip(((u - 0.5) ** 2) * 1.5 + ((v - 0.5) ** 2) * 1.1, 0, 1)
    img *= vig[..., None]
    arr = np.dstack([np.clip(img, 0, 255), np.full((H, W), 255, np.float32)])
    save_webp(arr, 'desk.webp', quality=76)


# ---------------- paper fibre tile ----------------
def make_paper():
    S = 512
    base = np.array([247, 243, 233], np.float32)
    n1 = fbm(S, S, 8, 4, 31, 0.6) - 0.5
    n2 = fbm(S, S, 32, 3, 47, 0.6) - 0.5
    rnd = np.random.default_rng(5).normal(0, 1, (S, S)).astype(np.float32)
    rnd = ndimage.gaussian_filter(rnd, 0.6)
    lum = 1 + n1 * 0.075 + n2 * 0.05 + rnd * 0.018
    img = base[None, None, :] * lum[..., None]
    flecks = (np.random.default_rng(8).random((S, S)) > 0.9978).astype(np.float32)
    flecks = ndimage.gaussian_filter(flecks, 0.5) * 1.9
    img -= flecks[..., None] * np.array([50, 42, 30], np.float32)
    arr = np.dstack([np.clip(img, 0, 255), np.full((S, S), 255, np.float32)])
    save_webp(arr, 'paper.webp', quality=82)


# ---------------- stamp (top view) ----------------
def make_stamp():
    S = 512
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    cx = cy = S / 2
    X, Y = xx - cx, yy - cy
    R = np.hypot(X, Y)
    ang = np.arctan2(Y, X)
    lt = np.clip(np.cos(ang + 2.356) * 0.5 + 0.5, 0, 1)

    # base disc: dark bronze / rosewood with brass ring
    dark = np.array([50, 32, 22], np.float32)
    light = np.array([118, 82, 52], np.float32)
    col = dark + (light - dark) * lt[..., None]
    radial = 0.9 + 0.1 * np.cos(R * 0.6)
    col *= radial[..., None]
    ringm = np.exp(-((R - 240) / 5.0) ** 2)
    col = col * (1 - ringm[..., None] * 0.72) + np.array([196, 152, 84], np.float32)[None, None, :] * ringm[..., None] * 0.72
    # ink residue near rim
    st = fbm(S, S, 6, 4, 71, 0.55)
    stm = np.clip((st - 0.50) * 5, 0, 1) * np.clip((R - 150) / 50, 0, 1) * np.clip((230 - R) / 12, 0, 1)
    col = col * (1 - 0.6 * stm[..., None]) + np.array([136, 30, 24], np.float32)[None, None, :] * (0.6 * stm[..., None])
    alpha = np.clip((250 - R) * 1.2, 0, 1)
    img = np.dstack([np.clip(col, 0, 255), alpha * 255])

    # knob
    Rk = 166.0
    nx, ny = X / Rk, Y / Rk
    nz = np.sqrt(np.clip(1 - nx * nx * 0.85 - ny * ny * 0.85, 0.02, 1))
    diff = np.clip(nx * -0.45 + ny * -0.5 + nz * 0.78, 0, 1.25)
    grain = fbm(S, S, 5, 4, 33, 0.55)
    rings = 0.5 + 0.5 * np.sin(R * 0.17 + grain * 5.5 + np.sin(ang * 2) * 0.6)
    wd = np.array([72, 42, 22], np.float32)
    wl = np.array([168, 116, 68], np.float32)
    wc = wd + (wl - wd) * (rings[..., None] ** 1.25)
    wc *= (0.55 + 0.55 * diff[..., None])
    spec = np.exp(-(((X + 56) ** 2 + (Y + 62) ** 2) / (2 * 44 ** 2))) + 0.4 * np.exp(-(((X - 48) ** 2 + (Y - 40) ** 2) / (2 * 90 ** 2)))
    wc += spec[..., None] * np.array([255, 236, 200], np.float32) * 0.42
    edge = np.clip((Rk - R) / 9, 0, 1)
    wc *= (0.70 + 0.30 * edge)[..., None]

    ka = np.clip((Rk - R) * 1.5 + 0.5, 0, 1)
    col2 = img[..., :3] * (1 - ka[..., None]) + np.clip(wc, 0, 255) * ka[..., None]
    groove = np.exp(-((R - (Rk + 5)) / 6.0) ** 2)
    col2 *= (1 - 0.45 * groove[..., None])
    rimg = np.exp(-((R - (Rk - 3)) / 2.2) ** 2) * np.clip(np.cos(ang + 2.356), 0, 1)
    col2 += rimg[..., None] * np.array([255, 225, 180], np.float32) * 0.5

    out = np.dstack([np.clip(col2, 0, 255), alpha * 255])
    save_webp(out, 'stamp_top.webp', quality=90)


# ---------------- ink pad ----------------
def make_inkpad():
    S = 420
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    cx = cy = (S - 1) / 2
    X, Y = xx - cx, yy - cy
    R = np.hypot(X, Y)
    ang = np.arctan2(Y, X)

    # porcelain dish r <= 206
    dish = np.zeros((S, S, 3), np.float32) + np.array([214, 205, 186], np.float32)
    shade = 1.04 - 0.22 * (R / 206) ** 2
    dish *= shade[..., None]
    hl = np.exp(-(((X + 80) ** 2 + (Y + 86) ** 2) / (2 * 75 ** 2)))
    dish += hl[..., None] * np.array([34, 30, 22], np.float32)
    for rr, wd, op in [(196, 2.2, 0.5), (183, 1.1, 0.3)]:
        rm = np.exp(-((R - rr) / wd) ** 2) * op
        dish = dish * (1 - rm[..., None]) + np.array([62, 80, 120], np.float32)[None, None, :] * rm[..., None]

    # ink paste r <= 156
    Rt = 156
    f = fbm(S, S, 5, 4, 77, 0.58)
    swirl = 0.5 + 0.5 * np.sin(R * 0.11 + f * 7 + ang * 2.0)
    ink_d = np.array([112, 16, 18], np.float32)
    ink_l = np.array([190, 42, 34], np.float32)
    ink = ink_d + (ink_l - ink_d) * (swirl[..., None] ** 1.4) * 0.95
    ink *= (0.80 + 0.30 * f[..., None])
    inner_sh = np.clip((R - 132) / 24, 0, 1)
    ink *= (1 - 0.5 * (inner_sh ** 1.4))[..., None]
    gl = np.exp(-(((X + 42) ** 2 + (Y + 46) ** 2) / (2 * 32 ** 2))) + 0.35 * np.exp(-(((X - 50) ** 2 + (Y - 30) ** 2) / (2 * 55 ** 2)))
    ink += gl[..., None] * np.array([105, 48, 38], np.float32) * 0.8
    salt = (np.random.default_rng(12).random((S, S)) > 0.9972).astype(np.float32)
    salt = ndimage.gaussian_filter(salt, 0.7) * 2.2
    ink += salt[..., None] * np.array([70, 30, 25], np.float32)
    ai = np.clip((Rt - R) * 1.2, 0, 1)
    dish = dish * (1 - ai[..., None]) + np.clip(ink, 0, 255) * ai[..., None]
    wm = np.exp(-((R - Rt) / 2.5) ** 2)
    dish *= (1 - 0.35 * wm[..., None])

    alpha = np.clip((206 - R) * 1.2, 0, 1)
    out = np.dstack([np.clip(dish, 0, 255), alpha * 255])
    save_webp(out, 'inkpad.webp', quality=88)


# ---------------- ink erosion noise ----------------
def make_inknoise():
    S = 256
    f1 = fbm(S, S, 7, 4, 61, 0.58)
    f2 = fbm(S, S, 26, 3, 63, 0.6)
    rnd = np.random.default_rng(19).random((S, S)).astype(np.float32)
    t1 = np.quantile(f1, 0.80)
    t2 = np.quantile(f2, 0.84)
    holes = (f1 > t1).astype(np.float32)
    holes = np.maximum(holes, (f2 > t2).astype(np.float32))
    holes = np.maximum(holes, (rnd > 0.965).astype(np.float32))
    holes = ndimage.gaussian_filter(holes, 0.75)
    a = np.clip(holes * 1.35, 0, 1)
    grain = np.clip((f2 - 0.45) * 2.6, 0, 1) * 0.35 * np.clip((rnd - 0.25) * 2, 0, 1)
    a = np.clip(a + grain, 0, 1)
    arr = np.zeros((S, S, 4), np.float32)
    arr[..., :3] = 255
    arr[..., 3] = a * 255
    im = Image.fromarray(arr.astype(np.uint8), 'RGBA')
    path = os.path.join(OUT, 'inknoise.webp')
    im.save(path, 'WEBP', quality=88, method=6)
    print('inknoise', os.path.getsize(path), 'holes', float((a > 0.5).mean()))


# ---------------- home wallpaper ----------------
def make_wallpaper():
    W, H = 540, 1170
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    u = xx / (W - 1)
    v = yy / (H - 1)
    stops = [(0.0, (240, 226, 204)), (0.32, (232, 198, 161)), (0.6, (201, 136, 98)), (0.83, (128, 77, 56)), (1.0, (66, 38, 29))]
    img = np.zeros((H, W, 3), np.float32)
    for i in range(len(stops) - 1):
        p0, c0 = stops[i]
        p1, c1 = stops[i + 1]
        m = (v >= p0) & (v <= p1)
        t = np.clip((v - p0) / (p1 - p0), 0, 1)
        c = np.array(c0, np.float32)[None, None, :] * (1 - t[..., None]) + np.array(c1, np.float32)[None, None, :] * t[..., None]
        img[m] = c[m]
    img[v > 1.0] = np.array(stops[-1][1], np.float32)
    bloom = np.exp(-(((u - 0.2) ** 2) / 0.16 + ((v - 0.16) ** 2) / 0.09))
    img += bloom[..., None] * np.array([34, 26, 15], np.float32)
    rng = np.random.default_rng(7)
    for _ in range(9):
        bx = rng.uniform(0.12, 0.88)
        by = rng.uniform(0.1, 0.8)
        br = rng.uniform(0.035, 0.1)
        inten = rng.uniform(0.05, 0.15)
        dxp = (u - bx) * (W / H)
        d = np.hypot(dxp, v - by)
        blob = np.clip(1 - d / br, 0, 1) ** 2
        blob = ndimage.gaussian_filter(blob, 5)
        img += blob[..., None] * np.array([255, 224, 184], np.float32) * inten
    n = ndimage.gaussian_filter(np.random.default_rng(11).normal(0, 1, (H, W)).astype(np.float32), 0.6)
    img *= (1 + n[..., None] * 0.025)
    vig = 1 - 0.25 * (((u - 0.5) ** 2) * 1.2 + ((v - 0.45) ** 2) * 1.1)
    img *= vig[..., None]
    arr = np.dstack([np.clip(img, 0, 255), np.full((H, W), 255, np.float32)])
    save_webp(arr, 'wallpaper.webp', quality=80)


if __name__ == '__main__':
    import sys
    which = sys.argv[1:] or ['desk', 'paper', 'stamp', 'inkpad', 'inknoise', 'wallpaper']
    if 'desk' in which:
        make_desk()
    if 'paper' in which:
        make_paper()
    if 'stamp' in which:
        make_stamp()
    if 'inkpad' in which:
        make_inkpad()
    if 'inknoise' in which:
        make_inknoise()
    if 'wallpaper' in which:
        make_wallpaper()
