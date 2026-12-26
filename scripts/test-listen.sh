#!/bin/bash
# Tests listen.sh with fake recorders and fake backends. No microphone. No network unless TEST_URL is set.
# Stops at the first failed check (exit 1). Prints "ok <name>" for each passed check.
set -u
here=$(cd "$(dirname "$0")" && pwd)
listen=$here/listen.sh
TMPDIR=$(mktemp -d) || exit 1; export TMPDIR            # fresh dir: never touches the live mod's files
XDG_DATA_HOME=$(mktemp -d) || exit 1; export XDG_DATA_HOME
root=$TMPDIR/yaptap-$(id -u)
fix=$TMPDIR/fixture.raw
tok="31.$$"                                             # sleep time unique to this run: pgrep only sees our recorders
head -c 32000 /dev/zero >"$fix"

cleanup() {   # end every recorder group this run started, then remove the temp dirs
  for p in "$root"/*/pid; do [ -f "$p" ] && kill -KILL -- "-$(cat "$p")" 2>/dev/null; done
  rm -rf "$TMPDIR" "$XDG_DATA_HOME"
}
trap cleanup EXIT

fail() { echo "FAIL $1: $2" >&2; exit 1; }
reset() {   # defaults for every check; a check overrides what it needs
  unset YAPTAP_START YAPTAP_RECORDER
  export YAPTAP_URL=http://127.0.0.1:9/ YAPTAP_COMMAND='wc -c | tr -d " "'
}

# 1. command backend: start, peek, stop return the byte count
reset
export YAPTAP_RECORDER="cat $fix; sleep $tok"
bash "$listen" start c1 || fail "command backend" "start exit $?"
sleep 0.3
out=$(bash "$listen" peek c1) || fail "command backend" "peek exit $?"
[ "$out" = 32000 ] || fail "command backend" "peek printed '$out'"
out=$(bash "$listen" stop c1) || fail "command backend" "stop exit $?"
[ "$out" = 32000 ] || fail "command backend" "stop printed '$out'"
[ ! -e "$root/c1" ] || fail "command backend" "stop left $root/c1"
echo "ok command backend"

# 2. process group: stop ends the recorder and its children
reset
export YAPTAP_RECORDER="cat $fix; sleep $tok"
bash "$listen" start g2 || fail "process group" "start exit $?"
pid=$(cat "$root/g2/pid")
sleep 0.3
bash "$listen" stop g2 >/dev/null || fail "process group" "stop exit $?"
kill -0 -- "-$pid" 2>/dev/null && fail "process group" "group $pid still alive"
pgrep -f "sleep $tok" >/dev/null; [ $? -eq 1 ] || fail "process group" "sleep $tok still running"
echo "ok process group"

# 3. recorder ended: peek exits 3
reset
export YAPTAP_RECORDER="cat $fix; sleep 0.2"   # ends shortly after start (start checks at 0.1 s)
bash "$listen" start e3 || fail "recorder ended" "start exit $?"
sleep 0.5
bash "$listen" peek e3 >/dev/null; rc=$?
[ "$rc" -eq 3 ] || fail "recorder ended" "peek exit $rc, want 3"
bash "$listen" stop e3 >/dev/null
echo "ok recorder ended"

# 4. recorder missing: start exits 1 and names it
reset
export YAPTAP_RECORDER=no-such-recorder-xyz
err=$(bash "$listen" start m4 2>&1 >/dev/null); rc=$?
[ "$rc" -eq 1 ] || fail "recorder missing" "exit $rc, want 1"
case $err in *no-such-recorder-xyz*) ;; *) fail "recorder missing" "stderr: '$err'" ;; esac
echo "ok recorder missing"

# 5. backend down, no start command: start fails fast
reset
s0=$SECONDS
err=$(YAPTAP_RECORDER="cat $fix; sleep $tok" YAPTAP_COMMAND= YAPTAP_START= bash "$listen" start d5 2>&1 >/dev/null); rc=$?
[ "$rc" -eq 1 ] || fail "backend down" "exit $rc, want 1"
[ $((SECONDS - s0)) -le 5 ] || fail "backend down" "took more than 5 s"
case $err in *"not answering"*) ;; *) fail "backend down" "stderr: '$err'" ;; esac
echo "ok backend down"

# 6. reload: a second start ends the first recording
reset
export YAPTAP_RECORDER="cat $fix; sleep $tok"
bash "$listen" start A6 || fail "reload cleanup" "start A exit $?"
pa=$(cat "$root/A6/pid")
bash "$listen" start B6 || fail "reload cleanup" "start B exit $?"
kill -0 -- "-$pa" 2>/dev/null && fail "reload cleanup" "recorder of A still alive"
bash "$listen" stop B6 >/dev/null || fail "reload cleanup" "stop B exit $?"
echo "ok reload cleanup"

# 7. HTTP backend: only when TEST_URL is set (TEST_RAW: a raw 16 kHz s16le file)
if [ -z "${TEST_URL:-}" ]; then
  echo "skip http backend (TEST_URL not set)"
else
  reset
  export YAPTAP_URL=$TEST_URL YAPTAP_COMMAND=
  export YAPTAP_RECORDER="cat ${TEST_RAW:?set TEST_RAW to a raw audio file}; sleep $tok"
  bash "$listen" start h7 || fail "http backend" "start exit $?"
  sleep 0.3
  out=$(bash "$listen" peek h7) || fail "http backend" "peek exit $?"
  [ -n "$out" ] || fail "http backend" "empty transcript"
  bash "$listen" stop h7 >/dev/null || fail "http backend" "stop exit $?"
  echo "$out"
  echo "ok http backend"
fi

# 8. cancel: ends the recorder, prints nothing (no backend call), removes the dir
reset
export YAPTAP_RECORDER="cat $fix; sleep $tok"
bash "$listen" start x8 || fail "cancel" "start exit $?"
pid=$(cat "$root/x8/pid")
sleep 0.3
out=$(bash "$listen" cancel x8) || fail "cancel" "cancel exit $?"
[ -z "$out" ] || fail "cancel" "cancel printed '$out'"
[ ! -e "$root/x8" ] || fail "cancel" "cancel left $root/x8"
kill -0 -- "-$pid" 2>/dev/null && fail "cancel" "recorder $pid still alive"
pgrep -f "sleep $tok" >/dev/null; [ $? -eq 1 ] || fail "cancel" "sleep $tok still running"
echo "ok cancel"

# 9. dead recorder reports why: peek exits 3 and stderr names the reason
reset
export YAPTAP_RECORDER='echo boom >&2; sleep 0.3'
bash "$listen" start d9 || fail "dead recorder reports" "start exit $?"
sleep 0.6
err=$(bash "$listen" peek d9 2>&1 >/dev/null); rc=$?
[ "$rc" -eq 3 ] || fail "dead recorder reports" "peek exit $rc, want 3"
case $err in *boom*) ;; *) fail "dead recorder reports" "stderr: '$err'" ;; esac
bash "$listen" cancel d9 >/dev/null
echo "ok dead recorder reports"

# 10. dead recorder with a failing backend: peek still exits 3
reset
export YAPTAP_RECORDER="cat $fix; sleep 0.2" YAPTAP_COMMAND='exit 1'
bash "$listen" start f10 || fail "dead recorder with failing backend ends" "start exit $?"
sleep 0.5
bash "$listen" peek f10 >/dev/null 2>&1; rc=$?
[ "$rc" -eq 3 ] || fail "dead recorder with failing backend ends" "peek exit $rc, want 3"
bash "$listen" cancel f10 >/dev/null
echo "ok dead recorder with failing backend ends"
