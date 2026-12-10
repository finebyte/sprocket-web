import {test} from 'node:test';import assert from 'node:assert/strict';import {readyCheck,reserveAttempt,sessionSupported} from '../experiments/live-print/guard.mjs';
const good={battery:94,status:1,progress:0,job:0,queue:1,jobs:0};
test('known ready tuple',()=>assert.doesNotThrow(()=>readyCheck(good)));
for(const [key,value] of Object.entries({battery:29,status:3,progress:1,job:1,queue:0,jobs:2}))test('reject '+key,()=>assert.throws(()=>readyCheck({...good,[key]:value})));
test('persistent one-shot lock',()=>{let v=null;const s={getItem:()=>v,setItem:(k,x)=>{v=x}};reserveAttempt(s,'key');assert.throws(()=>reserveAttempt(s,'key'));});
test('fail closed if storage unavailable',()=>assert.throws(()=>reserveAttempt({getItem:()=>null,setItem:()=>{}},'key')));

test('observed session variant only',()=>{assert.equal(sessionSupported(1000,0x21),true);for(const [limit,field] of [[1000,0],[999,0x21],[1000,0x22]])assert.equal(sessionSupported(limit,field),false);});
