import {encode, Decoder, battery, limit} from './protocol.mjs';
const byId = id => document.getElementById(id);
const connect=byId('connect'), stop=byId('stop'), output=byId('log');
const native=byId('native');
let active;
const log = msg => { output.textContent += new Date().toISOString()+' '+msg+'\n'; };
const hex = n => '0x'+n.toString(16).padStart(2,'0');
function timeout(promise, ms, label) {
  let timer;
  return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label+': timeout')),ms);})]).finally(()=>clearTimeout(timer));
}
stop.onclick=()=>{ if(active){active.stopped=true; active.reader?.cancel().catch(()=>{}); active.writer?.abort().catch(()=>{}); log('Disconnect requested');} };
byId('copy').onclick=async()=>{try{await navigator.clipboard.writeText(output.textContent);}catch{log('Clipboard unavailable; select and copy manually.');}};
connect.onclick=()=>run(false);
if(native) native.onclick=()=>run(true);
async function run(useNative){
  if(active) return;
  output.textContent='';
  if(!navigator.serial){log('Web Serial unavailable; use desktop Chrome on localhost or HTTPS.');return;}
  const s={stopped:false}; active=s; connect.disabled=true; if(native) native.disabled=true; stop.disabled=false;
  let stage='chooser';
  try {
    s.port=await navigator.serial.requestPort(useNative ? {} : {filters:[{bluetoothServiceClassId:0x1101}]});
    if(s.stopped) throw Error('Cancelled');
    const info=s.port.getInfo();
    if(useNative){
      if(info.bluetoothServiceClassId!==undefined || info.usbVendorId!==undefined || info.usbProductId!==undefined) throw Error('Not the macOS callout serial port; choose cu.HPSprocket200…');
      if(!window.confirm('Confirm you selected the cu.HPSprocket200… entry, not another serial device. Only then will the status commands be sent.')) throw Error('Cancelled');
      log('macOS callout port selected (user confirmed)');
    }else{
      const id=info.bluetoothServiceClassId;
      if(id!==0x1101 && String(id).toLowerCase()!=='00001101-0000-1000-8000-00805f9b34fb') throw Error('Selected port not confirmed as SPP');
      log('SPP service selected');
    }
    stage='open';
    await s.port.open({baudRate:115200}); s.opened=true;
    log('Port opened');
    if(s.stopped) throw Error('Cancelled');
    s.reader=s.port.readable.getReader(); s.writer=s.port.writable.getWriter();
    const decoder=new Decoder(), queue=[];
    if(useNative){
      stage='settling'; log('Allowing 1500ms for underlying RFCOMM connection');
      await new Promise(resolve=>setTimeout(resolve,1500));
      if(s.stopped) throw Error('Cancelled');
    }
    async function request(bytes, expected) {
      if(s.stopped) throw Error('Cancelled');
      if(queue.length) throw Error('Unexpected queued response');
      log('TX command '+hex(bytes[0]));
      await timeout(s.writer.write(encode(Uint8Array.from(bytes))),5000,'write');
      log('TX stream write completed (not a printer ACK)');
      const body=await timeout((async()=>{
        while(!queue.length){ const r=await s.reader.read(); if(r.done || s.stopped) throw Error('Disconnected'); log('RX stream chunk: '+r.value.length+' bytes'); queue.push(...decoder.push(r.value)); }
        return queue.shift();
      })(),12000,'response');
      log('RX command '+hex(body[0])+', length '+body.length);
      if(body[0]===1) throw Error('Printer rejected command '+hex(bytes[0])+(body.length===3?' (error '+hex(body[2])+')':''));
      if(body[0]!==expected) throw Error('Unexpected response command');
      return body;
    }
    stage='IF_CONFIG'; const cfg=await request([0x0a,0x02],0x0b);
    if(![7,8].includes(cfg.length)) throw Error('Unexpected configuration response length: '+cfg.length);
    log('Configuration accepted ('+cfg.length+' bytes; address omitted)');
    stage='CONN_SETUP'; const n=limit(await request([0x24,0x00,0x10],0x25)); log('Negotiated target size: '+n+' bytes');
    stage='RD_STATUS'; const pct=battery(await request([0x08,0x03],0x09)); log('Battery: '+pct+'%'); log('Connection and status read succeeded. Verify battery against HP app and repeat connection.');
  }catch(e){log(stage+': '+(e.name || 'Error')+': '+String(e.message).replace(/(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}/gi,'[redacted address]'));}
  finally{
    s.stopped=true;
    if(s.reader){try{await s.reader.cancel();}catch{} try{s.reader.releaseLock();}catch{}}
    if(s.writer){try{await s.writer.abort();}catch{} try{s.writer.releaseLock();}catch{}}
    if(s.opened){try{await s.port.close();log('Port closed');}catch{log('Port close failed; reload or power-cycle before retrying.');}}
    active=undefined; connect.disabled=false; if(native) native.disabled=false; stop.disabled=true;
  }
};
