#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
archive=$(basename "$1")
(cd target && sha256sum -c "$archive.sha256")
tar -xf "target/$archive" -C "$work"
pkg="$work/${archive%.tar.gz}"
mkdir "$pkg/tests"
cp tests/cli.sh tests/dynamic.py tests/compare_devices.py tests/release.py "$pkg/tests/"
sh "$pkg/tests/cli.sh"
python3 tests/benchmark.py "$pkg/bin/kairo-core"
python3 "$pkg/tests/dynamic.py"
python3 "$pkg/tests/compare_devices.py"
python3 "$pkg/tests/release.py"
