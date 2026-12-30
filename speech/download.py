"""Fetch the pinned Apache-2.0 Nava Nano Q8 weights and attribution, never remote code."""
from pathlib import Path
from urllib.request import urlopen
import hashlib
import os
import shutil

BASE = "https://huggingface.co/Nimruz/Nava-Nano-v1/resolve/ec74c9f56dedba177ec3e685ac945868b60c88d6/"
WEIGHTS = {
    "q8/encoder.int8.onnx": "bd3109e2884bc24ede4c106a85bdc092c3e9fd9b1283190de17d50f81d1cb356",
    "q8/decoder.int8.onnx": "437b56fea3046342df20362a6dfb42cc0b252651c92615d203b03d67142168e8",
    "q8/joiner.int8.onnx": "f13b0cb908e8beddf161ec9f97279459a5856ca218c911e08c3b00e72f504705",
    "q8/tokens.txt": "fb632348a1aea97e363b5d525b66edd6f712789fc232ab5b9c02b79514e48fb4",
}
HOME = Path(os.environ.get("TIMIFI_SPEECH_ROOT") or Path(__file__).resolve().parents[1] / "data") / "nava"

def valid(path, digest):
    if not path.is_file():
        return False
    with path.open("rb") as src:
        return not digest or hashlib.file_digest(src, "sha256").hexdigest() == digest

def install():
    for name, digest in {**WEIGHTS,"LICENSE":None,"NOTICE":None}.items():
        target = HOME / name
        if valid(target, digest):
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        tmp = target.with_suffix(".part")
        print(f"Fetching {name}",flush=True)
        with urlopen(BASE+name,timeout=90) as response, tmp.open("wb") as f:
            shutil.copyfileobj(response, f)
        if not valid(tmp, digest):
            raise ValueError(f"Invalid download: {name}")
        tmp.replace(target)
    print("Nava Nano Q8 files verified.")

if __name__=="__main__":
    install()
