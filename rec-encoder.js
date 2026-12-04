importScripts('./lame-1.2.1.min.js');
let encoder, rate, samples=0, sent=0, parts=[];
// One continuous MP3 stream. Checkpoints contain consecutive encoded frames, not
// standalone files. A saved prefix is playable even if the final flush never runs.
function checkpoint(type) {
  const mime='audio/mpeg';
  const blob=parts.length?new Blob(parts,{type:mime}):null;
  if(blob){parts=[];sent=samples;}
  if(blob||type==='done')postMessage({type,seconds:samples/rate,blob});
}
self.onmessage=({data})=>{
  try {
    if(data.type==='start'){
      rate=data.rate;
      encoder=new lamejs.Mp3Encoder(1,rate,data.kbps===96?96:48);
      samples=sent=0;parts=[];
      postMessage({type:'ready'});
    } else if(data.type==='pcm'){
      const pcm=data.pcm;
      samples+=pcm.length;
      const bytes=encoder.encodeBuffer(pcm);
      if(bytes.length)parts.push(new Uint8Array(bytes));
      if(samples-sent>=4*rate)checkpoint('chunk');
      postMessage({type:'progress',seconds:samples/rate});
    } else if(data.type==='checkpoint'){
      checkpoint('chunk');
    } else if(data.type==='finish'){
      if(!samples){postMessage({type:'empty'});return;}
      const bytes=encoder.flush();
      if(bytes.length)parts.push(new Uint8Array(bytes));
      checkpoint('done');encoder=null;
    }
  } catch {postMessage({type:'error'});}
};
