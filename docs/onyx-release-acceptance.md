# Onyx V2 release acceptance

## Public-release scope

The public release uses the deployed Onyx V2 realms without migrating funds. Normal program names and unrestricted contract-authorized wallet operations are enabled. Mainnet is separately selectable, with signing disabled until its contracts are deployed and verified. All amounts below are test GNOT, not real assets.

## Live Adena acceptance evidence

Program #3 (Community Innovation Grants), room #4 (Research Grant). Owner/vendor: g13c6w4ssnu7ja3jemkxq05ct7qfc96gfuqqfn9a. Successor manager: g1q5grmzdvwd8fz9mltdrdylxdsfjm3uajjs2s0w. Room treasury: g13s5cydgrnvvfcy68rs58smsl6f550p4wyn9aj0. Both accounts are controlled by the tester, not independent external users.

| Action | Evidence | Result |
| --- | --- | --- |
| Create normal-name program | request e57a8c3a-79f6-4fac-8d7b-c60cab5e51b1 | Program 3, confirmed request result and record |
| Create room | request f755d2ec-6d83-4b3d-b1a9-564998a9b763 | Room 4, confirmed request result and record |
| Fund room | request 945ca6f5-6735-4bcd-9976-3b2991fa9039 | 5 GNOT credited, exact native/tracked balances |
| Issue and settle RES-001 | issue hash GtEJsKJIY9yBwrkh8+4Yl0o7ctD5qXr2aRZkS0a2Whc=; settlement KHSVJsdC6I09ZzJq+8/9dKxou9IDePQa96ydb6s3pbo= at 1808538 | Invoice 3 paid, 1 GNOT verified receipt, treasury 4 |
| Freeze | Fpst2EQSjB92TZGV9lfUmTf5gNC0p8n7GUdfCaZL0Yw= at 1808578 | Frozen, funds unchanged |
| Repeat freeze | X2bv0jOfYDXvDSpTOhgyCA0BXIYID0JxbuVCBXou5Oc= at 1808599 | Frozen, no financial change |
| Resume | independently verified active lifecycle before threshold transaction | Active, funds unchanged; exact hash not captured |
| Set threshold | vVh/4u+WbjIMuXYHw4ni6mb2BTPfRg3zur4lmsD4yj0= at 1808688 | 500000 ugnot |
| Issue RES-002 | 5k6VAHzwP2Pvmc1MJhjK23frwo19v1BDpqL3++h/N4Y= at 1808866 | Invoice 4 open, 750000 ugnot |
| Unapproved payment | Adena simulation displayed funder invoice approval required; approval disabled | Rejected before broadcast; independently verified invoice open and 4 GNOT unchanged |
| Approve invoice | JNdZvXJzC0HMXDtUgvlXM5CTTjoSBTaR+MgsFo0wkzY= at 1830669 | Owner authorization |
| Settle RES-002 | zGDeqcYH7NLnh5F8mn4z5owLV0S3HbljzN1cY0oEK6M= at 1830886 | Invoice 4 paid, 0.75 GNOT, treasury 3.25 |
| Nominate manager | EP+nVUycSij4YgLZV/rSLb6wy3cYfUErGT7JMajgoxU= at 1831292 | Frozen and pending nominee |
| Accept manager | 97yeVNThvJpWlU+9OB0oc9Xo7Evjjy2ghF5g0jsqpRY= at 1839701 | Different signer; manager updated and nomination cleared |
| Resume after acceptance | jpgyDCSM4FqndQwNr9cMYdu/Dw9n32XQvMoiAjcUIuY= at 1839797 | Owner resumed, new manager retained |
| Issue RES-003 | 0EMLnvYube9SLFXpbavKV18fWJ95hnUXLKvjsVAtboA= at 1839831 | Invoice 5 open, 250000 ugnot |
| Settle RES-003 | xdzDULvP3yaca5IkB8zC4iH93whfBiRp1lsn0EUMjNg= at 1839875 | Account 2 signed PayInvoice(4,5); Account 1 received 0.25 GNOT; treasury 3 |
| Request closure | lifecycle closeHeight 1840058 | Recorded notice |
| Manager consents | lifecycle closeApproved=1 | Recorded consent; exact transaction hash not captured |
| Close and return funds | JK/K9a3clGRYBUY9ocDtZwpfzszr/4V6L9x/7L5f830= at 1840121 | Closed, bank transfer of 3000000 ugnot to owner and RoomFundsReturned/RoomClosed events verified |

Final reconciliation: allocated 5, funded 5, spent 2, returned 3, native balance 0, available 0, untracked 0, shortfall 0. Receipts 3, 4 and 5 independently verified. Existing campus program 1 unchanged: Blue 3.5 GNOT, Red 5 GNOT.

## Release gates

| Gate | Evidence/status |
| --- | --- |
| Normal-name creation, individual room and funding | Passed actual Adena and chain checks |
| Wallet cancellation and recovery | Earlier isolated wallet build and automated tests; account connection recovered on current build |
| Atomic room/funding batches through Adena | Both passed on program 4 |
| Vendor issuance and separate-manager settlement | Passed with two tester-controlled accounts |
| Invoice voiding through Adena | Passed invoice 6; payment unavailable for assigned manager |
| Approval threshold, rejected unapproved payment, successful approval and settlement | Passed |
| Manager nomination, acceptance, freeze/resume | Passed |
| Unauthorized signer / former manager rejection | Wrong connected signer prevented during live UI check; prior local contract evidence includes manager rotation. Specific former-manager extension rejection hash not captured |
| Wrong room, insufficient funds, replay | Live UI prevention and unchanged chain balances verified; earlier local contract rejection tests passed |
| Closure, consent and exact fund return | Passed |
| Owner nomination/acceptance and later deposit sweep | Passed; program 4 owner changed and closed room 4 sweep independently verified |
| Mainnet contract deployment | Absent; disabled signing |
| Primary domain promotion | All planned live wallet workflows complete; final regression and deployment verification required |

Do not capture secrets. Preserve unresolved intents and transaction hashes. Never automatically resubmit. The public release branch remains independently inspectable; promoting the primary domain requires the remaining gates or an explicit release-scope decision by the maintainer.

## Additional acceptance: program 4

Research Innovation Fund: room 5 Equipment Grant allocated 2 GNOT, room 6 Research Materials allocated 3 GNOT, both managed by Account 2. Both rooms created individually. Funding batch request 7bb5a6d2-725e-485f-95c5-35499b010d80 independently verified: Kind=FundRoomsBatch, Payload=5:2000000,6:3000000, Amount=5000000. Exact native and tracked balances match; zero spent, untracked or shortfall. Hash not captured. Bulk UX regression passed; subsequent live batch room creation verified below.

## Final acceptance continuation

Batch room creation: request 6bac55bc-fd38-4695-bef9-4eaddcec7bfc, Kind=AddRoomsBatch, Amount=2, result ID=7. Program 4 now has four rooms; rooms 7 and 8 each allocated 1 GNOT, native and tracked funding zero, both managed by Account 2. One Adena approval and exact operation payload independently verified; hash not captured.

Invoice 6 EQU-VOID-001 issued at 1840690 (O32FqZ9/P0exY5O7CroJWp5k8BzzDuhRYD9zGcxbc7k=), voided with chain state independently verified; room 5 remains 2 GNOT. Screenshot and browser account read show assigned manager Account 2 cannot review payment of voided invoice. Void transaction link guUdgijjswLWxcxU/9IbS3nmgaHd8QwcGuyjCrgyrro=; exact call not independently decoded in this round.

Invoice 7 EQU-TEST-002: attempted review on Account 1 while Account 2 was assigned; wallet mismatch prevented signing, invoice remained open, balances unchanged. Account 2 subsequently settled invoice 7 from correct room 5 at 1841272, hash 7NPbcBRRBHcOhgVADOtPWt/2/erB52YFwpmKMk6l0cg=. Decoded PayInvoice(5,7), exact 250000 ugnot receipt, room 5 native 1750000 and spent 250000; room 6 unchanged at 3000000. The screenshot does not establish a wrong-room rejection; retain that gate as pending live UI evidence. Payment UX now places explicit eligibility guidance and pre-signing errors adjacent to payment action. Paid and voided live read-only browser checks passed across 16 layout/theme cases, 19 client tests passed. No contract changes.

## Final live checks

Invoice 8 TRAIN-TEST-001, 0.5 GNOT, authorized room 7: user screenshots demonstrate the wrong-room warning and disabled payment with room 6 selected (3 GNOT available), and insufficient-funding warning and disabled payment with room 7 selected (0 GNOT). Independent chain reads confirm invoice 8 remained open and both balances unchanged. Replay UI check for paid invoice 7 displayed Payment already confirmed. This invoice cannot be paid again; payment action absent, chain state and 0.25 GNOT expenditure unchanged. These are UI prevention checks, distinct from the earlier contract-level rejections.

Program 4 ownership transferred to Account 2 (g1q5grmzdvwd8fz9mltdrdylxdsfjm3uajjs2s0w), pending nominee empty. Chain records preserve four rooms, 5 GNOT funding, 0.25 GNOT spent, 4.75 GNOT available, invoice 7 paid and invoice 8 open. Exact nomination and acceptance hashes not captured; resulting ownership and financial state independently verified.

Closed room 4 later deposit recovery: SweepClosedRoom(4), signed by Account 1, hash r5CemBJaDoBAG+0+Y1OBllQ1+PsFfZcpeMjq1WfV5GQ=, block 1841706, error null. Bank.TransferEvent returned 100000 ugnot from room treasury to owner; RoomFundsReturned tracked=0, untracked=100000. Room remains closed, original funded=5000000, spent=2000000, returned=3000000, native/available/untracked/shortfall=0. Original return accounting unchanged.

All seven-stage plan live transaction and UI acceptance requirements are complete. Two accounts controlled by one tester, not external adoption or a security audit. Mainnet remains disabled. Latest GitHub CI run 49177602768: client and browser jobs passed; all local-chain contract assertions and V2 browser assertions passed, but realm job exited 1 due to a Chrome temporary profile cleanup race (Directory not empty). Test harness now uses graceful Chrome shutdown, isolated process-group cleanup on Linux and bounded retry of directory removal. Persistent cleanup errors remain failures. Final regression required on corrected harness.

## Release promotion record

GitHub Actions run [49180226427](https://github.com/PapyT/grant-rooms/actions/runs/49180226427) completed successfully for 3da85c5ccbf2e51b43a8eec0e2ae39671f3d14b0: client, browser, and realms jobs all passed. PAPY-T local regression also passed 19 client tests, 40 standard layouts, 8 batch layouts, 16 payment guidance layouts and 8 mainnet layouts. The verified release is the existing Onyx V2 deployment, not a mainnet contract deployment. Upstream PR #33 was merged as bfb4ea219d64d9a885d1a23aab9f5d2365b405c0; the newer public release supersedes its preview-only controls. The upstream simulated wallet-cancellation check and read-only preview FAQ safeguard are retained and adapted to the public interface. No realm source or deployment addresses changed.
