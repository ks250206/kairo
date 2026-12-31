#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
shiki --frontend stage0 build web --target js -o docs/engine.mjs
chmod 644 docs/engine.mjs
