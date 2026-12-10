import {encodePhoto,NEUTRAL,SCAN_PROFILE,geometry} from './image.mjs';
import {choosePrinter,withPrinter,isReady} from './ble.mjs';
import {KEY,LOCK,ACCEPTED,getAttempt,begin,accepted,reconcile} from './ledger.mjs';
import {simulatePrint} from '../experiments/dry-run/virtual.mjs';
const $=id=>document.getElementById(id),profileKey='sprocket-web:layout:v1';
let file=null,rotation=0,encoded=null,objectUrl=null,version=0,busy=false,device=null,installEvent=null;
const log=t=>{$('log').textContent+=new Date().toISOString()+' '+t+'\n';};
const result=t=>{$('result').textContent=t;log(t);};
function storageOK(){try{const k='sprocket-web:storage-test';localStorage.setItem(k,'1');localStorage.removeItem(k);return true;}catch{return false;}}
function hardwareOK(){return !!(navigator.bluetooth&&navigator.locks&&storageOK());}
function current(){try{return getAttempt(localStorage);}catch{return 'storage unavailable';}}
function controls(){
 const prev=current(),can=hardwareOK();
 $('print').disabled=busy||!encoded||!!prev||!can;
 $('simulate').disabled=busy||!encoded;
 $('check').disabled=busy||!navigator.bluetooth||!navigator.locks;
 $('options').disabled=busy;$('choose').disabled=busy;$('photo').disabled=busy;
 $('recovery').hidden=!prev;
 $('reconcile').hidden=prev!==ACCEPTED;$('reconcile').disabled=busy||!can;
 $('recoveryTitle').textContent=prev===ACCEPTED?'Confirm previous physical print':'Printing paused — unresolved attempt';
 $('recoveryDetail').textContent=prev===ACCEPTED?'If the last photograph actually ejected from this same printer, confirm it below. The app will check the idle state and empty queue before unlocking the next print.':'The previous outcome or storage state is uncertain. Do not clear storage, reload paper or retry. Check the printer and report the diagnostic log.';
 if(!can&&!busy)$('statusDetail').textContent='Live printing requires desktop Chrome, Bluetooth, persistent local storage and Web Locks. Simulation remains available.';
}
function calibration(){return Object.fromEntries(['sx','sy','dx','dy'].map(k=>[k,$(k).value.trim()===''?NaN:Number($(k).value)]));}
function settings(){return {mode:$('mode').value,border:Number($('border').value),rotation,cal:$('calEnabled').checked?calibration():NEUTRAL};}
function save(){try{const cal=calibration();geometry(640,1002,{...settings(),cal});localStorage.setItem(profileKey,JSON.stringify({mode:$('mode').value,border:Number($('border').value),enabled:$('calEnabled').checked,cal}));}catch{}}
function setCalibration(cal){for(const k of ['sx','sy','dx','dy'])$(k).value=cal[k];}
try{const p=JSON.parse(localStorage.getItem(profileKey)||'null');if(p){geometry(640,1002,{mode:p.mode,border:p.border,cal:p.cal});$('mode').value=p.mode;$('border').value=p.border;$('calEnabled').checked=p.enabled===true;setCalibration(p.cal);}}catch{}
async function prepare(){
 const n=++version;encoded=null;$('borderValue').textContent=$('border').value+' mm';save();controls();if(!file)return;
 $('result').textContent='Preparing preview…';$('preview').hidden=true;$('empty').hidden=false;
 try{
  const out=await encodePhoto(file,settings());if(n!==version)return;
  encoded=out.bytes;if(objectUrl)URL.revokeObjectURL(objectUrl);objectUrl=URL.createObjectURL(out.blob);$('preview').src=objectUrl;$('preview').hidden=false;$('empty').hidden=true;
  $('imageInfo').textContent='Actual JPEG · '+Math.round(encoded.length/1024)+' KB · 640 × 1002 pixels';$('result').textContent='';
 }catch(e){if(n===version)result('Image preparation failed: '+e.message);}finally{if(n===version)controls();}
}
function select(f){if(busy||!f)return;file=f;rotation=0;prepare();}
$('choose').onclick=()=>$('photo').click();$('drop').onclick=()=>{if(!busy)$('photo').click();};$('drop').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();if(!busy)$('photo').click();}};
$('photo').onchange=()=>select($('photo').files[0]);$('drop').ondragover=e=>{e.preventDefault();if(!busy)$('drop').classList.add('over');};$('drop').ondragleave=()=>$('drop').classList.remove('over');$('drop').ondrop=e=>{e.preventDefault();$('drop').classList.remove('over');select(e.dataTransfer.files[0]);};
document.addEventListener('paste',e=>{if(busy||/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName))return;const f=[...e.clipboardData.files].find(f=>f.type.startsWith('image/'));if(f){e.preventDefault();select(f);}});
for(const id of ['mode','border','calEnabled','sx','sy','dx','dy'])$(id).addEventListener(id==='border'?'input':'change',()=>{if(!busy)prepare();});
$('left').onclick=()=>{rotation=(rotation+270)%360;prepare();};$('right').onclick=()=>{rotation=(rotation+90)%360;prepare();};$('preset').onclick=()=>{setCalibration(SCAN_PROFILE);$('calEnabled').checked=true;prepare();};$('reset').onclick=()=>{setCalibration(NEUTRAL);$('calEnabled').checked=false;prepare();};
function displayStatus(s){$('printer').textContent=isReady(s)?'Printer ready · '+s.battery+'% battery':'Printer not ready · '+s.battery+'% battery';$('statusDetail').textContent='Last checked '+new Date().toLocaleTimeString()+' · '+(s.jobs===0&&s.job===0?'No active or listed jobs':'Job data present')+' · '+(s.supported?'Known BLE session':'Unverified session variant')+'. Connection closed after check.';}
function progress(n,t){$('progress').hidden=false;$('progress').value=n/t;}
async function lockedAction(action){
 if(busy)return;busy=true;controls();$('result').textContent='';$('progress').hidden=true;
 try{if(!device)device=await choosePrinter();await navigator.locks.request(LOCK,{ifAvailable:true},async lock=>{if(!lock)throw Error('Another printer operation is active');await withPrinter(device,action,log);});}
 catch(e){device=null;result(String(e.message).replace(/(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}/gi,'[redacted address]'));}
 finally{busy=false;controls();}
}
$('check').onclick=()=>lockedAction(async p=>{displayStatus(await p.inspect());result('Read-only check complete. No print sent.');});
$('simulate').onclick=async()=>{if(busy||!encoded)return;busy=true;controls();const bytes=encoded;try{const r=await simulatePrint(bytes,{onProgress:progress});result(r.outcome==='simulated transfer complete'?'Simulation passed: '+r.received+' bytes matched exactly. No paper used.':'Simulation stopped: '+r.error);}catch(e){result(e.message);}finally{busy=false;controls();}};
$('print').onclick=()=>{if(busy||!encoded||current()||!hardwareOK())return;const bytes=encoded;lockedAction(async p=>{
 if(current())throw Error('A previous attempt needs reconciliation');
 const s=await p.inspect();displayStatus(s);if(!isReady(s))throw Error('Printer not ready; no job sent');
 if(!confirm('Print exactly one copy of the displayed preview? Ensure paper is loaded.')){result('Cancelled. No job sent.');return;}
 let reserved=false,offset=0;
 try{const start=performance.now();const n=await p.print(bytes,()=>{begin(localStorage);reserved=true;},(n,t)=>{offset=n;progress(n,t);});accepted(localStorage);result('Transfer accepted: '+n+' bytes in '+Math.round((performance.now()-start)/1000)+' seconds. Wait for paper ejection, then confirm the physical print.');}
 catch(e){if(reserved)result('Stopped after '+offset+' acknowledged bytes. Outcome uncertain — do not retry. '+e.message);else result('No print sent: '+e.message);}
 });};
$('reconcile').onclick=()=>{if(busy||current()!==ACCEPTED)return;if(!confirm('I confirm that the previous photograph physically ejected from this same Sprocket. Check the printer and unlock the next job?'))return;lockedAction(async p=>{const s=await p.inspect();displayStatus(s);reconcile(localStorage,isReady(s),true);result('Previous physical print confirmed. Ready for a future intentional print.');});};
$('copy').onclick=async()=>{try{await navigator.clipboard.writeText($('log').textContent);$('result').textContent='Log copied.';}catch{result('Copy the log manually.');}};
window.addEventListener('storage',controls);window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvent=e;$('install').hidden=false;});$('install').onclick=async()=>{if(installEvent){await installEvent.prompt();installEvent=null;$('install').hidden=true;}};
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(e=>log('Offline registration: '+e.message));
$('borderValue').textContent=$('border').value+' mm';controls();
