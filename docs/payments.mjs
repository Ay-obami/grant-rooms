import {keyedAction,operationKind,recoverAction} from './requests.mjs'
import {deployment} from './deployment.mjs'
import {prepareSigning,assertSigningEnabled} from './onyx-workspace.mjs'
import { address, chainId, cliCommand, gnot, label, micro, realm, recordId, roomBalance, signOnyx, txHash, txURL, verifyAction, walletAccount, ledgerWeb } from './onyx-workspace.mjs'
import { readInvoice, readRoom, readSettlement, settlementTransaction, vendor } from './onyx-payments.mjs'

const $ = id => document.getElementById(id)
const key = deployment.version==='onyx-v1'?'grant-rooms/onyx-1/payments-v1':'grant-rooms/'+deployment.version+'/payments'
const query = new URLSearchParams(location.search)
const roles = ['vendor', 'manager', 'funder']
const vendorForm = $('vendor-form')
const lookup = $('lookup-form')
const blank = { role: 'funder', invoice: '', room: '', vendor: {}, action: null, last: null, used: [] }
let draft = { ...blank }
let current
let reviewed
let busy = false
let ready = true

function saved() {
  return JSON.parse(localStorage.getItem(key) || 'null')
}

function change(update) {
  const next = structuredClone(draft)
  update(next)
  localStorage.setItem(key, JSON.stringify(next))
  draft = next
}

function notice(message, action = false) {
  $(action ? 'action-notice' : 'payment-notice').textContent = message
}

function url(id, room) {
  const params = new URLSearchParams({ invoice: id })
  if (room) {params.set('room', room);params.set('role','manager')}
  return './payments.html?' + params
}

function terms(node, rows) {
  node.replaceChildren(...rows.map(([label, value]) => {
    const row = document.createElement('div')
    const term = document.createElement('dt')
    const detail = document.createElement('dd')
    term.textContent = label
    detail.textContent = value
    row.append(term, detail)
    return row
  }))
}

function link(node, href) {
  node.hidden = !href
  if (href) node.href = href
  else node.removeAttribute('href')
}

function renderInvoice() {
  $('invoice-card').hidden = !current
  $('receipt-card').hidden = !current?.receipt
  if (!current) return
  const { invoice, room, balance, receipt, hash } = current
  $('invoice-heading').textContent = 'Invoice #' + invoice.id + ' · ' + invoice.reference
  $('invoice-state').dataset.tone = { open: 'pending', paid: 'positive', voided: 'neutral' }[invoice.state] || 'neutral'
  $('invoice-state').textContent = {open: 'Open', paid: 'Paid on Onyx', voided: 'Voided'}[invoice.state] || invoice.state
  const fields = [
    ['Authorized room treasury', invoice.room], ['Vendor recipient', invoice.recipient],
    ['Amount', gnot(invoice.amount) + ' test GNOT'], ['Denomination', invoice.denom],
  ]
  if (draft.role === 'manager' && room) {
    fields.push(['Selected room', room.name + ' · #' + room.id], ['Assigned manager', room.manager],
      ['Room available', gnot(balance.available) + ' test GNOT'])
  }
  terms($('invoice-terms'), fields)
  link($('native-invoice'), ledgerWeb + ':invoice/' + invoice.id)
  link($('share-invoice'), url(invoice.id, room?.id || draft.room))
  const manager = draft.role === 'manager'
  const matches = room?.treasury === invoice.room
  const sufficient = balance && BigInt(balance.available) >= BigInt(invoice.amount)
  $('review-void').hidden = deployment.walletQA||deployment.signingEnabled===false||draft.role!=='vendor' || invoice.state!=='open'
  $('review-void').disabled = busy || !ready || Boolean(draft.action)
  $('review-payment').hidden = deployment.walletQA||deployment.signingEnabled===false||!manager || invoice.state !== 'open'
  $('review-payment').disabled = busy || !ready || Boolean(draft.action) || !matches || !sufficient
  $('manager-note').textContent = !manager || invoice.state !== 'open' ? '' :
    !room ? 'Enter a room ID and load the invoice to review payment.' :
    !matches ? 'This invoice is assigned to a different room.' :
    !sufficient ? 'This room has insufficient available funding.' : 'The assigned manager can pay the exact invoice amount.'
  if (receipt) {
    terms($('receipt-terms'), [
      ['Verified paying room', receipt.room], ['Recipient', receipt.recipient],
      ['Settled amount', gnot(receipt.amount) + ' test GNOT'], ['Confirmed block', receipt.height],
    ])
    link($('native-receipt'), ledgerWeb + ':receipt/' + receipt.id)
    link($('settlement-tx'), hash && txURL(hash))
    $('receipt-note').textContent = current.receiptError || ''
  }
}

function render() {
  for (const button of document.querySelectorAll('[data-role]')) {
    button.setAttribute('aria-pressed', String(button.dataset.role === draft.role))
    button.disabled = busy || !ready
  }
  const readOnly=deployment.walletQA||deployment.signingEnabled===false
  $('payment-release-note').hidden=!readOnly
  $('vendor-view').hidden = draft.role !== 'vendor'||readOnly
  $('payment-cli').hidden=readOnly
  $('payment-cli').disabled=readOnly
  $('payment-wallet').disabled=readOnly
  for(const node of document.querySelectorAll('.cli-only'))node.hidden=readOnly
  $('room-id-label').hidden = draft.role !== 'manager'
  $('funder-view').hidden = draft.role !== 'funder'
  $('connect-payment').hidden = readOnly || draft.role === 'funder'
  $('connect-payment').disabled = busy || !ready || Boolean(draft.action)
  for (const input of vendorForm.elements) {
    if (input.name) input.value = draft.vendor[input.name] || ''
    input.disabled = busy || !ready || Boolean(draft.action)
  }
  for (const name of ['invoice', 'room']) lookup.elements[name].value = draft[name]
  for (const input of lookup.elements) input.disabled = busy || !ready
  const last = draft.last
  const record = draft.action || (!last?.invoice || !current || last.invoice === current.invoice.id ? last : null)
  $('payment-action').hidden = !record
  $('action-controls').hidden = !draft.action
  if (record) {
    $('action-state').dataset.tone = draft.action ? 'pending' : record.status === 'Rejected on Onyx' ? 'negative' : 'positive'
    $('action-state').textContent = draft.action ? 'Pending verification' : record.status
    $('action-summary').textContent = record.title
    link($('action-tx'), record.hash && txURL(record.hash))
  }
  if (draft.action) {
    $('payment-command').textContent = cliCommand(draft.action)
    $('payment-hash').value = draft.action.hash || ''
    $('payment-hash').disabled = busy
    $('verify-payment').disabled = busy
    $('clear-payment').disabled = busy || Boolean(draft.action.requestKey&&!draft.action.rejected)
    $('recover-payment').hidden=!draft.action.requestKey
    $('recover-payment').disabled=busy
    $('retry-payment').hidden=!draft.action.requestKey
    $('retry-payment').disabled=busy
  }
  renderInvoice()
}

async function run(work) {
  if (busy || !ready) return
  busy = true
  render()
  try { await work() } catch (error) { notice(error.message || 'Could not complete the action.', Boolean(draft.action)) }
  finally { busy = false; render() }
}

async function inspect() {
  current = null
  const invoice = await readInvoice(draft.invoice)
  current = { invoice }
  if (invoice.state === 'paid') {
    try {
      const receipt = await readSettlement(invoice.id)
      if (receipt.id !== invoice.id || receipt.room !== invoice.room || receipt.recipient !== invoice.recipient ||
          receipt.amount !== invoice.amount || receipt.denom !== invoice.denom) {
        throw new Error('The receipt does not match the invoice terms.')
      }
      current.receipt = receipt
      renderInvoice()
      current.hash = await settlementTransaction(receipt)
    } catch (error) {
      if (current.receipt) current.receiptError = error.message
      else notice(error.message)
    }
  }
  if (draft.role === 'manager' && draft.room) {
    const [room, balance] = await Promise.all([readRoom(draft.room), roomBalance(draft.room)])
    Object.assign(current, { room, balance })
  }
}

function openReview(action, details) {
  reviewed = keyedAction(action)
  $('payment-review-label').textContent = action.title
  terms($('payment-review-terms'), [...details, ['Signer', action.owner], ['Network', chainId]])
  $('payment-review').showModal()
}

async function issueReview(event) {
  event.preventDefault()
  if (busy || draft.action) return
  await run(async () => {
    const { issuer, treasury, amount, reference, grantRoom } = draft.vendor
    const owner = address((issuer || '').trim())
    const canonical=await readRoom(recordId(grantRoom||''))
    const room=address(canonical.treasury)
    if(treasury?.trim() && address(treasury.trim())!==room)throw new Error('Treasury does not match the registered grant room.')
    const price = micro(amount || '')
    const ref = label(reference || '', 'Invoice reference')
    openReview({ func: 'IssueInvoice', pkg: vendor, title: 'Issue invoice · ' + ref,
      args: [room, price, ref], owner, send: '' }, [
      ['Reference', ref], ['Vendor recipient', owner], ['Registered room', canonical.name+' · #'+canonical.id], ['Authorized room', room], ['Amount', gnot(price) + ' test GNOT'],
    ])
  })
}

async function paymentReview() {
  await run(async () => {
    if (draft.action) return
    await inspect()
    const { invoice, room, balance } = current
    if (invoice.state !== 'open' || room?.treasury !== invoice.room || BigInt(balance.available) < BigInt(invoice.amount)) {
      throw new Error('The invoice is not payable from this room at its current balance.')
    }
    openReview({ func: 'PayInvoice', pkg: realm, title: 'Pay invoice #' + invoice.id + ' · ' + invoice.reference,
      args: [room.id, invoice.id], owner: room.manager, send: '' }, [
      ['Paying room', room.name + ' · #' + room.id], ['Room treasury', room.treasury],
      ['Vendor recipient', invoice.recipient], ['Amount', gnot(invoice.amount) + ' test GNOT from the treasury'],
    ])
  })
}

$('review-void').onclick = () => run(async () => {
  await inspect()
  const invoice=current.invoice
  if(invoice.state!=='open')throw new Error('Only an open invoice can be voided.')
  openReview({func:'VoidInvoice',pkg:vendor,title:'Void invoice #'+invoice.id,args:[invoice.id],owner:invoice.issuer,send:''},[['Invoice',invoice.reference],['Action','Permanently void this unpaid invoice']])
})
function stage(action) {
  const stored = saved()
  if (stored?.action || draft.action) throw new Error('A saved action is pending. Verify it before sending another.')
  change(next => { next.action = { ...action, hash: '' }; next.last = null })
  $('payment-review').close()
  notice('')
  notice('', true)
  render()
  $('payment-action').scrollIntoView({ block: 'nearest' })
}

async function verify(hash) {
  const action = draft.action
  if (draft.used.includes(hash)) throw new Error('This transaction was already recorded in this workspace.')
  const result = await verifyAction(hash, action)
  if(result.failed && action.requestKey){const recovered=await recoverAction(action);if(recovered)return applyConfirmed(recovered,'');change(next=>{next.action.rejected=true});notice('Onyx rejected this attempt. Retry the same request or abandon after checking wallet and chain.',true);return}
  return applyConfirmed(result,hash)
}
async function applyConfirmed(result,hash){
  const action=draft.action,kind=operationKind(action)
  change(next => {
    const invoice = kind === 'IssueInvoice' ? result.id : action.func==='VoidInvoice'?action.args[0]:action.args[1]
    next.last = { title: action.title, hash, invoice, status: result.failed ? 'Rejected on Onyx' : 'Confirmed on Onyx' }
    next.action = null
    if(hash)next.used.push(hash)
    if (!result.failed && kind === 'IssueInvoice') next.invoice = result.id
  })
  notice(result.failed ? 'Onyx included and rejected this action. It did not change the invoice terms or create a receipt.' : '', true)
  if (draft.invoice) await inspect()
}

vendorForm.addEventListener('submit', issueReview)
vendorForm.addEventListener('input', event => change(next => { next.vendor[event.target.name] = event.target.value }))
lookup.addEventListener('input', event => { change(next => { next[event.target.name] = event.target.value }); current = null; renderInvoice() })
lookup.addEventListener('submit', event => { event.preventDefault(); notice(''); run(inspect) })
for (const button of document.querySelectorAll('[data-role]')) {
  button.onclick = () => {
    change(next => { next.role = button.dataset.role })
    current = null
    render()
    if (draft.invoice) run(inspect)
  }
}
$('program-lookup').onsubmit = event => {
  event.preventDefault()
  try {
    const id = recordId(event.currentTarget.elements.program.value)
    link($('tracked-program'), ledgerWeb + ':program/' + id)
  } catch (error) { notice(error.message) }
}
$('connect-payment').onclick = () => run(async () => {
  if (!window.adena) throw new Error('Adena is unavailable. You can use gnokey from the action review.')
  const response = await window.adena.AddEstablish('Grant Rooms')
  if (response?.code !== 0) throw new Error(response?.message || 'Adena connection was not approved.')
  const signer = await walletAccount()
  if (draft.role === 'vendor' && !draft.vendor.issuer) change(next => { next.vendor.issuer = signer })
  notice('Adena is connected to Onyx.')
})
$('review-payment').onclick = paymentReview
$('payment-cancel').onclick = () => $('payment-review').close()
$('payment-cli').onclick = () => {
  try { assertSigningEnabled(); stage(reviewed) } catch (error) { $('payment-review').close(); notice(error.message) }
}
$('payment-wallet').onclick = () => {
  $('payment-review').close()
  run(async () => {
    const action = reviewed
    if (await walletAccount() !== action.owner) throw new Error('Switch Adena to the reviewed signer.')
    await prepareSigning()
    stage(action)
    const response = await signOnyx(action)
    if (response?.data?.hash) {
      const hash = txHash(response.data.hash)
      change(next => { Object.assign(next.action, { hash, walletHash: true }) })
      await verify(hash)
    } else if (response?.code === 4000) {
      change(next => { next.action = null })
      notice('Signing was canceled. Your inputs are saved.')
    } else {
      notice('Adena returned no transaction hash. Check wallet activity before clearing this action.', true)
    }
  })
}
$('verify-payment').onclick = () => {
  const value = $('payment-hash').value
  run(async () => {
    const hash = txHash(value)
    change(next => { next.action.hash = hash })
    await verify(hash)
  })
}
$('payment-hash').onchange = () => {
  const value = $('payment-hash').value.trim()
  try {
    change(next => { next.action.hash = value ? txHash(value) : '' })
    $('clear-payment').disabled = busy
  } catch { /* Verification reports invalid hashes explicitly. */ }
}
$('recover-payment').onclick=()=>run(async()=>{const result=await recoverAction(draft.action);if(result)await applyConfirmed(result,'');else notice('No committed operation found. Retry only using this same request key.',true)})
$('retry-payment').onclick=()=>run(async()=>{const action=draft.action;if(!action?.requestKey)throw Error('No request key.');assertSigningEnabled();const existing=await recoverAction(action);if(existing)return applyConfirmed(existing,'');if(await walletAccount()!==action.owner)throw Error('Switch to the reviewed signer.');await prepareSigning();change(next=>{next.action.rejected=false;next.action.hash=''});const response=await signOnyx(action);if(response?.data?.hash){const hash=txHash(response.data.hash);change(next=>{next.action.hash=hash});await verify(hash)}else notice('No hash returned. Keep the same request key.',true)})
$('clear-payment').onclick = () => {
  if (busy || !draft.action || (draft.action.requestKey&&!draft.action.rejected)) return
  if (!confirm('Check wallet activity and the public invoice first. A transaction may already have been included. Clear only the local pending record?')) return
  change(next => { next.action = null })
  notice('Action cleared. Your inputs are saved.')
  render()
}
$('copy-payment').onclick = async () => {
  try {
    await navigator.clipboard.writeText(cliCommand(draft.action))
    notice('Command copied.', true)
  } catch { notice('Select and copy the displayed command.', true) }
}

try {
  draft = { ...blank, ...saved() }
  if (!draft.action && query.has('invoice')) {
    draft.invoice = query.get('invoice')
    draft.room = query.get('room') || ''
    draft.role = roles.includes(query.get('role')) ? query.get('role') : 'funder'
  }
  if(!draft.action && query.has('treasury')) { try { const treasury=address(query.get('treasury'));draft.role='vendor';draft.vendor={...draft.vendor,treasury,grantRoom:query.has('room')?recordId(query.get('room')):''} } catch(error) { notice(error.message) } }
  change(() => {})
} catch {
  ready = false
  notice('Browser storage is unavailable. Enable it to save drafts and pending actions.')
}
render()
if (ready && draft.action?.hash) run(() => verify(draft.action.hash))
else if (ready && draft.action?.requestKey) $('recover-payment').click()
else if (ready && draft.invoice) run(inspect)
