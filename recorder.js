(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const dialog=$('rec-dialog'), start=$('rec-start'), pause=$('rec-pause'), stop=$('rec-stop');
  const status=$('rec-status'), timer=$('rec-timer'), list=$('rec-list'), close=$('rec-close');
  const saved=$('rec-saved');
  const profile={rate:44100,kbps:96};
  const maxSeconds=90*60;
  let target, job, dbPromise, previewUrls=[], listVersion=0;
  const fmt=s=>{const n=Math.floor(s); return String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');};
  const nameFor=target=>target.date+' - '+(target.name.normalize('NFC').replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').replace(/^[. ]+|[. ]+$/g,'').slice(0,100).trim()||'Paciente')+'.mp3';
  const openDb=()=>{
    if (!dbPromise) dbPromise=new Promise((resolve,reject)=>{
      const req=indexedDB.open('agenda-rec-audio-v1',2);
      req.onupgradeneeded=event=>{
        if(event.oldVersion<1)req.result.createObjectStore('recordings',{keyPath:'id'}).createIndex('appointment','appointment');
        if(event.oldVersion<2)req.result.createObjectStore('chunks',{keyPath:['id','seq']});
      };
      req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>{db.close();dbPromise=null;};resolve(db);};
      req.onerror=()=>reject(req.error);
      req.onblocked=()=>reject(new Error('blocked'));
    }).catch(error=>{dbPromise=null;throw error;});
    return dbPromise;
  };
  async function transact(stores,mode,run) {
    const db=await openDb();
    return new Promise((resolve,reject)=>{
      const tx=mode==='readwrite'?db.transaction(stores,mode,{durability:'strict'}):db.transaction(stores,mode);
      let req, cause;
      tx.oncomplete=()=>resolve(req?.result);
      tx.onabort=()=>reject(cause||tx.error||new Error('aborted'));
      try{req=run(tx);}catch(error){cause=error;tx.abort();}
    });
  }
  const dbOp=(mode,run)=>transact('recordings',mode,tx=>run(tx.objectStore('recordings')));
  const chunkRange=id=>IDBKeyRange.bound([id,0],[id,Number.MAX_SAFE_INTEGER]);
  const lockPrefix='agenda-rec-draft:';
  async function activeDrafts(){
    try{return new Set((await navigator.locks.query()).held.map(x=>x.name).filter(x=>x.startsWith(lockPrefix)).map(x=>x.slice(lockPrefix.length)));}
    catch{return new Set();}
  }
  async function holdDraft(j){
    if(!navigator.locks)return;
    await new Promise((ready,reject)=>{
      j.lockFinished=navigator.locks.request(lockPrefix+j.row.id,()=>{
        if(job!==j){ready();return;}
        return new Promise(release=>{j.unlock=release;ready();});
      }).catch(reject);
    });
  }
  async function createDraft(j){
    await dbOp('readwrite',store=>{
      const initialName=j.row.name;
      const request=store.index('appointment').getAll(j.row.appointment);
      request.onsuccess=()=>{
        if(job!==j)return;
        const names=new Set(request.result.map(row=>row.name));
        for(let n=2;names.has(j.row.name);n++)j.row.name=initialName.slice(0,-4)+' ('+n+').mp3';
        store.add(j.row);
      };
    });
  }
  async function commit(j,data,final){
    const next={...j.row,seconds:data.seconds,bytes:j.row.bytes+(data.blob?.size||0),
      count:j.row.count+(data.blob?1:0),state:final?(j.reason?'interrupted':'complete'):'draft',
      reason:final?j.reason:''};
    await transact(['recordings','chunks'],'readwrite',tx=>{
      if(data.blob)tx.objectStore('chunks').add({id:j.row.id,seq:j.row.count,blob:data.blob});
      tx.objectStore('recordings').put(next);
    });
    j.row=next;
  }
  async function readClip(row){
    if(row.blob)return row.blob; // REC 6 and earlier already stored a complete blob.
    if(!row.count)return null;
    const parts=await transact('chunks','readonly',tx=>tx.objectStore('chunks').getAll(chunkRange(row.id),row.count));
    if(parts.length!==row.count||parts.some((x,i)=>x.seq!==i))throw new Error('missing checkpoint');
    return new Blob(parts.map(x=>x.blob),{type:'audio/mpeg'});
  }
  const removeClip=row=>transact(['recordings','chunks'],'readwrite',tx=>{
    tx.objectStore('chunks').delete(chunkRange(row.id));
    tx.objectStore('recordings').delete(row.id);
  });
  async function refreshArchive(){
    try{
      const [rows,active]=await Promise.all([dbOp('readonly',s=>s.getAll()),activeDrafts()]);
      const count=rows.filter(row=>row.state==='draft'&&!active.has(row.id)).length;
      $('open-rec-archive').setAttribute('aria-label',count?'Áudios ('+count+' para recuperar)':'Áudios');
      $('rec-archive-count').hidden=!count;
      $('rec-archive-count').textContent=count>99?'99+':String(count);
    }catch{}
  }
  const revokePreviews=()=>{previewUrls.forEach(URL.revokeObjectURL);previewUrls=[];list.replaceChildren();};
  const message=s=>{status.textContent=s;};
  function controls(){
    start.disabled=Boolean(job)||location.protocol==='file:';
    start.textContent=({starting:'Iniciando…',recording:'Gravando…',paused:'Gravação pausada',finalizing:'Salvando…'})[job?.state]||'Iniciar gravação';
    pause.disabled=!job||!['recording','paused'].includes(job.state);
    pause.textContent=job?.state==='paused'?'Retomar':'Pausar';
    stop.disabled=!job||!['recording','paused'].includes(job.state);
    close.disabled=Boolean(job);
    $('rec-dot').dataset.state=job?.state||'idle';
  }
  function button(label, action){
    const node=document.createElement('button');node.type='button';node.className='secondary-button';node.textContent=label;
    node.addEventListener('click',action);return node;
  }
  async function render(announce=false){
    const version=++listVersion, selection=target;
    const current=()=>version===listVersion&&dialog.open&&selection===target;
    let rows=[],active;
    try {
      [rows,active]=await Promise.all([dbOp('readonly',store=>selection.all?store.getAll():store.index('appointment').getAll(selection.id)),activeDrafts()]);
    }catch{if(current()&&!job)message('O armazenamento local não está disponível. Se outra aba estiver com a versão antiga da Agenda REC, feche-a e recarregue.');return;}
    if(!current())return;
    rows=rows.filter(row=>(row.state!=='draft'||!active.has(row.id))&&row.id!==job?.row.id).sort((a,b)=>b.createdAt-a.createdAt);
    revokePreviews();
    if(announce&&!job&&rows.some(row=>row.state==='draft')){
      message('Gravação interrompida encontrada. Confira o trecho salvo abaixo.');
    }
    if(selection.all&&!rows.length){
      const empty=document.createElement('p');empty.textContent='Nenhum áudio disponível neste dispositivo.';list.append(empty);
    }
    for(const row of rows){
      let blob,readError=false;
      try{blob=await readClip(row);}catch{readError=true;}
      if(!current())return;
      const interrupted=row.state==='draft'||row.state==='interrupted';
      const card=document.createElement('div');card.className='rec-file';
      const label=document.createElement('strong');label.textContent=row.name;
      const details=document.createElement('small');
      if(interrupted)details.dataset.interrupted='';
      details.textContent=(interrupted?'Interrompida • ':'')+(readError?'Não foi possível abrir os trechos salvos.':blob?fmt(row.seconds)+' salvo • '+(blob.size/1e6).toFixed(1)+' MB':'Nenhum trecho chegou a ser salvo.');
      const actions=document.createElement('div');actions.className='rec-buttons';
      card.append(label,details);
      if(blob){
        const url=URL.createObjectURL(blob);previewUrls.push(url);
        const player=document.createElement('audio');player.controls=true;player.preload='metadata';player.src=url;
        card.append(player);
        const file=new File([blob],row.name,{type:'audio/mpeg'});
        actions.append(button('Baixar MP3',()=>{
          const a=document.createElement('a');a.href=url;a.download=row.name;document.body.append(a);a.click();a.remove();
        }));
        let canShareFile=false;
        try{canShareFile=typeof navigator.share==='function'&&Boolean(navigator.canShare?.({files:[file]}));}catch{}
        if(canShareFile)actions.append(button('Compartilhar MP3',async()=>{
          message('Escolha Google Drive e selecione a pasta Relatorios Clientes antes de salvar.');
          try{await navigator.share({files:[file]});message('MP3 entregue ao compartilhamento. Confira no Drive se o envio terminou na pasta Relatorios Clientes. A cópia neste aparelho foi mantida.');}
          catch(error){if(error.name!=='AbortError')message('Não foi possível compartilhar. Baixe o MP3 e envie manualmente pelo Drive.');}
        }));
        if(!canShareFile){
          const help=document.createElement('small');
          help.textContent='Para enviar ao Drive, baixe o MP3 e faça o upload na pasta Relatorios Clientes pelo aplicativo Google Drive.';
          card.append(help);
        }
      }
      actions.append(button('Remover do app',async()=>{
        if(!window.confirm('Remover a cópia deste aparelho? Arquivos já baixados ou enviados não serão excluídos.'))return;
        try{await removeClip(row);await render();await refreshArchive();}
        catch{message('Não consegui remover a gravação.');}
      }));
      card.append(actions);list.append(card);
    }
  }
  function release(j){
    clearTimeout(j.timeout);
    clearInterval(j.watchdog);
    if(j.node)j.node.port.onmessage=null;
    j.stream?.getTracks().forEach(t=>t.stop());
    if(j.ctx&&j.ctx.state!=='closed')j.ctx.close().catch(()=>{});
    j.wake?.release().catch(()=>{});
    j.worker?.terminate();
    j.unlock?.();
  }
  function savedLabel(j){
    saved.hidden=false;
    saved.textContent=j.row.count?'Salvo neste aparelho: '+fmt(j.row.seconds):'Aguardando o primeiro trecho salvo…';
  }
  function fail(j,why){
    if(job!==j)return;
    job=null;release(j);controls();savedLabel(j);
    timer.textContent=fmt(j.row.seconds);
    message(j.started?'Gravação interrompida. '+why+' '+(j.row.count?'Trecho salvo: '+fmt(j.row.seconds)+'.':'Nenhum trecho confirmado até agora.'):why);
    j.writes.finally(async()=>{await j.lockFinished;if(job)return;render();refreshArchive();});
  }
  function persist(j,data,final){
    if(job!==j)return;
    if(++j.pending===1)j.pendingSince=performance.now();
    j.writes=j.writes.then(async()=>{
      if(job!==j)return;
      try{await commit(j,data,final);}
      catch(error){
        fail(j,error.name==='QuotaExceededError'?'Espaço insuficiente no aparelho.':'Não consegui salvar novos trechos neste aparelho.');
        return;
      }
      if(job!==j)return;
      savedLabel(j);
      if(final){
        job=null;release(j);controls();timer.textContent=fmt(j.row.seconds);
        message((j.reason?'Gravação interrompida. '+j.reason+' ':'')+'MP3 guardado neste navegador. Baixe para obter o arquivo.');
        await j.lockFinished;await render();await refreshArchive();
      }
    }).finally(()=>{if(--j.pending)j.pendingSince=performance.now();});
  }
  function finishWorker(j){
    if(job!==j||j.sent)return;
    j.sent=true;
    clearTimeout(j.timeout);
    j.timeout=setTimeout(()=>fail(j,'A finalização do MP3 não terminou.'),15000);
    j.stream?.getTracks().forEach(track=>track.stop());
    j.worker.postMessage({type:'finish'});
  }
  function finish(reason=''){
    const j=job;
    if(!j||!['recording','paused'].includes(j.state))return;
    j.state='finalizing';j.reason=reason;
    message(reason?'Gravação interrompida. '+reason+' Salvando o último trecho…':'Finalizando e salvando no dispositivo…');controls();
    j.node.port.postMessage('finish');
    j.timeout=setTimeout(()=>{if(job===j&&!j.sent){j.reason ||= 'Falha durante a captura. Confira o áudio parcial.';finishWorker(j);}},1200);
  }
  async function begin(){
    if(job||!target)return;
    if (location.protocol==='file:') {
      message('Abra a Agenda REC pelo arquivo Abrir Agenda REC.cmd. O Chrome não carrega o gravador ao abrir index.html direto.');
      return;
    }
    if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia||!window.AudioWorkletNode){
      message('O gravador precisa de um navegador compatível em HTTPS ou localhost.');return;
    }
    let stage='microfone';
    const j={state:'starting',target,profile,quietBoost:true,
      pending:0,writes:Promise.resolve(),row:{id:crypto.randomUUID(),appointment:target.id,name:nameFor(target),
        createdAt:Date.now(),seconds:0,bytes:0,count:0,state:'draft',reason:''}};
    job=j;timer.textContent='00:00';saved.hidden=true;controls();message('Solicitando acesso ao microfone…');
    try {
      j.ctx=new AudioContext({sampleRate:j.profile.rate});
      // Request resume while still in the user gesture, before asynchronous microphone permission.
      const resumed=j.ctx.resume();resumed.catch(()=>{});
      j.stream=await navigator.mediaDevices.getUserMedia({audio:{
        channelCount:{ideal:1},
        noiseSuppression:{ideal:true},
        autoGainControl:{ideal:!j.quietBoost},
        echoCancellation:{ideal:j.target.modality==='Online'}
      },video:false});
      if(job!==j){j.stream.getTracks().forEach(t=>t.stop());return;}
      j.timeout=setTimeout(()=>fail(j,'O gravador não iniciou. Verifique o microfone e tente novamente.'),12000);
      await resumed;
      stage='componentes';
      await j.ctx.audioWorklet.addModule('./rec-capture.js?v=rec13');
      if(job!==j)return;
      j.source=j.ctx.createMediaStreamSource(j.stream);
      // Attenuate low-frequency handling, desk and ventilation rumble without gating voices.
      j.voiceFilter=j.ctx.createBiquadFilter();
      j.voiceFilter.type='highpass';
      j.voiceFilter.frequency.value=75;
      j.voiceFilter.Q.value=Math.SQRT1_2;
      j.node=new AudioWorkletNode(j.ctx,'agenda-rec-capture',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1],processorOptions:{quietBoost:j.quietBoost}});
      stage='armazenamento';
      await holdDraft(j);
      if(job!==j)return;
      await createDraft(j);
      if(job!==j)return;
      $('rec-filename').textContent=j.row.name;
      stage='componentes';
      j.worker=new Worker('./rec-encoder.js?v=rec13');
      j.node.port.onmessage=({data})=>{
        if(job!==j||j.sent)return;
        if(data.type==='pcm')j.worker.postMessage(data,[data.pcm.buffer]);
        if(data.type==='checkpoint')j.worker.postMessage(data);
        if(data.type==='finished')finishWorker(j);
      };
      j.node.onprocessorerror=()=>finish('Falha durante a captura. Confira o áudio parcial.');
      j.worker.onerror=()=>fail(j,'Não consegui iniciar ou concluir a conversão para MP3.');
      j.worker.onmessage=async({data})=>{
        if(job!==j)return;
        if(data.type==='ready'){
          clearTimeout(j.timeout);
          if(document.hidden||!j.stream.getAudioTracks().some(t=>t.readyState==='live'&&!t.muted)){
            fail(j,'O microfone não está disponível com a tela fora de foco.');return;
          }
          j.state='recording';j.started=true;j.lastProgress=performance.now();savedLabel(j);
          j.watchdog=setInterval(()=>{
            if(job!==j)return;
            if(j.pending&&performance.now()-j.pendingSince>8000){fail(j,'O armazenamento demorou demais para confirmar o áudio.');return;}
            if(j.state==='recording'&&performance.now()-j.lastProgress>3500)finish('O microfone parou de enviar áudio. Confira o trecho salvo.');
          },500);
          j.source.connect(j.voiceFilter).connect(j.node).connect(j.ctx.destination);
          message('Gravando. Mantenha a Agenda aberta e a tela ligada.');controls();
          navigator.wakeLock?.request('screen').then(lock=>{if(job===j)j.wake=lock;else lock.release().catch(()=>{});}).catch(()=>{});
        }
        if(data.type==='progress'){
          j.lastProgress=performance.now();timer.textContent=fmt(data.seconds);
          if(data.seconds>=maxSeconds)finish('Limite de 90 minutos atingido.');
        }
        if(data.type==='chunk')persist(j,data,false);
        if(data.type==='error')fail(j,'Erro ao converter o áudio em MP3.');
        if(data.type==='empty')fail(j,'Nenhum áudio foi capturado.');
        if(data.type==='done')persist(j,data,true);
      };
      for(const track of j.stream.getAudioTracks()){
        track.addEventListener('ended',()=>{if(job===j)finish('Microfone desconectado. Confira o áudio parcial.');});
        track.addEventListener('mute',()=>{if(job===j)finish('O microfone foi interrompido. Confira o áudio parcial.');});
      }
      j.ctx.addEventListener('statechange',()=>{
        if(job===j&&['recording','paused'].includes(j.state)&&j.ctx.state!=='running')finish('O áudio do aparelho foi interrompido. Confira a gravação.');
      });
      j.worker.postMessage({type:'start',rate:j.ctx.sampleRate,kbps:j.profile.kbps});
    } catch(error){
      fail(j,stage==='armazenamento'?'Não consegui criar o rascunho no aparelho. Confira o espaço disponível ou feche abas antigas da Agenda REC.':error.name==='NotAllowedError'?'Permissão para usar o microfone não concedida.':error.name==='NotFoundError'?'Nenhum microfone de entrada encontrado no Windows.':error.name==='NotReadableError'?'O Windows ou outro aplicativo está impedindo o acesso ao microfone.':stage==='componentes'?'O Chrome não conseguiu carregar os componentes de áudio. Reabra pelo atalho da Agenda REC.':'Não consegui iniciar o microfone neste navegador.');
    }
  }
  window.AgendaRecorder={
    open(item){
      if(job||!item?.id||item.kind!=='appointment'||!item.clientName?.trim()||!/^\d{4}-\d{2}-\d{2}$/.test(item.date))return;
      target={id:item.id,name:item.clientName.trim(),date:item.date,modality:item.modality};
      $('rec-title').textContent='Gravação de áudio';$('rec-controls').hidden=false;
      $('rec-filename').textContent=nameFor(target);
      timer.textContent='00:00';saved.hidden=true;message(location.protocol==='file:'?'Esta página foi aberta como arquivo. Feche esta aba e abra a Agenda pelo arquivo Abrir Agenda REC.cmd na pasta do projeto.':'Pronto para gravar.');
      dialog.showModal();controls();render(true);
    }
  };
  $('open-rec-archive').addEventListener('click',()=>{
    if(job)return;
    target={all:true};$('rec-title').textContent='Áudios deste dispositivo';$('rec-controls').hidden=true;
    $('rec-filename').textContent='';message('');
    dialog.showModal();controls();render(true);
  });
  start.addEventListener('click',begin);
  pause.addEventListener('click',()=>{
    if(!job||!['recording','paused'].includes(job.state))return;
    const paused=job.state==='recording';job.state=paused?'paused':'recording';
    job.lastProgress=performance.now();job.node.port.postMessage(paused?'pause':'resume');
    message(paused?'Gravação pausada.':'Gravando. Mantenha a Agenda aberta e a tela ligada.');controls();
  });
  stop.addEventListener('click',()=>finish());
  close.addEventListener('click',()=>{if(!job)dialog.close();});

  dialog.addEventListener('cancel',event=>{if(job)event.preventDefault();});
  dialog.addEventListener('close',()=>{++listVersion;revokePreviews();});
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden)finish('A Agenda saiu de primeiro plano. Confira o áudio parcial.');
  });
  window.addEventListener('pagehide',()=>finish('A Agenda foi fechada. Confira o áudio parcial.'));
  window.addEventListener('focus',refreshArchive);
  window.addEventListener('beforeunload',event=>{if(job){event.preventDefault();event.returnValue='';}});
  refreshArchive();
})();