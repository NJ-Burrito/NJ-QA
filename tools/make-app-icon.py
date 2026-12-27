# Retired 2026-12-01 with the v2 Route Seal: the app icon (brand/logo/nj-qa.ico, nj-qa-256.png, app/icon-*.png) is now built by
# brand/tools/build_logo.py --ico from the v3 Crew Badge, every frame rendered natively (26 sizes, no downscaling).
# This stub runs that, so an old habit or script still gets the current icon.
#   uv run --no-project --with resvg-py --with pillow python tools/make-app-icon.py
import runpy, sys
from pathlib import Path

sys.argv = [sys.argv[0], "--ico"]
runpy.run_path(str(Path(__file__).resolve().parent.parent / "brand" / "tools" / "build_logo.py"), run_name="__main__")
