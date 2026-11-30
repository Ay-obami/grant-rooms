#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
version=v1.8.0-rc.1
revision=fc79041f4cd1a7b3ed4b316dc5ac14162eb78730
tool_root="$repo_root/.tools/gno/$version"

if [[ "$(uname -s)-$(uname -m)" != Linux-x86_64 ]]; then
  printf '%s\n' 'The smoke-test bootstrap requires Linux x86_64. On Windows, use an x86_64 Linux environment such as WSL.' >&2
  exit 1
fi

mkdir -p "$tool_root/bin"
staging="$(mktemp -d "$tool_root/staging.XXXXXX")"
trap 'rm -rf -- "$staging"' EXIT

install_binary() {
  local tool="$1" digest="$2" target="$tool_root/bin/$1" asset="$1"_linux_amd64
  if [[ -x "$target" ]] && printf '%s  %s\n' "$digest" "$target" | sha256sum --check --status; then
    return
  fi
  curl --fail --silent --show-error --location --retry 2 --max-time 180 \
    "https://github.com/gnolang/gno/releases/download/$version/$asset" -o "$staging/$asset"
  printf '%s  %s\n' "$digest" "$staging/$asset" | sha256sum --check --status
  install -m 0755 "$staging/$asset" "$target"
}

install_binary gnodev 9c84301475adf5aaf6b58b5c45ea1a3b0b879e2dd39d9dbb4b88dcb076916b09
install_binary gnokey cd66b953213e3f7a1c8d62282769aa94bddc6cceb98ddf35c87e3d5e398b57b2

if [[ ! -d "$tool_root/source" ]]; then
  git clone --quiet --depth 1 --branch "$version" -c advice.detachedHead=false \
    https://github.com/gnolang/gno.git "$staging/source"
  test "$(git -C "$staging/source" rev-parse HEAD)" = "$revision"
  mv "$staging/source" "$tool_root/source"
fi

if [[ "$(git -C "$tool_root/source" rev-parse HEAD)" != "$revision" ]]; then
  printf 'Expected Gno source commit %s at %s\n' "$revision" "$tool_root/source" >&2
  exit 1
fi

"$tool_root/bin/gnokey" version
printf 'Gno source commit: %s\n' "$revision"
