export const chainId = 'onyx-1'
export const rpc = 'https://rpc.onyx.testnets.gno.land:443'
export const realm = 'gno.land/r/g1cjsgyp3wek577hftrt7fnn82srq0rehqhahvjc/grantrooms'
export const web = 'https://onyx.testnets.gno.land/' + realm.slice('gno.land/'.length)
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

export function matchedReceipt(result, action) {
  const messages = wire(bytes(result.tx)).get(1) || []
  if (messages.length !== 1) throw new Error('Expected a transaction containing just this workspace action.')
  const envelope = wire(messages[0])
  const call = wire(envelope.get(2)?.[0] || [])
  const read = field => text.decode(call.get(field)?.[0] || new Uint8Array())
  const args = (call.get(6) || []).map(value => text.decode(value))
  if (text.decode(envelope.get(1)?.[0]) !== '/vm.m_call' ||
      read(1) !== action.owner || read(2) !== action.send || read(4) !== realm ||
      read(5) !== action.func || JSON.stringify(args) !== JSON.stringify(action.args)) {
    throw new Error('This transaction does not match the reviewed payer, realm, function, or arguments.')
  }
  const receipt = result.tx_result?.ResponseBase
  if (!receipt || !/^[1-9]\d*$/.test(result.height)) throw new Error('Onyx has not confirmed this action yet.')
  if (receipt.Error !== null) return { failed: true }
  const output = text.decode(bytes(receipt.Data || ''))
  const match = /^\((\d+) int64\)/.exec(output)
  if (!match) throw new Error('The confirmed transaction did not return the expected record or balance.')
  const treasury = /\("(g1[0-9a-z]{38})" \.uverse\.address\)/.exec(output)?.[1]
  if (action.func === 'AddRoom') address(treasury || '')
  return { id: match[1], treasury }
}

export function txURL(hash) {
  return rpc + '/tx?' + new URLSearchParams({ hash: JSON.stringify(hash) })
}

async function query(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(12000), cache: 'no-store' })
  if (!response.ok) throw new Error('Onyx RPC is unavailable. Your draft is saved.')
  const body = await response.json()
  if (body.error || !body.result) throw new Error('Onyx did not find this result yet. Check the hash and retry.')
  return body.result
}

export async function verifyAction(hash, action) {
  const result = await query(txURL(hash))
  if (result.hash !== hash) throw new Error('Onyx returned a different transaction hash.')
  return matchedReceipt(result, action)
}

export async function roomBalance(id) {
  if (!/^[1-9]\d{0,18}$/.test(id)) throw new Error('Invalid room ID.')
  const expression = realm + '.ReadRoomBalance(' + id + ')'
  const source = rpc + '/abci_query?' + new URLSearchParams({
    path: '"vm/qeval_json"', data: JSON.stringify(btoa(expression)),
  })
  const response = (await query(source)).response.ResponseBase
  if (response.Error !== null) throw new Error('Onyx could not read the room balance.')
  const value = JSON.parse(text.decode(bytes(response.Data))).results?.[0]
  if (value?.T.ID !== realm + '.RoomBalance' || value.V.Fields.length !== 7) {
    throw new Error('Onyx returned an unexpected room balance.')
  }
  const [allocated, funded, , , available] = value.V.Fields.map(field => {
    if (!field.N) return '0'
    const value = bytes(field.N)
    return new DataView(value.buffer).getBigInt64(0, true).toString()
  })
  return { allocated, funded, available }
}

export function cliCommand(action) {
  const quote = value => "'" + value.replaceAll("'", "'\\''") + "'"
  const args = action.args.map(value => ' -args ' + quote(value)).join('')
  const send = action.send ? ' -send ' + quote(action.send) : ''
  return 'gnokey maketx call -chainid ' + chainId + ' -remote ' + rpc +
    ' -pkgpath ' + realm + ' -func ' + action.func + args + send +
    ' -gas-wanted 16000000 -gas-fee 100000ugnot -max-deposit 1000000ugnot -simulate test ' + quote(action.owner)
}
