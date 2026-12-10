import {deployment} from './deployment.mjs'
import {address, recordId, roomBalance, realm, query, rpc} from './onyx-workspace.mjs'
import {readProgram, readRoom, readInvoice, readInt, readText} from './discovery.mjs'
const keyed = ['CreateProgram','AddRoom','FundRoom','IssueInvoice']
const batches=['AddRoomsBatch','FundRoomsBatch']
export function operationKind(action) { return action.kind || action.func.replace(/Once$/, '') }
export function keyedAction(action, enabled=deployment.requestKeys, uuid=()=>crypto.randomUUID()) {
  if (!enabled || !keyed.includes(action.func)&&!batches.includes(action.func)) return action
  const requestKey=uuid()
  if(!/^[A-Za-z0-9_-]{16,64}$/.test(requestKey))throw Error('Invalid request key.')
  return {...action,kind:action.func,func:batches.includes(action.func)?action.func:action.func+'Once',requestKey,args:[...action.args,requestKey]}
}
export async function recoverAction(action) {
  if(!action.requestKey||!deployment.requestKeys)throw Error('This deployment does not support request-key recovery.')
  if(!/^[A-Za-z0-9_-]{16,64}$/.test(action.requestKey)||action.args.at(-1)!==action.requestKey)throw Error('Invalid saved request key.')
  const kind=operationKind(action), signer=JSON.stringify(address(action.owner)), key=JSON.stringify(action.requestKey)
  const args=action.args.slice(0,-1)
  if(kind==='IssueInvoice'){
    const expression=deployment.vendor+'.ReadIssueRequest('+signer+','+key+')'
    const url=rpc+'/abci_query?'+new URLSearchParams({path:'"vm/qeval_json"',data:JSON.stringify(btoa(expression))})
    const response=(await query(url)).response.ResponseBase
    if(response.Error!==null)throw Error('Cannot read invoice request key.')
    const value=JSON.parse(atob(response.Data)).results?.[0]
    if(!value)throw Error('Unexpected invoice key response.')
    const id=value.N?new DataView(Uint8Array.from(atob(value.N),c=>c.charCodeAt(0)).buffer).getBigInt64(0,true).toString():'0'
    if(id==='0')return null
    const invoice=await readInvoice(recordId(id))
    if(invoice.issuer!==action.owner||invoice.room!==args[0]||invoice.amount!==args[1]||invoice.reference!==args[2])throw Error('Committed invoice does not match reviewed terms.')
    return {id, recovered:true}
  }
  const committed=await readInt(realm,'OperationResultID',[signer,key])
  if(committed==='0')return null
  const [opKind,amount,treasury,payload]=await Promise.all([
    readText(realm,'ReadOperation',[signer,key],'.Kind'),
    readInt(realm,'ReadOperation',[signer,key],'.Amount'),
    readText(realm,'ReadOperation',[signer,key],'.Treasury'),
    readText(realm,'ReadOperation',[signer,key],'.Payload'),
  ])
  const op={kind:opKind,id:committed,amount,treasury,payload}
  if(!op.kind||op.id!==committed)throw Error('Operation lookup returned inconsistent records.')
  if(op.kind!==kind)throw Error('Committed operation kind differs from the reviewed action.')
  if(kind==='CreateProgram'){
    const program=await readProgram(op.id)
    if(op.payload!==args.join('\0')||program.name!==args[0]||program.template!==args[1])throw Error('Committed program differs from the reviewed terms.')
    return {id:op.id,recovered:true}
  }
  if(kind==='AddRoom'){
    const room=await readRoom(op.id)
    if(op.payload!==args.join('\0')||room.programId!==args[0]||room.name!==args[1]||room.team!==args[2]||room.allocated!==args[4]||room.treasury!==op.treasury)throw Error('Committed room differs from reviewed terms.')
    return {id:op.id,treasury:address(op.treasury),recovered:true}
  }
  if(kind==='FundRoom'){
    if(op.id!==args[0]||op.amount+'ugnot'!==action.send)throw Error('Committed deposit differs from reviewed terms.')
    return {id:(await roomBalance(op.id)).funded,recovered:true}
  }
  if(kind==='AddRoomsBatch'){
    if(op.payload!==args[0]+':'+args[1])throw Error('Committed batch differs from reviewed terms.')
    const count=args[1].split('\n').length
    if(count<1||count>3||BigInt(op.amount)!==BigInt(count))throw Error('Unexpected batch count.')
    const rooms=await Promise.all(Array.from({length:count},(_,i)=>readRoom((BigInt(op.id)+BigInt(i)).toString())))
    return {id:op.id,rooms,recovered:true}
  }
  if(kind==='FundRoomsBatch'){
    if(op.payload!==args[0]||op.amount+'ugnot'!==action.send)throw Error('Committed funding batch differs from reviewed terms.')
    const rooms=await Promise.all(args[0].split(',').map(async pair=>{const id=recordId(pair.split(':')[0]);return {id,...await roomBalance(id)}}))
    return {id:op.amount,rooms,recovered:true}
  }
  throw Error('Unsupported request key operation.')
}
