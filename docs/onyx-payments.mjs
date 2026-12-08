import { messageCall, query, readStruct, realm, recordId, rpc, txURL, web } from './onyx-workspace.mjs'

export const vendor = realm.replace(/grantrooms$/, 'grantvendor')
export const vendorWeb = web.replace(/grantrooms$/, 'grantvendor')
const num = name => [name, 'number']
const str = name => [name, 'text']

export function readInvoice(id) {
  return readStruct(vendor, 'ReadInvoice', id, 'Invoice', [
    num('id'), str('reference'), str('room'), str('issuer'), str('recipient'),
    num('amount'), str('denom'), str('state'),
  ])
}

export function readRoom(id) {
  return readStruct(realm, 'ReadRoom', id, 'Room', [
    num('id'), num('programId'), str('manager'), str('name'), str('team'), str('treasury'),
    num('allocated'), num('funded'), num('spent'),
  ])
}

export function readSettlement(id) {
  return readStruct(vendor, 'ReadSettlement', id, 'Settlement', [
    num('id'), str('room'), str('recipient'), num('amount'), str('denom'), num('height'),
  ])
}

export function settlementMatches(result, receipt) {
  const delivery = result.tx_result?.ResponseBase
  if (delivery?.Error !== null || result.height !== receipt.height) return false
  const events = delivery.Events || []
  const transfer = events.some(event => event['@type'] === '/bank.TransferEvent' &&
    event.from === receipt.room && event.to === receipt.recipient && event.coins === receipt.amount + receipt.denom)
  return transfer && events.some(event => {
    if (event.type !== 'InvoiceSettled' || event.pkg_path !== vendor) return false
    const attrs = Object.fromEntries(event.attrs.map(({key, value}) => [key, value]))
    return attrs.invoice_id === receipt.id && attrs.room === receipt.room && attrs.recipient === receipt.recipient &&
      attrs.amount === receipt.amount && attrs.denom === receipt.denom && attrs.height === receipt.height
  })
}

export async function settlementTransaction(receipt) {
  const height = recordId(receipt.height)
  const result = await query(rpc + '/block?' + new URLSearchParams({ height: JSON.stringify(height) }))
  if (result.block?.header?.height !== height) throw new Error('Onyx returned a different block.')
  for (const raw of result.block.data.txs || []) {
    let call
    try { call = messageCall(raw) } catch { continue }
    if (call.pkg !== realm || call.func !== 'PayInvoice' || call.args[1] !== receipt.id) continue
    const data = Uint8Array.from(atob(raw), char => char.charCodeAt(0))
    const hash = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', data))))
    const tx = await query(txURL(hash))
    if (tx.hash === hash && settlementMatches(tx, receipt)) return hash
  }
  throw new Error('The matching payment transaction could not be verified. The native receipt is still available.')
}
