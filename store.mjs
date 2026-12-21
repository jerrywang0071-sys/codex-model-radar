import {appendFileSync,readFileSync,writeFileSync,existsSync,renameSync} from 'node:fs'
import {randomUUID} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {version,legacy,layered,focus,published,probe,mixed,signal,frontier,frustrated,strictBanks,levels,models,form,coverage} from './quiz.mjs'
import {tiebreak} from './tiebreak.mjs'
import {Runner,perqRuleSet,perqUntimedRuleSet} from './codex.mjs'
import {reserve,budgets} from './capacity.mjs'
import {AdaptiveBatch} from './adaptive.mjs'

const archivedRules=new Set(['science-timed-v1','perq-timed-v1'])
export function resolveBatchRounds(specArg,rows,bank=version){
  const text=String(specArg??'').trim()
  if(!text)throw Error('请指定轮次或运行次数')
  const countMatch=/^(?:--?(?:runs|count)=|runs=|count=)(\d+)$|^(\d+)(?:次|轮)$/.exec(text)
  if(countMatch){
    const n=Number(countMatch[1]??countMatch[2])
    if(!Number.isSafeInteger(n)||n<1||n>64)throw Error('运行次数需在 1–64 之间')
    const latest=Math.max(0,...rows.map(r=>r.round))
    let start=1
    while(start<=latest){
      const prior=rows.filter(r=>r.round===start)
      const archived=prior.some(r=>archivedRules.has(r.ruleSet))
      const complete=prior.filter(r=>r.valid).length>=models.length*levels.length
      if(form(rows,start).version===bank&&!archived&&!complete)break
      start++
    }
    return Array.from({length:n},(_,k)=>start+k)
  }
  const plusMatch=/^(\d+)\+(\d+)$/.exec(text)
  if(plusMatch){
    const start=Number(plusMatch[1]),n=Number(plusMatch[2])
    if(!Number.isSafeInteger(start)||start<1||!Number.isSafeInteger(n)||n<1||n>64)throw Error('轮次范围无效')
    return Array.from({length:n},(_,k)=>start+k)
  }
  const rangeMatch=/^(\d+)-(\d+)$/.exec(text)
  if(rangeMatch){
    const a=Number(rangeMatch[1]),b=Number(rangeMatch[2])
    if(!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<1||b<a||b-a+1>64)throw Error('轮次区间无效')
    return Array.from({length:b-a+1},(_,k)=>a+k)
  }
  const list=text.split(',').filter(Boolean).map(Number)
  if(!list.length||list.some(r=>!Number.isSafeInteger(r)||r<1))throw Error('轮次列表无效')
  return [...new Set(list)]
}

const file=new URL('./results.jsonl',import.meta.url)
const tieFile=new URL('./tiebreak.jsonl',import.meta.url)
export function readExtras(){
  if(!existsSync(tieFile))return []
  return readFileSync(tieFile,'utf8').split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line))
}
export function readRows(){
  if(!existsSync(file))return []
  const rows=readFileSync(file,'utf8').split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line))
  const forms=new Map()
  for(const r of rows){
    const key=r.version+'/'+r.seed
    if(![legacy,layered,focus,published,probe,mixed,signal,frontier,frustrated,version].includes(r.version)||forms.has(r.round)&&forms.get(r.round)!==key)throw Error('题库版本或轮次异常')
    forms.set(r.round,key)
  }
  return rows
}
export const cost = rows => rows.reduce((n,r)=>n+((r.charged??r.usage)?.totalTokens||0),0)
export function plan(rows,{round,picks,budget,bank,parallel=1,maxParallel=4,split=false,chunk=4,tie,timeHint=false,weekLimit=98,science=false},extras=[]){
  const latest=Math.max(0,...rows.map(r=>r.round))
  if(!Number.isSafeInteger(round)||round<1||round>latest+1)throw Error('轮次无效')
  const spec=form(rows,round)
  if(bank!==version||spec.version!==version)throw Error('旧卷已归档，请刷新后选择新版轮次')
  const auto=parallel==='auto'
  if(auto?!Number.isInteger(maxParallel)||maxParallel<1||maxParallel>24:![1,2,3,4].includes(parallel))throw Error('并行数无效')
  if(typeof split!=='boolean'||![1,2,4].includes(chunk))throw Error('分卷设置无效')
  if(auto?!budgets.includes(budget):![5000,10000,20000,30000,40000].includes(budget)&&!(parallel>1&&[80000,120000,160000,200000].includes(budget)))throw Error('预算无效')
  if(!Array.isArray(picks)||picks.length===0||picks.length>24)throw Error('请选择评测组合')
  const extra=tie!==undefined
  if(typeof science!=='boolean'||science&&(!strictBanks.includes(bank)||extra||split||timeHint))throw Error('限时评测不支持加试、手动拆卷或额外提示')
  const prior=rows.filter(r=>r.round===round)
  // Historical 900s-limited or restricted-method rounds remain readable, but cannot be extended.
  if(prior.some(r=>archivedRules.has(r.ruleSet)))throw Error('旧规则已归档，请选择新轮次')
  // New rounds run each question independently without an artificial 900 s cutoff.
  const ruleSet=science?(prior.find(r=>r.ruleSet)?.ruleSet??perqUntimedRuleSet):undefined
  if(auto&&![perqRuleSet,perqUntimedRuleSet].includes(ruleSet))throw Error('自动并发仅支持独立单题评测')
  if(science&&(!['fair-timed-v1',perqRuleSet,perqUntimedRuleSet].includes(ruleSet)||prior.some(r=>r.ruleSet&&r.ruleSet!==ruleSet)))throw Error('同轮规则不一致')
  // An infrastructure fault in the per-question protocol is not a model result; it may resume.
  const fault=r=>[perqRuleSet,perqUntimedRuleSet].includes(r.ruleSet)&&!r.valid
  if(prior.some(r=>r.science)&&!science)throw Error('限时评测禁止手动拆卷或加试')
  if(science&&prior.some(r=>!r.science))throw Error('同轮不能混用不同限时规则')
  if(typeof timeHint!=='boolean'||timeHint&&(!split||chunk!==1||extra||bank!=='frontier-8'))throw Error('限时提示仅适用于逐题前沿卷')
  if(!Number.isInteger(weekLimit)||weekLimit<1||weekLimit>98)throw Error('周用量上限无效')
  if(extra&&(!Number.isInteger(tie)||tie<0||tie>63))throw Error('加试参数无效')
  const pool=extra?extras.filter(x=>x.tie===tie):rows
  const keys=new Set(pool.filter(r=>r.round===round&&(r.valid||r.science)&&!fault(r)).map(r=>r.model+'-'+r.level))
  const eligible=new Set()
  if(extra){
    const {ties,tieData}=coverage(rows,round,models.map((_,i)=>i),extras)
    for(const group of ties)for(const r of group)if(tieData.get(r).length===tie)eligible.add(r.model+'-'+r.level)
  }
  const list=[]
  for(const pair of picks){
    if(!Array.isArray(pair))throw Error('组合无效')
    const [model,level]=pair
    if(!Number.isInteger(model)||!models[model]||!levels.includes(level))throw Error('模型或档位无效')
    const key=model+'-'+level
    if(rows.some(r=>(science||r.science)&&!fault(r)&&r.version===bank&&r.seed===spec.seed&&r.model===model&&r.level===level)){
      if(prior.some(r=>r.model===model&&r.level===level&&!fault(r)))continue
      throw Error('禁止重复使用同一题面')
    }
    if(extra&&!keys.has(key)&&!eligible.has(key))throw Error('只对该轮仍同分的组合加试')
    if(!keys.has(key)){list.push([model,level]); keys.add(key)}
  }
  if(!list.length)throw Error('本轮所选组合已测完')
  if(parallel>1&&budget<list.slice(0,parallel).reduce((n,p)=>n+reserve(p),0))throw Error('本批软预算不足以覆盖第一批并行请求')
  const previous=new Map()
  if(split)for(const r of pool)if(r.partial&&r.round===round&&r.seed===spec.seed&&r.version===bank&&!!r.timeHint===timeHint)previous.set(r.model+'/'+r.level,r.partial)
  // Resume per-question attempts from the latest fault record of the same form.
  if([perqRuleSet,perqUntimedRuleSet].includes(ruleSet))for(const r of prior)if(fault(r)&&r.seed===spec.seed&&Array.isArray(r.questions))previous.set(r.model+'/'+r.level,r.questions)
  return {round,seed:spec.seed,list,budget,parallel,maxParallel,split,previous,chunk,tie,timeHint,weekLimit,science,ruleSet}
}

export function stripRecord(row){
  const out={...row}
  if(Array.isArray(out.parts)){
    out.partCount??=out.parts.length
    out.heuristic??=out.parts.some(p=>p.heuristic)
    out.timed??=out.parts.some(p=>p.timed)
  }
  if(Array.isArray(out.questions))out.questions=out.questions.map(({answer,...q})=>q)
  delete out.parts
  delete out.answers
  delete out.raw
  delete out.partial
  return out
}
export function purgeAttemptRecords(target,round,model,level,tie){
  if(!existsSync(target))return
  const lines=readFileSync(target,'utf8').split(/\r?\n/).filter(Boolean)
  let changed=false
  const next=lines.map(line=>{
    const r=JSON.parse(line)
    if(r.round===round&&r.model===model&&r.level===level&&(r.tie??undefined)===tie){
      if('answers' in r||'raw' in r||'partial' in r||'parts' in r||r.questions?.some?.(q=>'answer' in q)){
        changed=true
        return JSON.stringify(stripRecord(r))
      }
    }
    return line
  })
  if(changed){
    const tmp=(target instanceof URL?fileURLToPath(target):target)+'.'+randomUUID()+'.tmp'
    writeFileSync(tmp,next.join('\n')+'\n',{flag:'wx',flush:true})
    renameSync(tmp,target)
  }
}

export class Job {
  constructor(spec,create=()=>new Runner(),save,purge){
    const target=spec.tie===undefined?file:tieFile
    this.spec=spec;this.create=create
    this.save=save??(r=>appendFileSync(target,JSON.stringify(r)+'\n'))
    this.purge=purge??(save?()=>{}:(r,m,l,t)=>purgeAttemptRecords(target,r,m,l,t))
  }
  busy=true
  done=0
  spent=0
  message='检查账户与模型'
  stop(){this.cancelled=true;this.adaptive?.stop();this.runner?.interrupt();this.tasks?.forEach(t=>t.stop())}
  state(){
    if(this.adaptive)return this.adaptive.state()
    if(this.tasks){
      const active=this.tasks.filter(t=>t.busy)
      const sum=key=>this.tasks.reduce((total,t)=>total+t[key],0)
      return {busy:this.busy,done:sum('done'),total:this.spec.list.length,spent:sum('spent'),round:this.spec.round,
        message:active.length?active.map(t=>t.message).join(' / '):this.message}
    }
    return {busy:this.busy,done:this.done,total:this.spec.list.length,spent:this.spent,message:this.message,round:this.spec.round}
  }
  async start(){
    if(this.spec.parallel==='auto'){
      this.adaptive=new AdaptiveBatch(this.spec,this.create,r=>this.save(stripRecord(r)),this.purge)
      try{await this.adaptive.start()}
      finally{
        const {message,spent,done}=this.adaptive
        Object.assign(this,{message,spent,done,busy:false})
      }
      return
    }
    const {round,seed,list,budget,split,previous,chunk,tie,timeHint,weekLimit,science,ruleSet}=this.spec
    if(this.spec.parallel>1){
      // Limit the cost of concurrent work by reserving the expected usage of each active request.
      // A failure or change in weekly usage stops new dispatch without discarding pending responses.
      this.tasks=[]
      const batch={week:null,paused:false}
      const slot=async()=>{
        while(!batch.paused&&!this.cancelled&&this.tasks.length<list.length){
          const pair=list[this.tasks.length],estimate=reserve(pair)
          const allocated=this.tasks.reduce((n,t)=>n+(t.busy?t.spec.budget:t.spent),0)
          if(allocated+estimate>budget)return
          const task=new Job({round,seed,list:[pair],budget:estimate,parallel:1,batch,split,previous,chunk,tie,timeHint,weekLimit,science,ruleSet},this.create,this.save,this.purge)
          this.tasks.push(task)
          await task.start()
          if(task.message!=='本批已完成')batch.paused=true
        }
      }
      try{
        await Promise.allSettled(Array.from({length:this.spec.parallel},slot))
        const issue=this.tasks.find(t=>t.message!=='本批已完成')
        this.message=this.cancelled?'已停止':issue?.message??(this.tasks.length<list.length?'预计下次将超出预算，已暂停':'本批已完成')
      }finally{this.busy=false}
      return
    }
    try{
      const runner=this.runner=this.create()
      const startUsage=await runner.init()
      const batch=this.spec.batch
      if(batch)batch.week??=startUsage
      for(const [model,level] of list){
        if(this.cancelled)break
        const before=await runner.quota()
        if(before>=weekLimit){this.message='已到周用量上限，已停止';break}
        if(before!==startUsage||batch&&batch.week!==before){this.message='周用量读数变化，已暂停';break}
        if(batch?.paused){this.message='本批已暂停';break}
        if(this.cancelled)break
        this.message=models[model]+' · '+level+(split?'（分卷）':tie!==undefined?'（同分加试）':'')
        const at=Date.now()
        let result
        if(ruleSet===perqRuleSet||ruleSet===perqUntimedRuleSet){
          const prevDone=previous?.get(model+'/'+level)??[]
          try{result=await runner.runPerQuestion(model,level,seed,{ruleSet,done:prevDone,
            beforeQuestion:async i=>{
              if(this.cancelled)throw Error('中断')
              if(i>0){
                const w=await runner.quota()
                if(w>=weekLimit)throw Error('已到周用量上限，已停止')
                if(w!==startUsage||batch&&batch.week!==w)throw Error('周用量读数变化，已暂停')
              }
            },
            progress:(n,total)=>{this.message=models[model]+' · '+level+'（第 '+n+'/'+total+' 题）'}})}
          catch(e){
            const used=(e.questions??[]).slice(prevDone.length).reduce((n,q)=>n+(q.usage?.totalTokens||0),0)+(e.usage?.totalTokens||0)
            this.spent+=used
            this.save(stripRecord({version,round,seed,model,level,before,science:true,ruleSet,at:Date.now(),ms:Date.now()-at,usage:e.usage,charged:used?{totalTokens:used}:undefined,questions:e.questions??[],valid:false,error:this.cancelled?'中断':e.message}))
            throw e
          }
          this.save(stripRecord({version,round,seed,before,...result}))
          this.purge(round,model,level,tie)
          this.spent+=(result.charged??result.usage).totalTokens||0
          this.done++
          this.message='本批已完成'
          if(this.done<list.length&&this.spent+Math.max(1000,Math.ceil(this.spent/this.done))>budget){this.message='预计下次将超出预算，已暂停';break}
          continue
        }
        try{result=await runner.run(model,level,seed,{split,chunk,before,timeHint,science,ruleSet,progress:(n,total)=>{this.message=models[model]+' · '+level+'（'+n+'/'+total+'）'},previous:previous?.get(model+'/'+level),test:tie===undefined?null:tiebreak(tie)})}
        catch(e){
          if(e.usage?.totalTokens)this.spent+=e.usage.totalTokens
          const rawRec={version,round,seed,tie,model,level,before,timeHint,science,...e.trial,at:Date.now(),ms:Date.now()-at,usage:e.usage,partial:e.partial,split,valid:false,error:this.cancelled?'中断':e.message}
          if(this.cancelled)delete rawRec.deadlineExceeded
          const keepPartial=Boolean(split&&!science&&e.partial)
          this.save(keepPartial?rawRec:stripRecord(rawRec))
          if(!keepPartial)this.purge(round,model,level,tie)
          throw e
        }
        this.save(stripRecord({version,round,seed,tie,before,timeHint,science,...result}))
        this.purge(round,model,level,tie)
        this.spent+=(result.charged??result.usage).totalTokens
        this.done++
        this.message='本批已完成'
        if(!result.valid){this.message='答案格式异常，已暂停';break}
        if(this.done<list.length&&this.spent+Math.max(1000,Math.ceil(this.spent/this.done))>budget){
          this.message='预计下次将超出预算，已暂停';break
        }
      }
    }catch(e){this.message=e.message}
    finally{
      if(this.cancelled)this.message='已停止'
      try{await this.runner?.close()}catch{this.message='隔离进程或临时目录清理失败，已停止'}
      this.busy=false
    }
  }
}

export function remainingPicks(rows,round,picks,bank=version,science=true){
  const fault=r=>[perqRuleSet,perqUntimedRuleSet].includes(r.ruleSet)&&!r.valid
  const prior=rows.filter(r=>r.round===round)
  const spec=form(rows,round)
  const done=new Set(prior.filter(r=>(r.valid||r.science)&&!fault(r)).map(r=>r.model+'-'+r.level))
  return picks.filter(pair=>{
    if(!Array.isArray(pair))return true
    const [m,l]=pair
    if(done.has(m+'-'+l))return false
    if(rows.some(r=>(science||r.science)&&!fault(r)&&r.version===bank&&r.seed===spec.seed&&r.model===m&&r.level===l))return false
    return true
  })
}

export function planSeries(rows,params,extras=[]){
  const runs=params.runs??1
  if(!Number.isSafeInteger(runs)||runs<1||runs>64)throw Error('连跑次数需在 1–64 之间')
  if(runs===1)return {runs:1,single:plan(rows,params,extras)}
  if(params.tie!==undefined)throw Error('同分加试不支持连跑多轮')
  const latest=Math.max(0,...rows.map(r=>r.round))
  const start=params.round
  if(!Number.isSafeInteger(start)||start<1||start>latest+1)throw Error('轮次无效')
  const rounds=Array.from({length:runs},(_,k)=>start+k)
  let totalPicks=0,firstSpec=null
  const synthRows=[...rows]
  for(const r of rounds){
    const spec=form(rows,r)
    if(params.bank!==version||spec.version!==version)throw Error('旧卷已归档，请刷新后选择新版轮次')
    const prior=rows.filter(x=>x.round===r)
    if(prior.some(x=>archivedRules.has(x.ruleSet)))throw Error('旧规则已归档，请选择新轮次')
    const rem=remainingPicks(rows,r,params.picks??[],params.bank,Boolean(params.science))
    totalPicks+=rem.length
    if(!firstSpec&&rem.length)firstSpec=plan(synthRows,{...params,round:r,picks:rem},extras)
    synthRows.push({round:r,version:spec.version,seed:spec.seed,science:Boolean(params.science),ruleSet:perqUntimedRuleSet,valid:true,model:-1,level:'high'})
  }
  if(!firstSpec)throw Error('所选轮次内均已测完')
  const {picks,runs:_r,...rest}=params
  return {runs,rounds,params:{...rest,picks},totalPicks}
}

export class MultiRoundJob{
  constructor(spec,create=()=>new Runner(),save,purge,read){
    this.spec=spec;this.create=create;this.save=save;this.purge=purge
    this.read=read??(()=>({rows:readRows(),extras:readExtras()}))
    this.activeRound=spec.rounds[0]
  }
  busy=true
  cancelled=false
  seriesIndex=0
  baseDone=0
  baseSpent=0
  currentJob=null
  message='准备多轮评测'
  stop(){this.cancelled=true;this.currentJob?.stop()}
  state(){
    const sub=this.currentJob?.busy?this.currentJob.state():null
    return {
      ...(sub??{}),
      busy:this.busy,
      done:this.baseDone+(sub?.done??0),
      total:Math.max(this.baseDone+(sub?.total??0),this.spec.totalPicks),
      spent:this.baseSpent+(sub?.spent??0),
      round:this.activeRound,
      message:sub?.message??this.message,
      series:{current:this.seriesIndex+1,total:this.spec.rounds.length,round:this.activeRound}
    }
  }
  async start(){
    try{
      for(let k=0;k<this.spec.rounds.length;k++){
        if(this.cancelled){this.message='已停止';break}
        this.seriesIndex=k
        const round=this.spec.rounds[k]
        this.activeRound=round
        const {rows,extras}=this.read()
        const rem=remainingPicks(rows,round,this.spec.params.picks,this.spec.params.bank,Boolean(this.spec.params.science))
        if(!rem.length)continue
        const jobSpec=plan(rows,{...this.spec.params,round,picks:rem},extras)
        const sub=new Job(jobSpec,this.create,this.save,this.purge)
        this.currentJob=sub
        await sub.start()
        this.currentJob=null
        this.baseDone+=sub.done
        this.baseSpent+=sub.spent
        this.message=sub.message
        if(this.cancelled||sub.message!=='本批已完成')break
      }
      if(!this.cancelled&&this.message==='本批已完成')this.message='全部 '+this.spec.rounds.length+' 轮已完成'
    }catch(e){this.message=e.message}
    finally{
      this.currentJob=null
      if(this.cancelled)this.message='已停止'
      this.busy=false
    }
  }
}

export function createJob(rows,params,extras=[]){
  const planned=planSeries(rows,params,extras)
  return planned.single?new Job(planned.single):new MultiRoundJob(planned)
}
