(() => {
  'use strict';
  const api='https://www.googleapis.com/drive/v3';
  const uploads='https://www.googleapis.com/upload/drive/v3/files';
  const scope='https://www.googleapis.com/auth/drive.file';
  const folderMime='application/vnd.google-apps.folder';
  const fields='id,name,size,mimeType,parents,trashed,ownedByMe,shared';
  const partSize=4*1024*1024;
  const fail=code=>Object.assign(new Error(code),{code});
  const projectId=/^\d{5,20}$/;
  const clientId=/^\d+-[\w-]+\.apps\.googleusercontent\.com$/;
  const developerKey=/^[\w-]{20,100}$/;
  async function request(url,auth,init={}){
    if(!auth.token||Date.now()>=auth.expires)throw fail('auth');
    const headers=new Headers(init.headers);
    headers.set('Authorization','Bearer '+auth.token);
    const response=await fetch(url,{...init,headers,signal:auth.signal?
      AbortSignal.any([auth.signal,AbortSignal.timeout(45000)]):AbortSignal.timeout(45000),
      cache:'no-store',redirect:init.method==='PUT'?'follow':'error',referrerPolicy:'no-referrer'});
    // A resumable 308 has no Location. Fetch must use follow to expose that response.
    if(response.redirected)throw fail('session');
    if(response.status===401)throw fail('auth');
    if(response.status===403||response.status===429)throw fail('limit');
    return response;
  }
  async function json(response){
    if(!response.ok)throw fail('http');
    return response.json();
  }
  const fileURL=(id,select)=>api+'/files/'+encodeURIComponent(id)+'?fields='+encodeURIComponent(select);
  async function verifyFolder(auth,id){
    const url=fileURL(id,'id,name,mimeType,trashed,ownedByMe,shared,capabilities(canAddChildren)');
    const response=await request(url,auth);
    if(response.status===404)throw fail('folder');
    const f=await json(response);
    if(f.id!==id||f.mimeType!==folderMime||f.trashed!==false||f.ownedByMe!==true||f.shared!==false||f.capabilities?.canAddChildren!==true)throw fail('folder');
    return f;
  }
  function verifyFile(f,id,row,blob){
    if(f?.id!==id||f.name!==row.name||f.mimeType!=='audio/mpeg'||String(f.size)!==String(blob.size)
      ||f.parents?.length!==1||f.parents[0]!==row.drive.folder||f.trashed!==false||f.ownedByMe!==true||f.shared!==false)throw fail('verify');
  }
  async function send({auth,row,blob,setId,onProgress}){
    await verifyFolder(auth,row.drive.folder);
    let id=row.drive.fileId;
    if(!id){
      const ids=await json(await request(api+'/files/generateIds?count=1&space=drive',auth));
      id=ids?.ids?.[0];
      if(typeof id!=='string'||!/^[\w-]{8,150}$/.test(id))throw fail('verify');
      await setId(id); // Durable before any upload; retries reuse this exact ID.
    }
    async function find(){
      const r=await request(fileURL(id,fields),auth);
      if(r.status===404)return false;
      verifyFile(await json(r),id,row,blob);
      return true;
    }
    if(await find())return id;
    const opened=await request(uploads+'?uploadType=resumable&fields='+encodeURIComponent(fields),auth,{
      method:'POST',headers:{'Content-Type':'application/json','X-Upload-Content-Type':'audio/mpeg','X-Upload-Content-Length':String(blob.size)},
      body:JSON.stringify({id,name:row.name,mimeType:'audio/mpeg',parents:[row.drive.folder]})
    });
    if(opened.status===409&&await find())return id;
    if(!opened.ok)throw fail('http');
    const location=opened.headers.get('Location');
    if(!location)throw fail('session');
    const session=new URL(location);
    if(session.origin!=='https://www.googleapis.com'||session.pathname!=='/upload/drive/v3/files'
      ||!session.searchParams.get('upload_id')||session.username||session.password)throw fail('session');
    const total=blob.size;
    let offset=0, idle=0;
    const next=r=>{
      const range=r.headers.get('Range');
      const match=/^bytes=0-(\d+)$/.exec(range||'');
      const n=match?Number(match[1])+1:0;
      if(!Number.isSafeInteger(n)||n>=total)throw fail('session');
      return n;
    };
    while(offset<total){
      const end=Math.min(total,offset+partSize);
      let r;
      try{
        r=await request(session.href,auth,{method:'PUT',headers:{'Content-Type':'audio/mpeg','Content-Range':'bytes '+offset+'-'+(end-1)+'/'+total},body:blob.slice(offset,end,'audio/mpeg')});
      }catch(e){if(e.code||auth.signal?.aborted)throw e;}
      if(!r||r.status>=500){
        r=await request(session.href,auth,{method:'PUT',headers:{'Content-Range':'bytes */'+total}});
      }
      if(r.ok){
        verifyFile(await json(r),id,row,blob);
        return id;
      }
      if(r.status===409&&await find())return id;
      if(r.status===404||r.status===410){
        if(await find())return id;
        throw fail('session');
      }
      if(r.status!==308)throw fail('http');
      const confirmed=next(r);
      idle=confirmed>offset?0:idle+1;
      if(idle>=2)throw fail('session');
      offset=confirmed;
      onProgress?.(Math.floor(offset*100/total));
    }
    throw fail('verify');
  }
  let libraries;
  const script=(url,test)=>new Promise((resolve,reject)=>{
    if(test()){resolve();return;}
    const node=document.createElement('script');
    node.async=true;node.src=url;node.referrerPolicy='strict-origin-when-cross-origin';
    const timer=setTimeout(()=>{node.remove();reject(fail('libraries'));},12000);
    node.onload=()=>{clearTimeout(timer);test()?resolve():reject(fail('libraries'));};
    node.onerror=()=>{clearTimeout(timer);node.remove();reject(fail('libraries'));};
    document.head.append(node);
  });
  function load(){
    if(!libraries)libraries=Promise.all([
      script('https://accounts.google.com/gsi/client',()=>!!window.google?.accounts?.oauth2),
      script('https://apis.google.com/js/api.js',()=>!!window.gapi?.load).then(()=>new Promise((resolve,reject)=>{
        window.gapi.load('picker',{callback:resolve,onerror:()=>reject(fail('libraries')),timeout:12000,ontimeout:()=>reject(fail('libraries'))});
      }))
    ]).catch(e=>{libraries=null;throw e;});
    return libraries;
  }
  function authorize(config,prompt){
    return new Promise((resolve,reject)=>{
      const oauth=window.google.accounts.oauth2;
      const client=oauth.initTokenClient({client_id:config.client,scope,include_granted_scopes:false,
        error_callback:()=>reject(fail('auth')),
        callback:r=>{
          if(r.error||!r.access_token||!oauth.hasGrantedAllScopes(r,scope)||!Number.isFinite(Number(r.expires_in)))reject(fail('auth'));
          else resolve({token:r.access_token,expires:Date.now()+Number(r.expires_in)*1000});
        }});
      client.requestAccessToken({prompt});
    });
  }
  function pickFolder(config,auth){
    return new Promise((resolve,reject)=>{
      const p=window.google.picker;
      const view=new p.DocsView(p.ViewId.FOLDERS).setIncludeFolders(true).setSelectFolderEnabled(true);
      const picker=new p.PickerBuilder().addView(view).setAppId(config.project)
        .setDeveloperKey(config.key).setOAuthToken(auth.token).setOrigin(location.origin).setLocale('pt-BR')
        .setCallback(data=>{
          if(data.action===p.Action.PICKED){picker.setVisible(false);resolve(data.docs?.[0]?.id||'');}
          if(data.action===p.Action.CANCEL){picker.setVisible(false);reject(fail('cancel'));}
          if(data.action===p.Action.ERROR||data.action==='error'){picker.setVisible(false);reject(fail('libraries'));}
        }).build();
      picker.setVisible(true);
    });
  }
  const valid=c=>Boolean(c&&clientId.test(c.client)&&projectId.test(c.project)&&developerKey.test(c.key));
  window.AgendaDrive=Object.freeze({send,verifyFolder,valid,load,authorize,pickFolder});
})();
