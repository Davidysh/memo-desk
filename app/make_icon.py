"""用标准库生成托盘 PNG 与 exe 用 ICO，不依赖 Pillow。
图案沿用页面的纸感设计：米色纸 + 左侧朱批竖线 + 墨色行线 + 一枚朱印点。"""
import os
import struct
import zlib

PAPER = (236, 234, 228, 255)
INK = (28, 39, 51, 255)
RULE = (196, 194, 186, 255)
VERM = (166, 58, 44, 255)
WHITE = (255, 255, 255, 0)


def png_bytes(w, h, pixels):
    raw = b''.join(b'\x00' + bytes(c for px in row for c in px) for row in pixels)

    def chunk(tag, data):
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xffffffff)

    return (b'\x89PNG\r\n\x1a\n'
            + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 6, 0, 0, 0))
            + chunk(b'IDAT', zlib.compress(raw, 9))
            + chunk(b'IEND', b''))


def draw(size):
    s = size
    rows = [[WHITE for _ in range(s)] for _ in range(s)]
    m = max(1, round(s * 0.09))          # 页边距
    # 纸面
    for y in range(m, s - m):
        for x in range(m, s - m):
            rows[y][x] = PAPER
    # 细边框
    for x in range(m, s - m):
        rows[m][x] = RULE
        rows[s - m - 1][x] = RULE
    for y in range(m, s - m):
        rows[y][m] = RULE
        rows[y][s - m - 1] = RULE
    # 左侧朱批竖线
    vx = m + max(1, round(s * 0.10))
    vw = max(1, round(s * 0.055))
    for y in range(m + max(1, round(s * 0.10)), s - m - max(1, round(s * 0.10))):
        for x in range(vx, min(vx + vw, s - m - 1)):
            rows[y][x] = VERM
    # 墨色行线
    lx = vx + vw + max(1, round(s * 0.09))
    line_h = max(1, round(s * 0.045))
    gap = max(2, round(s * 0.115))
    for i in range(4):
        ly = m + max(1, round(s * 0.16)) + i * gap
        end = s - m - max(1, round(s * 0.14))
        if i == 3:
            end = min(end, lx + round(s * 0.34))
        for y in range(ly, min(ly + line_h, s - m - 1)):
            for x in range(lx, end):
                rows[y][x] = INK if i < 2 else RULE
    # 右下朱印点
    cx, cy = s - m - max(2, round(s * 0.16)), s - m - max(2, round(s * 0.16))
    r = max(1, round(s * 0.075))
    for y in range(cy - r, cy + r + 1):
        for x in range(cx - r, cx + r + 1):
            if 0 <= y < s and 0 <= x < s and (x - cx) ** 2 + (y - cy) ** 2 <= r * r:
                rows[y][x] = VERM
    return rows


def ico_bytes(png, size):
    entry = struct.pack('<BBBBHHII', size % 256, size % 256, 0, 0, 1, 32, len(png), 22)
    return struct.pack('<HHH', 0, 1, 1) + entry + png


def main():
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'assets')
    os.makedirs(out, exist_ok=True)
    small = png_bytes(32, 32, draw(32))
    big = png_bytes(256, 256, draw(256))
    with open(os.path.join(out, 'icon.png'), 'wb') as f:
        f.write(small)
    with open(os.path.join(out, 'icon.ico'), 'wb') as f:
        f.write(ico_bytes(big, 256))
    print('icon.png  %d bytes' % len(small))
    print('icon.ico  %d bytes' % len(big))


if __name__ == '__main__':
    main()
