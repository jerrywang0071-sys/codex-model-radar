import test from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate as tick} from 'node:timers/promises'
import {models,levels,version,sheet} from './quiz.mjs'
import {Job,plan,cost} from './store.mjs'
import {accountWindows,preview} from './capacity.mjs'
import {inspectAccount} from './adaptive.mjs'
import {Runner,perqPrompt} from './codex.mjs'

const pairs=models.flatMap((_,m)=>levels.map(l=>[m,l]))
const args={round:1,bank:version,science:true,parallel:'auto',maxParallel:4,budget:200000,picks:pairs.slice(0,4)}
const receipt={inputTokens:50,outputTokens:50,totalTokens:100}
const timing={startedAt:100,ackMs:1,activityMs:50,answerMs:95,elapsedMs:100}
const window=(usedPercent,windowDurationMins=10080)=>({usedPercent,windowDurationMins})

test('preflight exposes window usage and availability only, no answers or identities',async()=>{
  const b={primary:window(40,300),secondary:window(8)}
  assert.deepEqual(accountWindows({rateLimits:b}),{week:8,short:{minutes:300,used:40}})
  for(const r of [{rateLimits:{}},{rateLimits:{...b,primary:window(100,300)}},
    {rateLimits:{primary:window(98)}},{ordinaryUsageAllowed:false,rateLimits:b},
    {rateLimitsByLimitId:{codex:{...b,spendControlReached:true}}}])assert.throws(()=>accountWindows(r))
  let closed=false
  const info=await inspectAccount(()=>({init(){},windows:{week:5,short:null},accountId:'private',
    supports:(m,l)=>l==='high',close(){closed=true},answer:assert.fail}))
  assert.deepEqual(info,{week:5,short:null,supported:models.map(()=>['high'])})
  assert.ok(closed)
})
test('automatic limits are constrained by unique pairs, budget and protocol',()=>{
  for(const p of [{maxParallel:0},{maxParallel:25},{maxParallel:1.5},{science:false},{budget:5000000},{parallel:24}]){
    assert.throws(()=>plan([],{...args,...p}))
  }
  assert.equal(preview(pairs,24,10000).probes,0)
  assert.equal(preview([pairs[0],pairs[4]],2,40000).probes,0)
  assert.equal(preview(pairs,24,120000).width,3)
  assert.equal(preview([pairs[0]],4,200000).width,1)
})

function fixture(settings={},hooks={},prior=[]){
  const spec=plan(prior,{...args,...settings}),log={open:0,peak:0,inflight:0,questions:[],probes:0,rows:[]}
  const create=()=>{
    log.open++
    return Object.assign(Object.create(Runner.prototype),{
      init:async()=>5,supports:()=>true,close(){log.open--},quota:async()=>hooks.quota?.(log)??5,
      async answer(m,l,text,strict,options){
        if(options?.probe){
          assert.equal(strict,false)
          assert.equal(text,'Reply with exactly OK. No explanation.')
          log.probes++
          return {raw:'OK',timing,usage:receipt,...await hooks.probe?.(log)}
        }
        const i=[0,1,2,3].find(i=>perqPrompt(spec.seed,i)===text)
        assert.equal(strict,true);assert.ok(i>=0)
        log.questions.push([m,l,i])
        log.peak=Math.max(log.peak,++log.inflight)
        this.live=timing
        try{
          const change=await hooks.answer?.(log,m,l,i)
          await tick()
          return {raw:sheet(spec.seed,version).items[i].answer,ms:100,usage:receipt,timing:{...timing},...change}
        }finally{log.inflight--;this.live=null}
      }
    })
  }
  log.job=new Job(spec,create,r=>log.rows.push(r))
  log.run=async()=>{await log.job.start();assert.equal(log.open,0);return log.job.state()}
  return log
}

test('24 concurrent groups complete 96 distinct timed items only after calibration',async()=>{
  const f=fixture({budget:1000000,maxParallel:24,picks:pairs},{
    answer:log=>{assert.equal(log.probes,55);assert.ok(log.job.state().active.length)}
  })
  const state=await f.run()
  assert.equal(state.message,'本批已完成')
  assert.equal(f.peak,24)
  assert.equal(f.rows.length,24)
  assert.equal(new Set(f.questions.map(q=>q.join('/'))).size,96)
  assert.equal(state.spent,15100)
  assert.equal(state.capacity.tokens,5500)
  assert.equal(cost(f.rows),9600)
  assert.ok(f.rows.every(r=>r.score===100&&r.questions.every(q=>q.timing.parallel===24)))
  assert.doesNotMatch(JSON.stringify([state,f.rows]),/"(?:answer|raw|answers|parts|partial)"\s*:/)
})

test('slow or non-overlapping wave falls back, quota and probe faults never start quiz',async()=>{
  for(const slow of [{elapsedMs:9000},{startedAt:500}]){
    const f=fixture({},{probe:log=>log.probes===4?{timing:{...timing,...slow}}:{}})
    const state=await f.run()
    assert.equal(state.capacity.measured,2)
    assert.equal(f.peak,2)
    assert.equal(state.done,4)
  }
  for(const hooks of [{probe(){throw Error('限流')}},{quota:log=>log.probes?6:5},{probe:()=>({raw:'unexpected'})}]){
    const f=fixture({},hooks),state=await f.run()
    assert.equal(state.done,0)
    assert.equal(f.questions.length+f.rows.length,0)
    assert.match(state.message,/检测未通过|用量读数变化/)
  }
})
test('on a timed item, drain active work then use lower width without re-asking',async()=>{
  const f=fixture({},{answer:async(log,m,l,i)=>{
    await tick()
    if(l==='high'&&i===0)throw Object.assign(Error('截止'),{deadlineExceeded:true,timing:{...timing,elapsedMs:900000}})
  }})
  const state=await f.run()
  assert.equal(state.capacity.width,2)
  assert.equal(state.missing,1)
  assert.equal(state.done,4)
  assert.equal(f.questions.length,16)
  assert.equal(f.rows.find(r=>r.level==='high').score,75)
  assert.ok(f.rows.every(r=>r.questions[3].timing.parallel===2))
})
test('single lane pauses on soft budget, resumes from next item with correct receipts',async()=>{
  const settings={picks:[pairs[0]],budget:10000}
  const small=fixture(settings)
  assert.equal((await small.run()).done,1)
  const f=fixture(settings,{answer:()=>({usage:{totalTokens:6000}})}),state=await f.run()
  assert.match(state.message,/软预算/)
  assert.equal(state.spent,6000)
  assert.equal(f.probes,0)
  assert.equal(f.rows[0].questions.length,1)
  const g=fixture({...settings,budget:80000},{},f.rows)
  assert.equal((await g.run()).done,1)
  assert.deepEqual(g.questions.map(q=>q[2]),[1,2,3])
  assert.equal(cost([...f.rows,...g.rows]),6300)
  assert.equal(g.rows[0].score,100)
})
test('paused during thread setup never sends, cancellation does not need an interrupt acknowledgement',async()=>{
  let calls=0
  const r=Object.assign(Object.create(Runner.prototype),{
    supports:()=>true,wipeEmptyCwd(){},
    async rpc(method){
      if(method==='thread/start')return {thread:{id:'t'},model:'gpt-6.3-astra',reasoningEffort:'high',modelProvider:'radar_local'}
      if(method==='turn/start'){calls++;return {turn:{id:'turn'}}}
      if(method==='turn/interrupt')return new Promise(()=>{})
    }
  })
  await assert.rejects(r.answer(0,'high','fixture',true,{beforeSend(){throw Error('已暂停')}}),e=>e.notSent)
  assert.equal(calls,0)
  const answer=r.answer(0,'high','fixture',true)
  await tick()
  r.interrupt()
  await assert.rejects(answer,e=>e.message==='中断'&&!e.deadlineExceeded)
  assert.equal(calls,1)
  assert.equal(r.live,null)
})
test('stop during probe, weekly change during evaluation and a transport error stop dispatch',async()=>{
  const stopped=fixture({},{probe(log){log.job.stop()}})
  assert.equal((await stopped.run()).message,'已停止')
  assert.equal(stopped.questions.length,0)
  const f=fixture({},{quota:log=>log.questions.length?6:5})
  assert.match((await f.run()).message,/读数变化/)
  assert.ok(f.rows.every(r=>!r.valid&&r.questions.length===1))
  const g=fixture({},{answer:async(log,m,l)=>{await tick();if(l==='high')throw Error('连接中断')}})
  assert.match((await g.run()).message,/连接中断/)
  assert.equal(g.rows.length,4)
  assert.ok(g.rows.every(r=>!r.valid&&r.questions.length<=1))
})

test('timer distinguishes local acknowledgement, visible activity and answer without retaining deltas',async()=>{
  const r=Object.assign(Object.create(Runner.prototype),{
    supports:()=>true,wipeEmptyCwd(){},
    async rpc(method){
      if(method==='thread/start')return {thread:{id:'t'},model:'gpt-6.3-astra',reasoningEffort:'high',modelProvider:'radar_local'}
      if(method==='turn/start'){
        setImmediate(()=>{
          const send=(method,p)=>r.event(method,{threadId:'t',...p})
          send('item/started',{item:{type:'userMessage'}})
          assert.equal(r.live.activityMs,null)
          send('item/reasoning/summaryTextDelta',{delta:'private'})
          assert.equal(r.live.answerMs,null)
          send('item/agentMessage/delta',{delta:'private'})
          send('item/completed',{item:{type:'agentMessage',text:'OK'}})
          send('thread/tokenUsage/updated',{tokenUsage:{last:receipt}})
          send('turn/completed',{turn:{status:'completed'}})
        })
        return {turn:{id:'turn'}}
      }
    }
  })
  const result=await r.answer(0,'high','fixture',true)
  const t=result.timing
  assert.ok([t.ackMs,t.activityMs,t.answerMs,t.elapsedMs].every(Number.isFinite))
  assert.ok(t.ackMs<=t.activityMs&&t.activityMs<=t.answerMs&&t.answerMs<=t.elapsedMs)
  assert.equal(r.live,null)
  assert.doesNotMatch(JSON.stringify(result),/private/)
})
