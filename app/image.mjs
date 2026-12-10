export const WIDTH=640, HEIGHT=1002;
export const NEUTRAL=Object.freeze({sx:100,sy:100,dx:0,dy:0});
export const SCAN_PROFILE=Object.freeze({sx:96,sy:97,dx:-0.2,dy:-0.6});
export function geometry(w,h,{mode='fit',border=3,rotation=0,cal=NEUTRAL}={}){
 if(!Number.isFinite(w)||!Number.isFinite(h)||w<=0||h<=0||!['fit','fill'].includes(mode)||!Number.isFinite(border)||border<0||border>10||![0,90,180,270].includes(rotation))throw Error('Invalid layout');
 const {sx,sy,dx,dy}=cal;
 if(![sx,sy,dx,dy].every(Number.isFinite)||sx<90||sx>105||sy<90||sy>105||Math.abs(dx)>3||Math.abs(dy)>3)throw Error('Invalid calibration');
 const px=WIDTH/50.8,py=HEIGHT/76.2,bx=Math.round(border*px),by=Math.round(border*py);
 const iw=WIDTH-2*bx,ih=HEIGHT-2*by,odd=rotation%180!==0;
 const scale=(mode==='fit'?Math.min:Math.max)(iw/(odd?h:w),ih/(odd?w:h));
 return {bx,by,iw,ih,scale,rotation:rotation*Math.PI/180,sx:sx/100,sy:sy/100,dx:dx*px,dy:dy*py};
}
export async function encodePhoto(file,settings){
 const bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});
 try{
  const g=geometry(bitmap.width,bitmap.height,settings);
  const canvas=document.createElement('canvas');canvas.width=WIDTH;canvas.height=HEIGHT;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,WIDTH,HEIGHT);
  // Layout first, calibration second; clip to the transformed content box.
  ctx.translate(WIDTH/2+g.dx,HEIGHT/2+g.dy);ctx.scale(g.sx,g.sy);
  ctx.beginPath();ctx.rect(-g.iw/2,-g.ih/2,g.iw,g.ih);ctx.clip();
  ctx.rotate(g.rotation);
  ctx.drawImage(bitmap,-bitmap.width*g.scale/2,-bitmap.height*g.scale/2,bitmap.width*g.scale,bitmap.height*g.scale);
  const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('JPEG encoding failed')),'image/jpeg',0.9));
  if(blob.type!=='image/jpeg')throw Error('JPEG unavailable');
  const check=await createImageBitmap(blob);const ok=check.width===WIDTH&&check.height===HEIGHT;check.close();
  if(!ok)throw Error('Incorrect encoded dimensions');
  return {blob,bytes:new Uint8Array(await blob.arrayBuffer())};
 }finally{bitmap.close();}
}
