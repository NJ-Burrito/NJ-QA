"""480 px WebP thumbnails for a service's evidence pictures. Needs pillow: uv run --with pillow python -X utf8 thumbs.py --run <S>

<S>/evidence/*.png|jpg|jpeg  ->  <S>/evidence/thumbs/<stem>.webp   (q75, 480 px wide at most, never enlarged)
A thumbnail that is newer than its source is kept. Prints one line: made N, kept M.
"""
import argparse, pathlib, subprocess, sys

WIDTH, QUALITY = 480, 75
PICTURES = {".png", ".jpg", ".jpeg", ".webp", ".gif"}
VIDEOS = {".webm", ".mp4"}   # 2.0.6: a poster frame per clip (ffmpeg on PATH; none = no poster, nothing breaks)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--run", required=True)
    a = ap.parse_args()
    try:
        from PIL import Image
    except ImportError:
        print("pillow is missing: uv run --with pillow python -X utf8 thumbs.py --run <S>", file=sys.stderr)
        return 3
    ev = pathlib.Path(a.run) / "evidence"
    out = ev / "thumbs"
    made = kept = 0
    for f in sorted(ev.glob("*")) if ev.is_dir() else []:
        if not f.is_file() or f.suffix.lower() not in PICTURES | VIDEOS:
            continue
        if f.suffix.lower() in VIDEOS:
            t = out / (f.stem + ".webp")
            if t.exists() and t.stat().st_mtime >= f.stat().st_mtime:
                kept += 1
                continue
            out.mkdir(exist_ok=True)
            tmp = out / (f.stem + ".poster.png")
            try:
                r = subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "1", "-i", str(f), "-frames:v", "1", str(tmp)], capture_output=True, creationflags=0x08000000)
            except OSError:
                r = None
            if r is not None and r.returncode == 0 and tmp.is_file():
                with Image.open(tmp) as im:
                    im.convert("RGB").resize((WIDTH, max(1, round(im.height * WIDTH / im.width))), Image.LANCZOS).save(t, "WEBP", quality=QUALITY, method=4)
                made += 1
            tmp.unlink(missing_ok=True)
            continue
        t = out / (f.stem + ".webp")
        if t.exists() and t.stat().st_mtime >= f.stat().st_mtime:
            kept += 1
            continue
        out.mkdir(exist_ok=True)
        with Image.open(f) as im:
            im = im.convert("RGB") if im.mode not in ("RGB", "RGBA") else im
            if im.width > WIDTH:
                im = im.resize((WIDTH, max(1, round(im.height * WIDTH / im.width))), Image.LANCZOS)
            im.save(t, "WEBP", quality=QUALITY, method=4)
        made += 1
    print(f"made {made}, kept {kept}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
