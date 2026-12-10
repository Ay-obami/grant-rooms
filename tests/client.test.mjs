import test from 'node:test'
import assert from 'node:assert/strict'
import {address, micro, gnot, recordId, label, txHash, cliCommand} from '../docs/onyx-workspace.mjs'
import {totals, csvCell, scanRange, amountInput} from '../docs/discovery.mjs'
const good='g1cjsgyp3wek577hftrt7fnn82srq0rehqhahvjc'
test('exact integer conversion and limits',()=>{
 assert.equal(micro('0.000001'),'1')
 assert.equal(micro('9223372036854.775807'),'9223372036854775807')
 for(const value of ['0','-1','1e3','1.0000001','9223372036854.775808'])assert.throws(()=>micro(value))
 assert.equal(gnot('9007199254740993'),'9,007,199,254.740993')
 assert.equal(amountInput('5000000000'),'5000')
})
test('address checksum and record validation',()=>{
 assert.equal(address(good),good)
 assert.throws(()=>address(good.slice(0,-1)+'p'))
 for(const value of ['0','1e3','-1','9223372036854775808'])assert.throws(()=>recordId(value))
 assert.equal(recordId('9223372036854775807'),'9223372036854775807')
 assert.throws(()=>label('x\ny','test'))
})
test('safe CSV export and financial totals',()=>{
 assert.equal(csvCell('=SUM(A1:A2)'),'"\'=SUM(A1:A2)"')
 assert.equal(csvCell('a"b'),'"a""b"')
 assert.equal(totals([{allocated:'9007199254740993',available:'3'},{allocated:'1',available:'2'}]).allocated,'9007199254740994')
 assert.equal(totals([{available:null}]).available,'0')
})
test('bounded lookup reports failures without inventing missing records',async()=>{
 const r=await scanRange(async id=>{if(id==='2')throw Error('unavailable');return {id}},'1',3)
 assert.deepEqual(r.records,[{id:'1'},{id:'3'}]);assert.deepEqual(r.unavailable,['2'])
 await assert.rejects(()=>scanRange(async()=>{},'1',51))
})
test('transaction hashes and shell quoting',()=>{
 const h=txHash('ab'.repeat(32));assert.equal(h.length,44)
 assert.equal(txHash(h),h);assert.throws(()=>txHash('bad'))
 assert.ok(cliCommand({func:'CreateProgram',owner:good,send:'',args:["a'b","campus"]}).includes("'a'\\''b'"))
})

test('request keys bind original reviewed arguments and batch operations',async()=>{
 const {keyedAction,operationKind}=await import('../docs/requests.mjs')
 const action={func:'CreateProgram',args:['A','custom'],owner:good,send:''}
 const fixed=()=> 'request-test-key-0001'
 const keyed=keyedAction(action,true,fixed)
 assert.equal(keyed.func,'CreateProgramOnce')
 assert.equal(operationKind(keyed),'CreateProgram')
 assert.deepEqual(keyed.args,['A','custom','request-test-key-0001'])
 assert.deepEqual(action.args,['A','custom'])
 assert.equal(keyedAction(action,false,fixed),action)
 const batch=keyedAction({...action,func:'FundRoomsBatch',args:['1:10,2:20']},true,fixed)
 assert.equal(batch.func,'FundRoomsBatch')
 assert.equal(batch.args.at(-1),fixed())
 assert.throws(()=>keyedAction(action,true,()=> 'bad'))
})
