"""NJ-QA tray icon set (Lens Warden, simplified for the notification area). Writes tray.ico, tray-need.ico, tray-otp.ico, the per-size PNGs
and tray-preview.png (the icons on light and dark taskbars, enlarged).
Run: PYTHONUTF8=1 uv run --no-project --with resvg-py --with pillow python build_tray.py
Design: the tray sits on a light OR a dark taskbar, so the icon carries its own ground: a night-glass tile with a champagne hairline (reads on dark),
deep navy body (reads on light), and a bigger, rounder eye than the app icon (the app icon's 2:1 almond is 7 px tall at 16 px).
Frames: 16 20 24 28 32 40 48 (100 to 300 % DPI), each rendered natively by resvg at its own size, with its own stroke weights.
State overlays are baked in (crisp, no GDI drawing): idle / need (a lens-teal dot, a question waits) / otp (the orange dot, a code waits)."""
import pathlib, sys
HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent.parent / "tools"))
from ico_hd import render, write_ico
from PIL import Image, ImageDraw

SIZES = [16, 20, 24, 28, 32, 40, 48]
NAVY_A, NAVY_B = "#2B4577", "#070D1F"
GOLD = ("#FFF3CF", "#EBC87C", "#B98A3E", "#7A5421")
BADGE = {"need": "#60BACD", "otp": "#FF7A18"}   # lens teal (palette brand-a, dark) / the orange the launcher always used

def svg(px, badge=None):
    u = 64 / px                                    # one device pixel in grid units
    hair = max(2.2, 1.0 * u)                       # champagne hairline on the tile: 1 device px
    lid = max(3.2, 1.1 * u)                        # gold bezel of the eye
    s = 20.2                                       # almond sagitta (the app icon's is 15: rounder here, it reads at 16 px)
    r = (26 ** 2 + s ** 2) / (2 * s)               # chord 52
    iris, pupil = 14.2, 8.8
    glint = f'<circle cx="28.6" cy="27.6" r="{2.6 if px >= 24 else 2.2}" fill="#fff" fill-opacity=".95"/>' if px >= 20 else ""
    d = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="{px}" height="{px}"><defs>'
         f'<linearGradient id="tn" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{NAVY_A}"/><stop offset="1" stop-color="{NAVY_B}"/></linearGradient>'
         f'<linearGradient id="gold" x1="0" y1="0" x2="1" y2="1">' + "".join(f'<stop offset="{o}" stop-color="{c}"/>' for o, c in zip((0, .3, .65, 1), GOLD)) + '</linearGradient>'
         f'<radialGradient id="pearl" cx=".4" cy=".3" r=".85"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".6" stop-color="#F1ECE2"/><stop offset="1" stop-color="#C9C1B3"/></radialGradient>'
         f'<radialGradient id="glass" cx=".38" cy=".3" r=".62"><stop offset="0" stop-color="#1F6676"/><stop offset=".6" stop-color="#0A2430"/><stop offset="1" stop-color="#02060C"/></radialGradient>'
         f'<clipPath id="lens"><path d="M6 32A{r:.2f} {r:.2f} 0 0 1 58 32A{r:.2f} {r:.2f} 0 0 1 6 32Z"/></clipPath></defs>'
         f'<rect x="{hair/2:.2f}" y="{hair/2:.2f}" width="{64-hair:.2f}" height="{64-hair:.2f}" rx="15" fill="url(#tn)" stroke="#E2B965" stroke-opacity=".85" stroke-width="{hair:.2f}"/>'
         f'<path d="M6 32A{r:.2f} {r:.2f} 0 0 1 58 32A{r:.2f} {r:.2f} 0 0 1 6 32Z" fill="url(#pearl)" stroke="url(#gold)" stroke-width="{lid:.2f}" stroke-linejoin="round"/>'
         f'<g clip-path="url(#lens)"><circle cx="32" cy="32" r="{iris}" fill="url(#gold)"/><circle cx="32" cy="32" r="{pupil}" fill="#0B1226"/>'
         f'<circle cx="32" cy="32" r="{pupil-2.4}" fill="url(#glass)"/>{glint}</g>')
    if badge:
        br = 11 if px >= 24 else 12.5               # badge radius in grid units (a 5 to 6 px dot at 16 px)
        cx, cy = 64 - br - 2.5, br + 2.5
        d += (f'<circle cx="{cx}" cy="{cy}" r="{br + 3.2}" fill="#0B1530"/><circle cx="{cx}" cy="{cy}" r="{br}" fill="{BADGE[badge]}"/>')
    return d + '</svg>'

def main():
    sets = {"tray": None, "tray-need": "need", "tray-otp": "otp"}
    for name, badge in sets.items():
        frames = {s: render(svg(s, badge), s) for s in SIZES}
        write_ico(HERE / f"{name}.ico", frames)
        if badge is None:
            for s in (16, 32, 48): frames[s].save(HERE / f"tray-{s}.png")
        print("wrote", name + ".ico", sorted(frames))
    # preview: each size on a light and a dark taskbar colour, enlarged x6 nearest (what the pixels are) and 1:1
    cols = [("light taskbar", (243, 243, 243)), ("dark taskbar", (32, 32, 32))]
    names = list(sets); pad = 14; Z = 6
    W = pad + sum(s * Z + pad for s in SIZES[:4])
    img = Image.new("RGB", (W * 2 + 60, 3 * (SIZES[3] * Z + pad) + pad), (255, 255, 255))
    d = ImageDraw.Draw(img)
    for ci, (cname, bg) in enumerate(cols):
        ox = 20 + ci * (W + 20)
        d.rectangle([ox - 10, 0, ox + W - 10, img.height], fill=bg)
        for ni, n in enumerate(names):
            x = ox; y = pad + ni * (SIZES[3] * Z + pad)
            for s in SIZES[:4]:
                ic = render(svg(s, sets[n]), s)
                big = ic.resize((s * Z, s * Z), Image.NEAREST)
                img.paste(big, (x, y), big)
                x += s * Z + pad
    img.save(HERE / "tray-preview.png")
    # 1:1 strip: the real pixels
    strip = Image.new("RGB", (4 * 140, 2 * 56), (255, 255, 255)); sd = ImageDraw.Draw(strip)
    for ci, (cname, bg) in enumerate(cols):
        sd.rectangle([0, ci * 56, strip.width, ci * 56 + 56], fill=bg)
        x = 14
        for n in names:
            for s in (16, 20, 24, 32):
                ic = render(svg(s, sets[n]), s); strip.paste(ic, (x, ci * 56 + (56 - s) // 2), ic); x += s + 10
            x += 6
    strip.save(HERE / "tray-actual-size.png")

main()
