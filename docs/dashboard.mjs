import {mountRoleWorkspace} from './role-workspace.mjs'
import {managerInvoiceURL,vendorInvoiceURL} from './handoff.mjs'
import {readSettlement} from './onyx-payments.mjs'
import {deployment} from './deployment.mjs'
import {address, gnot, recordId, walletAccount, ledgerWeb, roomBalance} from './onyx-workspace.mjs'
import {readProgram, readProgramRoomID, readRoom, readInvoice, scanRange, indexedRange, totals, csvCell} from './discovery.mjs'
const $=id=>document.getElementById(id)
const form=$('filter'), invoiceForm=$('invoice-filter')
const params=new URLSearchParams(location.search)
let busy=false, selected=[], roomSet=[], records=[], invoiceRecords=[], displayedProgram=null, displayedRooms=[], viewWalletAddress=''
const message=text=>{$('notice').textContent=text?.startsWith('Onyx network unavailable or stale.')?'Onyx network unavailable. Your records are unchanged. Try again using the same program ID or search.':text}
const el=(tag,text,className)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(className)n.className=className;return n}
function link(text,href,primary=false){const a=el('a',text,'button '+(primary?'button-primary':'button-outline'));a.href=href;return a}
function info(rows){const dl=el('dl');for(const [name,value] of rows){const div=el('div');div.append(el('dt',name),el('dd',value));dl.append(div)}return dl}
function card(title,subtitle){const article=el('article',null,'record-card');article.append(el('h3',title),el('p',subtitle,'muted'));return article}
const amount=value=>gnot(value)+' GNOT'
function actions(...nodes){const div=el('div',null,'panel-actions');div.append(...nodes);return div}
function roomCard(room){const article=card(room.name+' · #'+room.id,room.team+' · Program #'+room.programId)
article.append(info([['Allocated',amount(room.allocated)],['Funded',amount(room.funded)],['Spent',amount(room.spent)],['Available',room.available==null?'Read unavailable':amount(room.available)],['Manager',room.manager],['Treasury',room.treasury]]))
if(BigInt(room.untracked||0)>0n||BigInt(room.shortfall||0)>0n)article.append(el('p','Reconciliation alert: untracked '+amount(room.untracked||0)+', shortfall '+amount(room.shortfall||0),'notice'))
const links=[link('Room ledger',ledgerWeb+':room/'+room.id)]
if (deployment.signingEnabled!==false && !deployment.walletQA && displayedProgram?.owner===viewWalletAddress) {
 links.push(link('Room governance','./governance.html?room='+encodeURIComponent(room.id)+'&as=owner'),link('Invoice this room',vendorInvoiceURL(room.id,room.treasury)))
}
article.append(actions(...links))
return article}
function programCard(program){const article=card(program.name+' · #'+program.id,program.template+' · '+program.roomCount+' rooms')
article.append(info([['Owner',program.owner],['Program ID',program.id]]))
const open=el('button','Open program','button button-primary');open.onclick=()=>run(()=>openProgram(program.id));article.append(actions(open,link('Public ledger',ledgerWeb+':program/'+program.id)));return article}
function invoiceCard(invoice){const article=card('Invoice #'+invoice.id+' · '+invoice.reference,amount(invoice.amount))
article.append(el('span',invoice.state,'badge '+invoice.state),info([['Vendor',invoice.recipient],['Room treasury',invoice.room]]))
const room=roomSet.find(r=>r.treasury===invoice.room)
const canReview=invoice.state==='open' && room && room.manager===viewWalletAddress && deployment.signingEnabled!==false
const target=canReview ? managerInvoiceURL(invoice.id,room.id) : './payments.html?invoice='+encodeURIComponent(invoice.id)
article.append(actions(link(canReview?'Review invoice':'View invoice',target,true),link(invoice.state==='paid'?'Public receipt':'Public invoice',ledgerWeb+':'+(invoice.state==='paid'?'receipt':'invoice')+'/'+invoice.id)))
return article}
async function run(work){if(busy)return;busy=true;document.querySelectorAll('form button,#connect').forEach(n=>n.disabled=true);try{await work()}catch(e){message(e.message||'Lookup failed.')}finally{busy=false;document.querySelectorAll('form button,#connect').forEach(n=>n.disabled=false)}}
async function withBalance(room){try{return {...room,...await roomBalance(room.id)}}catch{return {...room,available:null}}}
function showRooms(rooms){
 roomSet=rooms;$('inbox-section').hidden=!rooms.length;$('invoices').replaceChildren();invoiceRecords=[];loadedInvoices=[];$('export-inbox').disabled=true
 $('inbox-room-label').hidden=!deployment.indexedDiscovery
 $('invoice-position-label').textContent=deployment.indexedDiscovery?'First invoice position':'First invoice ID'
 invoiceForm.elements.room.replaceChildren(...rooms.map(r=>new Option(r.name+' · #'+r.id,r.treasury)))
 invoiceForm.elements.start.value='1'
 $('inbox-summary').textContent=deployment.indexedDiscovery?'Select a room to view its invoices.':'Find invoices addressed to these room treasuries within the selected ID range.'
}
function renderProgramActions(){
 const mine=displayedProgram && displayedProgram.owner===viewWalletAddress && deployment.signingEnabled!==false && !deployment.walletQA
 $('manage-program').hidden=!mine
 $('program-governance-link').hidden=!mine
 if(mine){
  $('manage-program').href='./setup.html?program='+encodeURIComponent(displayedProgram.id)
  $('program-governance-link').href='./governance.html?program='+encodeURIComponent(displayedProgram.id)+'&as=owner'
 }
 $('program-rooms').replaceChildren(...displayedRooms.map(roomCard))
}
async function openRoom(id){
 $('program-view').hidden=true
 showRooms([])
 message('Reading room from Onyx…')
 const room=await readRoom(recordId(id)).then(withBalance)
 const program=await readProgram(room.programId)
 displayedProgram=program;displayedRooms=[room]
 $('program-view').hidden=false
 $('program-title').textContent=room.name+' · #'+room.id
 $('program-owner').textContent=program.name
 $('native-program').href=ledgerWeb+':room/'+room.id
 $('native-program').textContent='Public room ledger'
 $('metrics').replaceChildren()
 $('program-note').textContent=''
 $('campus-invoice').hidden=true
 renderProgramActions()
 showRooms([room])
 $('inbox-title').textContent='Invoices for '+room.name
 await invoices()
 $('program-view').scrollIntoView({block:'start'})
}
async function openProgram(id){$('program-lookup').elements.program.value=String(id);$('program-view').hidden=true;showRooms([]);message('Reading program and rooms from Onyx…');const p=await readProgram(recordId(id));const count=BigInt(p.roomCount);const limit=Number(count>50n?50n:count);const rooms=[];let failed=0
for(let i=1;i<=limit;i+=5){const batch=await Promise.allSettled(Array.from({length:Math.min(5,limit-i+1)},(_,j)=>readProgramRoomID(p.id,String(i+j)).then(readRoom).then(withBalance)));for(const r of batch){if(r.status==='fulfilled')rooms.push(r.value);else failed++}}
displayedProgram=p;displayedRooms=rooms
$('program-view').hidden=false;$('campus-invoice').hidden=!(deployment.chainId==='onyx-1' && p.id===$('campus-invoice').dataset.program && params.get('case')==='campus');$('program-title').textContent=p.name+' · #'+p.id;$('program-owner').textContent=p.owner;$('manage-program').href='./setup.html?program='+encodeURIComponent(p.id);$('native-program').href=ledgerWeb+':program/'+p.id;$('native-program').textContent='Public ledger';$('inbox-title').textContent='Room invoices'
const values=totals(rooms);$('metrics').replaceChildren(...Object.entries(values).map(([name,value])=>{const div=el('div',null,'metric');div.append(el('p',name[0].toUpperCase()+name.slice(1)),el('strong',(failed>0||count>BigInt(limit)||(name==='available'&&rooms.some(r=>r.available==null)))?'Unavailable':gnot(value)),el('p','test GNOT'));return div}))
const incomplete=failed>0||count>BigInt(limit)||rooms.some(r=>r.available==null);$('program-note').textContent=incomplete?'Incomplete records: '+rooms.length+' of '+count+' rooms loaded; incomplete totals are withheld. Consult the native ledger for complete records.':'Totals include all '+count+' rooms in this program.'
renderProgramActions();showRooms(rooms);message(incomplete?'Program read incomplete; some totals cannot be verified.':'Program loaded from Onyx.');$('program-view').scrollIntoView({block:'start'})
}
async function find(){const role=form.elements.role.value;const owner=form.elements.owner.value.trim();const who=owner?address(owner):'';if(role!=='public'&&!who)throw new Error('Enter a wallet address or choose Public observer.')
const start=recordId(form.elements.start.value);const count=Number(form.elements.count.value);message('Reading the selected ID range from Onyx…');$('program-view').hidden=true;showRooms([])
displayedProgram=null;displayedRooms=[];$('results-section').hidden=false;records=[];selected=[];$('results').replaceChildren();$('export').disabled=true;$('results-summary').textContent='Checking the selected records...';
const reader=role==='manager'?readRoom:role==='vendor'?readInvoice:readProgram
const scan=deployment.indexedDiscovery&&role!=='public'?await indexedRange(role,who,start,count):await scanRange(reader,start,count);selected=scan.records.filter(r=>role==='public'||(role==='manager'?r.manager===who:role==='vendor'?r.issuer===who:r.owner===who))
if(role==='manager'){selected=await Promise.all(selected.map(withBalance));showRooms(selected)}
records=selected;$('results-title').textContent=role==='manager'?'Assigned grant rooms':role==='vendor'?'Issued invoices':'Grant programs';$('results-summary').textContent=selected.length+' matching records · '+(scan.indexed?'Index positions ':'IDs ')+scan.first+'–'+scan.last+' · '+scan.unavailable.length+' unavailable reads. '+(scan.indexed?'Index contains historical memberships; results are checked against current roles.':'This is not a complete history.')
$('results').replaceChildren(...selected.map(role==='manager'?roomCard:role==='vendor'?invoiceCard:programCard));if(!selected.length)$('results').append(el('p',scan.unavailable.length?'No records verified; some reads were unavailable. This is not proof of an empty result.':'No matching records in this lookup. Try another range or a known program ID.','empty-state'));$('export').disabled=!selected.length;message(scan.unavailable.length?'Lookup incomplete: some records could not be verified.':'')
}
let loadedInvoices=[]
function renderInvoicePage(){
 const state=invoiceForm.elements.state.value
 const search=invoiceForm.elements.search.value.trim().toLowerCase()
 invoiceRecords=loadedInvoices.filter(i=>(!state||i.state===state)&&(!search||[i.reference,i.issuer,i.recipient,i.id].some(v=>String(v).toLowerCase().includes(search))))
 $('invoices').replaceChildren(...invoiceRecords.map(invoiceCard))
 if(!invoiceRecords.length)$('invoices').append(el('p','No matching invoices among verified records in this loaded page. Check the lookup completeness.','empty-state'))
 $('export-inbox').disabled=!invoiceRecords.length
}
async function invoices(){
 if(!roomSet.length)return
 message('Reading invoices from Onyx…')
 const start=recordId(invoiceForm.elements.start.value)
 const selectedTreasury=invoiceForm.elements.room.value
 const addresses=new Set(roomSet.map(r=>r.treasury))
 loadedInvoices=[];invoiceRecords=[];$('invoices').replaceChildren();$('export-inbox').disabled=true;$('inbox-summary').textContent='Checking invoices...';
 const scan=deployment.indexedDiscovery?await indexedRange('room',selectedTreasury,start,20):await scanRange(readInvoice,start,20)
 const matching=scan.records.filter(i=>addresses.has(i.room)&&(!deployment.indexedDiscovery||i.room===selectedTreasury))
 loadedInvoices=[]
 for(let i=0;i<matching.length;i+=5){
  loadedInvoices.push(...await Promise.all(matching.slice(i,i+5).map(async invoice=>{
   if(invoice.state!=='paid')return {...invoice,settlementHeight:'',receiptStatus:'Not paid'}
   try{const receipt=await readSettlement(invoice.id);if(receipt.room!==invoice.room||receipt.recipient!==invoice.recipient||receipt.amount!==invoice.amount||receipt.denom!==invoice.denom)throw Error('Receipt terms mismatch');return {...invoice,settlementHeight:receipt.height,receiptStatus:'Matched committed receipt'}}
   catch{return {...invoice,settlementHeight:'',receiptStatus:'Receipt read unavailable'}}
  })))
 }
 renderInvoicePage()
 $('inbox-summary').textContent=deployment.indexedDiscovery?matching.length+' invoices in this page · '+scan.total+' indexed invoices for this room · '+scan.unavailable.length+' unavailable reads. Filters apply only to the loaded page.':matching.length+' matching invoices · IDs '+scan.first+'–'+scan.last+' · '+scan.unavailable.length+' unavailable reads. Results are bounded, not complete.'
 message(scan.unavailable.length?'Invoice lookup incomplete: unavailable reads do not mean no invoices exist.':'Invoice lookup finished.')
}
invoiceForm.elements.state.onchange=renderInvoicePage
invoiceForm.elements.search.oninput=renderInvoicePage
invoiceForm.elements.room.onchange=()=>{invoiceForm.elements.start.value='1';run(invoices)}
function download(data,name){if(!data.length)return;const keys=[...new Set(data.flatMap(x=>Object.keys(x)))];const csv=[keys.map(csvCell).join(','),...data.map(x=>keys.map(k=>csvCell(x[k])).join(','))].join('\r\n');const blob=new Blob([csv],{type:'text/csv;charset=utf-8'});const url=URL.createObjectURL(blob);const a=el('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
form.onsubmit=e=>{e.preventDefault();run(find)};$('next').onclick=()=>{form.elements.start.value=String(BigInt(recordId(form.elements.start.value))+BigInt(form.elements.count.value));run(find)}
$('program-lookup').onsubmit=e=>{e.preventDefault();run(()=>openProgram(e.currentTarget.elements.program.value))}
invoiceForm.onsubmit=e=>{e.preventDefault();run(invoices)};$('next-invoices').onclick=()=>{invoiceForm.elements.start.value=String(BigInt(recordId(invoiceForm.elements.start.value))+20n);run(invoices)}
$('connect').onclick=()=>run(async()=>{form.elements.owner.value=await walletAccount();message('');$('connect').hidden=true})
let activeWalletAddress='';function syncWalletAction(){ $('connect').hidden=!activeWalletAddress||form.elements.owner.value.trim()===activeWalletAddress }
window.addEventListener('grant-wallet-state',e=>{
 const account=e.detail
 const previous=activeWalletAddress
 activeWalletAddress=account.state==='connected'?account.address:''
 if(!form.elements.owner.value||form.elements.owner.value===previous)form.elements.owner.value=activeWalletAddress
 syncWalletAction()
 if(previous!==activeWalletAddress){
  viewWalletAddress=activeWalletAddress
  renderProgramActions()
  if(loadedInvoices.length)renderInvoicePage()
 }
})
form.elements.owner.addEventListener('input',syncWalletAction)
$('export').onclick=()=>download(records,'grant-rooms-records.csv');$('export-inbox').onclick=()=>download(invoiceRecords,'grant-rooms-invoices.csv')
mountRoleWorkspace({publicRecord:params.has('program') || params.has('room')})
if(params.has('room'))run(()=>openRoom(params.get('room')))
else if(params.has('program'))run(()=>openProgram(params.get('program')))
