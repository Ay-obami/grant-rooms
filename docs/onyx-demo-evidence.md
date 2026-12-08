# OAU Campus Grants on Onyx

This run uses disposable signers and test GNOT on `onyx-1`. It covers program **1**, Blue room **1**, Red room **2**, and vendor invoice **1** (`AV-104`).

## Open the live proof

| View | Public link |
|---|---|
| Program and both room balances | [OAU Campus Grants](https://onyx.testnets.gno.land/r/g1cjsgyp3wek577hftrt7fnn82srq0rehqhahvjc/grantrooms:program/1) |
| Paying room | [Blue](https://onyx.testnets.gno.land/r/g1cjsgyp3wek577hftrt7fnn82srq0rehqhahvjc/grantrooms:room/1) |
| Other funded room | [Red](https://onyx.testnets.gno.land/r/g1cjsgyp3wek577hftrt7fnn82srq0rehqhahvjc/grantrooms:room/2) |
| Canonical amount and paid status | [Invoice AV-104](https://onyx.testnets.gno.land/r/g1cjsgyp3wek577hftrt7fnn82srq0rehqhahvjc/grantvendor:invoice/1) |
| Verified payer, recipient, amount, and block height | [Settlement receipt](https://onyx.testnets.gno.land/r/g1cjsgyp3wek577hftrt7fnn82srq0rehqhahvjc/grantvendor:receipt/1) |

The receipt's payer is the Blue treasury `g1qt6ncvee2300rm6kcmncfckjvxv29gtuq6kclj`. Red has a separate treasury, `g105wdaue7pvw8sy7m5rm2pgl4mwhhpd275levga`. Vendor `g12mp7eaehstkrs4ndsxmp98c7ecl70dcjgjuu8d` signed the invoice and received the payout. The vendor balance baseline was captured after invoice issuance, so issuance fees are already reflected in it.

## Transactions and recorded balances

On 8 December 2026, the run started from the empty campus program created during [deployment verification](onyx-deployment.md). Each room received its own 5 test GNOT deposit. The successful payment contains both the native transfer and the vendor's `InvoiceSettled` event.

| Step | Onyx block | Transaction |
|---|---:|---|
| Create the OAU program | 1,706,779 | [RPC result](https://rpc.onyx.testnets.gno.land:443/tx?hash=%22jT6dVXtc0PMao1BOUJXAAojjByH%2BGPxZmNTJ%2FLR7HPY%3D%22) |
| Create Blue | 1,706,848 | [RPC result](https://rpc.onyx.testnets.gno.land:443/tx?hash=%22L33V%2F2duW3koX%2FJUTHbnvfD0n%2BGCGTo7vMPSRRvu6HI%3D%22) |
| Create Red | 1,706,849 | [RPC result](https://rpc.onyx.testnets.gno.land:443/tx?hash=%22Q9MArvAdkdhDp32pIwvu011tkm2LrxAjHms%2BEr0Gq%2FU%3D%22) |
| Fund Blue with 5 test GNOT | 1,706,851 | [RPC result](https://rpc.onyx.testnets.gno.land:443/tx?hash=%22R4KbbMelAHVtHP0D6vePGmQ5JJIdz9LFZKkSt2WeVik%3D%22) |
| Fund Red with 5 test GNOT | 1,706,852 | [RPC result](https://rpc.onyx.testnets.gno.land:443/tx?hash=%22kXl167gn%2BhnmWJR%2By8Is5zK7cba2BQWt%2FbhDHJqwj7c%3D%22) |
| Vendor issues AV-104 | 1,706,854 | [RPC result](https://rpc.onyx.testnets.gno.land:443/tx?hash=%229zGkRGzDtFMTZ088RqTzV6RMItD4FCQYYwgwhu9u%2BEA%3D%22) |
| Red attempts to pay Blue's invoice from Red | 1,706,859 | [Included and rejected](https://rpc.onyx.testnets.gno.land:443/tx?hash=%22xvBtvWLqmumN5ZVUToDUceUWE8jHMuupQxvnAOCy3Sk%3D%22) |
| Blue pays AV-104 | 1,706,862 | [Successful payment](https://rpc.onyx.testnets.gno.land:443/tx?hash=%22c1T1S%2Bpaw1gI4OWs2bO1wgZJeGrfg2mhBsHfDS6lCIU%3D%22) |

Amounts below are in `ugnot`, with 1 test GNOT equal to 1,000,000 ugnot. The room balances and amounts available agreed throughout the run.

| Checkpoint | Blue native | Red native | Vendor native | Blue spent | Red spent | Invoice |
|---|---:|---:|---:|---:|---:|---|
| After funding and invoice issuance | 5,000,000 | 5,000,000 | 1,793,800 | 0 | 0 | Open |
| After Red tries to sign for Blue | 5,000,000 | 5,000,000 | 1,793,800 | 0 | 0 | Open |
| After Red tries to use Red's treasury | 5,000,000 | 5,000,000 | 1,793,800 | 0 | 0 | Open |
| After Blue pays | 4,000,000 | 5,000,000 | 2,793,800 | 1,000,000 | 0 | Paid |
| After Blue attempts to pay again | 4,000,000 | 5,000,000 | 2,793,800 | 1,000,000 | 0 | Paid |

- **Wrong manager.** Red called `PayInvoice(1, 1)` with `-simulate only`. Onyx returned `assigned room manager required`, with height 0 and an empty transaction hash.
- **Wrong room.** Red called `PayInvoice(2, 1)` with `-simulate skip`. The included transaction returned `invoice belongs to a different room` and emitted no transfer or settlement events. Red's manager wallet paid the transaction fee. The two grant treasuries and the vendor balance stayed fixed.
- **Replay.** Blue called `PayInvoice(1, 1)` again with `-simulate only`. Onyx returned `invoice is not open`, with height 0 and an empty transaction hash.

The before-and-after values were captured as each test ran. The public pages show current state, and the linked transactions preserve the included outcomes. The controlled rejection after a bank send is covered by the local rollback fixture.

## Reproduce with fresh IDs

Use the [deployment guide](onyx-deployment.md) to select the testnet, key store, and live realm paths. Fund separate test signers for the program owner, Blue manager, Red manager, and vendor. Sign the following calls in order. Use the IDs and addresses returned for the new program and invoice. Amounts in CLI arguments are integer `ugnot`.

| Signer | Realm and call | Inputs |
|---|---|---|
| Program owner | Grant Rooms `CreateProgram` | Program name, `campus` |
| Program owner | Grant Rooms `AddRoom` | Program ID, `Blue`, `Blue Team`, Blue manager address, `5000000` |
| Program owner | Grant Rooms `AddRoom` | Program ID, `Red`, `Red Team`, Red manager address, `5000000` |
| Program owner | Grant Rooms `FundRoom` | Blue room ID, attach `-send 5000000ugnot` |
| Program owner | Grant Rooms `FundRoom` | Red room ID, attach `-send 5000000ugnot` |
| Vendor | Vendor `IssueInvoice` | Blue treasury address, `1000000`, invoice reference |
| Blue manager | Grant Rooms `PayInvoice` | Blue room ID, invoice ID |

Use `gnokey maketx call -remote "$rpc" -chainid onyx-1 -home "$KEY_HOME" -gas-wanted 16000000 -gas-fee 100000ugnot -simulate test -pkgpath "$pkg" -func "$function"`, then append a separate `-args` for each input in order and the signing key name last. Place any `-send` flag before the signing key. For a simulation-only rejection, change `-simulate test` to `-simulate only`.

Read native balances with `gnokey query -remote "$rpc" "bank/balances/$address"` and inspect the public room and invoice views after each attempted payment. A signed transaction indexed by RPC may still have failed delivery. Check `result.tx_result.ResponseBase.Error` and look for `InvoiceSettled` on success.
