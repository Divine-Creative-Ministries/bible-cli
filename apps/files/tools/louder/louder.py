'''Makes the recordings louder, without the voice breaking up. See README.md.

python louder.py FROM TO            every .mp3 in FROM, written to TO
python louder.py FROM TO John       only the ones with that in their name'''
import json, os, subprocess, sys
from multiprocessing import Pool
import numpy as np
from scipy.ndimage import minimum_filter1d, uniform_filter1d
from scipy.signal import butter, lfilter, oaconvolve, resample_poly, sosfilt

SR = 44100
TARGET = -11.5   # LUFS before it's saved. LAME takes half a dB off when it saves, so they come out at -12
CEILING = -1.2   # dB, and saving as an MP3 puts about one back on a few peaks


def read(path):
    out = subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-i', path, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], stdout=subprocess.PIPE, check=True).stdout
    return np.frombuffer(out, np.float32)


def weighting():
    'how an ear hears it, ITU-R BS.1770'
    f, g, q = 1681.974450955533, 3.999843853973347, 0.7071752369554196
    k = np.tan(np.pi * f / SR); h = 10 ** (g / 20); b = h ** 0.4996667741545416; a = 1 + k / q + k * k
    one = [(h + b * k / q + k * k) / a, 2 * (k * k - h) / a, (h - b * k / q + k * k) / a, 1, 2 * (k * k - 1) / a, (1 - k / q + k * k) / a]
    f, q = 38.13547087602444, 0.5003270373238773
    k = np.tan(np.pi * f / SR); a = 1 + k / q + k * k
    return np.array([one, [1, -2, 1, 1, 2 * (k * k - 1) / a, (1 - k / q + k * k) / a]])


EAR = weighting()


def loudness(x):
    'LUFS, over the whole of it, leaving out the silences'
    y = np.r_[0, np.cumsum(sosfilt(EAR, x.astype(np.float64)) ** 2)]
    n = int(.4 * SR); i = np.arange(0, max(1, len(x) - n + 1), int(.1 * SR))
    p = (y[np.minimum(i + n, len(x))] - y[i]) / n
    level = lambda v: -0.691 + 10 * np.log10(v + 1e-20)
    p = p[level(p) > -70]
    return float(level(p[level(p) > level(p.mean()) - 10].mean())) if len(p) else -70.


def shelf(x, f, db, high):
    a = 10 ** (db / 40); w = 2 * np.pi * f / SR; c = np.cos(w); q = np.sqrt(2 * a) * np.sin(w); s = 1 if high else -1
    b = np.array([a * ((a + 1) + s * (a - 1) * c + q), -s * 2 * a * ((a - 1) + s * (a + 1) * c), a * ((a + 1) + s * (a - 1) * c - q)])
    d = np.array([(a + 1) - s * (a - 1) * c + q, s * 2 * ((a - 1) - s * (a + 1) * c), (a + 1) - s * (a - 1) * c - q])
    return lfilter(b / d[0], d / d[0], x)


def tone(x):
    "a little less of the low end, which takes up the room and a phone can't play, and a little more of the consonants"
    return shelf(shelf(sosfilt(butter(2, 60, 'high', fs=SR, output='sos'), x), 200, -3, False), 2200, 2, True)


def turn(x):
    "turns the phases of the low end. A voice's peaks are lopsided, and this evens them out. It can't be heard"
    t = np.tan(np.pi * 220 / SR); c = (t - 1) / (t + 1)
    for _ in range(8): x = lfilter([c, 1], [1, c], x)
    return x


def even(x, at=-20, ratio=1.8, knee=8):
    'loud words come a little closer to quiet ones'
    n = int(.06 * SR)
    over = 10 * np.log10(np.maximum(uniform_filter1d(uniform_filter1d(x * x, n), n), 1e-14)) - at
    over = np.where(over <= -knee / 2, 0, np.where(over >= knee / 2, over, (over + knee / 2) ** 2 / (2 * knee)))
    return x * 10 ** (-over * (1 - 1 / ratio) / 20)


def hold(x, top, ms):
    "no peak goes over the top. It looks ahead, so it's turned down before the peak comes, and never sharply"
    n = int(SR * ms / 1000) | 1
    fine = np.abs(resample_poly(x, 4, 1))[:len(x) * 4].reshape(-1, 4).max(1)   # a peak can be between two samples
    gain = np.minimum(1, top / np.maximum(np.maximum(fine, np.r_[fine[1:], 0]), 1e-9))
    w = np.hanning(n + 2)[1:-1]
    return x * oaconvolve(np.pad(minimum_filter1d(gain, n), n // 2, mode='edge'), w / w.sum(), 'valid')


def press(x, up):
    'most of it slowly, the rest quickly'
    top = 10 ** (CEILING / 20)
    return hold(hold(x * 10 ** (up / 20), top * 10 ** (1.8 / 20), 45), top, 4)


def louder(x):
    y = turn(tone(x.astype(np.float64)))
    y = even(y * 10 ** ((-20 - loudness(y)) / 20))
    # how far up, worked out on a minute from all over it
    n = 10 * SR
    some = y if len(y) < 8 * n else np.concatenate([y[i:i + n] for i in np.linspace(n // 2, len(y) - n, 6).astype(int)])
    up = TARGET - loudness(some)
    for _ in range(6):
        off = TARGET - loudness(press(some, up))
        if abs(off) < .05: break
        up += off * 1.15
    z = press(y, up)
    off = TARGET - loudness(z)
    return press(y, up + off * 1.4) if abs(off) > .15 else z


def pace(x, ms=5):
    n = int(SR * ms / 1000)
    return np.log(np.sqrt(np.maximum(uniform_filter1d(uniform_filter1d(x.astype(np.float64) ** 2, n), n), 1e-14))[::44] + 1e-4)


def moved(a, b):
    'by how many thousandths of a second the words moved'
    m = min(len(a), len(b)); a, b = pace(a[:m]), pace(b[:m])
    return max(range(-40, 41), key=lambda k: np.corrcoef(a[50:-50], np.roll(b, -k)[50:-50])[0, 1])


def one(job):
    here, there = job
    x = read(here); z = louder(x)
    # one even rate all through, so a player lands on the right second when it jumps
    rate = '96k' if '/KJV_' in here else '112k'
    subprocess.run(['ffmpeg', '-nostdin', '-y', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', 'pipe:0', '-i', here, '-map', '0:a', '-map_metadata', '1', '-c:a', 'libmp3lame', '-b:a', rate, '-id3v2_version', '3', '-f', 'mp3', there + '.part'], input=z.astype(np.float32).tobytes(), check=True)
    os.replace(there + '.part', there)
    b = read(there)
    return {'name': os.path.basename(here), 'was': round(loudness(x), 2), 'is': round(loudness(b), 2), 'top': round(float(20 * np.log10(np.abs(b).max())), 2), 'over': int((np.abs(b) > 1).sum()), 'moved': int(moved(x, b)), 'longer': len(b) - len(x), 'seconds': round(len(x) / SR, 1)}


if __name__ == '__main__':
    src, out = sys.argv[1:3]
    os.makedirs(out, exist_ok=True)
    names = sorted(f for f in os.listdir(src) if f.endswith('.mp3') and (len(sys.argv) < 4 or sys.argv[3] in f))
    jobs = [(f'{src}/{f}', f'{out}/{f}') for f in names if not os.path.exists(f'{out}/{f}')]
    with Pool(int(os.environ.get('AT_ONCE', os.cpu_count() - 2))) as pool, open(f'{out}/log.jsonl', 'a') as log:
        for i, r in enumerate(pool.imap_unordered(one, jobs), 1):
            print(json.dumps(r), file=log, flush=True)
            if i % 50 == 0 or i == len(jobs): print(i, 'of', len(jobs), flush=True)
