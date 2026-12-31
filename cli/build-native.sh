#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p target
work=$(mktemp -d "$PWD/target/build-XXXXXXXX")
trap 'rm -rf "$work"' EXIT
pkg=kairo-$(sed -n 's/^version = "\(.*\)"/\1/p' shiki.toml)-$(uname -s | tr '[:upper:]' '[:lower:]')-$(uname -m)
out="$work/$pkg"
mkdir -p "$work/src" "$out/bin" "$out/cli"
sed 's|path = ".."|path = "../.."|' cli/shiki.toml > "$work/shiki.toml"
cp cli/src/driver.shiki cli/src/export.shiki "$work/src"
cp cli/native.shiki "$work/src/main.shiki"
shiki build "$work" --target native --release -o "$work/kairo-core"
install -m 755 "$work/kairo-core" "$out/bin/kairo-core"
install -m 755 kairo "$out/kairo"
cp cli/tools.py "$out/cli/"
cp README.md LICENSE "$out/"
cp -R circuits "$out/"
licenses=$(dirname "$(command -v shiki)")
mkdir -p "$out/licenses/shiki"
for file in LICENSE THIRD-PARTY.txt Apache-2.0.txt COPYRIGHT-library.html; do
  if [ -f "$licenses/$file" ]; then cp "$licenses/$file" "$out/licenses/shiki/"; fi
done
chmod -R a+rX "$out"
tar -C "$work" -czf "target/$pkg.tar.gz" "$pkg"
(cd target; if command -v sha256sum >/dev/null; then sha256sum "$pkg.tar.gz"; else shasum -a 256 "$pkg.tar.gz"; fi > "$pkg.tar.gz.sha256")
