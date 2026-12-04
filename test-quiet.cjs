const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'rec-capture.js'),'utf8');
for(const rate of [44100,24000]){
  let C;
  vm.runInNewContext(source,{sampleRate:rate,AudioWorkletProcessor:class{
    constructor(){this.out=[];this.port={postMessage:x=>{if(x.pcm)this.out.push(...x.pcm);}};}
  },registerProcessor:(_,ctor)=>{C=ctor}});
  function run(boost,sections){
    const p=new C({processorOptions:{quietBoost:boost}});
    let cursor=0;
    for(const [seconds,a] of sections){
      const end=cursor+Math.round(seconds*rate);
      while(cursor<end){
        const b=new Float32Array(Math.min(128,end-cursor));
        for(let k=0;k<b.length;k++,cursor++)b[k]=a*Math.sin(2*Math.PI*430*cursor/rate);
        p.process([[b]]);
      }
    }
    p.port.onmessage({data:'finish'});
    assert.equal(p.out.length,cursor);
    return Float64Array.from(p.out,x=>x/32768);
  }
  const sections=[[.7,.00065],[1.5,.01],[.4,.9],[.8,.00065],[.5,.0032]];
  const raw=run(false,sections),boost=run(true,sections);
  const rms=(buf,a,b)=>Math.sqrt(buf.slice(a*rate,b*rate).reduce((sum,n)=>sum+n*n,0)/((b-a)*rate));
  const db=(a,b)=>20*Math.log10(rms(boost,a,b)/rms(raw,a,b));
  const peak=boost.reduce((p,n)=>Math.max(p,Math.abs(n)),0);
  assert.ok(db(1,2)>=15&&db(1,2)<=16.1,db(1,2));
  assert.ok(db(3.6,3.9)>2,db(3.6,3.9));
  assert.ok(Math.abs(db(.1,.6))<.1,db(.1,.6));
  assert.ok(Math.abs(db(3,3.35))<.25,db(3,3.35));
  assert.ok(peak<=.951&&peak>.8,peak);
  console.log(rate+' Hz: quiet '+db(1,2).toFixed(1)+' dB; room floor '+db(.1,.6).toFixed(1)+' dB; loud peak '+peak.toFixed(3)+' FS');
}