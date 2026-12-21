// Batch runner for the per-question untimed protocol (perq-untimed-v1).
// Usage: node perq-batch.mjs <rounds|start+runs|runs次> <weekLimit%> [parallel]
//   e.g. node perq-batch.mjs 2次 50 8        (auto-selects 2 untimed rounds from earliest incomplete)
//        node perq-batch.mjs 6+4 50 8        (runs 4 rounds starting from round 6: 6,7,8,9)
//        node perq-batch.mjs 3,4,5 50 8      (explicit round list)
// Dispatches each individual question independently across workers, persists every
// finished question to .perq-checkpoint.json immediately, and appends each completed
// 4-question sheet (stripped of raw answers) to results.jsonl.
import {appendFileSync,existsSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {readRows,resolveBatchRounds,stripRecord} from './store.mjs'
import {Runner,perqUntimedRuleSet,perqPrompt,gradePerq,summarizePerq} from './codex.mjs'
import {form,models,version} from './quiz.mjs'

const rawArgs=process.argv.slice(2)
let roundArg=rawArgs[0],limitArg=rawArgs[1],parArg=rawArgs[2]
if(roundArg==='--runs'||roundArg==='--count'){roundArg='count='+rawArgs[1];limitArg=rawArgs[2];parArg=rawArgs[3]}
const rows=readRows()
const rounds=resolveBatchRounds(roundArg,rows,version)
const weekLimit=Number(limitArg)
const parallel=Number(parArg??8)
if(!rounds.length||!(weekLimit>0&&weekLimit<=98)||!Number.isInteger(parallel)||parallel<1||parallel>12)
  throw Error('用法: node perq-batch.mjs <如 2次 / 6+3 / 3,4,5> <周上限%> [并行1-12]')
const file=new URL('./results.jsonl',import.meta.url)
const ckptFile=new URL('./.perq-checkpoint.json',import.meta.url)
const save=r=>appendFileSync(file,JSON.stringify(stripRecord(r))+'\n')
const log=(...a)=>console.log(new Date().toLocaleTimeString('zh-CN',{hour12:false}),...a)

const ckpt=existsSync(ckptFile)?JSON.parse(readFileSync(ckptFile,'utf8')):{}
const writeCkpt=()=>writeFileSync(ckptFile,JSON.stringify(ckpt))

const addUsage=(dst,u)=>{for(const [k,v] of Object.entries(u??{}))if(Number.isFinite(v))dst[k]=(dst[k]??0)+v}
const groups=new Map()
const queue=[]
// Schedule slower efforts first so fast high/xhigh items pack the tail cleanly.
const order=['max','ultra','xhigh','high']
for(const round of rounds){
  const spec=form(rows,round)
  if(spec.version!==version)throw Error('第 '+round+' 轮不是当前题库')
  const prior=rows.filter(r=>r.round===round)
  if(prior.some(r=>r.ruleSet&&r.ruleSet!==perqUntimedRuleSet))throw Error('第 '+round+' 轮已用其他规则')
  for(const level of order)for(let m=0;m<models.length;m++){
    if(prior.some(r=>r.model===m&&r.level===level&&r.valid))continue
    const key=`${round}/${m}/${level}`
    const fault=prior.filter(r=>r.model===m&&r.level===level&&!r.valid).at(-1)
    const fromFault=(fault?.questions??[]).map(q=>({...q,fromFault:true}))
    const fromCkpt=ckpt[key]??[]
    const qs=Array(4).fill(null)
    for(const q of fromFault)if(q&&Number.isInteger(q.i))qs[q.i]=q
    for(const q of fromCkpt)if(q&&Number.isInteger(q.i)&&!qs[q.i])qs[q.i]=q
    const g={key,round,seed:spec.seed,model:m,level,qs,before:fault?.before??null}
    groups.set(key,g)
    for(let i=0;i<4;i++)if(!qs[i])queue.push({g,i,tries:0})
  }
}
log('待测',groups.size,'组 /',queue.length,'题；轮次',rounds.join(','),'；周上限',weekLimit+'%','；并行',parallel)
let stop=null,spent=0,finished=0,completedQs=0

function finalize(g){
  const qs=g.qs.map(({fromFault,...q})=>q)
  const usage={},chargedUsage={}
  let hasFault=false
  for(const q of g.qs){
    addUsage(usage,q.usage)
    if(q.fromFault)hasFault=true
    else addUsage(chargedUsage,q.usage)
  }
  const ms=qs.reduce((n,q)=>n+q.ms,0)
  const row={version,round:g.round,seed:g.seed,before:g.before,model:g.model,level:g.level,
    at:Date.now(),ms,retries:0,usage,charged:hasFault?chargedUsage:undefined,
    questions:qs,ruleSet:perqUntimedRuleSet,limitMs:null,perQuestion:true,science:true,...summarizePerq(qs)}
  save(row)
  delete ckpt[g.key]
  writeCkpt()
  finished++
  log('[完成]',models[g.model],g.level,'第'+g.round+'轮 得分',row.score,'分项',row.points.join('/'),'用时',(ms/1000).toFixed(1)+'s','Token',usage.totalTokens,'累计组',finished+'/'+groups.size)
}

async function worker(id){
  let runner=null
  while(!stop&&queue.length){
    const item=queue.shift()
    const {g,i}=item
    const name=`${models[g.model]} ${g.level} 第${g.round}轮 Q${i+1}`
    try{
      if(!runner){
        runner=new Runner()
        const u=await runner.init()
        if(u>=weekLimit){stop='周用量 '+u+'% 已到上限';queue.unshift(item);break}
      }
      const w=await runner.quota()
      if(w>=weekLimit){stop='周用量 '+w+'% 已到上限';queue.unshift(item);break}
      g.before??=w
      const text=perqPrompt(g.seed,i,version,perqUntimedRuleSet)
      const promptHash=createHash('sha256').update(text).digest('hex')
      log('[w'+id+'] 开始',name)
      const {raw,...meta}=await runner.answer(g.model,g.level,text,true,{timed:false})
      if(meta.retries)throw Object.assign(Error('禁止重试，本题未计分'),{usage:meta.usage})
      const graded=gradePerq(g.seed,i,raw,version)
      const q={i,points:graded.points,value:graded.value,format:graded.format,ms:meta.ms,timing:meta.timing,usage:meta.usage,promptHash,timeout:false}
      g.qs[i]=q
      completedQs++
      spent+=meta.usage?.totalTokens||0
      ckpt[g.key]=g.qs.filter(Boolean).map(({fromFault,...x})=>x)
      writeCkpt()
      log('[w'+id+'] 交题',name,'得分',q.points,'用时',(q.ms/1000).toFixed(1)+'s','Token',q.usage?.totalTokens,'累计新Token',spent)
      if(g.qs.every(Boolean))finalize(g)
    }catch(e){
      if(e.usage?.totalTokens)spent+=e.usage.totalTokens
      log('[w'+id+'] 故障',name,e.message)
      try{await runner?.close()}catch{}
      runner=null
      if(/额度/.test(e.message)){stop=e.message;queue.unshift(item);break}
      if(!stop&&item.tries<3&&!/上限|停止/.test(e.message))queue.push({...item,tries:item.tries+1})
    }
  }
  try{await runner?.close()}catch{}
}

await Promise.allSettled(Array.from({length:parallel},(_,i)=>worker(i+1)))
if(!queue.length&&!Object.keys(ckpt).length&&existsSync(ckptFile))rmSync(ckptFile,{force:true})
log('批次结束',stop??'全部派发完成','完成组',finished+'/'+groups.size,'完成题',completedQs,'剩余题',queue.length,'累计新Token',spent)
