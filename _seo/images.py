"""Makes the web versions of the photos, logo and 3D textures. Run after adding or changing an image:
     python _seo/images.py          (needs Pillow and numpy)
   Originals stay as they are; output goes to assets/img and next to each texture as .webp."""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
import numpy as np
from PIL import Image
A = Path(__file__).resolve().parent.parent / "assets"
(A / "img").mkdir(exist_ok=True)
def photo(f):
    im = Image.open(f).convert("RGB")
    for w in (640, 1080):
        r = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS) if im.width != w else im
        r.save(A / "img" / f"{f.stem}-{w}.webp", quality=76, method=6)
        r.save(A / "img" / f"{f.stem}-{w}.avif", quality=52)
def texture(f):
    # normal and roughness maps carry numbers, not colours, so they keep a higher quality
    Image.open(f).convert("RGB").save(f.with_suffix(".webp"), quality=72 if "_diff" in f.stem else 84, method=6)
def logo():
    im = Image.open(A / "logo.png").convert("RGBA")
    im.resize((112, round(112 * im.height / im.width)), Image.LANCZOS).save(A / "img/logo-112.webp", quality=90)
    for n, bg in ((48, None), (180, (20, 22, 24, 255))):
        c = Image.new("RGBA", (n, n), bg or (0, 0, 0, 0)); k = n if not bg else int(n * .74)
        l = im.copy(); l.thumbnail((k, k), Image.LANCZOS); c.alpha_composite(l, ((n - l.width) // 2, (n - l.height) // 2)); c.save(A / f"img/icon-{n}.png", optimize=True)
def sky():
    """Half-size sky for phones: decode Radiance RGBE, average 2x2, write it back run-length coded."""
    b = (A / "pbr/sky_1k.hdr").read_bytes(); i = b.index(b"\n\n") + 2; j = b.index(b"\n", i)
    _, h, _, w = b[i:j].split(); h, w = int(h), int(w); p = j + 1; out = np.zeros((h, 4, w), np.uint8)
    for y in range(h):
        assert b[p] == 2 and b[p + 1] == 2; p += 4
        for c in range(4):
            x = 0
            while x < w:
                n = b[p]; p += 1
                if n > 128: out[y, c, x:x + n - 128] = b[p]; p += 1; x += n - 128
                else: out[y, c, x:x + n] = np.frombuffer(b, np.uint8, n, p); p += n; x += n
    f = np.where(out[:, 3:] > 0, out[:, :3] * np.ldexp(1.0, out[:, 3:].astype(int) - 136), 0)
    f = (f[0::2, :, 0::2] + f[1::2, :, 0::2] + f[0::2, :, 1::2] + f[1::2, :, 1::2]) / 4
    m = f.max(1); e = np.frexp(m)[1]; s = np.where(m > 1e-32, np.ldexp(256.0, -e), 0)
    q = np.concatenate([np.clip(f * s[:, None], 0, 255), np.where(m > 1e-32, e + 128, 0)[:, None]], 1).astype(np.uint8)
    H, _, W = q.shape; o = bytearray(b"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y %d +X %d\n" % (H, W))
    for y in range(H):
        o += bytes((2, 2, W >> 8, W & 255))
        for c in range(4):
            r = q[y, c]; x = 0; lit = bytearray()
            def flush():
                nonlocal lit
                for k in range(0, len(lit), 128): o.append(len(lit[k:k + 128])); o.extend(lit[k:k + 128])
                lit = bytearray()
            while x < W:
                n = 1
                while x + n < W and n < 127 and r[x + n] == r[x]: n += 1
                if n >= 4: flush(); o.append(128 + n); o.append(int(r[x]))
                else: lit.extend(r[x:x + n].tobytes())
                x += n
            flush()
    (A / "pbr/sky_512.hdr").write_bytes(o)
with ThreadPoolExecutor(6) as ex:
    list(ex.map(texture, [f for f in (A / "pbr").glob("*.jpg")])); list(ex.map(photo, [A / f"job-{n}.jpg" for n in ("site", "crew", "tunnel")]))
logo(); sky(); print("images done")
