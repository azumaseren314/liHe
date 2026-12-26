"""Headless GLES3 offscreen renderer (ANGLE libEGL/libGLESv2 from the local Electron runtime).

Renders the same GLSL that runs in WebGL2, without launching a browser.
Used only for art iteration / shader screenshots; the delivered pages run in real browsers.

Usage:
  python glrender.py --frag path.frag --out out.png --width 1440 --height 900 \
      --uniforms uProgress=0.66,uTime=4.0,uPointer=0.2,-0.1,uQuality=1.0

The fragment shader must define its own `main()` (use shader_prelude.glsl for the standard one).
"""
import argparse, ctypes, os, sys, time
from ctypes import c_void_p, c_int, c_uint, c_char_p, c_float, POINTER, byref

DLL_DIR = r"C:\Users\yhn\.dsh\electron"
os.add_dll_directory(DLL_DIR)
os.environ.setdefault("VK_ICD_FILENAMES", os.path.join(DLL_DIR, "vk_swiftshader_icd.json"))

egl = ctypes.WinDLL(os.path.join(DLL_DIR, "libEGL.dll"))
gl = ctypes.WinDLL(os.path.join(DLL_DIR, "libGLESv2.dll"))

# ---- EGL ----------------------------------------------------------------
egl.eglGetProcAddress.restype = c_void_p
egl.eglGetProcAddress.argtypes = [c_char_p]

def gaddr(name):
    a = egl.eglGetProcAddress(name.encode())
    if a:
        return a
    for lib in (egl, gl):
        try:
            return ctypes.cast(getattr(lib, name), c_void_p).value
        except Exception:
            continue
    raise RuntimeError("missing GL symbol: " + name)

EGL_DEFAULT_DISPLAY = 0
EGL_NONE = 0x3038
EGL_SURFACE_TYPE = 0x3033
EGL_PBUFFER_BIT = 0x0001
EGL_RENDERABLE_TYPE = 0x3040
EGL_OPENGL_ES3_BIT = 0x0040
EGL_RED_SIZE, EGL_GREEN_SIZE, EGL_BLUE_SIZE, EGL_ALPHA_SIZE = 0x3024, 0x3023, 0x3022, 0x3021
EGL_WIDTH, EGL_HEIGHT = 0x3057, 0x3056
EGL_CONTEXT_CLIENT_VERSION = 0x3098
EGL_OPENGL_ES_API = 0x30A0

egl.eglGetDisplay.restype = c_void_p
egl.eglGetDisplay.argtypes = [c_void_p]
egl.eglInitialize.argtypes = [c_void_p, POINTER(c_int), POINTER(c_int)]
egl.eglInitialize.restype = c_uint
egl.eglBindAPI.argtypes = [c_uint]
egl.eglBindAPI.restype = c_uint
egl.eglChooseConfig.argtypes = [c_void_p, POINTER(c_int), POINTER(c_void_p), c_int, POINTER(c_int)]
egl.eglChooseConfig.restype = c_uint
egl.eglCreatePbufferSurface.argtypes = [c_void_p, c_void_p, POINTER(c_int)]
egl.eglCreatePbufferSurface.restype = c_void_p
egl.eglCreateContext.argtypes = [c_void_p, c_void_p, c_void_p, POINTER(c_int)]
egl.eglCreateContext.restype = c_void_p
egl.eglMakeCurrent.argtypes = [c_void_p, c_void_p, c_void_p, c_void_p]
egl.eglMakeCurrent.restype = c_uint
egl.eglGetError.restype = c_int
egl.eglDestroyContext.argtypes = [c_void_p, c_void_p]
egl.eglDestroySurface.argtypes = [c_void_p, c_void_p]
egl.eglTerminate.argtypes = [c_void_p]

def init_egl(width, height):
    dpy = egl.eglGetDisplay(EGL_DEFAULT_DISPLAY)
    maj, mn = c_int(), c_int()
    if not egl.eglInitialize(dpy, byref(maj), byref(mn)):
        raise RuntimeError("eglInitialize failed")
    egl.eglBindAPI(EGL_OPENGL_ES_API)
    cfg_attribs = (c_int * 15)(
        EGL_SURFACE_TYPE, EGL_PBUFFER_BIT,
        EGL_RENDERABLE_TYPE, EGL_OPENGL_ES3_BIT,
        EGL_RED_SIZE, 8, EGL_GREEN_SIZE, 8, EGL_BLUE_SIZE, 8, EGL_ALPHA_SIZE, 8,
        EGL_NONE, 0, 0)
    cfg = c_void_p()
    ncfg = c_int()
    if not egl.eglChooseConfig(dpy, cfg_attribs, byref(cfg), 1, byref(ncfg)) or ncfg.value < 1:
        raise RuntimeError("eglChooseConfig failed")
    surf_attribs = (c_int * 5)(EGL_WIDTH, width, EGL_HEIGHT, height, EGL_NONE)
    surf = egl.eglCreatePbufferSurface(dpy, cfg, surf_attribs)
    ctx_attribs = (c_int * 3)(EGL_CONTEXT_CLIENT_VERSION, 3, EGL_NONE)
    ctx = egl.eglCreateContext(dpy, cfg, None, ctx_attribs)
    if not ctx:
        # retry with 3.1 / 3.2 not needed; report
        raise RuntimeError("eglCreateContext failed: %x" % egl.eglGetError())
    if not egl.eglMakeCurrent(dpy, surf, surf, ctx):
        raise RuntimeError("eglMakeCurrent failed: %x" % egl.eglGetError())
    return dpy, surf, ctx

# ---- GL bindings --------------------------------------------------------
def bind(name, restype, argtypes):
    fn = ctypes.CFUNCTYPE(restype, *argtypes)(gaddr(name))
    globals()[name] = fn
    return fn

GP = c_void_p
GI = c_int
GU = c_uint
GF = c_float

bind("glGetString", c_char_p, [GU])
bind("glGetError", GU, [])
bind("glCreateShader", GU, [GU])
bind("glShaderSource", None, [GU, GI, POINTER(c_char_p), POINTER(GI)])
bind("glCompileShader", None, [GU])
bind("glGetShaderiv", None, [GU, GU, POINTER(GI)])
bind("glGetShaderInfoLog", None, [GU, GI, POINTER(GI), c_char_p])
bind("glCreateProgram", GU, [])
bind("glAttachShader", None, [GU, GU])
bind("glBindAttribLocation", None, [GU, GU, c_char_p])
bind("glLinkProgram", None, [GU])
bind("glGetProgramiv", None, [GU, GU, POINTER(GI)])
bind("glGetProgramInfoLog", None, [GU, GI, POINTER(GI), c_char_p])
bind("glUseProgram", None, [GU])
bind("glGetUniformLocation", GI, [GU, c_char_p])
bind("glUniform1f", None, [GI, GF])
bind("glUniform1i", None, [GI, GI])
bind("glUniform2f", None, [GI, GF, GF])
bind("glUniform3f", None, [GI, GF, GF, GF])
bind("glGenVertexArrays", None, [GI, POINTER(GU)])
bind("glBindVertexArray", None, [GU])
bind("glViewport", None, [GI, GI, GI, GI])
bind("glClearColor", None, [GF, GF, GF, GF])
bind("glClear", None, [GU])
bind("glDrawArrays", None, [GU, GI, GI])
bind("glReadPixels", None, [GI, GI, GI, GI, GU, GU, c_void_p])
bind("glPixelStorei", None, [GU, GI])
bind("glFinish", None, [])

GL_VERTEX_SHADER, GL_FRAGMENT_SHADER = 0x8B31, 0x8B30
GL_COMPILE_STATUS, GL_LINK_STATUS, GL_INFO_LOG_LENGTH = 0x8B81, 0x8B82, 0x8B84
GL_COLOR_BUFFER_BIT = 0x4000
GL_RGBA, GL_UNSIGNED_BYTE = 0x1908, 0x1401
GL_PACK_ALIGNMENT = 0x0D05

VERT_SRC = """#version 300 es
void main(){
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
"""

def compile_shader(kind, src, label):
    sh = glCreateShader(kind)
    b = src.encode("utf-8")
    arr = (c_char_p * 1)(b)
    ln = (c_int * 1)(len(b))
    glShaderSource(sh, 1, arr, ln)
    glCompileShader(sh)
    ok = c_int()
    glGetShaderiv(sh, GL_COMPILE_STATUS, byref(ok))
    if not ok.value:
        n = c_int()
        glGetShaderiv(sh, GL_INFO_LOG_LENGTH, byref(n))
        buf = ctypes.create_string_buffer(max(n.value, 2))
        got = c_int()
        glGetShaderInfoLog(sh, len(buf), byref(got), buf)
        raise RuntimeError("%s shader compile failed:\n%s" % (label, buf.value.decode("utf-8", "replace")))
    return sh

def make_program(frag_src):
    vs = compile_shader(GL_VERTEX_SHADER, VERT_SRC, "vertex")
    fs = compile_shader(GL_FRAGMENT_SHADER, frag_src, "fragment")
    prog = glCreateProgram()
    glAttachShader(prog, vs)
    glAttachShader(prog, fs)
    glLinkProgram(prog)
    ok = c_int()
    glGetProgramiv(prog, GL_LINK_STATUS, byref(ok))
    if not ok.value:
        n = c_int()
        glGetProgramiv(prog, GL_INFO_LOG_LENGTH, byref(n))
        buf = ctypes.create_string_buffer(max(n.value, 2))
        got = c_int()
        glGetProgramInfoLog(prog, len(buf), byref(got), buf)
        raise RuntimeError("program link failed:\n" + buf.value.decode("utf-8", "replace"))
    return prog

def parse_uniforms(spec):
    out = {}
    if not spec:
        return out
    sep = ";" if ";" in spec else ","
    for item in spec.split(sep):
        item = item.strip()
        if not item:
            continue
        k, v = item.split("=", 1)
        out[k.strip()] = v.strip()
    return out

def set_uniforms(prog, uniforms, width, height):
    vals = {
        "uResolution": [float(width), float(height)],
    }
    for k, v in uniforms.items():
        parts = [float(x) for x in v.replace(";", " ").split()]
        vals[k] = parts
    for name, parts in vals.items():
        loc = glGetUniformLocation(prog, name.encode())
        if loc < 0:
            continue
        if len(parts) == 1:
            glUniform1f(loc, parts[0])
        elif len(parts) == 2:
            glUniform2f(loc, parts[0], parts[1])
        elif len(parts) == 3:
            glUniform3f(loc, parts[0], parts[1], parts[2])
        else:
            raise RuntimeError("unsupported uniform arity: " + name)

def render(frag_src, width, height, uniforms, out_path, flip=True, png=True):
    dpy, surf, ctx = init_egl(width, height)
    try:
        prog = make_program(frag_src)
        glUseProgram(prog)
        set_uniforms(prog, uniforms, width, height)
        vao = GU()
        glGenVertexArrays(1, byref(vao))
        glBindVertexArray(vao)
        glViewport(0, 0, width, height)
        glClearColor(0.0, 0.0, 0.0, 1.0)
        glClear(GL_COLOR_BUFFER_BIT)
        glPixelStorei(GL_PACK_ALIGNMENT, 1)
        t0 = time.time()
        glDrawArrays(0x0004, 0, 3)  # GL_TRIANGLES
        glFinish()
        dt = time.time() - t0
        buf = (ctypes.c_ubyte * (width * height * 4))()
        glReadPixels(0, 0, width, height, GL_RGBA, GL_UNSIGNED_BYTE, buf)
        err = glGetError()
        if err:
            print("GL error: 0x%x" % err, file=sys.stderr)
        raw = bytes(buf)
        from PIL import Image
        img = Image.frombuffer("RGBA", (width, height), raw, "raw", "RGBA", 0, 1)
        if flip:
            img = img.transpose(Image.FLIP_TOP_BOTTOM)
        if out_path:
            os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
            img.convert("RGB").save(out_path)
        return dt
    finally:
        egl.eglMakeCurrent(dpy, None, None, None)
        egl.eglDestroyContext(dpy, ctx)
        egl.eglDestroySurface(dpy, surf)
        egl.eglTerminate(dpy)

def render_batch(frag_src, jobs):
    """One EGL init + one program compile, many frames. Each job:
       {"out": path, "width": w, "height": h, "uniforms": "k=v;..."}"""
    import json
    maxw = max(j["width"] for j in jobs)
    maxh = max(j["height"] for j in jobs)
    dpy, surf, ctx = init_egl(maxw, maxh)
    try:
        prog = make_program(frag_src)
        glUseProgram(prog)
        vao = GU()
        glGenVertexArrays(1, byref(vao))
        glBindVertexArray(vao)
        glPixelStorei(GL_PACK_ALIGNMENT, 1)
        buf = (ctypes.c_ubyte * (maxw * maxh * 4))()
        from PIL import Image
        for j in jobs:
            w, h = j["width"], j["height"]
            set_uniforms(prog, parse_uniforms(j.get("uniforms", "")), w, h)
            glViewport(0, 0, w, h)
            glClearColor(0.0, 0.0, 0.0, 1.0)
            glClear(GL_COLOR_BUFFER_BIT)
            t0 = time.time()
            glDrawArrays(0x0004, 0, 3)
            glFinish()
            dt = time.time() - t0
            glReadPixels(0, 0, w, h, GL_RGBA, GL_UNSIGNED_BYTE, buf)
            raw = bytes(buf[:w * h * 4])
            img = Image.frombuffer("RGBA", (w, h), raw, "raw", "RGBA", 0, 1).transpose(Image.FLIP_TOP_BOTTOM)
            out = j["out"]
            if out:
                os.makedirs(os.path.dirname(os.path.abspath(out)), exist_ok=True)
                img.convert("RGB").save(out)
            print("  %s  %dx%d  %.2fs" % (os.path.basename(out), w, h, dt), flush=True)
    finally:
        egl.eglMakeCurrent(dpy, None, None, None)
        egl.eglDestroyContext(dpy, ctx)
        egl.eglDestroySurface(dpy, surf)
        egl.eglTerminate(dpy)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--frag", required=True)
    ap.add_argument("--out", default="")
    ap.add_argument("--width", type=int, default=1440)
    ap.add_argument("--height", type=int, default=900)
    ap.add_argument("--uniforms", default="")
    ap.add_argument("--info", action="store_true")
    ap.add_argument("--jobs", default="")
    args = ap.parse_args()
    src = open(args.frag, "r", encoding="utf-8-sig").read()
    if args.jobs:
        import json
        jobs = json.loads(open(args.jobs, "r", encoding="utf-8-sig").read())
        render_batch(src, jobs)
        return
    if args.info:
        # compile-only info
        dpy, surf, ctx = init_egl(16, 16)
        print(glGetString(0x1F02).decode(), "|", glGetString(0x1F01).decode(), "|", glGetString(0x8B8C).decode())
        try:
            make_program(src)
            print("compile OK")
        finally:
            egl.eglMakeCurrent(dpy, None, None, None)
        return
    dt = render(src, args.width, args.height, parse_uniforms(args.uniforms), args.out)
    print("rendered %dx%d in %.2fs -> %s" % (args.width, args.height, dt, args.out))

if __name__ == "__main__":
    main()
