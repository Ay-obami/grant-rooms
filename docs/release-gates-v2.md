# V2 release gates and acceptance protocol

This is a testnet release candidate. The public web frontend continues to use the pinned Onyx V1 manifest. Do not edit the production manifest or reuse V1 package addresses until a fresh V2 release has passed signed positive and negative test cases.

The PR preview uses Onyx V2 with Adena signing enabled. Use a disposable Onyx wallet and test GNOT. Choose any valid program name, then test room creation and funding, vendor invoice issuance and settlement, and an authorized governance change. Wallet approvals and chain confirmation are required for changes. The preview deployment is for acceptance testing before promotion to the public site.

## Reproduce the engineering verification

1. `bash scripts/bootstrap-gno.sh --onyx` installs the pinned compatible release.
2. `node --test tests/client.test.mjs` runs client validation tests.
3. `GRANT_ROOMS_GNO_VERSION=v1.8.1-rc.1 bash scripts/smoke-local.sh` runs disposable local chain tests, including governance, durable request keys, bounded atomic batches, downstream merchant reconciliation and real RPC client recovery.
4. With Chrome, requests and websocket-client installed, add `GRANT_ROOMS_BROWSER_V2=1` to step 3 for the browser recovery test. It copies the frontend into a temporary directory with a local-chain manifest; production flags do not change.
5. For the V1 visual and public-read regression, run `python3 scripts/browser-check.py --live` when the public RPC is reachable.

## Public Onyx deployment

- Check that the official endpoint reports `onyx-1`. The official `rpc.latest.testnets.gno.land:443` alias must be checked each time because it follows the active testnet.
- Use a disposable funded signer whose address is not the V1 deployer. Never copy a wallet secret into the repo or use mainnet funds.
- Run `bash scripts/preflight-onyx-v2.sh DEPLOYER NEW_DIRECTORY`. This read-only gate checks the chain, balance and package absence; it does not broadcast. Inspect the returned test GNOT balance against deployment fees and storage deposits.
- Follow the signed upload steps in [onyx-deployment.md](onyx-deployment.md) using the staged directories and their SHA-256 manifest. Publish vendor, then treasury, then views. Record each committed upload hash and wait for the package to become live before relying on it. If a broadcast response is ambiguous, query package and transaction state; never blindly retry.
- Execute signed create/room/fund, valid payment, wrong-room/manager rejection, retry protection, batch rollback, approval threshold, manager rotation, closure and return scenarios against new V2-only test records. Record before/after balances, exact hashes, block heights and package paths. Verify the V1 sample is untouched.
- Exercise Adena on the actual public frontend after a fresh V2 preview has been deployed. Record correct and wrong-network behavior, cancellation, lost hash recovery, retry, review terms, and batch gas/deposit limits. Use CLI for fallback, not as a substitute for actual wallet extension testing.
- Only after reviewing evidence, create a versioned V2 manifest; enable requestKeys, indexedDiscovery, batches and lifecycle together for the verified V2 packages. Keep V1 evidence and links available.

## Operator trial (independent participant)

Recruit a grant administrator who has not developed the application. Use test GNOT and a disposable test wallet. Do not guide them through the first attempt. Ask them to:
1. Open the product and describe who it is for.
2. Create a program, add two rooms, allocate and fund them.
3. Find a room on a fresh browser, identify available vs spent, then find the correct invoice.
4. Review a vendor payment, reconcile its receipt, export the financial records, and explain why a wrong-room payment was rejected.
5. Locate the governance controls and explain the closure rule.

Record participant consent, role (not unnecessary identifiers), environment, task completion, time, errors, assistance required, ease rating (1–5), comments and observable usability issues. A real participant's result is required; developer self-testing cannot close this gate.

## External developer integration

A reference downstream merchant realm exists at `fixtures/local-smoke/partner`. It reads the canonical committed invoice and receipt from another realm and checks the merchant, exact amount, room, denomination and replay protection. It has no treasury banker or payment authority. Its smoke tests are technical interoperability evidence, not third-party adoption.

Give the interface contract and a fresh testnet invoice to an independent developer. Ask them to implement their own receipt consumer in a separate namespace, verify payment and reject an unpaid/wrong/replayed receipt. Record their repository commit, package path, transaction hashes and feedback. The treasury still settles through its pinned canonical vendor realm; arbitrary third-party settlement providers are not supported.

## Demo recording checklist

Target three minutes. Open with the actual grant problem and two native balances, not a static mock-up. Show the program overview, invoice, wrong-room rejection, correct payment, balance change, receipt and merchant reconciliation. Show mobile/theme support and one V2 governance or retry scenario only if that exact public deployment has been verified. Distinguish live testnet from local evidence on screen. Explain why separate native sub-realms and cross-realm settlement matter. End with the target operator and next validation step. Do not label a local capture as public proof.

## Security and release decisions

- Batch operations are capped at three entries to bound gas and storage costs. Their CLI review uses a larger configured gas budget; these are testnet estimates, not a guaranteed public fee.
- Same-key recovery compares committed payloads and immutable invoice terms. Local draft data is not financial truth.
- Owner freeze and delayed closure remain explicit funder powers; they are not an independent multisig. Threshold approval is per invoice. Owner key loss, collusion, non-GNOT recovery, mainnet compliance and independent security review remain unresolved.
