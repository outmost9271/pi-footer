#!/usr/bin/env bash
set -euo pipefail
pi=${PI_BIN:?set PI_BIN to the Pi executable}
root=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/agent" "$work/project"
export PI_CODING_AGENT_DIR="$work/agent" TERM=xterm-256color SMOKE_PI="$pi"
export SMOKE_COLS=${SMOKE_COLS:-150}
mode=${SMOKE_TUI_MODE:-fullscreen}
# Load the producer first to exercise startup ordering.
jq -n --arg root "$root" --arg mode "$mode" '{packages:[$root+"/test/tui-fixture.ts",$root], defaultProjectTrust:"always", tuiMode:$mode}' > "$work/agent/settings.json"
log="$work/terminal.log"
: > "$log"
clean() { perl -pe 's/\e\[[0-?]*[ -\/]*[@-~]//g; s/\e\][^\a]*(?:\a|\e\\)//g'; }
check() {
  for ((i=0; i<75; i++)); do
    if tail -c "+$((offset + 1))" "$log" | clean | grep -F -- "$1" >/dev/null; then return; fi
    sleep .1
  done
  printf 'Missing footer text: %s\n' "$1" >&2
  printf '\003\004'
  exit 1
}
submit() { offset=$(wc -c < "$log"); printf '\e[200~%s\e[201~\r' "$1"; }
codex='[Codex 7d09h03m 23% 2]'
g='[AGY-G 5h 80% 1h40m] [AGY-G 7d 85% 6d14h]'
third='[AGY-3P 5h 100% —] [AGY-3P 7d 88% 6d14h]'
{
  offset=0
  check "$codex"
  check FOOTER-FIXTURE-STATUS
  if clean < "$log" | grep -F '[AGY-' >/dev/null; then exit 1; fi
  sleep .25
  submit '/fixture-pool g'
  check "$g"
  if clean < "$log" | grep -F '[AGY-3P' >/dev/null; then exit 1; fi
  submit '/fixture-pool both'
  if (( SMOKE_COLS >= 140 )); then
    check "$codex $g $third"
  else
    check "$third"
  fi
  sleep .25; printf '\004'; sleep .25
} | (cd "$work/project" && timeout 25 script -q -f -e -c 'stty rows 30 cols "$SMOKE_COLS"; "$SMOKE_PI" --offline --no-session --no-tools --model openai-codex/gpt-6.2-sol' "$log" >/dev/null) || {
  clean < "$log" | tail -20 >&2
  exit 1
}
printf 'Shared footer TUI smoke passed (%s, width %s).\n' "$mode" "$SMOKE_COLS"
