#!/usr/bin/env python3
"""Rigenera i suoni (44.1 kHz mono) in assets/sfx. Serve numpy e scipy."""
from pathlib import Path
import wave
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve

SR = 44100
OUT = Path(__file__).resolve().parent.parent / "assets" / "sfx"
rng = np.random.default_rng(13)


def t(sec): return np.arange(int(sec * SR)) / SR
def white(sec): return rng.standard_normal(int(sec * SR))
def filt(x, f, kind="lowpass", order=2): return sosfilt(butter(order, f, kind, fs=SR, output="sos"), x)
def env(sec, attack, decay): x = t(sec); return np.minimum(x / attack, 1) * np.exp(-x / decay)


def lfo(sec, cycles, phase=0.0):
    """Oscillazione 0..1 con un numero intero di cicli, cosi' il loop non salta."""
    return .5 + .5 * np.sin(2 * np.pi * (cycles * t(sec) / sec + phase))


def noise_loop(sec, lo, hi, slope=0.0):
    """Rumore filtrato periodico: inizio e fine combaciano."""
    n = int(sec * SR)
    f = np.fft.rfftfreq(n, 1 / SR)
    g = 1 / (1 + (lo / np.maximum(f, 1)) ** 4) / (1 + (f / hi) ** 4) * np.maximum(f, 20) ** -slope
    a = np.fft.irfft(np.fft.rfft(rng.standard_normal(n)) * g, n)
    return a / np.abs(a).max()


def reverb(x, sec=.6, wet=.25, tone=3500):
    ir = filt(white(sec), tone) * np.exp(-t(sec) / (sec / 5))
    tail = fftconvolve(x, ir / np.sqrt((ir ** 2).sum()))
    out = np.zeros(len(tail))
    out[:len(x)] += x
    return out + wet * tail


def put(dst, x, at):
    i = int(at * SR)
    idx = (np.arange(len(x)) + i) % len(dst)   # gira sul loop
    np.add.at(dst, idx, x)


def save(name, x, peak):
    x = x - x.mean()
    x = np.clip(x / np.abs(x).max() * peak, -1, 1)
    with wave.open(str(OUT / f"{name}.wav"), "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((x * 32767).astype("<i2").tobytes())
    print(name, round(len(x) / SR, 2))


def ambient():
    d = 32
    a = noise_loop(d, 30, 420, .5) * (.35 + .65 * lfo(d, 3) * lfo(d, 5, .3))      # vento a raffiche
    a += noise_loop(d, 1500, 6500) * .12 * lfo(d, 2, .6) ** 2                     # foglie
    a += noise_loop(d, 20, 70) * .5
    for k in range(70):                                                          # grilli
        at, f = rng.uniform(0, d), rng.choice([4100, 4450, 4800])
        chirp = np.sin(2 * np.pi * f * t(.09)) * np.sin(np.pi * t(.09) / .09) * (np.sin(2 * np.pi * 45 * t(.09)) > 0)
        for j in range(3):
            put(a, chirp * rng.uniform(.01, .035), at + j * .13)
    for at, f in ((7.0, 390), (7.55, 350), (23.0, 410), (23.6, 360)):             # gufo lontano
        x = t(.45)
        hoot = np.sin(2 * np.pi * f * x + .6 * np.sin(2 * np.pi * 6 * x)) * np.sin(np.pi * x / .45) ** 2
        put(a, reverb(hoot, 2.0, .9, 1200) * .09, at)
    save("ambient", a, .5)


def step(name, wood):
    sec = .32
    thump = np.sin(2 * np.pi * (95 if wood else 70) * t(sec)) * env(sec, .003, .045)
    if wood:
        x = thump + .5 * np.sin(2 * np.pi * 215 * t(sec)) * env(sec, .002, .03) + .6 * filt(white(sec), [300, 2500], "bandpass") * env(sec, .002, .025)
        x = reverb(x, .3, .3)
    else:
        x = .6 * thump + .5 * filt(white(sec), [500, 5000], "bandpass") * env(sec, .012, .05)
        for _ in range(45):                                                      # rametti e ghiaia
            c = filt(white(.012), 2000, "highpass") * env(.012, .0005, .002)
            put(x, c * rng.uniform(.1, .6), rng.uniform(0, .17))
    save(name, x, .8)


def click():
    x = filt(white(.09), [1800, 8000], "bandpass") * env(.09, .0003, .004)
    put(x, x[:1500] * .6, .035)
    save("click", x, .5)


def switch():
    sec = .28
    x = filt(white(sec), [700, 7000], "bandpass") * env(sec, .002, .07)
    x += .5 * np.sin(2 * np.pi * 1350 * t(sec)) * env(sec, .001, .025)
    x += .8 * np.sin(2 * np.pi * 110 * t(sec)) * env(sec, .002, .04)
    save("switch", x, .5)


def door():
    d = 1.4
    x = t(d)
    speed = 38 + 22 * np.sin(2 * np.pi * 1.3 * x) + 8 * filt(white(d), 8)
    saw = 2 * ((np.cumsum(speed) / SR * 9) % 1) - 1
    creak = (filt(saw, [500, 900], "bandpass") + .6 * filt(saw, [1400, 2100], "bandpass")) * np.minimum(x / .05, 1) * (x < .42)
    a = creak * .5 + filt(white(d), [200, 1200], "bandpass") * .25 * (x < .28)
    boom = np.sin(2 * np.pi * 58 * t(.7)) * env(.7, .002, .12) + filt(white(.7), 900) * env(.7, .001, .06) * 1.5
    put(a, boom * 2, .3)
    save("door", reverb(a, .7, .35), .8)


def knock():
    a = np.zeros(int(1.5 * SR))
    for at, v in ((.02, 1), (.42, .8), (.8, 1.1)):
        x = sum(np.sin(2 * np.pi * f * t(.35)) * env(.35, .001, dec) for f, dec in ((82, .07), (164, .045), (391, .02)))
        put(a, (x + filt(white(.35), 1800) * env(.35, .0005, .012) * 2) * v, at)
    save("knock", reverb(a, .8, .4, 2500), .85)


def gen():
    d = 3.0
    a = np.zeros(int(d * SR))
    for k in range(int(d * 26)):                                                 # scoppi del motore
        pop = (filt(white(.06), 700) * env(.06, .001, .012) + .8 * np.sin(2 * np.pi * 78 * t(.06)) * env(.06, .002, .02))
        put(a, pop * rng.uniform(.75, 1.1), k / 26 + rng.uniform(-.002, .002))
    a += .25 * np.sin(2 * np.pi * 52 * t(d)) + .12 * np.sin(2 * np.pi * 104 * t(d)) + .15 * noise_loop(d, 900, 4000)
    save("gen", a, .55)


def heart():
    a = np.zeros(int(1.1 * SR))
    for at, v, f in ((.03, 1, 56), (.3, .7, 68)):
        x = t(.3)
        put(a, v * np.sin(2 * np.pi * f * x * (1 - .5 * x)) * env(.3, .008, .06), at)
    save("heart", filt(a, 220), .9)


def scream():
    d = 1.8
    x = t(d)
    base = 620 + 420 * np.minimum(x / .12, 1) - 260 * (x / d) + 35 * np.sin(2 * np.pi * 11 * x) + 90 * filt(white(d), 40)
    a = 0
    for r in (1, 1.03, 1.47, 2.11):
        ph = np.cumsum(base * r) / SR
        a = a + (2 * (ph % 1) - 1)
    a = filt(a, [500, 5500], "bandpass") + .7 * filt(white(d), [1500, 8000], "bandpass") * (.5 + .5 * np.sin(2 * np.pi * 29 * x))
    a = np.tanh(a * 1.8) * np.minimum(x / .008, 1) * np.minimum((d - x) / .5, 1)
    a += 2 * np.sin(2 * np.pi * 45 * x) * env(d, .002, .25)                       # botta iniziale
    save("scream", reverb(a, .9, .3, 6000), .95)


def static():
    d = 3.0
    a = noise_loop(d, 300, 9000) * (.6 + .4 * lfo(d, 17) * lfo(d, 29, .2))
    a += .12 * np.sin(2 * np.pi * 50 * t(d)) + .05 * np.sin(2 * np.pi * 15600 * t(d))
    for _ in range(25):
        put(a, filt(white(.01), 3000, "highpass") * rng.uniform(.3, .9), rng.uniform(0, d))
    save("static", a, .25)


def whisper():
    d = 4.0
    a = np.zeros(int(d * SR))
    vowels = ((700, 1200), (400, 2200), (500, 900), (300, 2600), (600, 1700))
    for k in range(22):
        sec = rng.uniform(.1, .28)
        f1, f2 = vowels[rng.integers(len(vowels))]
        n = white(sec)
        v = filt(n, [f1 * .85, f1 * 1.15], "bandpass") + filt(n, [f2 * .9, f2 * 1.1], "bandpass")
        if k % 3 == 0:
            v = v + .25 * filt(n, 4500, "highpass")                              # sibilanti
        put(a, v * np.sin(np.pi * t(sec) / sec) ** 2 * rng.uniform(.4, 1), k * d / 22 + rng.uniform(0, .08))
    a += .05 * noise_loop(d, 100, 600)
    save("whisper", a, .6)


def breath():
    d = 1.5
    a = np.zeros(int(d * SR))
    for at, sec, lo, hi, v in ((0.0, .55, 700, 2600, .6), (.68, .75, 350, 1500, 1.0)):   # inspiro, espiro
        x = filt(white(sec), [lo, hi], "bandpass") * np.sin(np.pi * t(sec) / sec) ** 1.6
        put(a, x * v, at)
    save("breath", a, .45)


def ring():
    d = 1.6
    a = np.zeros(int(d * SR))
    x = t(.55)
    bell = sum(v * np.sin(2 * np.pi * f * x) for f, v in ((1180, 1.0), (1463, .7), (2950, .35)))
    bell *= np.where(np.sin(2 * np.pi * 22 * x) > 0, 1.0, .25) * np.minimum(1, (.55 - x) / .05)
    for at in (0.0, .75):   # drin drin
        put(a, bell, at)
    save("ring", a, .7)


if __name__ == "__main__":
    ambient(); step("step", False); step("step_wood", True); click(); switch()
    door(); knock(); gen(); heart(); scream(); static(); whisper(); breath(); ring()
