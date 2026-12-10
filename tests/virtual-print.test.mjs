import {test} from 'node:test';
import assert from 'node:assert/strict';
import {fragment,assemble,startMessage,simulatePrint} from '../experiments/dry-run/virtual.mjs';
function fixture(n){const b=Uint8Array.from({length:n},(_,i)=>(i*73)&255);b.set([255,216]);b.set([255,217],n-2);return b;}
function eq(a,b){return a.length===b.length&&a.every((v,i)=>v===b[i]);}
test('golden handshake',()=>assert.deepEqual([...fragment(Uint8Array.of(10,1,0))[0]],[129,10,1,0]));
test('golden LE size',()=>assert.deepEqual([...startMessage(146002)],[12,1,82,58,2,0]));
test('fragment reassembly',()=>{const b=fixture(1000),f=fragment(b,244);assert.equal(f.length,5);assert.equal(f.at(-1)[0],133);assert.ok(eq(assemble(f),b));});
test('invalid sequence',()=>assert.throws(()=>assemble([Uint8Array.of(2,8),Uint8Array.of(130,9)])));
for(const cap of [20,64,244])for(const n of [4,243,1000,146002])test('round trip '+cap+'/'+n,async()=>{const b=fixture(n),r=await simulatePrint(b,{cap});assert.equal(r.outcome,'simulated transfer complete');assert.ok(eq(r.bytes,b));assert.equal(r.started,1);});
test('virtual multi-frame',async()=>{const b=fixture(4096),r=await simulatePrint(b,{cap:244,chunk:998});assert.ok(r.completed&&eq(r.bytes,b));});
for(const fault of ['startLost','beforeWrite','afterWrite','finalLost','offset','total','status','handle','earlyComplete'])test('no replay '+fault,async()=>{const r=await simulatePrint(fixture(1500),{fault});assert.equal(r.outcome,'stopped; no retry');assert.equal(r.started,1);assert.equal(r.completed,fault==='finalLost');});
