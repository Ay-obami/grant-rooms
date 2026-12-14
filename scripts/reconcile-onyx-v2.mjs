import {readProgram, readRoomLifecycle} from '../docs/discovery.mjs'
import {readInvoice, readRoom, readSettlement, settlementTransaction} from '../docs/onyx-payments.mjs'
import {recordId, roomBalance} from '../docs/onyx-workspace.mjs'
import {rpcClient} from '../docs/rpc-health.mjs'

try {
  if (process.argv.length !== 5) throw Error('Usage: node scripts/reconcile-onyx-v2.mjs PROGRAM ROOM INVOICE')
  const [programId, roomId, invoiceId] = process.argv.slice(2).map(recordId)
  const endpoint = await rpcClient.select(true)
  const [program, room, balance, lifecycle, invoice] = await Promise.all([
    readProgram(programId), readRoom(roomId), roomBalance(roomId), readRoomLifecycle(roomId), readInvoice(invoiceId),
  ])
  if (room.programId !== program.id || invoice.room !== room.treasury) {
    throw Error('The invoice, room and program do not match.')
  }
  const [funded, spent, returned, available, native, untracked, shortfall] =
    [balance.funded, balance.spent, lifecycle.returned, balance.available, balance.native, balance.untracked, balance.shortfall].map(BigInt)
  if (funded !== spent + returned + available || native !== available + untracked - shortfall || shortfall !== 0n) {
    throw Error('The treasury balance does not reconcile with the tracked balance.')
  }
  let settlement
  if (invoice.state === 'paid') {
    const receipt = await readSettlement(invoiceId)
    if (receipt.room !== invoice.room || receipt.recipient !== invoice.recipient ||
        receipt.amount !== invoice.amount || receipt.denom !== invoice.denom) throw Error('The receipt does not match the invoice.')
    settlement = {receipt, transactionHash: await settlementTransaction(receipt)}
  }
  console.log(JSON.stringify({endpoint, program, room, balance, lifecycle, invoice, settlement}, null, 2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
