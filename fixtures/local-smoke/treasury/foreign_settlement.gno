package treasury

import "gno.land/r/ayobami/grantvendor"

// This fixture checks that even a matching invoice address needs the approved host.
func BeginForeignSettlement(cur realm, invoiceID int64) {
	payer := cur.Sub("blue")
	grantvendor.BeginSettlement(cross(payer), invoiceID)
}
