const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const path=require('node:path');
const {chromium}=require(process.env.REC_PLAYWRIGHT||'playwright');
const baseDir=__dirname;
const PUBLIC=new Set(['index.html','app.js','styles.css','manifest.webmanifest','sw.js','icon.svg','recorder.js','rec-drive.js','rec-capture.js','rec-encoder.js','lame-1.2.1.min.js']);
const types={html:'text/html',js:'application/javascript',css:'text/css',svg:'image/svg+xml',webmanifest:'application/manifest+json'};
const folder='1P1UpUog4jpmXGtDUmjR4f2u7LJFV_kkR';
const state={folder,selected:'wrong-folder',shared:false,failAfterReceipt:false,failChunkOnce:false,badMetadata:false,
  generated:0,creates:0,files:new Map(),sessions:new Map(),requests:[]};
const reply=(status,json=null,headers={})=>({status,json,headers});
async function simulate(request){
  const {url,method,headers,size,body}=request;
  state.requests.push(request);
  const u=new URL(url);
  assert.equal(headers.authorization,'Bearer synthetic-test-token');
  if(u.pathname==='/drive/v3/files/'+folder)return reply(200,{
    id:folder,name:'Relatorios Clientes',mimeType:'application/vnd.google-apps.folder',
    ownedByMe:true,shared:state.shared,trashed:false,capabilities:{canAddChildren:true}});
  if(u.pathname==='/drive/v3/files/generateIds')return reply(200,{ids:['testFile_'+(++state.generated)]});
  if(u.pathname.startsWith('/drive/v3/files/')){
    const f=state.files.get(u.pathname.split('/').pop());
    return f?reply(200,state.badMetadata?{...f,size:'1'}:f):reply(404);
  }
  assert.equal(u.pathname,'/upload/drive/v3/files');
  if(method==='POST'){
    assert.deepEqual(body.parents,[folder]);assert.equal(body.mimeType,'audio/mpeg');
    assert.match(body.name,/\.mp3$/);
    assert.equal(body.name.includes('Paciente Real'),false);
    if(state.files.has(body.id))return reply(409);
    state.creates++;
    const key='session_'+state.creates;
    state.sessions.set(key,{...body,total:Number(headers['x-upload-content-length']),offset:0});
    return reply(200,null,{Location:'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&upload_id='+key});
  }
  const s=state.sessions.get(u.searchParams.get('upload_id'));
  assert.ok(s);
  assert.equal(method,'PUT');
  const range=headers['content-range'];
  const f=state.files.get(s.id);
  function found(file){return state.badMetadata?{...file,size:'1'}:file;}
  if(range.startsWith('bytes */')){
    if(f&&state.failAfterReceipt)throw new Error('simulated lost response');
    if(f)return reply(200,found(f));
    return reply(308,null,s.offset?{Range:'bytes=0-'+(s.offset-1)}:{});
  }
  const m=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(range);
  assert.ok(m);
  const start=+m[1],end=+m[2],total=+m[3];
  assert.equal(total,s.total);assert.equal(start,s.offset);assert.equal(end-start+1,size);
  s.offset=end+1;
  if(s.offset<total){
    if(state.failChunkOnce){state.failChunkOnce=false;throw new Error('chunk accepted, response lost');}
    return reply(308,null,{Range:'bytes=0-'+end});
  }
  const complete={id:s.id,name:s.name,parents:s.parents,size:String(total),mimeType:'audio/mpeg',ownedByMe:true,shared:false,trashed:false};
  state.files.set(s.id,complete);
  if(state.failAfterReceipt)throw new Error('received but network dropped');
  return reply(200,found(complete));
}
(async()=>{
  const server=http.createServer((req,res)=>{
    const name=new URL(req.url,'http://localhost').pathname.slice(1)||'index.html';
    if(!PUBLIC.has(name)){res.writeHead(404).end();return;}
    res.writeHead(200,{'Content-Type':types[name.split('.').pop()]+'; charset=utf-8'});
    fs.createReadStream(path.join(baseDir,name)).pipe(res);
  });
  let browser;
  try{
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const origin='http://127.0.0.1:'+server.address().port;
    browser=await chromium.launch({executablePath:process.env.REC_CHROME||undefined,headless:true,
      args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
    const ctx=await browser.newContext({permissions:['microphone'],viewport:{width:390,height:844}});
    await ctx.exposeBinding('simDriveRequest',(_source,req)=>simulate(req));
    await ctx.exposeBinding('simSelectedFolder',()=>state.selected);
    await ctx.addInitScript(()=>{
      const normalFetch=window.fetch.bind(window);
      window.fetch=(url,init)=>{
        if(!String(url).startsWith('https://www.googleapis.com/'))return normalFetch(url,init);
        return window.simDriveRequest({url:String(url),method:init.method||'GET',headers:Object.fromEntries(init.headers.entries()),
          size:init.body?.size||0,body:typeof init.body==='string'?JSON.parse(init.body):null}).then(r=>
            new Response(r.json?JSON.stringify(r.json):null,{status:r.status,headers:r.headers}));
      };
      window.gapi={load:(_n,cb)=>cb.callback()};
      window.google={accounts:{oauth2:{
        initTokenClient:opts=>({requestAccessToken:()=>opts.callback({access_token:'synthetic-test-token',expires_in:3600})}),
        hasGrantedAllScopes:(_t,s)=>s==='https://www.googleapis.com/auth/drive.file'
      }},picker:{
        ViewId:{FOLDERS:'folders'},Action:{PICKED:'picked',CANCEL:'cancel'},
        DocsView:class{setIncludeFolders(){return this;}setSelectFolderEnabled(){return this;}},
        PickerBuilder:class{
          addView(){return this;}setAppId(){return this;}setDeveloperKey(){return this;}
          setOAuthToken(){return this;}setOrigin(){return this;}setLocale(){return this;}
          setCallback(fn){this.cb=fn;return this;}
          build(){return {setVisible:v=>{if(v)window.simSelectedFolder().then(id=>this.cb({action:'picked',docs:[{id}]}));}};}
        }
      }};
    });
    const page=await ctx.newPage();
    const errors=[],external=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(!r.url().startsWith(origin)&&!r.url().startsWith('blob:'))external.push(r.url());});
    await page.goto(origin);
    assert.equal(await page.locator('.app-version').textContent(),'REC 12');
    await page.evaluate(()=>localStorage.setItem('agenda-1-0-state','ORIGEM_NAO_ALTERADA'));
    const fixture='Piloto Drive Fictício';
    await page.locator('#fab').click();
    await page.locator('#appointment-client').fill(fixture);
    await page.locator('#appointment-form button[type=submit]').click();
    const open=async()=>{
      await page.locator('[data-event-id]').filter({hasText:fixture}).first().click();
      await page.locator('#open-recorder').click();
    };
    await open();
    await page.locator('#rec-drive-settings summary').click();
    await page.locator('#rec-drive-client').fill('123456-test.apps.googleusercontent.com');
    await page.locator('#rec-drive-project').fill('123456');
    await page.locator('#rec-drive-key').fill('SYNTHETIC_KEY_NOT_A_REAL_API_KEY');
    const connect=()=>page.locator('#rec-drive-connect').click();
    await connect();
    await connect();
    await page.getByText('Ela precisa estar na sua conta',{exact:false}).waitFor();
    assert.equal(state.creates,0);
    state.selected=folder;state.shared=true;
    await connect();
    await page.getByText('Ela precisa estar na sua conta',{exact:false}).waitFor();
    assert.equal(state.creates,0);
    assert.equal(await page.locator('#rec-drive-choice').isVisible(),false);
    state.shared=false;
    await connect();
    await page.getByText('Conectado à pasta Relatorios Clientes.',{exact:true}).waitFor();
    assert.equal(await page.locator('#rec-drive-send').isChecked(),true);
    const begin=async()=>{
      await page.getByRole('button',{name:'Iniciar e gravar',exact:true}).click();
      await page.waitForFunction(()=>document.querySelector('#rec-dot').dataset.state==='recording');
      await page.waitForFunction(()=>document.querySelector('#rec-timer').textContent!=='00:00');
    };
    const finish=()=>page.locator('#rec-stop').click();
    const cards=page.locator('#rec-list .rec-file');
    const waitCards=n=>page.waitForFunction(v=>document.querySelectorAll('#rec-list .rec-file').length===v,n);
    await page.locator('#rec-drive-send').uncheck();
    await begin();await finish();await waitCards(1);
    assert.equal(state.creates,0);
    await page.locator('#rec-drive-send').check();
    // No cloud calls while capturing; queue survives internet loss and page closure.
    await navigatorReady(page);
    await ctx.setOffline(true);
    await begin();await finish();await waitCards(2);
    await cards.first().getByText('Envio pendente • sem internet').waitFor();
    assert.equal(state.creates,0);
    await page.reload();
    await open();
    await waitCards(2);
    assert.equal(await cards.first().locator('audio').count(),1);
    await ctx.setOffline(false);
    await page.locator('#rec-drive-settings summary').click();
    await connect();
    await page.getByText('Toque em Reconectar Google Drive', {exact:false}).waitFor();
    state.failAfterReceipt=true;
    await connect();
    await page.getByText('Envio pendente. A cópia local foi mantida;', {exact:false}).waitFor();
    assert.equal(state.files.size,1);
    assert.equal(state.creates,1);
    assert.equal(state.generated,1);
    state.failAfterReceipt=false;state.badMetadata=true;
    await page.locator('#rec-drive-retry').click();
    await page.getByText('Não consegui confirmar o arquivo na pasta.',{exact:false}).waitFor();
    assert.equal(state.creates,1);
    state.badMetadata=false;
    await page.locator('#rec-drive-retry').click();
    await cards.first().getByText('Enviado ao Drive', {exact:false}).waitFor();
    assert.equal(state.creates,1);
    assert.equal(await cards.first().locator('audio').count(),1);
    // Recheck folder privacy immediately before transmission.
    state.shared=true;
    await begin();await finish();await waitCards(3);
    await page.getByText('Ela precisa estar na sua conta',{exact:false}).waitFor();
    assert.equal(state.creates,1);
    await page.locator('#rec-drive-off').click();
    assert.equal(await page.locator('#rec-drive-choice').isVisible(),false);
    assert.equal(await cards.first().locator('audio').count(),1);
    // Multi-part upload: ask Google for its confirmed offset after a lost response.
    state.shared=false;
    state.failChunkOnce=true;
    await page.evaluate(async folder=>{
      let stored;
      const row={name:'Piloto Longo.mp3',drive:{folder}};
      const auth={token:'synthetic-test-token',expires:Date.now()+60000,signal:new AbortController().signal};
      const blob=new Blob([new Uint8Array(9*1024*1024)],{type:'audio/mpeg'});
      const id=await AgendaDrive.send({auth,row,blob,setId:id=>{stored=id;}});
      if(id!==stored)throw Error('stable file ID');
    },folder);
    assert.equal(state.creates,2);
    assert.equal(state.files.size,2);
    assert.ok(state.requests.some(r=>r.headers['content-range']==='bytes */9437184'));
    assert.deepEqual(errors,[]);
    assert.deepEqual(external,[]);
    assert.equal(await page.evaluate(()=>localStorage.getItem('agenda-1-0-state')),'ORIGEM_NAO_ALTERADA');
    console.log('Drive (simulado): pasta incorreta/compartilhada recusada; opt-out; fila offline e reabertura; confirma tamanho; sem duplicatas; retomada multipart; cópia local e dados da Original intactos.');
  }finally{await browser?.close();server.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
async function navigatorReady(page){
  await page.evaluate(()=>navigator.serviceWorker.ready.then(()=>true));
  await page.waitForFunction(()=>Boolean(navigator.serviceWorker.controller));
}
