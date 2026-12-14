import {getWalletSnapshot} from './adena.mjs'
import {deployment} from './deployment.mjs'
import {indexedRange, readProgramRoomID, readRoom, readRoomLifecycle} from './discovery.mjs'
import {gnot, ledgerWeb, roomBalance} from './onyx-workspace.mjs'
import {managerInvoiceURL, vendorInvoiceURL} from './handoff.mjs'

const pageSize = 8
const previewRooms = 5
const invoicePageSize = 8
const $ = id => document.getElementById(id)
const testnetActions = deployment.signingEnabled !== false && !deployment.walletQA
const asset = amount => gnot(amount) + ' test GNOT'
const scoped = (path, values) => './' + path + '?' + new URLSearchParams(values)
const roomURL = room => scoped('dashboard.html', {room:room.id})
const governanceURL = values => scoped('governance.html', values)

function element(tag, text, className) {
  const node = document.createElement(tag)
  if (text) node.textContent = text
  if (className) node.className = className
  return node
}

function action(text, href, primary = false) {
  const link = element('a', text, 'button ' + (primary ? 'button-primary' : 'button-outline'))
  link.href = href
  return link
}

function actions(...links) {
  const container = element('div', '', 'panel-actions')
  container.append(...links)
  return container
}

function card(title, detail) {
  const container = element('article', '', 'record-card')
  container.append(element('h3', title), element('p', detail, 'muted'))
  return container
}

async function readRoomWork(room, ownerView) {
  const results = await Promise.allSettled([
    roomBalance(room.id),
    deployment.lifecycle ? readRoomLifecycle(room.id) : null,
    indexedRange('room', room.treasury, '1', invoicePageSize, true),
  ])
  const [balance, state, invoices] = results.map(result => result.status === 'fulfilled' ? result.value : null)
  const open = invoices?.records.filter(invoice => invoice.room === room.treasury && invoice.state === 'open') ?? []
  const threshold = BigInt(state?.approvalThreshold ?? '0')
  return {
    room, balance, state,
    invoices: ownerView ? open.filter(invoice => threshold > 0n && BigInt(invoice.amount) >= threshold) : open,
    roomPartial: !invoices || Boolean(invoices.unavailable.length) || BigInt(invoices.total) > BigInt(invoicePageSize),
    lifecycleUnavailable: deployment.lifecycle && !state,
  }
}

async function readProgramWork(program) {
  const roomCount = BigInt(program.roomCount)
  const visible = Number(roomCount > BigInt(previewRooms) ? BigInt(previewRooms) : roomCount)
  const rooms = await Promise.allSettled(Array.from({length:visible}, (_, index) =>
    readProgramRoomID(program.id, String(index + 1)).then(readRoom).then(room => readRoomWork(room, true))
  ))
  return {program, rooms:rooms.flatMap(result => result.status === 'fulfilled' ? [result.value] : []),
    incomplete:rooms.some(result => result.status === 'rejected') || roomCount > BigInt(previewRooms)}
}

function invoiceList(container, work, ownerView) {
  if (work.invoices.length) {
    const list = element('ul', '', 'role-invoice-list')
    for (const invoice of work.invoices) {
      const row = element('li')
      row.append(element('span', invoice.reference + ' · ' + asset(invoice.amount)),
        ownerView ? action('Review owner approval', governanceURL({room:work.room.id, approve:invoice.id}))
          : action('Review invoice', managerInvoiceURL(invoice.id, work.room.id), true))
      list.append(row)
    }
    container.append(list)
  } else if (!ownerView) {
    container.append(element('p', work.roomPartial ? 'No open invoices verified in this preview.' : 'No open invoices.', 'muted'))
  }
  if (work.roomPartial) container.append(element('p', 'Some invoices are outside this preview or unavailable. Open the room inbox to browse.', 'muted'))
  if (work.lifecycleUnavailable) container.append(element('p', 'Room status could not be verified. Refresh records to retry.', 'muted'))
}

function managerCard(work) {
  const {room, balance, state} = work
  const availability = balance ? asset(balance.available) + ' available' : 'Available balance could not be read'
  const lifecycle = state?.closed === '1' ? ' · Closed' : state?.frozen === '1' ? ' · Spending paused' : ''
  const container = card(room.name, availability + lifecycle + ' · Program #' + room.programId)
  invoiceList(container, work, false)
  const links = [action('Room inbox', roomURL(room)), action('Public room ledger', ledgerWeb + ':room/' + room.id)]
  if (testnetActions && state?.closeApproved === '0' && BigInt(state.closeHeight) > 0n && state.closed !== '1') {
    links.push(action('Review closure request', governanceURL({room:room.id, action:'ApproveRoomClose'})))
  }
  container.append(actions(...links))
  return container
}

function ownerCard(work) {
  const {program} = work
  const container = card(program.name, 'Program #' + program.id + ' · ' + program.roomCount + ' rooms')
  const setup = scoped('setup.html', {program:program.id})
  for (const item of work.rooms) {
    const {room, balance, state} = item
    const row = element('div', '', 'role-room')
    row.append(element('h4', room.name),
      element('p', balance ? asset(balance.funded) + ' funded of ' + asset(balance.allocated) :
        'Funding could not be verified.', 'muted'))
    if (item.invoices.length) {
      row.append(element('p', 'Open invoices subject to the approval threshold. Review the invoice before approving.', 'muted'))
    }
    invoiceList(row, item, true)
    const links = [action('Room inbox', roomURL(room))]
    if (testnetActions) {
      if (state?.closed === '0' && state.frozen === '0' && balance && BigInt(balance.funded) < BigInt(balance.allocated)) {
        links.push(action('Fund room', setup + '#room-' + room.id, true))
      }
      links.push(action('Room governance', governanceURL({room:room.id, as:'owner'})))
      links.push(action('Invoice this room', vendorInvoiceURL(room.id, room.treasury)))
    }
    row.append(actions(...links))
    container.append(row)
  }
  if (work.incomplete) container.append(element('p', 'This preview shows up to five rooms. Open the program for the full roster.', 'muted'))
  const links = [action('View program', scoped('dashboard.html', {program:program.id}))]
  if (testnetActions) {
    links.push(action('Manage program', setup, true))
    links.push(action('Program governance', governanceURL({program:program.id, as:'owner'})))
  }
  container.append(actions(...links))
  return container
}

function vendorCard(invoice) {
  const container = card(invoice.reference, asset(invoice.amount) + ' · ' + invoice.state)
  const target = invoice.state === 'paid' ? ledgerWeb + ':receipt/' + invoice.id : scoped('payments.html', {invoice:invoice.id, role:'vendor'})
  container.append(actions(action(invoice.state === 'paid' ? 'Verify receipt' : 'Track invoice', target, true)))
  return container
}

async function boundedMap(records, read) {
  const results = []
  for (let index = 0; index < records.length; index += 2) {
    results.push(...await Promise.allSettled(records.slice(index, index + 2).map(read)))
  }
  return {items:results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []),
    partial:results.some(result => result.status === 'rejected')}
}

async function readRole(role, address, before) {
  const end = before == null ? null : before - 1n
  const count = end == null ? pageSize : Number(end < BigInt(pageSize) ? end : BigInt(pageSize))
  const start = end == null ? '1' : String(end - BigInt(count) + 1n)
  const page = await indexedRange(role, address, start, count, end == null)
  const roleField = {funder:'owner', manager:'manager', vendor:'issuer'}[role]
  return {records:page.records.filter(record => record[roleField] === address),
    first:BigInt(page.first), partial:Boolean(page.unavailable.length)}
}

const views = [
  {role:'manager', id:'managed-rooms', render:managerCard, read:room => readRoomWork(room, false), recordId:work=>work.room.id, empty:'No rooms assigned to this wallet.'},
  {role:'funder', id:'owned-programs', render:ownerCard, read:readProgramWork, recordId:work=>work.program.id, empty:'No programs owned by this wallet.'},
  {role:'vendor', id:'vendor-invoices', render:vendorCard, recordId:invoice=>invoice.id, empty:'No invoices issued by this wallet.'},
]

export function mountRoleWorkspace({publicRecord}) {
  const workspace = $('role-workspace')
  const status = $('role-workspace-status')
  const visitor = $('visitor-workspace')
  let activeAddress = ''
  let revision = 0

  async function showRole(view, address, request, before = null) {
    const body = $(view.id + '-records')
    const note = $(view.id + '-status')
    const more = $(view.id + '-more')
    more.disabled = true
    if (before!==null) note.textContent = 'Reading more records…'
    try {
      const scope = await readRole(view.role, address, before)
      if (request !== revision) return false
      const seen = new Set([...body.children].map(node => node.dataset.recordId))
      const records = scope.records.filter(record => !seen.has(record.id))
      const result = view.read ? await boundedMap(records, view.read) : {items:records, partial:false}
      if (request !== revision) return false
      body.append(...result.items.map(item => {
        const card = view.render(item)
        card.dataset.recordId = view.recordId(item)
        return card
      }))
      const partial = scope.partial || result.partial
      more.hidden = scope.first <= 1n
      more.onclick = () => showRole(view, address, request, scope.first)
      note.textContent = partial ? 'Some records could not be read. Refresh or use Find records.' :
        !body.children.length && !more.hidden ? 'No current records in this page. Load older records to continue.' :
        body.children.length ? '' : view.empty
      return !partial
    } catch {
      if (request === revision) note.textContent = 'This list could not be loaded. Refresh to retry.'
      return false
    } finally {
      if (request === revision) more.disabled = false
    }
  }

  function update(wallet, force = false) {
    if (!deployment.indexedDiscovery || publicRecord) return
    const address = wallet.state === 'connected' ? wallet.address : ''
    if (!force && address === activeAddress) return
    activeAddress = address
    const request = ++revision
    workspace.hidden = !address
    visitor.hidden = Boolean(address)
    for (const {id} of views) {
      $(id + '-records').replaceChildren()
      $(id + '-more').hidden = true
      $(id + '-status').textContent = address ? 'Loading from Onyx…' : ''
    }
    if (!address) return
    status.textContent = 'Reading records for your connected wallet…'
    Promise.all(views.map(view => showRole(view, address, request))).then(results => {
      if (request === revision) status.textContent = results.every(Boolean) ? '' : 'Some lists are incomplete. Refresh or use Find records.'
    })
  }

  visitor.hidden = publicRecord
  $('refresh-role-workspace').onclick = () => update(getWalletSnapshot(), true)
  window.addEventListener('grant-wallet-state', event => update(event.detail))
  update(getWalletSnapshot())
}
