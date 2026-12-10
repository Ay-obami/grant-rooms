#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
tool_version="${GRANT_ROOMS_GNO_VERSION:-v1.8.0-rc.1}"
tool_root="$repo_root/.tools/gno/$tool_version"
key="$tool_root/bin/gnokey"
dev="$tool_root/bin/gnodev"
treasury=gno.land/r/grant_rooms_smoke/treasury
vendor=gno.land/r/grant_rooms_smoke/vendor
partner=gno.land/r/grant_rooms_partner/merchant
namespace="${GRANT_ROOMS_TEST_NAMESPACE:-ayobami}"
grant_rooms="gno.land/r/$namespace/grantrooms"
grant_vendor="gno.land/r/$namespace/grantvendor"
grant_views="gno.land/r/$namespace/grantviews"

if [[ ! -x "$key" || ! -x "$dev" || ! -d "$tool_root/source" ]]; then
  printf '%s\n' 'Run bash scripts/bootstrap-gno.sh from the checkout first.' >&2
  exit 1
fi

run_dir="$(mktemp -d)"
node_pid=
cleanup() {
  local status=$?
  if [[ -n "$node_pid" ]]; then
    kill "$node_pid" 2>/dev/null || true
    wait "$node_pid" 2>/dev/null || true
  fi
  if (( status != 0 )); then
    if [[ -f "$run_dir/tx.log" ]]; then cat "$run_dir/tx.log" >&2; fi
    for log in "$run_dir"/competing-*.log; do
      if [[ -f "$log" ]]; then cat "$log" >&2; fi
    done
    if [[ -f "$run_dir/node.log" ]]; then
      sed '/mnemonic=/d' "$run_dir/node.log" | tail -25 >&2
    fi
  fi
  rm -rf -- "$run_dir"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

read -r port web_port < <(python3 - <<'PYTHON'
import socket
with socket.socket() as rpc_listener, socket.socket() as web_listener:
    for listener in (rpc_listener, web_listener):
        listener.bind(("127.0.0.1", 0))
    print(rpc_listener.getsockname()[1], web_listener.getsockname()[1])
PYTHON
)
rpc="http://127.0.0.1:$port"
web="http://127.0.0.1:$web_port"
rooms_page="/${grant_rooms#*/}"
vendor_page="/${grant_vendor#*/}"
views_page="/${grant_views#*/}"
key_home="$run_dir/keys"
mkdir -m 700 "$key_home"
password="$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')"
for signer in blue red payee; do
  printf '%s\n%s\n' "$password" "$password" | "$key" add -home "$key_home" \
    -insecure-password-stdin -nobackup "$signer" >"$run_dir/key.log" 2>&1
done
signer_address() {
  "$key" list -home "$key_home" | sed -n "s/.*$1 (local) - addr: \([^ ]*\).*/\1/p"
}
payee="$(signer_address payee)"
blue_manager="$(signer_address blue)"
red_manager="$(signer_address red)"
test -n "$payee" && test -n "$blue_manager" && test -n "$red_manager"

fixture_dir="$run_dir/fixtures"
cp -R "$repo_root/fixtures/local-smoke" "$fixture_dir"
staged_realms="$run_dir/realms"
if [[ "$namespace" == ayobami ]]; then
  cp -R "$repo_root/realms" "$staged_realms"
else
  bash "$repo_root/scripts/prepare-onyx.sh" "$namespace" "$staged_realms"
  sed -i "s@/r/ayobami/grantvendor@/r/$namespace/grantvendor@g" \
    "$fixture_dir/treasury/foreign_settlement.gno" "$fixture_dir/settlement/rollback.gno" "$fixture_dir/partner/merchant.gno"
fi
cp "$fixture_dir/settlement/rollback.gno" "$staged_realms/grantrooms/"
"$dev" local -C "$fixture_dir" -root "$tool_root/source" \
  -home "$key_home" -add-account blue=1000000000ugnot -add-account red=1000000000ugnot \
  -add-account payee=100000000ugnot,1000000utest -no-watch -web-listener "127.0.0.1:$web_port" \
  -node-rpc-listener "127.0.0.1:$port" vendor treasury \
  "$staged_realms/grantrooms" "$staged_realms/grantvendor" "$staged_realms/grantviews" "$fixture_dir/partner" >"$run_dir/node.log" 2>&1 &
node_pid=$!

render() {
  "$key" query -remote "$rpc" vm/qrender -data "$1:$2" | sed -n 's/^data: //p'
}
web_page() {
  curl --fail --silent --show-error --max-time 10 "$web$1"
}
bank_balance() {
  "$key" query -remote "$rpc" "bank/balances/$1" |
    sed -n 's/^data: "\(.*\)"$/\1/p' | tr ',' '\n' | sed -n 's/^\([0-9][0-9]*\)ugnot$/\1/p'
}
tx() {
  local action="$1"; shift
  printf '%s\n' "$password" | "$key" maketx "$action" -home "$key_home" \
    -insecure-password-stdin -remote "$rpc" -chainid dev -simulate skip \
    -gas-wanted "${gas_wanted:-16000000}" -gas-fee "${gas_fee:-100000ugnot}" "$@" >"${tx_log:-$run_dir/tx.log}" 2>&1
}
call() {
  local pkgpath="$1"; shift
  tx call -pkgpath "$pkgpath" "$@"
}
query_value() {
  "$key" query -remote "$rpc" vm/qeval -data "$1.$2" | sed -n 's/^data: //p'
}
evaluate() {
  query_value "$grant_rooms" "$1"
}
invoice_value() {
  query_value "$grant_vendor" "$1"
}
expect_invoice_query_rejected() {
  local reason="$1"; shift
  if "$key" query -remote "$rpc" vm/qeval -data "$grant_vendor.$1" >"$run_dir/query.log" 2>&1; then
    printf '%s\n' 'Expected an invoice query to be rejected' >&2
    exit 1
  fi
  grep -Fq "$reason" "$run_dir/query.log"
}
expect_rejected() {
  local reason="$1"; shift
  if call "$@"; then
    printf '%s\n' 'Expected a rejected transaction' >&2
    exit 1
  fi
  grep -Fq "$reason" "$run_dir/tx.log"
  grep -Fq 'TX HASH:' "$run_dir/tx.log"
}

for attempt in {1..60}; do
  if [[ "$(render "$vendor" "" 2>/dev/null || true)" == unpaid ]]; then break; fi
  sleep 0.25
done
test "$(render "$vendor" "")" = unpaid
web_page "$rooms_page" >"$run_dir/page.html"
grep -Fq 'No grant programs have been created' "$run_dir/page.html"
web_page "$vendor_page" >"$run_dir/page.html"
grep -Fq 'No invoices have been issued' "$run_dir/page.html"
call "$grant_rooms" -func CreateProgram -args 'OAU Campus Grants' -args campus payee
call "$grant_rooms" -func CreateProgram -args 'Independent Program' -args custom red
expect_rejected 'program owner required' "$grant_rooms" -func AddRoom \
  -args 1 -args 'Wrong Grant' -args Red -args "$red_manager" -args 5000000 red
expect_rejected 'allocation must be positive' "$grant_rooms" -func AddRoom \
  -args 1 -args Blue -args 'Blue Team' -args "$blue_manager" -args 0 payee
expect_rejected 'invalid manager address' "$grant_rooms" -func AddRoom \
  -args 1 -args Blue -args 'Blue Team' -args invalid -args 5000000 payee
expect_rejected 'setup does not accept attached funds' "$grant_rooms" -func AddRoom \
  -send 1000000ugnot -args 1 -args Blue -args 'Blue Team' -args "$blue_manager" -args 5000000 payee
call "$grant_rooms" -func AddRoom -args 1 -args Blue -args 'Blue Team' -args "$blue_manager" -args 5000000 payee
call "$grant_rooms" -func AddRoom -args 1 -args Red -args 'Red Team' -args "$red_manager" -args 5000000 payee
call "$grant_rooms" -func AddRoom -args 2 -args Blue -args 'Another Blue Team' -args "$red_manager" -args 5000000 red
test "$(evaluate 'ReadProgram(1).Owner')" = "(\"$payee\" .uverse.address)"
test "$(evaluate 'ReadProgram(1).RoomCount')" = '(2 int64)'
test "$(evaluate 'ProgramRoomID(1, 1)')" = '(1 int64)'
test "$(evaluate 'ProgramRoomID(1, 2)')" = '(2 int64)'
test "$(evaluate 'ProgramRoomID(2, 1)')" = '(3 int64)'
test "$(evaluate 'ReadRoom(1).Manager')" = "(\"$blue_manager\" .uverse.address)"
test "$(evaluate 'ReadRoom(2).Manager')" = "(\"$red_manager\" .uverse.address)"
test "$(evaluate 'ReadRoom(1).Allocated')" = '(5000000 int64)'
blue_grant="$(evaluate 'ReadRoom(1).Treasury')"
red_grant="$(evaluate 'ReadRoom(2).Treasury')"
other_grant="$(evaluate 'ReadRoom(3).Treasury')"
for grant in "$blue_grant" "$red_grant" "$other_grant"; do
  grep -Eq '^\("g1[[:alnum:]]{38}" \.uverse\.address\)$' <<<"$grant"
done
test "$blue_grant" != "$red_grant" && test "$blue_grant" != "$other_grant" && test "$red_grant" != "$other_grant"
test "$(evaluate 'ReadRoom(1).Treasury')" = "$blue_grant"
printf '%s\n' 'PASS: program ownership, ordered IDs, separate managers and stable native room addresses'

blue_address="$(sed -E 's/^\("([^"]+)".*/\1/' <<<"$blue_grant")"
red_address="$(sed -E 's/^\("([^"]+)".*/\1/' <<<"$red_grant")"
call "$grant_rooms" -func FundRoom -args 1 -send 2000000ugnot payee
test "$(evaluate 'ReadRoomBalance(1).Available')" = '(2000000 int64)'
test "$(evaluate 'ReadRoomBalance(2).Native')" = '(0 int64)'
expect_rejected 'program owner required' "$grant_rooms" -func FundRoom -args 1 -send 1000000ugnot blue
expect_rejected 'funding exceeds room allocation' "$grant_rooms" -func FundRoom -args 1 -send 3000001ugnot payee
expect_rejected 'attach a positive ugnot amount only' "$grant_rooms" -func FundRoom -args 1 -send 1000000utest payee
expect_rejected 'attach a positive ugnot amount only' "$grant_rooms" -func FundRoom -args 1 -send 1ugnot,1utest payee
expect_rejected 'attach a positive ugnot amount only' "$grant_rooms" -func FundRoom -args 1 payee
test "$(evaluate 'ReadRoomBalance(1).Native')" = '(2000000 int64)'
test "$(evaluate 'ReadRoomBalance(1).Funded')" = '(2000000 int64)'
test "$(bank_balance "$blue_address")" = 2000000
call "$grant_rooms" -func FundRoom -args 1 -send 3000000ugnot payee
call "$grant_rooms" -func FundRoom -args 2 -send 5000000ugnot payee
tx send -to "$blue_address" -send 1000000ugnot red
test "$(evaluate 'ReadRoomBalance(1).Allocated')" = '(5000000 int64)'
test "$(evaluate 'ReadRoomBalance(1).Spent')" = '(0 int64)'
test "$(evaluate 'ReadRoomBalance(1).Native')" = '(6000000 int64)'
test "$(evaluate 'ReadRoomBalance(1).Untracked')" = '(1000000 int64)'
test "$(evaluate 'ReadRoomBalance(1).Available')" = '(5000000 int64)'
test "$(evaluate 'ReadRoomBalance(2).Untracked')" = '(0 int64)'
test "$(bank_balance "$red_address")" = 5000000
printf '%s\n' 'PASS: owner deposits stay isolated and direct transfers do not increase spendable funding'

expect_invoice_query_rejected 'invoice not found' 'ReadPayableInvoice(1).Amount'
expect_rejected 'invalid room address' "$grant_vendor" -func IssueInvoice -args invalid -args 1000000 -args AV-104 payee
expect_rejected 'invoice amount must be positive' "$grant_vendor" -func IssueInvoice -args "$blue_address" -args 0 -args AV-104 payee
expect_rejected 'invoice reference must contain' "$grant_vendor" -func IssueInvoice -args "$blue_address" -args 1000000 -args ' ' payee
expect_rejected 'invoice management does not accept attached funds' "$grant_vendor" -func IssueInvoice \
  -send 1000000ugnot -args "$blue_address" -args 1000000 -args AV-104 payee
call "$grant_vendor" -func IssueInvoice -args "$blue_address" -args 1000000 -args ' AV-104 ' payee
test "$(invoice_value 'ReadInvoice(1).ID')" = '(1 int64)'
test "$(invoice_value 'ReadInvoice(1).Reference')" = '("AV-104" string)'
test "$(invoice_value 'ReadInvoice(1).Room')" = "(\"$blue_address\" .uverse.address)"
test "$(invoice_value 'ReadInvoice(1).Issuer')" = "(\"$payee\" .uverse.address)"
test "$(invoice_value 'ReadPayableInvoice(1).Recipient')" = "(\"$payee\" .uverse.address)"
test "$(invoice_value 'ReadPayableInvoice(1).Amount')" = '(1000000 int64)'
test "$(invoice_value 'ReadPayableInvoice(1).Denom')" = '("ugnot" string)'
expect_rejected 'invoice issuer required' "$grant_vendor" -func VoidInvoice -args 1 blue
test "$(invoice_value 'ReadInvoice(1).State')" = '("open" string)'
call "$grant_vendor" -func VoidInvoice -args 1 payee
test "$(invoice_value 'ReadInvoice(1).State')" = '("voided" string)'
test "$(invoice_value 'ReadInvoice(1).Amount')" = '(1000000 int64)'
test "$(invoice_value 'ReadInvoice(1).Recipient')" = "(\"$payee\" .uverse.address)"
expect_invoice_query_rejected 'invoice is not open' 'ReadPayableInvoice(1).Amount'
expect_rejected 'invoice is not open' "$grant_vendor" -func VoidInvoice -args 1 payee
call "$grant_vendor" -func IssueInvoice -args "$red_address" -args 2000000 -args AV-105 payee
test "$(invoice_value 'ReadPayableInvoice(2).Room')" = "(\"$red_address\" .uverse.address)"
printf '%s\n' 'PASS: invoices fix payment terms, require the issuer to void, and exclude missing or voided invoices from payment'

call "$grant_vendor" -func IssueInvoice -args "$blue_address" -args 5250000 -args AV-106 payee
call "$grant_vendor" -func IssueInvoice -args "$blue_address" -args 1250000 -args AV-107 payee
expect_rejected 'assigned room manager required' "$grant_rooms" -func PayInvoice -args 1 -args 4 payee
payee_before="$(bank_balance "$payee")"
test -n "$payee_before"
expect_rejected 'assigned room manager required' "$grant_rooms" -func PayInvoice -args 1 -args 4 red
expect_rejected 'invoice belongs to a different room' "$grant_rooms" -func PayInvoice -args 1 -args 2 blue
expect_rejected 'insufficient available room funds' "$grant_rooms" -func PayInvoice -args 1 -args 3 blue
expect_rejected 'invoice is not open' "$grant_rooms" -func PayInvoice -args 1 -args 1 blue
expect_rejected 'invoice payment does not accept attached funds' "$grant_rooms" -func PayInvoice \
  -send 1000000ugnot -args 1 -args 4 blue
expect_rejected 'authorized room sub-realm required' "$grant_vendor" -func BeginSettlement -args 4 blue
expect_rejected 'authorized room sub-realm required' "$grant_vendor" -func FinalizeSettlement -args 4 blue
expect_invoice_query_rejected 'settlement not found' 'ReadSettlement(4).Amount'
test "$(invoice_value 'ReadInvoice(4).State')" = '("open" string)'
test "$(bank_balance "$blue_address")" = 6000000
test "$(bank_balance "$red_address")" = 5000000
test "$(bank_balance "$payee")" = "$payee_before"
test "$(evaluate 'ReadRoomBalance(1).Spent')" = '(0 int64)'

call "$grant_rooms" -func PayInvoice -args 1 -args 4 blue
grep -F 'TX HASH:' "$run_dir/tx.log"
grep -Fq '"type":"InvoiceSettled"' "$run_dir/tx.log"
settlement_height="$(awk '/^HEIGHT:/ {print $2}' "$run_dir/tx.log")"
test "$(invoice_value 'ReadInvoice(4).State')" = '("paid" string)'
test "$(invoice_value 'ReadSettlement(4).InvoiceID')" = '(4 int64)'
test "$(invoice_value 'ReadSettlement(4).Room')" = "(\"$blue_address\" .uverse.address)"
test "$(invoice_value 'ReadSettlement(4).Recipient')" = "(\"$payee\" .uverse.address)"
test "$(invoice_value 'ReadSettlement(4).Amount')" = '(1250000 int64)'
test "$(invoice_value 'ReadSettlement(4).Denom')" = '("ugnot" string)'
test "$(invoice_value 'ReadSettlement(4).Height')" = "($settlement_height int64)"
test "$(evaluate 'ReadRoomBalance(1).Available')" = '(3750000 int64)'
test "$(evaluate 'ReadRoomBalance(1).Untracked')" = '(1000000 int64)'
expect_rejected 'invoice is not open' "$grant_rooms" -func PayInvoice -args 1 -args 4 blue
expect_invoice_query_rejected 'invoice is not open' 'ReadPayableInvoice(4).Amount'
test "$(evaluate 'ReadRoomBalance(1).Spent')" = '(1250000 int64)'
test "$(evaluate 'ReadRoomBalance(2).Spent')" = '(0 int64)'
test "$(bank_balance "$blue_address")" = 4750000
test "$(bank_balance "$red_address")" = 5000000
test "$(bank_balance "$payee")" = "$((payee_before + 1250000))"
printf '%s\n' 'PASS: canonical invoice settled once for 1.25 GNOT, with an exact vendor credit and room debit'

call "$grant_vendor" -func IssueInvoice -args "$blue_address" -args 2000000 -args AV-108 payee
payee_before="$(bank_balance "$payee")"
blue_before="$(bank_balance "$blue_address")"
red_before="$(bank_balance "$red_address")"
accounting_before="$(evaluate 'ReadRoomBalance(1)')"
expect_rejected 'invoice settlement balance mismatch' "$grant_rooms" -func ExerciseSettlementRollback \
  -args 1 -args 5 blue
grep -Eq '^EVENTS:[[:space:]]+\[\]$' "$run_dir/tx.log"
test "$(bank_balance "$blue_address")" = "$blue_before"
test "$(bank_balance "$red_address")" = "$red_before"
test "$(bank_balance "$payee")" = "$payee_before"
test "$(evaluate 'ReadRoomBalance(1)')" = "$accounting_before"
test "$(invoice_value 'ReadInvoice(5).State')" = '("open" string)'
expect_invoice_query_rejected 'settlement not found' 'ReadSettlement(5).Amount'
printf '%s\n' 'PASS: vendor rejection after the native send restored balances, invoice state, and grant accounting'

# Two clients submit the same invoice independently, with distinct transaction memos.
# Copy the disposable key store so opening it does not serialize the clients.
cp -R "$key_home" "$run_dir/competing-a"
cp -R "$key_home" "$run_dir/competing-b"
(
  key_home="$run_dir/competing-a" tx_log="$run_dir/competing-a.log" \
    call "$grant_rooms" -func PayInvoice -args 1 -args 5 -memo competing-a blue
) &
attempt_a=$!
(
  key_home="$run_dir/competing-b" tx_log="$run_dir/competing-b.log" \
    call "$grant_rooms" -func PayInvoice -args 1 -args 5 -memo competing-b blue
) &
attempt_b=$!
successes=0
if wait "$attempt_a"; then ((successes += 1)); fi
if wait "$attempt_b"; then ((successes += 1)); fi
test "$successes" = 1
test "$(grep -hF '"type":"InvoiceSettled"' "$run_dir"/competing-*.log | wc -l)" -eq 1
if grep -Fq 'signature verification failed; verify correct account, sequence, and chain-id' \
  "$run_dir"/competing-*.log; then
  printf '%s\n' 'The competing request lost at the account sequence check.'
else
  grep -Fq 'invoice is not open' "$run_dir"/competing-*.log
  printf '%s\n' 'The competing request reached the realm and found the invoice paid.'
fi
# Verify the contract also rejects a replay with a fresh account sequence.
expect_rejected 'invoice is not open' "$grant_rooms" -func PayInvoice -args 1 -args 5 blue
test "$(bank_balance "$blue_address")" = "$((blue_before - 2000000))"
test "$(bank_balance "$red_address")" = "$red_before"
test "$(bank_balance "$payee")" = "$((payee_before + 2000000))"
test "$(evaluate 'ReadRoomBalance(1).Spent')" = '(3250000 int64)'
test "$(invoice_value 'ReadInvoice(5).State')" = '("paid" string)'
test "$(invoice_value 'ReadSettlement(5).Amount')" = '(2000000 int64)'
printf '%s\n' 'PASS: competing submissions produced one payment and proved the rolled-back invoice could settle'

call "$treasury" -func Open -args blue blue
call "$treasury" -func Open -args red red
read -r blue _ <<<"$(render "$treasury" blue)"
read -r red _ <<<"$(render "$treasury" red)"
test -n "$blue" && test -n "$red" && test "$blue" != "$red"
call "$grant_vendor" -func IssueInvoice -args "$blue" -args 1000000 -args HOST-CHECK payee
expect_rejected 'authorized room sub-realm required' "$treasury" -func BeginForeignSettlement -args 6 blue
test "$(invoice_value 'ReadInvoice(6).State')" = '("open" string)'
expect_invoice_query_rejected 'settlement not found' 'ReadSettlement(6).Amount'
printf '%s\n' 'PASS: even a matching sub-realm address cannot settle from an unrelated host'
tx send -to "$blue" -send 5000000ugnot blue
tx send -to "$red" -send 5000000ugnot red
test "$(render "$treasury" blue)" = "$blue balance=5000000"
test "$(render "$treasury" red)" = "$red balance=5000000"
payee_before="$(bank_balance "$payee")"
test -n "$payee_before"

expect_rejected 'wrong room manager' "$treasury" -func Pay -args red -args "$payee" -args 1 blue
expect_rejected 'invoice rejected by vendor' "$treasury" -func Pay -args blue -args "$payee" -args 9 blue
test "$(render "$treasury" blue)" = "$blue balance=5000000"
test "$(render "$treasury" red)" = "$red balance=5000000"
test "$(bank_balance "$payee")" = "$payee_before"
test "$(render "$vendor" "")" = unpaid
printf '%s\n' 'PASS: wrong manager denied and vendor rejection rolled back the attempted payout'

call "$treasury" -func Pay -args blue -args "$payee" -args 1 blue
grep -E 'OK!|TX HASH:' "$run_dir/tx.log"
test "$(render "$treasury" blue)" = "$blue balance=4000000"
test "$(render "$treasury" red)" = "$red balance=5000000"
test "$(bank_balance "$payee")" = "$((payee_before + 1000000))"
test "$(render "$vendor" "")" = "paid by $blue"
printf '%s\n' 'PASS: 1 GNOT moved from Blue to the vendor, Red stayed funded, and the vendor recorded Blue’s derived address'

web_page "$rooms_page:program/1" >"$run_dir/page.html"
for value in 'OAU Campus Grants' "$rooms_page:room/1" "$blue_address" "$red_address" \
  'Allocated' 'Funded' 'Spent' 'Available' '3250000' '1750000'; do
  grep -Fq "$value" "$run_dir/page.html"
done
web_page "$rooms_page:room/1" >"$run_dir/page.html"
for value in "$blue_manager" "$rooms_page:program/1" 'Untracked' '1000000'; do
  grep -Fq "$value" "$run_dir/page.html"
done
for entry in 1:voided 2:open 4:paid; do
  web_page "$vendor_page:invoice/${entry%:*}" >"$run_dir/page.html"
  grep -Fq "<strong>Status:</strong> ${entry#*:}" "$run_dir/page.html"
  if [[ "$entry" == 4:paid ]]; then
    grep -Fq "$vendor_page:receipt/4" "$run_dir/page.html"
    grep -Fq "$blue_address" "$run_dir/page.html"
  elif grep -Fq 'Verified paying room' "$run_dir/page.html"; then
    exit 1
  fi
done
web_page "$vendor_page:receipt/4" >"$run_dir/page.html"
for value in 'Settlement receipt' "$blue_address" "$payee" '1250000 ugnot' \
  "<strong>Confirmed block height:</strong> $settlement_height"; do
  grep -Fq "$value" "$run_dir/page.html"
done
web_page "$vendor_page:receipt/2" >"$run_dir/page.html"
grep -Fq 'Receipt unavailable' "$run_dir/page.html"
web_page "$rooms_page:program/9223372036854775808" >"$run_dir/page.html"
grep -Fq 'Grant view unavailable' "$run_dir/page.html"
web_page "$vendor_page:invoice/9999" >"$run_dir/page.html"
grep -Fq 'Vendor view unavailable' "$run_dir/page.html"
printf '%s\n' 'PASS: public gnoweb pages show committed balances, invoice states, and the verified receipt without a wallet'

for index in {2..11}; do
  label="Room $index"
  if [[ "$index" == 11 ]]; then label='[Example](https://example.org) | <demo-tag>'; fi
  call "$grant_rooms" -func AddRoom -args 2 -args "$label" -args Demo -args "$red_manager" -args 10 red
done
web_page "$rooms_page:program/2" >"$run_dir/page.html"
grep -Fq "$rooms_page:program/2/11" "$run_dir/page.html"
if grep -Fq "$rooms_page:room/13" "$run_dir/page.html"; then exit 1; fi
web_page "$rooms_page:program/2/11" >"$run_dir/page.html"
grep -Fq "$rooms_page:room/13" "$run_dir/page.html"
grep -Fq '[Example](https://example.org) | &lt;demo-tag&gt;' "$run_dir/page.html"
if grep -Eq '<demo-tag>|href="https://example.org"' "$run_dir/page.html"; then exit 1; fi
call "$grant_vendor" -func IssueInvoice -args "$blue_address" -args 1000000 \
  -args '[Example](https://example.org) <demo-tag>' payee
web_page "$vendor_page:invoice/7" >"$run_dir/page.html"
grep -Fq '[Example](https://example.org) &lt;demo-tag&gt;' "$run_dir/page.html"
if grep -Eq '<demo-tag>|href="https://example.org"' "$run_dir/page.html"; then exit 1; fi
printf '%s\n' 'PASS: program room reads are paginated and labels stay literal in gnoweb'

web_page "$views_page:program/1" >"$run_dir/page.html"
grep -Fq "$views_page:room/1" "$run_dir/page.html"
grep -Fq '<strong>1.75</strong>' "$run_dir/page.html"
grep -Fq '<strong>5</strong>' "$run_dir/page.html"
web_page "$views_page:room/1" >"$run_dir/page.html"
grep -Fq '1.75 GNOT' "$run_dir/page.html"
grep -Fq "$blue_address" "$run_dir/page.html"
web_page "$views_page:receipt/4" >"$run_dir/page.html"
grep -Fq '1.25 GNOT' "$run_dir/page.html"
grep -Fq "$views_page:invoice/4" "$run_dir/page.html"
web_page "$views_page:receipt/2" >"$run_dir/page.html"
grep -Fq 'Receipt unavailable' "$run_dir/page.html"
web_page "$views_page:program/invalid" >"$run_dir/page.html"
grep -Fq 'Record unavailable' "$run_dir/page.html"
if "$key" query -remote "$rpc" vm/qrender -data "$grant_views:program/999" >"$run_dir/query.log" 2>&1; then
  printf '%s\n' 'Expected an unknown program read to be rejected' >&2
  exit 1
fi
grep -Fq 'program not found' "$run_dir/query.log"
printf '%s\n' 'PASS: native ledger presents GNOT, room navigation, and paid, unpaid, and missing records'

# Candidate V2 governance and financial lifecycle.
test "$(evaluate "OwnerProgramCount(\"$payee\")")" != '(0 int64)'
test "$(evaluate "ManagerRoomCount(\"$blue_manager\")")" != '(0 int64)'
test "$(invoice_value "RoomInvoiceCount(\"$blue_address\")")" != '(0 int64)'
call "$grant_vendor" -func IssueInvoice -args "$blue_address" -args 100000 -args 'LIFECYCLE-01' payee
lifecycle_invoice="$(invoice_value 'InvoiceCount()' | sed -n 's/^(\([0-9]*\) int64)$/\1/p')"
test -n "$lifecycle_invoice"
expect_rejected 'duplicate vendor invoice reference' "$grant_vendor" -func IssueInvoice -args "$blue_address" -args 100000 -args 'LIFECYCLE-01' payee
expect_rejected 'program owner required' "$grant_rooms" -func FreezeRoom -args 1 red
call "$grant_rooms" -func SetApprovalThreshold -args 1 -args 100000 payee
expect_rejected 'funder invoice approval required' "$grant_rooms" -func PayInvoice -args 1 -args "$lifecycle_invoice" blue
call "$grant_rooms" -func ApproveInvoice -args 1 -args "$lifecycle_invoice" payee
call "$grant_rooms" -func ProposeManager -args 1 -args "$red_manager" payee
expect_rejected 'room is frozen' "$grant_rooms" -func PayInvoice -args 1 -args "$lifecycle_invoice" blue
expect_rejected 'proposed manager required' "$grant_rooms" -func AcceptManager -args 1 blue
call "$grant_rooms" -func AcceptManager -args 1 red
call "$grant_rooms" -func UnfreezeRoom -args 1 payee
expect_rejected 'assigned room manager required' "$grant_rooms" -func PayInvoice -args 1 -args "$lifecycle_invoice" blue
expect_rejected 'funder invoice approval required' "$grant_rooms" -func PayInvoice -args 1 -args "$lifecycle_invoice" red
call "$grant_rooms" -func ApproveInvoice -args 1 -args "$lifecycle_invoice" payee
call "$grant_rooms" -func PayInvoice -args 1 -args "$lifecycle_invoice" red
test "$(invoice_value "ReadInvoice($lifecycle_invoice).State")" = '("paid" string)'
call "$grant_rooms" -func RequestRoomClose -args 1 payee
expect_rejected 'closure notice period has not elapsed' "$grant_rooms" -func CloseRoom -args 1 payee
expect_rejected 'assigned room manager required' "$grant_rooms" -func ApproveRoomClose -args 1 blue
call "$grant_rooms" -func ApproveRoomClose -args 1 red
native_before="$(bank_balance "$blue_address")"
red_before="$(bank_balance "$red_address")"
test "$native_before" -gt 0
call "$grant_rooms" -func CloseRoom -args 1 payee
test "$(evaluate 'ReadRoomLifecycle(1).Closed')" = '(true bool)'
test "$(evaluate 'ReadRoomBalance(1).Native')" = '(0 int64)'
test "$(evaluate 'ReadRoomBalance(1).Available')" = '(0 int64)'
test "$(bank_balance "$red_address")" = "$red_before"
expect_rejected 'room is closed' "$grant_rooms" -func PayInvoice -args 1 -args "$lifecycle_invoice" red
expect_rejected 'room is closed' "$grant_rooms" -func FundRoom -args 1 -send 1ugnot payee
call "$grant_rooms" -func ProposeProgramOwner -args 1 -args "$blue_manager" payee
expect_rejected 'proposed program owner required' "$grant_rooms" -func AcceptProgramOwner -args 1 red
call "$grant_rooms" -func AcceptProgramOwner -args 1 blue
test "$(evaluate 'ReadProgram(1).Owner')" = "(\"$blue_manager\" .uverse.address)"
expect_rejected 'program owner required' "$grant_rooms" -func SweepClosedRoom -args 1 payee
call "$grant_rooms" -func SweepClosedRoom -args 1 blue
printf '%s\n' 'PASS: V2 role indexes, duplicate invoice protection, threshold approval, manager rotation, delayed closure, isolated recovery and ownership transfer'

# Request keys are durable and reject retries without replaying side effects.
call "$grant_rooms" -func CreateProgramOnce -args 'Recovery program' -args custom -args request-program-0001 payee
request_program="$(evaluate 'ProgramCount()' | sed -n 's/^(\([0-9]*\) int64)$/\1/p')"
expect_rejected 'request already committed' "$grant_rooms" -func CreateProgramOnce -args 'Recovery program' -args custom -args request-program-0001 payee
test "$(evaluate 'ProgramCount()')" = "($request_program int64)"
call "$grant_rooms" -func AddRoomOnce -args "$request_program" -args Recovery -args Team -args "$blue_manager" -args 500000 -args request-room-000001 payee
request_room="$(evaluate 'RoomCount()' | sed -n 's/^(\([0-9]*\) int64)$/\1/p')"
expect_rejected 'request already committed' "$grant_rooms" -func AddRoomOnce -args "$request_program" -args Recovery -args Team -args "$blue_manager" -args 500000 -args request-room-000001 payee
test "$(evaluate 'RoomCount()')" = "($request_room int64)"
call "$grant_rooms" -func FundRoomOnce -args "$request_room" -args request-fund-000001 -send 100000ugnot payee
expect_rejected 'request already committed' "$grant_rooms" -func FundRoomOnce -args "$request_room" -args request-fund-000001 -send 100000ugnot payee
test "$(evaluate "ReadRoomBalance($request_room).Funded")" = '(100000 int64)'
test "$(evaluate "ReadOperation(\"$payee\",\"request-fund-000001\").Amount")" = '(100000 int64)'
call "$grant_vendor" -func IssueInvoiceOnce -args "$red_address" -args 10000 -args 'REQUEST-01' -args request-invoice-0001 payee
request_invoice="$(invoice_value 'InvoiceCount()' | sed -n 's/^(\([0-9]*\) int64)$/\1/p')"
expect_rejected 'request already committed' "$grant_vendor" -func IssueInvoiceOnce -args "$red_address" -args 10000 -args 'REQUEST-01' -args request-invoice-0001 payee
test "$(invoice_value "ReadIssueRequest(\"$payee\",\"request-invoice-0001\")")" = "($request_invoice int64)"
printf '%s\n' 'PASS: durable request keys protect program creation, room creation, deposits and invoice issuance from retries'

# Atomic bounded multi-room operations; failed entries must not leave partial records or balances.
gas_wanted=50000000
gas_fee=500000ugnot
batch_program="$request_program"
before_count="$(evaluate 'RoomCount()')"
bad_rows="$(printf 'Batch A|Team|%s|200000\nBatch B|Team|%s|0' "$blue_manager" "$red_manager")"
expect_rejected 'allocation must be positive' "$grant_rooms" -func AddRoomsBatch -args "$batch_program" -args "$bad_rows" -args batch-add-invalid-001 payee
test "$(evaluate 'RoomCount()')" = "$before_count"
rows="$(printf 'Batch A|Team|%s|200000\nBatch B|Team|%s|300000' "$blue_manager" "$red_manager")"
call "$grant_rooms" -func AddRoomsBatch -args "$batch_program" -args "$rows" -args batch-add-success-001 payee
batch_last="$(evaluate 'RoomCount()' | sed -n 's/^(\([0-9]*\) int64)$/\1/p')"
batch_first=$((batch_last-1))
expect_rejected 'request already committed' "$grant_rooms" -func AddRoomsBatch -args "$batch_program" -args "$rows" -args batch-add-success-001 payee
test "$(evaluate 'RoomCount()')" = "($batch_last int64)"
expect_rejected 'attached funds must match batch total' "$grant_rooms" -func FundRoomsBatch -args "$batch_first:100000,$batch_last:200000" -args batch-fund-invalid-001 -send 299999ugnot payee
expect_rejected 'funding exceeds room allocation' "$grant_rooms" -func FundRoomsBatch -args "$batch_first:100000,$batch_last:400000" -args batch-fund-invalid-002 -send 500000ugnot payee
test "$(evaluate "ReadRoomBalance($batch_first).Funded")" = '(0 int64)'
test "$(evaluate "ReadRoomBalance($batch_last).Funded")" = '(0 int64)'
call "$grant_rooms" -func FundRoomsBatch -args "$batch_first:100000,$batch_last:200000" -args batch-fund-success-001 -send 300000ugnot payee
expect_rejected 'request already committed' "$grant_rooms" -func FundRoomsBatch -args "$batch_first:100000,$batch_last:200000" -args batch-fund-success-001 -send 300000ugnot payee
test "$(evaluate "ReadRoomBalance($batch_first).Native")" = '(100000 int64)'
test "$(evaluate "ReadRoomBalance($batch_last).Native")" = '(200000 int64)'
printf '%s\n' 'PASS: atomic batch room creation and funding, rollback on invalid entries, exact coin totals, retry protection'

# External downstream merchant receipt reconciliation, authored as a reference integration.
# The fixture is not an independent third-party adoption claim.
paid_invoice=4
paid_recipient="$(invoice_value 'ReadInvoice(4).Recipient' | sed -n 's/^(\"\([^"]*\)\" .uverse.address)$/\1/p')"
paid_room="$(invoice_value 'ReadInvoice(4).Room' | sed -n 's/^(\"\([^"]*\)\" .uverse.address)$/\1/p')"
paid_amount="$(invoice_value 'ReadInvoice(4).Amount' | sed -n 's/^(\([0-9]*\) int64)$/\1/p')"
merchant_signer=
for signer in payee blue red; do if [[ "$(signer_address "$signer")" == "$paid_recipient" ]]; then merchant_signer="$signer"; fi; done
test -n "$merchant_signer"
wrong_signer=red
if [[ "$merchant_signer" == red ]]; then wrong_signer=blue; fi
expect_rejected 'receipt does not match merchant terms' "$partner" -func Reconcile -args "$paid_invoice" -args "$paid_room" -args "$paid_amount" "$wrong_signer"
expect_rejected 'receipt does not match merchant terms' "$partner" -func Reconcile -args "$paid_invoice" -args "$paid_room" -args 1 "$merchant_signer"
call "$partner" -func Reconcile -args "$paid_invoice" -args "$paid_room" -args "$paid_amount" "$merchant_signer"
expect_rejected 'receipt already reconciled' "$partner" -func Reconcile -args "$paid_invoice" -args "$paid_room" -args "$paid_amount" "$merchant_signer"
test "$(query_value "$partner" 'ReadReconciled(4).Amount')" = "($paid_amount int64)"
printf '%s\n' 'PASS: separate merchant realm reconciles canonical receipt, rejects wrong signer, wrong amount and replay'

if [[ "${GRANT_ROOMS_V2_CLIENT_TEST:-1}" == 1 ]]; then
  cp -R "$repo_root/docs" "$run_dir/client"
  python3 - "$run_dir/client" "$rpc" "$grant_rooms" "$grant_vendor" "$web$views_page" "$payee" "$blue_manager" "$red_manager" "$red_address" "$request_program" "$request_room" "$request_invoice" "$batch_first" "$batch_last" <<'PYTHON'
import json,sys,pathlib
directory=pathlib.Path(sys.argv[1])
rpc,realm,vendor,ledger,owner,blue,red,redTreasury,program,room,invoice,batchFirst,batchLast=sys.argv[2:]
manifest=dict(version='local-v2',chainId='dev',rpc=rpc,realm=realm,vendor=vendor,ledgerWeb=ledger,lifecycle=True,indexedDiscovery=True,requestKeys=True,batches=True)
(directory/'deployment.mjs').write_text('export const deployment=Object.freeze('+json.dumps(manifest)+')\n')
fixture=dict(rpc=rpc,realm=realm,vendor=vendor,ledger=ledger,owner=owner,blue=blue,red=red,redTreasury=redTreasury,program=program,room=room,invoice=invoice,batchFirst=batchFirst,batchLast=batchLast)
(directory/'fixture.json').write_text(json.dumps(fixture))
PYTHON
  node "$repo_root/scripts/verify-v2-client.mjs" "$run_dir/client" "$run_dir/client/fixture.json"
  if [[ "${GRANT_ROOMS_BROWSER_V2:-0}" == 1 ]]; then
    GRANT_DOCS_ROOT="$run_dir/client" python3 "$repo_root/scripts/browser-check.py" --v2
  fi
fi
