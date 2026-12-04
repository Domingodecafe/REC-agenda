const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const path=require('node:path');
const {chromium}=require(process.env.REC_PLAYWRIGHT || 'playwright');
const root=path.resolve(process.argv[2] || process.cwd());
const types={'html':'text/html; charset=utf-8','js':'application/javascript; charset=utf-8','css':'text/css; charset=utf-8','svg':'image/svg+xml','webmanifest':'application/manifest+json'};
const names=new Set(['index.html','app.js','styles.css','manifest.webmanifest','sw.js','icon.svg','recorder.js','rec-capture.js','rec-encoder.js','lame-1.2.1.min.js']);
(async()=>{
const server=http.createServer((req,res)=>{
  const name=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';
  if(name==='legacy-fixture'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end('<!doctype html><title>Fixture</title>');return;}
  if(!names.has(name)){res.writeHead(404).end();return;}
  res.writeHead(200,{'Content-Type':types[name.split('.').pop()]});
  fs.createReadStream(path.join(root,name)).pipe(res);
});
let browser;
try{
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  const url='http://localhost:'+server.address().port;
  browser=await chromium.launch({executablePath:process.env.REC_CHROME||undefined,headless:true,args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
  const ctx=await browser.newContext({acceptDownloads:true,viewport:{width:430,height:900},permissions:['microphone']});
  const page=await ctx.newPage(), errors=[], external=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',req=>{if(!req.url().startsWith(url)&&!req.url().startsWith('blob:'))external.push(req.url());});
  await page.goto(url);
  assert.equal(await page.title(),'Agenda REC');
  const manifest=await (await page.request.get(url+'/manifest.webmanifest')).json();
  assert.equal(manifest.id,'/agenda-rec-app');
  await page.evaluate(()=>localStorage.setItem('agenda-1-0-state','SENTINELA_ORIGINAL'));
  await page.locator('#fab').click();
  assert.equal(await page.locator('#open-recorder').isVisible(),false);
  const fixture='Paciente Fict'+String.fromCharCode(237)+'cio';
  await page.locator('#appointment-client').fill(fixture);
  const date=await page.locator('#appointment-date').inputValue();
  const filename=date+' - '+fixture+'.mp3';
  await page.locator('#appointment-form button[type=submit]').click();
  await page.locator('#appointment-dialog').waitFor({state:'hidden'});
  const appointment=()=> page.locator('[data-event-id]').filter({hasText:fixture}).first();
  await appointment().click();
  await page.locator('#open-recorder').click();
  const status=()=>page.locator('#rec-status');
  assert.equal(await page.locator('#rec-filename').textContent(),filename);
  assert.equal(await page.locator('#rec-start').isEnabled(),false);
  assert.equal(await page.locator('#rec-quiet-boost').isChecked(),true);
  await page.locator('#rec-check').check();
  await page.locator('#rec-start').click();
  await page.waitForFunction(()=>document.querySelector('#rec-dot').dataset.state==='recording');
  await page.waitForFunction(()=>document.querySelector('#rec-timer').textContent!=='00:00');
  await page.locator('#rec-pause').click();
  await page.waitForTimeout(350);
  const paused=await page.locator('#rec-timer').textContent();
  await page.waitForTimeout(1250);
  assert.equal(await page.locator('#rec-timer').textContent(),paused);
  await page.locator('#rec-pause').click();
  await page.waitForFunction(p=>document.querySelector('#rec-timer').textContent!==p,paused);
  await page.locator('#rec-stop').click();
  await page.getByRole('button',{name:'Baixar MP3'}).waitFor();
  assert.match(await status().textContent(),/MP3 guardado/);
  await page.waitForFunction(()=>Number.isFinite(document.querySelector('#rec-list audio')?.duration));
  const duration=await page.locator('#rec-list audio').evaluate(a=>a.duration);
  assert.ok(duration>=2&&duration<6,duration);
  const pending=page.waitForEvent('download');
  await page.getByRole('button',{name:'Baixar MP3'}).click();
  const dl=await pending;
  assert.equal(dl.suggestedFilename(),filename);
  const file=fs.readFileSync(await dl.path());
  assert.equal(file[0],255);assert.equal(file[1]&224,224);
    assert.equal((file[1]>>3)&3,3,'MPEG-1');
  assert.equal((file[2]>>4)&15,7,'96 kbps MP3 frame');
  assert.equal((file[2]>>2)&3,0,'44.1 kHz MP3 frame');
  assert.ok(Math.abs(file.length/duration-12000)<600,file.length);
  await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
  await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
  await ctx.setOffline(true);
  await page.reload({waitUntil:'load'});
  await appointment().click();
  await page.locator('#open-recorder').click();
  await page.getByRole('button',{name:'Baixar MP3'}).waitFor();
  assert.equal(await page.evaluate(()=>localStorage.getItem('agenda-1-0-state')),'SENTINELA_ORIGINAL');
  assert.equal(await page.locator('#rec-list strong').textContent(),filename);
  await page.locator('#rec-quality').selectOption('compact');
  await page.locator('#rec-quiet-boost').uncheck();
  await page.locator('#rec-check').check();
  await page.locator('#rec-start').click();
  await page.waitForFunction(()=>document.querySelector('#rec-timer').textContent!=='00:00');
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'));});
  await page.waitForFunction(()=>document.querySelectorAll('#rec-list audio').length===2);
  assert.match(await status().textContent(),/saiu de primeiro plano/);
  await page.evaluate(()=>{delete document.hidden;});
  const compactPending=page.waitForEvent('download');
  await page.getByRole('button',{name:'Baixar MP3'}).first().click();
  const compact=fs.readFileSync(await (await compactPending).path());
  assert.equal((compact[1]>>3)&3,2,'MPEG-2');
  assert.equal((compact[2]>>4)&15,6,'48 kbps MP3 frame');
  assert.equal((compact[2]>>2)&3,1,'24 kHz MP3 frame');
  await page.locator('#rec-close').click();
  await page.locator('#appointment-dialog .close-button').click();
  await page.locator('#open-rec-archive').click();
  await page.waitForFunction(()=>document.querySelectorAll('#rec-list audio').length===2);
  assert.equal(await page.locator('#rec-start').isVisible(),false);
  page.once('dialog',prompt=>prompt.accept());
  await page.getByRole('button',{name:'Remover do app'}).first().click();
  await page.waitForFunction(()=>document.querySelectorAll('#rec-list audio').length===1);
  assert.deepEqual(errors,[]);
  assert.deepEqual(external,[]);
  console.log('UI: saved fictitious appointment; fake microphone, pause/resume, MP3 download, reopen and capture offline after reload, foreground interruption, audio archive and local removal, isolated original key and no external requests.');
  console.log('Short MP3: '+file.length+' bytes, browser duration '+duration.toFixed(2)+' s.');
  const long=await page.evaluate(()=>new Promise((resolve,reject)=>{
    const worker=new Worker('./rec-encoder.js?v=rec7');
    const timeout=setTimeout(()=>{worker.terminate();reject(new Error('50-minute encoding timeout'));},90000);
    worker.onerror=()=>{clearTimeout(timeout);reject(new Error('long encoder load failed'));};
    let left=44100*3000, size=0;
    function send(){
      if(!left){worker.postMessage({type:'finish'});return;}
      const samples=Math.min(left,115200);left-=samples;const pcm=new Int16Array(samples);
      for(let i=0;i<samples;i++)pcm[i]=(i%48<24?2000:-2000);
      worker.postMessage({type:'pcm',pcm},[pcm.buffer]);
    }
    worker.onmessage=({data})=>{
      if(data.type==='ready'||data.type==='progress')send();
      if(data.type==='chunk')size+=data.blob.size;
      if(data.type==='done'){clearTimeout(timeout);worker.terminate();resolve({seconds:data.seconds,size:size+(data.blob?.size||0),type:data.blob?.type});}
      if(data.type==='error'){clearTimeout(timeout);worker.terminate();reject(new Error('long encoding error'));}
    };
    worker.postMessage({type:'start',rate:44100,kbps:96});
  }));
  assert.equal(long.seconds,3000);assert.equal(long.type,'audio/mpeg');assert.ok(long.size>=35900000&&long.size<36100000);
  console.log('50-minute simulated encoder input: '+JSON.stringify(long));

  async function startFixture(p){
    await p.locator('[data-event-id]').filter({hasText:fixture}).first().click();
    await p.locator('#open-recorder').click();
    await p.locator('#rec-check').check();
    await p.locator('#rec-start').click();
    await p.waitForFunction(()=>document.querySelector('#rec-dot').dataset.state==='recording');
  }
  await page.locator('#rec-close').click();
  await startFixture(page);
  await page.waitForFunction(()=>/^Salvo neste aparelho: 00:08/.test(document.querySelector('#rec-saved').textContent));
  const session=await ctx.newCDPSession(page);
  const crashed=page.waitForEvent('crash');
  const crashCommand=session.send('Page.crash').catch(()=>{});
  await crashed;
  await page.close({runBeforeUnload:false});
  await crashCommand;
  const recovered=await ctx.newPage();
  recovered.on('pageerror',e=>errors.push(e.message));
  await recovered.goto(url);
  await recovered.getByRole('button',{name:/1 para recuperar/}).click();
  await recovered.waitForFunction(()=>Number.isFinite(document.querySelector('#rec-list audio')?.duration));
  assert.match(await recovered.locator('#rec-list small').first().textContent(),/Interrompida.*00:08 salvo/);
  const recoveredDuration=await recovered.locator('#rec-list audio').first().evaluate(a=>a.duration);
  assert.ok(recoveredDuration>=7.9&&recoveredDuration<8.5,recoveredDuration);
  const recoveredDownload=recovered.waitForEvent('download');
  await recovered.getByRole('button',{name:'Baixar MP3'}).first().click();
  const recoveredFile=await recoveredDownload;
  assert.match(recoveredFile.suggestedFilename(),/ \(2\)\.mp3$/);
  const raw=fs.readFileSync(await recoveredFile.path());
  assert.equal(raw[0],255);
  const decodedDuration=await recovered.locator('#rec-list audio').first().evaluate(async a=>{
    const audio=new AudioContext();
    try{return (await audio.decodeAudioData(await (await fetch(a.src)).arrayBuffer())).duration;}
    finally{await audio.close();}
  });
  assert.ok(decodedDuration>=7.9&&decodedDuration<8.5,decodedDuration);
  await recovered.locator('#rec-close').click();
  await startFixture(recovered);
  await recovered.waitForFunction(()=>/^Salvo neste aparelho: 00:04/.test(document.querySelector('#rec-saved').textContent));
  await recovered.evaluate(()=>{
    const add=IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add=function(...args){
      if(this.name==='chunks')throw new DOMException('Synthetic full disk','QuotaExceededError');
      return add.apply(this,args);
    };
  });
  await recovered.waitForFunction(()=>document.querySelector('#rec-status').textContent.includes('Espaço insuficiente'));
  assert.equal(await recovered.locator('#rec-timer').textContent(),'00:04');
  await recovered.waitForFunction(()=>document.querySelector('#rec-list small')?.textContent.includes('00:04 salvo'));
  assert.match(await recovered.locator('#rec-list strong').first().textContent(),/ \(3\)\.mp3$/);
  await recovered.locator('#rec-close').click();
  await recovered.locator('#appointment-dialog .close-button').click();
  const muted=await ctx.newPage();
  await muted.addInitScript(()=>{
    const gum=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia=async constraints=>{
      const stream=await gum(constraints);
      window.fixtureTrack=stream.getAudioTracks()[0];
      return stream;
    };
  });
  await muted.goto(url);
  await startFixture(muted);
  await muted.waitForFunction(()=>document.querySelector('#rec-timer').textContent!=='00:00');
  await muted.evaluate(()=>window.fixtureTrack.dispatchEvent(new Event('mute')));
  await muted.waitForFunction(()=>document.querySelector('#rec-status').textContent.includes('O microfone foi interrompido')&&document.querySelector('#rec-status').textContent.includes('MP3 guardado'));
  assert.match(await muted.locator('#rec-list small').first().textContent(),/Interrompida/);

  // A legacy version-1 database stays usable after the schema upgrade.
  const legacyCtx=await browser.newContext();
  const legacy=await legacyCtx.newPage();
  await legacy.goto(url+'/legacy-fixture');
  await legacy.evaluate(bytes=>new Promise((resolve,reject)=>{
    const open=indexedDB.open('agenda-rec-audio-v1',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('recordings',{keyPath:'id'}).createIndex('appointment','appointment');
    open.onerror=()=>reject(open.error);
    open.onsuccess=()=>{
      const db=open.result,tx=db.transaction('recordings','readwrite');
      tx.objectStore('recordings').add({id:'legacy-fixture',appointment:'fixture',name:'Arquivo fictício da versão anterior.mp3',createdAt:Date.now(),seconds:2,blob:new Blob([new Uint8Array(bytes)],{type:'audio/mpeg'})});
      tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>reject(tx.error);
    };
  }),Array.from(file));
  await legacy.goto(url);
  await legacy.locator('#open-rec-archive').click();
  await legacy.waitForFunction(()=>Number.isFinite(document.querySelector('#rec-list audio')?.duration));
  assert.match(await legacy.locator('#rec-list strong').textContent(),/versão anterior/);
  await legacyCtx.close();
  assert.deepEqual(errors,[]);
  console.log('Recovery: crashed renderer offline; decoded and downloaded '+decodedDuration.toFixed(2)+' s from two checkpoints. Simulated full storage stopped recording and retained the previous checkpoint in a separate MP3.');

}finally{
 if(browser) await browser.close();
 await new Promise(resolve=>server.close(resolve));
}
})().catch(e=>{console.error(e);process.exitCode=1;});