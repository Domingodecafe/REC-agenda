const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const files=new Set(['index.html','app.js','styles.css','manifest.webmanifest','sw.js','icon.svg','recorder.js','rec-drive.js','rec-capture.js','rec-encoder.js','lame-1.2.1.min.js']);
const types={html:'text/html; charset=utf-8',js:'application/javascript; charset=utf-8',css:'text/css; charset=utf-8',svg:'image/svg+xml',webmanifest:'application/manifest+json'};
const server=http.createServer((req,res)=>{
  const u=new URL(req.url,'http://localhost');
  const name=u.pathname.slice(1)||'index.html';
  if(!['GET','HEAD'].includes(req.method)||!files.has(name)){res.writeHead(404).end();return;}
  res.writeHead(200,{'Content-Type':types[name.split('.').pop()],'X-Content-Type-Options':'nosniff','Cache-Control':'no-cache'});
  if(req.method==='HEAD'){res.end();return;}
  const stream=fs.createReadStream(path.join(__dirname,name));
  stream.on('error',()=>res.destroy());stream.pipe(res);
});
server.listen(8785,'127.0.0.1',()=>console.log('Agenda REC: http://127.0.0.1:8785/  |  Ctrl+C para encerrar'));
server.on('error',err=>{console.error(err.message);process.exitCode=1;});