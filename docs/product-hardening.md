# Product hardening release candidate

## Deployment boundary

The frontend manifest defaults to the existing Onyx V1 packages. It does not enable V2 governance or address-indexed discovery. No existing treasury has been migrated, upgraded, frozen, closed or moved. The original Onyx records remain inspectable. V1 lacks on-chain role indexes; the new workspace performs explicit bounded ID lookups and identifies unavailable reads rather than claiming complete results. V1 confirmations use RPC matching and polling, with manual recovery when a broadcast is uncertain. Never blindly resubmit an uncertain action.

The V2 source adds a custody policy, historical role and invoice indexes, business-reference deduplication, events and durable request-key methods. These are candidate contracts, not a mainnet financial product. Deploy them in a **fresh** authorized testnet namespace after review. The existing V1 namespace is not an upgrade target. Stage source with the new namespace, independently verify package activation and signed positive/negative test transactions, capture package digests and commit IDs, and only then update the checked-in deployment manifest. The V2 client includes request-key recovery, bounded batch review and indexed invoice lookup. These capabilities remain disabled on the public V1 manifest; verify the V2 client against a fresh public deployment before activation. See [V2 acceptance protocol](release-gates-v2.md).

## What changed

- Branded geometric treasury logo, favicon, accessible light/dark/system preference, responsive touch controls, reduced motion and shared design tokens.
- Read-only overview, owner/manager/vendor range discovery, program drill-down, balance totals, room reconciliation, room-specific invoice links and spreadsheet-safe CSV exports.
- Restore committed programs, switch programs, archive drafts, guided next-room and deposit actions, and a higher bounded room limit.
- Registered-room validation for invoices, vendor void action, improved confirmation polling and explicit uncertain-transaction handling.
- Candidate V2 owner and manager handover, freeze/unfreeze, threshold approvals, delayed closure and recovery, owner transfer, duplicate-reference protection, role/invoice indexes, and durable operation keys.
- Governance UI is explicitly disabled on the existing V1 deployment; signed operations must be tested on a fresh V2 release before enabling.
- Node unit tests, Chrome responsive/browser checks, expanded local-chain smoke tests, and CI configuration.

## Custody policy

The funder can freeze a room immediately; this is a governance power, not a decentralized multisig guarantee. A nominated manager must accept, after which the owner explicitly unfreezes. A closure request freezes spending; the current manager may consent or the owner waits 100 chain blocks. Closed rooms return native GNOT to the current program owner. Untracked GNOT is explicitly recorded separately from returned allocated funds. Non-GNOT recovery is not implemented. Threshold approval is per invoice, not a cumulative spending policy; split invoices and collusion remain possible. Owner recovery requires an authorized owner; lost owner keys are not recovered by this model. All current records and metadata are public. V2 still trusts its configured vendor realm.

## Release gates

- Local suite: preserve original authorization, native asset movement, atomic rollback, room isolation, replay rejection and Gnoweb behavior; add lifecycle and request-key regression scenarios.
- Client: exact integer conversion, address/ID validation, CSV formula safety, bounded lookups, transaction hash and shell quoting tests.
- Browser: test all five pages at 320, 375, 768 and 1440 CSS pixels in light/dark; check system preference persistence; optional live read-only Onyx dashboard, program restoration and receipt.
- Prior to V2 activation: independent smart-contract review, fresh namespace deployment, live signed governance and idempotency cases, browser request-key integration, wallet extension E2E, cost/size benchmarks, and recovery policy approval.
- Prior to mainnet: independent security audit, documented funder custody terms, loss/compromise policy, migration and operational procedures, privacy/compliance assessment and real-money approval.
- External operator observation, independent vendor-realm implementation and final recorded submission demo must be completed with real participants. Do not manufacture evidence.

## Demo checklist

Open the public overview without a wallet; load program 1; show Blue 4 and Red 5 test GNOT; inspect invoice AV-104 and its verified receipt; show the documented wrong-room rejection; demonstrate mobile/theme navigation; explain the distinction between live V1 and V2 candidate governance. Use disposable authorized test signers for any new transaction. Record the demo and publish actual evidence only after rehearsal.
