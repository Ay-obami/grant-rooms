#!/usr/bin/env bash
set -euo pipefail

if (( $# != 2 )) || [[ ! "$1" =~ ^g1[023456789acdefghjklmnpqrstuvwxyz]{38}$ ]]; then
  printf 'Usage: bash scripts/prepare-onyx.sh <Onyx deployer address> <new output directory>\n' >&2
  exit 2
fi

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
deployer="$1"
output="$2"
mkdir -- "$output"
for realm in grantvendor grantrooms grantviews; do
  mkdir -- "$output/$realm"
  for source in "$repo_root/realms/$realm"/*.gno "$repo_root/realms/$realm/gnomod.toml"; do
    sed -e "s@/r/ayobami/grantvendor@/r/$deployer/grantvendor@g" \
        -e "s@/r/ayobami/grantrooms@/r/$deployer/grantrooms@g" \
        -e "s@/r/ayobami/grantviews@/r/$deployer/grantviews@g" \
        "$source" >"$output/$realm/${source##*/}"
  done
  printf '%s\n' "gno.land/r/$deployer/$realm"
done
