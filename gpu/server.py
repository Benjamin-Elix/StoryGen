"""
StoryGen – lokal bildegenerator for NVIDIA-skjermkort.

Kjører modellen DreamShaper XL Lightning (lisens: openrail++, tillater kommersiell bruk)
via Hugging Face diffusers. Serveren startes automatisk av StoryGen når du velger
"Lokal GPU" som bildekilde, eller manuelt med gpu\\start-gpu.bat.

Dybdekart (til 2.5D-dybdeeffekten i videoene) lages med Depth Anything V2 Small
(lisens: Apache-2.0, ca. 100 MB), som lastes første gang det trengs.

Stemningslyd og lydeffekter lages med MOSS-SoundEffect v2.0 (lisens: Apache-2.0, ca. 11 GB,
koden ligger i gpu/moss_soundeffect_v2). Bildemodellen og lydmodellen får ikke plass i
skjermkortminnet samtidig, så serveren bytter mellom dem: den som trengs, lastes inn, og den
andre tas ut. StoryGen lager alle bildene først og alle lydene etterpå, så det byttes sjelden.

API:
  GET  /health      -> {"ready": bool, "stage": str, "error": str|null, "model": str, "sound": {...}}
  POST /generate    -> JPEG-bilde. Body (JSON):
       {"prompt": str, "negative": str, "width": int, "height": int,
        "seed": int, "steps": int, "guidance": float, "hires": float}
       hires (f.eks. 1.5): bildet forstørres og modellen tegner inn ekte detaljer i full størrelse
       (skarpere bakgrunner). Går det ikke (for lite skjermkortminne), sendes det vanlige bildet.
  POST /depth       -> PNG i gråtoner (lyst = nært). Body: selve bildet (JPEG/PNG).
  POST /sound/load  -> starter lasting (og ev. nedlasting) av lydmodellen i bakgrunnen; følg med i /health.
  POST /sound       -> WAV (48 kHz mono, 16 bit). Body (JSON):
       {"prompt": str, "seconds": float, "seed": int, "steps": int, "cfg": float, "negative": str}

Kjør selvtest:  python server.py --selftest  (lager gpu/selftest.jpg)
       skarphet: python server.py --hirestest (lager gpu/hirestest-*.jpg: vanlig, forstørret og skarpet)
       lydtest:  python server.py --soundtest (lager gpu/soundtest.wav; laster ned lydmodellen første gang)
"""

import io
import json
import os
import sys
import threading
import time
import traceback
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
os.environ.setdefault("HF_HOME", os.path.join(HERE, "models"))
os.environ.setdefault("HF_HUB_DISABLE_TELEMETRY", "1")
os.environ.setdefault("HF_HUB_DISABLE_SYMLINKS_WARNING", "1")
# Lydmodellen er skrevet for torch.compile med Triton, som ikke finnes på Windows. Uten den kjører den vanlig (eager).
os.environ.setdefault("TORCHDYNAMO_DISABLE", "1")

MODEL = os.environ.get("STORYGEN_MODEL", "Lykon/dreamshaper-xl-lightning")
VAE_MODEL = os.environ.get("STORYGEN_VAE", "madebyollin/sdxl-vae-fp16-fix")
DEPTH_MODEL = os.environ.get("STORYGEN_DEPTH_MODEL", "depth-anything/Depth-Anything-V2-Small-hf")
SOUND_MODEL = os.environ.get("STORYGEN_SOUND_MODEL", "OpenMOSS-Team/MOSS-SoundEffect-v2.0")
SOUND_REV = os.environ.get("STORYGEN_SOUND_REV", "517659da401f2702565ddafda9379efc7ccfc6ab")
SOUND_FILES = (
    "model_index.json",
    "transformer/diffusion_pytorch_model.safetensors",
    "vae/vae_128d_48k.pth",
    "text_encoder/model-00001-of-00002.safetensors",
    "text_encoder/model-00002-of-00002.safetensors",
    "tokenizer/tokenizer.json",
)
PORT = int(os.environ.get("STORYGEN_GPU_PORT", "7861"))
HOST = "127.0.0.1"

DEFAULT_NEGATIVE = (
    "text, watermark, logo, signature, caption, letters, words, blurry, lowres, jpeg artifacts, "
    "deformed, disfigured, bad anatomy, extra fingers, extra limbs, ugly, duplicate, cropped, frame, border"
)

status = {
    "ready": False,
    "stage": "starting",
    "error": None,
    "model": MODEL,
    "device": None,
    "vram_mb": 0,
    "vram_peak_mb": 0,
    "depth": False,
    # Lydmodellen: installed = koden finnes, downloaded = vektene er lastet ned, loaded = ligger i skjermkortminnet.
    "sound": {"installed": False, "downloaded": False, "loaded": False, "stage": "idle", "error": None, "model": SOUND_MODEL},
}
pipe = None
img2img = None
sound_pipe = None
# Én modell bruker skjermkortet om gangen: generering og bytte av modell skjer under denne låsen.
gen_lock = threading.Lock()
depth_model = None
depth_lock = threading.Lock()


def log(*args):
    print("[gpu]", *args, flush=True)


def _free_cuda():
    import gc

    import torch

    gc.collect()
    torch.cuda.empty_cache()


def _load_image_pipe():
    import torch
    from diffusers import AutoencoderKL, AutoPipelineForText2Image, DPMSolverMultistepScheduler

    def load_with_dtype(fn, *a, **kw):
        try:
            return fn(*a, dtype=torch.float16, **kw)
        except TypeError:
            return fn(*a, torch_dtype=torch.float16, **kw)

    # fp16-fix-VAE (MIT): dekoder i fp16 uten å oppskalere til fp32 -> mye mindre videominne.
    vae = None
    try:
        vae = load_with_dtype(AutoencoderKL.from_pretrained, VAE_MODEL)
    except Exception as e:  # noqa: BLE001
        log("Fant ikke fp16-VAE, bruker modellens egen:", e)
    kwargs = {"variant": "fp16"}
    if vae is not None:
        kwargs["vae"] = vae
    p = load_with_dtype(AutoPipelineForText2Image.from_pretrained, MODEL, **kwargs)
    if vae is not None:
        p.vae.config.force_upcast = False
    p.scheduler = DPMSolverMultistepScheduler.from_config(p.scheduler.config)
    p = p.to("cuda")
    try:
        p.enable_vae_slicing()
    except Exception:  # noqa: BLE001
        pass
    p.set_progress_bar_config(disable=True)
    return p


def ensure_image():
    """Sørger for at bildemodellen ligger i skjermkortminnet. Kalles med gen_lock."""
    global pipe
    if pipe is not None:
        return
    _unload_sound()
    t0 = time.time()
    log("Laster bildemodellen inn igjen ...")
    pipe = _load_image_pipe()
    log(f"Bildemodellen er klar igjen etter {time.time() - t0:.1f}s")


def _unload_image():
    global pipe, img2img
    if pipe is None:
        return
    log("Tar bildemodellen ut av skjermkortminnet (gir plass til lydmodellen) ...")
    pipe = None
    img2img = None
    _free_cuda()


def load_model():
    global pipe
    try:
        import torch

        if not torch.cuda.is_available():
            raise RuntimeError("Fant ikke CUDA/NVIDIA-skjermkort. Lokal bildegenerering krever et NVIDIA-kort.")
        status["device"] = torch.cuda.get_device_name(0)
        status["stage"] = "loading"
        log("Laster modell", MODEL, "(første gang lastes ca. 7 GB ned) ...")
        t0 = time.time()
        with gen_lock:
            if pipe is None and sound_pipe is None:
                pipe = _load_image_pipe()
                status["stage"] = "warmup"
                _generate("a calm lake at dawn", DEFAULT_NEGATIVE, 512, 512, 1, 4, 2.0)
        status["ready"] = True
        status["stage"] = "ready"
        log(f"Klar på {status['device']} etter {time.time() - t0:.1f}s")
    except Exception as e:  # noqa: BLE001
        status["error"] = f"{type(e).__name__}: {e}"
        status["stage"] = "error"
        traceback.print_exc()


# ---------------------------------------------------------------- lyd (MOSS-SoundEffect v2.0)


def _sound_code_ok():
    try:
        import importlib.util

        return os.path.isdir(os.path.join(HERE, "moss_soundeffect_v2")) and all(
            importlib.util.find_spec(m) is not None for m in ("einops", "ftfy", "regex")
        )
    except Exception:  # noqa: BLE001
        return False


def _sound_dir(download=False):
    """Mappen med lydmodellens vekter, eller None hvis de ikke er lastet ned (download=True laster dem ned)."""
    from huggingface_hub import snapshot_download

    try:
        d = snapshot_download(SOUND_MODEL, revision=SOUND_REV, local_files_only=True)
        if all(os.path.isfile(os.path.join(d, f)) for f in SOUND_FILES):
            return d
    except Exception:  # noqa: BLE001
        pass
    if not download:
        return None
    return snapshot_download(SOUND_MODEL, revision=SOUND_REV)


def _unload_sound():
    global sound_pipe
    if sound_pipe is None:
        return
    log("Tar lydmodellen ut av skjermkortminnet ...")
    sound_pipe = None
    status["sound"]["loaded"] = False
    status["sound"]["stage"] = "idle"
    _free_cuda()


def ensure_sound():
    """Sørger for at lydmodellen ligger i skjermkortminnet (laster den ned første gang). Kalles med gen_lock."""
    global sound_pipe
    if sound_pipe is not None:
        return
    st = status["sound"]
    if not _sound_code_ok():
        raise RuntimeError("Lydmodellen er ikke installert (kjør install-gpu.bat på nytt).")
    import torch

    st["error"] = None
    d = _sound_dir()
    if d is None:
        st["stage"] = "downloading"
        log("Laster ned lydmodellen", SOUND_MODEL, "(ca. 11 GB, bare første gang) ...")
        d = _sound_dir(download=True)
    st["downloaded"] = True
    _unload_image()
    st["stage"] = "loading"
    t0 = time.time()
    log("Laster lydmodellen ...")
    if HERE not in sys.path:
        sys.path.insert(0, HERE)
    from moss_soundeffect_v2 import MossSoundEffectPipeline

    sound_pipe = MossSoundEffectPipeline.from_pretrained(d, torch_dtype=torch.bfloat16, device="cuda")
    _free_cuda()
    st["loaded"] = True
    st["stage"] = "ready"
    log(f"Lydmodellen er klar etter {time.time() - t0:.1f}s (VRAM {torch.cuda.memory_allocated() / 2**20:.0f} MB)")


def _load_sound_bg():
    try:
        with gen_lock:
            ensure_sound()
    except Exception as e:  # noqa: BLE001
        status["sound"]["error"] = f"{type(e).__name__}: {e}"
        status["sound"]["stage"] = "error"
        traceback.print_exc()


def _sound(prompt, seconds, seed, steps, cfg, negative):
    """Lager én lyd. Returnerer (samples som float32-numpy, samplerate). Kalles med gen_lock."""
    import torch

    try:
        audio = sound_pipe(
            prompt=prompt,
            seconds=seconds,
            num_inference_steps=steps,
            cfg_scale=cfg,
            seed=seed,
            negative_prompt=negative,
            progress_bar_cmd=lambda x: x,
        )
        x = audio.detach().float().cpu().numpy().reshape(-1)
    finally:
        torch.cuda.empty_cache()
        status["vram_peak_mb"] = round(torch.cuda.max_memory_reserved() / 1048576)
        status["vram_mb"] = round(torch.cuda.memory_reserved() / 1048576)
    return x, sound_pipe.sample_rate


def _wav_bytes(x, sr):
    import numpy as np

    pcm = (np.clip(x, -1.0, 1.0) * 32767).astype("<i2")
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(int(sr))
        w.writeframes(pcm.tobytes())
    return buf.getvalue()


def _generate(prompt, negative, width, height, seed, steps, guidance):
    import torch

    g = torch.Generator(device="cuda").manual_seed(int(seed) & 0x7FFFFFFF)
    try:
        with torch.inference_mode():
            out = pipe(
                prompt=prompt,
                negative_prompt=negative or DEFAULT_NEGATIVE,
                width=int(width),
                height=int(height),
                num_inference_steps=int(steps),
                guidance_scale=float(guidance),
                generator=g,
            )
        return out.images[0]
    finally:
        # Gi tilbake videominne til andre programmer mellom bildene.
        torch.cuda.empty_cache()
        status["vram_peak_mb"] = round(torch.cuda.max_memory_reserved() / 1048576)
        status["vram_mb"] = round(torch.cuda.memory_reserved() / 1048576)


def _refine(img, prompt, negative, seed, scale, guidance, strength=0.5, steps=10):
    """
    Skarpere bilde («hires fix»): forstørrer bildet (Lanczos) og lar modellen tegne det på nytt i full
    størrelse med lav styrke – samme motiv, men med ekte detaljer og skarpe streker i stedet for et
    utvisket, forstørret bilde. Bruker samme modell (ingen ekstra nedlasting eller videominne til vektene).
    """
    global img2img
    import torch
    from PIL import Image

    if img2img is None:
        from diffusers import AutoPipelineForImage2Image

        img2img = AutoPipelineForImage2Image.from_pipe(pipe)
        img2img.set_progress_bar_config(disable=True)
    # Begge sider et multiplum av 32 (modellen krever det).
    W = max(512, int(round(img.width * scale / 32)) * 32)
    H = max(512, int(round(img.height * scale / 32)) * 32)
    up = img.resize((W, H), Image.LANCZOS)
    g = torch.Generator(device="cuda").manual_seed((int(seed) + 7919) & 0x7FFFFFFF)
    try:
        # Store bilder dekodes i fliser, så det ikke går tomt for skjermkortminne.
        img2img.vae.enable_tiling()
    except Exception:  # noqa: BLE001
        pass
    try:
        with torch.inference_mode():
            out = img2img(
                prompt=prompt,
                negative_prompt=negative or DEFAULT_NEGATIVE,
                image=up,
                strength=float(strength),
                num_inference_steps=int(steps),
                guidance_scale=float(guidance),
                generator=g,
            )
        return out.images[0]
    finally:
        try:
            img2img.vae.disable_tiling()
        except Exception:  # noqa: BLE001
            pass
        torch.cuda.empty_cache()
        status["vram_peak_mb"] = max(status["vram_peak_mb"], round(torch.cuda.max_memory_reserved() / 1048576))


def _generate_hires(prompt, negative, w, h, seed, steps, guidance, hires):
    """Vanlig bilde, og (med hires > 1) et skarpere, større bilde. Feiler skarpingen, brukes det vanlige."""
    img = _generate(prompt, negative, w, h, seed, steps, guidance)
    if not hires or hires <= 1.01:
        return img
    try:
        return _refine(img, prompt, negative, seed, hires, guidance)
    except Exception as e:  # noqa: BLE001
        import torch

        log("Skarping feilet (bruker vanlig bilde):", f"{type(e).__name__}: {e}")
        torch.cuda.empty_cache()
        return img


def _load_depth():
    """Laster dybdemodellen første gang den trengs (ca. 100 MB, under 1 GB videominne)."""
    global depth_model
    if depth_model is not None:
        return depth_model
    import torch
    from transformers import AutoModelForDepthEstimation

    if not torch.cuda.is_available():
        raise RuntimeError("Fant ikke CUDA/NVIDIA-skjermkort.")
    t0 = time.time()
    log("Laster dybdemodell", DEPTH_MODEL, "...")
    try:
        m = AutoModelForDepthEstimation.from_pretrained(DEPTH_MODEL, dtype=torch.float16)
    except TypeError:
        m = AutoModelForDepthEstimation.from_pretrained(DEPTH_MODEL, torch_dtype=torch.float16)
    depth_model = m.to("cuda").eval()
    status["depth"] = True
    log(f"Dybdemodell klar etter {time.time() - t0:.1f}s")
    return depth_model


def _depth_png(data):
    """Dybdekart for et bilde: relativ nærhet 0–255 (255 = nærmest), samme sideforhold som bildet."""
    import numpy as np
    import torch
    import torch.nn.functional as F
    from PIL import Image

    model = _load_depth()
    img = Image.open(io.BytesIO(data)).convert("RGB")
    w, h = img.size
    # Modellen er trent på 518 piksler langs kortsiden; mål må være delelig med 14.
    scale = 518 / min(w, h)
    tw, th = max(14, round(w * scale / 14) * 14), max(14, round(h * scale / 14) * 14)
    x = torch.from_numpy(np.asarray(img.resize((tw, th), Image.BICUBIC), dtype=np.float32) / 255.0)
    x = x.permute(2, 0, 1)[None].cuda()
    mean = torch.tensor([0.485, 0.456, 0.406], device="cuda")[:, None, None]
    std = torch.tensor([0.229, 0.224, 0.225], device="cuda")[:, None, None]
    try:
        with torch.inference_mode():
            d = model(pixel_values=((x - mean) / std).half()).predicted_depth.float()
        # Tilbake til bildets sideforhold (lengste side maks 1024 – kartet er glatt uansett).
        k = min(1.0, 1024 / max(w, h))
        ow, oh = max(1, round(w * k)), max(1, round(h * k))
        d = F.interpolate(d[:, None], size=(oh, ow), mode="bicubic", align_corners=False)[0, 0]
        q = torch.quantile(d.flatten()[::7], torch.tensor([0.01, 0.99], device="cuda"))
        d = ((d - q[0]) / (q[1] - q[0]).clamp_min(1e-6)).clamp(0, 1)
        arr = (d * 255).round().to(torch.uint8).cpu().numpy()
    finally:
        torch.cuda.empty_cache()
    buf = io.BytesIO()
    Image.fromarray(arr).save(buf, format="PNG")  # 2D uint8 -> gråtoner ("L")
    return buf.getvalue()


def snap(v, lo=512, hi=1536):
    v = max(lo, min(hi, int(v)))
    return v - (v % 64)


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):  # stille logg
        pass

    def _json(self, code, obj):
        body = json.dumps(obj).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.startswith("/health"):
            return self._json(200, status)
        self._json(404, {"error": "not found"})

    def _send(self, data, ctype):
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        if self.path.startswith("/depth"):
            return self._depth()
        if self.path.startswith("/sound/load"):
            return self._sound_load()
        if self.path.startswith("/sound"):
            return self._sound()
        if not self.path.startswith("/generate"):
            return self._json(404, {"error": "not found"})
        if not status["ready"]:
            return self._json(503, {"error": "Modellen er ikke klar ennå", "stage": status["stage"]})
        try:
            n = int(self.headers.get("Content-Length", "0"))
            req = json.loads(self.rfile.read(n) or b"{}")
            prompt = str(req.get("prompt", ""))[:1500]
            if not prompt:
                return self._json(400, {"error": "prompt mangler"})
            w, h = snap(req.get("width", 1344)), snap(req.get("height", 768))
            seed = int(req.get("seed", int(time.time())))
            steps = max(3, min(12, int(req.get("steps", 6))))
            guidance = float(req.get("guidance", 2.0))
            hires = max(1.0, min(1.75, float(req.get("hires", 1.0) or 1.0)))
            t0 = time.time()
            with gen_lock:
                # Ligger lydmodellen inne, byttes den ut med bildemodellen først (ca. 20–30 s).
                ensure_image()
                img = _generate_hires(prompt, req.get("negative"), w, h, seed, steps, guidance, hires)
            buf = io.BytesIO()
            img.save(buf, format="JPEG", quality=93)
            data = buf.getvalue()
            log(f"{img.width}x{img.height} {steps} steg på {time.time() - t0:.2f}s (VRAM topp {status['vram_peak_mb']} MB): {prompt[:60]}")
            self._send(data, "image/jpeg")
        except Exception as e:  # noqa: BLE001
            traceback.print_exc()
            self._json(500, {"error": f"{type(e).__name__}: {e}"})

    def _depth(self):
        # Virker uavhengig av bildemodellen (som kan laste ennå).
        try:
            n = int(self.headers.get("Content-Length", "0"))
            if n <= 0 or n > 64 * 1024 * 1024:
                return self._json(400, {"error": "bildet mangler eller er for stort"})
            data = self.rfile.read(n)
            with depth_lock:
                png = _depth_png(data)
            self._send(png, "image/png")
        except Exception as e:  # noqa: BLE001
            traceback.print_exc()
            self._json(500, {"error": f"{type(e).__name__}: {e}"})

    def _sound_load(self):
        st = status["sound"]
        if not st["installed"]:
            return self._json(400, {"error": "Lydmodellen er ikke installert (kjør install-gpu.bat på nytt)."})
        if not st["loaded"] and st["stage"] not in ("downloading", "loading"):
            st["stage"] = "queued"
            st["error"] = None
            threading.Thread(target=_load_sound_bg, daemon=True).start()
        self._json(200, st)

    def _sound(self):
        try:
            n = int(self.headers.get("Content-Length", "0"))
            req = json.loads(self.rfile.read(n) or b"{}")
            prompt = " ".join(str(req.get("prompt", "")).split())[:600]
            if not prompt:
                return self._json(400, {"error": "prompt mangler"})
            seconds = max(0.5, min(30.0, float(req.get("seconds", 10))))
            seed = int(req.get("seed", 0)) & 0x7FFFFFFF
            steps = max(8, min(100, int(req.get("steps", 50))))
            cfg = max(1.0, min(8.0, float(req.get("cfg", 4.0))))
            negative = " ".join(str(req.get("negative", "")).split())[:300]
            t0 = time.time()
            with gen_lock:
                ensure_sound()
                x, sr = _sound(prompt, seconds, seed, steps, cfg, negative)
            data = _wav_bytes(x, sr)
            log(f"Lyd {seconds:.1f}s, {steps} steg på {time.time() - t0:.1f}s (VRAM topp {status['vram_peak_mb']} MB): {prompt[:60]}")
            self._send(data, "audio/wav")
        except Exception as e:  # noqa: BLE001
            traceback.print_exc()
            self._json(500, {"error": f"{type(e).__name__}: {e}"})


def soundtest():
    """Laster (og første gang laster ned) lydmodellen og lager gpu/soundtest.wav."""
    status["sound"]["installed"] = _sound_code_ok()
    if not status["sound"]["installed"]:
        log("FEIL: lydkoden mangler (gpu/moss_soundeffect_v2) eller pakkene einops/ftfy er ikke installert.")
        sys.exit(1)
    with gen_lock:
        ensure_sound()
        for name, prompt, secs in (
            ("soundtest", "Busy city street ambience, cars passing by on wet asphalt, distant car horns.", 10.0),
            ("soundtest-sfx", "A heavy wooden door creaks open slowly, then slams shut.", 4.0),
        ):
            t0 = time.time()
            x, sr = _sound(prompt, secs, 7, 50, 4.0, "music, melody, singing")
            path = os.path.join(HERE, f"{name}.wav")
            with open(path, "wb") as f:
                f.write(_wav_bytes(x, sr))
            log(f"Lydtest {secs:.0f}s OK på {time.time() - t0:.1f}s (VRAM topp {status['vram_peak_mb']} MB) -> {path}")


def selftest():
    load_model()
    if not status["ready"]:
        log("FEIL:", status["error"])
        sys.exit(1)
    for i, (w, h) in enumerate([(1344, 768), (768, 1344)]):
        t0 = time.time()
        img = _generate(
            "ancient roman legion marching through fog at dawn, historical oil painting, dramatic lighting",
            DEFAULT_NEGATIVE, w, h, 42 + i, 6, 2.0,
        )
        path = os.path.join(HERE, f"selftest-{i}.jpg")
        img.save(path, quality=92)
        log(f"Selvtest {w}x{h} OK på {time.time() - t0:.2f}s -> {path}")
    # Dybdemodellen (3D-effekten) lastes også ned nå, så første video slipper å vente på den.
    try:
        t0 = time.time()
        with open(os.path.join(HERE, "selftest-0.jpg"), "rb") as f:
            png = _depth_png(f.read())
        log(f"Selvtest dybdekart OK på {time.time() - t0:.2f}s ({len(png) // 1024} KB)")
    except Exception as e:  # noqa: BLE001
        log("Dybdekart feilet (videoene får vanlig kamerabevegelse):", f"{type(e).__name__}: {e}")


def hirestest():
    """Lager gpu/hirestest-*.jpg: vanlig bilde, bare forstørret, og skarpet med modellen (for å sammenligne)."""
    from PIL import Image

    load_model()
    if not status["ready"]:
        log("FEIL:", status["error"])
        sys.exit(1)
    prompt = (
        "medieval castle courtyard with stone walls, wooden carts and banners, late afternoon, "
        "flat 2D cartoon background illustration, bold black outlines, simple shapes, flat vibrant colors, no people"
    )
    neg = "people, person, human, character, face, animal, text, watermark, logo, letters, photo, 3d render, blurry, lowres"
    with gen_lock:
        t0 = time.time()
        img = _generate(prompt, neg, 1344, 768, 1234, 6, 2.0)
        log(f"Vanlig 1344x768 på {time.time() - t0:.2f}s (VRAM topp {status['vram_peak_mb']} MB)")
        img.save(os.path.join(HERE, "hirestest-0-base.jpg"), quality=93)
        img.resize((2016, 1152), Image.LANCZOS).save(os.path.join(HERE, "hirestest-1-upscaled.jpg"), quality=93)
        variants = [(0.5, 10)]
        if os.environ.get("HIRES_VARIANTS"):
            variants = [tuple(float(x) for x in v.split(":")) for v in os.environ["HIRES_VARIANTS"].split(",")]
        for strength, steps in variants:
            t0 = time.time()
            big = _refine(img, prompt, neg, 1234, 1.5, 2.0, strength=strength, steps=int(steps))
            log(f"Skarpet {big.width}x{big.height} (styrke {strength}, {int(steps)} steg) på {time.time() - t0:.2f}s (VRAM topp {status['vram_peak_mb']} MB)")
            suffix = "" if len(variants) == 1 else f"-{strength}-{int(steps)}"
            big.save(os.path.join(HERE, f"hirestest-2-sharp{suffix}.jpg"), quality=93)


def main():
    if "--selftest" in sys.argv:
        return selftest()
    if "--hirestest" in sys.argv:
        return hirestest()
    if "--soundtest" in sys.argv:
        return soundtest()
    status["sound"]["installed"] = _sound_code_ok()
    try:
        status["sound"]["downloaded"] = _sound_dir() is not None
    except Exception:  # noqa: BLE001
        status["sound"]["downloaded"] = False
    threading.Thread(target=load_model, daemon=True).start()
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    log(f"Lytter på http://{HOST}:{PORT}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
