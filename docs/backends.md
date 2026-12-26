# Backend interface

A backend turns audio into text. yaptap calls the backend while you record. This page defines the interface.

## Audio format

- Raw PCM. No header.
- Signed 16-bit little-endian samples.
- 16000 Hz sample rate.
- 1 channel (mono).

The byte count can be odd when yaptap reads a file that is still growing. Drop a trailing odd byte.

## When yaptap calls the backend

- About every 150 ms while recording. Each call during recording is a live update.
- One call runs at a time. The next call starts after the previous one returns.
- Each call sends the whole recording so far. The backend gets growing prefixes of the same audio.
- A failed live update is skipped without a message. The next live update tries again.
- The final call runs when you stop with Space, the mic button, or `/dictate`.
- Sending the prompt or emptying the box ends the recorder with no final call. Exiting Claude does the same.

Reply time sets how live the text feels. A slow backend makes the text update slowly. Cache the results for finished parts. The reference server does this.

## The reply

- Reply with the transcript of all audio given, not only the new audio.
- Use plain UTF-8 text.
- One line is preferred. yaptap trims the text.
- Empty text means no words yet.

## HTTP backend (`backendUrl`)

- `POST <url>` sends the audio as the body. Set `Content-Type: application/octet-stream`. The backend replies with the text as the body. A status of 400 or more is a failure.
- Timeout: 30 seconds per POST.
- `GET <url>` with any status below 400 means the backend is up. The check uses `curl -f` and a 2 second timeout. yaptap runs this check before it records. If the check fails and a start command exists, yaptap runs the start command and waits up to 30 seconds.
- `startCommand` applies to the HTTP backend only. With `backendCommand` set, yaptap runs no health check and no start command.

## Command backend (`backendCommand`)

- yaptap runs the command with `sh -c`.
- Audio arrives on stdin.
- The transcript goes to stdout.
- Exit code 0 means success. Any non-zero exit code is a failure.
- yaptap starts the command again on every call. A model that loads slowly makes the live text slow. In that case, use an HTTP server that keeps the model loaded.
- `scripts/listen.sh` sets no timeout of its own. yaptap stops waiting after 40 seconds for a live update and 60 seconds at stop. Keep each call short.

## Recorder (`recorder`)

- The recorder is a command. It writes raw audio in the format above to stdout. It runs until it gets SIGTERM.
- yaptap runs the recorder in its own process group. It stops the whole group.
- The recorder should stop by itself after a time limit. The default recorder stops after 300 seconds.

Example with a 300 second limit on Linux:

```
timeout 300 arecord -q -f S16_LE -r 16000 -c 1 -t raw
```

`timeout` sends SIGTERM when the time ends.

## Template: minimal HTTP backend

This is a template. Replace `transcribe()` with a call to your model. The template uses only the Python standard library. It reads the request body by its `Content-Length` header.

```python
#!/usr/bin/env python3
# TEMPLATE: replace transcribe() with a call to your model.
import http.server

def transcribe(pcm_bytes: bytes) -> str:
    """Return the transcript of 16 kHz, 16-bit, mono PCM."""
    raise NotImplementedError("fill in your model here")

class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        self.send_response(200)
        self.end_headers()

    def do_POST(self):
        pcm = self.rfile.read(int(self.headers["Content-Length"]))
        pcm = pcm[: len(pcm) - len(pcm) % 2]  # drop a trailing odd byte
        text = transcribe(pcm).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(text)))
        self.end_headers()
        self.wfile.write(text)

# one request at a time, like the reference server
http.server.HTTPServer(("127.0.0.1", 8766), Handler).serve_forever()
```

## Pointers

- `backends/parakeet/`: the reference HTTP backend. It keeps the model loaded. It cuts long audio at pauses and caches finished parts.
- `backends/whisper-cpp/whisper-cpp.sh`: an example command backend for whisper.cpp's `whisper-cli`. It is not tested with a real whisper.cpp install.
