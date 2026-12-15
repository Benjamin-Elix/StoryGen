"""Bygger instrumentpakken assets/orchestra/ (én lydfil + en liste) av de frie opptakene VSCO 2 CE og VCSL
(Versilian Studios, CC0 – fri bruk, også kommersielt). Kjøres bare når pakken skal endres:
  python scripts/dev/build-orchestra.py <mappe med VSCO-2-CE og VCSL>
Hver tone måles, så den spilles rent selv om opptaket er litt surt."""
import glob, json, os, re, subprocess, sys
import librosa, numpy as np, soundfile as sf

SRC, OUT = sys.argv[1], os.path.join(os.path.dirname(__file__), "..", "..", "assets", "orchestra")
SR = 44100
NOTE = {"C": 0, "C#": 1, "D": 2, "D#": 3, "E": 4, "F": 5, "F#": 6, "G": 7, "G#": 8, "A": 9, "A#": 10, "B": 11}
V, S = "VSCO-2-CE/", "VCSL/"
P1 = V + "VSCO 1 Percussion/"
# id: (filer, lengde i s, maks antall toner, loop, nivå)
TONAL = {
    "violins": (V + "Strings/Violin Section/susVib/*_v1.wav", 5.5, 9, True),
    "violinsF": (V + "Strings/Violin Section/susVib/*_v2.wav", 5.0, 9, True),
    "violinsTrem": (V + "Strings/Violin Section/Trem/*_v1.wav", 4.5, 9, True),
    "violinsSpic": (V + "Strings/Violin Section/Spic/*_v2_rr1.wav", 0.7, 11, False),
    "violas": (V + "Strings/Viola Section/susvib/*_v1_1.wav", 5.0, 9, True),
    "cellos": (V + "Strings/Cello Section/susvib/*_v1_1.wav", 5.5, 11, True),
    "cellosF": (V + "Strings/Cello Section/susvib/*_v3_1.wav", 4.5, 9, True),
    "cellosTrem": (V + "Strings/Cello Section/trem/*_v2_1.wav", 4.0, 9, True),
    "cellosSpic": (V + "Strings/Cello Section/spic/*_v2_RR1.wav", 0.8, 12, False),
    "cellosPizz": (V + "Strings/Cello Section/pizzT/*_v2_RR1.wav", 1.3, 11, False),
    "bass": (V + "Strings/Solo Contrabass/SusVib/*_v1_rr1.wav", 5.0, 8, True),
    "bassPizz": (V + "Strings/Solo Contrabass/Pizz/*_v3_rr1.wav", 1.8, 8, False),
    "violin": (V + "Strings/Solo Violin/Arco Vib/*_p.wav", 5.0, 9, True),
    "harp": (V + "Strings/Harp/*.wav", 3.5, 14, False),
    "horn": (V + "Brass/F Horn/sus/*_v2_1.wav", 4.0, 9, True),
    "hornF": (V + "Brass/F Horn/sus/*_v4_1.wav", 3.5, 7, True),
    "trombone": (V + "Brass/Tenor Trombone/sus/*_v2_1.wav", 3.5, 8, True),
    "flute": (V + "Woodwinds/Flute/susvib/*_1.wav", 4.5, 9, True),
    "oboe": (V + "Woodwinds/Oboe/Vib/*_v1_Main.wav", 4.5, 9, True),
    "recorder": (S + "Aerophones/Edge-blown Aerophones/Baroque Tenor Recorder/SusVib/*.wav", 4.0, 9, True),
    "zither": (S + "Chordophones/Zithers/Dan Tranh/Normal/*_f_1.wav", 3.0, 16, False),
    "zitherVib": (S + "Chordophones/Zithers/Dan Tranh/Vibrato/*_mf_1.wav", 3.2, 16, False),
    "zitherTrem": (S + "Chordophones/Zithers/Dan Tranh/Tremolo/*.wav", 4.0, 8, True),
    "piano": (V + "Keys/Upright Nr1/*_mf_RR1.wav", 4.5, 14, False),
    "pianoSoft": (V + "Keys/Upright Nr1/*_pp_RR1.wav", 4.5, 12, False),
    "vibes": (S + "Idiophones/Struck Idiophones/Vibraphone/Bowed/*.wav", 6.0, 6, True),
    "glass": (S + "Idiophones/Friction Idiophones/Wine Glasses/Sustains/Slow/*.wav", 6.0, 4, True),
}
HITS = {
    "taiko": ([P1 + "drums/other/ethnic/giant/mallet/*_ff_*.wav", P1 + "drums/other/ethnic/giant/mallet/*_f_*.wav"], 1.6, 3),
    "taikoSoft": ([P1 + "drums/other/ethnic/giant/hand/*_mp_*.wav", P1 + "drums/other/ethnic/giant/mallet/*_mf_*.wav"], 1.3, 3),
    "taikoStick": ([P1 + "drums/other/ethnic/giant/sticks/*_f_*.wav", P1 + "drums/other/ethnic/giant/sticks/*_mf_*.wav"], 1.3, 3),
    "taikoRim": ([P1 + "drums/other/ethnic/giant/*rimshot*.wav"], 0.8, 3),
    "tom": ([P1 + "drums/tenor/tenor_lower/*_f_*.wav", P1 + "drums/tenor/tenor_lower/*_mf_*.wav"], 1.4, 4),
    "tomHigh": ([P1 + "drums/tenor/tenor_higher/*_f_*.wav"], 1.2, 2),
    "bassDrum": ([S + "Membranophones/Struck Membranophones/Bass Drum 2/bassdrum_hit_ff.wav", S + "Membranophones/Struck Membranophones/Bass Drum 2/bassdrum_hit_mf2.wav"], 3.5, 2),
    "frame": ([S + "Membranophones/Struck Membranophones/Frame Drum/HDrumL_Hit_v3*.wav", S + "Membranophones/Struck Membranophones/Frame Drum/HDrumL_Hit_v2*.wav"], 1.6, 3),
    "frameSmall": ([S + "Membranophones/Struck Membranophones/Frame Drum/HDrumS_Hit_v3*.wav"], 1.0, 2),
    "gong": ([P1 + "varMetal/Gong/gong_hit_f.wav", P1 + "varMetal/Gong/gong_hit_mf.wav"], 11, 2),
    "gongSoft": ([P1 + "varMetal/Gong/gong_hit_pp.wav"], 8, 1),
    "wood": ([S + "Idiophones/Struck Idiophones/Woodblock/wood_click_f_*.wav", S + "Idiophones/Struck Idiophones/Woodblock/wood_click_mp.wav"], 0.6, 3),
    "slit": ([S + "Idiophones/Struck Idiophones/Slit Drum/LogDrumLo_MedM_v3*.wav", S + "Idiophones/Struck Idiophones/Slit Drum/LogDrumHi_MedM_v3*.wav"], 1.2, 2),
    "bells": ([S + "Idiophones/Struck Idiophones/Hand Bells, Nepalese/*.wav"], 3.0, 3),
    "cymbal": ([S + "Idiophones/Struck Idiophones/Suspended Cymbal 1/susCymb1_hit_f1.wav"], 6, 1),
    "cymbalSoft": ([S + "Idiophones/Struck Idiophones/Suspended Cymbal 1/susCymb1_hit_mp1.wav"], 5, 1),
    "glissUp": ([S + "Chordophones/Zithers/Dan Tranh/Gliss/Gliss_Up_Med_mf_1.wav", S + "Chordophones/Zithers/Dan Tranh/Gliss/Gliss_Up_Med_ff_1.wav"], 5, 2),
    "glissDown": ([S + "Chordophones/Zithers/Dan Tranh/Gliss/Gliss_Dwn_Med_mf_1.wav", S + "Chordophones/Zithers/Dan Tranh/Gliss/Gliss_Dwn_Med_ff_1.wav"], 5, 2),
}
# Opptak som bygger opp mot et slag: toppen måles, så den kan legges nøyaktig på hendelsen.
RISES = {
    "cymbalRise": ([S + "Idiophones/Struck Idiophones/Suspended Cymbal 1/susCymb1_cresc_4s.wav"], 9),
    "cymbalRiseShort": ([S + "Idiophones/Struck Idiophones/Suspended Cymbal 1/susCymb1_cresc_1.5s.wav"], 6),
    "drumRise": ([S + "Membranophones/Struck Membranophones/Bass Drum 2/bassdrum_cresc_med.wav"], 9),
}

def load(f):
    y, sr = sf.read(os.path.join(SRC, f), always_2d=True, dtype="float32")
    if sr != SR: y = np.stack([librosa.resample(y[:, c], orig_sr=sr, target_sr=SR) for c in range(y.shape[1])], 1)
    return np.repeat(y, 2, 1) if y.shape[1] == 1 else y[:, :2]

def onset(y, thr):
    m = np.abs(y).max(1); k = np.argmax(m > m.max() * thr)
    return max(0, k - 60)

def pitch(y, guess):
    m = y.mean(1)[int(SR * .15):int(SR * 2.2)]
    lo, hi = 440 * 2 ** ((guess - 69 - 13) / 12), 440 * 2 ** ((guess - 69 + 30) / 12)
    f, v, p = librosa.pyin(m, fmin=max(25, lo), fmax=min(4200, hi), sr=SR, frame_length=4096 if guess > 45 else 8192)
    f = f[v & ~np.isnan(f)]
    return 69 + 12 * np.log2(np.median(f) / 440) if len(f) > 4 else None

out, index, at = [], {}, 0
def add(y, fade):
    global at
    n = min(len(y), int(fade * SR)); y = y.copy(); y[-n:] *= np.linspace(1, 0, n)[:, None] ** 1.5
    out.append(y); out.append(np.zeros((441, 2), np.float32)); a = at; at += len(y) + 441
    return a, len(y)

def files(p):
    r = []
    for q in (p if isinstance(p, list) else [p]): r += sorted(glob.glob(os.path.join(glob.escape(SRC), q)))
    return [os.path.relpath(f, SRC) for f in r]

for name, (pat, dur, most, loop) in TONAL.items():
    got = []
    for f in files(pat):
        m = re.search(r"(?:^|_)([A-G]#?)(-?\d)(?:_|\.)", os.path.basename(f))
        if m: got.append((12 * (int(m[2]) + 1) + NOTE[m[1]], f))
    got = [g for i, g in enumerate(sorted(got)) if i == 0 or g[0] != sorted(got)[i - 1][0]]
    if len(got) > most: got = [got[round(i * (len(got) - 1) / (most - 1))] for i in range(most)]
    zones = []
    for g, f in got:
        y = load(f); y = y[onset(y, .03):]; p = pitch(y, g)
        if p is None: print("  ingen tone:", f); continue
        o = round((p - g) / 12) * 12  # opptakene er merket en oktav for lavt i noen av settene
        if abs(p - g - o) > .7: print("  avviker:", f, round(p - g, 2)); continue
        y = y[:int(dur * SR)]
        e = np.sqrt((y[int(.1 * SR):int(min(dur, 1.6) * SR)] ** 2).mean()) + 1e-6
        y = y * (.1 / e) if loop else y * (.5 / (np.abs(y).max() + 1e-6))
        a, n = add(y, .5 if loop else min(.6, dur * .4))
        zones.append({"m": round(float(p), 3), "a": a, "n": n})
    index[name] = {"loop": loop, "z": sorted(zones, key=lambda z: z["m"])}
    print(name, len(zones), [round(z["m"]) for z in index[name]["z"]])
for name, (pat, dur, most) in HITS.items():
    z = []
    for f in files(pat)[:most]:
        y = load(f); y = y[onset(y, .04):][:int(dur * SR)]; y = y * (.7 / np.abs(y).max()); a, n = add(y, dur * .35); z.append({"a": a, "n": n})
    index[name] = {"hit": True, "z": z}; print(name, len(z))
for name, (pat, dur) in RISES.items():
    y = load(files(pat)[0])[:int(dur * SR)]; y = y * (.7 / np.abs(y).max())
    e = np.convolve(np.abs(y).max(1), np.ones(2205) / 2205, "same"); a, n = add(y, 1.5)
    index[name] = {"hit": True, "rise": int(np.argmax(e)), "z": [{"a": a, "n": n}]}; print(name, round(np.argmax(e) / SR, 2))
y = np.concatenate(out); os.makedirs(OUT, exist_ok=True)
sf.write("/tmp/orchestra.wav", y, SR, subtype="PCM_16")
subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", "/tmp/orchestra.wav", "-c:a", "libvorbis", "-q:a", "5", os.path.join(OUT, "orchestra.ogg")], check=True)
json.dump({"sampleRate": SR, "length": len(y), "license": "CC0 – VSCO 2 Community Edition og VCSL, Versilian Studios LLC", "instruments": index}, open(os.path.join(OUT, "orchestra.json"), "w"), separators=(",", ":"))
print("sekunder", round(len(y) / SR), "MB", round(os.path.getsize(os.path.join(OUT, "orchestra.ogg")) / 1e6, 1))
