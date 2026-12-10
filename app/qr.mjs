// Small local QR byte-mode encoder, versions 1–5, ECC L, mask 0.
// Supports UTF-8 with ECI 26. No network, no payload persistence.
const SPECS=[[19,7],[34,10],[55,15],[80,20],[108,26]];
function mul(a,b){let p=0;while(b){if(b&1)p^=a;b>>=1;a=(a<<1)^((a&128)?0x11d:0);}return p;}
function parity(data,n){let poly=[1],root=1;for(let i=0;i<n;i++){const next=Array(poly.length+1).fill(0);for(let j=0;j<poly.length;j++){next[j]^=poly[j];next[j+1]^=mul(poly[j],root);}poly=next;root=mul(root,2);}
 const work=[...data,...Array(n).fill(0)];for(let i=0;i<data.length;i++){const x=work[i];for(let j=0;j<poly.length;j++)work[i+j]^=mul(poly[j],x);}return work.slice(data.length);}
export function qrMatrix(text){
 const bytes=new TextEncoder().encode(text);if(!bytes.length)throw Error('Enter QR content first.');
 const idx=SPECS.findIndex(([d])=>12+4+8+bytes.length*8<=d*8);if(idx<0)throw Error('QR text is too long (maximum 105 UTF-8 bytes).');
 const version=idx+1,[capacity,ecc]=SPECS[idx],bits=[];
 const add=(v,n)=>{for(let i=n-1;i>=0;i--)bits.push((v>>>i)&1);};
 add(7,4);add(26,8);add(4,4);add(bytes.length,8);for(const b of bytes)add(b,8);
 add(0,Math.min(4,capacity*8-bits.length));while(bits.length%8)bits.push(0);
 const data=[];for(let i=0;i<bits.length;i+=8)data.push(bits.slice(i,i+8).reduce((a,b)=>a*2+b,0));
 while(data.length<capacity)data.push((data.length-Math.ceil(bits.length/8))%2?17:236);
 const stream=[...data,...parity(data,ecc)].flatMap(v=>Array.from({length:8},(_,i)=>(v>>>(7-i))&1));
 const n=17+version*4,m=Array.from({length:n},()=>Array(n).fill(null));
 const put=(x,y,v)=>{if(x>=0&&x<n&&y>=0&&y<n)m[y][x]=v?1:0;};
 const finder=(cx,cy)=>{for(let y=-4;y<=4;y++)for(let x=-4;x<=4;x++){const r=Math.max(Math.abs(x),Math.abs(y));put(cx+x,cy+y,r!==2&&r!==4);}};
 finder(3,3);finder(n-4,3);finder(3,n-4);
 for(let i=8;i<n-8;i++){put(i,6,i%2===0);put(6,i,i%2===0);}
 if(version>1){const a=n-7;for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++)put(a+x,a+y,Math.max(Math.abs(x),Math.abs(y))!==1);}
 // ECC L format data 01, mask 000; BCH XOR mask. Fixed format 0x77c4.
 const fmt=0x77c4,bit=i=>(fmt>>>i)&1;
 for(let i=0;i<6;i++)put(8,i,bit(i));put(8,7,bit(6));put(8,8,bit(7));put(7,8,bit(8));for(let i=9;i<15;i++)put(14-i,8,bit(i));
 for(let i=0;i<8;i++)put(n-1-i,8,bit(i));for(let i=8;i<15;i++)put(8,n-15+i,bit(i));put(8,n-8,1);
 let k=0,up=true;for(let right=n-1;right>=1;right-=2){if(right===6)right=5;for(let i=0;i<n;i++){const y=up?n-1-i:i;for(let x=right;x>=right-1;x--){if(m[y][x]!==null)continue;put(x,y,(stream[k++]??0)^((x+y)%2===0?1:0));}}up=!up;}
 if(k<stream.length)throw Error('QR capacity mismatch');
 return m;
}
