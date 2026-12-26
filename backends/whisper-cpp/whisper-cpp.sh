#!/usr/bin/env bash
# yaptap command backend example: speech-to-text with whisper.cpp.
# Reads raw audio on stdin (s16le, 16 kHz, mono, no header) and prints the transcript on stdout.
# Needs: whisper.cpp's whisper-cli on PATH, and a ggml model file.
# Example mod setting:
#   backendCommand = WHISPER_MODEL=$HOME/models/ggml-base.en.bin /path/to/whisper-cpp.sh
# yaptap calls this on every live update with the whole recording so far.
# Use a small model (tiny.en or base.en) so the live text stays responsive.
set -euo pipefail
: "${WHISPER_MODEL:?set WHISPER_MODEL to a ggml model file}"

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

# le16 V and le32 V print integer V as little-endian bytes.
le16() { printf "\\x$(printf %02x $(($1 & 255)))\\x$(printf %02x $((($1 >> 8) & 255)))"; }
le32() { le16 $(($1 & 65535)); le16 $((($1 >> 16) & 65535)); }

cat > "$tmp/a.raw"
n=$(wc -c < "$tmp/a.raw" | tr -d ' ')
n=$((n / 2 * 2))

# 44-byte WAV header, then the PCM data.
{
  printf 'RIFF'; le32 $((36 + n)); printf 'WAVE'
  printf 'fmt '; le32 16; le16 1; le16 1; le32 16000; le32 32000; le16 2; le16 16
  printf 'data'; le32 "$n"
  head -c "$n" "$tmp/a.raw"
} > "$tmp/a.wav"

out=$(whisper-cli -m "$WHISPER_MODEL" -f "$tmp/a.wav" -nt -np 2>/dev/null)
out=${out//'[BLANK_AUDIO]'/}  # whisper.cpp prints this marker for silence
out=$(printf '%s' "$out" | tr -s '[:space:]' ' ')
out=${out# }
out=${out% }
printf '%s\n' "$out"
