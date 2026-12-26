# yaptap

**Tap Space. Yap. The words appear in your Claude Code prompt.**

Local voice dictation for Claude Code. Bring your own speech-to-text model.

- **Local.** With the reference backend, audio and text stay on your machine.
- **Live.** Gray words appear while you speak, and turn normal when you stop.
- **Pluggable.** Any model works: an HTTP URL, or a command that reads audio and prints text.
- **Safe with your typing.** yaptap never overwrites text that you type.

## Quick start

You need Claude Code 2.1.353 or newer, `bash`, `curl`, `ffmpeg`, and python3 3.9 or newer. The model download is about 480 MB. See [What you need](#what-you-need).

```bash
# 1. Install the plugin
claude plugin install yaptap --marketplace ashishbinu/yaptap

# 2. Set up the reference speech backend (English, CPU)
git clone https://github.com/ashishbinu/yaptap
bash yaptap/backends/parakeet/setup.sh
```

3. Start Claude Code. Run `/voice off` if you use the built-in dictation.
4. Press Space on an empty prompt, speak, and press Space again.

## How it works

```
microphone -> recorder (ffmpeg) -> backend (your model) -> prompt box
```

About every 150 ms, yaptap sends the recording so far to the backend. The reply replaces the gray words.

## What it does

- Press Space on an empty prompt to start dictation. Press Space again to stop.
- You can also click the mic button above the prompt, or run `/dictate`, to start or stop dictation.
- While recording, the row above the prompt shows a red "● REC" and a stop square.
- Words appear in gray while you speak. They can change as you speak.
- When the recording ends, the words turn normal.
- Text already in the box stays. Dictation adds text after it.
- If you type or edit the box during dictation, yaptap stops writing. It never overwrites your text.
- Pressing Enter or emptying the box ends the recording.
- Say "slash" and a command name to type the command. "slash code review" types `/code-review`, when that command exists. It does not run it. With `autoSubmit` on, end with "enter" to run it.
- Say "enter" at the end and stay quiet for 1 second to send the prompt. This is optional and off by default. See [Settings](#settings).
- With the default recorder, a recording stops after 300 seconds.

## Use

| Key or word | Action |
|---|---|
| Space, on an empty prompt | Start dictation. Press Space again to stop. |
| Mic button, above the prompt | Start dictation. Click again to stop. |
| `/dictate` | Start dictation. Run it again to stop. |
| Enter | Send the prompt. This ends the recording. |
| Empty the box | Ends the recording. |
| "slash" and a command name | Types the command. "slash code review" types `/code-review`. It does not run it. |
| "enter" at the end, then 1 second of quiet | Send the prompt, or run the slash command. Works only when `autoSubmit` is on. |

## Built-in `/voice`

Claude Code has its own [voice dictation](https://code.claude.com/docs/en/voice-dictation). It also uses Space. Run `/voice off` before you use yaptap.

The built-in feature sends audio to Anthropic for transcription and needs a claude.ai account. yaptap uses the speech-to-text backend that you choose. With the reference backend, audio stays on your machine.

## What you need

- Claude Code 2.1.353 or newer.
- `bash`.
- `curl`, for HTTP backends.
- A recorder. The default recorder is `ffmpeg`.
  - Linux: ffmpeg records from the ALSA device `default`.
  - macOS: ffmpeg records from the avfoundation device `:default`. The terminal app needs microphone permission. Open System Settings > Privacy & Security > Microphone and allow it.
  - To use another recorder, set `recorder`. See [Settings](#settings).
- A speech-to-text backend. The reference backend needs:
  - python3 3.9 or newer
  - about 480 MB to download the model
  - about 1.2 GB of free disk space during setup. The 480 MB download and the unpacked model exist together while setup unpacks them. After setup, the model and the venv stay on disk.
  - a CPU. It runs on the CPU.
  - English only
- Other backends work through the backend interface. See [docs/backends.md](docs/backends.md).

## Other ways to install

In Claude Code:

```
/plugin install yaptap --marketplace ashishbinu/yaptap
```

From a local clone:

```
claude plugin marketplace add /path/to/yaptap
claude plugin install yaptap@yaptap
```

For development, load the plugin from a folder:

```
claude --plugin-dir /path/to/yaptap
```

## Set up a speech backend

### Reference backend

The reference backend is an HTTP server. It uses the NVIDIA Parakeet TDT 0.6B v2 model.

1. Clone the repository:

   ```
   git clone https://github.com/ashishbinu/yaptap
   cd yaptap
   ```

2. Run the setup script. It downloads the model, creates a Python virtual environment, and writes a start script:

   ```
   bash backends/parakeet/setup.sh
   ```

   The script installs into `~/.local/share/yaptap/parakeet`. That folder holds `server.py`, `model/`, `venv/`, and `start.sh`.

3. Start nothing by hand. When the server does not run, yaptap finds `start.sh` and starts it. No settings are needed.

The server listens on `127.0.0.1:8766` by default. To change the host, port, model folder, or thread count, run `start.sh` with options:

```
start.sh [--host H] [--port N] [--model DIR] [--threads N]
```

If you change the port, set `backendUrl` to match.

The server cuts long audio at pauses and caches finished parts. Live text for a long recording stays fast.

### Other backends

[docs/backends.md](docs/backends.md) defines the backend interface. It covers the audio format, when yaptap calls the backend, and the replies.

The repository includes one example command backend, `backends/whisper-cpp/whisper-cpp.sh`. It runs whisper.cpp's `whisper-cli`. It is not tested with a real whisper.cpp install. To use it, set `backendCommand`:

```
WHISPER_MODEL=$HOME/models/ggml-base.en.bin /path/to/yaptap/backends/whisper-cpp/whisper-cpp.sh
```

## Settings

Change settings in `/config`.

| Field | Default | Meaning |
|---|---|---|
| `backendUrl` | `http://127.0.0.1:8766/` | URL of the HTTP speech backend. |
| `backendCommand` | empty | Command backend. When set, yaptap uses it instead of `backendUrl`. |
| `startCommand` | empty | Command that starts the HTTP backend when it does not answer. Not used with `backendCommand`. Empty: yaptap uses `~/.local/share/yaptap/parakeet/start.sh`, if that file exists. |
| `recorder` | empty | Command that writes raw audio to stdout. Empty: `ffmpeg`. Linux example without ffmpeg: `arecord -q -f S16_LE -r 16000 -c 1 -t raw`. Example with sox: `rec -q -t raw -r 16000 -c 1 -b 16 -e signed-integer -`. |
| `autoSubmit` | off | Say "enter" at the end and stay quiet for 1 second. yaptap sends the prompt. Off by default: a misheard prompt is sent as heard, and Claude can act on it. |
| `micIcon` | `nerd-font` | `nerd-font` shows U+F130 from a Nerd Font. `text` shows the word "mic". Pick `text` when you see a box or a question mark. |
| `debugLog` | empty | Absolute file path for a debug log. Empty: no log. The log holds your dictated words. |

## Privacy

- With the reference backend, audio and text stay on your machine.
- Nothing goes to a server unless you configure a remote `backendUrl`.
- yaptap writes no debug log by default. Set `debugLog` to a file path to write one. The log holds your dictated words.

## Troubleshooting

| Message | Cause and fix |
|---|---|
| `speech backend not answering at <url>` | The check at the URL got no status below 400 within 2 seconds, and no start command ran. Check `backendUrl`. Run the start script by hand to see its errors. |
| `speech backend did not start at <url>` | yaptap ran the start command. The backend did not answer within 30 seconds. Run the start command by hand to see its errors. |
| `recorder not found: <name>` | The recorder is not installed or not on `PATH`. Install it, or fix the name in `recorder`. |
| `transcription failed` | The backend returned a status of 400 or more, or a non-zero exit code, or the recorder failed. The toast shows the last error line from the backend. If the recorder died with no audio, it shows the recorder's last error line. With no error line, it shows `transcription failed`. The recorder writes its error output to a temp file. A recorder that fails at once shows its error line in the toast. Test the backend by hand. See [docs/backends.md](docs/backends.md). |
| `no words heard` | The backend returned empty text. Check the microphone and the recorder. On macOS, check microphone permission. |

## Development

- `claude plugin test .` runs the tests for the mod logic. Run it in the repository root.
- `bash scripts/test-listen.sh` tests the recorder and backend glue. It needs no microphone. To also try an HTTP backend, set `TEST_URL` and `TEST_RAW`.
- `claude --plugin-dir /path/to/yaptap` loads a working copy of the plugin.
- [docs/backends.md](docs/backends.md) defines the backend interface.

## License

The code uses the MIT License. See [LICENSE](LICENSE).

The reference model has its own license. It is NVIDIA Parakeet TDT 0.6B v2, licensed under CC BY 4.0.

- Model card: https://huggingface.co/nvidia/parakeet-tdt-0.6b-v2
- License: https://creativecommons.org/licenses/by/4.0/

`setup.sh` downloads the model separately. The downloaded files are an int8 ONNX export made by the sherpa-onnx project (https://github.com/k2-fsa/sherpa-onnx). The export is a changed form of NVIDIA's model.
