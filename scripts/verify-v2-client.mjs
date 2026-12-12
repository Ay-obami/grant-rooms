// Run only against the disposable node created by smoke-local.sh.
// The manifest and the fixture are copied into a temporary directory.
import assert from 'node:assert/strict'
import {readFile,writeFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
const [dir,fixtureFile]=process.argv.slice(2)
const f=JSON.parse(await readFile(fixtureFile,'utf8'))
if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(f.rpc))throw Error('Local RPC only.')
const imp=async name=>import(pathToFileURL(dir+'/'+name).href)
const {keyedAction,recoverAction}=await imp('requests.mjs')
const {indexedRange,readProgram,readRoom,readInvoice}=await imp('discovery.mjs')
const {roomBalance}=await imp('onyx-workspace.mjs')
const {readSettlement}=await imp('onyx-payments.mjs')
const action=(func,args,key,send='')=>keyedAction({func,args,owner:f.owner,send},true,()=>key)
const program=action('CreateProgram',['Recovery program','custom'],'request-program-0001')
assert.equal((await recoverAction(program)).id,f.program)
assert.equal(await recoverAction(action('CreateProgram',['Never submitted','custom'],'not-submitted-0001')),null)
await assert.rejects(()=>recoverAction({...program,args:['Different program','custom',program.requestKey]}),/differs/)
const room=action('AddRoom',[f.program,'Recovery','Team',f.blue,'500000'],'request-room-000001')
assert.equal((await recoverAction(room)).id,f.room)
await assert.rejects(()=>recoverAction({...room,args:[...room.args.slice(0,3),f.red,...room.args.slice(4)]}),/differs/)
const deposit=action('FundRoom',[f.room],'request-fund-000001','100000ugnot')
assert.equal((await recoverAction(deposit)).id,'100000')
await assert.rejects(()=>recoverAction({...deposit,send:'100001ugnot'}),/differs/)
const invoice=action('IssueInvoice',[f.redTreasury,'10000','REQUEST-01'],'request-invoice-0001')
assert.equal((await recoverAction(invoice)).id,f.invoice)
await assert.rejects(()=>recoverAction({...invoice,args:[f.redTreasury,'10001','REQUEST-01',invoice.requestKey]}),/does not match/)
const rows='Batch A|Team|'+f.blue+'|200000\nBatch B|Team|'+f.red+'|300000'
const add=action('AddRoomsBatch',[f.program,rows],'batch-add-success-001')
const batch=(await recoverAction(add)).rooms
assert.deepEqual(batch.map(r=>r.id),[f.batchFirst,f.batchLast])
const fund=action('FundRoomsBatch',[f.batchFirst+':100000,'+f.batchLast+':200000'],'batch-fund-success-001','300000ugnot')
assert.deepEqual((await recoverAction(fund)).rooms.map(r=>r.funded),['100000','200000'])
const programs=await indexedRange('funder',f.owner,'1',20)
assert.ok(programs.records.some(r=>r.id===f.program))
const manager=await indexedRange('manager',f.blue,'1',20)
assert.ok(manager.records.some(r=>r.id===f.room))
const vendor=await indexedRange('vendor',f.owner,'1',20)
assert.ok(vendor.records.some(r=>r.id===f.invoice))
const inbox=await indexedRange('room',f.redTreasury,'1',20)
assert.ok(inbox.records.some(r=>r.id===f.invoice))
assert.ok(inbox.records.every(r=>r.room===f.redTreasury))
const receipt=await readSettlement('4')
assert.equal(receipt.id,'4')
const balance=await roomBalance(f.batchFirst)
assert.equal(balance.native,'100000')
console.log('PASS: V2 client decoded real local-chain operations, recovered all six actions without hashes, rejected changed terms and read owner/manager/vendor/room indexes.')
// Seed browser tests with real committed operations (no fake transaction claims).
const workspace={programName:'Recovery program',template:'custom',owner:f.owner,programId:'',programHash:'',rooms:[],used:[],pending:{...program,title:'Create program',hash:''}}
const payment={role:'vendor',invoice:'',room:'',vendor:{issuer:f.owner,treasury:f.redTreasury,grantRoom:'2',amount:'0.01',reference:'REQUEST-01'},action:{...invoice,pkg:f.vendor,title:'Issue invoice · REQUEST-01',hash:''},last:null,used:[]}
await writeFile(dir+'/v2-test-fixture.json',JSON.stringify({...f,workspace,payment}))
