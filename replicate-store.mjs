import {appendFileSync,existsSync,readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {Runner} from './codex.mjs'
import {models,levels} from './quiz.mjs'
import {stripRecord} from './store.mjs'
import {summarize} from './stability.mjs'
import {paper,gradeForm,random,shuffle,protocol,pilotProtocol} from './replicate.mjs'

const path=new URL('./replicates.jsonl',import.meta.url)
export const digest=seed=>createHash('sha256').update(paper(seed).prompt).digest('hex')
export function verifyTrials(rows){
  const ids=new Set()
  for(const r of rows){
    const expected=r.seed===0?pilotProtocol:protocol
    if(r.protocol!==expected||r.hash!==digest(r.seed)||r.split||
       !Number.isInteger(r.model)||!models[r.model]||!levels.includes(r.level))throw Error('复测卷版本或组合异常')
    if(!r.valid)continue
    const key=[r.seed,r.model,r.level].join('/')
    if(ids.has(key))throw Error('复测组合重复')
    ids.add(key)
    if(r.answers!==undefined){
      const replay=gradeForm(r.seed,r.answers.map(a=>a.join(' ')).join('|'))
      if(!replay.valid||['score','logic','research'].some(k=>replay[k]!==r[k]))
        throw Error('复测答卷或用量校验失败')
    }else if(['score','logic','research'].some(k=>!Number.isFinite(r[k])||r[k]>100||r[k]<-1000)||
       Math.abs(r.score-(r.logic+r.research)/2)>1e-9){
      throw Error('复测答卷或用量校验失败')
    }
    if(!r.usage?.totalTokens||![r.usage.inputTokens,r.usage.outputTokens,r.usage.totalTokens].every(n=>Number.isSafeInteger(n)&&n>=0)||
       r.usage.totalTokens!==r.usage.inputTokens+r.usage.outputTokens)
      throw Error('复测答卷或用量校验失败')
  }
  return rows
}
export function readTrials(){
  if(!existsSync(path))return []
  return verifyTrials(readFileSync(path,'utf8').trim().split(/\r?\n/).filter(Boolean).map(line=>JSON.parse(line)))
}
export function schedule(seed){
  const rng=random(15637+seed)
  return shuffle(models.map((_,i)=>i),rng).flatMap(i=>shuffle(levels,rng).map(l=>[i,l]))
}
export function nextBatch(rows,{seed,limit,parallel=4,count=24,ceiling}){
  if(!Number.isInteger(seed)||seed<0||seed>9999||![1,2,3,4,6,8].includes(parallel)||
    !Number.isInteger(count)||count<1||count>24||!Number.isInteger(limit)||limit<1||limit>95||
    !Number.isSafeInteger(ceiling)||ceiling<1000||ceiling>1000000)throw Error('复测参数无效')
  const prev=verifyTrials(rows).filter(r=>r.protocol===(seed===0?pilotProtocol:protocol))
  const design=summarize(prev)
  if(seed&&seed!==design.next)throw Error('请按顺序完成计划中的卷次')
  const full=seed===0?[[2,'high'],[2,'max']]:schedule(seed).filter(([i,l])=>design.expected.includes(4*i+levels.indexOf(l)))
  const list=full.filter(([model,level])=>!prev.some(r=>r.seed===seed&&r.valid&&r.model===model&&r.level===level)).slice(0,count)
  if(!list.length)throw Error('此卷已完成')
  return {seed,list,limit,parallel,ceiling}
}
export class Replication {
  busy=true
  active=new Set()
  done=0
  spent=0
  constructor(spec,create=()=>new Runner(),save=r=>appendFileSync(path,JSON.stringify(r)+'\n')){
    this.spec=spec
    this.create=create
    this.save=save
  }
  stop(){this.halt='已停止';for(const r of this.active)r.interrupt()}
  state(){
    const {seed,list}=this.spec
    return {replication:true,seed,busy:this.busy,done:this.done,total:list.length,spent:this.spent,
      message:(seed?'复测卷 '+seed:'校准卷')+' · '+(this.halt??(this.busy?'进行中':'本批完成'))}
  }
  async start(){
    const {seed,list,limit,parallel,ceiling}=this.spec
    const {prompt}=paper(seed),hash=digest(seed)
    let cursor=0,first,reserved=0
    const slot=async()=>{
      let runner
      try{
        runner=this.create()
        this.active.add(runner)
        await runner.init()
        while(!this.halt&&cursor<list.length){
          const before=await runner.quota()
          if(this.halt||cursor>=list.length)break
          first??=before
          if(before>=limit||before!==first||before===limit-1&&parallel>1){this.halt='周用量检查点';break}
          const reserve={high:14000,xhigh:20000,max:45000,ultra:30000}[list[cursor][1]]
          if(this.spent+reserved+reserve>ceiling){
            if(!reserved)this.halt='本批用量检查点'
            break
          }
          reserved+=reserve
          const [model,level]=list[cursor++]
          const id={protocol:seed===0?pilotProtocol:protocol,seed,hash,model,level,before,started:Date.now()}
          let row
          try{
            const {raw,...meta}=await runner.answer(model,level,prompt)
            const {answers:_answers,...result}=gradeForm(seed,raw)
            row={...id,...meta,...result}
            if(!result.valid)this.halt='答卷格式异常'
          }catch(e){
            this.halt??='有请求中断'
            row={...id,at:Date.now(),ms:Date.now()-id.started,valid:false,usage:e.usage,error:e.message}
          }
          reserved-=reserve
          this.spent+=row.usage?.totalTokens??0
          this.save(stripRecord(row))
          if(row.valid)this.done++
        }
      }catch{this.halt??='初始化、额度检查或保存失败'}
      finally{
        this.active.delete(runner)
        try{await runner?.close()}catch{this.halt='隔离进程或临时目录清理失败，已停止'}
      }
    }
    try{await Promise.allSettled(Array.from({length:Math.min(parallel,list.length)},slot))}
    finally{this.busy=false}
  }
}
