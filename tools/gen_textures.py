#!/usr/bin/env python3
"""Rigenera le texture PBR 2048x2048 (ripetibili) in assets/gen. Serve numpy, scipy, pillow."""
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

N = 2048
OUT = Path(__file__).resolve().parent.parent / "assets" / "gen"
rng = np.random.default_rng(7)
Y, X = np.mgrid[0:N, 0:N].astype(np.float32) / N


def noise(beta, sx=1.0, sy=1.0):
    """Rumore 1/f^beta periodico in [0,1]; sx/sy > 1 comprime la frequenza su quell'asse."""
    fy = np.fft.fftfreq(N)[:, None] * N * sy
    fx = np.fft.rfftfreq(N)[None, :] * N * sx
    f = np.sqrt(fx * fx + fy * fy)
    f[0, 0] = 1
    spec = np.fft.rfft2(rng.standard_normal((N, N))) * f ** -beta
    spec[0, 0] = 0
    a = np.fft.irfft2(spec, s=(N, N)).astype(np.float32)
    lo, hi = np.percentile(a[::4, ::4], [0.5, 99.5])
    return np.clip((a - lo) / (hi - lo), 0, 1)


def cells(count):
    """Voronoi periodico: distanza dal primo e dal secondo centro e id della cella."""
    from scipy.spatial import cKDTree
    pts = rng.random((count, 2))
    wx = (X + (noise(2.0) - .5) * .03) % 1
    wy = (Y + (noise(2.0) - .5) * .03) % 1
    d, i = cKDTree(pts, boxsize=1.0).query(np.stack([wx, wy], -1), k=2, workers=-1)
    d = d.astype(np.float32) * np.sqrt(count)
    return d[..., 0], d[..., 1], i[..., 0]


def ramp(t, *cols):
    pos = np.linspace(0, 1, len(cols))
    cols = np.array(cols, np.float32)
    return np.stack([np.interp(t, pos, cols[:, c]) for c in range(3)], -1).astype(np.float32)


def mix(a, b, m):
    m = np.clip(m, 0, 1)
    if np.ndim(a) == 3:
        m = m[..., None]
    return a * (1 - m) + np.asarray(b, np.float32) * m


def smooth(a, lo, hi):
    t = np.clip((a - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def img(a):
    return Image.fromarray(np.clip(a + .5, 0, 255).astype(np.uint8))


def save(name, color, height, rough, strength):
    img(color).save(OUT / f"{name}.jpg", quality=92)
    height = ndimage.gaussian_filter(height, 1.2, mode="wrap")
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * .5 * strength
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * .5 * strength
    nrm = np.stack([-dx, dy, np.ones_like(dx)], -1)   # convenzione OpenGL (Godot)
    nrm /= np.linalg.norm(nrm, axis=-1, keepdims=True)
    img((nrm * .5 + .5) * 255).save(OUT / f"{name}_n.png")
    img(np.clip(rough, 0, 1) * 255).save(OUT / f"{name}_r.jpg", quality=90)
    print(name)


def asphalt():
    big, grain = noise(1.8), noise(0.2)
    d1, d2, i = cells(9000)
    stone = rng.random(9000)[i].astype(np.float32)
    peb = smooth(d2 - d1, .05, .3) * (stone > .45)
    e1, e2, _ = cells(18)
    crack = (1 - smooth(e2 - e1, .004, .022)) * smooth(noise(1.6), .45, .6)
    c = ramp(big * .6 + grain * .4, (32, 33, 35), (58, 58, 60), (80, 79, 78))
    c = mix(c, ramp(stone, (50, 50, 52), (130, 125, 115)), peb * .65)
    c = mix(c, (12, 12, 13), crack)
    wet = smooth(noise(2.4), .62, .75)
    c *= (1 - wet * .3)[..., None]
    save("asphalt", c, peb * .6 + grain * .5 - crack * 2, .9 - wet * .65, 3)


def wood(name, boards, cols, grooves=True):
    bx = X * boards
    idx = np.floor(bx).astype(int) % boards
    tone = rng.random(boards)[idx].astype(np.float32)
    shift = rng.integers(0, N, boards)
    g = noise(1.4, 1, 14)
    g = g[(np.arange(N)[:, None] - shift[idx]) % N, np.arange(N)[None, :]]
    warp = noise(2.2, 1, 3)
    rings = .5 + .5 * np.sin((X * boards * 5 + warp * 7 + tone * 9) * 2 * np.pi)
    rings = rings ** 4
    fine = noise(.7, 1, 25)
    t = g * .5 + fine * .25 + tone * .25 - rings * .12
    c = ramp(np.clip(t, 0, 1), *cols)
    gap = 1 - smooth(np.minimum(bx % 1, 1 - bx % 1) * N / boards, 2, 9) if grooves else 0 * X
    nail = 0 * X
    if grooves:
        for b in range(boards):
            for y in (rng.random() * .1 + .04, rng.random() * .1 + .55):
                r = np.hypot(X - (b + .5) / boards, (Y - y + .5) % 1 - .5) * N
                nail = np.maximum(nail, 1 - smooth(r, 7, 10))
    c = mix(mix(c, (15, 9, 5), gap), (52, 44, 40), nail)
    save(name, c, g * 1.2 + fine * .8 - rings * .5 - gap * 6 + nail * 2, .72 + fine * .2 - nail * .3, 2.2)


def bark():
    wx = (noise(2.0, 1, 2) - .5) * .09
    ridge = noise(1.7, 1, 6)
    ridge = ridge[np.arange(N)[:, None], (np.arange(N)[None, :] + (wx * N).astype(int)) % N]
    fur = 1 - np.abs(np.sin((X + wx) * 2 * np.pi * 17 + noise(2.0, 1, 4) * 9))
    fur = smooth(fur, .55, 1.0)
    fine = noise(.8, 1, 3)
    h = ridge * 2 - fur * 1.6 + fine * .8
    c = ramp(np.clip(ridge * .6 + fine * .5 - fur * .5, 0, 1), (18, 12, 9), (58, 43, 32), (108, 90, 72), (135, 122, 105))
    moss = smooth(noise(2.1), .62, .82) * (1 - fur)
    c = mix(c, ramp(noise(.6), (25, 38, 14), (70, 88, 34)), moss * .7)
    save("bark", c, h, .85 + fine * .15, 6)


def ground():
    big, mid, grain = noise(2.0), noise(1.1), noise(.3)
    c = ramp(big * .5 + mid * .5, (22, 17, 10), (48, 39, 23), (70, 61, 36))
    c = mix(c, (38, 52, 22), smooth(noise(2.2), .55, .8) * .7)
    c *= (.75 + grain * .5)[..., None]
    h = mid * 2 + grain
    # aghi secchi, foglie e sassolini sparsi, ripetuti sui bordi
    lay = Image.new("RGBA", (N, N))
    d = ImageDraw.Draw(lay)
    tints = [(116, 90, 48), (92, 66, 34), (70, 56, 32), (130, 108, 68), (58, 70, 30), (84, 80, 74)]
    for k in range(9000):
        x, y, a = rng.random() * N, rng.random() * N, rng.random() * 2 * np.pi
        col = tuple(int(v * rng.uniform(.6, 1.1)) for v in tints[rng.integers(len(tints))]) + (255,)
        ln = rng.uniform(14, 55)
        ex, ey = np.cos(a) * ln, np.sin(a) * ln
        leaf = k % 9 == 0
        for ox in (-N, 0, N):
            for oy in (-N, 0, N):
                px, py = x + ox, y + oy
                if -60 < px < N + 60 and -60 < py < N + 60:
                    if leaf:
                        d.polygon([(px, py), (px + ex / 2 - ey * .28, py + ey / 2 + ex * .28), (px + ex, py + ey),
                                   (px + ex / 2 + ey * .28, py + ey / 2 - ex * .28)], fill=col)
                    else:
                        d.line([px, py, px + ex, py + ey], fill=col, width=int(rng.integers(2, 5)))
    lay = np.asarray(lay, np.float32)
    a = lay[..., 3] / 255
    c = mix(c, lay[..., :3] * (.8 + grain * .4)[..., None], a)
    h += ndimage.gaussian_filter(a, 1.5, mode="wrap") * 2
    save("ground", c, h, .92 - smooth(noise(2.3), .65, .8) * .35, 2.5)


def plaster():
    big, grain, drip = noise(2.0), noise(.6), noise(1.6, 9, 1)
    c = ramp(big * .7 + grain * .3, (160, 155, 142), (196, 192, 178), (214, 211, 199))
    c = mix(c, (112, 104, 84), smooth(drip, .55, .95) * smooth(noise(2.2), .4, .7) * .65)
    peel = smooth(noise(1.7), .72, .735)
    c = mix(c, ramp(grain, (88, 82, 74), (140, 132, 120)), peel)
    e1, e2, _ = cells(30)
    crack = (1 - smooth(e2 - e1, .003, .018)) * smooth(noise(1.8), .55, .7)
    c = mix(c, (55, 50, 44), crack)
    save("plaster", c, grain * 1.2 + big - peel * 3 - crack * 2, .88 + grain * .1, 2.5)


def rock():
    big, mid, grain = noise(2.0), noise(1.3), noise(.4)
    e1, e2, _ = cells(40)
    crack = (1 - smooth(e2 - e1, .005, .05)) * smooth(noise(1.5), .4, .65)
    c = ramp(big * .5 + mid * .35 + grain * .15, (42, 43, 40), (86, 86, 80), (140, 138, 128))
    c = mix(c, (50, 66, 30), smooth(noise(1.9), .68, .82) * .75)
    c = mix(c, (20, 20, 18), crack)
    save("rock", c, mid * 5 + grain - crack * 3, .84 + grain * .16, 3)


def rust():
    streak = noise(1.5, 7, 1)
    big, grain = noise(1.9), noise(.5)
    m = smooth(big * .65 + streak * .35, .4, .62)
    paint = ramp(noise(1.6), (72, 66, 60), (112, 104, 94))
    r = ramp(grain * .5 + noise(1.3) * .5, (42, 20, 10), (104, 50, 22), (158, 90, 42))
    c = mix(paint, r, m)
    save("rust", c, m * (grain * 2 + 1) + big * .5, .45 + m * .45, 2.5)


def shutter():
    n = 12
    t = (Y * n) % 1
    prof = np.abs(np.sin(np.clip(t / .82, 0, 1) * np.pi)) ** .5
    grain, big, drip = noise(.6), noise(1.9), noise(1.5, 8, 1)
    c = ramp(big * .6 + grain * .4, (38, 68, 48), (60, 98, 72), (84, 120, 92))
    c *= (.55 + prof * .5)[..., None]
    m = smooth(drip * .5 + noise(1.6) * .5, .6, .72)
    c = mix(c, ramp(grain, (60, 30, 14), (132, 72, 34)), m)
    save("shutter", c, prof * 14 + grain * .6 + m, .45 + m * .45, 1)


def tiles():
    cols, rows = 8, 4
    row = np.floor(Y * rows).astype(int)
    tx, ty = X * cols, (Y * rows) % 1
    i = (np.floor(tx).astype(int) % cols) + row * cols
    tone = rng.random(cols * rows)[i].astype(np.float32)
    u = tx % 1
    curve = np.sin(u * np.pi) ** .6
    seam = 1 - smooth(np.minimum(u, 1 - u), .01, .05)
    lip = smooth(ty, .9, .96)
    grain, big = noise(.6), noise(1.8)
    c = ramp(np.clip(tone * .5 + big * .35 + grain * .15, 0, 1), (90, 38, 24), (138, 62, 40), (172, 92, 62))
    c *= (.65 + curve * .4 - lip * .3)[..., None]
    c = mix(c, (30, 14, 10), seam * .8)
    c = mix(c, (68, 78, 42), smooth(noise(1.9), .66, .82) * .7)
    save("tiles", c, curve * 14 + ty * 14 * (1 - lip) + grain * 1.2, .7 + grain * .25, 1.2)


def paint():
    """Sporco chiaro neutro per i materiali a tinta unita (metallo, legno verniciato, plastica)."""
    big, grain, drip = noise(2.0), noise(.6), noise(1.5, 8, 1)
    v = 232 + (big - .5) * 40 + (grain - .5) * 30 - smooth(drip, .6, .95) * 45
    s = noise(.8, 1, 30)
    scr = smooth(s, .82, .9) * smooth(noise(1.8), .55, .7)
    v = np.clip(v + scr * 30, 0, 255)
    save("paint", np.stack([v, v, v], -1), grain + big - scr, .6 + (1 - big) * .3 + grain * .1, 1.5)


def cutout(name, draw):
    """Sagome con trasparenza: il colore sotto l'alpha viene esteso per evitare aloni."""
    lay = Image.new("RGBA", (N, N))
    draw(ImageDraw.Draw(lay))
    a = np.asarray(lay).copy()
    hole = a[..., 3] < 128
    idx = ndimage.distance_transform_edt(hole, return_distances=False, return_indices=True)
    a[..., :3] = a[..., :3][idx[0], idx[1]]
    Image.fromarray(a).save(OUT / f"{name}.png")
    print(name)


def shade(base, k):
    return tuple(int(min(255, v * k)) for v in base) + (255,)


def blade(d, x, y, length, lean, width, col):
    t = np.linspace(0, 1, 12)
    xs, ys = x + lean * t * t, y - length * t
    for k in range(11):
        d.line([xs[k], ys[k], xs[k + 1], ys[k + 1]], fill=shade(col, .55 + .65 * t[k]),
               width=max(1, int(width * (1 - t[k]) + 1)))


def grass(d):
    greens = [(52, 82, 28), (70, 96, 34), (42, 66, 26), (104, 98, 46), (84, 70, 38)]
    for _ in range(520):
        x = N / 2 + rng.normal() * N * .2
        blade(d, np.clip(x, 150, N - 150), N, rng.uniform(.3, .93) * N, rng.uniform(-240, 240),
              rng.uniform(7, 18), greens[rng.integers(len(greens))])


def needles(d):
    greens = [(22, 58, 34), (32, 74, 40), (18, 44, 30), (48, 82, 40)]
    for _ in range(520):
        h = rng.random() ** .8
        half = (.06 + .40 * np.sin(min(h, .92) * np.pi * .62)) * N
        x, y = N / 2 + rng.uniform(-1, 1) * half * .85, N * (.07 + .86 * h)
        side = 1 if x > N / 2 else -1
        ang = rng.uniform(.15, .9)
        ln = rng.uniform(100, 210)
        ex, ey = x + side * np.cos(ang) * ln, y + np.sin(ang) * ln * .65
        d.line([x, y, ex, ey], fill=(52, 36, 22, 255), width=6)
        col = greens[rng.integers(len(greens))]
        for s in np.linspace(0, 1, 16):
            px, py = x + (ex - x) * s, y + (ey - y) * s
            for q in (-1, 1):
                a = np.arctan2(ey - y, ex - x) + q * rng.uniform(.5, 1.0)
                nl = rng.uniform(28, 58)
                d.line([px, py, px + np.cos(a) * nl, py + np.sin(a) * nl], fill=shade(col, rng.uniform(.7, 1.4)), width=5)


def fence(d):
    step = N // 8
    for k in range(9):
        for off, col in ((0, (64, 72, 66)), (-5, (112, 122, 112))):
            d.line([k * step + off, 0, k * step + off, N], fill=col + (255,), width=18 if off == 0 else 5)
            d.line([0, k * step + off, N, k * step + off], fill=col + (255,), width=18 if off == 0 else 5)


def lattice(d):
    step = N // 4
    base = (124, 58, 42)
    def beam(p, w):
        d.line(p, fill=shade(base, .6), width=w)
        d.line(p, fill=shade(base, 1.0), width=int(w * .65))
        d.line(p, fill=shade(base, 1.3), width=int(w * .2))
    for r in range(4):
        for c in range(4):
            x, y = c * step, r * step
            k = rng.integers(4)
            if k != 1:
                beam([x, y + step, x + step, y], 38)
            if k != 0:
                beam([x, y, x + step, y + step], 38)
    for k in range(5):
        beam([k * step, 0, k * step, N], 60)
        beam([0, k * step, N, k * step], 60)


if __name__ == "__main__":
    asphalt()
    wood("planks", 6, [(40, 29, 21), (78, 61, 47), (110, 91, 73), (138, 120, 100)])
    bark(); ground(); plaster(); rock(); rust(); shutter(); tiles(); paint()
    for n, f in (("grass", grass), ("needles", needles), ("fence", fence), ("lattice", lattice)):
        cutout(n, f)
