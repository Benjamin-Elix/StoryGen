# MOSS-SoundEffect v2.0 (kopi til StoryGen)

Koden er hentet fra https://github.com/OpenMOSS/MOSS-TTS (mappen `moss_soundeffect_v2`) og er lisensiert
under Apache-2.0 (se `LICENSE`). Modellvektene lastes ned fra
https://huggingface.co/OpenMOSS-Team/MOSS-SoundEffect-v2.0 (Apache-2.0) til `gpu/models`.

Endringer gjort for StoryGen:

- Bare filene som trengs for å lage lyd er tatt med (ikke trening, eksport eller demoer).
- `diffsynth/models/_audiotools_shim.py` er ny: en liten erstatning for pakken `descript-audiotools`,
  som bare brukes til å laste lydkoderen (DAC). `diffsynth/models/dac_vae.py` importerer derfra i stedet.
- `torch.compile` slås av med `TORCHDYNAMO_DISABLE=1` (settes i `gpu/server.py`), fordi Triton ikke finnes på Windows.
