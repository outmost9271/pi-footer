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
[[ $mode == regular || $mode == fullscreen ]] || { echo 'Expected regular or fullscreen' >&2; exit 1; }
[[ $SMOKE_COLS =~ ^[1-9][0-9]*$ && $SMOKE_COLS -ge 40 ]] || { echo 'Expected at least 40 columns' >&2; exit 1; }
# Load the producer first to exercise startup ordering.
jq -n --arg root "$root" --arg mode "$mode" '{packages:[$root+"/test/tui-fixture.ts",$root], defaultProjectTrust:"always", tuiMode:$mode}' > "$work/agent/settings.json"
log="$work/terminal.log"
: > "$log"

# Pi repaints whole lines, using absolute rows in fullscreen and relative moves
# in regular mode. Replay those writes so old frames cannot satisfy assertions.
screen() {
  perl -0777 -ne '
    s/\e\].*?(?:\a|\e\\)//gs;
    my (@lines, $y);
    $y = 0;
    while (/\e\[([0-?]*)[ -\/]*([@-~])|(\n)|([^\r\n\e]+)/g) {
      if (defined $4) { $lines[$y] .= $4; next }
      if ($3) { ++$y; next }
      my ($n, $op) = ($1, $2);
      if ($op eq "H") { $y = ((split /;/, $n)[0] || 1) - 1 }
      if ($op eq "A") { $y -= $n || 1 }
      if ($op eq "B") { $y += $n || 1 }
      if ($op eq "K") { $lines[$y] = "" }
      if ($op eq "J" && $n eq "2") { @lines = () }
    }
    print join "\n", @lines;
  ' "$log"
}

codex='[Codex 7d09h03m 23% 2]'
g='[AGY-G 5h 80% 1h40m] [AGY-G 7d 85% 6d14h]'
third='[AGY-3P 5h 100% —] [AGY-3P 7d 88% 6d14h]'
status=FOOTER-FIXTURE-STATUS
# The long variant is 89 visible columns, plus two spaces and the clock.
first=ROW-SHORT
head_width=9
if (( SMOKE_COLS >= 96 )); then
  first="ROW-WIDE $(printf '宽%.0s' {1..40})"
  head_width=89
fi
printf -v first '%s%*s00:42' "$first" "$((SMOKE_COLS - head_width - 5))" ''

matches() {
  local phase=$1 expected=$2 frame=$3 stats='$0.000 (sub)' heading rest
  if [[ $phase == reset ]]; then
    [[ $frame == *"$expected" && $frame != *'$0.000'* && $frame != *ROW-* && $frame != *"$codex"* && $frame != *'[AGY-'* ]]
    return
  fi
  if [[ $phase == solo ]]; then stats='$0.000'; fi
  [[ $frame == *"$stats"* ]] || return 1
  heading=${frame%%"$stats"*}
  # Below a pool's width Pi can split it into individual badges.
  if (( SMOKE_COLS < 42 )); then
    heading=$(printf '%s' "$heading" | tr '\n' ' ' | tr -s ' ')
  fi
  rest=${frame#*"$stats"}
  # Everything after the statistics line must match, including line breaks.
  [[ ${rest#*$'\n'} == "$expected" ]] || return 1
  case $phase in
    solo) [[ $heading != *"$codex"* && $heading != *'[AGY-'* ]] ;;
    start) [[ $heading == *"$codex"* && $heading != *'[AGY-'* ]] ;;
    g) [[ $heading == *"$codex"*"$g"* && $heading != *'[AGY-3P'* ]] ;;
    *)
      if (( SMOKE_COLS >= 140 )); then
        [[ $heading == *"$codex $g $third"* ]]
      else
        [[ $heading == *"$codex"*"$g"*"$third"* ]]
      fi ;;
  esac
}
check() {
  local phase=$1 expected=$2 frame i
  for ((i=0; i<75; i++)); do
    frame=$(screen)
    if matches "$phase" "$expected" "$frame"; then return; fi
    sleep .1
  done
  printf 'Footer mismatch (%s), expected suffix:\n%s\nActual screen:\n%s\n' "$phase" "$expected" "$frame" >&2
  printf '\003\004'
  exit 1
}
submit() { printf '\e[200~%s\e[201~\r' "$1"; }
{
  check start "$status"
  actual=regular
  if grep -Fq $'\e[?1049h' "$log"; then actual=fullscreen; fi
  [[ $actual == "$mode" ]] || { printf 'Unexpected screen mode: %s\n' "$actual" >&2; exit 1; }
  submit '/fixture-pool g'
  check g "$status"
  submit '/fixture-pool both'
  check both "$status"
  rows="$first"$'\nROW-TWO\nROW-OTHER\n'
  submit '/fixture-rows show'
  check show "${rows}$status show:codex,other"
  submit '/fixture-rows invalid'
  check invalid "${rows}$status invalid:"
  submit '/fixture-rows replace'
  check replace $'ROW-REPLACED\nROW-OTHER\n'"$status replace:codex"
  submit '/fixture-rows clear'
  check clear $'ROW-OTHER\n'"$status clear:codex"
  submit '/fixture-rows empty'
  check empty "$status empty:other"
  submit '/fixture-rows solo'
  check solo $'ROW-SOLO\n'"$status solo:other"
  submit '/fixture-rows reset'
  check reset "$status reset:other"
  printf '\004'; sleep .25
} | (cd "$work/project" && timeout 25 script -q -f -e -c 'stty rows 30 cols "$SMOKE_COLS"; "$SMOKE_PI" --offline --no-session --no-tools --model openai-codex/gpt-6.2-sol' "$log" >/dev/null)
printf 'Shared footer TUI smoke passed (%s, width %s).\n' "$mode" "$SMOKE_COLS"
