package vendor

import "chain"

var paidBy address

func Settle(cur realm, invoice int) {
	expected := chain.DerivePkgSubAddr("gno.land/r/grant_rooms_smoke/treasury", "blue")
	if invoice != 1 || cur.Previous().Address() != expected || paidBy != "" {
		panic("invoice rejected by vendor")
	}
	paidBy = expected
}

func Render(_ string) string {
	if paidBy == "" {
		return "unpaid"
	}
	return "paid by " + string(paidBy)
}
