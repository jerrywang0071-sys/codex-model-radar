import http from 'node:http'
import {readFileSync} from 'node:fs'
import {createJob,readRows,readExtras} from './store.mjs'
import {Replication,nextBatch,readTrials} from './replicate-store.mjs'
import {inspectAccount} from './adaptive.mjs'

const host='127.0.0.1',port=4173,origin='http://'+host+':'+port
const files={'/':'index.html','/ui.css':'ui.css','/app.mjs':'app.mjs','/quiz.mjs':'quiz.mjs','/focus.mjs':'focus.mjs','/tiebreak.mjs':'tiebreak.mjs','/mixed.mjs':'mixed.mjs','/signal.mjs':'signal.mjs','/frontier.mjs':'frontier.mjs','/frustrated.mjs':'frustrated.mjs','/frustrated10.mjs':'frustrated10.mjs','/probe.mjs':'probe.mjs','/open.mjs':'open.mjs','/open-data.mjs':'open-data.mjs','/radar.svg':'radar.svg'}
let job=null,inspection
const server=http.createServer(async(req,res)=>{
  function reply(status,data,type='application/json'){
    res.writeHead(status,{'Content-Type':type+'; charset=utf-8','Cache-Control':'no-store',
      'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
      'Content-Security-Policy':"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'"})
    res.end(type==='application/json'?JSON.stringify(data):data)
  }
  try{
    if(req.headers.host!==host+':'+port||req.headers['sec-fetch-site']==='cross-site')return reply(403,{})
    const path=req.url
    if(req.method==='GET'){
      if(path==='/state')return reply(200,{rows:readRows(),extras:readExtras(),trials:readTrials(),job:job?.state()})
      if(path==='/replicate.mjs'||path==='/stability.mjs'||path==='/capacity.mjs')return reply(200,readFileSync(new URL('.'+path,import.meta.url)),'text/javascript')
      if(Object.hasOwn(files,path)){
        const file=files[path]
        return reply(200,readFileSync(new URL('./'+file,import.meta.url)),file.endsWith('css')?'text/css':file.endsWith('svg')?'image/svg+xml':file.endsWith('mjs')?'text/javascript':'text/html')
      }
    }
    if(req.method==='POST'){
      if(req.headers.origin!==origin||req.headers['content-type']!=='application/json'||req.headers['x-radar']!=='1')return reply(403,{})
      if(path==='/stop'){if(job?.busy)job.stop();return reply(200,{})}
      if(path==='/capacity'){
        if(job?.busy)return reply(409,{error:'已有评测在运行'})
        inspection??=inspectAccount().finally(()=>{inspection=null})
        try{return reply(200,await inspection)}
        catch(e){return reply(503,{error:e.message.startsWith('账户额度')||e.message.startsWith('周额度')?e.message:'无法核对本机 Codex 账户，请确认登录后重试'})}
      }
      if(path==='/run'||path==='/repeat'){
        let s=''
        for await(const data of req){s+=data;if(s.length>4096)return reply(413,{})}
        if(job?.busy||inspection)return reply(409,{error:'已有评测或预检在运行'})
        try{
          const params=JSON.parse(s)
          if(path==='/run'&&params.bank==='frustrated-10'&&params.science!==true)throw Error('阻挫V2 必须启用逐题评测协议')
          job=path==='/repeat'?new Replication(nextBatch(readTrials(),params)):createJob(readRows(),params,readExtras())
        }catch(e){return reply(400,{error:e.message})}
        job.start().catch(()=>{job.busy=false;job.message='评测未完成'})
        return reply(202,job.state())
      }
    }
    reply(404,{})
  }catch{reply(500,{error:'无法读取本地数据'})}
})
server.on('error',e=>{console.log(e.code==='EADDRINUSE'?'Port 4173 is in use.':'Cannot start server.');process.exitCode=1})
server.listen(port,host,()=>console.log('Radar  '+origin))
for(const sig of ['SIGTERM','SIGINT'])process.on(sig,()=>{if(job?.busy)job.stop();server.close()})
