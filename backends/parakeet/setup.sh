#!/usr/bin/env bash
# Set up the yaptap Parakeet backend: copy server.py, download the model,
# make a Python venv, and write start.sh. Safe to run again.
# Usage: setup.sh [DIR]
# DIR default: ${XDG_DATA_HOME:-$HOME/.local/share}/yaptap/parakeet
set -euo pipefail

URL=https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8.tar.bz2
here=$(cd "$(dirname "$0")" && pwd)
DIR=${1:-${XDG_DATA_HOME:-$HOME/.local/share}/yaptap/parakeet}

# 1. Check the tools.
missing=""
for c in python3 curl tar bzip2; do
  command -v "$c" >/dev/null 2>&1 || missing="$missing $c"
done
if [ -n "$missing" ]; then
  echo "setup: missing tools:$missing" >&2
  exit 1
fi
if ! python3 -c 'import sys; sys.exit(sys.version_info < (3, 9))'; then
  echo "setup: python3 3.9 or newer is required" >&2
  exit 1
fi
echo "1/5 tools found"

# 2. Copy server.py.
mkdir -p "$DIR"
DIR=$(cd "$DIR" && pwd)
cp "$here/server.py" "$DIR/server.py"
echo "2/5 server.py copied to $DIR"

# 3. Download and unpack the model.
if [ -f "$DIR/model/tokens.txt" ]; then
  echo "3/5 model present"
else
  tmp=""
  trap '[ -z "$tmp" ] || rm -rf "$tmp"' EXIT
  tmp=$(mktemp -d "$DIR/.dl.XXXXXX")
  echo "3/5 downloading model (about 480 MB)"
  curl -fL --retry 3 -o "$tmp/model.tar.bz2" "$URL"
  tar -xjf "$tmp/model.tar.bz2" -C "$tmp"
  rm -rf "$DIR/model"
  mv "$tmp/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8" "$DIR/model"
  echo "3/5 model ready"
fi

# 4. Make the venv, then install the packages.
if [ ! -x "$DIR/venv/bin/python" ]; then
  python3 -m venv "$DIR/venv"
fi
if "$DIR/venv/bin/python" -c 'import sherpa_onnx, numpy' 2>/dev/null; then
  echo "4/5 packages present"
else
  "$DIR/venv/bin/python" -m pip install --quiet 'sherpa-onnx==2.0.4' numpy
  echo "4/5 packages installed"
fi

# 5. Write start.sh. DIR is set now; "$@" passes through at run time.
cat > "$DIR/start.sh" <<EOF
#!/bin/sh
cd "$DIR" && nohup venv/bin/python server.py "\$@" >server.log 2>&1 </dev/null &
EOF
chmod +x "$DIR/start.sh"
echo "5/5 start.sh written"

echo
echo "start:  $DIR/start.sh"
echo "url:    http://127.0.0.1:8766/"
echo "yaptap finds start.sh at the default DIR with no settings."
echo "For another DIR, set the mod's startCommand to $DIR/start.sh."
