import {sendPrint} from '../dry-run/virtual.mjs';
import {readyCheck,reserveAttempt,sessionSupported} from './guard.mjs?v=10';
const SERVICE='6822d239-7b61-4718-bdc1-189221946209',TX='6822d239-7b61-4718-bdc1-de55b3f9051e',RX='6822d239-7b61-4718-bdc1-772fa9983658';
const KEY='sprocket-web:first-physical-attempt:v1';
const $=id=>document.getElementById(id), photo=$('photo'), layout=$('layout'), run=$('run'), rotate=$('rotate'), preview=$('preview'), log=$('log'), progress=$('progress');
let generation=0,rotation=0,encoded=null,url=null,busy=false;
async function prepare(){
 const version=++generation;encoded=null;run.disabled=true;rotate.disabled=true;preview.hidden=true;log.textContent='';progress.value=0;
 if(!photo.files[0])return;
 let bitmap;
 try{
 bitmap=await createImageBitmap(photo.files[0],{imageOrientation:'from-image'});
 const c=document.createElement('canvas');c.width=640;c.height=1002;const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,640,1002);
 const odd=rotation%180!==0,w=odd?bitmap.height:bitmap.width,h=odd?bitmap.width:bitmap.height;
 const scale=(layout.value==='fill'?Math.max:Math.min)(640/w,1002/h);
 x.translate(320,501);x.rotate(rotation*Math.PI/180);x.drawImage(bitmap,-bitmap.width*scale/2,-bitmap.height*scale/2,bitmap.width*scale,bitmap.height*scale);
 const blob=await new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('Encoding failed')),'image/jpeg',0.9));
 if(blob.type!=='image/jpeg')throw Error('Not JPEG');
 const verify=await createImageBitmap(blob);const valid=verify.width===640&&verify.height===1002;verify.close();if(!valid)throw Error('Wrong encoded dimensions');
 const bytes=new Uint8Array(await blob.arrayBuffer());if(version!==generation)return;
 encoded=bytes;if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(blob);preview.src=url;preview.hidden=false;run.disabled=blocked();rotate.disabled=false;log.textContent='Encoded '+bytes.length+' bytes. Independently decoded at 640 × 1002.';
 }catch(e){if(version===generation)log.textContent=String(e.message);}finally{bitmap?.close();}
}
photo.onchange=()=>{rotation=0;prepare()};layout.onchange=prepare;rotate.onclick=()=>{rotation=(rotation+90)%360;prepare()};

function blocked(){try{return localStorage.getItem(KEY)!==null||!navigator.locks||!navigator.bluetooth;}catch{return true;}}
function showLock(){ $('lock').textContent=blocked()?'Printing blocked: previous attempt reserved or browser/storage unavailable. Do not clear storage or retry; report the result.':'One attempt available in this browser profile.';if(blocked())run.disabled=true;}
showLock();window.addEventListener('storage',showLock);
const append=t=>{log.textContent+=new Date().toISOString()+' '+t+'\n';};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText(log.textContent);}catch{append('Copy log manually.');}};
function bounded(p,ms,label){let timer;return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label+' timeout')),ms);})]).finally(()=>clearTimeout(timer));}
function same(a,b){return a.length===b.length&&a.every((v,i)=>v===b[i]);}
async function session(device,input){
 let pending=null,rx,ended=false,armed=false,accepted=0,startedAt=0;
 const disconnect=()=>pending?.reject(Error('GATT disconnected'));
 const notify=e=>{
  const v=e.target.value,b=new Uint8Array(v.buffer,v.byteOffset,v.byteLength);
  if(!pending)return;
  if(b.length===1&&b[0]===0)return;
  if(b.length<2||b[0]!==129){pending.reject(Error('Unexpected BLE frame'));return;}
  const body=b.slice(1);
  if(body[0]===1){pending.reject(Error('Printer rejected command '+(body[1]??'unknown')+' code '+(body[2]??'unknown')));return;}
  if(body[0]!==pending.expected){pending.reject(Error('Unexpected response command '+body[0]));return;}
  if(body[0]===13)append('PRINT_START response: length '+body.length+'; handle '+(body[1]??'missing')+' (job ID omitted)');
  pending.resolve(b.slice());
 };
 device.addEventListener('gattserverdisconnected',disconnect);
 try{
  const conn=device.gatt.connect();conn.then(()=>{if(ended)device.gatt.disconnect();},()=>{});
  const server=await bounded(conn,20000,'GATT connect');
  const service=await bounded(server.getPrimaryService(SERVICE),12000,'service');
  const tx=await bounded(service.getCharacteristic(TX),12000,'TX');
  rx=await bounded(service.getCharacteristic(RX),12000,'RX');
  if(!tx.properties.write)throw Error('Write with response unsupported');
  rx.addEventListener('characteristicvaluechanged',notify);
  await bounded(rx.startNotifications(),12000,'subscribe');
  async function exchange(frames){
   if(frames.length!==1||frames[0].length>244||frames[0][0]!==129)throw Error('Only single BLE frames allowed');
   const frame=frames[0],cmd=frame[1],expected={10:11,36:37,8:9,44:45,12:13,14:15}[cmd];
   if(!expected||([12,14].includes(cmd)&&!armed)||pending)throw Error('Command blocked');
   let resolve,reject;const reply=new Promise((a,b)=>{resolve=a;reject=b;});
   pending={resolve,reject,expected};
   try{const [,response]=await bounded(Promise.all([Promise.resolve().then(()=>tx.writeValueWithResponse(frame)),reply]),12000,'command 0x'+cmd.toString(16));return [response];}
   finally{pending=null;}
  }
  async function request(b){return (await exchange([Uint8Array.of(129,...b)]))[0].slice(1);}
  const cfg=await request([10,1,0]);
  if(!same(cfg,[11,1,2,2,0]))throw Error('Unexpected interface configuration; no print');
  const setup=await request([36,0,16]);
  append('CONN_SETUP response: '+Array.from(setup,b=>b.toString(16).padStart(2,'0')).join(' '));
  if(setup.length!==4||setup[0]!==37)throw Error('Unexpected session response shape; no print');
  const negotiated=setup[1]+256*setup[2],security=setup[3];
  append('Negotiated limit: '+negotiated+' bytes; security field: '+security);
  const supported=sessionSupported(negotiated,security);
  async function status(tag,width=1){
   const b=await request([8,tag]);if(b.length!==width+2||b[1]!==tag)throw Error('Invalid status '+tag);
   return b[2]+(width===2?256*b[3]:0);
  }
  async function preflight(){
   const s={battery:await status(3),status:await status(2),progress:await status(4),job:await status(5,2),queue:await status(7),jobs:(await request([44])).length-1};
   append('Preflight: battery '+s.battery+'%, status '+s.status+', progress '+s.progress+', active job '+(s.job?'yes':'no')+', queue '+s.queue+', list payload '+s.jobs+' bytes');
   readyCheck(s);
  }
  await preflight();
  if(!supported)throw Error('Read-only preflight complete; session variant requires review. No print.');
  if(!window.confirm('Printer ready. Print exactly ONE copy of this preview? This uses your one experimental attempt. Ensure paper is loaded.')){append('Cancelled before print. No job sent.');return;}
  await preflight();
  reserveAttempt(localStorage,KEY);armed=true;showLock();startedAt=performance.now();
  append('One attempt reserved. Sending PRINT_START for '+input.length+' bytes, cap 244.');
  const n=await sendPrint(input,exchange,{cap:244,limit:1000,onProgress:(offset,total)=>{accepted=offset;progress.value=offset/total;if(offset===total||Math.floor(offset/10000)>Math.floor((offset-241)/10000))append('Accepted '+offset+'/'+total+' bytes');}});
  append('Transfer accepted: '+n+' bytes in '+Math.round((performance.now()-startedAt)/1000)+' seconds. Physical print NOT yet confirmed. Observe paper ejection; do not retry.');
  localStorage.setItem(KEY,'transfer accepted; physical outcome not verified');
 }catch(e){append(String(e.message).replace(/(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}/gi,'[redacted address]'));if(armed)append('Attempt reserved; accepted '+accepted+' bytes. Outcome uncertain. STOP: do not retry, clear storage or reload paper. Report log.');else append('No print commands issued.');}
 finally{ended=true;pending=null;rx?.removeEventListener('characteristicvaluechanged',notify);device.removeEventListener('gattserverdisconnected',disconnect);if(device.gatt.connected)device.gatt.disconnect();showLock();}
}
run.onclick=async()=>{
 if(busy||!encoded||blocked())return;
 busy=true;run.disabled=true;photo.disabled=true;layout.disabled=true;rotate.disabled=true;progress.value=0;log.textContent='';
 const input=encoded;
 try{
  const device=await navigator.bluetooth.requestDevice({filters:[{namePrefix:'HP Sprocket 200'},{namePrefix:'HP sprocket 200'}],optionalServices:[SERVICE]});
  if(!/^HP sprocket 200(?:\s*\(|$)/i.test(device.name||''))throw Error('Select HP Sprocket 200 only');
  await navigator.locks.request('sprocket-web-live-print',{ifAvailable:true},async lock=>{if(!lock||blocked())throw Error('Another attempt or unavailable lock; no job sent');await session(device,input);});
 }catch(e){append(String(e.message));}
 finally{busy=false;photo.disabled=false;layout.disabled=false;rotate.disabled=false;run.disabled=blocked();showLock();}
};