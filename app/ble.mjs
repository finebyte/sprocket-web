import {sendPrint} from '../experiments/dry-run/virtual.mjs';
import {readyCheck,sessionSupported} from '../experiments/live-print/guard.mjs';
const SERVICE='6822d239-7b61-4718-bdc1-189221946209',TX='6822d239-7b61-4718-bdc1-de55b3f9051e',RX='6822d239-7b61-4718-bdc1-772fa9983658';
export async function choosePrinter(){
 const device=await navigator.bluetooth.requestDevice({filters:[{namePrefix:'HP Sprocket 200'},{namePrefix:'HP sprocket 200'}],optionalServices:[SERVICE]});
 if(!/^HP sprocket 200(?:\s*\(|$)/i.test(device.name||''))throw Error('Select HP Sprocket 200 only');
 return device;
}
function bounded(p,ms,label){let timer;return Promise.race([p,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label+' timeout')),ms);})]).finally(()=>clearTimeout(timer));}
function same(a,b){return a.length===b.length&&a.every((v,i)=>v===b[i]);}
export async function openPrinter(device,log=()=>{},onDisconnect=()=>{}){
 let pending=null,rx,ended=false,armed=false,supported=false,running=false;
 function close(){
  if(ended)return;ended=true;pending?.reject(Error('GATT disconnected'));
  rx?.removeEventListener('characteristicvaluechanged',notify);
  device.removeEventListener('gattserverdisconnected',disconnect);
  if(device.gatt.connected)device.gatt.disconnect();
 }
 const disconnect=()=>{if(ended)return;close();onDisconnect();};
 const notify=e=>{
  const v=e.target.value,b=new Uint8Array(v.buffer,v.byteOffset,v.byteLength);
  if(!pending)return;
  if(b.length===1&&b[0]===0)return;
  if(b.length<2||b[0]!==129){pending.reject(Error('Unexpected BLE frame'));return;}
  const body=b.slice(1);
  if(body[0]===1){
   if(body.length!==3||body[1]!==pending.command){pending.reject(Error('Unexpected printer error response'));return;}
   const error=Error('Printer rejected command '+body[1]+' code '+body[2]);
   error.command=body[1];error.code=body[2];pending.reject(error);return;
  }
  if(body[0]!==pending.expected){pending.reject(Error('Unexpected response command '+body[0]));return;}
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
   if(!expected||([12,14].includes(cmd)&&!armed)||pending||ended)throw Error('Command blocked');
   let resolve,reject;const reply=new Promise((a,b)=>{resolve=a;reject=b;});
   pending={resolve,reject,expected,command:cmd};
   if(cmd===12)log('PRINT_START: '+Array.from(frame,b=>b.toString(16).padStart(2,'0')).join(' ')+'; JPEG '+new DataView(frame.buffer,frame.byteOffset,frame.byteLength).getUint32(3,true)+' bytes');
   try{const [,response]=await bounded(Promise.all([Promise.resolve().then(()=>tx.writeValueWithResponse(frame)),reply]),12000,'command 0x'+cmd.toString(16));return [response];}
   catch(e){close();throw e;}finally{pending=null;}
  }
  async function request(b){return (await exchange([Uint8Array.of(129,...b)]))[0].slice(1);}
  const cfg=await request([10,1,0]);
  if(!same(cfg,[11,1,2,2,0]))throw Error('Unexpected interface configuration');
  const setup=await request([36,0,16]);
  if(setup.length!==4||setup[0]!==37)throw Error('Unexpected session response shape');
  const negotiated=setup[1]+256*setup[2];supported=sessionSupported(negotiated,setup[3]);
  log('Session: '+negotiated+' bytes, field 0x'+setup[3].toString(16));
  async function status(tag,width=1){
   const b=await request([8,tag]);if(b.length!==width+2||b[1]!==tag)throw Error('Invalid status '+tag);
   return b[2]+(width===2?256*b[3]:0);
  }
  async function inspect(){
   const s={battery:await status(3),status:await status(2),progress:await status(4),job:await status(5,2),queue:await status(7),jobs:(await request([44])).length-1,supported};
   log('Status: '+s.battery+'% battery, state '+s.status+', progress '+s.progress+', active job '+(s.job?'yes':'no')+', queue '+s.queue+', list '+s.jobs+' bytes');
   return s;
  }
  // Each explicit operation may submit at most one print. No overlapping status or print commands.
  async function run(operation){
   if(ended||!device.gatt.connected||running)throw Error('Printer session unavailable or busy');
   running=true;let used=false,active=true;
   const checkActive=()=>{if(!active||ended)throw Error('Printer operation expired');};
   async function checkedInspect(){checkActive();return inspect();}
   async function print(input,reserve,onProgress){
    checkActive();if(used||!supported)throw Error('Unsupported session or already used');
    used=true;readyCheck(await inspect());reserve();armed=true;
    try{return await sendPrint(input,exchange,{cap:244,limit:1000,onProgress});}
    catch(e){close();throw e;}finally{armed=false;}
   }
   try{return await operation({inspect:checkedInspect,print});}
   finally{active=false;running=false;}
  }
  return {run,close,get connected(){return !ended&&device.gatt.connected;}};
 }catch(e){close();throw e;}
}
export async function withPrinter(device,operation,log=()=>{}){
 const session=await openPrinter(device,log);
 try{return await session.run(operation);}finally{session.close();}
}
export function isReady(s){try{readyCheck(s);return s.supported===true;}catch{return false;}}
