# Grant Rooms

Give every grant its own treasury. Pay a vendor-issued invoice once and let the vendor and funder verify the same settlement.

Grant Rooms is a solo Gnome Tavern project for Gno.land. The campus walkthrough will show a funder creating two grant rooms. Blue pays a vendor invoice from its own budget. Red keeps its balance, and the vendor’s receipt identifies which grant paid.

## Build status

This repository contains the implementation spec and backlog. The feasibility prototype ran locally. The full product and public Onyx deployment are tracked in the [Gnome Tavern MVP milestone](https://github.com/Ay-obami/grant-rooms/milestone/1). December 16 is the internal delivery target.

| Work | Issues |
|---|---|
| Toolchain and core payment loop | [#1](https://github.com/Ay-obami/grant-rooms/issues/1) through [#6](https://github.com/Ay-obami/grant-rooms/issues/6) |
| Native views and public Onyx proof | [#7](https://github.com/Ay-obami/grant-rooms/issues/7) through [#9](https://github.com/Ay-obami/grant-rooms/issues/9) |
| Landing page and product walkthrough | [#10](https://github.com/Ay-obami/grant-rooms/issues/10) through [#12](https://github.com/Ay-obami/grant-rooms/issues/12) |
| Demo and public submission | [#15](https://github.com/Ay-obami/grant-rooms/issues/15) and [#16](https://github.com/Ay-obami/grant-rooms/issues/16) |
| Stretch evidence | [Operator trial](https://github.com/Ay-obami/grant-rooms/issues/13) and [independent vendor integration](https://github.com/Ay-obami/grant-rooms/issues/14) |

The [implementation specification](docs/implementation-spec.md) covers the funder workflow, realm interfaces, payment and receipt invariants, and the Onyx verification and demo plan.
