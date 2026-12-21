import {models,levels,version} from './quiz.mjs'
import {Runner,perqUntimedRuleSet} from './codex.mjs'
import {preview,probeReserve,reserve} from './capacity.mjs'

// The setup dialog may read account metadata, never start an inference.
export async function inspectAccount(create=()=>new Runner({inspectOnly:true})){
  const client=create()
  try{
    await client.init()
    const supported=models.map((_,i)=>levels.filter(l=>client.supports(i,l)))
    return {...client.windows,supported}
  }finally{await client.close()}
}

const probeText='Reply with exactly OK. No explanation.'
const budgetPause='预计下题超出软预算，已暂停'
export class AdaptiveBatch {
  constructor(spec,create,save,purge){
    Object.assign(this,{spec,create,save,purge})
    this.plan=preview(spec.list,spec.maxParallel,spec.budget)
  }
  pool=[]
  active=new Map()
  estimates=new Map()
  waiting=[]
  waves=[]
  busy=true
  done=0
  spent=0
  missing=0
  unknownReserve=0
  probes=0
  probeTokens=0
  measured=0
  width=0
  cursor=0
  message='检查账户与模型'
  state(){
    const active=[...this.active].map(([runner,a])=>({
      model:a.pair[0],level:a.pair[1],question:a.i+1,timing:runner.live
    }))
    return {busy:this.busy,done:this.done,total:this.spec.list.length,round:this.spec.round,
      spent:this.spent,missing:this.missing,message:this.message,active,
      capacity:{waves:this.waves,ceiling:this.plan.width,measured:this.measured,width:this.width,
        probes:this.probes,tokens:this.probeTokens,reason:this.reason}}
  }
  wake(){for(const resolve of this.waiting.splice(0))resolve()}
  pause(message){this.paused??=message;this.message=this.paused;this.wake()}
  stop(){
    this.cancelled=true
    this.pause('正在停止')
    for(const runner of this.pool)runner.interrupt()
  }
  check(week){
    if(this.paused)throw Error(this.paused)
    if(!Number.isFinite(week)||week>=this.spec.weekLimit)throw Error('已到周用量上限或读数不可用，已停止')
    this.week??=week
    if(week!==this.week)throw Error('周用量读数变化，已暂停')
  }
  async prepare(n){
    const fresh=[]
    while(this.pool.length<n){
      const runner=this.create()
      this.pool.push(runner)
      fresh.push(runner)
    }
    const init=await Promise.allSettled(fresh.map(r=>r.init()))
    for(const result of init){
      if(result.status==='rejected')throw result.reason
      this.check(result.value)
    }
    if(this.spec.list.some(([m,l])=>!this.pool[0].supports(m,l)))throw Error('本机不支持所选组合，已停止')
  }
  async calibrate(){
    await this.prepare(1)
    this.width=1
    let baseline
    for(const n of this.plan.waves){
      if(this.paused)throw Error(this.paused)
      const needed=this.spec.list.slice(0,n).reduce((s,p)=>s+reserve(p),n*probeReserve)
      if(needed+this.spent>this.spec.budget){
        this.reason='余量不足，停止升档'
        break
      }
      this.message='短请求检测 · '+n+' 路'
      await this.prepare(n)
      this.check(await this.pool[0].quota())
      // Each wave has to overlap in wall time and complete within a bounded
      // latency relative to the single request. This is not a provider limit.
      const results=await Promise.allSettled(this.pool.slice(0,n).map(async(r,j)=>{
        const [m,l]=this.spec.list[j]
        this.probes++
        let receipt
        try{
          const p=await r.answer(m,l,probeText,false,{probe:true})
          receipt=p.usage
          if(p.raw.trim()!=='OK'||p.retries||!p.timing)throw Error('短请求回执异常')
          return p.timing
        }catch(e){receipt??=e.usage;throw e}
        finally{
          if(!receipt?.totalTokens)this.missing++
          const tokens=receipt?.totalTokens??0
          this.spent+=tokens;this.probeTokens+=tokens
        }
      }))
      const error=results.find(p=>p.status==='rejected')
      if(error)throw Error('并发检测未通过，未发正式题 · '+error.reason.message)
      const times=results.map(p=>p.value)
      const maxMs=Math.max(...times.map(t=>t.elapsedMs))
      baseline??=maxMs
      const overlap=n===1||Math.max(...times.map(t=>t.startedAt))<Math.min(...times.map(t=>t.startedAt+t.elapsedMs))
      const passed=overlap&&maxMs<=Math.max(baseline*3,baseline+3500)
      this.waves.push({n,maxMs,passed})
      if(!passed){this.reason=overlap?'短请求延迟上升，已回退':'未观测到全部请求重叠，已回退';break}
      this.width=this.measured=n
    }
    this.check(await this.pool[0].quota())
  }
  // Reserve a single question, rechecking after every asynchronous boundary.
  // A pause drains outstanding work without launching the next question.
  async acquire(runner,pair,i){
    while(!this.paused){
      if(this.active.size<this.width){
        this.check(await runner.quota())
        if(this.active.size>=this.width)continue
        const committed=this.spent+this.unknownReserve+[...this.active.values()].reduce((s,a)=>s+a.held,0)
        const held=this.width===1?(this.estimates.get(pair)??reserve(pair)):reserve(pair)
        if(committed+held<=this.spec.budget||!committed){
          this.active.set(runner,{pair,i,held,width:this.width})
          return
        }
        if(!this.active.size)throw Error(budgetPause)
      }
      await new Promise(resolve=>this.waiting.push(resolve))
    }
    throw Error(this.paused)
  }
  release(runner,q){
    const a=this.active.get(runner)
    if(!a)return
    this.active.delete(runner)
    if(q.notSent){this.wake();return}
    if(q.usage?.totalTokens){
      this.spent+=q.usage.totalTokens
      this.estimates.set(a.pair,Math.max(1000,q.usage.totalTokens,this.estimates.get(a.pair)??0))
    }
    else{this.missing++;this.unknownReserve+=a.held}
    if(q.timing)q.timing.parallel=a.width
    if(q.timeout&&this.width>1&&a.width===this.width){
      this.width=Math.max(1,Math.floor(this.width/2))
      this.reason='正式题超时，后续降至 '+this.width+' 路'
    }
    this.wake()
  }
  async worker(runner){
    const {round,seed,list,previous}=this.spec
    while(!this.paused&&this.cursor<list.length){
      const pair=list[this.cursor++], [model,level]=pair
      const done=previous.get(model+'/'+level)??[],start=Date.now()
      const base={version,round,seed,model,level,before:this.week,science:true,ruleSet:this.spec.ruleSet??perqUntimedRuleSet}
      let result
      try{
        result=await runner.runPerQuestion(model,level,seed,{ruleSet:base.ruleSet,done,
          beforeQuestion:i=>this.acquire(runner,pair,i),
          beforeSend:()=>{if(this.paused)throw Error(this.paused)},
          progress:(_n,_total,q)=>this.release(runner,q)})
      }catch(e){
        this.pause(e.message)
        const started=this.active.has(runner)&&!e.notSent
        this.release(runner,e)
        const questions=e.questions??done
        if(started||questions.length>done.length){
          const tokens=questions.slice(done.length).reduce((s,q)=>s+(q.usage?.totalTokens??0),e.usage?.totalTokens??0)
          this.save({...base,at:Date.now(),ms:Date.now()-start,valid:false,questions,
            error:this.cancelled?'中断':e.message,failedTiming:e.timing,usage:e.usage,charged:{totalTokens:tokens}})
        }
        return
      }
      this.save({...base,...result})
      this.purge(round,model,level)
      this.done++
    }
  }
  async start(){
    try{
      await this.calibrate()
      this.message='正式评测'
      const workers=this.pool.slice(0,this.width).map(r=>this.worker(r).catch(e=>this.pause(e.message)))
      await Promise.all(workers)
      this.message=this.paused??'本批已完成'
    }catch(e){this.message=e.message}
    finally{
      const closed=await Promise.allSettled(this.pool.map(async r=>r.close()))
      if(this.cancelled)this.message='已停止'
      if(closed.some(r=>r.status==='rejected'))this.message='隔离进程或临时目录清理失败，已停止'
      this.busy=false
    }
  }
}
