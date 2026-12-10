import {test} from 'node:test';
import assert from 'node:assert/strict';
import {encode,Decoder,battery,limit} from '../experiments/connection-probe/protocol.mjs';
test('exact config frame',()=>assert.deepEqual([...encode(Uint8Array.of(10,2))],[72,80,43,1,2,10,2]));
test('fragmented and coalesced frames',()=>{const a=encode(Uint8Array.of(9,3,77)), b=encode(Uint8Array.of(37,232,3,0)); const d=new Decoder(); assert.deepEqual(d.push(a.slice(0,1)),[]);assert.deepEqual(d.push(Uint8Array.of(...a.slice(1),...b)),[Uint8Array.of(9,3,77),Uint8Array.of(37,232,3,0)]);});
test('large frame',()=>{const x=new Uint8Array(1000);x[0]=14;const f=encode(x);assert.deepEqual([...f.slice(0,6)],[72,80,43,2,232,3]);assert.deepEqual(new Decoder().push(f),[x]);});
test('reject malformed frames',()=>{assert.throws(()=>new Decoder().push(Uint8Array.of(0,0,0,0)));assert.throws(()=>new Decoder().push(Uint8Array.of(72,80,43,1,0)));assert.throws(()=>encode(new Uint8Array(0)));});
test('status and negotiated size validation',()=>{assert.equal(battery(Uint8Array.of(9,3,77)),77);assert.throws(()=>battery(Uint8Array.of(9,3,101)));assert.equal(limit(Uint8Array.of(37,232,3,0)),1000);assert.throws(()=>limit(Uint8Array.of(37,0,0)));});
