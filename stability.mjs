import {models,levels} from './quiz.mjs'
import {protocol,pilotProtocol} from './replicate.mjs'

const sum=a=>a.reduce((s,x)=>s+x,0)
const mean=a=>a.length?sum(a)/a.length:null
export const combos=models.flatMap((name,model)=>levels.map(level=>({name,model,level})))
export const delta=2,threshold=22560
// The e-value in each direction tests a conditional practical win probability
// <= 1/2. A whole complete form is ONE draw. No per-item independence needed.
export function direction(differences){
  let peak=1,wins=0,losses=0
  const factors=[0.5,0.8,1],wealth=factors.map(()=>1)
  for(const d of differences){
    if(!Number.isFinite(d))throw Error('非有限分差')
    if(d>delta)wins++
    if(d< -delta)losses++
    for(let k=0;k<wealth.length;k++)wealth[k]*=1+(d>delta?1:-1)*factors[k]
    peak=Math.max(peak,mean(wealth))
  }
  return {wins,losses,close:differences.length-wins-losses,peak}
}
export function contrast(diffs){
  const positive=direction(diffs),negative=direction(diffs.map(d=>-d))
  const up=positive.peak>=threshold,down=negative.peak>=threshold
  return {diffs,avg:mean(diffs),...positive,reversePeak:negative.peak,
    status:up&&down?'conflict':up?'up':down?'down':'unknown'}
}
const pairs=arr=>arr.flatMap((a,i)=>arr.slice(i+1).map(b=>[a,b]))
const indexes=combos.map((_,i)=>i)
// After the first four full forms the user requested inverse-cost sampling.
// Freeze exposure counts using only those usage receipts, before new scores.
export function quotas(rows){
  const base=rows.filter(r=>r.valid&&r.protocol===protocol&&r.seed>0&&r.seed<=4)
  if(base.length<96)return null
  return combos.map(({model,level})=>{
    const paid=base.filter(r=>r.model===model&&r.level===level)
    if(paid.length!==4||new Set(paid.map(r=>r.seed)).size!==4)throw Error('初始成本依据不完整')
    return Math.min(7,Math.max(2,Math.round(60000/mean(paid.map(r=>r.usage.totalTokens)))))
  })
}
export function planned(seed,allocation){
  if(seed<=4)return indexes.slice()
  if(!allocation)throw Error('缺少前四卷')
  const cut=[1,5,3,7,2,6,4][(seed-5)%7]
  return indexes.filter(i=>allocation[i]>=cut)
}
const measures=['logic','research','score']
export function summarize(rows){
  const current=rows.filter(r=>r.protocol===protocol||r.seed===0&&r.protocol===pilotProtocol)
  const groups=new Map()
  for(const r of current){
    if(!r.valid||r.seed===0)continue
    if(r.split||!Number.isInteger(r.seed)||r.seed<1||!models[r.model]||!levels.includes(r.level)||
       !measures.every(k=>Number.isFinite(r[k]))||!r.hash||!r.usage?.totalTokens)throw Error('答卷字段异常')
    if(!groups.has(r.seed))groups.set(r.seed,new Map())
    const g=groups.get(r.seed),id=4*r.model+levels.indexOf(r.level)
    if(g.has(id)||g.size&&g.values().next().value.hash!==r.hash)throw Error('复测卷重复或题面不一致')
    g.set(id,r)
  }
  const allocation=quotas(current),forms=[]
  for(let k=1;k<=groups.size+1;k++){
    const g=groups.get(k)
    if(!g)break
    const required=planned(k,allocation)
    if([...g.keys()].some(i=>!required.includes(i)))throw Error('收到计划外答卷')
    if(g.size!==required.length)break
    forms.push(indexes.map(i=>g.get(i)))
  }
  const full=forms.filter(f=>f.every(Boolean))
  const complete=full.length
  const next=forms.length+1
  const partial=[...(groups.get(next)?.values()??[])]
  const records=combos.map((c,i)=>{
    const runs=full.map(f=>f[i])
    const sampled=forms.map(f=>f[i]).filter(Boolean)
    return {...c,runs,sampled,score:mean(runs.map(r=>r.score)),logic:mean(runs.map(r=>r.logic)),
      research:mean(runs.map(r=>r.research)),tokens:mean(runs.map(r=>r.usage.totalTokens))}
  })
  const comparisons=pairs(indexes).map(([a,b])=>{
    const shared=forms.filter(f=>f[a]&&f[b])
    const stats=i=>({score:mean(shared.map(f=>f[i].score)),logic:mean(shared.map(f=>f[i].logic)),
      research:mean(shared.map(f=>f[i].research)),tokens:mean(shared.map(f=>f[i].usage.totalTokens))})
    return {a,b,left:stats(a),right:stats(b),seeds:shared.map(f=>f[a].seed),...contrast(shared.map(f=>f[a].score-f[b].score))}
  })
  const counts={up:0,down:0,unknown:0,conflict:0}
  for(const pair of comparisons)counts[pair.status]++
  const means=full.map(f=>levels.map(l=>mean(f.filter(r=>r.level===l).map(r=>r.score))))
  const primary=means.map(m=>(m[2]+m[3])/2-m[1])
  const shifts=pairs(levels.map((_,i)=>i)).map(([a,b])=>({
    from:levels[a],to:levels[b],...contrast(means.map(m=>m[b]-m[a]))
  }))
  return {complete,forms,allocation,next,expected:planned(next,allocation),partial,records,comparisons,counts,shifts,primary:{...direction(primary),avg:mean(primary),diffs:primary},
    total:sum(current.map(r=>r.usage?.totalTokens??0)),missing:current.filter(r=>!r.usage).length,
    pilots:current.filter(r=>r.valid&&r.seed===0),failed:current.filter(r=>!r.valid).length}
}
