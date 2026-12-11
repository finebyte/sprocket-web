import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import jsQR from 'jsqr';
import {qrMatrix} from '../app/qr.mjs';
import {spawn} from 'node:child_process';
for(const payload of ['a','https://example.com/longer-path','Café €','x'.repeat(105)]){
 const m=qrMatrix(payload),scale=8,w=(m.length+8)*scale,data=new Uint8ClampedArray(w*w*4).fill(255);
 for(let y=0;y<m.length;y++)for(let x=0;x<m.length;x++)if(m[y][x])for(let j=0;j<scale;j++)for(let i=0;i<scale;i++){const k=(((y+4)*scale+j)*w+(x+4)*scale+i)*4;data[k]=data[k+1]=data[k+2]=0;}
 assert.equal(jsQR(data,w,w)?.data,payload,'independent QR decoder');
}
const server=spawn('python3',['-m','http.server','8765','--bind','127.0.0.1'],{stdio:'ignore'});
let browser;
try{
 for(let i=0;i<40;i++){try{if((await fetch('http://127.0.0.1:8765/')).ok)break;}catch{}await new Promise(r=>setTimeout(r,250));}
 browser=await chromium.launch({headless:true});
 const context=await browser.newContext({serviceWorkers:'block'});
 await context.addInitScript(()=>{
  const mock={calls:[],device:'printer-A',fail:false,outOfRange:false,chooserCalls:0,connects:0,disconnects:0};
  window.fake=mock;
  const make=id=>{
   const d=new EventTarget(),rx=new EventTarget();
   Object.defineProperties(d,{id:{value:id},name:{value:'HP Sprocket 200 ('+id+')'}});
   rx.startNotifications=async()=>{};
   let total=0,received=0;
   const emit=b=>{const data=Uint8Array.of(129,...b);rx.value=new DataView(data.buffer);rx.dispatchEvent(new Event('characteristicvaluechanged'));};
   const le=v=>[v&255,v>>>8&255,v>>>16&255,v>>>24&255];
   const tx={properties:{write:true},writeValueWithResponse:async f=>{
    const cmd=f[1];mock.calls.push(cmd);
    if(cmd===10)emit([11,1,2,2,0]);
    else if(cmd===36)emit([37,232,3,33]);
    else if(cmd===44)emit([45]);
    else if(cmd===8){const tag=f[2];emit([9,tag,...({3:[94],2:[1],4:[0],5:[0,0],7:[1]}[tag])]);}
    else if(cmd===12){total=new DataView(f.buffer,f.byteOffset,f.byteLength).getUint32(3,true);received=0;emit([13,7,1,0]);}
    else if(cmd===14){received+=f.length-3;if(mock.fail)throw Error('Fake connection failure');emit([15,7,received===total?2:1,...le(received),...le(total)]);}
    else throw Error('Unexpected command');
   }};
   const service={getCharacteristic:async uuid=>uuid.endsWith('de55b3f9051e')?tx:rx};
   d.gatt={connected:false,connect:async()=>{mock.connects++;if(mock.outOfRange)throw new DOMException('Bluetooth Device is no longer in range.','NetworkError');d.gatt.connected=true;return {getPrimaryService:async()=>service};},disconnect:()=>{mock.disconnects++;d.gatt.connected=false;d.dispatchEvent(new Event('gattserverdisconnected'));}};
   return d;
  };
  const a=make('printer-A'),b=make('printer-B');mock.drop=()=>{for(const d of [a,b])if(d.gatt.connected)d.gatt.disconnect();};
  Object.defineProperty(navigator,'bluetooth',{configurable:true,value:{requestDevice:async()=>{mock.chooserCalls++;return mock.device==='printer-A'?a:b;},getDevices:async()=>[a,b]}});
 });
 const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:8765/');
 const ready=async()=>page.waitForFunction(()=>!document.getElementById('simulate').disabled);
 const png=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=360;c.height=500;const x=c.getContext('2d');x.fillStyle='#274b7a';x.fillRect(0,0,360,500);x.fillStyle='#ffd06a';x.fillRect(100,100,150,200);return c.toDataURL('image/png').split(',')[1];});
 const file={name:'test.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')};
 await page.locator('#photo').setInputFiles(file);await ready();
 const photoPanel=await page.locator('.previewcard').evaluate(el=>({w:el.getBoundingClientRect().width,h:el.getBoundingClientRect().height,drop:el.querySelector('.drop').getBoundingClientRect().width}));assert.ok(photoPanel.w<=271&&photoPanel.h<440&&Math.abs(photoPanel.drop-192)<1,JSON.stringify(photoPanel));
 await page.locator('#fill').click();await ready();
 await page.locator('#right').click();await ready();
 await page.locator('#undo').click();await ready();
 await page.locator('#redo').click();await ready();
 await page.locator('#preview').focus();await page.keyboard.press('ArrowLeft');await ready();
 await page.locator('#photo').setInputFiles([file,file]);await ready();assert.equal(await page.locator('#slots button').count(),2);
 await page.locator('[data-kind=labels]').click();await page.locator('#labelText').fill('Kitchen\nTools');await ready();
 await page.locator('#qrOptions').waitFor({state:'hidden'});await page.locator('[data-kind=qr]').click();await page.locator('#qrText').fill('https://example.com');await ready();
 const pixels=await page.locator('#preview').evaluate(async img=>{await img.decode();const c=document.createElement('canvas');c.width=320;c.height=501;const x=c.getContext('2d');x.drawImage(img,0,0,320,501);return Array.from(x.getImageData(0,0,320,501).data);});
 assert.equal(jsQR(Uint8ClampedArray.from(pixels),320,501)?.data,'https://example.com');
 // Pre-cut media: independently edit both slots; cut guides are never baked into JPEG.
 await page.locator('#media').selectOption('circle');
 await page.locator('#stickerType').selectOption('text');await page.locator('#stickerText').fill('Kitchen');
 await page.locator('#slots button').nth(1).click();
 await page.locator('#stickerType').selectOption('qr');await page.locator('#stickerQR').fill('https://example.com');await ready();
 assert.equal(await page.locator('#cutGuides ellipse.cut').count(),2);assert.equal(await page.locator('#cutGuides').isVisible(),true);
 const beforeGuide=await page.locator('#preview').getAttribute('src');
 await page.locator('#showGuides').uncheck();assert.equal(await page.locator('#cutGuides').isVisible(),false);assert.equal(await page.locator('#preview').getAttribute('src'),beforeGuide);
 await page.locator('#showGuides').check();
 const cutPixels=await page.locator('#preview').evaluate(async img=>{await img.decode();const c=document.createElement('canvas');c.width=320;c.height=501;const x=c.getContext('2d');x.drawImage(img,0,0,320,501);return Array.from(x.getImageData(0,0,320,501).data);});
 assert.equal(jsQR(Uint8ClampedArray.from(cutPixels),320,501)?.data,'https://example.com');
 await page.locator('#media').selectOption('square');await ready();assert.equal(await page.locator('#cutGuides rect.cut').count(),2);
 await page.locator('#slots button').nth(0).click();await page.locator('#stickerType').selectOption('photo');await page.locator('#photo').setInputFiles(file);
 await page.locator('#duplicateSticker').click();await ready();assert.match(await page.locator('#slots button').nth(1).textContent(),/photo/);
 await page.locator('#media').selectOption('standard');await ready();assert.equal(await page.locator('#cutGuides').isVisible(),false);
 await page.locator('summary').filter({hasText:'Saved layouts'}).click();await page.locator('#saveTemplate').click();
 await page.locator('#templateName').fill('QR layout');await page.locator('#templateDialog button[value=save]').click();
 await page.locator('#download').click();
 await page.locator('.diagnostics summary').click();await page.locator('#simulate').click();await page.waitForFunction(()=>document.getElementById('result').textContent.includes('Simulation passed'));
 assert.equal(await page.evaluate(()=>fake.calls.length),0);
 await page.locator('#check').click();await page.waitForFunction(()=>document.getElementById('result').textContent.includes('Printer checked'));await ready();
 assert.match(await page.locator('#statusDetail').textContent(),/^Connected/);
 const connected=await page.evaluate(()=>({connects:fake.connects,disconnects:fake.disconnects}));
 await page.locator('#check').click();await page.waitForFunction(()=>document.getElementById('result').textContent.includes('Printer checked'));
 assert.equal(await page.evaluate(()=>fake.connects),connected.connects);assert.equal(await page.evaluate(()=>fake.disconnects),connected.disconnects);
 // One click is the deliberate print action. No review modal.
 const paper=await page.locator('#preview').evaluate(el=>{const r=el.getBoundingClientRect(),parent=getComputedStyle(el.parentElement);return {w:r.width,h:r.height,background:parent.backgroundColor,border:parent.borderTopWidth,padding:parent.paddingTop};});
 assert.ok(Math.abs(paper.w-192)<1&&Math.abs(paper.h-288)<1);assert.equal(paper.background,'rgba(0, 0, 0, 0)');assert.equal(paper.border,'0px');assert.equal(paper.padding,'0px');
 const panel=await page.locator('.previewcard').evaluate(el=>({w:el.getBoundingClientRect().width,h:el.getBoundingClientRect().height,border:getComputedStyle(el).borderTopWidth,background:getComputedStyle(el).backgroundColor,drop:el.querySelector('.drop').getBoundingClientRect().width}));
 assert.ok(panel.w<=271&&panel.h<440,JSON.stringify(panel));assert.equal(panel.border,'0px');assert.equal(panel.background,'rgba(0, 0, 0, 0)');assert.ok(Math.abs(panel.drop-192)<1);
 await page.locator('#print').click();await page.waitForFunction(()=>document.getElementById('result').textContent.includes('Image transferred'));
 assert.equal(await page.evaluate(()=>fake.calls.filter(c=>c===12).length),1);
 assert.equal(await page.locator('#reviewDialog').count(),0);
 await page.waitForFunction(()=>!document.getElementById('print').disabled);
 await page.locator('#print').click();await page.waitForFunction(()=>document.getElementById('result').textContent.includes('Allow the previous photo'));
 assert.equal(await page.evaluate(()=>fake.calls.filter(c=>c===12).length),1);
 // Advance only the simulated accepted timestamp; no wait and no real hardware.
 await page.evaluate(()=>{const k='sprocket-web:pending:v2',p=JSON.parse(localStorage.getItem(k));p.acceptedAt=new Date(Date.now()-20000).toISOString();localStorage.setItem(k,JSON.stringify(p));});
 await page.locator('#print').click();await page.waitForFunction(()=>document.getElementById('result').textContent.includes('Image transferred'));
 assert.equal(await page.evaluate(()=>fake.calls.filter(c=>c===12).length),2);
 assert.equal(await page.evaluate(()=>fake.connects),connected.connects);assert.equal(await page.evaluate(()=>fake.disconnects),connected.disconnects);
 await page.reload();await page.locator('#recovery').waitFor({state:'visible'});
 await page.waitForFunction(()=>document.getElementById('result').textContent.includes('Remembered printer connected'));
 await page.locator('#printed').click();await page.waitForFunction(()=>document.getElementById('result').textContent.includes('Previous print recorded'));
 await page.locator('#historyOpen').click();assert.match(await page.locator('#historyEntries').textContent(),/Printed/);assert.match(await page.locator('#historyEntries').textContent(),/output unconfirmed/);await page.locator('#historyDialog button[value=cancel]').click();
 await page.locator('#printerOpen').click();await page.locator('#preset').click();await page.locator('#saveCal').click();await page.waitForFunction(()=>document.getElementById('deviceMessage').textContent.includes('saved'));
 await page.evaluate(()=>fake.device='printer-B');await page.locator('#addDevice').click();await page.waitForFunction(()=>document.getElementById('deviceList').selectedOptions[0]?.textContent.includes('printer-B'));assert.equal(await page.locator('#sx').inputValue(),'100');
 await page.locator('#deviceList').selectOption('printer-A');await page.locator('#useDevice').click();assert.equal(await page.locator('#sx').inputValue(),'96');
 await page.locator('#printerDialog button[value=cancel]').click();
 await page.evaluate(()=>{fake.device='printer-A';fake.outOfRange=true;});
 const before=await page.evaluate(()=>({choosers:fake.chooserCalls,writes:fake.calls.filter(c=>c===12||c===14).length}));
 await page.locator('#check').click();await page.waitForFunction(()=>document.getElementById('result').textContent.includes('Cannot reach the printer'));
 assert.match(await page.locator('#printer').textContent(),/unavailable/);
 await page.evaluate(()=>fake.outOfRange=false);
 await page.locator('#check').click();await page.waitForFunction(()=>document.getElementById('result').textContent.includes('Printer checked'));
 assert.equal(await page.evaluate(()=>fake.chooserCalls),before.choosers+1);
 assert.equal(await page.evaluate(()=>fake.calls.filter(c=>c===12||c===14).length),before.writes);
 assert.match(await page.locator('#statusDetail').textContent(),/^Connected/);
 await page.evaluate(()=>fake.drop());await page.waitForFunction(()=>document.getElementById('printer').textContent.includes('unavailable'));
 const lost=await page.evaluate(()=>fake.calls.filter(c=>c===12||c===14).length);
 await page.locator('#check').click();await page.waitForFunction(()=>document.getElementById('result').textContent.includes('Printer checked'));
 assert.equal(await page.evaluate(()=>fake.calls.filter(c=>c===12||c===14).length),lost);
 await page.locator('#disconnect').click();assert.match(await page.locator('#statusDetail').textContent(),/^Disconnected/);
 assert.deepEqual(errors,[]);console.log('Browser flow passed; independent QR decoder passed; zero physical printer writes.');
}finally{await browser?.close();server.kill();}
