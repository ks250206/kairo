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
