import {test} from 'node:test';
import assert from 'node:assert/strict';
import {geometry,NEUTRAL,SCAN_PROFILE} from '../app/image.mjs';
import {KEY,UNKNOWN,ACCEPTED,begin,accepted,reconcile,getAttempt} from '../app/ledger.mjs';
import {withPrinter,openPrinter,isReady} from '../app/ble.mjs';
import {makeVirtualPrinter} from '../experiments/dry-run/virtual.mjs';
test('3mm border geometry is explicit and independent of fit',()=>{const g=geometry(640,1002);assert.equal(g.bx,38);assert.equal(g.by,39);assert.equal(g.iw,564);assert.equal(g.ih,924);assert.ok(g.scale*640<=g.iw&&g.scale*1002<=g.ih);});
test('fill and rotated fit',()=>{const g=geometry(1200,800,{mode:'fill',border:3,rotation:0});assert.ok(g.scale*1200>=g.iw&&g.scale*800>=g.ih);const r=geometry(1200,800,{mode:'fit',border:3,rotation:90});assert.ok(r.scale*800<=r.iw&&r.scale*1200<=r.ih);});
test('zero border neutral and provisional compensation',()=>{const g=geometry(640,1002,{border:0,cal:NEUTRAL});assert.equal(g.scale,1);assert.equal(g.sx,1);const c=geometry(640,1002,{cal:SCAN_PROFILE});assert.equal(c.sx,.96);assert.equal(c.sy,.97);assert.ok(c.dx<0&&c.dy<0);});
test('reject invalid calibration',()=>assert.throws(()=>geometry(640,1002,{cal:{sx:NaN,sy:100,dx:0,dy:0}})));
const storage=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
test('ledger survives reload and requires positive physical confirmation',()=>{const s=storage();begin(s);assert.equal(getAttempt(s),UNKNOWN);assert.throws(()=>begin(s));assert.throws(()=>reconcile(s,true,true));accepted(s);assert.equal(getAttempt(s),ACCEPTED);assert.throws(()=>reconcile(s,false,true));assert.throws(()=>reconcile(s,true,false));reconcile(s,true,true);assert.equal(getAttempt(s),null);begin(s);});
test('legacy accepted marker reconciles, unknown never does',()=>{const s=storage();s.setItem(KEY,ACCEPTED);reconcile(s,true,true);s.setItem(KEY,UNKNOWN);assert.throws(()=>reconcile(s,true,true));});
function fakePrinter({field=33,status=1,fault=''}={}){
 const d=new EventTarget(),rx=new EventTarget(),calls=[],peer=makeVirtualPrinter({fault});
 rx.startNotifications=async()=>{};
 const emit=b=>{rx.value=new DataView(b.buffer,b.byteOffset,b.byteLength);rx.dispatchEvent(new Event('characteristicvaluechanged'));};
 const tx={properties:{write:true},writeValueWithResponse:async f=>{
  const cmd=f[1];calls.push(cmd);
  if(cmd===12&&fault==='startRejected'){emit(Uint8Array.of(129,1,12,8));return;}
    if(cmd===12||cmd===14){const response=await peer.exchange([f]);emit(response[0]);return;}
  let body;
  if(cmd===10)body=[11,1,2,2,0];else if(cmd===36)body=[37,232,3,field];else if(cmd===44)body=[45];else if(cmd===8){const tag=f[2];body=[9,tag,...({3:[94],2:[status],4:[0],5:[0,0],7:[1]}[tag])];}else throw Error('unexpected command');
  emit(Uint8Array.of(129,...body));
 }};
 const service={getCharacteristic:async id=>id.endsWith('de55b3f9051e')?tx:rx};
 d.gatt={connected:false,connect:async()=>{d.gatt.connected=true;return {getPrimaryService:async()=>service}},disconnect:()=>{d.gatt.connected=false;d.dispatchEvent(new Event('gattserverdisconnected'));}};
 return {d,calls,peer};
}
const jpeg=Uint8Array.from({length:1000},(_,i)=>i===0?255:i===1?216:i===998?255:i===999?217:i&255);
test('read-only check never writes print commands',async()=>{const f=fakePrinter();await withPrinter(f.d,async p=>assert.ok(isReady(await p.inspect())));assert.ok(!f.calls.includes(12)&&!f.calls.includes(14));assert.equal(f.d.gatt.connected,false);});
test('fake BLE session uses proven shared sender and reserves before start',async()=>{const f=fakePrinter(),s=storage();await withPrinter(f.d,async p=>{const n=await p.print(jpeg,()=>{assert.ok(!f.calls.includes(12));begin(s);});assert.equal(n,jpeg.length);accepted(s);await assert.rejects(p.print(jpeg,()=>{}));});assert.deepEqual(f.peer.inspect().bytes,jpeg);assert.equal(f.peer.inspect().started,1);assert.equal(getAttempt(s),ACCEPTED);});
test('unsupported session or busy printer never reserves or starts',async()=>{for(const o of [{field:0},{status:2}]){const f=fakePrinter(o);await withPrinter(f.d,async p=>assert.rejects(p.print(jpeg,()=>{throw Error('unexpected reserve')})));assert.ok(!f.calls.includes(12));}});
test('lost final acknowledgement keeps unknown lock; no replay',async()=>{const f=fakePrinter({fault:'finalLost'}),s=storage();await withPrinter(f.d,async p=>assert.rejects(p.print(jpeg,()=>begin(s))));assert.equal(getAttempt(s),UNKNOWN);assert.equal(f.peer.inspect().started,1);assert.equal(f.peer.inspect().completed,true);assert.equal(f.d.gatt.connected,false);});

test('explicit print-start rejection keeps lock and sends no image data',async()=>{const f=fakePrinter({fault:'startRejected'}),s=storage(),log=[];await withPrinter(f.d,async p=>assert.rejects(p.print(jpeg,()=>begin(s)),e=>e.command===12&&e.code===8),x=>log.push(x));assert.equal(getAttempt(s),UNKNOWN);assert.equal(f.calls.filter(c=>c===12).length,1);assert.equal(f.calls.includes(14),false);assert.ok(log.some(x=>x.includes('JPEG 1000 bytes')));});

test('persistent connection permits multiple read-only operations and rejects concurrent or expired operations',async()=>{const f=fakePrinter();let lost=0,old;const session=await openPrinter(f.d,()=>{},()=>lost++);assert.equal(session.connected,true);await session.run(async p=>{old=p;assert.ok(isReady(await p.inspect()));await assert.rejects(session.run(async()=>{}));});await assert.rejects(old.inspect());await session.run(async p=>assert.ok(isReady(await p.inspect())));assert.equal(f.calls.filter(c=>c===10).length,1);assert.equal(f.calls.filter(c=>c===36).length,1);assert.ok(!f.calls.includes(12));f.d.gatt.disconnect();assert.equal(session.connected,false);assert.equal(lost,1);await assert.rejects(session.run(async()=>{}));session.close();assert.equal(lost,1);});
test('persistent session can inspect after successful transfer and disconnect explicitly',async()=>{const f=fakePrinter();let lost=0;const session=await openPrinter(f.d,()=>{},()=>lost++);await session.run(async p=>{assert.equal(await p.print(jpeg,()=>{}),jpeg.length);await assert.rejects(p.print(jpeg,()=>{}));});assert.equal(session.connected,true);await session.run(async p=>assert.ok(isReady(await p.inspect())));assert.equal(f.calls.filter(c=>c===12).length,1);session.close();assert.equal(session.connected,false);assert.equal(lost,0);});
test('start rejection closes persistent session and never retries',async()=>{const f=fakePrinter({fault:'startRejected'});const session=await openPrinter(f.d);await assert.rejects(session.run(async p=>p.print(jpeg,()=>{})),e=>e.command===12&&e.code===8);assert.equal(session.connected,false);assert.equal(f.calls.filter(c=>c===12).length,1);assert.equal(f.calls.includes(14),false);});
