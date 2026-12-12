import {deployment} from './deployment.mjs'
import {prepareSigning,assertSigningEnabled} from './onyx-workspace.mjs'
import {address, recordId, micro, walletAccount, signOnyx, cliCommand, txHash, verifyAction} from './onyx-workspace.mjs'
import {readRoom, readProgram} from './discovery.mjs'
const $=id=>document.getElementById(id)
const form=$('action-form')
const operations={
 FreezeRoom:['room','','Immediately pause funding and spending.'],
 UnfreezeRoom:['room','','Resume a room after outstanding requests are resolved.'],
 ProposeManager:['room','address','Freeze the room and nominate a successor.'],
 CancelManagerProposal:['room','','Cancel a pending nomination; the room remains frozen.'],
 AcceptManager:['room','','The nominated manager accepts; the owner must unfreeze.'],
 SetApprovalThreshold:['room','amount','Invoices at or above this amount require owner approval. Zero disables the threshold.'],
 ApproveInvoice:['room','invoice','Approve this exact open invoice for the current manager.'],
 RevokeInvoiceApproval:['room','invoice','Revoke the invoice approval.'],
 RequestRoomClose:['room','','Freeze the room and start the 100-block closure notice.'],
 ApproveRoomClose:['room','','The current manager consents to closure.'],
 CancelRoomClose:['room','','Cancel closure; the room remains frozen.'],
 CloseRoom:['room','','Return native GNOT to the owner; manager consent or 100-block notice is required.'],
 SweepClosedRoom:['room','','Return later native GNOT deposits to the current owner.'],
 ProposeProgramOwner:['program','address','Nominate a successor program owner.'],
 CancelProgramOwnerProposal:['program','','Cancel the owner nomination.'],
 AcceptProgramOwner:['program','','The nominated owner accepts ownership.'],
}
const key='grant-rooms/governance/'+deployment.version
let pending=null,reviewed=null,busy=false
const notice=s=>{$('notice').textContent=s}
function render(){ $('control-panel').hidden=!deployment.lifecycle||!!pending||Boolean(deployment.walletQA);$('pending-panel').hidden=!pending||!deployment.lifecycle;$('connect').hidden=!deployment.lifecycle||Boolean(deployment.walletQA)||deployment.signingEnabled===false
 for(const b of document.querySelectorAll('button'))b.disabled=busy
 if(pending){$('pending-title').textContent=pending.func+' · '+pending.args.join(' · ');$('command').textContent=cliCommand(pending);$('hash').value=pending.hash||''}
}
function save(value){localStorage.setItem(key,JSON.stringify(value));pending=value;render()}
async function run(fn){if(busy||!deployment.lifecycle)return;busy=true;render();try{await fn()}catch(e){notice(e.message||'Action failed.')}finally{busy=false;render()}}
function fields(){const spec=operations[form.elements.operation.value];$('extra-label').hidden=!spec[1];form.elements.extra.value='';form.elements.extra.required=!!spec[1];$('operation-help').textContent=spec[2]}
for(const op of Object.keys(operations))form.elements.operation.add(new Option(op.replace(/([a-z])([A-Z])/g,'$1 $2'),op))
form.elements.operation.onchange=fields;fields()
const roomID=new URLSearchParams(location.search).get('room');if(roomID)form.elements.id.value=roomID
$('release-status').textContent=deployment.walletQA?'Governance controls are not available for signing in this wallet preview.':deployment.lifecycle?(deployment.signingEnabled===false?'Review only. Signing is unavailable in this preview.':'Changes require approval from the authorized wallet.'):'Governance is unavailable in this deployment.'
if(deployment.lifecycle){
 try{pending=JSON.parse(localStorage.getItem(key)||'null')}catch{notice('Local storage is unavailable.')}
}
render()
$('connect').onclick=()=>run(async()=>{if(!window.adena)throw Error('Adena unavailable.');const result=await window.adena.AddEstablish('Grant Rooms');if(result?.code!==0)throw Error(result?.message||'Connection rejected.');form.elements.signer.value=await walletAccount();notice('Wallet connected.')})
form.onsubmit=e=>{e.preventDefault();run(async()=>{
 const func=form.elements.operation.value,[kind,extra,description]=operations[func],id=recordId(form.elements.id.value),signer=address(form.elements.signer.value.trim())
 const record=kind==='room'?await readRoom(id):await readProgram(id)
 const program=kind==='room'?await readProgram(record.programId):record
 const managerOps=['AcceptManager','ApproveRoomClose']
 const nominatedOps=['AcceptProgramOwner','AcceptManager']
 if(!nominatedOps.includes(func)&&signer!==(managerOps.includes(func)?record.manager:program.owner))throw Error('Signer does not match the current authorized role.')
 const args=[id]
 if(extra==='address')args.push(address(form.elements.extra.value.trim()))
 if(extra==='invoice')args.push(recordId(form.elements.extra.value))
 if(extra==='amount')args.push(form.elements.extra.value.trim()==='0'?'0':micro(form.elements.extra.value))
 reviewed={func,args,owner:signer,send:'',pkg:deployment.realm,hash:''}
 $('review-terms').textContent=description+' '+record.name+' · #'+id+' · '+args.join(', ')+' · signer '+signer+' · '+deployment.chainId
 $('review').showModal()
})}
$('cancel').onclick=()=>$('review').close()
$('cli').onclick=()=>run(async()=>{$('review').close();assertSigningEnabled();save(reviewed);notice('Review the command and verify its hash after signing.')})
async function verify(hash){const result=await verifyAction(hash,pending);save(null);notice(result.failed?'Onyx included and rejected the action; fees may apply.':'Confirmed on Onyx. Inspect the public ledger for committed state.')}
$('sign').onclick=()=>run(async()=>{$('review').close();if(await walletAccount()!==reviewed.owner)throw Error('Switch to the reviewed signer.');await prepareSigning();save(reviewed);const result=await signOnyx(reviewed);if(result?.data?.hash){const hash=txHash(result.data.hash);save({...pending,hash});await verify(hash)}else if(result?.code===4000){save(null);notice('Signing canceled.')}else notice('No hash returned. Check wallet activity before retrying.')})
$('verify').onclick=()=>run(async()=>{const hash=txHash($('hash').value);save({...pending,hash});await verify(hash)})
$('clear').onclick=()=>run(async()=>{if(confirm('Check chain and wallet activity before clearing. Never blindly resubmit.'))save(null)})
