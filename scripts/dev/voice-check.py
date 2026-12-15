"""Måler stemmene uten å høre dem: naturlighet (UTMOS, 1-5) og om ordene kan forstås (Whisper).
Bruk:  python scripts/dev/voice-check.py <prosjektmappe> <verktøymappe>
Verktøymappa er utenfor repoet og må ha:
  SpeechMOS/   git clone https://github.com/tarepan/SpeechMOS
  utmos.pt     vektene til UTMOS22Strong (adressen står i SpeechMOS/hubconf.py)
  sherpa-onnx-whisper-small.en/   fra https://github.com/k2-fsa/sherpa-onnx/releases/tag/asr-models
  pip install torch librosa sherpa-onnx soundfile
Mål: snitt over 4,2 for hver stemme, ingen enkeltreplikk under 3,5, og bare navn og tall i listen over avvik."""
import difflib, json, os, re, sys
import librosa, numpy as np, sherpa_onnx, torch

proj, tools = sys.argv[1], sys.argv[2]
sys.path.insert(0, os.path.join(tools, "SpeechMOS"))
from speechmos.utmos22.strong.model import UTMOS22Strong

mos = UTMOS22Strong()
mos.load_state_dict(torch.load(os.path.join(tools, "utmos.pt"), map_location="cpu"))
mos.eval()
W = os.path.join(tools, "sherpa-onnx-whisper-small.en", "small.en-")
asr = sherpa_onnx.OfflineRecognizer.from_whisper(encoder=W + "encoder.int8.onnx", decoder=W + "decoder.int8.onnx", tokens=W + "tokens.txt", num_threads=2)
words = lambda s: re.sub(r"[^a-z0-9' ]", "", s.lower().replace("-", " ")).split()

p = json.load(open(os.path.join(proj, "project.json"), encoding="utf8"))
by = {}
for i, s in enumerate(p["script"]["scenes"], 1):
    a = p["assets"]["scenes"][s["id"]]
    y, sr = librosa.load(os.path.join(proj, a["audio"]), sr=16000, mono=True)
    st = asr.create_stream(); st.accept_waveform(sr, y); asr.decode_stream(st)
    w, g = words(s["narration"]), words(st.result.text)
    diff = [(" ".join(w[o[1]:o[2]]), " ".join(g[o[3]:o[4]])) for o in difflib.SequenceMatcher(None, w, g).get_opcodes() if o[0] != "equal"]
    if diff: print(f"scene {i}: skrevet/hørt {diff}")
    # Del scenen opp etter hvem som snakker (ordene har «who» når scenen har replikker).
    ws, k = a.get("words") or [], 0
    while k < len(ws):
        e = k
        while e + 1 < len(ws) and ws[e + 1].get("who") == ws[k].get("who"): e += 1
        part = y[max(0, int((ws[k]["start"] - .05) * sr)):int((ws[e]["end"] + .15) * sr)]
        if len(part) > sr * .3:
            with torch.no_grad(): by.setdefault(ws[k].get("who") or "narrator", []).append((float(mos(torch.from_numpy(part)[None], sr)), i))
        k = e + 1
for who, v in by.items():
    lo = min(v); print(f"{who:12s} naturlighet {np.mean([x[0] for x in v]):.2f}  lavest {lo[0]:.2f} (scene {lo[1]})")
