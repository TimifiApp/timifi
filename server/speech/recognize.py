"""Local CPU inference. Binary frames arrive over stdin from the authenticated API."""
from io import BytesIO
import json
import struct
import sys

import av
import numpy as np
import sherpa_onnx
from download import HOME, WEIGHTS, valid

HZ = 16000

def setup():
    for name, digest in WEIGHTS.items():
        if not valid(HOME / name, digest):
            raise ValueError("Nava model missing or damaged")
    folder = HOME / "q8"
    return sherpa_onnx.OnlineRecognizer.from_transducer(
        tokens=str(folder / "tokens.txt"),
        encoder=str(folder / "encoder.int8.onnx"),
        decoder=str(folder / "decoder.int8.onnx"),
        joiner=str(folder / "joiner.int8.onnx"),
        num_threads=2, provider="cpu", feature_dim=80, sample_rate=HZ,
        decoding_method="modified_beam_search", max_active_paths=4,
        enable_endpoint_detection=False,
    )

def samples(buf):
    if buf.startswith(b'\x1aE\xdf\xa3'):
        fmt='matroska'
    elif buf[4:8]==b'ftyp':
        fmt='mov'
    elif buf.startswith(b'RIFF') and buf[8:12]==b'WAVE':
        fmt='wav'
    else:
        raise ValueError("format")
    chunks = []
    total = 0
    with av.open(BytesIO(buf),format=fmt,options={"protocol_whitelist":"pipe"}) as f:
        if len(f.streams.audio)!=1 or f.streams.video:
            raise ValueError("container")
        track=f.streams.audio[0]
        track.codec_context.thread_count=1
        resample=av.AudioResampler(format="flt",layout="mono",rate=HZ)
        for frame in f.decode(audio=0):
            for part in resample.resample(frame):
                total+=part.samples
                if total>HZ*47:
                    raise ValueError("length")
                chunks.append(part.to_ndarray().reshape(-1))
        chunks.extend(part.to_ndarray().reshape(-1) for part in resample.resample(None))
    if total<HZ//4:
        return None
    signal=np.concatenate(chunks)
    peak=float(np.max(np.abs(signal)))
    if not np.isfinite(peak) or peak < .001:
        return None
    return signal * min(6., .88/peak)

def transcribe(model, buf):
    signal=samples(buf)
    if signal is None:
        return ""
    stream=model.create_stream()
    for pos in range(0, len(signal), 5120):
        stream.accept_waveform(HZ,signal[pos:pos+5120])
        while model.is_ready(stream):
            model.decode_stream(stream)
    stream.accept_waveform(HZ,np.zeros(8000,dtype=np.float32))
    stream.input_finished()
    while model.is_ready(stream):
        model.decode_stream(stream)
    return model.get_result(stream).strip()

def serve():
    model=setup()
    pipe=sys.stdin.buffer
    while header:=pipe.read(4):
        size=struct.unpack(">I",header)[0]
        if size>8000000:
            return
        clip=pipe.read(size)
        if len(clip)!=size:
            return
        try:
            reply={"text":transcribe(model,clip)}
        except Exception:
            reply={"error":"DECODE"}
        del clip
        print(json.dumps(reply,ensure_ascii=True),flush=True)

if __name__=="__main__":
    serve()
