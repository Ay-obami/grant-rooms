#!/usr/bin/env bash
# Read-only release gate. Does not sign, upload, migrate or transfer funds.
set -euo pipefail
if (( $# != 2 )); then echo "Usage: $0 <fresh funded testnet deployer address> <new staging directory>" >&2; exit 2; fi
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
deployer="$1"; stage="$2"
[[ "$deployer" =~ ^g1[023456789acdefghjklmnpqrstuvwxyz]{38}$ ]] || { echo 'Invalid deployer address' >&2; exit 2; }
[[ "$deployer" != g1cjsgyp3wek577hftrt7fnn82srq0rehqhahvjc ]] || { echo 'Do not target the existing V1 namespace' >&2; exit 2; }
rpc="${GRANT_ROOMS_ONYX_RPC:-https://rpc.onyx.testnets.gno.land:443}"
case "$rpc" in https://rpc.onyx.testnets.gno.land:443|https://rpc.latest.testnets.gno.land:443) ;; *) echo 'Only the official Onyx endpoints are permitted' >&2; exit 2;; esac
key="$root/.tools/gno/v1.8.1-rc.1/bin/gnokey"
test -x "$key" || { echo 'Run bash scripts/bootstrap-gno.sh --onyx' >&2; exit 2; }
chain="$(curl -fsS --connect-timeout 5 --max-time 15 "$rpc/status" | python3 -c 'import json,sys; print(json.load(sys.stdin)["result"]["node_info"]["network"])')"
[[ "$chain" == onyx-1 ]] || { echo "Unexpected chain: $chain" >&2; exit 1; }
balance="$("$key" query -remote "$rpc" "bank/balances/$deployer")"
printf '%s\n' "$balance"
for pkg in grantvendor grantrooms grantviews; do
  path="gno.land/r/$deployer/$pkg"
  result="$("$key" query -remote "$rpc" vm/qpkgmeta_json -data "$path")"
  printf '%s\n%s\n' "$path" "$result"
  if ! grep -qi '"status"[[:space:]]*:[[:space:]]*"absent"' <<<"$result"; then
    echo "Could not establish that $path is absent; stop before upload." >&2
    exit 1
  fi
done
bash "$root/scripts/prepare-onyx.sh" "$deployer" "$stage"
(
 cd "$stage"
 find . -type f -print0 | sort -z | xargs -0 sha256sum > ../"$(basename "$stage").sha256"
)
printf 'Verified chain %s. Staged source commit %s. Inspect signer balance, package hashes, and fee limits before separately authorizing uploads.\n' "$chain" "$(git -C "$root" rev-parse HEAD)"
