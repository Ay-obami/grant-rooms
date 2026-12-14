import {copyLink,isPublicInvoice,managerInvoiceURL} from './handoff.mjs'
import {withWalletLock} from './acceptance.mjs'
import {paymentEligibility} from './payment-eligibility.mjs'
import {getWalletSnapshot,isCanceled} from './adena.mjs'
import {readRoomLifecycle} from './discovery.mjs'
import {keyedAction,operationKind,recoverAction} from './requests.mjs'
import {restorePreviewStorage} from './storage.mjs'
import {deployment} from './deployment.mjs'
import {prepareSigning,assertSigningEnabled} from './onyx-workspace.mjs'
import { address, chainId, cliCommand, gnot, label, micro, realm, recordId, roomBalance, signOnyx, txHash, txURL, verifyAction, walletAccount, ledgerWeb } from './onyx-workspace.mjs'
import { readInvoice, readRoom, readSettlement, settlementTransaction, vendor } from './onyx-payments.mjs'

const $ = id => document.getElementById(id)
const key = deployment.version==='onyx-v1'?'grant-rooms/onyx-1/payments-v1':'grant-rooms/'+deployment.version+'/payments'
const query = new URLSearchParams(location.search)
const publicView = isPublicInvoice(query)
const roles = ['vendor', 'manager', 'funder']
const taskRole = roles.includes(query.get('role')) ? query.get('role') : query.has('treasury') ? 'vendor' : ''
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

function notice(message, action = false, inline = false) {
  $(action ? 'action-notice' : inline ? 'payment-inline-error' : 'payment-notice').textContent = message
}
function clearInvoiceNotice(){notice('');notice('',false,true);$('invoice-share-status').textContent=''}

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
  const { invoice, room, balance, receipt, hash, lifecycle } = current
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
  const selectedRoom = room?.treasury===invoice.room ? room.id :
    draft.last?.invoice===invoice.id && draft.last.room ? draft.last.room : ''
  const managerURL = managerInvoiceURL(invoice.id, selectedRoom)
  const canShare = invoice.state==='open' && Boolean(selectedRoom)
  link($('share-invoice'), canShare ? managerURL : '')
  $('copy-manager-link').hidden = !canShare
  $('copy-manager-link').onclick = () => copyLink(managerURL,$('invoice-share-status'),'Manager link copied.')
  const usesApproval = canShare && lifecycle?.closed==='0' && lifecycle.frozen==='0' &&
    BigInt(lifecycle.approvalThreshold)>0n && BigInt(invoice.amount)>=BigInt(lifecycle.approvalThreshold)
  link($('owner-approval-link'), usesApproval ? './governance.html?' + new URLSearchParams({room:selectedRoom, approve:invoice.id}) : '')
  const manager = draft.role === 'manager'
  const readOnly=publicView||deployment.walletQA||deployment.signingEnabled===false
  const active=getWalletSnapshot()
  const status=paymentEligibility({invoice,room,balance,lifecycle,wallet:active,walletOnly:deployment.walletOnly})
  $('review-void').hidden=readOnly||draft.role!=='vendor'||invoice.state!=='open'
  $('review-void').disabled=busy||!ready||Boolean(draft.action)
  $('review-payment').hidden=readOnly||!manager||invoice.state!=='open'
  $('review-payment').disabled=busy||!ready||Boolean(draft.action)||status.blocked
  $('manager-note').textContent=manager&&!readOnly?status.message:''
  $('manager-note').dataset.tone=status.tone
  $('invoice-action-area').hidden=readOnly||(!manager&&$('review-void').hidden)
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
  const readOnly=publicView||deployment.walletQA||deployment.signingEnabled===false
  $('payment-release-note').hidden=!readOnly
  document.querySelector('.role-controls').hidden = publicView || Boolean(taskRole)
  $('invoice-page-title').textContent = publicView ? 'Public invoice' : taskRole==='vendor' ?
    (query.has('invoice')?'Vendor invoice':'Issue an invoice') : taskRole==='manager' ? 'Review room invoice' : 'Invoices'
  $('vendor-view').hidden = draft.role !== 'vendor'||readOnly
  const cliDisabled=readOnly||Boolean(deployment.acceptanceOwner)||deployment.walletOnly
  $('payment-cli').hidden=cliDisabled
  $('payment-cli').disabled=cliDisabled
  $('payment-wallet').disabled=readOnly
  for(const node of document.querySelectorAll('.cli-only'))node.hidden=cliDisabled
  $('room-id-label').hidden = draft.role==='funder'
  $('funder-view').hidden = publicView || draft.role !== 'funder'
  const active=getWalletSnapshot();$('connect-payment').hidden = readOnly||draft.role!=='vendor'||active.state!=='connected'||draft.vendor.issuer===active.address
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
    $('payment-hash').disabled = busy||Boolean(draft.action.hash)
    $('verify-payment').disabled = busy||!draft.action.hash
    $('clear-payment').disabled = busy || Boolean((draft.action.requestKey||draft.action.hash)&&!draft.action.rejected)
    $('recover-payment').hidden=!draft.action.requestKey
    $('recover-payment').disabled=busy
    $('retry-payment').hidden=!draft.action.requestKey
    $('retry-payment').disabled=busy||Boolean(draft.action.hash&&!draft.action.rejected)
    $('clear-payment').hidden=Boolean((draft.action.requestKey||draft.action.hash)&&!draft.action.rejected)
  }
  renderInvoice()
}

async function run(work, inline=false) {
  if (busy || !ready) return
  busy = true
  render()
  try { await work() } catch (error) { notice(error.message || 'Could not complete the action.', Boolean(draft.action), inline) }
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
  const roomID = draft.role==='manager' ? draft.room : draft.last?.invoice===invoice.id ? draft.last.room : ''
  if (roomID) {
    const [room, balance, lifecycle] = await Promise.all([readRoom(roomID), roomBalance(roomID), deployment.lifecycle?readRoomLifecycle(roomID):null])
    Object.assign(current, { room, balance, lifecycle })
  }
}

function showReview(action) {
  reviewed = structuredClone(action)
  $('payment-review-label').textContent = action.title
  $('payment-wallet').textContent=draft.action?'Retry with Adena':'Sign with Adena'
  terms($('payment-review-terms'), [...action.details, ['Signer', action.owner], ['Network', chainId], ...(action.requestKey?[['Request key',action.requestKey]]:[])])
  $('payment-review').showModal()
}
function openReview(action, details) {
  showReview(keyedAction({...action,details}))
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
      args: [room, price, ref], owner, send: '',roomId:canonical.id }, [
      ['Reference', ref], ['Vendor recipient', owner], ['Registered room', canonical.name+' · #'+canonical.id], ['Authorized room', room], ['Amount', gnot(price) + ' test GNOT'],
    ])
  })
}

async function paymentReview() {
  clearInvoiceNotice()
  await run(async () => {
    if (draft.action) return
    await inspect()
    const { invoice, room, balance, lifecycle } = current
    const status=paymentEligibility({invoice,room,balance,lifecycle,wallet:getWalletSnapshot(),walletOnly:deployment.walletOnly})
    if(status.blocked)throw Error(status.message)
    openReview({ func: 'PayInvoice', pkg: realm, title: 'Pay invoice #' + invoice.id + ' · ' + invoice.reference,
      args: [room.id, invoice.id], owner: room.manager, send: '' }, [
      ['Paying room', room.name + ' · #' + room.id], ['Room treasury', room.treasury],
      ['Vendor recipient', invoice.recipient], ['Amount', gnot(invoice.amount) + ' test GNOT from the treasury'],
    ])
  },true)
}

$('review-void').onclick = () => run(async () => {
  clearInvoiceNotice()
  await inspect()
  const invoice=current.invoice
  if(invoice.state!=='open')throw new Error('Only an open invoice can be voided.')
  const roomId=recordId(draft.room||draft.vendor.grantRoom||'');const room=await readRoom(roomId);if(room.treasury!==invoice.room)throw Error('Select the grant room assigned to this invoice.')
  openReview({func:'VoidInvoice',pkg:vendor,title:'Void invoice #'+invoice.id,args:[invoice.id],owner:invoice.issuer,send:'',roomId},[['Invoice',invoice.reference],['Action','Permanently void this unpaid invoice']])
},true)
function stage(action) {
  const stored = saved()
  if (JSON.stringify(stored)!==JSON.stringify(draft)||stored?.action || draft.action) throw new Error('A saved action is pending. Verify it before sending another.')
  change(next => { next.action = { ...action, hash: '' }; next.last = null })
  $('payment-review').close()
  clearInvoiceNotice()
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
    next.last = { title: action.title, hash, invoice, room:kind==='IssueInvoice'&&!result.failed?action.roomId:'', status: result.failed ? 'Rejected on Onyx' : 'Confirmed on Onyx' }
    next.action = null
    if(hash)next.used.push(hash)
    if (!result.failed && kind === 'IssueInvoice'){next.invoice=result.id;next.room=action.roomId||next.room}
  })
  notice(result.failed ? 'Onyx included and rejected this action. It did not change the invoice terms or create a receipt.' : '', true)
  if (draft.invoice) await inspect()
}

vendorForm.addEventListener('submit', issueReview)
vendorForm.addEventListener('input', event => {change(next => { next.vendor[event.target.name] = event.target.value });if(event.target.name==='issuer'){const a=getWalletSnapshot();$('connect-payment').hidden=a.state!=='connected'||draft.vendor.issuer===a.address}})
lookup.addEventListener('input', event => { clearInvoiceNotice(); change(next => { next[event.target.name] = event.target.value }); current = null; renderInvoice() })
lookup.addEventListener('submit', event => { event.preventDefault(); clearInvoiceNotice(); run(inspect) })
for (const button of document.querySelectorAll('[data-role]')) {
  button.onclick = () => {
    clearInvoiceNotice()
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
 $('connect-payment').onclick=()=>run(async()=>{const signer=await walletAccount();if(draft.vendor.issuer&&draft.vendor.issuer!==signer&&!confirm('Use the connected wallet as the invoice recipient?'))return;change(next=>{next.vendor.issuer=signer});notice('')})
window.addEventListener('grant-wallet-state',e=>{if(publicView||busy||!ready||draft.action)return;const a=e.detail;if(a.state==='connected'&&draft.role==='vendor'&&!draft.vendor.issuer){change(next=>{next.vendor.issuer=a.address});render()}else $('connect-payment').hidden=deployment.walletQA||deployment.signingEnabled===false||draft.role!=='vendor'||a.state!=='connected'||draft.vendor.issuer===a.address;renderInvoice()})
$('review-payment').onclick = paymentReview
$('payment-cancel').onclick = () => $('payment-review').close()
$('payment-cli').onclick = () => {
  try { assertSigningEnabled(); if(deployment.acceptanceOwner||deployment.walletQA||deployment.walletOnly)throw Error('Sign with Adena.');stage(reviewed) } catch (error) { $('payment-review').close(); notice(error.message) }
}
function assertCurrent(){
  if(JSON.stringify(saved())!==JSON.stringify(draft))throw Error('This invoice workspace changed in another tab. Reopen the transaction review.')
}
async function signReviewed(action){
  assertCurrent()
  const retry=Boolean(draft.action)
  if(retry){
    const pending=draft.action
    if(!pending.requestKey||action.requestKey!==pending.requestKey||action.func!==pending.func||action.pkg!==pending.pkg||action.owner!==pending.owner||action.send!==pending.send||action.roomId!==pending.roomId||JSON.stringify(action.args)!==JSON.stringify(pending.args))throw Error('The saved transaction changed. Review it again.')
    if(pending.hash&&!pending.rejected)throw Error('Verify the recorded transaction instead of retrying.')
    notice('Checking transaction status…',true)
    const recovered=await recoverAction(pending)
    if(recovered)return applyConfirmed(recovered,'')
  }
  const response=await signOnyx(action,{beforeRequest:()=>{
    assertCurrent()
    if(retry)change(next=>{next.action.rejected=false;next.action.hash=''})
    else stage(action)
  },onStatus:message=>notice(message,Boolean(draft.action))})
  if(response?.data?.hash){
    const hash=txHash(response.data.hash)
    change(next=>{Object.assign(next.action,{hash,walletHash:true})})
    notice('Verifying transaction on Onyx…',true)
    await verify(hash)
  }else if(isCanceled(response)){
    if(retry)notice('Approval canceled. Your saved request is available to review again.',true)
    else {change(next=>{next.action=null});notice('Approval canceled.')}
  }else notice('No transaction confirmation received. Check wallet activity before continuing.',true)
}
$('payment-wallet').onclick=()=>{
  const action=reviewed
  $('payment-review').close()
  run(async()=>{if(!action)throw Error('Review the transaction first.');clearInvoiceNotice();await withWalletLock(()=>signReviewed(action))},action?.func==='PayInvoice'||action?.func==='VoidInvoice')
}
$('verify-payment').onclick = () => {
  const value = $('payment-hash').value
  run(async () => {
    const hash = txHash(value)
    if(draft.action.hash&&draft.action.hash!==hash)throw Error('Verify the recorded transaction first.')
    change(next => { next.action.hash = hash })
    await verify(hash)
  })
}
$('payment-hash').onchange = () => {
  const value = $('payment-hash').value.trim()
  try {
    if(draft.action.hash&&(!value||txHash(value)!==draft.action.hash))throw Error('Verify the recorded transaction first.')
    change(next => { next.action.hash = value ? txHash(value) : '' })
    render()
  } catch { /* Verification reports invalid hashes explicitly. */ }
}
$('recover-payment').onclick=()=>run(async()=>{const result=await recoverAction(draft.action);if(result)await applyConfirmed(result,'');else notice('No committed operation found. Retry only using this same request key.',true)})
$('retry-payment').onclick=()=>run(async()=>{
  const action=draft.action
  if(!action?.requestKey)throw Error('This transaction cannot be retried automatically.')
  assertSigningEnabled()
  if(action.hash&&!action.rejected)throw Error('Verify the recorded transaction instead of retrying.')
  notice('Checking transaction status…',true)
  const existing=await recoverAction(action)
  if(existing)return applyConfirmed(existing,'')
  notice('Review the saved transaction before retrying.',true)
  showReview(structuredClone(action))
})
$('clear-payment').onclick = () => {
  if (busy || !draft.action || (draft.action.requestKey&&!draft.action.rejected)) return
  if (!confirm('Check wallet activity and the public invoice first. A transaction may already have been included. Clear only the local pending record?')) return
  change(next => { next.action = null })
  notice('Action cleared. Your inputs are saved.')
  render()
}
window.addEventListener('storage',event=>{if(!publicView&&event.key===key&&!busy){draft={...blank,...saved()};current=null;render();if(draft.action?.hash)run(()=>verify(draft.action.hash));else if(draft.invoice)run(inspect)}})
$('copy-payment').onclick = async () => {
  try {
    await navigator.clipboard.writeText(cliCommand(draft.action))
    notice('Command copied.', true)
  } catch { notice('Select and copy the displayed command.', true) }
}

try {
  if (publicView) {
    draft.invoice = query.get('invoice')
    document.querySelector('.role-controls').hidden = true
    $('lookup-form').hidden = true
    $('payment-release-note').textContent = 'Public invoice · No wallet needed.'
  } else {
    restorePreviewStorage(localStorage, key, deployment.version, record=>Boolean(record?.action))
    draft = { ...blank, ...saved() }
    if (!draft.action && query.has('invoice')) {
      draft.invoice = query.get('invoice')
      draft.room = query.get('room') || ''
      draft.role = roles.includes(query.get('role')) ? query.get('role') : 'funder'
    }
    if (!draft.action && !query.has('invoice') && roles.includes(query.get('role'))) draft.role=query.get('role')
    if(!draft.action && query.has('treasury')) { try { const treasury=address(query.get('treasury'));draft.role='vendor';draft.vendor={...draft.vendor,treasury,grantRoom:query.has('room')?recordId(query.get('room')):''} } catch(error) { notice(error.message) } }
    change(() => {})
  }
} catch (error) {
  ready = false
  notice(error.name==='PendingStorageConflict'?error.message:'Browser storage is unavailable. Enable it to save drafts and pending actions.')
}
render()
if (ready && draft.action?.hash) run(() => verify(draft.action.hash))
else if (ready && draft.action?.requestKey) $('recover-payment').click()
else if (ready && draft.invoice) run(inspect)
