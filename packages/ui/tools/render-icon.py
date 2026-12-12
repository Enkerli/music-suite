#!/usr/bin/env python3
"""
SVG -> PNG for the suite's icons, without a browser or a Mac.

render-icon.swift does this on a Mac (AppKit reads any SVG). This is the
Linux and CI counterpart, for the small grammar make-icons.mjs writes: rect
(with rx), circle, line, polyline, and path with M/L/C/Q (absolute, plus a
relative l), fill and stroke, round caps, inherited from <g>. Text is not
drawn (it warns), so the chord dictionary's icon still wants the Swift tool.

Needs Pillow. Draws at 4x and scales down, for smooth edges.

  python3 packages/ui/tools/render-icon.py packages/ui/icons/gloriarp.svg out.png 1024
"""
import math
import re
import sys
import xml.etree.ElementTree as ET

from PIL import Image, ImageDraw

SS = 4  # supersampling


def num_list(s):
    return [float(v) for v in re.findall(r"-?\d+(?:\.\d+)?", s or "")]


def path_points(d, steps=48):
    """Sub-paths of a path's d, as lists of points (curves sampled)."""
    toks = re.findall(r"[MLCQlmc]|-?\d+(?:\.\d+)?", d)
    out, cur, i, cmd, pos = [], [], 0, None, (0.0, 0.0)
    while i < len(toks):
        t = toks[i]
        if re.match(r"[A-Za-z]", t):
            cmd = t
            i += 1
            continue
        if cmd in ("M", "m"):
            x, y = float(toks[i]), float(toks[i + 1])
            i += 2
            if cmd == "m":
                x, y = pos[0] + x, pos[1] + y
            if cur:
                out.append(cur)
            cur, pos = [(x, y)], (x, y)
            cmd = "L" if cmd == "M" else "l"
        elif cmd in ("L", "l"):
            x, y = float(toks[i]), float(toks[i + 1])
            i += 2
            if cmd == "l":
                x, y = pos[0] + x, pos[1] + y
            cur.append((x, y))
            pos = (x, y)
        elif cmd == "C":
            x1, y1, x2, y2, x, y = (float(v) for v in toks[i:i + 6])
            i += 6
            x0, y0 = pos
            for k in range(1, steps + 1):
                u = k / steps
                a, b, c, e = (1 - u) ** 3, 3 * u * (1 - u) ** 2, 3 * u * u * (1 - u), u ** 3
                cur.append((a * x0 + b * x1 + c * x2 + e * x, a * y0 + b * y1 + c * y2 + e * y))
            pos = (x, y)
        elif cmd == "Q":
            x1, y1, x, y = (float(v) for v in toks[i:i + 4])
            i += 4
            x0, y0 = pos
            for k in range(1, steps + 1):
                u = k / steps
                cur.append(((1 - u) ** 2 * x0 + 2 * u * (1 - u) * x1 + u * u * x,
                            (1 - u) ** 2 * y0 + 2 * u * (1 - u) * y1 + u * u * y))
            pos = (x, y)
        else:
            raise SystemExit(f"render-icon.py: path command {cmd!r} isn't supported")
    if cur:
        out.append(cur)
    return out


def stroke_line(draw, pts, color, width, scale):
    w = max(1, round(width * scale))
    sp = [(x * scale, y * scale) for x, y in pts]
    if len(sp) > 1:
        draw.line(sp, fill=color, width=w)
    r = w / 2  # round caps and joins
    for x, y in sp:
        draw.ellipse([x - r, y - r, x + r, y + r], fill=color)


def render(svg_path, png_path, size):
    root = ET.parse(svg_path).getroot()
    vb = num_list(root.get("viewBox")) or [0, 0, 1024, 1024]
    big = size * SS
    scale = big / vb[2]
    img = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    def walk(el, inherited):
        style = dict(inherited)
        for k in ("fill", "stroke", "stroke-width"):
            if el.get(k) is not None:
                style[k] = el.get(k)
        tag = el.tag.split("}")[-1]
        fill = style.get("fill")
        fill = None if fill in (None, "none") else fill
        stroke = style.get("stroke")
        stroke = None if stroke in (None, "none") else stroke
        sw = float(style.get("stroke-width", 0) or 0)
        if el.get("transform"):
            m = re.match(r"translate\(([-\d.]+)[ ,]+([-\d.]+)\)", el.get("transform"))
            if not m:
                raise SystemExit("render-icon.py: only translate() transforms are supported")
            dx, dy = float(m.group(1)), float(m.group(2))
        else:
            dx = dy = 0.0
        if tag == "rect":
            x, y, w, h = (float(el.get(k, 0)) for k in ("x", "y", "width", "height"))
            x, y = x + dx, y + dy
            rx = float(el.get("rx", 0))
            if stroke and sw:
                o = sw / 2
                outer = [(x - o) * scale, (y - o) * scale, (x + w + o) * scale, (y + h + o) * scale]
                inner = [(x + o) * scale, (y + o) * scale, (x + w - o) * scale, (y + h - o) * scale]
                if fill:
                    draw.rounded_rectangle(outer, radius=(rx + o) * scale, fill=stroke)
                    draw.rounded_rectangle(inner, radius=max(0, rx - o) * scale, fill=fill)
                else:
                    # a ring: stroke color through (outer minus inner)
                    mask = Image.new("L", img.size, 0)
                    md = ImageDraw.Draw(mask)
                    md.rounded_rectangle(outer, radius=(rx + o) * scale, fill=255)
                    md.rounded_rectangle(inner, radius=max(0, rx - o) * scale, fill=0)
                    img.paste(Image.new("RGBA", img.size, stroke), (0, 0), mask)
            elif fill:
                draw.rounded_rectangle([x * scale, y * scale, (x + w) * scale, (y + h) * scale], radius=rx * scale, fill=fill)
        elif tag == "circle":
            cx, cy, r = (float(el.get(k, 0)) for k in ("cx", "cy", "r"))
            cx, cy = cx + dx, cy + dy
            if stroke and sw:
                R = (r + sw / 2) * scale
                draw.ellipse([cx * scale - R, cy * scale - R, cx * scale + R, cy * scale + R], fill=stroke)
                rin = (r - sw / 2) * scale
                if fill and rin > 0:
                    draw.ellipse([cx * scale - rin, cy * scale - rin, cx * scale + rin, cy * scale + rin], fill=fill)
            elif fill:
                R = r * scale
                draw.ellipse([cx * scale - R, cy * scale - R, cx * scale + R, cy * scale + R], fill=fill)
        elif tag == "line":
            pts = [(float(el.get("x1")) + dx, float(el.get("y1")) + dy), (float(el.get("x2")) + dx, float(el.get("y2")) + dy)]
            if stroke:
                stroke_line(draw, pts, stroke, sw, scale)
        elif tag in ("polyline", "polygon"):
            v = num_list(el.get("points"))
            pts = [(v[k] + dx, v[k + 1] + dy) for k in range(0, len(v), 2)]
            if tag == "polygon" and fill:
                draw.polygon([(x * scale, y * scale) for x, y in pts], fill=fill)
            if stroke:
                stroke_line(draw, pts + ([pts[0]] if tag == "polygon" else []), stroke, sw, scale)
        elif tag == "path":
            for pts in path_points(el.get("d")):
                pts = [(x + dx, y + dy) for x, y in pts]
                if fill:
                    draw.polygon([(x * scale, y * scale) for x, y in pts], fill=fill)
                if stroke:
                    stroke_line(draw, pts, stroke, sw, scale)
        elif tag == "text":
            print(f"render-icon.py: skipping <text> in {svg_path} (use render-icon.swift)", file=sys.stderr)
            return
        for child in el:
            walk(child, style)

    walk(root, {})
    img = img.resize((size, size), Image.LANCZOS)
    img.save(png_path)
    print(f"wrote {png_path} ({size}x{size})")


if __name__ == "__main__":
    if len(sys.argv) < 3:
        raise SystemExit("usage: render-icon.py <icon.svg> <out.png> [size]")
    render(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 1024)
