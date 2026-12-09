"""Build a cnweb import job from a local Japanese audio/video file with reuse rights."""
import argparse
import json
import os
import sys
import tempfile
import wave
from importlib.metadata import version
from pathlib import Path
from urllib.parse import urlparse


def https(value):
    parsed = urlparse(value)
    if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
        raise argparse.ArgumentTypeError("Use an HTTPS source or permission URL")
    return value


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("media", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--source", required=True, type=https)
    parser.add_argument("--permission", required=True, type=https)
    parser.add_argument("--reviewer", required=True)
    parser.add_argument("--reason", choices=["NO_CAPTIONS", "NO_AUTHORIZED_CAPTIONS"], required=True)
    parser.add_argument("--timeline", choices=["episode", "video"], default="video")
    parser.add_argument("--device", choices=["auto", "cpu", "cuda"], default="auto")
    parser.add_argument("--model")
    args = parser.parse_args()
    if not args.media.is_file() or not args.reviewer.strip():
        parser.error("Supply a local media file and a reviewer")
    if args.output.exists():
        parser.error("Use a new output file")

    from ctranslate2 import get_cuda_device_count
    from faster_whisper.audio import decode_audio
    import numpy as np

    device = ("cuda" if get_cuda_device_count() else "cpu") if args.device == "auto" else args.device
    model = args.model or ("large-v3" if device == "cuda" else "small")
    os.environ.update(ASR_ENGINE="faster-whisper", ASR_DEVICE=device, ASR_MODEL=model,
                      ASR_COMPUTE_TYPE="float16" if device == "cuda" else "int8")
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
    from app.pipeline.asr import transcribe

    audio = decode_audio(str(args.media), sampling_rate=16000)
    if not len(audio):
        parser.error("The file has no decodable audio")
    with tempfile.TemporaryDirectory() as directory:
        wav = Path(directory) / "speech.wav"
        with wave.open(str(wav), "wb") as output:
            output.setparams((1, 2, 16000, 0, "NONE", "not compressed"))
            output.writeframes((np.clip(audio, -1, 1) * 32767).astype("<i2").tobytes())
        segments = transcribe(str(wav), "ja", duration=len(audio) / 16000)["segments"]
    cues = [{"startMs": round(segment["start"] * 1000), "endMs": round(segment["end"] * 1000),
             "text": segment["text"]} for segment in segments
            if segment["text"].strip() and round(segment["end"] * 1000) > round(segment["start"] * 1000)]
    if not 1 <= len(cues) <= 2000:
        parser.error("Expected 1–2000 valid Japanese cues. Review the source or split the audio.")
    job = {"sourceType": "AUTHORIZED_ASR", "sourceUrl": args.source, "rightsUrl": args.permission,
           "reviewer": args.reviewer, "asrReason": args.reason, "language": "ja", "format": "json",
           "timeline": args.timeline, "content": {"cues": cues, "engine": "faster-whisper",
                                                  "engineVersion": version("faster-whisper"), "model": model}}
    with args.output.open("x", encoding="utf-8") as output:
        json.dump(job, output, ensure_ascii=False, indent=2)
    print(json.dumps({"cues": len(cues), "device": device, "model": model}))


if __name__ == "__main__":
    main()
