# Invoices and payments on Onyx

Open the [payments workspace](https://ay-obami.github.io/grant-rooms/payments.html) or look at the [already-settled campus invoice](https://ay-obami.github.io/grant-rooms/payments.html?invoice=1&edition=onyx-v2&room=1). Public invoice and receipt inspection works without a wallet.

1. **Vendor.** Enter your public address, the grant room treasury, an invoice reference, and the amount in test GNOT. Review the terms and sign the issue action. The invoice records the signer as recipient. Share the confirmed invoice ID with the manager.
2. **Room manager.** Load the invoice ID and your room ID. Check the canonical recipient, amount, and authorized treasury. Review is available when the selected room matches, has enough funds, and the invoice is open. Sign as the assigned manager.
3. **Funder.** Load the same invoice ID to see its state and receipt. Use a program ID to open the native budget ledger. The receipt view links the exact transaction once the browser verifies the vendor settlement event and native transfer.

Sign with Adena on `onyx-1` or use the displayed gnokey command and enter the returned hash. Each action remains pending until its transaction is checked on Onyx. An included rejected action is shown separately from the invoice’s current committed state. Draft inputs and pending actions remain in this browser between visits.

The transaction link is reconstructed from the confirmed receipt height and checked against the Onyx execution result. If the RPC history is unavailable, the native invoice and receipt are still linked. Current balances and room-to-invoice authorization are enforced by the realms when the transaction executes.

## Verified role walkthrough

The separate QA program on Onyx used the Venue room and invoice **2**, for **0.1 test GNOT**. The first payment attempt by its assigned manager was included and rejected while the room was unfunded. After a 0.2 test GNOT deposit, the same invoice settled and the room had 0.1 test GNOT available.

| Action | Block | Evidence |
|---|---:|---|
| Vendor issues the invoice | 1,707,501 | [Onyx transaction](https://rpc.onyx.testnets.gno.land:443/tx?hash=%22lgj1DJx%2FPwujZf6%2BWcRJ3RQ2s2BOac0YfUdlV7%2Ft68A%3D%22) |
| Manager attempts payment before funding | 1,707,502 | [Included rejection](https://rpc.onyx.testnets.gno.land:443/tx?hash=%22jlYXIFnLTwfERwQ%2Ba%2FthuCuFXgZF%2FyiABTdEzgIf4zM%3D%22) |
| Manager pays the funded invoice | 1,707,505 | [Onyx transaction](https://rpc.onyx.testnets.gno.land:443/tx?hash=%22J9Y74IriNcRzjb29IsyI6I9uzc5UHI3FGkF6OOOs4js%3D%22) · [Public receipt](https://onyx.testnets.gno.land/r/g1cjsgyp3wek577hftrt7fnn82srq0rehqhahvjc/grantvendor:receipt/2) |
