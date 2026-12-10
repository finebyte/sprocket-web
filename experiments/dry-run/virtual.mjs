export function fragment(body, cap=244) {
 if(!(body instanceof Uint8Array)||!body.length||body.length>4096||!Number.isInteger(cap)||cap<2||cap>244)throw Error("Invalid frame input");
 const count=Math.ceil(body.length/(cap-1));if(count>127)throw Error("Too many fragments");
 return Array.from({length:count},(_,i)=>Uint8Array.of((i+1)|(i===count-1?128:0),...body.slice(i*(cap-1),(i+1)*(cap-1))));
}

export function assemble(frames) {
 if(!frames.length||frames.length>127)throw Error("Invalid frame count");
 const bytes=[];frames.forEach((f,i)=>{if(f.length<2||f[0]!==((i+1)|(i===frames.length-1?128:0)))throw Error("Invalid fragment order or final flag");bytes.push(...f.slice(1));if(bytes.length>4096)throw Error("Message too long");});return Uint8Array.from(bytes);
}

export function startMessage(size) {
 if(!Number.isInteger(size)||size<1||size>5000000)throw Error("Invalid image size");
 const b=new Uint8Array(6);b.set([12,1]);new DataView(b.buffer).setUint32(2,size,true);return b;
}

export function decodeAck(b,handle,offset,total){
 if(b.length!==11||b[0]!==15||b[1]!==handle)throw Error("Invalid file acknowledgement");
 const d=new DataView(b.buffer,b.byteOffset,b.byteLength),n=d.getUint32(3,true),t=d.getUint32(7,true);
 if(n!==offset||t!==total||b[2]!== (n===total?2:1))throw Error("Unexpected offset, total or status; no retry");
 return n;
}

export function makeVirtualPrinter({cap=244,limit=1000,fault="",faultAt=1}={}) {
 let file=null,received=0,completed=false,writes=0,started=0;
 const exchange=async frames=>{
  // Independent receiver: do not use host fragment/assemble or command helpers.
  let bytes=[];for(let i=0;i<frames.length;i++){
   const frame=frames[i],header=frame[0];
   if(frame.length<2||frame.length>cap||(header&127)!==i+1||Boolean(header&128)!==(i===frames.length-1))throw Error("Virtual peer rejected BLE fragment");
   for(let j=1;j<frame.length;j++)bytes.push(frame[j]);
  }
  if(!bytes.length||bytes.length>limit)throw Error("Virtual peer message size");
  const response=b=>[Uint8Array.of(129,...b)];
  if(bytes[0]===12){
   if(file||bytes.length!==6||bytes[1]!==1)throw Error("Virtual peer invalid or duplicate start");
   const size=bytes[2]+256*bytes[3]+65536*bytes[4]+16777216*bytes[5];
   if(size<1||size>5000000)throw Error("Virtual peer invalid file size");
   file=new Uint8Array(size);started++;
   if(fault==="startLost")throw Error("Simulated lost start response");
   return response([13,7,1,0]);
  }
  if(bytes[0]!==14||!file||completed||bytes[1]!==7||bytes.length<3||received+bytes.length-2>file.length)throw Error("Virtual peer rejected file data");
  writes++;
  if(fault==="beforeWrite"&&writes===faultAt)throw Error("Simulated disconnect before write");
  file.set(bytes.slice(2),received);received+=bytes.length-2;completed=received===file.length;
  if((fault==="afterWrite"&&writes===faultAt)||(fault==="finalLost"&&completed))throw Error("Simulated disconnect after accepting bytes");
  let n=received,t=file.length,status=completed?2:1,handle=7;
  if(writes===faultAt){if(fault==="offset")n--;if(fault==="total")t++;if(fault==="status")status=4;if(fault==="handle")handle=9;if(fault==="earlyComplete")status=2;}
  const le=v=>[v&255,(v>>>8)&255,(v>>>16)&255,(v>>>24)&255];
  return response([15,handle,status,...le(n),...le(t)]);
 };
 return {exchange,inspect:()=>({bytes:file?.slice(0,received),received,completed,writes,started})};
}

export async function sendPrint(jpeg,exchange,{cap=244,limit=1000,chunk,onProgress=()=>{}}={}){
 if(!(jpeg instanceof Uint8Array)||jpeg.length<4||jpeg[0]!==255||jpeg[1]!==216||jpeg.at(-2)!==255||jpeg.at(-1)!==217)throw Error("Expected JPEG markers");
 const size=chunk??Math.min(cap-3,limit-2);
 if(!Number.isInteger(size)||size<1||size>limit-2)throw Error("Invalid chunk size");
 const call=async b=>assemble(await exchange(fragment(b,cap)));
 const start=await call(startMessage(jpeg.length));
 if(start.length!==4||start[0]!==13||start[1]===0)throw Error("Unexpected start response");
 const handle=start[1];let offset=0;
 while(offset<jpeg.length){
  const data=jpeg.slice(offset,offset+size);
  offset=decodeAck(await call(Uint8Array.of(14,handle,...data)),handle,offset+data.length,jpeg.length);
  onProgress(offset,jpeg.length);
 }
 return offset;
}

export async function simulatePrint(jpeg,{cap=244,limit=1000,chunk,fault="",faultAt=1,onProgress=()=>{}}={}){
 const peer=makeVirtualPrinter({cap,limit,fault,faultAt});
 try{
  await sendPrint(jpeg,peer.exchange,{cap,limit,chunk,onProgress});
  const result=peer.inspect();
  if(!result.completed||result.bytes.length!==jpeg.length||!result.bytes.every((v,i)=>v===jpeg[i]))throw Error("Reconstructed image mismatch");
  return {...result,outcome:"simulated transfer complete"};
 }catch(e){return {...peer.inspect(),outcome:"stopped; no retry",error:String(e.message)};}
}
