import {NEUTRAL,geometry} from './image.mjs';
import {DIE_DEFAULT,dieGeometry} from './media.mjs';
import {KEY,UNKNOWN,ACCEPTED,getAttempt,begin,accepted} from './ledger.mjs';
const PROFILES='sprocket-web:printers:v1',LAST='sprocket-web:last-printer:v1',PENDING='sprocket-web:pending:v2',HISTORY='sprocket-web:history:v1',TEMPLATES='sprocket-web:templates:v1';
function read(storage,key,fallback){const raw=storage.getItem(key);return raw===null?fallback:JSON.parse(raw);}
function save(storage,key,value){const raw=JSON.stringify(value);storage.setItem(key,raw);if(storage.getItem(key)!==raw)throw Error('Could not save local state');}
export function profiles(storage){return read(storage,PROFILES,[]);}
export function lastPrinter(storage){return storage.getItem(LAST);}
export function profile(storage,id){return profiles(storage).find(p=>p.id===id)??{id,name:'HP Sprocket 200',enabled:false,cal:{...NEUTRAL}};}
export function rememberPrinter(storage,id,name){
 if(typeof id!=='string'||!id)throw Error('Printer identity unavailable');
 const all=profiles(storage),p=profile(storage,id);p.name=String(name||'HP Sprocket 200').slice(0,80);
 save(storage,PROFILES,[...all.filter(x=>x.id!==id),p]);storage.setItem(LAST,id);return p;
}
export function mediaCalibration(storage,id,media='standard'){
 const p=profile(storage,id);return media==='standard'?p:p.mediaCal?.[media]??{enabled:false,cal:{...NEUTRAL}};
}
export function readDie(storage,media){return {...DIE_DEFAULT,...read(storage,'sprocket-web:die:'+media,{})};}
export function saveDie(storage,media,die){dieGeometry(media,die);save(storage,'sprocket-web:die:'+media,die);}
export function saveCalibration(storage,id,enabled,cal,media='standard'){
 geometry(640,1002,{cal});if(!id)throw Error('Select a printer before saving calibration');
 const p=profile(storage,id),correction={enabled:!!enabled,cal:{...cal}};if(!['standard','square','circle'].includes(media))throw Error('Invalid paper type');save(storage,PROFILES,[...profiles(storage).filter(x=>x.id!==id),media==='standard'?{...p,...correction}:{...p,mediaCal:{...p.mediaCal,[media]:correction}}]);
}
export function pending(storage){const state=getAttempt(storage);if(!state)return null;const meta=read(storage,PENDING,null);return {state,meta};}
export function reserveJob(storage,{printerId,printerName,kind,bytes,now=new Date().toISOString(),id}){
 if(!printerId||!id||getAttempt(storage)!==null)throw Error('Previous print unresolved or identity missing');
 // Metadata first; a crash before begin cannot send a job. Global old lock retained.
 save(storage,PENDING,{id,printerId,printerName,kind,bytes,at:now,sheets:1});begin(storage);
}
export function markAccepted(storage,now=new Date().toISOString()){const job=pending(storage);if(job?.state!==UNKNOWN||!job.meta)throw Error('Missing pending job');save(storage,PENDING,{...job.meta,acceptedAt:now});accepted(storage);}
export function history(storage){return read(storage,HISTORY,[]);}
export function resolveJob(storage,{printerId,printerName,ready,confirmed,outcome,legacyConfirmed=false,now=new Date().toISOString()}){
 const job=pending(storage);if(!job||!ready||!['printed','not-printed','accepted-idle'].includes(outcome))throw Error('Verify idle empty queue first.');
 if(outcome==='accepted-idle'){
  if(job.state!==ACCEPTED||!job.meta||job.meta.printerId!==printerId)throw Error('Only an accepted transfer on the same printer can be cleared automatically.');
  if(job.meta.acceptedAt&&(!Number.isFinite(Date.parse(job.meta.acceptedAt))||Date.parse(now)-Date.parse(job.meta.acceptedAt)<10000))throw Error('Allow the previous photo to finish ejecting, then print again.');
 }else if(!confirmed)throw Error('Confirm the physical outcome first.');
 if(job.meta?.printerId!==printerId && (job.meta||!legacyConfirmed||job.state!==ACCEPTED))throw Error('Select the same printer as the previous job.');
 if(outcome==='not-printed'&&job.state!==UNKNOWN&&job.state!==ACCEPTED)throw Error('Unknown attempt state');
 if(![UNKNOWN,ACCEPTED].includes(job.state))throw Error('Unknown attempt state');
 const meta=job.meta??{id:'legacy-v010',printerId,printerName,kind:'legacy photo',bytes:null,at:now,sheets:1};
 const list=history(storage);if(!list.some(x=>x.id===meta.id))save(storage,HISTORY,[{...meta,outcome,resolvedAt:now},...list].slice(0,200));
 // History first; retries of reconciliation cannot duplicate entry. No print replay.
 storage.removeItem(KEY);if(storage.getItem(KEY)!==null)throw Error('Could not release completed job');
 storage.removeItem(PENDING);
}
export function templates(storage){return read(storage,TEMPLATES,[]);}
export function saveTemplate(storage,name,s){
 name=String(name).trim().slice(0,50);if(!name)throw Error('Enter a template name');
 // Layout only. Never save QR content, label text, caption text, or photos.
 const {media,kind,count,border,gap,mode,labelW,labelH,captionSize,captionPosition,captionColor,labelColor}=s;
 const t={name,settings:{media:media??'standard',kind,count,border,gap,mode,labelW,labelH,captionSize,captionPosition,captionColor,labelColor}};
 save(storage,TEMPLATES,[...templates(storage).filter(x=>x.name!==name),t].slice(-30));
}
export function deleteTemplate(storage,name){save(storage,TEMPLATES,templates(storage).filter(t=>t.name!==name));}
