# Grant Rooms on Onyx

Use Onyx test GNOT. Confirm `onyx-1` in the [RPC status](https://rpc.onyx.testnets.gno.land/status) before signing. The public RPC is `https://rpc.onyx.testnets.gno.land:443`, and gnoweb is at `https://onyx.testnets.gno.land`.

## Reproduce the deployment

1. Create a disposable local `gnokey` key and fund its public address through the [Onyx faucet](https://faucet.gno.land/). The account owns its address-based namespace. Keep the key store outside the checkout.
2. Install the [Onyx release](https://github.com/gnolang/gno/releases/tag/v1.8.1-rc.1) binaries and source using `bash scripts/bootstrap-gno.sh --onyx`. The script checks the binary digests and the source commit. Export the deployer's address as `DEPLOYER`, the signer name or address as `SIGNER`, and the key store directory as `KEY_HOME`.
3. Stage both realms from the same checkout and run the local verification. The staging script changes the module paths, the treasury's vendor import, the vendor's trusted treasury host, and the rendered links together. Keep the staged directories and use those same bytes for upload.

   ```bash
   stage_root="$(mktemp -d)"
   bash scripts/prepare-onyx.sh "$DEPLOYER" "$stage_root/packages"
   GRANT_ROOMS_TEST_NAMESPACE="$DEPLOYER" GRANT_ROOMS_GNO_VERSION=v1.8.1-rc.1 \
     bash scripts/smoke-local.sh
   ```

4. Publish the vendor first. Check that its package status is `absent` before a new upload. The transaction below uses `-simulate test` to check the transaction before sending it.

   ```bash
   key="$PWD/.tools/gno/v1.8.1-rc.1/bin/gnokey"
   rpc=https://rpc.onyx.testnets.gno.land:443
   vendor="gno.land/r/$DEPLOYER/grantvendor"
   host="gno.land/r/$DEPLOYER/grantrooms"

   upload() {
     "$key" maketx addpkg -remote "$rpc" -chainid onyx-1 -home "$KEY_HOME" \
       -pkgpath "$1" -pkgdir "$2" -gas-wanted 40000000 \
       -gas-fee 1000000ugnot -max-deposit 10000000ugnot -simulate test "$SIGNER"
   }
   status() {
     "$key" query -remote "$rpc" vm/qpkgmeta_json -data "$1"
   }
   render() {
     "$key" query -remote "$rpc" vm/qrender -data "$1:$2"
   }

   status "$vendor"
   upload "$vendor" "$stage_root/packages/grantvendor"
   ```

5. Record the vendor upload hash and height. Wait until `status "$vendor"` reports `live` and `render "$vendor" ""` succeeds. An accepted upload can remain `inert` while the [package approver](https://gpas.onyx.testnets.gno.land/) runs its checks. If a broadcast times out, query the exact path and transaction result before retrying.
6. Check that the host is `absent`, then upload the host. Record its receipt and repeat the activation and render checks before submitting a call.

   ```bash
   status "$host"
   upload "$host" "$stage_root/packages/grantrooms"
   status "$host"
   render "$host" ""
   ```

7. Verify both public pages in gnoweb without a wallet. To validate signing from the CLI, the demo funder can create the initial program once both realms are live.

   ```bash
   "$key" maketx call -remote "$rpc" -chainid onyx-1 -home "$KEY_HOME" \
     -pkgpath "$host" -func CreateProgram -args "OAU Campus Grants" -args campus \
     -gas-wanted 16000000 -gas-fee 100000ugnot -simulate test "$SIGNER"
   ```

   Use the returned ID in `render "$host" "program/<id>"` and the matching gnoweb route. Browser signing is a separate client workflow.

## Verified deployment on 8 December 2026

- Chain: `onyx-1`. The [Onyx upgrade ledger](https://github.com/gnolang/gno/blob/chain/mainnet/misc/deployments/onyx.gno.land/UPGRADES.md) records `v1.8.1-rc.1` at `296f29ac3a70e2110bdc84c0975aa43625b31132`. The matching local node and CLI passed the address-namespace smoke suite.
- The signed uploads used `gnokey v1.8.0-rc.1` from the Latitude. The uploaded sources came from Grant Rooms commit `67ba7bd3dac2db99d2b0f8997b8f775b056fe6cf`, staged under the faucet-funded deployer `g1cjsgyp3wek577hftrt7fnn82srq0rehqhahvjc`.
- Both uploads initially returned `inert`, then became `live`. The vendor rendered successfully before the host upload. Both root pages were then verified through local CLI queries and public gnoweb.

| Realm | Upload height | Upload transaction hash (base64) | Public view |
|---|---:|---|---|
| `gno.land/r/g1cjsgyp3wek577hftrt7fnn82srq0rehqhahvjc/grantvendor` | 1,706,747 | `kRQdolgW0sjwgmeEJlMSsf+bj1LDMQq9vdWCH73+km4=` | [Vendor invoices](https://onyx.testnets.gno.land/r/g1cjsgyp3wek577hftrt7fnn82srq0rehqhahvjc/grantvendor) |
| `gno.land/r/g1cjsgyp3wek577hftrt7fnn82srq0rehqhahvjc/grantrooms` | 1,706,761 | `BQ6hYTs9b9Vtb8Rqe+QetI7zN4oywZYEj+/JrGI5ugM=` | [Grant programs](https://onyx.testnets.gno.land/r/g1cjsgyp3wek577hftrt7fnn82srq0rehqhahvjc/grantrooms) |

The signed `CreateProgram` call committed at block **1,706,779**, returned program ID **1**, and has hash `jT6dVXtc0PMao1BOUJXAAojjByH+GPxZmNTJ/LR7HPY=` (base64). [OAU Campus Grants](https://onyx.testnets.gno.land/r/g1cjsgyp3wek577hftrt7fnn82srq0rehqhahvjc/grantrooms:program/1) rendered over RPC and public gnoweb. Demo room funding and the settlement proof are tracked in [issue #9](https://github.com/Ay-obami/grant-rooms/issues/9).
