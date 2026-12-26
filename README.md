# yaptap

**Tap Space. Yap. The words appear in your Claude Code prompt.**

![Dictating a prompt: gray words appear live, then turn normal](docs/demo.gif)

Local voice dictation for Claude Code. Live text, your own speech-to-text model. With the reference backend, audio stays on your machine.

## Install

Needs Claude Code 2.1.353+, `bash`, `curl`, `ffmpeg`, python3 3.9+. The reference model is English only, CPU, about 480 MB (1.2 GB free disk for setup).

```bash
claude plugin install yaptap --marketplace ashishbinu/yaptap
git clone https://github.com/ashishbinu/yaptap
bash yaptap/backends/parakeet/setup.sh
```

The built-in `/voice` also uses Space. Run `/voice off` first. On macOS, allow your terminal to use the microphone.

## Use

| Do | Result |
|---|---|
| Space on an empty prompt (or the mic button, or `/dictate`) | Start. Same again to stop. |
| Say "slash code review" | Types `/code-review`, if that command exists. |
| Press Enter | Sends the prompt and ends recording. |
| Say "enter", then 1 second of quiet | Sends the prompt. Needs `autoSubmit`. |

A recording stops after 300 seconds with the default recorder.

## Settings

Change them in `/config`.

| Field | Default | Meaning |
|---|---|---|
| `backendUrl` | `http://127.0.0.1:8766/` | HTTP speech backend. |
| `backendCommand` | empty | Command backend. Replaces `backendUrl`. |
| `startCommand` | empty | Starts the HTTP backend. Empty uses the reference `start.sh`. |
| `recorder` | empty | Command that writes raw audio to stdout. Empty uses `ffmpeg`. |
| `autoSubmit` | off | Send on a spoken "enter". A misheard prompt is sent as heard. |
| `micIcon` | `nerd-font` | Use `text` if you see a box. |
| `debugLog` | empty | Log file path. The log holds your dictated words. |

## Your own model

Any HTTP server or command can be the backend. See [docs/backends.md](docs/backends.md). A whisper.cpp example is in `backends/whisper-cpp/` (not tested with a real install).

## Development

```bash
claude plugin test .
bash scripts/test-listen.sh
```

## License

Code: [MIT](LICENSE). Reference model: [NVIDIA Parakeet TDT 0.6B v2](https://huggingface.co/nvidia/parakeet-tdt-0.6b-v2), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), downloaded by `setup.sh` as an int8 ONNX export from [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx).
