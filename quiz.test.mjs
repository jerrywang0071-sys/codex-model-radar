import test from 'node:test'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {sheet,mixed,signal,frontier,frustrated,frustrated10,version,probe,published,focus,legacy,layered,grade,analysis,form,paired,coverage,models,levels} from './quiz.mjs'
import {readRows,readExtras,plan,Job,cost,stripRecord,purgeAttemptRecords} from './store.mjs'
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {Runner} from './codex.mjs'
import {tiebreak} from './tiebreak.mjs'

test('signal-7 recovery keeps question text, individual formats and scoring',async()=>{
  const {prompt,items}=sheet(0,signal)
  const [head,...lines]=prompt.split('\n')
  const key=items.map(q=>q.answer)
  for(const chunk of [4,2,1]){
    let cursor=0
    const mock=Object.create(Runner.prototype)
    mock.quota=async()=>38
    mock.answer=async(model,level,body)=>{
      assert.equal(body,[head.replace('8 段',chunk+' 段'),...lines.slice(cursor,cursor+chunk)].join('\n'))
      const raw=key.slice(cursor,cursor+chunk).join('|')
      cursor+=chunk
      return {model,level,raw,usage:{totalTokens:100},ms:5,retries:0}
    }
    const r=await mock.run(1,'max',0,{split:true,before:38,chunk,bank:signal})
    assert.equal(r.score,100)
    assert.deepEqual(r.answers,key)
    assert.ok(r.parts.every(p=>!p.heuristic))
    assert.equal(r.usage.totalTokens,800/chunk)
  }
  const runner=Object.create(Runner.prototype)
  const calls=[]
  runner.quota=async()=>38
  runner.answer=async(model,level,text)=>{
    const [intro,...q]=text.split('\n')
    assert.match(intro,/限时续测/)
    const ids=q.map(line=>lines.indexOf(line))
    calls.push(ids)
    return {raw:ids.map(i=>key[i]).join('|'),usage:{totalTokens:10},ms:1,retries:0,model,level}
  }
  const previous={parts:[{answers:key.slice(0,2),usage:{totalTokens:19},ms:3,retries:0}]}
  const result=await runner.run(1,'max',0,{chunk:2,split:true,before:38,previous,bank:signal})
  assert.deepEqual(calls,[[2],[3],[4,5],[6,7]])
  assert.match(result.note,/第 3 题起/)
  assert.deepEqual([result.score,result.usage.totalTokens,result.charged.totalTokens],[100,59,40])
})

test('follow-up is restricted to tied rows and never overwrites the anchor order',()=>{
  const base=[0,1,2,3].map(model=>({model,level:'max',round:1,seed:0,version,score:model===3?90:95,valid:true}))
  const cfg={round:1,bank:version,picks:[[0,'max']],tie:0,budget:40000}
  assert.throws(()=>plan(base,{...cfg,picks:[[3,'max']]}))
  assert.throws(()=>plan(base,{...cfg,tie:1}))
  assert.equal(plan(base,cfg).list.length,1)
  const extras=base.slice(0,3).map((r,i)=>({...r,tie:0,score:i===0?0:86}))
  assert.equal(coverage(base,1,[0,1,2,3],extras.slice(1)).unequal,3)
  assert.throws(()=>plan(base,cfg,extras))
  assert.equal(plan(base,{...cfg,tie:1,picks:[[2,'max']]},extras).list.length,1)
  assert.throws(()=>plan(base,{...cfg,tie:1},extras))
  extras.push({...extras[1],tie:1,score:99},{...extras[2],tie:1,score:88})
  const report=coverage(base,1,[0,1,2,3],extras)
  assert.deepEqual([report.primary,report.unequal,report.pairs],[3,6,6])
  assert.deepEqual(report.scored.sort(report.compare).map(r=>r.model),[1,2,0,3])
  const {items,prompt,grade:judge}=tiebreak(0)
  assert.equal(createHash('sha256').update(prompt).digest('hex'),'e9b6d46e316de8f19af8883665b43a790eb6dc0f17d7ff04a13d168e43f5338c')
  assert.deepEqual(items.map(x=>x.best),[786,7])
  assert.equal(judge(items.map(x=>x.answer).join('|')).score,100)
  assert.equal(judge('A|B').score,0)
  assert.equal(judge('bad!').valid,false)
})

test('resume a split tie on the same form only and charge each part once',async()=>{
  const runner=Object.create(Runner.prototype),seen=[],paper=tiebreak(0)
  const rows=[0,1].map(model=>({round:1,version,seed:0,model,level:'max',valid:true,score:100}))
  const bad={...rows[0],valid:false,partial:{answers:['A']}}
  const cfg={round:1,bank:version,picks:[[0,'max']],tie:0,budget:40000,split:true}
  const select=extras=>plan([...rows,bad],cfg,extras).previous.get('0/max')
  assert.equal(select([{...bad,tie:1}]),undefined)
  runner.quota=async()=>15
  runner.answer=async(model,level,prompt)=>{
    const qs=paper.items.filter(q=>prompt.includes(q.question))
    assert.equal(qs.length,1)
    seen.push(paper.items.indexOf(qs[0]))
    if(seen.length===2)throw Error('offline')
    return {model,level,usage:{totalTokens:35},ms:100,retries:0,raw:qs[0].answer}
  }
  const opts={split:true,before:15,test:paper}
  const fail=await runner.run(0,'max',0,opts).catch(x=>x)
  assert.equal(fail.usage.totalTokens,35)
  const previous=select([{...bad,tie:0,partial:fail.partial},{...bad,tie:1}])
  const r=await runner.run(0,'max',0,{...opts,previous})
  assert.deepEqual(seen,[0,1,1])
  assert.deepEqual(r.values,[786,7])
  assert.ok(r.parts.every(p=>p.heuristic))
  assert.deepEqual([r.score,r.usage.totalTokens,r.charged.totalTokens,cost([fail,r])],[100,70,35,70])
})

test('long-call recovery uses the same eight items and charges each returned part once',async()=>{
  const calls=[]
  const {items}=sheet(0,mixed)
  const simulate=Object.create(Runner.prototype)
  simulate.quota=async()=>10
  simulate.answer=async(model,level,prompt)=>{
    calls.push(prompt)
    const i=prompt.includes(items[0].question)?0:4
    if(calls.length===2)throw Error('request failed')
    return {model,level,ms:101,retries:0,usage:{totalTokens:323},raw:items.slice(i,i+4).map(q=>q.answer).join('|')}
  }
  const opts={split:true,before:10,bank:mixed}
  const e=await simulate.run(2,'max',0,opts).catch(x=>x)
  assert.equal(e.usage.totalTokens,323)
  assert.equal(e.partial.answers.length,4)
  const result=await simulate.run(2,'max',0,{...opts,previous:e.partial})
  assert.equal(result.score,100)
  assert.equal(result.ms,202)
  assert.equal(calls.length,3)
  assert.equal(result.usage.totalTokens,646)
  assert.equal(result.charged.totalTokens,323)
  for(const [i,q] of items.entries()){
    assert.equal(calls[0].includes(q.question),i<4)
    assert.equal(calls[1].includes(q.question),i>=4)
  }
  assert.equal(calls[1],calls[2])
  assert.equal((await simulate.run(2,'max',0,opts)).usage.totalTokens,646)
})

test('resume a partially completed split without requesting prior questions or double counting',async()=>{
  const runner=Object.create(Runner.prototype),seen=[]
  const {items}=sheet(0,mixed)
  runner.quota=async()=>15
  runner.answer=async(model,level,prompt)=>{
    const ask=items.filter(q=>prompt.includes(q.question))
    seen.push(ask.map(q=>items.indexOf(q)))
    if(seen.length===3)throw Error('offline')
    return {model,level,usage:{totalTokens:5},ms:100,retries:0,raw:ask.map(x=>x.answer).join('|')}
  }
  const opts={split:true,chunk:2,before:15,bank:mixed}
  const fail=await runner.run(1,'max',0,opts).catch(x=>x)
  assert.equal(fail.usage.totalTokens,10)
  const result=await runner.run(1,'max',0,{...opts,chunk:1,previous:fail.partial})
  assert.deepEqual(seen,[[0,1],[2,3],[4,5],[4],[5],[6],[7]])
  assert.deepEqual([result.score,result.usage.totalTokens,result.charged.totalTokens,result.ms],[100,30,20,600])
})

test('all model/effort pairs, actual ties and no duplication or cross-form comparisons',()=>{
  const ids=models.map((_,i)=>i)
  const a=ids.flatMap(model=>levels.map((level,j)=>({model,level,valid:true,round:7,seed:0,version,score:4*model+j})))
  assert.equal(coverage(a,7,ids).unequal,276)
  a[1].score=a[2].score=a[0].score
  const result=coverage([...a,a[0],{...a[2],round:8},{...a[3],valid:false}],7,ids)
  assert.deepEqual([result.unequal,result.pairs,result.scored.length,result.ties[0].length],[273,276,24,3])
  assert.equal(coverage(a,7,[0,1]).expected,8)
  assert.throws(()=>coverage([...a,{...a[2],seed:1}],7,ids))
})

test('mixed-6 locked anchor, exact objectives, score direction and validation',()=>{
  const {items,prompt}=sheet(0,mixed)
  assert.equal(createHash('sha256').update(prompt).digest('hex'),'e392443053974ccf8790979eac0d2e5abf35240d9e01ffd0dadf2234a7c8623e')
  const opt=items.filter(x=>x.grade)
  assert.deepEqual(opt.map(x=>x.best),[212,70,37,14])
  assert.deepEqual(opt.map(x=>x.count),[362880,11440,8008,6435])
  assert.deepEqual(opt.map(x=>+x.mean.toFixed(3)),[175.5,60.004,23.917,1840.133])
  const key='ICAFEDBGH|ABCEGJM|530,160|7,28|DJKMNO|ABHJMNOP|54,143|224,414'
  assert.equal(grade(0,key,mixed).score,100)
  const p=grade(0,key.replace('ABCEGJM','MJGECBA').replace('530','531'),mixed)
  assert.deepEqual([p.logic,p.research,p.score],[87.5,100,93.75])
  assert.equal(grade(0,key.replace('ABHJMNOP','BBHJMNOP'),mixed).score,87.5)
  assert.equal(grade(0,key.replace('ABHJMNOP','CBHJMNOP'),mixed).score,87.5)
  for(const raw of [key+'|1',key.replace('530','<b>'),key.replace('ICAFEDBGH','--')])assert.equal(grade(0,raw,mixed).valid,false)
  for(let k=0;k<7;k++){
    const {items,prompt}=sheet(k,mixed)
    assert.ok(items.every(q=>prompt.includes(q.question)&&!prompt.includes(q.why)))
    assert.equal(grade(k,items.map(q=>q.answer).join('|'),mixed).score,100)
  }
})

test('bounded queue reserves active calls and stops on quota changes',async()=>{
  const spec=plan([],{round:1,bank:version,picks:[0,1,2,3,4].map(i=>[i,'high']),parallel:2,budget:80000})
  let active=0,max=0,weekly=10,change=false
  const saved=[]
  const create=()=>({init:async()=>weekly,quota:async()=>weekly,close(){},async run(model,level){
    active++;max=Math.max(max,active)
    await new Promise(r=>setImmediate(r))
    active--
    if(change)weekly++
    return {model,level,usage:{totalTokens:20000},valid:true}
  }})
  const job=new Job(spec,create,r=>saved.push(r.model))
  await job.start()
  assert.deepEqual([max,job.state().spent,job.state().total,saved],[2,80000,5,[0,1,2,3]])
  assert.match(job.state().message,/预算/)
  change=true
  const next=new Job(spec,create,r=>saved.push(r.model))
  await next.start()
  assert.equal(next.state().done,2)
  assert.match(next.state().message,/周用量/)
})

test('isolated parallel picks, quota check, partial failure and cancellation',async()=>{
  const config={round:1,bank:version,picks:[[0,'xhigh'],[0,'xhigh'],[2,'max']],parallel:2,budget:80000}
  const spec=plan([],config)
  assert.equal(spec.list.length,2)
  for(const invalid of [{parallel:5},{budget:30000},{picks:[[0,'ultra'],[5,'max']]}]){
    assert.throws(()=>plan([],{...config,...invalid}))
  }
  const results=[]
  let closed=0,started=0,week=13
  const fake=()=>({
    init:async()=>13,quota:async()=>week,close(){closed++},interrupt(){},
    async run(model,level){
      started++
      if(model===2)throw Error('offline')
      return {model,level,usage:{totalTokens:101},valid:true}
    }
  })
  const run=()=>new Job(spec,fake,r=>results.push(r))
  const first=run()
  await first.start()
  assert.deepEqual([first.state().done,first.state().spent,first.state().message,results.length,closed],[1,101,'offline',2,2])
  assert.deepEqual(plan(results,config).list,[[2,'max']])
  week++
  const next=run()
  await next.start()
  assert.equal(next.state().done,0)
  week--
  const cancellation=run()
  const done=cancellation.start()
  cancellation.stop()
  await done
  assert.deepEqual([started,closed,cancellation.state().busy,cancellation.state().done],[2,6,false,0])
})

test('paired comparison excludes mismatched, repeated, future and incomplete results',()=>{
  const row=(round,model,errors=0)=>{
    const seed=(round-5)%7
    const raw=sheet(seed,probe).items.flatMap(q=>q.answer).map((v,i)=>v+Number(i<errors)).join(',')
    return {round,seed,version:probe,model,level:'high',usage:{totalTokens:70+model},ms:100,...grade(seed,raw,probe)}
  }
  const rows=[row(5,0),row(5,2,3),row(6,2,1),row(6,0,1),row(7,0),
    {...row(7,2),valid:false},{...row(7,2),level:'max'},row(8,0),{...row(8,2),seed:2},
    row(12,0),row(12,2),row(13,0),row(13,2)].reverse()
  assert.equal(paired(rows,[0,2],'high',5),null)
  assert.equal(paired(rows,[0,3],'high',13),null)
  const p=paired(rows,[0,2],'high',13)
  assert.deepEqual(p.rounds,[5,6])
  assert.equal(p.ties,1)
  assert.deepEqual(p.summary.map(x=>[x.model,x.score,x.correct,x.tokens,x.wins]),[[0,96.875,31,140,1],[2,87.5,28,144,0]])
})

test('probe-5 locked parallel forms, numerical scoring and metadata isolation',()=>{
  const digests=[
    '13d3d91ed92a6133d28140efdf4397f9b7b928f6a8041bc174dc3a95e5426e71',
    '6f4760e5de7be560d12a483685500d956109f39ad7cd232acd2857b778f51a21'
  ]
  const keys=[
    '16,85,1762,654,6,656,7,23,56,79,296,368,351,700,261,2002',
    '18,30,1630,755,1536,16,7,29,30,247,368,624,2367,4900,14851,25740'
  ]
  const allKeys=new Set()
  for(let k=0;k<7;k++){
    const {items,prompt}=sheet(k,probe)
    const key=items.flatMap(x=>x.answer).join(',')
    allKeys.add(key)
    if(k<2){
      assert.equal(createHash('sha256').update(prompt).digest('hex'),digests[k])
      assert.equal(key,keys[k])
    }
    assert.equal(items.length,8)
    assert.ok(prompt.length<1500)
    assert.equal(prompt.split('\n').length,9)
    items.forEach((q,i)=>{
      assert.equal(q.tier,i<4?'逻辑推理':'科研推断')
      assert.ok(!prompt.includes(q.why)&&prompt.includes(q.question))
    })
    const oneError=key.split(',')
    oneError[10]='999999'
    const a=grade(k,key,probe),b=grade(k,oneError.join(','),probe)
    assert.deepEqual([a.score,b.score,b.logic,b.research],[100,93.75,100,87.5])
    const diff=analysis([a,b].map(v=>({...v,version:probe,seed:k,round:k+5})))
    assert.deepEqual([diff.gap,diff.split,diff.splitChecks],[6.25,1,1])
    assert.equal(grade(k,key+',1',probe).score,null)
  }
  assert.equal(allKeys.size,7)
})

test('open-4 frozen form, sources, scoring and invalid replies',()=>{
  const {items,prompt}=sheet(0,published)
  const check=raw=>grade(0,raw,published)
  assert.equal(createHash('sha256').update(prompt).digest('hex'),'341ae781cb2951e23146c3cdc76c74d405568219d3b8d45217334d8db8009934')
  assert.deepEqual(items.map(x=>x.row),[3989,923,389,4514,13510,10279,24044,45])
  for(const x of items)assert.ok(prompt.includes(x.question)&&!prompt.includes(x.why)&&!prompt.includes(x.source))
  assert.throws(()=>sheet(1,published))
  const full='<Yes, unknown, No> | 36 | (B) | 7 | E | A | d | 1.56'
  const correct=check(full)
  assert.equal(correct.score,100)
  const left=check('yes,unknown,no|36|B|7|F|C|C|1.57')
  const right=check('yes,no,no|No|A|3|E|A|D|1.56')
  assert.deepEqual([left.logic,left.research,right.logic,right.research,left.score,right.score],[100,0,0,100,50,50])
  const stats=analysis([left,right].map(r=>({...r,version:published,round:4,seed:0})))
  assert.deepEqual([stats.gap,stats.split,stats.splitChecks],[0,8,null])
  for(const raw of [full+'|D',full.slice(1),full+'!',full.replace('36','<b>'),full.replace('1.56','')]){
    assert.equal(check(raw).score,null)
  }
})

// Independent oracles. Only the local, fixed JS snippets in the question bank run here.
function minMerge(a){
  if(a.length===1)return 0
  return Math.min(...a.slice(1).map((_,i)=>{
    const b=a.slice(),sum=b[i]+b[i+1]
    b.splice(i,2,sum)
    return sum+minMerge(b)
  }))
}
const perms=[]
function permute(s){
  if(s.length===7){
    const less=(i,j)=>s.indexOf(i)<s.indexOf(j)
    if(less(1,3)&&less(2,3)&&less(2,5)&&less(4,6)&&less(5,7)&&!/34|43/.test(s))perms.push(+s)
  }
  for(const d of '7654321')if(!s.includes(d))permute(s+d)
}
permute('')
perms.sort((a,b)=>a-b)
function lights(state){
  const solutions=[]
  for(let mask=0;mask<512;mask++){
    let s=state
    for(let i=0;i<9;i++)for(let j=0;j<9;j++){
      const distance=Math.abs((i%3)-(j%3))+Math.abs((i/3|0)-(j/3|0))
      if(distance<2&&(mask&(1<<i)))s^=1<<j
    }
    if(s===0)solutions.push(mask)
  }
  return solutions
}
function binary(length,ones,word,s=''){
  if(ones<0||s.endsWith('111'))return 0
  if(length===s.length)return Number(!ones&&[...s.matchAll(new RegExp('(?='+word+')','g'))].length===2)
  return binary(length,ones,word,s+'0')+binary(length,ones-1,word,s+'1')
}
function binarySearchErrors(n){
  // Recursively partition the input domain, including the residual m that goes left.
  function scan(l,r,lo,hi){
    if(hi<lo)return 0
    if(l>=r)return hi-lo+1-Number(lo<=l&&l<=hi)
    const m=Math.floor((l+r)/2)
    return scan(l,m-1,lo,Math.min(m,hi))+scan(m+1,r,Math.max(lo,m+1),hi)
  }
  return scan(0,n,0,n-1)
}
for(let k=0;k<7;k++)test('micro-2 form '+(k+1),async()=>{
  const {items,prompt}=sheet(k,layered)
  const q=items.map(x=>x.question),v=items.map(x=>x.answer)
  assert.equal(q.length,8)
  assert.equal(prompt.split('\n').length,9)
  assert.equal(Number(Function(q[0].split('：')[1].replace('a.map','return a.map'))()),v[0])
  const width=+q[1].match(/宽(\d+)/)[1]
  assert.ok(200-(500-width)*2/7<180)
  const c=width-180-v[1]
  assert.equal(200-v[1],4*(100-c))
  const log=[]
  Function('console',q[2].split('：')[1])({log:n=>log.push(n)})
  await new Promise(r=>setImmediate(r))
  assert.equal(+log.join(''),v[2])
  assert.equal(binarySearchErrors(+q[3].match(/x<(\d+)/)[1]),v[3])
  assert.equal(minMerge(JSON.parse(q[4].match(/\[.*\]/)[0])),v[4])
  assert.equal(perms[+q[5].match(/第(\d+)/)[1]-1],v[5])
  assert.deepEqual(lights(+q[6].match(/初态(\d+)/)[1]),[v[6]])
  const [,len,ones,pattern]=q[7].match(/长(\d+).*恰有(\d+)个1.*子串(\d+)/)
  assert.equal(binary(+len,+ones,pattern),v[7])
  assert.equal(grade(k,v.join(','),layered).score,100)
  assert.equal(grade(k,'1,2,3',layered).valid,false)
  assert.equal(grade(k,[v[0]+1,...v.slice(1)].join(','),layered).score,87.5)
})
test('archive, duplicate and comparison guards',()=>{
  const rows=readRows()
  for(const r of rows.filter(r=>r.valid&&r.answers)){
    const g=grade(r.seed,r.answers.join([mixed,signal,frontier,frustrated,frustrated10,published].includes(r.version)?'|':','),r.version)
    assert.deepEqual(g.hits,r.hits)
    assert.equal(g.score,r.score)
  }
  const archived=Array.from({length:17},(_,idx)=>{
    const round=idx+1
    const ver=round<=6?legacy:round===7?mixed:round===8?signal:round<=16?frontier:frustrated
    return {version:ver,round,seed:0,model:0,level:'high',valid:true,science:round>=9,score:100,hits:[],usage:{inputTokens:10,outputTokens:10,totalTokens:20}}
  })
  const first=[
    ...Array.from({length:8},(_,m)=>({version:legacy,round:1,seed:0,model:m%6,level:'high',valid:true,score:100,hits:[true,true,true,true,true,true,true,true]})),
    {version:legacy,round:1,seed:0,model:2,level:'xhigh',valid:true,score:87.5,hits:[false,true,true,true,true,true,true,true]}
  ]
  const old=analysis(first)
  assert.deepEqual([old.total,old.perfect,old.split,old.gap],[9,8,1,12.5])
  const emptySpec={bank:version,round:1,picks:[[0,'high']],budget:20000,science:true}
  assert.deepEqual(plan([],emptySpec).seed,0)
  const spec={bank:version,round:18,picks:[[0,'high'],[2,'high']],budget:20000,science:true}
  assert.equal(plan(archived,spec).seed,0)
  for(const round of [1,2,3,4,5,6,7,8,9,16,17])assert.throws(()=>plan(archived,{...spec,round,picks:[[5,'ultra']]}))
  assert.throws(()=>plan(archived,{...spec,bank:layered}))
  const r={...first[0],version,round:18,science:true,...grade(0,sheet(0).items.map(x=>x.answer).join('|'))}
  assert.deepEqual(plan([...archived,r],spec).list,[[2,'high']])
  assert.deepEqual(form([...archived,r],19),{seed:1,version})
  assert.equal(analysis([r,{valid:false}]).split,null)
  assert.throws(()=>analysis([...first,r]))
})

test('replay real mixed answers, segment receipts and follow-ups without model calls',()=>{
  const primary=readRows().filter(r=>r.version===mixed)
  const extra=readExtras()
  const keys=new Set()
  for(const r of [...primary,...extra]){
    if(!r.valid)continue
    const key=[r.round,r.model,r.level,r.tie??'main'].join('/')
    assert.ok(!keys.has(key),key)
    keys.add(key)
    if(r.answers){
      const raw=r.answers.join('|')
      const result=r.tie===undefined?grade(r.seed,raw,mixed):tiebreak(r.tie).grade(raw)
      for(const field of Object.keys(result))assert.deepEqual(result[field],r[field],key+' '+field)
    }
    const u=r.usage
    assert.equal(u.inputTokens+u.outputTokens,u.totalTokens)
    assert.ok(u.outputTokens>=u.reasoningOutputTokens)
    if(r.parts){
      assert.deepEqual(r.parts.flatMap(p=>p.answers),r.answers)
      assert.ok(r.parts.every(p=>p.model===r.model&&p.level===r.level))
      assert.equal(cost(r.parts),u.totalTokens)
      assert.equal(r.parts.reduce((n,p)=>n+p.ms,0),r.ms)
    }
    if(r.tie!==undefined){
      const report=coverage(primary,r.round,models.map((_,i)=>i),extra.filter(e=>e.tie<r.tie))
      assert.ok(report.ties.some(g=>g.some(p=>p.model===r.model&&p.level===r.level&&r.seed===p.seed&&report.tieData.get(p).length===r.tie)))
    }
  }
})

test('stripRecord and purgeAttemptRecords remove answers while keeping result metrics',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'radar-purge-'))
  try{
    const target=join(dir,'results.jsonl')
    const prior1={version:mixed,round:1,seed:0,model:0,level:'high',valid:false,split:true,partial:{answers:['A'],parts:[{answers:['A'],heuristic:true,timed:false}]}}
    const other={version:mixed,round:1,seed:0,model:1,level:'high',valid:false,split:true,partial:{answers:['B'],parts:[{answers:['B']}]}}
    writeFileSync(target,[prior1,other].map(x=>JSON.stringify(x)).join('\n')+'\n')
    purgeAttemptRecords(target,1,0,'high',undefined)
    const rows=readFileSync(target,'utf8').trim().split(/\r?\n/).map(JSON.parse)
    assert.equal('partial' in rows[0],false)
    assert.equal('answers' in rows[0],false)
    assert.deepEqual(rows[1].partial.answers,['B'])

    const stripped=stripRecord({score:77,logic:80,research:74,answers:['X'],raw:'X',partial:{answers:['X']},parts:[{answers:['X'],heuristic:true,timed:true}]})
    assert.equal(stripped.score,77)
    assert.equal(stripped.partCount,1)
    assert.equal(stripped.heuristic,true)
    assert.equal(stripped.timed,true)
    assert.equal('answers' in stripped,false)
    assert.equal('raw' in stripped,false)
    assert.equal('partial' in stripped,false)
    assert.equal('parts' in stripped,false)

    const saved=[]
    let purged=[]
    const fakeRunner={
      init:async()=>10,quota:async()=>10,close(){},
      run:async(m,l)=>({model:m,level:l,at:1,ms:100,retries:0,usage:{inputTokens:10,outputTokens:5,totalTokens:15},valid:true,score:88,logic:86,research:90,points:[88,88,86,90],hits:[false,false,false,false],values:[1,2,3,4],answers:['SECRET'],raw:'SECRET',ruleSet:'fair-timed-v1',promptHash:'abc'})
    }
    const job=new Job({round:1,seed:0,list:[[0,'high']],budget:20000,parallel:1,split:false,science:true},()=>fakeRunner,r=>saved.push(r),(r,m,l,t)=>{purged.push([r,m,l,t])})
    await job.start()
    assert.equal(saved.length,1)
    assert.equal(saved[0].score,88)
    assert.equal(saved[0].ruleSet,'fair-timed-v1')
    assert.equal('answers' in saved[0],false)
    assert.equal('raw' in saved[0],false)
    assert.deepEqual(purged,[[1,0,'high',undefined]])

    const failSaved=[]
    const timeoutRunner={
      init:async()=>10,quota:async()=>10,close(){},
      run:async()=>{throw Object.assign(Error('整卷 900 秒截止，未交卷'),{usage:{totalTokens:99},trial:{promptHash:'xyz',limitMs:900000,ruleSet:'fair-timed-v1'},partial:{answers:['LEAK']}})}
    }
    const timeoutJob=new Job({round:1,seed:0,list:[[2,'max']],budget:20000,parallel:1,split:false,science:true},()=>timeoutRunner,r=>failSaved.push(r),()=>{})
    await timeoutJob.start()
    assert.equal(failSaved.length,1)
    assert.equal(failSaved[0].valid,false)
    assert.equal('partial' in failSaved[0],false)
    assert.equal('answers' in failSaved[0],false)
    assert.equal(failSaved[0].promptHash,'xyz')
  }finally{
    rmSync(dir,{recursive:true,force:true})
  }
})

// Independent checks for the 16 parts. No model calls or saved trial answers.
const all=n=>Array.from({length:n},(_,i)=>i)
const total=xs=>xs.reduce((a,b)=>a+b,0)
const subsets=all(256).map(m=>all(8).filter(i=>m&(2**i)))
const pack=xs=>total(xs.map(i=>2**i))
function verifySpeakers({rules}){
  const sols=subsets.filter(s=>rules.every(([g,k],j)=>s.includes(j)===(s.filter(i=>g.includes(i)).length===k)))
  assert.ok(sols.length>=3)
  return [total(sols.map(pack)),pack(all(8).filter(i=>sols.every(s=>s.includes(i))))]
}
function verifyKnowledge({pairs}){
  const prune=(xs,index,unique)=>xs.filter(x=>(xs.filter(y=>String(x)[index]===String(y)[index]).length===1)===unique)
  const bad=prune(pairs,1,true).map(x=>String(x)[0])
  const after=prune(pairs,0,false).filter(x=>!bad.includes(String(x)[0]))
  const b=prune(after,1,true)
  return [total(b),total(prune(b,0,true))]
}
function verifyCounter({indices}){
  const matches=[]
  const [i,j,k,l,m,n,o,p]=indices
  function visit(s,rest){
    if(rest.length){for(const c of rest)visit(s+c,rest.replace(c,''));return}
    const v=all(8).map(i=>s.indexOf(String(i+1)))
    const [a,b,c,d,e,f,g,h]=v
    if(a>=d||b>=d||b>=e||c>=f||e>=g||d>=h)return
    if((v[i]<v[j])!==(v[k]<v[l])||Math.abs(v[m]-v[n])===1)return
    if(!(v[o]>=v[p]||f<d))matches.push(+s)
  }
  visit('','87654321')
  return [matches.length,Math.min(...matches)]
}
function verifyDecision({rows,cost}){
  const partitions=all(7).map(i=>pack(all(10).filter(j=>rows[j]&(1<<i))))
  const dp=[0]
  let codes
  for(let m=1;m<=1023;m++){
    if((m&(m-1))===0){dp[m]=0;continue}
    const root=partitions.map((p,j)=>{
      const a=m&p,b=m^a
      return a&&b?cost[j]+Math.max(dp[a],dp[b]):Infinity
    })
    dp[m]=Math.min(...root)
    if(m===1023)codes=pack(all(7).filter(j=>root[j]===dp[m]))
  }
  return [dp[1023],codes]
}
function verifyAdjustment({edges}){
  // Enumerate simple undirected paths and test each collider or noncollider.
  const arrow=(a,b)=>edges.some(([u,v])=>a===u&&b===v)
  const desc=all(9).map(i=>1<<i)
  for(let i=0;i<9;i++)for(const [a,b] of edges)desc[a]|=desc[b]
  const paths=[]
  function walk(p){
    const u=p.at(-1)
    if(u===8){
      const coll=[],block=[]
      for(let k=1;k<p.length-1;k++){
        const a=p[k-1],b=p[k],c=p[k+1]
        if(arrow(a,b)&&arrow(c,b))coll.push(desc[b])
        else block.push(b)
      }
      paths.push([coll,pack(block)]);return
    }
    for(let j=0;j<9;j++)if(!p.includes(j)&&(arrow(j,u)||arrow(u,j)))walk([...p,j])
  }
  walk([7])
  const ok=all(128).filter(z=>!paths.some(([coll,b])=>!(b&z)&&coll.every(d=>d&z)))
  const minimal=ok.filter(v=>ok.every(w=>w===v||(w|v)!==v))
  assert.ok(minimal.length>=2)
  return [ok.length,pack([...new Set(minimal.flatMap(v=>subsets[v]))])]
}
function verifyPermutation({data:[x,y]}){
  const limit=Math.abs(total(x)),hist=[0,0]
  function go(i,a,b){
    if(i===9){
      if(Math.abs(a)>=limit)hist[0]+=2
      if(Math.abs(a)>=limit||Math.abs(b)>=limit)hist[1]+=2
      return
    }
    for(const sign of [-1,1])go(i+1,a+sign*x[i],b+sign*y[i])
  }
  go(1,x[0],y[0])
  return hist
}
function verifyWeights({a,b},[n,d]){
  const probs=[a/b,1-a/b]
  const mass=(p,i,j)=>(i?p:1-p)*(j?p:1-p)
  let diff=0
  for(const p of probs)for(const i of [0,1])for(const j of [0,1]){
    const w=mass(p,i,j),u=total(probs.map(x=>mass(x,i,j)))/2,reward=Number(i===j)
    diff+=w/2*((reward/(4*w)-0.5)**2-(reward/(4*u)-0.5)**2)
  }
  assert.ok(Math.abs(diff-n/d)<1e-10)
  while(d)[n,d]=[d,n%d]
  assert.equal(n,1)
}
function verifyAblation({table,different}){
  const options=table.map(([w,a,b,t])=>{
    const valid=[]
    for(let joint=w;joint<=Math.min(a,b);joint++){
      const onlyA=a-joint,onlyB=b-joint,s=t-joint-onlyA-onlyB
      if(s>=0)valid.push({s,unique:onlyA+onlyB})
    }
    return valid
  })
  const vals=[]
  for(const x of options[0])for(const y of options[1])for(const z of options[2]){
    if(x.s<=y.s&&x.unique+y.unique+z.unique===different)vals.push(x.s+2*y.s+4*z.s)
  }
  return [Math.min(...vals),Math.max(...vals)]
}
for(let k=0;k<7;k++)test('logic and science form '+(k+1),()=>{
  const {items,prompt}=sheet(k,focus)
  const checks=[verifySpeakers,verifyKnowledge,verifyCounter,verifyDecision,verifyAdjustment,verifyPermutation,null,verifyAblation]
  assert.equal(items.length,8)
  assert.equal(prompt.split('\n').length,9)
  assert.ok(prompt.length<=1300)
  for(const [i,q] of items.entries()){
    assert.ok(!prompt.includes(q.why))
    assert.equal(q.tier,i<4?'逻辑推理':'科研推断')
    if(i===6)verifyWeights(q.data,q.answer)
    else assert.deepEqual(checks[i](q.data),q.answer,q.topic)
  }
  const answers=items.flatMap(x=>x.answer)
  const evaluate=fn=>grade(k,answers.map(fn).join(','),focus)
  const full=evaluate(x=>x)
  assert.equal(full.score,100)
  const logic=evaluate((v,i)=>i<8?v:v+1)
  const science=evaluate((v,i)=>i>=8?v:v+1)
  assert.deepEqual([logic.score,logic.logic,logic.research],[50,100,0])
  assert.deepEqual([science.score,science.logic,science.research],[50,0,100])
  const partial=evaluate((v,i)=>i%2?v:v+1)
  assert.equal(partial.score,50)
  assert.equal(partial.hits.filter(Boolean).length,0)
  assert.equal(analysis([logic,science].map(x=>({...x,version:focus,round:3,seed:k}))).splitChecks,16)
  for(const raw of ['1,2',answers.slice(1).join(','),answers+',1',answers+'!']){
    assert.equal(grade(k,raw,focus).score,null)
  }
})
test('no constant subanswer or repeated response key across the seven forms',()=>{
 const keys=all(7).map(i=>sheet(i,focus).items.flatMap(q=>q.answer))
 for(let i=0;i<16;i++)assert.ok(new Set(keys.map(key=>key[i])).size>1)
 for(let i=0;i<8;i++)assert.equal(new Set(keys.map(key=>key.slice(i*2,i*2+2).join())).size,7)
})
