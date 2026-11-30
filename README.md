# Grant Rooms

Give every grant its own treasury. Pay a vendor-issued invoice once and let the vendor and funder verify the same settlement.

Grant Rooms is a solo Gnome Tavern project for Gno.land. The campus walkthrough will show a funder creating two grant rooms. Blue pays a vendor invoice from its own budget. Red keeps its balance, and the vendor’s receipt identifies which grant paid.

## Build status

This repository contains the implementation spec and a reproducible local feasibility demo. The full product and public Onyx deployment are tracked in the [Gnome Tavern MVP milestone](https://github.com/Ay-obami/grant-rooms/milestone/1). December 16 is the internal delivery target.

## Run the local smoke test

Use Linux x86_64 with Bash, Git, curl, Python 3, and GNU coreutils. The bootstrap pins Gno [`v1.8.0-rc.1`](https://github.com/gnolang/gno/releases/tag/v1.8.0-rc.1) at commit `fc79041f4cd1a7b3ed4b316dc5ac14162eb78730`, the release used by the Onyx feasibility work. It verifies the release binary checksums and stores the toolchain under the checkout’s ignored `.tools/` directory.

```sh
bash scripts/bootstrap-gno.sh
bash scripts/smoke-local.sh
```

The smoke test starts an isolated `dev` chain on a loopback port, creates disposable signers, and funds two derived room addresses. It verifies that a manager cannot spend from the other room, a rejected vendor invoice rolls back the attempted transfer, and a successful payment credits the vendor exactly 1 GNOT with the correct paying room recorded. The script stops the node and removes the temporary wallet directory when it exits.

The realms in `fixtures/local-smoke/` are feasibility fixtures. The reference invoice uses a fixed amount and fixture ID. The product’s vendor-issued immutable invoices are tracked in [#4](https://github.com/Ay-obami/grant-rooms/issues/4) and [#5](https://github.com/Ay-obami/grant-rooms/issues/5).

The public testnet uses chain ID `onyx-1` and RPC `https://rpc.onyx.testnets.gno.land:443`. Public deployment and package activation are tracked in [#8](https://github.com/Ay-obami/grant-rooms/issues/8).

## Build backlog

| Work | Issues |
|---|---|
| Toolchain and core payment loop | [#1](https://github.com/Ay-obami/grant-rooms/issues/1) through [#6](https://github.com/Ay-obami/grant-rooms/issues/6) |
| Native views and public Onyx proof | [#7](https://github.com/Ay-obami/grant-rooms/issues/7) through [#9](https://github.com/Ay-obami/grant-rooms/issues/9) |
| Landing page and product walkthrough | [#10](https://github.com/Ay-obami/grant-rooms/issues/10) through [#12](https://github.com/Ay-obami/grant-rooms/issues/12) |
| Demo and public submission | [#15](https://github.com/Ay-obami/grant-rooms/issues/15) and [#16](https://github.com/Ay-obami/grant-rooms/issues/16) |
| Stretch evidence | [Operator trial](https://github.com/Ay-obami/grant-rooms/issues/13) and [independent vendor integration](https://github.com/Ay-obami/grant-rooms/issues/14) |

The [implementation specification](docs/implementation-spec.md) covers the funder workflow, realm interfaces, payment and receipt invariants, and the Onyx verification and demo plan.
