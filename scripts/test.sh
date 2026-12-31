#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 0 ]]; then
  printf 'Usage: bash scripts/test.sh\n' >&2
  exit 2
fi
command -v node >/dev/null || { printf 'Node.js 24 is required.\n' >&2; exit 1; }
cd "$(dirname "$0")/.."
node --test test/*.test.mjs
