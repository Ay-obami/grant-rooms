# Funder workspace

Open the [funder workspace](https://ay-obami.github.io/grant-rooms/setup.html) to plan and fund a program on the Onyx testnet. The four program types share the same room, manager, and budget model.

1. Enter the program name and funder’s public Gno address. Create the program before submitting room actions.
2. Add rooms one by one or start with a count. Enter each team's name, manager, and planned allocation in test GNOT. The browser workspace tracks up to 20 rooms in one program.
3. Review and sign each room creation separately. Use Adena on `onyx-1`, or copy the gnokey command and run it with the reviewed address in your local key store.
4. Review a deposit for any created room. Sign with the program owner, then verify the transaction if you used gnokey. New deposits increase confirmed funding without changing the planned allocation.
5. If the browser closes or signing is canceled, return in the same browser. Draft inputs and the pending review are saved locally. For a pending gnokey action, paste the hash from the terminal. If nothing was submitted, clear that pending action and reuse the draft.

Every confirmed action is matched to its included Onyx transaction using the funder, realm, function, arguments, and attached amount. The room cards display the planned amount, confirmed funding, and current available balance. A failed receipt leaves the inputs in place. Open the public program or room view to inspect state independently.

For a local preview, run `python3 -m http.server 8000 --directory docs` and open `http://localhost:8000/setup.html`. The preview still submits and reads on Onyx when you choose to sign.
