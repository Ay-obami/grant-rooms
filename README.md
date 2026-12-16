# Grant Rooms

**Give each grant its own treasury. Verify every payment.**

Grant Rooms is a grant treasury and invoice workspace on Gno.land. A program owner gives each grant a budget and an assigned manager. Vendors submit invoices to a specific room. A manager pays from that room’s treasury, and anyone can verify the payment against a public receipt.

[Open Grant Rooms](https://ay-obami.github.io/grant-rooms/) · [Explore the live campus program](https://ay-obami.github.io/grant-rooms/dashboard.html?program=6&case=campus) · [View the campus demo invoice](https://ay-obami.github.io/grant-rooms/payments.html?invoice=9)

> **Live on Gno.land Onyx testnet (`onyx-1`).** Signed actions use Adena and test GNOT. The mainnet view is read-only.

## What you can do

| Role | Workflow |
| --- | --- |
| Program owner | Create programs and rooms, set allocations, deposit funds, assign managers, and configure approval thresholds. The workspace opens your programs when you connect. |
| Room manager | See your assigned rooms and open invoices. Review the room, recipient, amount, and available balance before signing a payment. |
| Vendor | Use a shared room link to issue an invoice from your wallet. Track its status in **Invoices I issued**, or void an unpaid invoice you issued. The issuing wallet receives the payment. |
| Public reviewer | Read program budgets, treasury balances, invoice status, and settlement receipts from shared links without a wallet. |

Room governance supports spending freezes, manager rotation, owner transfer, closure, and return of remaining funds under the room’s closure rules. The program owner can batch room creation and funding. A single wallet can hold more than one role.

## Verify the demo

1. Open [Campus Innovation Grants](https://ay-obami.github.io/grant-rooms/dashboard.html?program=6&case=campus). Compare Campus Events Grant and Student Research Grant. Each room has its own treasury address and started with 5 test GNOT.
2. Open [invoice AV-RENTAL-001](https://ay-obami.github.io/grant-rooms/payments.html?invoice=9). The 1 test GNOT projector rental is payable only by Campus Events Grant.
3. Inspect an [earlier settled invoice in Gnoweb](https://onyx.testnets.gno.land/r/g1zdu6egnzcx2dcqazmhu24ktycj73yh23fsgjx7/grantviews:receipt/1). Use the [Onyx acceptance record](docs/onyx-release-acceptance.md) to review signed workflows, wrong-room prevention, and balance checks.

The landing page shows the initial budgets. The workspace reads current balances and invoice status from Onyx. To try the write workflow, connect Adena on Onyx, get [test GNOT](https://faucet.gno.land/), and create a program with your own wallet. Budget amounts and transaction fees are separate.

## Architecture

| Component | Responsibility |
| --- | --- |
| [Grant treasury realm](realms/grantrooms) | Program and room records, native sub-realm treasuries, funding, spending authorization, and lifecycle governance. |
| [Vendor invoice realm](realms/grantvendor) | Invoice terms, issuer authorization, settlement status, and receipts. Verifies the paying room and the native transfer. |
| [Public views realm](realms/grantviews) | Gnoweb views of committed programs, rooms, invoices, and receipts. |
| [Web app](docs) | Static browser application with role-based discovery, Adena transaction review, and public views. |

Each room has a native Gno sub-realm address derived from the deployed treasury realm and room ID. The vendor invoice fixes the room address, recipient, and amount. During payment, the treasury realm moves the funds and the vendor realm checks the caller and native balance changes before recording settlement. A successful payment commits the transfer, room accounting, and receipt together. The contract checks the assigned manager, invoice status, available funding, and any required owner approval. Direct transfers appear as untracked funds and cannot be spent as part of the room’s tracked budget.

The [deployment manifest](docs/deployment.mjs) lists the Onyx realm paths, RPC endpoints, and deployed source reference. The Gnoweb entry point is the [public program ledger](https://onyx.testnets.gno.land/r/g1zdu6egnzcx2dcqazmhu24ktycj73yh23fsgjx7/grantviews:program/6).

## Run and verify locally

**Frontend.** Clone the repository and serve `docs/` with Python 3. The checked-in configuration uses public Onyx.

```bash
git clone https://github.com/Ay-obami/grant-rooms.git
cd grant-rooms
python3 -m http.server 8000 --directory docs
```

Open [localhost:8000](http://localhost:8000/). Use a disposable Onyx wallet to test signed actions.

**Checks.** The workflow uses Node.js 22 and Python 3.12. The contract bootstrap uses Linux x86-64, Bash, Git, curl, and GNU coreutils. Browser checks also require Chrome, `requests`, and `websocket-client`.

```bash
node --test tests/client.test.mjs
bash scripts/bootstrap-gno.sh --onyx
GRANT_ROOMS_GNO_VERSION=v1.8.1-rc.1 bash scripts/smoke-local.sh
python3 -m pip install requests websocket-client
python3 scripts/browser-check.py
```

The smoke test starts a disposable local chain and checks authorization, treasury isolation, atomic batches, duplicate settlement, rollback, governance, and receipts. [CI workflow](.github/workflows/verify.yml)

To reconcile a known public payment without signing, run the following command for program 4, room 5, and invoice 7. It prints the committed records, reconciled balances, and settlement hash.

```bash
node scripts/reconcile-onyx-v2.mjs 4 5 7
```

## Release and evidence

- [Onyx acceptance record](docs/onyx-release-acceptance.md) documents live Adena workflows and distinguishes committed transactions from UI prevention and simulated wallet checks.
- [Release gates](docs/release-gates-v2.md) cover deployment reproduction and independent operator and integration trials.
- [Implementation specification](docs/implementation-spec.md) describes the data model, authorization, and payment invariants.

The signed acceptance run used two test accounts controlled by one tester. Independent operator and downstream developer trials, a security audit, and mainnet readiness remain open.
