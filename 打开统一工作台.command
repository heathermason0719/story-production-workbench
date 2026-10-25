#!/bin/zsh
cd -- "$(dirname -- "$0")" || exit 1
exec /usr/local/bin/node src/writer-launcher.mjs --studio
