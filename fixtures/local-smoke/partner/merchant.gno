package merchant

import (
	"chain"
	"chain/runtime/unsafe"
	"gno.land/r/ayobami/grantvendor"
	"strconv"
)

type Reconciled struct {
	InvoiceID int64
	Room      address
	Merchant  address
	Amount    int64
	Height    int64
}

var reconciled = make(map[int64]Reconciled)

// A downstream merchant realm can independently accept the canonical receipt
// exactly once without obtaining the room's banker or trusting a browser.
func Reconcile(cur realm, invoiceID int64, expectedRoom address, expectedAmount int64) {
	caller := cur.Previous()
	if !caller.IsUserCall() || len(unsafe.OriginSend()) != 0 {
		panic("direct merchant reconciliation required")
	}
	if _, exists := reconciled[invoiceID]; exists {
		panic("receipt already reconciled")
	}
	invoice := grantvendor.ReadInvoice(invoiceID)
	if invoice.State != "paid" {
		panic("invoice is not paid")
	}
	receipt := grantvendor.ReadSettlement(invoiceID)
	if receipt.Recipient != caller.Address() || receipt.Room != expectedRoom || receipt.Amount != expectedAmount || receipt.Denom != "ugnot" || invoice.Recipient != receipt.Recipient || invoice.Amount != receipt.Amount || invoice.Room != receipt.Room {
		panic("receipt does not match merchant terms")
	}
	reconciled[invoiceID] = Reconciled{InvoiceID: invoiceID, Room: receipt.Room, Merchant: receipt.Recipient, Amount: receipt.Amount, Height: receipt.Height}
	chain.Emit("MerchantReconciled", "invoice_id", strconv.FormatInt(invoiceID, 10), "merchant", string(receipt.Recipient))
}
func ReadReconciled(invoiceID int64) Reconciled {
	record, exists := reconciled[invoiceID]
	if !exists {
		panic("receipt not reconciled")
	}
	return record
}
