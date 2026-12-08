package grantrooms

import (
	"chain"
	"chain/banker"

	"gno.land/r/ayobami/grantvendor"
)

// The smoke runner loads this file into a temporary copy of the grant realm.
func ExerciseSettlementRollback(cur realm, roomID int64, invoiceID int64) {
	room := ReadRoom(roomID)
	caller := cur.Previous()
	if !caller.IsUserCall() || caller.Address() != room.Manager {
		panic("assigned room manager required")
	}
	invoice := grantvendor.ReadPayableInvoice(invoiceID)
	payer := cur.Sub(roomSubpath(roomID))
	grantvendor.BeginSettlement(cross(payer), invoiceID)

	amount := invoice.Amount - 1
	coins := chain.NewCoins(chain.NewCoin(invoice.Denom, amount))
	banker.NewBanker(banker.BankerTypeRealmSend, payer).SendCoins(payer.Address(), invoice.Recipient, coins)

	// Stage accounting before finalization so the test checks its rollback too.
	room.Spent += amount
	rooms[roomID] = room
	grantvendor.FinalizeSettlement(cross(payer), invoiceID)
}
