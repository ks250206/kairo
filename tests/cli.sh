#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
./kairo circuits/divider.cir > "$tmp/op"
grep -q '^5,3.333333' "$tmp/op"
{ echo 'A conventional title'; cat circuits/divider.cir; } | ./kairo --title - > "$tmp/stdin"
cmp "$tmp/op" "$tmp/stdin"
./kairo circuits/diode.cir > "$tmp/dc"
test "$(wc -l < "$tmp/dc")" -eq 62
./kairo circuits/filter.cir > "$tmp/ac"
test "$(wc -l < "$tmp/ac")" -eq 32
if printf '* bad input\nR1 out 0 25bad\n' | ./kairo - > "$tmp/error.csv" 2>"$tmp/error"; then
  exit 1
fi
test ! -s "$tmp/error.csv"
grep -q 'line 2: invalid SPICE number' "$tmp/error"
./kairo circuits/dividers.cir > "$tmp/instances"
grep -q '^6,3,3,2,2,' "$tmp/instances"
./kairo circuits/switch.cir > "$tmp/switch"
awk -F, 'NR==2 && $5<4.99 {exit 1} NR==52 && !($5>0 && $5<0.1) {exit 1} END {if(NR!=122)exit 1}' "$tmp/switch"
mkdir -p "$tmp/parts"
printf '.include "parts/My part.inc"\n.op\n' > "$tmp/primary.cir"
printf '.include ../common.inc\nR1 x 0 {r}\n' > "$tmp/parts/My part.inc"
printf '.param r=1k\nV1 x 0 2\n' > "$tmp/common.inc"
./kairo "$tmp/primary.cir" > "$tmp/included"
grep -q '^2,-0.002,0.002' "$tmp/included"
printf '.include primary.cir\n' > "$tmp/common.inc"
if ./kairo "$tmp/primary.cir" > "$tmp/recur" 2>"$tmp/error"; then exit 1; fi
grep -q 'recursive .include' "$tmp/error"
printf '.include ../outside.inc\n' > "$tmp/common.inc"
if ./kairo "$tmp/primary.cir" > "$tmp/recur" 2>"$tmp/error"; then exit 1; fi
grep -q 'leaves circuit root' "$tmp/error"

# Fail if any standard export delegates to the optional Python adapter.
printf '#!/bin/sh\nexit 1\n' > "$tmp/python3"
chmod +x "$tmp/python3"
PATH="$tmp:$PATH"
./kairo --engine shiki --format json circuits/advanced/leadlag.cir > "$tmp/pz"
grep -q '"pole"' "$tmp/pz"
grep -q '"zero"' "$tmp/pz"
./kairo --engine=shiki --format=raw circuits/filter.cir > "$tmp/raw"
grep -q '^Flags: complex' "$tmp/raw"
./kairo --format svg --trace 'V(out)_mag' circuits/filter.cir > "$tmp/svg"
grep -q '<polyline' "$tmp/svg"
