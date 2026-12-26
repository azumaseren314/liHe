"""Render the deliverable still sets into prototype/shader/shots/.

Global -> local mapping (Lead's timeline):
  Act III: g in [0.47, 0.79]  ->  local = (g - 0.47) / 0.32
  Act IV : g in [0.79, 0.95]  ->  local = (g - 0.79) / 0.16

These are direct shader renders (same GLSL as act3.html / act4.html, no DOM type
overlay) produced with the bundled ANGLE/SwiftShader offscreen renderer, so the
art team can review the exact pixels without launching a browser.
"""
import os, sys, glob
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import glrender
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, 'shots')
os.makedirs(SHOTS, exist_ok=True)
T = 6.0

def local3(g): return max(0.0, min(1.0, (g - 0.47) / 0.32))
def local4(g): return max(0.0, min(1.0, (g - 0.79) / 0.16))

def run(act, glist, size, tag, quality):
    frag = open(os.path.join(ROOT, 'tmp', 'act%d.frag' % act), 'r', encoding='utf-8-sig').read()
    w, h = size
    jobs = []
    for g in glist:
        p = local3(g) if act == 3 else local4(g)
        name = 'act%d_%s_g%.3f_p%.4f_%dx%d.png' % (act, tag, g, p, w, h)
        jobs.append({'out': os.path.join(SHOTS, name), 'width': w, 'height': h,
                     'uniforms': 'uProgress=%.6f;uTime=%.3f;uPointer=0 0;uQuality=%.2f' % (p, T, quality)})
    glrender.render_batch(frag, jobs)

def sheet(files, cols, out, cell=(720, 450), labels=None):
    imgs = []
    for f in files:
        im = Image.open(f).convert('RGB')
        im.thumbnail(cell, Image.LANCZOS)
        canvas = Image.new('RGB', cell, (0, 0, 0))
        canvas.paste(im, ((cell[0] - im.width) // 2, (cell[1] - im.height) // 2))
        imgs.append(canvas)
    rows = (len(imgs) + cols - 1) // cols
    sh = Image.new('RGB', (cols * cell[0], rows * cell[1]), (0, 0, 0))
    d = ImageDraw.Draw(sh)
    for i, im in enumerate(imgs):
        x = (i % cols) * cell[0]; y = (i // cols) * cell[1]
        sh.paste(im, (x, y))
        if labels:
            d.text((x + 10, y + 8), labels[i], fill=(205, 200, 190))
    sh.save(out)
    print('sheet', os.path.basename(out))

if __name__ == '__main__':
    G3 = [0.49, 0.53, 0.60, 0.67, 0.68, 0.70, 0.72, 0.745, 0.765, 0.77, 0.775, 0.79]
    G3M = [0.49, 0.53, 0.60, 0.67, 0.70, 0.72, 0.775]
    G4 = [0.80, 0.84, 0.86, 0.875, 0.90, 0.92, 0.925, 0.94, 0.95, 0.96]
    G4M = [0.80, 0.84, 0.86, 0.90, 0.925, 0.94]

    run(3, G3, (1440, 900), 'desktop', 2.0)
    run(3, G3M, (390, 844), 'mobile', 1.0)
    run(4, G4, (1440, 900), 'desktop', 2.0)
    run(4, G4M, (390, 844), 'mobile', 1.0)

    d3 = sorted(glob.glob(os.path.join(SHOTS, 'act3_desktop_g*_1440x900.png')))
    d4 = sorted(glob.glob(os.path.join(SHOTS, 'act4_desktop_g*_1440x900.png')))
    m3 = sorted(glob.glob(os.path.join(SHOTS, 'act3_mobile_g*_390x844.png')))
    m4 = sorted(glob.glob(os.path.join(SHOTS, 'act4_mobile_g*_390x844.png')))
    lab = lambda fs: [os.path.basename(f).split('_g')[1].split('_')[0] + '  p' + os.path.basename(f).split('_p')[1].split('_')[0] for f in fs]
    sheet(d3, 4, os.path.join(SHOTS, 'overview_act3_desktop.png'), (640, 400), lab(d3))
    sheet(d4, 4, os.path.join(SHOTS, 'overview_act4_desktop.png'), (640, 400), lab(d4))
    sheet(m3, 7, os.path.join(SHOTS, 'overview_act3_mobile.png'), (300, 650), lab(m3))
    sheet(m4, 6, os.path.join(SHOTS, 'overview_act4_mobile.png'), (300, 650), lab(m4))
