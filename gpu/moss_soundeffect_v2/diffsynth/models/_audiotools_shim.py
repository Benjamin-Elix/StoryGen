# StoryGen: liten erstatning for pakken descript-audiotools.
# MOSS-SoundEffect bruker bare BaseModel.load (til å laste DAC-lydkoderen) når den lager lyd;
# AudioSignal trengs kun til koding av eksisterende lydfiler (compress/decompress), som StoryGen ikke bruker.
# Slik slipper GPU-miljøet audiotools og alle pakkene den drar med seg (librosa, tensorboard m.fl.).
import inspect

import torch
from torch import nn


class AudioSignal:
    def __init__(self, *args, **kwargs):
        raise RuntimeError("AudioSignal (audiotools) finnes ikke i StoryGen – bare lydgenerering støttes.")

    @classmethod
    def load_from_file_with_ffmpeg(cls, *args, **kwargs):
        raise RuntimeError("AudioSignal (audiotools) finnes ikke i StoryGen – bare lydgenerering støttes.")


class BaseModel(nn.Module):
    """Samme filformat som audiotools.ml.BaseModel.load: {"state_dict": ..., "metadata": {"kwargs": ...}}."""

    @classmethod
    def load(cls, location, *args, strict=False, **kwargs):
        if not str(location).endswith((".pth", ".pt")):
            raise RuntimeError(f"Ukjent format for DAC-lydkoderen: {location}")
        model_dict = torch.load(location, map_location="cpu", weights_only=True)
        metadata = model_dict["metadata"]
        metadata["kwargs"].update(kwargs)
        keys = set(inspect.signature(cls).parameters.keys())
        for k in list(metadata["kwargs"].keys()):
            if k not in keys:
                metadata["kwargs"].pop(k)
        model = cls(*args, **metadata["kwargs"])
        res = model.load_state_dict(model_dict["state_dict"], strict=strict)
        # Koderdelen (encoder) brukes ikke når vi lager lyd; alt annet må finnes.
        missing = [k for k in res.missing_keys if not k.startswith("encoder.")]
        if missing:
            print(f"[gpu] Advarsel: DAC-lydkoderen mangler {len(missing)} vekter, f.eks. {missing[:3]}", flush=True)
        model.metadata = metadata
        return model
