import math
import os
import struct
import zlib


def write_png(path: str, width: int, height: int, rgba_bytes: bytes) -> None:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return (
            struct.pack("!I", len(data))
            + tag
            + data
            + struct.pack("!I", zlib.crc32(tag + data) & 0xFFFFFFFF)
        )

    raw = bytearray()
    stride = width * 4
    for y in range(height):
        raw.append(0)
        raw.extend(rgba_bytes[y * stride : (y + 1) * stride])

    ihdr = struct.pack("!IIBBBBB", width, height, 8, 6, 0, 0, 0)
    compressed = zlib.compress(bytes(raw), level=9)
    png = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", compressed)
        + chunk(b"IEND", b"")
    )
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(png)


def rounded_rect_sdf(px: float, py: float, cx: float, cy: float, hw: float, hh: float, r: float) -> float:
    dx = abs(px - cx) - (hw - r)
    dy = abs(py - cy) - (hh - r)
    ox = max(dx, 0.0)
    oy = max(dy, 0.0)
    return math.hypot(ox, oy) + min(max(dx, dy), 0.0) - r


def segment_dist(px: float, py: float, ax: float, ay: float, bx: float, by: float) -> float:
    vx, vy = bx - ax, by - ay
    wx, wy = px - ax, py - ay
    len_sq = vx * vx + vy * vy
    t = max(0.0, min(1.0, (wx * vx + wy * vy) / len_sq)) if len_sq > 0 else 0.0
    cx = ax + t * vx
    cy = ay + t * vy
    return math.hypot(px - cx, py - cy)


def clamp01(x: float) -> float:
    return max(0.0, min(1.0, x))


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def main() -> None:
    size = 512
    buf = bytearray(size * size * 4)

    for y in range(size):
        for x in range(size):
            px = x + 0.5
            py = y + 0.5

            # Outer rounded square background (inset slightly for clean anti-aliased edge)
            bg_d = rounded_rect_sdf(px, py, 256.0, 256.0, 224.0, 224.0, 96.0)
            bg_alpha = clamp01(0.5 - bg_d)
            if bg_alpha <= 0.0:
                continue

            # Diagonal violet/indigo gradient
            t = clamp01((px * 0.65 + py * 0.35) / 512.0)
            r = lerp(95.0, 132.0, t)
            g = lerp(61.0, 94.0, t)
            b = lerp(196.0, 247.0, t)

            # Subtle inner highlight ring
            ring_alpha = clamp01(1.0 - abs(bg_d + 6.0) / 3.0) * 0.18
            r = lerp(r, 255.0, ring_alpha)
            g = lerp(g, 255.0, ring_alpha)
            b = lerp(b, 255.0, ring_alpha)

            # White download arrow (stem + chevron + base tray)
            d_stem = segment_dist(px, py, 256.0, 128.0, 256.0, 286.0) - 22.0
            d_left = segment_dist(px, py, 178.0, 224.0, 256.0, 302.0) - 22.0
            d_right = segment_dist(px, py, 334.0, 224.0, 256.0, 302.0) - 22.0
            d_tray = segment_dist(px, py, 148.0, 366.0, 364.0, 366.0) - 20.0
            d_tray_l = segment_dist(px, py, 148.0, 336.0, 148.0, 366.0) - 20.0
            d_tray_r = segment_dist(px, py, 364.0, 336.0, 364.0, 366.0) - 20.0

            glyph_d = min(d_stem, d_left, d_right, d_tray, d_tray_l, d_tray_r)
            glyph_alpha = clamp01(0.5 - glyph_d)

            r = lerp(r, 255.0, glyph_alpha)
            g = lerp(g, 255.0, glyph_alpha)
            b = lerp(b, 255.0, glyph_alpha)

            idx = (y * size + x) * 4
            buf[idx] = int(round(r))
            buf[idx + 1] = int(round(g))
            buf[idx + 2] = int(round(b))
            buf[idx + 3] = int(round(bg_alpha * 255.0))

    out_path = os.path.join(os.path.dirname(__file__), "..", "assets", "app-icon.png")
    write_png(out_path, size, size, bytes(buf))
    print(f"Generated {out_path}")


if __name__ == "__main__":
    main()
