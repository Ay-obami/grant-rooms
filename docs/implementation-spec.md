# Grant Rooms Implementation Specification

**Target:** Gnome Tavern submission on Onyx · **Scope:** solo MVP · **Status:** proposed implementation derived from the validated local prototype · **Date:** 26 November 2026, WAT

> Give every grant its own treasury. Pay a vendor-issued invoice once and let the vendor and funder verify the same settlement.

## 1. Product outcome and scope

Funders who give money to multiple teams still have to connect payments to grants and invoices. Grant Rooms makes that connection part of the payment. One funder creates a program, each grant gets its own address, and a vendor-issued invoice fixes which grant can pay, who receives the money, and how much is owed. After payment, the manager, vendor, and funder can open the same settlement record.

| Included in the solo MVP | Later, after the MVP works |
|---|---|
| General-purpose landing page for ecosystem DAOs, foundations, campus unions, and other funders | Applications, grant selection, DAO voting, milestones, and compliance workflows |
| Create one or more programs, add grants, assign one manager per grant, and fund each independently | Multi-approver spending, delegation, manager recovery and rotation |
| One denomination, native Onyx test GNOT in integer `ugnot` | Additional assets, fiat conversions, refunds, and production fund recovery |
| Vendor issues a fixed invoice. An authorized manager settles it through a single signed realm call. | Partial payments, amendments, batch payouts, and configurable vendor integrations |
| Readable program balances, invoice status, and transaction-linked receipt | Accounting exports, private invoice metadata, and production operations |

**Evidence known today.** On the Latitude, the prototype derived two native sub-realm addresses from one host, held separate balances, blocked a manager from another room, and used an authenticated sub-realm call to settle a reference invoice. A downstream rejection after the debit attempt rolled back the balance and invoice changes. The full product, immutable invoice binding, and public Grant Rooms deployment still need implementation and verification. The existing `Grant_Rooms_Demo.html` is a simulated rehearsal.

## 2. Roles and walkthroughs

| Role | Can do | Authorization |
|---|---|---|
| Program owner | Create program, add grants, assign initial managers, fund rooms | Direct signed call by the owner recorded on the program |
| Grant manager | Inspect and pay invoices for the assigned grant | Direct signed call by that room’s recorded manager |
| Vendor | Issue and void own unpaid invoices, inspect settlement | Direct signed call by the vendor recorded on the invoice |
| Viewer | Open program, room, invoice, and receipt pages | Public Onyx read access |

A **program** is the funding initiative. A **Grant Room** is one grant’s treasury. **Vendor** means the issuer and payout wallet in the MVP. Program owner and grant manager may be different signers. The owner can fund a room but has no implicit payment authority. The vendor cannot spend from a room.

| Screen | User inputs and result |
|---|---|
| Landing | Lead with the reconciliation problem. Explain **Create a program → Fund each grant → Verify each payment**. Present ecosystem, foundation, and campus examples. The demo CTA opens the pre-funded campus workspace for immediate proof. |
| Create program | Name the program and select Ecosystem grants, Foundation grants, Campus funding, or Custom. Initial templates provide suggested labels only. |
| Add grants | Enter a starting count or add rows individually. Each row contains grant name, team label, manager address, and planned allocation. Save editable drafts locally until signing. |
| Review and create | Show program, managers, allocations, and intended network. Create the program, then add each room. The review screen tracks each confirmation and can resume at the first unfinished step. Display each derived address after its room is confirmed. |
| Fund and hand over | Enter a funding amount for each room chosen now. Sign one funding transaction per room in the MVP. Display confirmed funding separately from the planned allocation and provide the room’s shareable view. |
| Issue invoice | Vendor selects a room and enters the amount plus a short public reference. The signer’s address is the payout address. The room, amount, denomination, and payout address are fixed once issued. |
| Pay invoice | Manager sees the approved room, vendor, amount, and currency, then signs once. Show pending, confirmed, or rejected using chain evidence. |
| Track program | Show **Allocated**, **Funded**, **Spent**, and **Available** by room. Open an expense to view the corresponding invoice and settlement receipt. |

Use read-only public views without wallet prompts. Require a wallet only for actions. A grant that has received some funds can pay an invoice within its available amount. An unfunded room can still receive an invoice. Keep any organization or vendor details unsuitable for public display off-chain. Use neutral aliases in the demonstration.

## 3. Architecture and state

| Component | Responsibility |
|---|---|
| **Grant Rooms realm** | Program ownership, room records, funding and spend amounts, room sub-identities, payment orchestration, and funder receipt references. |
| **Vendor invoice realm** | Invoice issuance, immutable terms, permitted payer identity, settlement checkpoints, and finalized receipts. Exposes a narrow reference integration. |
| **Gnoweb** | Native program, room, invoice, and receipt views backed by current realm state. |
| **Landing and workspace client** | General product story, setup forms, role-specific workflow, wallet handoff, transaction progress and proof links. The client does not decide whether a payment is authorized. |
| **RPC and CLI** | Chain queries, signed `MsgCall` transactions, transaction result lookup, fixture seeding, and a reproducible judge path. |

### On-chain records

| Record | Required fields |
|---|---|
| Program | ID, owner address, label, template, ordered room IDs |
| Room | ID, parent program ID, manager address, label, planned allocation in `ugnot`, tracked funded amount, tracked spent amount |
| Invoice | ID, public reference, authorized room address, issuer and recipient address, exact amount, denomination, state |
| Settlement | Invoice ID, authenticated paying room address, recipient, amount, denomination, confirmed block height when available |

Use stable, never-reused IDs in the deployment. Derive the native room address from the canonical path of the Grant Rooms realm and a stable subpath such as `rooms/42`. The room name is editable copy in a later version, independent of the address. Store addresses and scalar values. Keep runtime realm and banker capabilities local to the call.

For accounting, **Allocated** is the planned cap, **Funded** comes from confirmed in-app deposits, **Spent** comes from settled invoices, and **Available** is the tracked remainder bounded by the actual native balance. Ordinary direct transfers to a room can change its native balance without producing a funding record. Display any difference as an untracked balance and exclude it from spendable funds in the MVP. If tracked amounts and chain balance disagree unexpectedly, show a discrepancy and prevent overstated spending. Totals use integer micro-units with checked arithmetic. Never use floats for coin calculations.

## 4. Contract interfaces

These are semantic interfaces. Confirm exact types, argument encodings, and syntax against the pinned Onyx-compatible runtime before freezing the API. Use a pinned dependency from Grant Rooms to the vendor realm. The vendor realm takes a trusted Grant Rooms package path through deployment configuration and has no import back to it. This avoids a circular dependency. The first deployment supports one approved vendor interface implementation. An outside integration gets a compatible, explicitly configured deployment if a different import is required.

| Realm | Entry point | Contract |
|---|---|---|
| Grant Rooms | `CreateProgram` and `AddRoom` | Direct owner signers create bounded records and fixed initial manager assignments. Return or emit the created IDs. |
| Grant Rooms | `FundRoom(roomID)`, with transaction send | Only the owning funder can route a positive `ugnot` send from the host’s message envelope to the room. Reject unsupported denoms or over-allocation. Update tracked funding after the move succeeds. |
| Grant Rooms | `PayInvoice(roomID, invoiceID)` | Direct manager call. Derive the runtime sub-identity, bind canonical invoice terms, spend the exact amount from that room, and require vendor finalization. |
| Vendor | `IssueInvoice(roomAddress, amount, reference)` | Direct vendor signature. Resolve recipient from the signer. Validate the address, positive amount, bounded reference, and denomination. |
| Vendor | `VoidInvoice(invoiceID)` | Issuer can void an open, unsettled invoice. |
| Vendor | `ReadInvoice(invoiceID)` | Return immutable terms and committed status as scalars or a copied value. |
| Vendor | `BeginSettlement(invoiceID)` | Require the exact expected paying sub-realm. Check invoice is open, record balances before transfer, and mark the in-progress settlement. |
| Vendor | `FinalizeSettlement(invoiceID)` | Require the same sub-realm and checkpoint. Validate deltas, finalize once, and emit a settlement event. |
| Both | `Render(path)` | Serve public state through gnoweb. Show only committed and verified status. Bound collection reads and escape output. |

### Funding and payment paths

The funding call attaches coins with one ordinary `MsgCall`. On the host, first require the immediate caller to be a direct user call with `cur.Previous().IsUserCall()` and match its address to the program owner. Read `unsafe.OriginSend()` only after that check. Validate that it contains only the expected amount and denomination. Use the host’s `BankerTypeOriginSend` to move those coins from the host address to the derived room address, then credit tracked funding. The scoped banker for paying an invoice is a `BankerTypeRealmSend` created from the live room sub-identity.

For settlement, the browser supplies IDs. It can display the quoted terms but cannot override them. The host reads terms from the configured vendor realm. The vendor verifies both the trusted host package path and the exact expected room address from the immediate runtime caller. A caller-supplied payer string never establishes identity.

```mermaid
sequenceDiagram
    participant M as Manager
    participant G as Grant Rooms
    participant V as Vendor realm
    participant B as Native bank
    M->>G: Sign PayInvoice(room, invoice)
    G->>V: Read immutable invoice terms
    G->>G: Verify signer, room and funds
    G->>V: Begin settlement as room sub-realm
    V->>B: Snapshot room and recipient balances
    G->>B: Send exact amount from room to vendor
    G->>V: Finalize as the same room sub-realm
    V->>B: Verify exact debit and credit
    V->>V: Mark paid and emit receipt event
    G->>G: Record expense against grant
```

The vendor checks that the source decreased and the recipient increased by exactly the quoted amount using the same transaction’s checkpoints. Require different source and destination addresses. No intermediate calls other than the configured vendor and bank operations are needed. Reject a second settlement while one is in progress. Finalization failure aborts the transaction, including the bank debit and checkpoint. Keep the sub-realm capability inside the host and do not expose general methods that let external integrators mint a paying-room identity or move room funds. A vendor implementation is part of the settlement trust boundary. Publish its source and pin its path.

Visible lifecycle: **Open → Paid** or **Open → Voided**. The internal settlement checkpoint is transient within the transaction. Other readers should never see an in-progress invoice as a successful committed outcome. Keep receipts keyed by invoice ID in the configured vendor realm. Correlate the event to the actual transaction result in the client or proof script. Do not assume the contract can read or persist its transaction hash. If the client cannot resolve a verifiable hash yet, show that the receipt link is pending. The invoice and balance reads remain available through the native realm views.

## 5. Client states and invariants

- **Confirmations.** Show program, room, vendor, denomination, amount, and expected network before asking for a signature. Funding confirmations distinguish a transfer to the room from transaction fees. Monitor the actual transaction result before displaying success.
- **Retries.** Disable repeat clicks while a signed transaction is pending. If the result is uncertain, query the transaction and invoice before asking the user to repeat. The contract’s single-settlement guard remains authoritative across devices.
- **Failures.** Display a clear reason for wrong signer, wrong room, insufficient funds, invalid invoice, or already-paid invoice. Preserve the user’s inputs. Re-read chain state after failure. A failed included transaction may still consume a fee. The room and recipient balance invariants concern the invoice transfer.
- **Boundaries.** Require a direct user call for administrative and payment entry points and compare the authenticated immediate caller to the stored role. Validate initial manager and vendor addresses and runtime payer identity. Reject unsupported coin types, oversized inputs, arithmetic overflow, empty references, wrong chain, and missing rooms or invoices.
- **Stable accounting.** The funder sees an expense only after the vendor commits settlement. Fetch vendor status and the funder’s receipt reference from chain state. A simulated or rejected transaction must never appear as a completed expense.
- **Mainnet readiness.** Keep the project on Onyx with faucet funds during the hackathon. Define room closure and return of remaining funds, manager rotation or loss recovery, and reconcile unsolicited deposits before accepting real money. Confirm current mainnet transfer rules for the chosen asset before a production rollout.

## 6. Acceptance and evidence

| Test | What must be observed |
|---|---|
| Fresh setup | A new funder account creates a program and two grants without seeded state. Distinct native room addresses are visible under one host deployment. |
| Funding and partial setup | Funding Blue increases Blue’s confirmed amount and native balance. Red stays unfunded until its own transfer. Planned allocation and actual balance remain separate. |
| Valid settlement | From Blue 5 and Red 5 test GNOT, the 1 test GNOT invoice pays the configured vendor. Blue finishes at 4, Red stays at 5, the vendor’s balance increases by exactly 1, and the invoice records Blue’s native room address. |
| Unauthorized payer | Blue’s manager cannot pay from Red. A direct call to vendor settlement from a user or unrelated realm cannot forge the room. Both room balances and invoice state stay unchanged. |
| Binding and replay | The public payment API exposes no amount or recipient override. Test wrong grant, a mismatched debit or credit in the vendor verifier, and a second payment on the same invoice. Submit competing payments and verify that only the first valid transaction to commit settles the invoice. |
| Downstream rejection | Induce a controlled rejection **after** the bank send is attempted in a test or explicitly labeled demo fixture. Verify room, vendor, invoice, and funder accounting before and after. Differentiate an included failed transaction from a simulation failure. |
| Client and receipts | Cancel a wallet prompt, handle slow confirmation, reload a receipt in a fresh tab, and verify the final state independently using native realm views and RPC. |
| Deployment reproduction | A fresh tester can follow the README to open the public Onyx views and verify sample receipt links. The documented CLI path can issue and pay a fresh test invoice using authorized accounts. |

Use Gno tests for arithmetic and lifecycle, then a real local node for cross-realm authority, native funds, rollback, and replay. Repeat the essential success and rejection tests on Onyx. Build an explicit test fixture for the post-send rejection. Keep any forced-rejection controls out of the production settlement interface. Capture both pre- and post-state from the same reproducible run. Never present an on-chain log screenshot as proof of settlement without checking delivery status and persisted state.

## 7. Build order and release gates

1. **Complete the settlement proof.** Use the validated sub-realm spike as the starting point. Replace its fixed payment fixture with vendor-issued terms, exact balance checks, and an idempotent receipt. End with a working local create → fund → issue → pay → verify loop and rejection tests.
2. **Deploy to Onyx early.** Pin the current compatible toolchain, confirm chain ID and RPC, generate disposable funded signers, deploy the vendor realm before the importing treasury realm, and verify activation before calling them. Resolve package approval and required import activation separately from upload confirmation.
3. **Implement the funder journey.** Add the setup and funding screens, manager invoice view, and public receipt links. Browser signing is a validation gate. The CLI and native realm pages form the reproducible fallback. Confirm wallet-specific behavior before promising it in the video.
4. **Validate with operators.** Ask one funder or campus organizer to set up a new program and reconcile a sample expense both ways. Record what manual steps disappeared and where they still needed help. Give another builder the reference interface and try an independently maintained invoice integration if available. Report the work actually observed.
5. **Package the submission.** Ship source, README, Onyx links, actual transaction evidence, a short description, and a recorded end-to-end demo. Keep a clean seed script and a short inventory of signers and fixture IDs without including private keys.

**Planning assumption:** solo delivery before the official **18 December 2026, 02:00 WAT** deadline. Reserve the final two days for deployment and demo corrections. Public realm activation, browser signing, and independent validation are schedule dependencies. Core eligibility needs the working public deployment, public repo, and demo. An outside integration and a real operator trial improve the competitive case.

## 8. Landing, video, and judge evidence

Landing headline: **Give every grant its own treasury.** Use one paragraph to explain manual payment-to-invoice matching, the vendor’s verified receipt, and Gno’s separate native identities. Describe ecosystem DAOs, foundations, and campus unions as use cases. Link straight to a pre-funded campus workspace and an already-settled public example. A visitor should be able to inspect the proof without a wallet.

| Video beat | Screen and narration |
|---|---|
| **0:00–0:25** | Landing page. “After funds are distributed, someone still has to match each transfer to a grant and invoice. Grant Rooms gives each grant its own treasury, and the vendor and funder share a verified settlement. Gno gives each grant a distinct address under one deployment.” |
| **0:25–0:45** | Campus workspace. Blue and Red start at 5 test GNOT each. Settle the vendor’s 1 test GNOT invoice from Blue. Show **Blue 4 · Red 5 · Vendor received 1 · Paid by Blue Grant** at once. |
| **0:45–1:05** | Briefly show creating the program with two managers and funding the rooms. Show how a funder opens the paid expense from the program view. |
| **1:05–1:28** | Show one clear failure clip with unchanged room and vendor balances. Reveal the exact room address in the vendor record and the transaction result. Include wrong-room and replay evidence in the linked README. |
| **1:28–1:45** | Close with the public program, vendor realm, transaction links, and source. Include a concrete pilot finding if one was observed. |

Use the existing Grant Rooms rehearsal to practice pacing. Record the submitted video from real Onyx calls. Use **separate vendor realm** for the first-party reference integration. Describe it as independently maintained only if an outside builder actually operates it. Verify readability by showing the first payment on mute to someone unfamiliar with the project.

### Rubric targets

| Criterion | Target | Evidence |
|---|---:|---|
| Technical quality | 38/40 | Immutable terms, native balances, caller authorization, replay protection, verified atomic settlement on public Onyx |
| User appeal | 18/20 | A concise setup flow and one real operator trial with a specific reconciliation observation |
| Creativity | 19/20 | Cross-realm payment identity tied to Gno sub-realms and a verified separate vendor integration |
| Docs and demo | 20/20 | Short landing narration, readable before and after, precise receipts, reproducible README |

The **95/100 total is an internal target**, conditional on the evidence above. Current local prototype results support feasibility. They do not establish that the full product or an independent integration is complete.

## 9. References

- [Official Gnome Tavern rules and judging](https://dorahacks.io/hackathon/gnome-tavern/detail)
- [Gno interrealm specification and sub-realm identities](https://docs.gno.land/resources/gno-interrealm-v2/#55-sub-realm-identities--cursubsubpath)
- [Gno standard libraries and banker](https://docs.gno.land/resources/gno-stdlibs/)
- [Gno.land networks and deployment](https://docs.gno.land/resources/gnoland-networks/)
- [Onyx package approvals](https://gpas.onyx.testnets.gno.land/)
- [Gnoweb and realm rendering](https://docs.gno.land/users/explore-with-gnoweb/)
- [GnoConnect transaction links](https://docs.gno.land/resources/gnoconnect/)
- [Gno testing and filetests](https://docs.gno.land/resources/gno-testing/)
