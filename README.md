# Grant Rooms

> **Onyx V2 public testnet release:** signed Adena workflows, isolated native treasuries, atomic batches, receipt verification, governance and fund recovery. Mainnet is read-only until its contracts are deployed and verified. Use test GNOT only. See [acceptance evidence](docs/onyx-release-acceptance.md) and [release manifest](docs/deployment.mjs).

Give every grant its own treasury. Pay a vendor-issued invoice once and let the vendor and funder verify the same settlement.

Grant Rooms is a solo Gnome Tavern project for Gno.land. In the campus walkthrough, Blue pays a vendor invoice from its own budget. Red keeps its balance, and the vendor’s receipt identifies which grant paid.

[Open the public release](https://ay-obami.github.io/grant-rooms/), [set up a program](https://ay-obami.github.io/grant-rooms/setup.html), or [try invoices and payments](https://ay-obami.github.io/grant-rooms/payments.html). The [landing narration](docs/landing-narration.md) covers the demo opening. To preview the landing page locally, run `python3 -m http.server 8000 --directory docs` and open `http://localhost:8000`.

## Build status

The V2 contracts are live on Onyx and the planned signed wallet workflows and payment prevention UI checks have passed. The [final acceptance record](docs/onyx-release-acceptance.md) distinguishes actual transactions, read-only verification, simulations and remaining limitations. Both wallet accounts were controlled by one tester; independent operator and developer trials, a security audit and mainnet deployment remain outstanding.

## Run the local smoke test

For the V2 contract suite, run `bash scripts/bootstrap-gno.sh --onyx` then `GRANT_ROOMS_GNO_VERSION=v1.8.1-rc.1 bash scripts/smoke-local.sh`. Run `node --test tests/client.test.mjs` for client tests and `python3 scripts/browser-check.py --release-candidate --network-switch --batch-ux --public-v2 --payment-guidance --premium-offline` for optional read-only browser checks (Chrome, requests and websocket-client).


Use Linux x86_64 with Bash, Git, curl, Python 3, and GNU coreutils. The bootstrap pins Gno [`v1.8.0-rc.1`](https://github.com/gnolang/gno/releases/tag/v1.8.0-rc.1) at commit `fc79041f4cd1a7b3ed4b316dc5ac14162eb78730`, the release used by the Onyx feasibility work. It verifies the release binary checksums and stores the toolchain under the checkout’s ignored `.tools/` directory.

```sh
bash scripts/bootstrap-gno.sh
bash scripts/smoke-local.sh
```

The smoke test starts an isolated `dev` chain on a loopback port and creates disposable signers. It verifies room funding and isolation, manager and vendor authorization, exact settlement, receipts, and replay protection. Two independent clients submit payment for the same invoice, and the test checks that exactly one payment and receipt are recorded.

The runner loads a rollback fixture into a temporary copy of the Grant Rooms realm. It stages a short transfer and a spend entry, then lets the real vendor reject the balance mismatch. The test checks both native balances, grant accounting, and invoice state before retrying. Production deployments use the source under `realms/`. The script stops the node and removes the temporary realm and disposable wallets when it exits.

The public testnet uses chain ID `onyx-1` and RPC `https://rpc.onyx.testnets.gno.land:443`. The [Onyx deployment guide](docs/onyx-deployment.md) records the live package paths, public links, and signed deployment evidence. The [campus demo evidence](docs/onyx-demo-evidence.md) links both rooms, the paid invoice, and the public payment and rejection results.

## Shareable gnoweb views

The [public V2 Onyx ledger](https://onyx.testnets.gno.land/r/g1zdu6egnzcx2dcqazmhu24ktycj73yh23fsgjx7/grantviews:program/1) reads the deployed grant and invoice records in GNOT. Each page links back to its original realm record.

Open these paths on a gnoweb instance connected to the chain where the realms are deployed. The pages read committed state and are accessible without a wallet. The smoke test checks them over HTTP on a local gnoweb instance.

| View | Path |
|---|---|
| Program directory | `/r/ayobami/grantrooms` |
| Program and room budgets | `/r/ayobami/grantviews:program/1` |
| Room treasury and reconciliation | `/r/ayobami/grantviews:room/1` |
| Invoice directory | `/r/ayobami/grantvendor` |
| Invoice terms and status | `/r/ayobami/grantviews:invoice/4` |
| Settlement receipt | `/r/ayobami/grantviews:receipt/4` |

Replace the numeric IDs with the records you want to share. The directories and program room tables show up to ten records at a time. A paid invoice links to the receipt with the verified payer and confirmed block height.

## Program and room realm

The realm at `gno.land/r/ayobami/grantrooms` exposes `CreateProgram(name, template)` and `AddRoom(programID, name, team, manager, allocated)`. The program owner creates its rooms. Each room starts with one fixed manager and a planned allocation in integer `ugnot`. Setup calls require a direct user signature and reject attached funds.

Use `ReadProgram`, `ReadRoom`, or the one-based `ProgramRoomID` to inspect the committed records. Room IDs are unique across programs. Each treasury is derived from the deployed realm’s package path and `rooms/<roomID>`, independent of the room’s name.

The owner funds a room by calling `FundRoom(roomID)` with a native `ugnot` send. Deposits can be split across calls up to the planned allocation. Use `ReadRoomBalance(roomID)` to reconcile allocated, funded, spent, native, available, untracked, and shortfall amounts. Direct transfers appear as untracked funds and do not increase the spendable budget.

The assigned manager signs `PayInvoice(roomID, invoiceID)`. The host takes the recipient and amount from the vendor’s invoice and spends from that room’s native sub-realm address. A confirmed payment updates the room’s spent balance and the invoice in one transaction.

## Vendor invoice realm

The realm at `gno.land/r/ayobami/grantvendor` exposes `IssueInvoice(roomAddress, amount, reference)` and `VoidInvoice(invoiceID)`. The signer is both issuer and payout recipient. The invoice binds the selected room, positive integer `ugnot` amount, and short public reference. Only the issuer can void an open invoice. Issuing and voiding reject attached funds.

Use `ReadInvoice` to inspect committed terms and status. Use `ReadPayableInvoice` for payment eligibility. Only open invoices return payable terms. The vendor verifies the immediate room identity against the invoice and the approved host path, then checks both native balance changes. Use `ReadSettlement(invoiceID)` for the confirmed receipt. The `InvoiceSettled` event links the room, recipient, exact amount, denomination, and block height to the transaction.

## Build backlog

| Work | Issues |
|---|---|
| Toolchain and core payment loop | [#1](https://github.com/Ay-obami/grant-rooms/issues/1) through [#6](https://github.com/Ay-obami/grant-rooms/issues/6) |
| Native views and public Onyx proof | [#7](https://github.com/Ay-obami/grant-rooms/issues/7) through [#9](https://github.com/Ay-obami/grant-rooms/issues/9) |
| Landing page and product walkthrough | [#10](https://github.com/Ay-obami/grant-rooms/issues/10) through [#12](https://github.com/Ay-obami/grant-rooms/issues/12) |
| Demo and public submission | [#15](https://github.com/Ay-obami/grant-rooms/issues/15) and [#16](https://github.com/Ay-obami/grant-rooms/issues/16) |
| Stretch evidence | [Operator trial](https://github.com/Ay-obami/grant-rooms/issues/13) and [independent vendor integration](https://github.com/Ay-obami/grant-rooms/issues/14) |

The [implementation specification](docs/implementation-spec.md) covers the funder workflow, realm interfaces, payment and receipt invariants, and the Onyx verification and demo plan.
