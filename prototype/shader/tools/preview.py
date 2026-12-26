"""Quick multi-frame preview renderer (one EGL init, one shader compile).
Usage:
  python tools/preview.py --frag tmp/act3.frag --outdir tmp --prefix a3 --ps 0.0625,0.1875,0.40625 \
      --size 1440x900 --time 6 --quality 2 [--pointer 0,0]
"""
import argparse, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import glrender

ap = argparse.ArgumentParser()
ap.add_argument("--frag", required=True)
ap.add_argument("--outdir", required=True)
ap.add_argument("--prefix", default="frame")
ap.add_argument("--ps", required=True)
ap.add_argument("--size", default="1440x900")
ap.add_argument("--time", type=float, default=6.0)
ap.add_argument("--quality", type=float, default=2.0)
ap.add_argument("--pointer", default="0,0")
ap.add_argument("--move", default="")  # e.g. "mx=0.8" -> suffix
ap.add_argument("--suffix", default="")
args = ap.parse_args()

w, h = [int(x) for x in args.size.lower().split("x")]
src = open(args.frag, "r", encoding="utf-8-sig").read()
jobs = []
for raw in args.ps.split(","):
    p = float(raw)
    name = "%s_p%03d_%dx%d%s.png" % (args.prefix, round(p * 1000), w, h, args.suffix)
    jobs.append({
        "out": os.path.join(args.outdir, name),
        "width": w, "height": h,
        "uniforms": "uProgress=%.6f;uTime=%.3f;uPointer=%s;uQuality=%.2f" % (p, args.time, args.pointer.replace(",", " "), args.quality),
    })
glrender.render_batch(src, jobs)
