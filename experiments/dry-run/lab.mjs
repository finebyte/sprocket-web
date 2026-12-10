import {simulatePrint} from './virtual.mjs';
const $=id=>document.getElementById(id), photo=$('photo'), layout=$('layout'), run=$('run'), rotate=$('rotate'), preview=$('preview'), fault=$('fault'), log=$('log'), progress=$('progress');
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
 encoded=bytes;if(url)URL.revokeObjectURL(url);url=URL.createObjectURL(blob);preview.src=url;preview.hidden=false;run.disabled=false;rotate.disabled=false;log.textContent='Encoded '+bytes.length+' bytes. Independently decoded at 640 × 1002.';
 }catch(e){if(version===generation)log.textContent=String(e.message);}finally{bitmap?.close();}
}
photo.onchange=()=>{rotation=0;prepare()};layout.onchange=prepare;rotate.onclick=()=>{rotation=(rotation+90)%360;prepare()};
run.onclick=async()=>{
 if(busy||!encoded)return;busy=true;run.disabled=true;photo.disabled=true;layout.disabled=true;rotate.disabled=true;fault.disabled=true;progress.value=0;
 const input=encoded;
 try{const start=performance.now();const r=await simulatePrint(input,{fault:fault.value,onProgress:(n,t)=>{progress.value=n/t;}});
 log.textContent=JSON.stringify({outcome:r.outcome,bytesReceived:r.received,virtualWriteCount:r.writes,virtualJobStarts:r.started,exactByteMatch:r.outcome==='simulated transfer complete',elapsedMs:Math.round(performance.now()-start),error:r.error,physicalPrints:0},null,2);}
 catch(e){log.textContent=String(e.message);}finally{busy=false;run.disabled=false;photo.disabled=false;layout.disabled=false;rotate.disabled=false;fault.disabled=false;}
};