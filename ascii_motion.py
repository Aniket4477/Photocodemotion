"""Living ASCII Portrait — terminal & browser runner (zero external dependencies)."""

from __future__ import annotations

import argparse
import math
import os
import shutil
import subprocess
import sys
import tempfile
import time
import webbrowser
from pathlib import Path

RAMP = " .:-=+*#%@"


def load_grayscale_pil(image_path: Path, max_dim: int = 360) -> tuple[int, int, list[float]]:
    from PIL import Image  # type: ignore

    with Image.open(image_path) as im:
        im = im.convert("L")
        scale = min(1.0, max_dim / max(im.width, im.height))
        w = max(16, int(round(im.width * scale)))
        h = max(16, int(round(im.height * scale)))
        im = im.resize((w, h), Image.Resampling.BILINEAR)
        pixels = [p / 255.0 for p in im.getdata()]
        return w, h, pixels


def load_grayscale_windows(image_path: Path, max_dim: int = 360) -> tuple[int, int, list[float]]:
    """Decode any image via built-in .NET System.Drawing on Windows."""
    with tempfile.NamedTemporaryFile(suffix=".bin", delete=False) as tmp:
        out_bin = Path(tmp.name)

    ps_script = f"""
Add-Type -AssemblyName System.Drawing
$src = [System.Drawing.Image]::FromFile('{str(image_path).replace("'", "''")}')
$scale = [Math]::Min(1.0, {max_dim} / [Math]::Max($src.Width, $src.Height))
$w = [Math]::Max(16, [int][Math]::Round($src.Width * $scale))
$h = [Math]::Max(16, [int][Math]::Round($src.Height * $scale))
$bmp = New-Object System.Drawing.Bitmap($w, $h)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBilinear
$g.DrawImage($src, 0, 0, $w, $h)
$g.Dispose()
$src.Dispose()

$rect = New-Object System.Drawing.Rectangle(0, 0, $w, $h)
$data = $bmp.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
$stride = $data.Stride
$bytes = New-Object byte[] ($stride * $h)
[System.Runtime.InteropServices.Marshal]::Copy($data.Scan0, $bytes, 0, $bytes.Length)
$bmp.UnlockBits($data)
$bmp.Dispose()

$out = New-Object byte[] (8 + $w * $h)
[BitConverter]::GetBytes([int]$w).CopyTo($out, 0)
[BitConverter]::GetBytes([int]$h).CopyTo($out, 4)
$k = 8
for ($y = 0; $y -lt $h; $y++) {{
    $rowStart = $y * $stride
    for ($x = 0; $x -lt $w; $x++) {{
        $p = $rowStart + $x * 3
        $b = $bytes[$p]
        $gr = $bytes[$p + 1]
        $r = $bytes[$p + 2]
        $lum = [int][Math]::Min(255, [Math]::Max(0, 0.299 * $r + 0.587 * $gr + 0.114 * $b))
        $out[$k] = [byte]$lum
        $k++
    }}
}}
[System.IO.File]::WriteAllBytes('{str(out_bin).replace("'", "''")}', $out)
"""
    try:
        res = subprocess.run(
            ["powershell", "-NoProfile", "-Command", ps_script],
            capture_output=True,
            text=True,
            check=False,
        )
        if res.returncode != 0:
            raise RuntimeError(res.stderr.strip() or "Failed to decode image with System.Drawing")
        raw = out_bin.read_bytes()
        w = int.from_bytes(raw[0:4], "little")
        h = int.from_bytes(raw[4:8], "little")
        pixels = [b / 255.0 for b in raw[8:]]
        return w, h, pixels
    finally:
        out_bin.unlink(missing_ok=True)


def load_image_luminance(image_path: Path) -> tuple[int, int, list[float], list[float]]:
    try:
        w, h, raw = load_grayscale_pil(image_path)
    except ImportError:
        if os.name != "nt":
            raise RuntimeError("Install Pillow (`pip install pillow`) to decode images on non-Windows OS.")
        w, h, raw = load_grayscale_windows(image_path)

    # Auto-level 2nd..99.5th percentile so shadows are rich without blowing out highlights
    hist = [0] * 256
    for v in raw:
        hist[min(255, max(0, round(v * 255)))] += 1

    total = w * h
    acc = 0
    low_bin = 0
    high_bin = 255
    for b in range(256):
        acc += hist[b]
        if acc < total * 0.02:
            low_bin = b
        if acc < total * 0.995:
            high_bin = b

    lo = low_bin / 255.0
    span = max(0.25, high_bin / 255.0 - lo)
    lum = [min(1.0, max(0.0, (v - lo) / span)) for v in raw]

    # Subtle high-pass detail boost
    edges = [0.0] * total
    for y in range(1, h - 1):
        row = y * w
        for x in range(1, w - 1):
            idx = row + x
            blur = 0.25 * (lum[idx - w] + lum[idx + w] + lum[idx - 1] + lum[idx + 1])
            edges[idx] = lum[idx] - blur

    return w, h, lum, edges


def sample_bilinear(lum: list[float], edges: list[float], w: int, h: int, nx: float, ny: float) -> float:
    fx = min(w - 1.001, max(0.0, nx * (w - 1)))
    fy = min(h - 1.001, max(0.0, ny * (h - 1)))
    x0 = int(fx)
    y0 = int(fy)
    tx = fx - x0
    ty = fy - y0
    i00 = y0 * w + x0
    i10 = i00 + 1
    i01 = i00 + w
    i11 = i01 + 1
    top = lum[i00] + (lum[i10] - lum[i00]) * tx
    bot = lum[i01] + (lum[i11] - lum[i01]) * tx
    return top + (bot - top) * ty + edges[i00] * 0.65


def cell_hash(c: int, r: int) -> float:
    s = math.sin(c * 127.1 + r * 311.7) * 43758.5453123
    return s - math.floor(s)


def render_frame(
    w: int,
    h: int,
    lum: list[float],
    edges: list[float],
    cols: int,
    rows: int,
    t: float,
    contrast: float,
    color: bool,
) -> str:
    ramp_max = len(RAMP) - 1
    img_aspect = w / h
    # Terminal cells are ~2x taller than wide
    view_aspect = cols / (rows * 2.0)
    scale_x = view_aspect / img_aspect if view_aspect < img_aspect else 1.0
    scale_y = img_aspect / view_aspect if view_aspect > img_aspect else 1.0

    breath = 1.0 + 0.016 * math.sin(t * 1.15)
    drift_x = 0.008 * math.sin(t * 0.72)
    drift_y = 0.006 * math.cos(t * 0.58)
    sweep_ax = math.cos(t * 0.45)
    sweep_ay = math.sin(t * 0.45)

    out_lines: list[str] = []
    for r in range(rows):
        vy = (r + 0.5) / rows
        dy_c = vy - 0.5
        chars: list[str] = []
        last_shade = -1

        for c in range(cols):
            vx = (c + 0.5) / cols
            dx_c = vx - 0.5
            radial = min(1.0, math.hypot(dx_c, dy_c) * 1.6)
            sway = 0.35 + 0.65 * radial

            wave_x = (
                math.sin(vy * 7.5 - t * 2.1 + vx * 2.4) * 0.0045
                + math.sin(vy * 14.0 + t * 3.1) * 0.0018
            ) * sway
            wave_y = (
                math.cos(vx * 6.5 - t * 1.7 + vy * 2.0) * 0.004
                + math.sin(vx * 13.0 - t * 2.6) * 0.0015
            ) * sway

            sx = 0.5 + (dx_c * scale_x) / breath + drift_x + wave_x
            sy = 0.5 + (dy_c * scale_y) / breath + drift_y + wave_y

            val = sample_bilinear(lum, edges, w, h, sx, sy)
            val = min(1.0, max(0.0, val))
            # Soft S-curve + gamma keeps skin tones sculptural (* # %) instead of flat @
            val = val ** 1.35
            if contrast != 1.0:
                k = contrast * 2.2
                lo_s = math.tanh(-0.5 * k)
                hi_s = math.tanh(0.5 * k)
                val = (math.tanh((val - 0.5) * k) - lo_s) / (hi_s - lo_s)

            val += math.sin((vx * sweep_ax + vy * sweep_ay) * 4.2 - t * 1.6) * 0.036
            val += math.sin(t * 4.4 + cell_hash(c, r) * math.tau) * 0.022
            val = min(1.0, max(0.0, val))

            shaped = val ** 1.08
            ch = RAMP[round(shaped * ramp_max)]

            if color and ch != " ":
                shade = round(shaped * 15)
                if shade != last_shade:
                    s_t = shade / 15.0
                    cr = int(95 + 160 * (s_t ** 0.85))
                    cg = int(105 + 150 * (s_t ** 0.85))
                    cb = int(130 + 125 * (s_t ** 0.8))
                    chars.append(f"\x1b[38;2;{cr};{cg};{cb}m{ch}")
                    last_shade = shade
                else:
                    chars.append(ch)
            else:
                chars.append(ch)

        out_lines.append("".join(chars))

    return "\n".join(out_lines)


def main() -> None:
    parser = argparse.ArgumentParser(description="Render a photo as living animated ASCII art.")
    parser.add_argument(
        "image",
        nargs="?",
        default=str(Path(__file__).with_name("photo.jpg")),
        help="Path to input image (defaults to photo.jpg)",
    )
    parser.add_argument("--contrast", type=float, default=1.15, help="Contrast multiplier (default: 1.15)")
    parser.add_argument("--fps", type=float, default=24.0, help="Animation FPS (default: 24)")
    parser.add_argument("--once", action="store_true", help="Print one frame and exit (useful for testing)")
    parser.add_argument("--web", action="store_true", help="Open the 60fps HTML5 canvas version in browser")
    args = parser.parse_args()

    if args.web:
        html_path = Path(__file__).with_name("index.html").resolve()
        webbrowser.open(html_path.as_uri())
        return

    image_path = Path(args.image).resolve()
    if not image_path.exists():
        print(f"Image not found: {image_path}", file=sys.stderr)
        sys.exit(1)

    if os.name == "nt":
        os.system("")  # Enable ANSI VT100 escape sequences on Windows console

    w, h, lum, edges = load_image_luminance(image_path)

    if args.once:
        term = shutil.get_terminal_size((120, 36))
        cols = max(60, min(140, term.columns))
        rows = max(20, min(42, term.lines - 1))
        print(render_frame(w, h, lum, edges, cols, rows, 0.0, args.contrast, color=False))
        return

    frame_dt = 1.0 / max(1.0, args.fps)
    start = time.perf_counter()

    # Switch to alternate screen buffer, hide cursor, set deep midnight background
    sys.stdout.write("\x1b[?1049h\x1b[?25l\x1b[48;2;4;5;14m\x1b[2J")
    sys.stdout.flush()

    try:
        while True:
            t0 = time.perf_counter()
            term = shutil.get_terminal_size((120, 36))
            cols = max(40, term.columns)
            rows = max(16, term.lines - 1)

            frame = render_frame(w, h, lum, edges, cols, rows, t0 - start, args.contrast, color=True)
            sys.stdout.write("\x1b[H\x1b[48;2;4;5;14m" + frame + "\x1b[0m")
            sys.stdout.flush()

            elapsed = time.perf_counter() - t0
            if elapsed < frame_dt:
                time.sleep(frame_dt - elapsed)
    except KeyboardInterrupt:
        pass
    finally:
        sys.stdout.write("\x1b[0m\x1b[?25h\x1b[?1049l")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
