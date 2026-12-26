#!/bin/bash
# listen.sh start|peek|stop|cancel <id>: record the microphone and ask the speech-to-text backend for the text so far.
# cancel ends the recorder without asking the backend.
# YAPTAP_URL       HTTP backend URL. Empty: http://127.0.0.1:8766/.
# YAPTAP_COMMAND   command backend, run with sh -c. Non-empty: used instead of the URL.
# YAPTAP_START     command that starts the HTTP backend. Empty: the parakeet start.sh if it exists.
# YAPTAP_RECORDER  command that writes raw audio to stdout until SIGTERM. Empty: ffmpeg.
# Audio: raw signed 16-bit little-endian PCM, 16000 Hz, 1 channel, no header.
# Exit: 0 ok; 1 error (reason on stderr); 3 recorder ended (peek only).
set -u
root=${TMPDIR:-/tmp}/yaptap-$(id -u)
dir=$root/${2:?usage: listen.sh start|peek|stop|cancel <id>}
url=${YAPTAP_URL:-http://127.0.0.1:8766/}
boot=${YAPTAP_START:-}
ref=${XDG_DATA_HOME:-$HOME/.local/share}/yaptap/parakeet/start.sh   # where backends/parakeet/setup.sh installs
[ -z "$boot" ] && [ -x "$ref" ] && boot=$ref
rec=${YAPTAP_RECORDER:-}
if [ -z "$rec" ]; then
  # 300 s cap: the recorder ends, peek exits 3, and the mod stops.
  if [ "$(uname)" = Darwin ]; then rec='ffmpeg -nostdin -loglevel error -f avfoundation -i :default -t 300 -ar 16000 -ac 1 -f s16le -flush_packets 1 -'
  else rec='ffmpeg -nostdin -loglevel error -f alsa -i default -t 300 -ar 16000 -ac 1 -f s16le -flush_packets 1 -'; fi
fi
ask() {   # print the transcript of the audio so far; nothing to read is not an error
  [ -s "$dir/a.raw" ] || return 0
  if [ -n "${YAPTAP_COMMAND:-}" ]; then sh -c "$YAPTAP_COMMAND" <"$dir/a.raw"
  else curl -sf --max-time 30 -H 'Content-Type: application/octet-stream' --data-binary @"$dir/a.raw" "$url"; fi
}
alive() { kill -0 "$(cat "$dir/pid" 2>/dev/null)" 2>/dev/null; }
end() {   # $1 = pid file; the recorder runs in its own process group, so its children end too
  local pid _
  pid=$(cat "$1" 2>/dev/null) || return 0
  [ -n "$pid" ] || return 0
  kill -TERM -- "-$pid" 2>/dev/null || return 0
  for _ in $(seq 50); do kill -0 -- "-$pid" 2>/dev/null || return 0; sleep 0.1; done
  kill -KILL -- "-$pid" 2>/dev/null
}
case ${1:-} in
start)
  # one microphone: end every recording a reload left behind (pid files under $root only; never pkill by name)
  for p in "$root"/*/pid; do [ -f "$p" ] && end "$p"; done
  rm -rf "$root"; mkdir -p -m 700 "$root" "$dir"
  prog=${rec%% *}
  case $prog in *=*) ;; *) command -v "$prog" >/dev/null || { echo "recorder not found: $prog" >&2; exit 1; } ;; esac
  if [ -z "${YAPTAP_COMMAND:-}" ] && ! curl -sf --max-time 2 "$url" >/dev/null; then
    [ -n "$boot" ] || { echo "speech backend not answering at $url" >&2; exit 1; }
    nohup sh -c "$boot" >/dev/null 2>&1 </dev/null &
    for _ in $(seq 30); do curl -sf --max-time 1 "$url" >/dev/null && break; sleep 1; done
    curl -sf --max-time 1 "$url" >/dev/null || { echo "speech backend did not start at $url" >&2; exit 1; }
  fi
  set -m   # job control: the recorder gets its own process group
  nohup sh -c "$rec" >"$dir/a.raw" 2>"$dir/log" </dev/null &
  echo $! >"$dir/pid"
  set +m
  sleep 0.1
  alive || { tail -1 "$dir/log" >&2; exit 1; }
  ;;
peek)
  if alive; then ask || exit 1
  else   # a dead recorder ends the recording, even when the backend fails
    ask
    [ -s "$dir/a.raw" ] || tail -1 "$dir/log" >&2
    exit 3
  fi ;;
stop)
  end "$dir/pid"
  if [ ! -s "$dir/a.raw" ] && [ -s "$dir/log" ]; then tail -1 "$dir/log" >&2; rm -rf "$dir"; exit 1; fi
  ask; rc=$?; rm -rf "$dir"; exit $rc ;;
cancel) end "$dir/pid"; rm -rf "$dir" ;;
*) echo "usage: listen.sh start|peek|stop|cancel <id>" >&2; exit 2 ;;
esac
