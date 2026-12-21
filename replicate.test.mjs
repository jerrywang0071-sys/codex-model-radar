import test from 'node:test'
import assert from 'node:assert/strict'
import {gradeForm,protocol,paper} from './replicate.mjs'
import {direction,contrast,summarize,combos,planned,quotas} from './stability.mjs'
import {nextBatch,digest,readTrials,Replication,schedule,verifyTrials} from './replicate-store.mjs'

const join=v=>v.map(a=>a.join(' ')).join('|')
const rounded=seed=>join(paper(seed).items.map(q=>q.target.map(Math.round)))
const options={seed:1,limit:23,ceiling:200000}
const fixture=seed=>combos.map(({model,level},i)=>({protocol,model,level,seed,hash:digest(seed),valid:true,
  usage:{totalTokens:500},score:i*4,logic:i*4,research:i*4}))

test('prompt lock, independent signed-count likelihood and posterior marginals',()=>{
  assert.equal(digest(1),'a43510454744d92ee0934cd6202e2e5bb488567ef4bc085de05421176bf487e2')
  assert.equal(digest(2),'6bdaa0a17358c872fdca82ed1f9f9f40da2e59e948d85d37e943c05400e33558')
  const letters=Array.from('ABCDEFGHIJKLMNOP')
  const worlds=[]
  function build(s,i){
    if(s.length===8){worlds.push(new Set(s));return}
    for(let k=i;k<=8+s.length;k++)build(s+letters[k],k+1)
  }
  build('',0)
  assert.equal(worlds.length,12870)
  for(const seed of [0,1,2]){
    const form=paper(seed)
    for(const [j,item] of form.items.entries()){
      const clues=Array.from(item.question.matchAll(/([A-P]{5})([+-])/g),m=>[Array.from(m[1]),m[2]==='+'])
      assert.equal(clues.length,j?14:seed?7:11)
      const totals=letters.map(()=>0)
      let denom=0
      for(const w of worlds){
        const ok=clues.map(([pool,observed])=>(pool.filter(ch=>w.has(ch)).length>2)===observed)
        let mass=0
        if(j===0)mass=Number(ok.every(Boolean))
        else for(const a of [true,false])for(const b of [true,false]){
          let weight=(a?0.8:0.2)*(b?0.8:0.2)
          for(const [k,good] of ok.entries())weight*=good===(k<7?a:b)?0.9:0.1
          mass+=weight
        }
        denom+=mass
        for(const ch of w)totals[letters.indexOf(ch)]+=mass
      }
      if(!j)assert.equal(denom,[52,383,409][seed])
      assert.ok(totals.every((v,i)=>Math.abs(v*100/denom-item.target[i])<1e-8))
    }
    const constant=v=>join([Array(16).fill(v),Array(16).fill(v)])
    assert.equal(gradeForm(seed,constant(50)).score,0)
    assert.ok(gradeForm(seed,constant(0)).score<0)
    assert.ok(gradeForm(seed,rounded(seed)).score>95)
    for(const raw of ['1|1',constant(101),constant(50)+' 5'])assert.equal(gradeForm(seed,raw).valid,false)
  }
})

test('complete paired forms only, no duplicates, no pilot or legacy votes',()=>{
  const f=fixture(1),g=fixture(2)
  const r=summarize([...f,...g.slice(1),{...g[0],valid:false},...fixture(0),{valid:true}])
  assert.deepEqual([r.complete,r.partial.length,r.shifts.length,r.comparisons.length,r.counts.unknown],[1,23,6,276,276])
  assert.deepEqual(r.primary.diffs,[6])
  assert.equal(r.shifts[0].avg,4)
  assert.equal(r.comparisons[0].losses,1)
  assert.equal(summarize([...f,...g]).complete,2)
  assert.throws(()=>summarize([...f,f[0]]))
  assert.throws(()=>summarize([f[0],{...f[1],hash:'other'}]))
  assert.throws(()=>summarize([{...f[1],split:true}]))
})

test('sequential evidence boundary, both directions and practical ties',()=>{
  assert.ok(direction(Array(6).fill(6)).peak<40)
  assert.ok(direction(Array(7).fill(6)).peak>=40)
  assert.equal(contrast(Array(15).fill(-5)).status,'unknown')
  assert.equal(contrast(Array(16).fill(-5)).status,'down')
  assert.equal(contrast(Array(16).fill(5)).status,'up')
  assert.equal(contrast(Array(80).fill(2)).status,'unknown')
  assert.equal(contrast([2,0,-2,-3,3]).close,3)
})

test('same whole prompts, budget checks before dispatch and failed answers can resume',async()=>{
  const rows=[],calls=[]
  const fake=()=>({init:async()=>{},close(){},quota:async()=>calls.length>=2?21:20,
    answer:async(model,level,prompt)=>{
      calls.push(prompt)
      return {model,level,raw:rounded(1),usage:{inputTokens:5400,outputTokens:600,totalTokens:6000}}
    }})
  const batch=new Replication(nextBatch(rows,{...options,parallel:1}),fake,r=>rows.push(r))
  await batch.start()
  assert.equal(batch.spent,12000)
  assert.deepEqual(calls,[paper(1).prompt,paper(1).prompt])
  assert.deepEqual(nextBatch(rows,options).list,schedule(1).slice(2))
  assert.throws(()=>nextBatch(rows,{...options,seed:2}))
  const complete=fixture(1).map(r=>({...r,...gradeForm(1,rounded(1)),usage:{inputTokens:200,outputTokens:300,totalTokens:500}}))
  assert.throws(()=>nextBatch(complete,options))
  assert.equal(nextBatch(complete,{...options,seed:2}).list.length,24)
  assert.throws(()=>nextBatch([...complete.slice(1),complete[1]],{...options,seed:2}),/重复/)
  assert.throws(()=>verifyTrials([{...rows[0],research:999}]),/校验失败/)
  const limited=new Replication(nextBatch([],{...options,ceiling:20000}),fake,()=>{})
  await limited.start()
  assert.equal(limited.done,1)
  const denied=new Replication(nextBatch(rows,{...options,limit:21}),fake,r=>rows.push(r))
  await denied.start()
  assert.equal(denied.done,0)
  assert.equal(rows.length,2)
  const near=new Replication(nextBatch(rows,{...options,limit:22,parallel:6}),fake,r=>rows.push(r))
  await near.start()
  assert.equal(near.done,0)
  assert.equal(rows.length,2)
  const bulk=[]
  const wide=new Replication(nextBatch([],{...options,parallel:8,ceiling:600000}),fake,r=>bulk.push(r))
  await wide.start()
  assert.equal(wide.done,24)
  assert.equal(verifyTrials(bulk).length,24)
  const err=()=>({...fake(),answer:async()=>{throw Error('offline')}})
  const bad=new Replication(nextBatch(rows,{...options,count:1}),err,r=>rows.push(r))
  await bad.start()
  assert.equal(rows.at(-1).valid,false)
  assert.deepEqual(nextBatch(rows,options).list,schedule(1).slice(2))
})

test('inverse costs are frozen, shared forms count once, no unpaired scores enter a difference',()=>{
  const rows=[1,2,3,4].flatMap(k=>fixture(k).map((r,i)=>({...r,usage:{totalTokens:i<3?8000:i<10?12000:26000}})))
  const q=quotas(rows)
  assert.deepEqual([q[0],q[3],q[20]],[7,5,2])
  const counts=combos.map(()=>0)
  for(let k=5;k<12;k++){
    const take=planned(k,q)
    const batch=fixture(k).filter((_,i)=>take.includes(i))
    for(const i of take)counts[i]++
    const inProgress=summarize([...rows,...batch.slice(1)])
    assert.equal(inProgress.next,k)
    assert.equal(inProgress.partial.length,take.length-1)
    rows.push(...batch)
    assert.deepEqual(quotas(rows),q)
  }
  assert.deepEqual(counts,q)
  const s=summarize(rows)
  assert.deepEqual([s.complete,s.forms.length,s.comparisons.length,s.shifts[0].diffs.length],[6,11,276,6])
  for(const {a,b,left,right,diffs,seeds,avg} of s.comparisons){
    assert.equal(diffs.length,4+Math.min(q[a],q[b]))
    assert.equal(seeds.length,new Set(seeds).size)
    assert.equal(avg,left.score-right.score)
  }
  assert.throws(()=>summarize([...rows,fixture(6)[23]]),/计划外/)
})

test('saved answers regrade without a model call',async()=>{
  const rows=readTrials(),unique=new Set()
  for(const r of rows){
    assert.equal(r.hash,digest(r.seed))
    if(!r.valid)continue
    const id=[r.seed,r.model,r.level].join('/')
    assert.ok(!unique.has(id));unique.add(id)
    assert.equal(r.usage.totalTokens,r.usage.inputTokens+r.usage.outputTokens)
    if(r.answers){
      const check=gradeForm(r.seed,join(r.answers))
      for(const k in check)assert.deepEqual(r[k],check[k])
    }
  }
  const s=summarize(rows)
  if(s.allocation)assert.deepEqual(s.allocation,[7,6,6,7,7,6,3,6,6,5,3,4,5,3,2,3,6,4,3,4,6,6,4,3])

  // Verify Replication strips answers and verifyTrials accepts result-only rows.
  const saved=[]
  const runner={init:async()=>10,quota:async()=>10,close(){},interrupt(){},
    answer:async(m,l)=>({model:m,level:l,raw:rounded(1),ms:50,at:1,retries:0,usage:{inputTokens:10,outputTokens:20,totalTokens:30}})}
  const rep=new Replication({seed:1,list:[[0,'high']],limit:90,parallel:1,ceiling:50000},()=>runner,r=>saved.push(r))
  await rep.start()
  assert.equal(saved.length,1)
  assert.equal('answers' in saved[0],false)
  assert.equal('raw' in saved[0],false)
  assert.equal(verifyTrials(saved).length,1)
  assert.throws(()=>verifyTrials([{...saved[0],score:NaN}]))
  assert.throws(()=>verifyTrials([{...saved[0],usage:{inputTokens:-1,outputTokens:31,totalTokens:30}}]))
})
