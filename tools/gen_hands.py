#!/usr/bin/env python3
"""Modella mani e maniche in assets/models/hands. Serve numpy e scikit-image."""
from pathlib import Path
import numpy as np
from skimage.measure import marching_cubes

OUT = Path(__file__).resolve().parent.parent / "assets" / "models" / "hands"
STEP = .0025


def mesh(name, chains, blend=.008):
    """chains: liste di (x, y, z, raggio); ogni coppia e' un segmento arrotondato, fusi tra loro."""
    pts = np.array([p for c in chains for p in c])
    lo, hi = pts[:, :3].min(0) - .06, pts[:, :3].max(0) + .06
    axes = [np.arange(a, b, STEP) for a, b in zip(lo, hi)]
    P = np.stack(np.meshgrid(*axes, indexing="ij"), -1)
    dist = np.full(P.shape[:3], 1.0)
    for chain in chains:
        for a, b in zip(chain, chain[1:]):
            a, b = np.array(a), np.array(b)
            ab, ap = b[:3] - a[:3], P - a[:3]
            t = np.clip(ap @ ab / (ab @ ab), 0, 1)
            d = np.linalg.norm(ap - t[..., None] * ab, axis=-1) - (a[3] + (b[3] - a[3]) * t)
            h = np.clip(.5 + .5 * (d - dist) / blend, 0, 1)
            dist = d * (1 - h) + dist * h - blend * h * (1 - h)      # unione morbida
    v, f, n, _ = marching_cubes(dist, 0, spacing=(STEP,) * 3)
    v += lo
    with open(OUT / f"{name}.obj", "w") as out:
        out.writelines("v %.5f %.5f %.5f\n" % tuple(p) for p in v)
        out.writelines("vn %.4f %.4f %.4f\n" % tuple(p / (np.linalg.norm(p) or 1)) for p in n)
        # Godot vuole le facce in senso orario viste da fuori
        for tri in f:
            a, b, c = v[tri]
            if np.dot(np.cross(b - a, c - a), n[tri].mean(0)) < 0:
                tri = tri[::-1]
            out.write("f " + " ".join(f"{i + 1}//{i + 1}" for i in tri) + "\n")
    print(name, len(f), "triangoli")


def right_hand():
    """Pugno chiuso attorno a un cilindro di raggio 0.022 lungo l'asse Z (la torcia)."""
    chains, wrist = [], (.052, -.040, .075, .027)
    for i, z in enumerate((-.033, -.011, .012, .034)):
        r = (.0102, .0112, .0108, .0095)[i]
        ring = []
        for deg, rr, k in ((20, .037, 1.15), (-45, .035, 1.0), (-105, .034, .95), (-165, .033, .85)):
            a = np.radians(deg)
            ring.append((rr * np.cos(a), rr * np.sin(a), z, r * k))
        chains.append(ring)
        chains.append([wrist, (.043, -.012, z * .9 + .006, .015), ring[0]])
    chains.append([wrist, (.040, .006, .042, .016), (.022, .032, .012, .0125), (.004, .034, -.028, .0095)])
    chains.append([wrist, (.020, -.040, .048, .018), (.004, -.036, .022, .014)])
    chains.append([wrist, (.072, -.062, .125, .028)])
    return chains


def left_hand():
    """Mano aperta e rilassata, dita in avanti."""
    chains, wrist = [], (0, 0, .07, .028)
    for i, x in enumerate((-.033, -.011, .012, .033)):
        ln = (.82, .98, 1.0, .9)[i]          # mignolo a sinistra, indice a destra
        r = (.0088, .0102, .0105, .0103)[i]
        base = (x, .002, -.012, r * 1.2)
        chains.append([wrist, base, (x * 1.12, -.006, -.012 - .036 * ln, r),
                       (x * 1.18, -.022, -.012 - .062 * ln, r * .9), (x * 1.2, -.040, -.012 - .076 * ln, r * .82)])
    chains.append([wrist, (.038, -.010, .034, .017), (.058, -.022, .000, .0115), (.063, -.036, -.025, .0095)])
    chains.append([wrist, (-.006, -.004, .130, .029)])
    return chains


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    mesh("hand_r", right_hand(), .007)
    mesh("sleeve_r", [[(.064, -.054, .108, .034), (.10, -.10, .20, .042), (.19, -.20, .40, .056)]])
    mesh("hand_l", left_hand(), .009)
    mesh("sleeve_l", [[(-.003, -.003, .112, .035), (-.03, -.04, .22, .044), (-.12, -.13, .42, .058)]])
