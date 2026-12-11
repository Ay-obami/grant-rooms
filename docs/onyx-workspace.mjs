import {deployment} from './deployment.mjs'
import {rpcClient} from './rpc-health.mjs'
export const {chainId,rpc,realm,ledgerWeb} = deployment
const maxInt = 9223372036854775807n
const bech32 = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l'
const text = new TextDecoder('utf-8', { fatal: true })
const bytes = value => Uint8Array.from(atob(value), char => char.charCodeAt(0))

export function address(value) {
  if (!/^g1[023456789acdefghjklmnpqrstuvwxyz]{38}$/.test(value)) {
    throw new Error('Enter a valid Gno address beginning with g1.')
  }
  let checksum = 1
  const generator = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3]
  const payload = [...value.slice(2)].map(char => bech32.indexOf(char))
  for (const part of [3, 0, 7, ...payload]) {
    const top = checksum >>> 25
    checksum = ((checksum & 0x1ffffff) << 5) ^ part
    generator.forEach((item, index) => { if ((top >>> index) & 1) checksum ^= item })
  }
  if (checksum !== 1 || payload.slice(0, -6).every(part => part === 0)) {
    throw new Error('Enter a valid Gno address with a matching checksum.')
  }
  return value
}

export function label(input, name) {
  const value = input.trim()
  if (!value || new TextEncoder().encode(value).length > 80 || /[\p{Cc}]/u.test(value)) {
    throw new Error(name + ' must contain 1–80 UTF-8 bytes and no control characters.')
  }
  return value
}

export function micro(input) {
  const match = /^(\d{1,13})(?:\.(\d{1,6}))?$/.exec(input.trim())
  if (!match) throw new Error('Enter a test GNOT amount with up to six decimal places.')
  const amount = BigInt(match[1]) * 1000000n + BigInt((match[2] || '').padEnd(6, '0'))
  if (amount < 1n || amount > maxInt) throw new Error('Enter a positive amount within the supported range.')
  return amount.toString()
}

export function gnot(value) {
  const amount = BigInt(value)
  const fraction = (amount % 1000000n).toString().padStart(6, '0').replace(/0+$/, '')
  return (amount / 1000000n).toLocaleString('en-US') + (fraction ? '.' + fraction : '')
}

export function txHash(input) {
  const value = String(input || '').trim()
  const hex = value.replace(/^0x/i, '')
  if (/^[0-9a-f]{64}$/i.test(hex)) {
    return btoa(String.fromCharCode(...hex.match(/../g).map(pair => Number.parseInt(pair, 16))))
  }
  if (/^[A-Za-z0-9+/]{43}=$/.test(value) && bytes(value).length === 32) return value
  throw new Error('Enter the transaction hash from your wallet or gnokey.')
}

function wire(data) {
  const fields = new Map()
  let position = 0
  function varint() {
    let value = 0
    for (let shift = 0; shift < 49 && position < data.length; shift += 7) {
      const octet = data[position++]
      value += (octet & 127) * 2 ** shift
      if (octet < 128 && Number.isSafeInteger(value)) return value
    }
    throw new Error('The transaction encoding is invalid.')
  }
  while (position < data.length) {
    const tag = varint()
    const field = Math.floor(tag / 8)
    if (tag % 8 === 0) {
      varint()
      continue
    }
    if (tag % 8 !== 2) throw new Error('The transaction uses an unsupported encoding.')
    const size = varint()
    if (size > data.length - position) throw new Error('The transaction encoding is incomplete.')
    if (!fields.has(field)) fields.set(field, [])
    fields.get(field).push(data.subarray(position, position + size))
    position += size
  }
  return fields
}

export function messageCall(transaction) {
  const messages = wire(bytes(transaction)).get(1) || []
  if (messages.length !== 1) throw new Error('Expected a transaction containing just this workspace action.')
  const envelope = wire(messages[0])
  if (text.decode(envelope.get(1)?.[0]) !== '/vm.m_call') throw new Error('Expected a realm call.')
  const call = wire(envelope.get(2)?.[0] || [])
  const read = field => text.decode(call.get(field)?.[0] || new Uint8Array())
  return {
    owner: read(1), send: read(2), pkg: read(4), func: read(5),
    args: (call.get(6) || []).map(value => text.decode(value)),
  }
}

export function matchedReceipt(result, action) {
  const call = messageCall(result.tx)
  if (call.owner !== action.owner || call.send !== action.send || call.pkg !== (action.pkg || realm) ||
      call.func !== action.func || JSON.stringify(call.args) !== JSON.stringify(action.args)) {
    throw new Error('This transaction does not match the reviewed payer, realm, function, or arguments.')
  }
  const receipt = result.tx_result?.ResponseBase
  if (!receipt || !/^[1-9]\d*$/.test(result.height)) throw new Error('Onyx has not confirmed this action yet.')
  if (receipt.Error !== null) return { failed: true }
  if (['PayInvoice','VoidInvoice','FreezeRoom','UnfreezeRoom','ProposeManager','CancelManagerProposal','AcceptManager','ProposeProgramOwner','CancelProgramOwnerProposal','AcceptProgramOwner','SetApprovalThreshold','ApproveInvoice','RevokeInvoiceApproval','RequestRoomClose','ApproveRoomClose','CancelRoomClose','CloseRoom','SweepClosedRoom'].includes(action.func)) return { failed: false }
  const output = text.decode(bytes(receipt.Data || ''))
  const match = /^\((\d+) int64\)/.exec(output)
  if (!match) throw new Error('The confirmed transaction did not return the expected record or balance.')
  const treasury = /\("(g1[0-9a-z]{38})" \.uverse\.address\)/.exec(output)?.[1]
  if (['AddRoom','AddRoomOnce'].includes(action.func)) address(treasury || '')
  return { id: match[1], treasury }
}

export function txURL(hash) {
  return rpc + '/tx?' + new URLSearchParams({ hash: JSON.stringify(hash) })
}

export async function query(url) { return rpcClient.query(url) }

export async function verifyAction(hash, action, attempts=4) {
  let last
  for(let i=0;i<attempts;i++){
    let result
    try { result=await query(txURL(hash)) } catch(error) {
      last=error
      if(i+1<attempts)await new Promise(resolve=>setTimeout(resolve,Math.min(1000*2**i,4000)))
      continue
    }
    if(result.hash!==hash)throw new Error('Onyx returned a different transaction hash.')
    return matchedReceipt(result,action)
  }
  throw new Error('Confirmation not available yet. Keep the hash and retry verification; do not submit again.',{cause:last})
}

export function recordId(input) {
  const id = String(input).trim()
  if (!/^[1-9]\d{0,18}$/.test(id) || BigInt(id) > maxInt) throw new Error('Enter a positive Onyx record ID.')
  return id
}

export async function readStruct(pkg, method, id, type, fields) {
  return readStructArgs(pkg,method,[recordId(id)],type,fields)
}

export async function readStructArgs(pkg,method,args,type,fields) {
  const expression = pkg + '.' + method + '(' + args.join(',') + ')'
  const source = rpc + '/abci_query?' + new URLSearchParams({
    path: '"vm/qeval_json"', data: JSON.stringify(btoa(expression)),
  })
  const response = (await query(source)).response.ResponseBase
  if (response.Error !== null) throw new Error('Onyx could not read this record. Check its ID and try again.')
  const value = JSON.parse(text.decode(bytes(response.Data))).results?.[0]
  if (value?.T?.ID !== pkg + '.' + type || !Array.isArray(value?.V?.Fields) || value.V.Fields.length !== fields.length) {
    throw new Error('Onyx returned an unexpected ' + type + ' record.')
  }
  return Object.fromEntries(fields.map(([name, kind], index) => {
    const field = value.V.Fields[index]
    if (kind === 'text') return [name, field.V?.value || '']
    if (!field.N) return [name, '0']
    return [name, new DataView(bytes(field.N).buffer).getBigInt64(0, true).toString()]
  }))
}

export function roomBalance(id) {
  const fields = ['allocated', 'funded', 'spent', 'native', 'available', 'untracked', 'shortfall']
  return readStruct(realm, 'ReadRoomBalance', id, 'RoomBalance', fields.map(name => [name, 'number']))
}

export async function walletAccount() {
  if (!window.adena) throw new Error('Adena is unavailable in this browser. You can use gnokey from the action review.')
  const response = await window.adena.GetAccount()
  if (response?.code !== 0) throw new Error(response?.message || 'Connect your Adena wallet first.')
  if (response.data?.chainId !== chainId) throw new Error('Switch Adena to Onyx (onyx-1) before signing.')
  return address(response.data.address)
}

export function assertSigningEnabled() {
  if(deployment.signingEnabled===false)throw Error('This V2 preview is read-only. Signing is disabled until the public acceptance gates pass.')
}
export async function prepareSigning() {
  assertSigningEnabled()
  return rpcClient.select(true)
}
export async function signOnyx(action) {
  assertSigningEnabled()
  if(deployment.walletQA && ((action.pkg||realm)!==realm || action.func!=='CreateProgramOnce' || action.send || !action.args[0].startsWith('Adena QA')))throw Error('Wallet QA permits only a new program named Adena QA... with no attached funds.')
  const verifiedRPC=await rpcClient.select(true)
  if(await walletAccount()!==action.owner)throw Error('Connected account changed; reopen the review.')
  return window.adena.DoContract({
    messages: [{ type: '/vm.m_call', value: { caller: action.owner, send: action.send,
      max_deposit: action.maxDeposit || '1000000ugnot', pkg_path: action.pkg || realm, func: action.func, args: action.args } }],
    networkInfo: { chainId, rpcUrl: verifiedRPC },
  })
}

export function cliCommand(action) {
  if(deployment.signingEnabled===false)return 'Read-only preview: signing is disabled.'
  if(deployment.walletQA)return 'Wallet QA: use the Adena extension only.'
  const quote = value => "'" + value.replaceAll("'", "'\\''") + "'"
  const args = action.args.map(value => ' -args ' + quote(value)).join('')
  const send = action.send ? ' -send ' + quote(action.send) : ''
  return 'gnokey maketx call -chainid ' + chainId + ' -remote ' + rpc +
    ' -pkgpath ' + (action.pkg || realm) + ' -func ' + action.func + args + send +
    ' -gas-wanted ' + (action.gasWanted||'16000000') + ' -gas-fee ' + (action.gasFee||'100000ugnot') + ' -max-deposit ' + (action.maxDeposit||'1000000ugnot') + ' -simulate test ' + quote(action.owner)
}
