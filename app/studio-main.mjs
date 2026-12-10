import {NEUTRAL,SCAN_PROFILE,geometry} from './image.mjs';
import {DEFAULT,EDIT,cells,renderSheet} from './studio.mjs';
import {choosePrinter,openPrinter,isReady} from './ble.mjs';
import {KEY,LOCK,ACCEPTED,UNKNOWN} from './ledger.mjs';
import {profiles,lastPrinter,profile,rememberPrinter,saveCalibration,pending,reserveJob,markAccepted,history,resolveJob,templates,saveTemplate,deleteTemplate} from './storage.mjs';
import {simulatePrint} from '../experiments/dry-run/virtual.mjs';
const $=id=>document.getElementById(id), store=localStorage;
let s={...DEFAULT},items=Array.from({length:4},()=>({file:null,edit:{...EDIT}})),slot=0;
let undo=[],redo=[],encoded=null,objectUrl=null,renderVersion=0,renderTimer=null,busy=false,printing=false,device=null,selectedId=null,permitted=[],installEvent=null,drag=null,needsReselect=false;
let connectionLease=null,pollPromise=null;
const log=t=>{$('log').textContent+=new Date().toISOString()+' '+t+'\n';};
const result=t=>{$('result').textContent=t;log(t);};
const errorText=e=>String(e?.message??e).replace(/(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}/gi,'[redacted address]');
const attempt=()=>{try{return pending(store);}catch{return {state:'storage unavailable',meta:null};}};
const settledCandidate=p=>p?.state===ACCEPTED&&!!p.meta?.printerId;
function storageOK(){try{const k='sprocket-web:storage-test';store.setItem(k,'1');store.removeItem(k);return true;}catch{return false;}}
function hardwareOK(){return !!(navigator.bluetooth&&navigator.locks&&storageOK());}
function currentProfile(){try{return selectedId?profile(store,selectedId):{enabled:false,cal:NEUTRAL};}catch{return {enabled:false,cal:NEUTRAL};}}
const cal=()=>{const p=currentProfile();return p.enabled?p.cal:NEUTRAL;};
function snapshot(){return {s:{...s},items:items.map(x=>({file:x.file,edit:{...x.edit}})),slot};}
function checkpoint(){undo.push(snapshot());if(undo.length>40)undo.shift();redo=[];}
function restore(a){s={...a.s};items=a.items.map(x=>({file:x.file,edit:{...x.edit}}));slot=a.slot;sync();render();}
function change(fn){if(busy)return;checkpoint();fn();sync();render();}
function restoreDirection(from,to){if(busy||!from.length)return;to.push(snapshot());restore(from.pop());}
function controls(){
 const prev=attempt(),can=hardwareOK(),photoMode=s.kind==='photo'||s.kind==='collage';
 $('print').disabled=busy||!encoded?.complete||!!(prev&&!settledCandidate(prev))||!can;$('download').disabled=busy||!encoded?.complete;$('simulate').disabled=busy||!encoded?.complete;
 $('check').disabled=busy||!can;$('check').textContent=connectionLease?.session?.connected?'Refresh status':'Connect printer';$('disconnect').disabled=busy||!connectionLease?.session?.connected;$('printerOpen').disabled=busy;$('options').disabled=busy;$('choose').disabled=busy||!photoMode;$('photo').disabled=busy;
 for(const k of ['choose','left','right'])$(k).hidden=!photoMode;
 $('left').disabled=$('right').disabled=busy||!photoMode||!items[slot]?.file;$('undo').disabled=busy||!undo.length;$('redo').disabled=busy||!redo.length;
 $('recovery').hidden=!prev;
 if(prev){
  $('recovery').classList.toggle('routine',settledCandidate(prev));
  $('recoveryTitle').textContent=settledCandidate(prev)?'Image sent':prev.state===ACCEPTED?'Confirm earlier print':'Previous print needs attention';
  $('recoveryDetail').textContent=settledCandidate(prev)?'No confirmation needed. Wait for the photo to finish ejecting before printing again. You can optionally record the physical result.':prev.state===ACCEPTED?'Confirm the earlier print once to migrate it into history.':'A transfer may have been interrupted. Inspect the printer and resolve the previous attempt; nothing will be sent again automatically.';
  $('printed').disabled=busy||!can||![ACCEPTED,UNKNOWN].includes(prev.state)||(!prev.meta&&prev.state!==ACCEPTED);
  $('notPrinted').disabled=busy||!can||!prev.meta||![ACCEPTED,UNKNOWN].includes(prev.state);
 }
 for(const b of $('slots').querySelectorAll('button'))b.disabled=busy;
 if(!can&&!busy)$('statusDetail').textContent='Live printing needs desktop Chrome, Bluetooth and persistent storage. Editing and simulation remain available.';
}
function sync(){
 const photoMode=s.kind==='photo'||s.kind==='collage',e=items[slot]?.edit??EDIT;
 for(const b of document.querySelectorAll('[data-kind]'))b.setAttribute('aria-pressed',String(b.dataset.kind===s.kind));
 for(const b of document.querySelectorAll('[data-border]'))b.setAttribute('aria-pressed',String(Number(b.dataset.border)===s.border));
 $('photoOptions').hidden=!photoMode;$('collageOptions').hidden=s.kind!=='collage';$('labelOptions').hidden=s.kind!=='labels';$('qrOptions').hidden=s.kind!=='qr';$('captionOptions').hidden=s.kind==='labels';$('gapRow').hidden=!['collage','labels'].includes(s.kind);$('captionPosition').disabled=s.kind==='qr';
 for(const k of ['count','border','gap','labelW','labelH','labelText','labelColor','qrText','caption','captionPosition','captionSize','captionColor'])$(k).value=s[k];
 $('borderValue').textContent=s.border+' mm';$('gapValue').textContent=s.gap+' mm';
 for(const k of ['zoom','brightness','contrast','saturation'])$(k).value=e[k];
 $('zoomValue').textContent=Math.round(e.zoom*100)+'%';
 for(const k of ['flipX','flipY','mono'])$(k).setAttribute('aria-pressed',String(e[k]));
 $('fit').setAttribute('aria-pressed',String(s.mode==='fit'));$('fill').setAttribute('aria-pressed',String(s.mode==='fill'));
 $('slots').replaceChildren();
 if(s.kind==='collage')for(let i=0;i<s.count;i++){const b=document.createElement('button');b.type='button';b.textContent=(i+1)+' · '+(items[i].file?'Photo':'Empty');b.setAttribute('aria-pressed',String(slot===i));b.onclick=()=>{if(busy)return;slot=i;sync();controls();};$('slots').append(b);}
 try{$('capacity').textContent=cells(s).length+' labels fit on one sheet (nominal dimensions).';}catch(e){$('capacity').textContent=e.message;}
 $('emptyChoose').hidden=!photoMode;controls();
}
async function render(){
 clearTimeout(renderTimer);const n=++renderVersion;encoded=null;controls();
 if(s.kind==='photo'&&!items[0].file){$('preview').hidden=true;$('empty').hidden=false;$('drop').classList.remove('loaded');$('imageInfo').textContent='Drop, paste or choose a photo. No connection needed.';return;}
 $('imageInfo').textContent='Preparing preview…';
 try{const out=await renderSheet(items,s,cal());if(n!==renderVersion)return;
  encoded=out;if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=URL.createObjectURL(out.blob);$('preview').src=objectUrl;$('preview').hidden=false;$('empty').hidden=true;$('drop').classList.add('loaded');
  $('imageInfo').textContent=(out.complete?'Ready · ':'Add missing content · ')+Math.round(out.bytes.length/1024)+' KB · 640 × 1002 JPEG';
 }catch(e){if(n===renderVersion){$('imageInfo').textContent=errorText(e);$('preview').hidden=true;$('empty').hidden=false;}}
 finally{if(n===renderVersion)controls();}
}
function scheduleRender(){clearTimeout(renderTimer);encoded=null;++renderVersion;controls();renderTimer=setTimeout(render,80);}
function selectFiles(files){const list=Array.from(files??[]).filter(f=>f.type.startsWith('image/')||/\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)$/i.test(f.name));if(!list.length||busy)return;
 change(()=>{if(!['photo','collage'].includes(s.kind)){s.kind='photo';slot=0;}if(list.length>1&&s.kind==='photo'){s.kind='collage';s.count=Math.min(4,list.length);slot=0;}const count=s.kind==='photo'?1:s.count;for(let i=0;i<Math.min(list.length,count-slot);i++)items[slot+i]={file:list[i],edit:{...EDIT}};});
}
$('choose').onclick=$('emptyChoose').onclick=()=>$('photo').click();$('photo').onchange=()=>{selectFiles($('photo').files);$('photo').value='';};
$('drop').ondragover=e=>{e.preventDefault();if(!busy)$('drop').classList.add('over');};$('drop').ondragleave=()=>$('drop').classList.remove('over');$('drop').ondrop=e=>{e.preventDefault();$('drop').classList.remove('over');selectFiles(e.dataTransfer.files);};
document.addEventListener('paste',e=>{if(busy||/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)||document.querySelector('dialog[open]'))return;const fs=[...e.clipboardData.files];if(fs.some(f=>f.type.startsWith('image/'))){e.preventDefault();selectFiles(fs);}});
for(const b of document.querySelectorAll('[data-kind]'))b.onclick=()=>change(()=>{s.kind=b.dataset.kind;slot=0;if(s.kind==='collage'&&s.count===1)s.count=2;});
for(const b of document.querySelectorAll('[data-border]'))b.onclick=()=>change(()=>{s.border=Number(b.dataset.border);});
for(const k of ['count','border','gap','labelW','labelH','captionSize'])$(k).onchange=()=>{const n=Number($(k).value);change(()=>{s[k]=n;if(k==='count')slot=Math.min(slot,n-1);});};
for(const k of ['labelColor','captionPosition','captionColor'])$(k).onchange=()=>{const v=$(k).value;change(()=>{s[k]=v;});};
for(const k of ['labelText','qrText','caption']){let editing=false;$(k).oninput=()=>{if(busy)return;if(!editing){checkpoint();editing=true;}s[k]=$(k).value;scheduleRender();};$(k).onblur=()=>{editing=false;};}
for(const k of ['border','gap'])$(k).oninput=()=>{$(k+'Value').textContent=$(k).value+' mm';};
function edit(fn){if(!items[slot]?.file||!['photo','collage'].includes(s.kind))return;change(()=>fn(items[slot].edit));}
$('fit').onclick=()=>change(()=>{s.mode='fit';});$('fill').onclick=()=>change(()=>{s.mode='fill';});
$('left').onclick=()=>edit(e=>{e.rotation=(e.rotation+270)%360;e.panX=e.panY=0;});$('right').onclick=()=>edit(e=>{e.rotation=(e.rotation+90)%360;e.panX=e.panY=0;});
for(const k of ['zoom','brightness','contrast','saturation'])$(k).onchange=()=>{const v=Number($(k).value);edit(e=>{e[k]=v;});};
$('zoom').oninput=()=>$('zoomValue').textContent=Math.round(Number($('zoom').value)*100)+'%';
for(const k of ['flipX','flipY','mono'])$(k).onclick=()=>edit(e=>{e[k]=!e[k];});
$('enhance').onclick=()=>edit(e=>{e.brightness=108;e.contrast=108;e.saturation=110;});$('resetEdit').onclick=()=>edit(e=>Object.assign(e,EDIT));
$('undo').onclick=()=>restoreDirection(undo,redo);$('redo').onclick=()=>restoreDirection(redo,undo);
const clamp=v=>Math.max(-1,Math.min(1,v));
const preview=$('preview');
preview.onpointerdown=e=>{if(busy||!['photo','collage'].includes(s.kind))return;const r=preview.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*640,y=(e.clientY-r.top)/r.height*1002;
 if(s.kind==='collage'){const hit=encoded?.rects.findIndex(a=>x>=a.x&&x<=a.x+a.w&&y>=a.y&&y<=a.y+a.h);if(hit>=0){slot=hit;sync();}}
 if(!items[slot]?.file)return;checkpoint();const p=items[slot].edit;drag={id:e.pointerId,x:e.clientX,y:e.clientY,px:p.panX,py:p.panY,w:r.width,h:r.height};preview.setPointerCapture(e.pointerId);};
preview.onpointermove=e=>{if(!drag||drag.id!==e.pointerId||busy)return;const p=items[slot].edit;p.panX=clamp(drag.px+2*(e.clientX-drag.x)/drag.w);p.panY=clamp(drag.py+2*(e.clientY-drag.y)/drag.h);scheduleRender();};
function endDrag(){if(!drag)return;drag=null;clearTimeout(renderTimer);sync();render();}
preview.onpointerup=endDrag;preview.onpointercancel=endDrag;
preview.addEventListener('wheel',e=>{if(busy||!items[slot]?.file||!['photo','collage'].includes(s.kind))return;e.preventDefault();edit(p=>{p.zoom=Math.max(1,Math.min(4,p.zoom+(e.deltaY<0?.1:-.1)));});},{passive:false});
preview.onkeydown=e=>{if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();edit(p=>{p.panX=clamp(p.panX+(e.key==='ArrowRight'?.1:e.key==='ArrowLeft'?-.1:0));p.panY=clamp(p.panY+(e.key==='ArrowDown'?.1:e.key==='ArrowUp'?-.1:0));});}};
function dialog(id){const d=$(id);return new Promise(resolve=>{d.returnValue='cancel';d.addEventListener('close',()=>resolve(d.returnValue),{once:true});d.showModal();});}
function refreshTemplates(){const el=$('template');el.replaceChildren(new Option('Select a template',''));try{for(const t of templates(store))el.add(new Option(t.name,t.name));}catch(e){log(errorText(e));}}
$('saveTemplate').onclick=async()=>{if(busy)return;$('templateName').value='';if(await dialog('templateDialog')!=='save')return;try{saveTemplate(store,$('templateName').value,s);refreshTemplates();result('Layout saved.');}catch(e){result(errorText(e));}};
$('loadTemplate').onclick=()=>{try{const t=templates(store).find(t=>t.name===$('template').value);if(t)change(()=>{s={...s,...t.settings};slot=0;});}catch(e){result(errorText(e));}};
$('deleteTemplate').onclick=()=>{try{if($('template').value){deleteTemplate(store,$('template').value);refreshTemplates();result('Template removed.');}}catch(e){result(errorText(e));}};
$('download').onclick=()=>{if(!encoded?.complete||busy)return;const a=document.createElement('a');a.href=objectUrl;a.download='sprocket-'+s.kind+'.jpg';a.click();};
function setCalForm(){const p=currentProfile();$('calEnabled').checked=p.enabled;for(const k of ['sx','sy','dx','dy'])$(k).value=p.cal[k];$('calPanel').disabled=!selectedId||busy;}
function refreshDeviceList(){const el=$('deviceList');el.replaceChildren(new Option('Select a printer',''));try{for(const p of profiles(store))el.add(new Option(p.name+(permitted.some(d=>d.id===p.id)?'':' (permission needed)'),p.id));}catch(e){log(errorText(e));}el.value=selectedId??'';setCalForm();}
async function refreshPermitted(){try{if(navigator.bluetooth?.getDevices)permitted=await navigator.bluetooth.getDevices();}catch{permitted=[];}}
function setDevice(d){const changed=selectedId!==d.id;if(changed)stopConnection();needsReselect=false;device=d;selectedId=d.id;rememberPrinter(store,d.id,d.name);if(!permitted.some(x=>x.id===d.id))permitted.push(d);
 if(!connectionLease?.session?.connected){$('printer').textContent=d.name||'HP Sprocket 200';$('statusDetail').textContent='Selected · not connected. Readiness checked before each print.';}refreshDeviceList();if(changed)render();return changed;}
async function ensureDevice(){if(needsReselect)return setDevice(await choosePrinter());if(device&&device.id===selectedId)return false;const d=permitted.find(x=>x.id===selectedId);if(d){device=d;return false;}return setDevice(await choosePrinter());}
$('printerOpen').onclick=async()=>{if(busy)return;await refreshPermitted();refreshDeviceList();$('printerDialog').showModal();};
$('addDevice').onclick=async()=>{if(busy)return;try{setDevice(await choosePrinter());$('deviceMessage').textContent='Printer selected. Save its own alignment correction below.';}catch(e){$('deviceMessage').textContent=errorText(e);}};
$('useDevice').onclick=()=>{try{const id=$('deviceList').value,d=permitted.find(x=>x.id===id);if(!d){$('deviceMessage').textContent='Permission needed. Use Find printer and select it again.';return;}setDevice(d);$('deviceMessage').textContent='Printer selected.';}catch(e){$('deviceMessage').textContent=errorText(e);}};
$('preset').onclick=()=>{for(const k of ['sx','sy','dx','dy'])$(k).value=SCAN_PROFILE[k];$('calEnabled').checked=true;};$('resetCal').onclick=()=>{for(const k of ['sx','sy','dx','dy'])$(k).value=NEUTRAL[k];$('calEnabled').checked=false;};
$('saveCal').onclick=()=>{try{const c=Object.fromEntries(['sx','sy','dx','dy'].map(k=>[k,$(k).value.trim()===''?NaN:Number($(k).value)]));saveCalibration(store,selectedId,$('calEnabled').checked,c);$('deviceMessage').textContent='Alignment correction saved for this printer.';render();}catch(e){$('deviceMessage').textContent=errorText(e);}};
function displayStatus(st){$('printer').textContent=(device?.name||'Sprocket')+' · '+st.battery+'%';let msg=isReady(st)?'Ready':st.battery<30?'Charge printer':!st.supported?'Unsupported session':st.status===3||st.status===16?'Possible paper issue — check tray':st.job||st.jobs?'Printer has a job — wait':'Printer not ready — inspect status';$('statusDetail').textContent='Connected · '+msg+' · checked '+new Date().toLocaleTimeString();controls();}
function progress(n,t){$('progress').hidden=false;$('progress').value=n/t;$('result').textContent='Sending image… '+Math.round(n/t*100)+'%';}
function stopConnection(){
 const lease=connectionLease;if(!lease)return;
 lease.cancelled=true;lease.session?.close();lease.release();
}
function connectionUnavailable(message){
 needsReselect=true;device=null;$('printer').textContent='Printer unavailable';
 $('statusDetail').textContent='Disconnected · switch on the printer and connect again.';log(message);controls();
}
async function persistentSession(){
 if(connectionLease?.session?.connected&&!connectionLease.cancelled)return connectionLease.session;
 if(connectionLease){stopConnection();await connectionLease.finished;}
 const target=device;
 let release,resolveReady,rejectReady;
 const hold=new Promise(r=>{release=r;});
 const ready=new Promise((r,j)=>{resolveReady=r;rejectReady=j;});
 const lease={session:null,release,cancelled:false,finished:null};connectionLease=lease;
 // Hold the same origin-wide lock for the lifetime of the GATT session.
 // Other tabs and historical live-print page cannot send a concurrent job.
 lease.finished=navigator.locks.request(LOCK,{ifAvailable:true},async lock=>{
  if(!lock)throw Error('Printer in use by another tab. Disconnect it there first.');
  try{
   lease.session=await openPrinter(target,log,()=>{
    if(connectionLease===lease&&!lease.cancelled){connectionUnavailable('Bluetooth connection lost. No automatic print retry.');lease.release();}
   });
   if(lease.cancelled)throw Error('Connection cancelled');
   resolveReady(lease.session);await hold;
  }finally{lease.session?.close();}
 }).catch(rejectReady).finally(()=>{if(connectionLease===lease){connectionLease=null;controls();}});
 return ready;
}
async function locked(action,{reviewChanged=false,rememberedOnly=false}={}){
 if(busy)return;busy=true;controls();$('progress').hidden=true;$('result').textContent=connectionLease?.session?.connected?'Checking printer…':'Connecting to printer…';
 try{
  if(pollPromise)await pollPromise;
  const changed=rememberedOnly?false:await ensureDevice();
  if(!device)throw Error('Select a printer first.');
  const session=await persistentSession();
  if(reviewChanged&&changed){await session.run(async p=>displayStatus(await p.inspect()));result('Printer selected. Review the updated preview and press Print again.');return;}
  await session.run(action);
 }catch(e){
  const message=errorText(e);
  if(/no longer in range|not in range|gatt disconnect|gatt connect|networkerror|device disconnected|command 0x[0-9a-f]+ timeout|session unavailable/i.test(message)||e?.name==='NetworkError'){
   stopConnection();connectionUnavailable(message);
   result('Cannot reach the printer. No automatic retry. Switch it on, then use Connect printer to select it again.');
  }else{result(message);}
 }finally{
  if(connectionLease?.session&&!connectionLease.session.connected){stopConnection();connectionUnavailable('Printer session closed after an unsuccessful command.');}
  busy=false;controls();
 }
}
$('check').onclick=()=>locked(async p=>{displayStatus(await p.inspect());result('Printer checked. No print sent.');});
$('disconnect').onclick=()=>{
 if(busy)return;stopConnection();$('printer').textContent=device?.name||'Printer disconnected';$('statusDetail').textContent='Disconnected · connect again when needed.';controls();
};
// Only read-only status commands, only while visible, and never during a print/other operation.
setInterval(()=>{
 const lease=connectionLease;if(busy||pollPromise||document.hidden||document.querySelector('dialog[open]')||!lease?.session?.connected||lease.cancelled)return;
 pollPromise=(async()=>{
  try{await lease.session.run(async p=>{const st=await p.inspect();if(connectionLease===lease&&!lease.cancelled)displayStatus(st);});}
  catch(e){if(connectionLease===lease&&!lease.cancelled){stopConnection();connectionUnavailable(errorText(e));}}
  finally{pollPromise=null;}
 })();
},20000);
window.addEventListener('pagehide',stopConnection);
$('simulate').onclick=async()=>{if(busy||!encoded?.complete)return;const bytes=encoded.bytes;busy=true;controls();try{const r=await simulatePrint(bytes,{onProgress:progress});result(r.outcome==='simulated transfer complete'?'Simulation passed: '+r.received+' bytes matched exactly. No paper used.':'Simulation stopped: '+r.error);}catch(e){result(errorText(e));}finally{busy=false;controls();}};
$('print').onclick=()=>{if(busy||!encoded?.complete||(attempt()&&!settledCandidate(attempt()))||!hardwareOK())return;const bytes=encoded.bytes,kind=s.kind;
 locked(async p=>{
  const previous=attempt();
  if(previous&&!settledCandidate(previous))throw Error('Resolve the previous print first.');
  const st=await p.inspect();displayStatus(st);if(!isReady(st))throw Error('Printer not ready. No job sent.');
  if(previous){resolveJob(store,{printerId:device.id,printerName:device.name,ready:true,outcome:'accepted-idle'});log('Previous transfer accepted; printer idle, physical output not independently verified.');}
  if(attempt())throw Error('Previous print unresolved.');
  let reserved=false,offset=0;
  try{printing=true;const start=performance.now();const n=await p.print(bytes,()=>{reserveJob(store,{id:crypto.randomUUID(),printerId:device.id,printerName:device.name||'Sprocket',kind,bytes:bytes.length});reserved=true;},(n,t)=>{offset=n;progress(n,t);});markAccepted(store);result('Image transferred in '+Math.round((performance.now()-start)/1000)+' seconds. Wait for the photo to finish ejecting before another print.');}
  catch(e){if(reserved&&offset===0&&e.command===12&&e.code===8){result('Printer rejected print start (0x08); no image data sent. Check for physical output, power-cycle the printer, then use No photo printed to resolve the attempt. No automatic retry.');}else result(reserved?'Stopped after '+offset+' acknowledged bytes. Inspect the printer; do not retry. '+errorText(e):'No print sent: '+errorText(e));}
  finally{printing=false;}
 },{reviewChanged:true});
};
async function resolve(outcome){
 if(busy)return;const prev=attempt();if(!prev)return;
 const legacy=!prev.meta&&prev.state===ACCEPTED;if(!prev.meta&&!legacy)return;
 $('resolveTitle').textContent=outcome==='printed'?'Confirm photo ejected':'Resolve a print that did not eject';
 $('resolveText').textContent=outcome==='printed'?'Confirm the previous photo actually came out of this same printer. We will verify it is idle and the queue empty.':'Only continue if you have checked that no photo ejected, power-cycled the printer, and there is no pending output. This marks the attempt as not printed; nothing is automatically resent. A future print is a new intentional job.';
 $('resolveConfirm').checked=false;$('resolveGo').disabled=true;
 if(!(outcome==='printed'&&settledCandidate(prev))&&(await dialog('resolveDialog')!=='resolve'||!$('resolveConfirm').checked))return;
 await locked(async p=>{if(prev.meta&&device.id!==prev.meta.printerId)throw Error('Select the same printer used for the previous job.');
  const st=await p.inspect();displayStatus(st);const latest=attempt();if(latest?.state!==prev.state||latest?.meta?.id!==prev.meta?.id)throw Error('Previous attempt changed in another tab. Check again.');resolveJob(store,{printerId:device.id,printerName:device.name,ready:isReady(st),confirmed:true,outcome,legacyConfirmed:legacy});result('Previous print recorded. Ready for a future print.');});
}
$('resolveConfirm').onchange=()=>$('resolveGo').disabled=!$('resolveConfirm').checked;$('printed').onclick=()=>resolve('printed');$('notPrinted').onclick=()=>resolve('not-printed');
$('historyOpen').onclick=()=>{const el=$('historyEntries');el.replaceChildren();try{const h=history(store),count=h.filter(x=>x.outcome==='printed').length;$('historyCount').textContent=count+' confirmed printed · '+h.length+' resolved attempts (last 200).';for(const j of h){const row=document.createElement('div');row.className='historyEntry';const a=document.createElement('p'),b=document.createElement('small');a.textContent=j.kind+' · '+(j.outcome==='printed'?'Printed':j.outcome==='accepted-idle'?'Transfer accepted; output unconfirmed':'Not printed')+' · '+(j.outcome==='printed'?'1 confirmed sheet':j.outcome==='accepted-idle'?'Physical sheet count unverified':'No confirmed sheet');b.textContent=new Date(j.at).toLocaleString()+' · '+j.printerName;row.append(a,b);el.append(row);}}catch(e){$('historyCount').textContent=errorText(e);}$('historyDialog').showModal();};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('log').textContent);result('Log copied.');}catch{result('Copy the log manually.');}};
window.addEventListener('storage',e=>{if(e.key===KEY||e.key?.startsWith('sprocket-web:'))controls();if(!busy&&e.key==='sprocket-web:printers:v1')render();});
window.addEventListener('beforeunload',e=>{if(printing){e.preventDefault();e.returnValue='';}});
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e;$('install').hidden=false;});$('install').onclick=async()=>{if(installEvent){await installEvent.prompt();installEvent=null;$('install').hidden=true;}};
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(e=>log('Offline registration: '+errorText(e)));
try{selectedId=lastPrinter(store);if(selectedId){$('printer').textContent=profile(store,selectedId).name;$('statusDetail').textContent='Remembered printer · not connected.';}}catch{}
refreshPermitted().then(()=>{if(!device&&selectedId&&!busy)device=permitted.find(d=>d.id===selectedId)??null;refreshDeviceList();if(device&&!busy&&!connectionLease&&!document.hidden)locked(async p=>{displayStatus(await p.inspect());result('Remembered printer connected. No print sent.');},{rememberedOnly:true});});
refreshTemplates();sync();render();
