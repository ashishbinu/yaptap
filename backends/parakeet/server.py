# yaptap reference backend: local speech-to-text over HTTP. Model stays loaded.
# POST raw 16 kHz mono s16le (or a 16-bit mono WAV) to the URL; the reply is plain UTF-8 text.
# GET answers "ok" (health check). Model: NVIDIA Parakeet TDT 0.6B v2 int8 for sherpa-onnx,
# CC BY 4.0, English only. setup.sh downloads the model and installs the Python packages.
import argparse, io, os, sys, wave
from http.server import BaseHTTPRequestHandler, HTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
ap = argparse.ArgumentParser(description="yaptap reference backend (Parakeet TDT v2 int8)")
ap.add_argument("--host", default="127.0.0.1")
ap.add_argument("--port", type=int, default=8766)
ap.add_argument("--model", default=os.path.join(HERE, "model"), help="folder with the model files")
ap.add_argument("--threads", type=int, default=4)
args = ap.parse_args()
M = args.model
for f in ("encoder.int8.onnx", "decoder.int8.onnx", "joiner.int8.onnx", "tokens.txt"):
    if not os.path.isfile(os.path.join(M, f)):
        sys.exit(f"yaptap: model files missing in {M}; run setup.sh first")

import numpy as np
import sherpa_onnx

rec = sherpa_onnx.OfflineRecognizer.from_transducer(
    encoder=f"{M}/encoder.int8.onnx", decoder=f"{M}/decoder.int8.onnx",
    joiner=f"{M}/joiner.int8.onnx", tokens=f"{M}/tokens.txt",
    model_type="nemo_transducer", num_threads=args.threads)

RATE, STEP = 16000, 1600  # 100 ms
done = {}  # text of finished parts, so a growing recording only re-reads its newest part


def decode(a):
    s = rec.create_stream()
    s.accept_waveform(RATE, a.astype(np.float32) / 32768)
    rec.decode_stream(s)
    return s.result.text


def cut_at(a):
    """First 300 ms pause after 3 s, or 15 s if there is none. 0 = keep reading it whole."""
    for i in range(3 * RATE, len(a) - 3 * STEP, STEP):
        if np.sqrt(np.mean(a[i : i + 3 * STEP].astype(np.float32) ** 2)) < 400:
            return i + STEP + STEP // 2
    return 15 * RATE if len(a) > 15 * RATE else 0


def transcribe(a):
    parts = []
    while len(a) > 6 * RATE and (n := cut_at(a)):
        key = hash(a[:n].tobytes())
        if key not in done:
            if len(done) > 500:
                done.clear()
            done[key] = decode(a[:n])
        parts.append(done[key])
        a = a[n:]
    parts.append(decode(a))
    return " ".join(" ".join(parts).split())


class H(BaseHTTPRequestHandler):
    def reply(self, code, text):
        self.send_response(code)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.end_headers()
        self.wfile.write(text.encode())

    def do_GET(self):
        self.reply(200, "ok")

    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0)
        if not 0 < n <= 20_000_000:
            return self.reply(413, "bad size")
        data = self.rfile.read(n)
        if not data.startswith(b"RIFF"):  # raw 16 kHz mono s16le, sent while still recording
            rate, raw = 16000, data[: len(data) // 2 * 2]
        else:
            try:
                with wave.open(io.BytesIO(data)) as w:
                    if (w.getnchannels(), w.getsampwidth()) != (1, 2):
                        return self.reply(400, "need 16-bit mono")
                    rate, raw = w.getframerate(), w.readframes(w.getnframes())
            except (wave.Error, EOFError):
                return self.reply(400, "bad wav")
        try:
            a = np.frombuffer(raw, np.int16)
            if len(a) < rate // 10:  # under 100 ms: no words yet, and too short for the model
                return self.reply(200, "")
            text = transcribe(a) if rate == RATE else " ".join(decode(a).split())
        except Exception:  # e.g. audio shorter than the model needs
            return self.reply(500, "transcribe failed")
        self.reply(200, text)

    def log_message(self, *args):
        pass

HTTPServer((args.host, args.port), H).serve_forever()
