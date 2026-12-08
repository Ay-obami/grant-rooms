import { address, chainId, cliCommand, gnot, label, micro, realm, roomBalance, rpc, txHash, txURL, verifyAction, web } from './onyx-workspace.mjs'

const storageKey = 'grant-rooms/onyx-1/funder-v1'
const $ = id => document.getElementById(id)
const form = $('workspace-form')
const templates = ['ecosystem', 'foundation', 'campus', 'custom']
const blank = () => ({ programName: '', template: 'ecosystem', owner: '', programId: '', programHash: '', rooms: [], used: [], pending: null })
let draft = blank()
let ready = true
let busy = false
let reviewed

function load() {
  const saved = localStorage.getItem(storageKey)
  return saved ? JSON.parse(saved) : blank()
}

function save() {
  localStorage.setItem(storageKey, JSON.stringify(draft))
}

function say(message, pending = false) {
  $(pending ? 'pending-notice' : 'notice').textContent = message
}

function fail(error) {
  say(error.message || 'The action could not be completed.', Boolean(draft.pending))
}

function change(fn) {
  const previous = structuredClone(draft)
  fn()
  try {
    save()
  } catch (error) {
    draft = previous
    throw new Error('This browser could not save the workspace. Check site storage before continuing.', { cause: error })
  }
}

function edit(fn) {
  try { change(fn) } catch (error) { fail(error) }
}

function link(node, url) {
  node.hidden = !url
  if (url) node.href = url
  else node.removeAttribute('href')
}

function planned(input) {
  try { return gnot(micro(input)) } catch { return '—' }
}

function renderRoom(room, index, locked) {
  const card = $('room-template').content.firstElementChild.cloneNode(true)
  card.querySelector('h3').textContent = room.name || 'Room ' + (index + 1)
  const funded = BigInt(room.funded || '0') > 0n
  card.querySelector('.room-status').textContent = !room.id ? 'Draft' :
    funded ? (BigInt(room.funded) < BigInt(micro(room.allocation)) ? 'Partially funded' : 'Funded') : 'Awaiting funds'
  card.querySelector('.planned').textContent = planned(room.allocation)
  card.querySelector('.funded').textContent = gnot(room.funded || '0')
  card.querySelector('.available').textContent = room.id && room.available != null ? gnot(room.available) : '—'
  card.querySelector('.deposit').hidden = !room.id
  link(card.querySelector('.public-room'), room.id && web + ':room/' + room.id)
  for (const field of card.querySelectorAll('input')) {
    field.value = room[field.name] || ''
    field.disabled = locked || Boolean(room.id && field.name !== 'deposit')
    field.addEventListener('input', () => {
      edit(() => { draft.rooms[index][field.name] = field.value })
      if (field.name === 'allocation') card.querySelector('.planned').textContent = planned(field.value)
      if (field.name === 'name') card.querySelector('h3').textContent = field.value || 'Room ' + (index + 1)
    })
  }
  const action = card.querySelector('.room-action')
  action.textContent = room.id ? 'Review deposit' : 'Review room'
  action.disabled = locked || !draft.programId || Boolean(room.id && BigInt(room.funded || '0') >= BigInt(micro(room.allocation)))
  action.addEventListener('click', () => review(room.id ? 'FundRoom' : 'AddRoom', index))
  const remove = card.querySelector('.remove-room')
  remove.hidden = Boolean(room.id)
  remove.disabled = locked
  remove.addEventListener('click', () => { edit(() => draft.rooms.splice(index, 1)); render() })
  return card
}

function render() {
  const locked = !ready || busy || Boolean(draft.pending)
  for (const name of ['programName', 'template', 'owner']) {
    form.elements[name].value = draft[name]
    form.elements[name].disabled = locked || Boolean(draft.programId)
  }
  $('connect').disabled = locked
  $('program-action').hidden = Boolean(draft.programId)
  $('program-action').disabled = locked
  $('program-state').textContent = draft.programId ? 'Confirmed · #' + draft.programId : 'Draft'
  link($('program-link'), draft.programId && web + ':program/' + draft.programId)
  for (const id of ['room-count', 'add-count', 'add-one']) $(id).disabled = locked
  $('refresh').disabled = locked || !draft.rooms.some(room => room.id)
  $('rooms').replaceChildren(...draft.rooms.map((room, index) => renderRoom(room, index, locked)))
  $('pending').hidden = !draft.pending
  if (draft.pending) {
    const pending = draft.pending
    $('pending-label').textContent = pending.title
    $('pending-command').textContent = cliCommand(pending)
    $('pending-hash').value = pending.hash || ''
    $('pending-hash').disabled = busy || Boolean(pending.walletHash)
    $('verify').disabled = busy
    $('clear-pending').disabled = busy || Boolean(pending.hash)
    link($('pending-link'), pending.hash && txURL(pending.hash))
  }
}

function makeAction(func, index) {
  const action = { func, index, owner: address(draft.owner.trim()), send: '', args: [], details: [] }
  if (func === 'CreateProgram') {
    if (!templates.includes(draft.template)) throw new Error('Select a program type.')
    action.args = [label(draft.programName, 'Program name'), draft.template]
    action.title = 'Create program'
    action.details = [['Program', action.args[0]], ['Type', form.elements.template.selectedOptions[0].textContent]]
    return action
  }
  const room = draft.rooms[index]
  if (!room.id) {
    const allocation = micro(room.allocation)
    action.args = [draft.programId, label(room.name, 'Room name'), label(room.team, 'Team'), address(room.manager.trim()), allocation]
    action.title = 'Add grant room'
    action.details = [['Room', action.args[1]], ['Team', action.args[2]], ['Manager', action.args[3]],
      ['Planned allocation', gnot(allocation) + ' test GNOT']]
    return action
  }
  const amount = micro(room.deposit)
  if (BigInt(amount) + BigInt(room.funded) > BigInt(micro(room.allocation))) {
    throw new Error('This deposit exceeds the remaining planned allocation.')
  }
  action.args = [room.id]
  action.send = amount + 'ugnot'
  action.title = 'Fund grant room'
  action.details = [['Room', room.name + ' · #' + room.id], ['Treasury', room.treasury],
    ['Deposit', gnot(amount) + ' test GNOT, plus transaction costs']]
  return action
}

function review(func, index) {
  try {
    if (draft.pending || busy || !ready) return
    reviewed = makeAction(func, index)
    $('review-label').textContent = reviewed.title
    $('review-details').replaceChildren()
    for (const [term, value] of [...reviewed.details, ['Funder', reviewed.owner], ['Network', chainId]]) {
      const name = document.createElement('dt')
      const data = document.createElement('dd')
      name.textContent = term
      data.textContent = value
      $('review-details').append(name, data)
    }
    $('review').showModal()
  } catch (error) { fail(error) }
}

async function walletAccount() {
  if (!window.adena) throw new Error('Adena is unavailable in this browser. You can use gnokey from the action review.')
  const response = await window.adena.GetAccount()
  if (response?.code !== 0) throw new Error(response?.message || 'Connect your Adena wallet first.')
  if (response.data?.chainId !== chainId) throw new Error('Switch Adena to Onyx (onyx-1) before signing.')
  return address(response.data.address)
}

function stage(action) {
  const current = load()
  if (JSON.stringify(current) !== JSON.stringify(draft)) {
    throw new Error('The saved workspace changed in another tab. Reload before sending.')
  }
  change(() => { draft.pending = { ...action, hash: '' } })
  $('review').close()
  say('')
  say('', true)
  render()
  $('pending').scrollIntoView({ block: 'nearest' })
}

async function verify(hash) {
  const pending = draft.pending
  if (draft.used.includes(hash)) throw new Error('This transaction was already recorded in this workspace.')
  const result = await verifyAction(hash, pending)
  if (result.failed) {
    change(() => { draft.pending = null })
    say('Onyx included the transaction but rejected the action. Draft inputs are saved.')
    return
  }
  if (pending.func === 'AddRoom' && draft.rooms.some(room => room.id === result.id)) {
    throw new Error('This room is already recorded in the workspace.')
  }
  change(() => {
    if (pending.func === 'CreateProgram') {
      draft.programId = result.id
      draft.programName = pending.args[0]
      draft.owner = pending.owner
      draft.programHash = hash
    } else if (pending.func === 'AddRoom') {
      Object.assign(draft.rooms[pending.index], { id: result.id, treasury: result.treasury, funded: '0', available: '0' })
    } else {
      Object.assign(draft.rooms[pending.index], { funded: result.id, available: null, deposit: '' })
    }
    draft.used.push(hash)
    draft.pending = null
  })
  say('Onyx confirmed the action.')
  if (pending.func === 'FundRoom') await refresh([draft.rooms[pending.index]])
}

async function refresh(rooms = draft.rooms.filter(room => room.id)) {
  const results = await Promise.allSettled(rooms.map(room => roomBalance(room.id)))
  change(() => results.forEach((result, index) => {
    if (result.status === 'fulfilled') Object.assign(rooms[index], {
      funded: result.value.funded, available: result.value.available,
    })
  }))
  if (results.some(result => result.status === 'rejected')) {
    say('Some balances could not be refreshed. Use the public room link or try again.')
  }
}

async function process(fn) {
  if (busy || !ready) return
  busy = true
  render()
  try { await fn() } catch (error) { fail(error) } finally { busy = false; render() }
}

form.addEventListener('submit', event => event.preventDefault())
for (const name of ['programName', 'template', 'owner']) {
  form.elements[name].addEventListener('input', event => edit(() => { draft[name] = event.target.value }))
}
function addRooms(count) {
  if (!Number.isInteger(count) || count < 1 || draft.rooms.length + count > 20) {
    say('Choose a positive room count. This workspace can track up to 20 rooms.')
    return
  }
  edit(() => {
    for (let index = 0; index < count; index++) draft.rooms.push({ name: '', team: '', manager: '', allocation: '', deposit: '' })
  })
  say('')
  render()
}
$('add-count').onclick = () => addRooms($('room-count').valueAsNumber)
$('add-one').onclick = () => addRooms(1)
$('refresh').onclick = () => process(() => refresh())
$('program-action').onclick = () => review('CreateProgram')
$('cancel').onclick = () => $('review').close()
$('sign-cli').onclick = () => { try { stage(reviewed) } catch (error) { $('review').close(); fail(error) } }
$('connect').onclick = () => process(async () => {
  if (!window.adena) throw new Error('Adena is unavailable in this browser. You can review the action and use gnokey.')
  const response = await window.adena.AddEstablish('Grant Rooms')
  if (response?.code !== 0) throw new Error(response?.message || 'Adena connection was not approved.')
  const owner = await walletAccount()
  if (!draft.programId && !draft.owner) change(() => { draft.owner = owner })
  if (draft.owner && draft.owner !== owner) throw new Error('The connected wallet differs from the funder address in this draft.')
  say('Adena is connected to Onyx.')
})
$('sign-wallet').onclick = () => {
  $('review').close()
  process(async () => {
    const action = reviewed
    if (await walletAccount() !== action.owner) throw new Error('Switch Adena to the reviewed funder account.')
    stage(action)
    const response = await window.adena.DoContract({
      messages: [{ type: '/vm.m_call', value: { caller: action.owner, send: action.send,
        max_deposit: '1000000ugnot', pkg_path: realm, func: action.func, args: action.args } }],
      networkInfo: { chainId, rpcUrl: rpc },
    })
    if (response?.data?.hash) {
      const hash = txHash(response.data.hash)
      change(() => { Object.assign(draft.pending, { hash, walletHash: true }) })
      await verify(hash)
    } else if (response?.code === 4000) {
      change(() => { draft.pending = null })
      say('Signing was canceled. Your draft is saved.')
    } else {
      say('Adena returned no transaction hash. Check the wallet activity before clearing this action.', true)
    }
  })
}
$('pending-hash').addEventListener('change', () => {
  try {
    const value = $('pending-hash').value.trim()
    change(() => { draft.pending.hash = value ? txHash(value) : '' })
    $('clear-pending').disabled = Boolean(draft.pending.hash)
    link($('pending-link'), draft.pending.hash && txURL(draft.pending.hash))
  } catch { /* Verification reports invalid hashes explicitly. */ }
})
$('verify').onclick = () => {
  const value = $('pending-hash').value
  process(async () => {
    const hash = txHash(value)
    change(() => { draft.pending.hash = hash })
    await verify(hash)
  })
}
$('clear-pending').onclick = () => {
  if (draft.pending.hash) return
  edit(() => { draft.pending = null })
  say('Action cleared. Draft inputs are saved.')
  render()
}
$('copy-command').onclick = async () => {
  try {
    await navigator.clipboard.writeText(cliCommand(draft.pending))
    say('Command copied.', true)
  } catch { say('Select and copy the displayed command.', true) }
}
window.addEventListener('storage', event => {
  if (event.key === storageKey && !busy) { draft = load(); render() }
})
try {
  draft = load()
  save()
} catch {
  ready = false
  say('Browser storage is unavailable or unreadable. Enable site storage before using this workspace.')
}
render()
if (ready && draft.pending?.hash) process(() => verify(draft.pending.hash))
else if (ready && draft.rooms.some(room => room.id)) process(() => refresh())
