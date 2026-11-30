package treasury

import (
	"chain"
	"chain/banker"
	"strconv"

	"gno.land/r/grant_rooms_smoke/vendor"
)

const treasuryPath = "gno.land/r/grant_rooms_smoke/treasury"

var managers = make(map[string]address)

func Open(cur realm, room string) {
	caller := cur.Previous()
	if !caller.IsUserCall() || (room != "blue" && room != "red") || managers[room] != "" {
		panic("room unavailable")
	}
	managers[room] = caller.Address()
}

// Pay uses a fixed-size transfer and an isolated vendor fixture.
func Pay(cur realm, room string, recipient address, invoice int) {
	caller := cur.Previous()
	if !caller.IsUserCall() || managers[room] == "" || managers[room] != caller.Address() {
		panic("wrong room manager")
	}
	payer := cur.Sub(room)
	bank := banker.NewBanker(banker.BankerTypeRealmSend, payer)
	bank.SendCoins(payer.Address(), recipient, chain.NewCoins(chain.NewCoin("ugnot", 1000000)))
	vendor.Settle(cross(payer), invoice)
}

func Render(room string) string {
	addr := chain.DerivePkgSubAddr(treasuryPath, room)
	balance := banker.NewReadonlyBanker().GetCoin(addr, "ugnot")
	return string(addr) + " balance=" + strconv.FormatInt(balance, 10)
}
