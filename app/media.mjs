import {WIDTH,HEIGHT} from './image.mjs';
export const PAPER_TYPES=Object.freeze(['standard','square','circle']);
export const DIE_DEFAULT=Object.freeze({size:33,x:25.4,y:19.05,pitch:38.1,radius:3,bleed:1,safe:2});
export function dieGeometry(type,overrides={}){
 if(!['square','circle'].includes(type))throw Error('Invalid pre-cut paper');
 const d={...DIE_DEFAULT,...overrides};
 for(const k of Object.keys(DIE_DEFAULT))if(!Number.isFinite(d[k]))throw Error('Enter valid die measurements');
 if(d.size<10||d.size>45||d.radius<0||d.radius>d.size/2||d.bleed<0||d.bleed>3||d.safe<0||d.safe>=d.size/2||d.pitch<d.size+2*d.bleed)throw Error('Invalid sticker size, spacing, bleed or safe area');
 const r=d.size/2+d.bleed;
 if(d.x-r<0||d.x+r>50.8||d.y-r<0||d.y+d.pitch+r>76.2)throw Error('Sticker and bleed must fit on the sheet');
 const px=WIDTH/50.8,py=HEIGHT/76.2;
 const box=(cy,side)=>({x:(d.x-side/2)*px,y:(cy-side/2)*py,w:side*px,h:side*py});
 return [d.y,d.y+d.pitch].map(cy=>{
  const side=d.size-2*d.safe;
  // Inscribed square for text and QR, including the quiet zone.
  const textSide=type==='circle'?side/Math.SQRT2:Math.min(side,d.size-2*d.radius);
  return {cut:box(cy,d.size),bleed:box(cy,d.size+2*d.bleed),safe:box(cy,side),content:box(cy,textSide),radiusX:(type==='circle'?d.size/2:d.radius)*px,radiusY:(type==='circle'?d.size/2:d.radius)*py,bleedRadiusX:(type==='circle'?d.size/2:d.radius+d.bleed)*px,bleedRadiusY:(type==='circle'?d.size/2:d.radius+d.bleed)*py};
 });
}
export function isPrecut(s){return s.media==='square'||s.media==='circle';}
export function stickerType(item){return item?.stickerType??'photo';}
export function stickerComplete(item){const type=stickerType(item);return type==='blank'||type==='photo'&&!!item?.file||type==='text'&&!!item?.stickerText?.trim()||type==='qr'&&!!item?.stickerQR?.trim();}
