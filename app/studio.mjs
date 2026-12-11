import {WIDTH,HEIGHT,NEUTRAL,geometry} from './image.mjs';
import {qrMatrix} from './qr.mjs';
import {DIE_DEFAULT,dieGeometry,isPrecut,stickerType,stickerComplete} from './media.mjs';
export const DEFAULT=Object.freeze({media:'standard',die:DIE_DEFAULT,kind:'photo',count:1,border:3,gap:2,mode:'fit',labelW:42,labelH:12,labelText:'',qrText:'',caption:'',captionSize:28,captionPosition:'bottom',captionColor:'#000000',labelColor:'#000000'});
export const EDIT=Object.freeze({rotation:0,zoom:1,panX:0,panY:0,flipX:false,flipY:false,brightness:100,contrast:100,saturation:100,mono:false});
const PX=WIDTH/50.8,PY=HEIGHT/76.2;
export function cells(s){
 if(isPrecut(s))return dieGeometry(s.media,s.die).map(r=>r.cut);
 if(!['photo','collage','labels','qr'].includes(s.kind)||!Number.isFinite(s.border)||s.border<0||s.border>8||!Number.isFinite(s.gap)||s.gap<0||s.gap>5)throw Error('Invalid layout dimensions');
 const x=Math.round(s.border*PX),y=Math.round(s.border*PY),w=WIDTH-2*x,h=HEIGHT-2*y,gx=Math.round(s.gap*PX),gy=Math.round(s.gap*PY);
 if(s.kind==='labels'){
  if(!Number.isFinite(s.labelW)||!Number.isFinite(s.labelH)||s.labelW<8||s.labelH<5||s.labelW>50.8||s.labelH>76.2)throw Error('Invalid label dimensions');
  const cw=Math.round(s.labelW*PX),ch=Math.round(s.labelH*PY),cols=Math.floor((w+gx)/(cw+gx)),rows=Math.floor((h+gy)/(ch+gy));
  if(!cols||!rows)throw Error('Labels do not fit. Reduce the label size or border.');
  const ox=x+(w-(cols*cw+(cols-1)*gx))/2,oy=y+(h-(rows*ch+(rows-1)*gy))/2;
  return Array.from({length:cols*rows},(_,i)=>({x:ox+i%cols*(cw+gx),y:oy+Math.floor(i/cols)*(ch+gy),w:cw,h:ch}));
 }
 const count=s.kind==='collage'?s.count:1;if(![1,2,3,4].includes(count))throw Error('Choose 2–4 photos.');
 if(count===1)return [{x,y,w,h}];
 if(count===2||count===3){const ch=(h-(count-1)*gy)/count;return Array.from({length:count},(_,i)=>({x,y:y+i*(ch+gy),w,h:ch}));}
 const cw=(w-gx)/2,ch=(h-gy)/2;return Array.from({length:4},(_,i)=>({x:x+i%2*(cw+gx),y:y+Math.floor(i/2)*(ch+gy),w:cw,h:ch}));
}
export function placement(w,h,cell,mode,e){
 if(![0,90,180,270].includes(e.rotation)||!Number.isFinite(e.zoom)||e.zoom<1||e.zoom>4||!Number.isFinite(e.panX)||!Number.isFinite(e.panY)||Math.abs(e.panX)>1||Math.abs(e.panY)>1)throw Error('Invalid crop');
 const odd=e.rotation%180!==0,rw=odd?h:w,rh=odd?w:h;
 const z=(mode==='fill'?Math.max:Math.min)(cell.w/rw,cell.h/rh)*e.zoom;
 return {scale:z,dx:e.panX*Math.max(0,(rw*z-cell.w)/2),dy:e.panY*Math.max(0,(rh*z-cell.h)/2)};
}
function color(c){return /^#[0-9a-f]{6}$/i.test(c)?c:'#000000';}
function wrap(ctx,text,maxWidth,maxLines){const words=text.split(/\s+/),lines=[];let line='';for(const word of words){if(ctx.measureText(word).width>maxWidth){for(const ch of word){if(ctx.measureText(line+ch).width>maxWidth){lines.push(line);line='';}line+=ch;}continue;}const next=line?line+' '+word:word;if(line&&ctx.measureText(next).width>maxWidth){lines.push(line);line=word;}else line=next;}if(line)lines.push(line);return lines.length<=maxLines?lines:null;}
function textIn(ctx,text,box,size,ink){
 if(!text)return;ctx.save();ctx.fillStyle=color(ink);ctx.textAlign='center';ctx.textBaseline='middle';
 let lines=null;let font=Math.min(size,box.h*.7);while(font>=10){ctx.font='600 '+font+'px system-ui, sans-serif';lines=wrap(ctx,text,box.w-12,Math.max(1,Math.floor((box.h-8)/(font*1.2))));if(lines)break;font--;}
 if(!lines){ctx.restore();throw Error('Text does not fit. Shorten it or enlarge the label.');}
 lines.forEach((line,i)=>ctx.fillText(line,box.x+box.w/2,box.y+box.h/2+(i-(lines.length-1)/2)*font*1.2));ctx.restore();
}
async function stickerArtwork(x,items,s,dies){
 let complete=true,nonblank=false;
 for(let i=0;i<2;i++){
  const item=items[i],type=stickerType(item),d=dies[i];
  if(type==='blank')continue;
  nonblank=true;if(!stickerComplete(item)){complete=false;continue;}
  if(type==='photo'){
   const b=await createImageBitmap(item.file,{imageOrientation:'from-image'});
   try{
    const e=item.edit??EDIT,r=d.bleed,p=placement(b.width,b.height,r,item.mode??'fill',e);
    x.save();x.beginPath();
    if(s.media==='circle')x.ellipse(r.x+r.w/2,r.y+r.h/2,r.w/2,r.h/2,0,0,Math.PI*2);
    else x.roundRect(r.x,r.y,r.w,r.h,{x:d.bleedRadiusX,y:d.bleedRadiusY});
    x.clip();x.translate(r.x+r.w/2+p.dx,r.y+r.h/2+p.dy);x.rotate(e.rotation*Math.PI/180);x.scale(e.flipX?-1:1,e.flipY?-1:1);
    const bounded=v=>Math.max(0,Math.min(200,Number(v)||0));
    x.filter='brightness('+bounded(e.brightness)+'%) contrast('+bounded(e.contrast)+'%) saturate('+bounded(e.saturation)+'%) grayscale('+(e.mono?100:0)+'%)';
    x.drawImage(b,-b.width*p.scale/2,-b.height*p.scale/2,b.width*p.scale,b.height*p.scale);x.restore();
   }finally{b.close();}
  }else if(type==='text'){
   textIn(x,item.stickerText,d.content,Math.min(48,d.content.h*.5),item.stickerColor??'#000000');
  }else if(type==='qr'){
   const m=qrMatrix(item.stickerQR),r=d.content,unit=Math.floor(Math.min(r.w,r.h)/(m.length+8));
   if(unit<3)throw Error('QR too dense for this sticker; shorten the content or reduce safe inset.');
   const size=(m.length+8)*unit,ox=Math.round(r.x+(r.w-size)/2),oy=Math.round(r.y+(r.h-size)/2);
   x.fillStyle='white';x.fillRect(ox,oy,size,size);x.fillStyle='black';
   m.forEach((row,j)=>row.forEach((v,i)=>{if(v)x.fillRect(ox+(i+4)*unit,oy+(j+4)*unit,unit,unit);}));
  }
 }
 return complete&&nonblank;
}
export async function renderSheet(items,s,cal=NEUTRAL){
 const rects=cells(s),g=geometry(WIDTH,HEIGHT,{border:0,cal});
 const c=document.createElement('canvas');c.width=WIDTH;c.height=HEIGHT;const x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,WIDTH,HEIGHT);
 x.translate(WIDTH/2+g.dx,HEIGHT/2+g.dy);x.scale(g.sx,g.sy);x.translate(-WIDTH/2,-HEIGHT/2);
 let complete=true;
 const dies=isPrecut(s)?dieGeometry(s.media,s.die):null;
 if(dies){complete=await stickerArtwork(x,items,s,dies);}
 else if(s.kind==='labels'){
  const labels=s.labelText.split('\n').map(v=>v.trim()).filter(Boolean);
  if(labels.length>rects.length)throw Error('Only '+rects.length+' labels fit. Reduce their dimensions or remove lines.');
  if(!labels.length)complete=false;
  rects.forEach((r,i)=>{if(i>=labels.length)return;x.strokeStyle='#a9a9a9';x.lineWidth=1;x.strokeRect(r.x+.5,r.y+.5,r.w-1,r.h-1);textIn(x,labels[i],r,Math.min(42,r.h*.55),s.labelColor);});
 }else if(s.kind==='qr'){
  if(!s.qrText.trim())complete=false;else{
   const m=qrMatrix(s.qrText),r=rects[0],caption=s.caption.trim(),avail=r.h-(caption?100:0),unit=Math.floor(Math.min(r.w,avail)/(m.length+8));
   if(unit<3)throw Error('QR code too small. Reduce border.');
   // Integer module geometry, four-module quiet zone. Physical calibration is optional.
   const size=(m.length+8)*unit,ox=Math.round(r.x+(r.w-size)/2),oy=Math.round(r.y+(avail-size)/2);
   x.fillStyle='white';x.fillRect(ox,oy,size,size);x.fillStyle='black';m.forEach((row,j)=>row.forEach((v,i)=>{if(v)x.fillRect(ox+(i+4)*unit,oy+(j+4)*unit,unit,unit);}));
   if(caption)textIn(x,caption,{x:r.x,y:r.y+avail,w:r.w,h:100},s.captionSize,s.captionColor);
  }
 }else{
  for(let i=0;i<rects.length;i++){
   const r=rects[i],item=items[i];
   if(!item?.file){complete=false;x.fillStyle='#eeeeee';x.fillRect(r.x,r.y,r.w,r.h);textIn(x,'Add photo '+(i+1),r,28,'#555555');continue;}
   const b=await createImageBitmap(item.file,{imageOrientation:'from-image'});try{
    const e=item.edit??EDIT,p=placement(b.width,b.height,r,s.mode,e);x.save();x.beginPath();x.rect(r.x,r.y,r.w,r.h);x.clip();
    x.translate(r.x+r.w/2+p.dx,r.y+r.h/2+p.dy);x.rotate(e.rotation*Math.PI/180);x.scale(e.flipX?-1:1,e.flipY?-1:1);
    const bounded=(v)=>Math.max(0,Math.min(200,Number(v)||0));
    x.filter='brightness('+bounded(e.brightness)+'%) contrast('+bounded(e.contrast)+'%) saturate('+bounded(e.saturation)+'%) grayscale('+(e.mono?100:0)+'%)';
    x.drawImage(b,-b.width*p.scale/2,-b.height*p.scale/2,b.width*p.scale,b.height*p.scale);x.restore();
   }finally{b.close();}
  }
  if(s.caption.trim()){const r={x:rects[0].x,y:s.captionPosition==='top'?rects[0].y:HEIGHT-rects[0].y-90,w:WIDTH-2*rects[0].x,h:90};x.fillStyle='rgba(255,255,255,.88)';x.fillRect(r.x,r.y,r.w,r.h);textIn(x,s.caption,r,s.captionSize,s.captionColor);}
 }
 const blob=await new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('JPEG encoding failed')),'image/jpeg',.9));
 if(blob.type!=='image/jpeg')throw Error('JPEG unavailable');
 const check=await createImageBitmap(blob),valid=check.width===WIDTH&&check.height===HEIGHT;check.close();if(!valid)throw Error('Unexpected JPEG dimensions');
 return {blob,bytes:new Uint8Array(await blob.arrayBuffer()),complete,rects,dies};
}
