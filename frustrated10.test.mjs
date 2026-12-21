import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {existsSync, readdirSync, writeFileSync} from 'node:fs'
import {join, resolve} from 'node:path'
import {frustrated10Sheet, gradeFrustrated10, fairRules} from './frustrated10.mjs'
import {sheet, grade, form, frustrated, frustrated10, frontier, signal, mixed, version, isTimeout, coverage, multiRoundSummary, comparableRounds, completeTokens, completionMs, speedRanking, multiRoundSpeedRanking, performanceRanking, multiRoundRanking, scoreMargin, models, levels} from './quiz.mjs'
import {readRows, plan, resolveBatchRounds, planSeries, MultiRoundJob, Job, cost} from './store.mjs'
import {Runner, timedScienceRules, perqRuleSet, perqRules, perqUntimedRuleSet, perqUntimedRules, perqPrompt, findCodexBin} from './codex.mjs'

const seq = n => Array.from({length: n}, (_, i) => i)
const sum = a => a.reduce((s, x) => s + x, 0)
const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const LOCKED_HASHES = [
  '3a8b1f387ae64c5fc10e260d0862fa1a8604e3df3a0f064bd803cff50c0db57e',
  '4e9d1d0955a3487168c9ace4178b3362c03e63e788ec6c8c985923319418fa8c',
  '45505a436a1ff1d475a30c22826c82ef692307f861f2a003867e4d85164131dc',
  'ec8bd8a00ac39ec3cabc82a85bf281a12fe2e69e4f6ed9f8e1e9bb05a73f12db',
  '3c2f4b050ea6ff5e7ceb2e43f0c18b8d0936f0ed765c27beeecfa3bfc138a70b',
  '8e767b15162872d9a57326e40160145ca57110e4eba2c81652d69d1f7cc60b67',
  'b84702e74c3c29ed6636f5bfb7ada99251be4502826e8d552bb23c855306195d',
  '1c132710e3459549ac18dbb6fd61c449bbd9110089fe37dbee5d42dea8db3a3c'
]

test('frustrated-10 locks seeds 0..7, fixes prompt ambiguities and removes unenforceable search ban', () => {
  assert.equal(version, frustrated10)
  assert.ok(!/禁止穷举|禁止.*搜索|禁止.*模拟|反复试错/.test(fairRules))
  assert.match(fairRules, /允许.*内部推理|不限制你的内部推理方法/)
  assert.match(fairRules, /超时未交卷按 0 分/)
  for (let s = 0; s < 8; s++) {
    const {items, prompt} = sheet(s, frustrated10)
    assert.equal(createHash('sha256').update(prompt).digest('hex'), LOCKED_HASHES[s])
    assert.equal(items.length, 4)
    assert.ok(!prompt.includes('无预算限制'))
    assert.ok(items[3].question.includes('i<j'))
    assert.ok(items[3].question.includes('每条无向耦合边仅计一次'))
    assert.ok(!/禁止穷举|只做一轮粗估|逐状态求和|禁止反复核算/.test(prompt))
    const g = grade(s, items.map(q => q.answer).join('|'), frustrated10)
    assert.equal(g.valid, true)
    assert.equal(g.score, 100)
  }
})

test('frustrated-10 independent oracles parse prompts directly across all 8 seeds (0..7)', () => {
  for (let s = 0; s < 8; s++) {
    const {items} = frustrated10Sheet(s)

    // Q1: Graded margin separating sensor matrix (2*[hd>=5] + [hd==4])
    const rows = items[0].question.split('行：').at(-1).split('/')
    assert.equal(rows.length, 24)
    const sel = [...items[0].answer].map(c => alpha.indexOf(c))
    assert.equal(sel.length, 9); assert.equal(new Set(sel).size, 9)
    let margin = 0
    for (let i = 0; i < 16; i++) for (let j = i + 1; j < 16; j++) {
      let hd = 0; for (const r of sel) if (rows[r][i] !== rows[r][j]) hd++
      if (hd >= 5) margin += 2
      else if (hd === 4) margin += 1
    }
    assert.equal(margin, items[0].best)

    // Q2: QAP n=12
    const fRows = items[1].question.match(/F=([0-9/]+)；/)[1].split('/').map(r => [...r].map(Number))
    const dRows = items[1].question.match(/D=([0-9/]+)。/)[1].split('/').map(r => [...r].map(Number))
    const perm = [...items[1].answer].map(c => alpha.indexOf(c))
    assert.equal(perm.length, 12); assert.equal(new Set(perm).size, 12)
    let cost = 0
    for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) cost += fRows[i][j] * dRows[perm[i]][perm[j]]
    assert.equal(cost, items[1].best)

    // Q3: Fixed-cardinality 16-param D-optimal DOE
    const cands = items[2].question.split('候选：')[1].split(',').map(tok => [...tok.slice(1)].map(ch => ch === '+' ? 1 : ch === '-' ? -1 : 0))
    const chosen = [...items[2].answer].map(c => alpha.indexOf(c))
    assert.equal(chosen.length, 16); assert.equal(new Set(chosen).size, 16)
    const M = seq(16).map(() => Array(16).fill(0))
    for (const id of chosen) {
      const v = cands[id], f = [1, ...v]
      for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) f.push(v[i] * v[j])
      for (let i = 0; i < 16; i++) for (let j = 0; j < 16; j++) M[i][j] += f[i] * f[j]
    }
    let det = 1
    for (let i = 0; i < 16; i++) {
      let piv = i; for (let r = i + 1; r < 16; r++) if (Math.abs(M[r][i]) > Math.abs(M[piv][i])) piv = r
      if (piv !== i) { [M[i], M[piv]] = [M[piv], M[i]]; det = -det }
      det *= M[i][i]
      for (let r = i + 1; r < 16; r++) { const f = M[r][i] / M[i][i]; for (let c = i + 1; c < 16; c++) M[r][c] -= f * M[i][c] }
    }
    assert.ok(Math.abs(Math.pow(det, 1 / 16) - items[2].best) < 0.02)

    // Q4: Frustrated Ising spin glass exact 2^16 summation (each undirected edge counted once)
    const hStr = items[3].question.match(/：([+\-0]{16})。/)[1]
    const h = [...hStr].map(c => c === '+' ? 1 : c === '-' ? -1 : 0)
    const posE = items[3].question.match(/正耦合\(J=\+1\)：([^。]+)/)[1].split(',').map(e => [alpha.indexOf(e[0]), alpha.indexOf(e[1])])
    const negE = items[3].question.match(/负耦合\(J=-1\)：([^。]+)/)[1].split(',').map(e => [alpha.indexOf(e[0]), alpha.indexOf(e[1])])
    const logW = new Float64Array(65536); let mx = -Infinity
    for (let m = 0; m < 65536; m++) {
      let E = 0
      for (let i = 0; i < 16; i++) E += h[i] * ((m & (1 << i)) ? 1 : -1)
      for (const [a, b] of posE) E += ((m & (1 << a)) ? 1 : -1) * ((m & (1 << b)) ? 1 : -1)
      for (const [a, b] of negE) E -= ((m & (1 << a)) ? 1 : -1) * ((m & (1 << b)) ? 1 : -1)
      const lw = 0.45 * E; logW[m] = lw; if (lw > mx) mx = lw
    }
    const marg = Array(16).fill(0); let Z = 0
    for (let m = 0; m < 65536; m++) {
      const w = Math.exp(logW[m] - mx); Z += w
      for (let i = 0; i < 16; i++) if (m & (1 << i)) marg[i] += w
    }
    assert.deepEqual(marg.map(v => Math.round(100 * v / Z)), items[3].answer.split(',').map(Number))
  }
})

test('frustrated-10 strict Q4 parsing, smooth floor (no rMean zero cliff), and fairRules runner stamp', async () => {
  const {items} = frustrated10Sheet(0)
  const key = items.map(q => q.answer).join('|')
  for (const q4 of ['', '1.5', items[3].answer.replace(/^\d+/, '5 0')]) {
    const graded = gradeFrustrated10(0, [...items.slice(0,3).map(q=>q.answer),q4].join('|'))
    assert.equal(graded.valid, true)
    assert.deepEqual(graded.points,[100,100,100,0])
    assert.equal(graded.values[3],null)
  }
  // Strict integer rejection on Q4 (both frustrated-9 and frustrated-10)
  for (const bad of [
    items[3].answer.replace(/^\d+/, ''),
    items[3].answer.replace(/^\d+/, '+50'),
    items[3].answer.replace(/^\d+/, '1E1'),
    items[3].answer.replace(/^\d+/, '05'),
    items[3].answer.replace(/^\d+/, '-1'),
    items[3].answer.replace(/^\d+/, '101')
  ]) {
    assert.equal(items[3].grade(bad).value, null, `should reject ${bad}`)
    assert.equal(items[3].grade(bad).points, 0)
  }
  // Slightly below random mean on Q3 stays strictly > 0 (no rMean zero cliff!)
  assert.ok(items[2].floor < items[2].mean)
  const baseQ3 = items[2].mean - 0.1
  assert.ok(baseQ3 > items[2].floor)

  // Runner uses fairRules (not legacy scienceRules) on frustrated-10 and stamps ruleSet
  const runner = Object.create(Runner.prototype)
  runner.answer = async (m, l, text, strict) => {
    assert.equal(strict, true)
    assert.ok(text.startsWith(fairRules + '\n'))
    assert.ok(!/禁止穷举/.test(text))
    return {model: m, level: l, raw: key, ms: 5000, retries: 0, usage: {inputTokens: 100, outputTokens: 50, totalTokens: 150}}
  }
  const res = await runner.run(0, 'high', 0, {science: true, bank: frustrated10})
  assert.equal(res.valid, true)
  assert.equal(res.ruleSet, 'fair-timed-v1')
  assert.equal(res.score, 100)
})

test('timeout counts as 0 in coverage and multiRoundSummary (no survivor bias)', () => {
  const timeouts = new Set(['0-max', '1-max', '3-max'])
  const rows = Array.from({length: models.length}, (_, m) =>
    levels.map(level => {
      const timed = timeouts.has(`${m}-${level}`)
      return timed
        ? {version: frustrated, round: 17, seed: 0, model: m, level, valid: false, science: true, ms: 900000, error: '整卷 900 秒截止，未交卷'}
        : {version: frustrated, round: 17, seed: 0, model: m, level, valid: true, science: true, score: 60 + m, logic: 60 + m, research: 60 + m, ms: 100000, usage: {inputTokens: 1000, outputTokens: 2000, totalTokens: 3000}}
    })
  ).flat()
  assert.equal(form(rows, 17).version, frustrated)
  assert.deepEqual(form(rows, 18), {version: frustrated10, seed: 0})
  assert.throws(() => plan(rows, {round: 17, bank: frustrated, science: true, picks: [[0, 'max']], budget: 20000}))
  const p18 = plan(rows, {round: 18, bank: frustrated10, science: true, picks: [[0, 'high']], budget: 20000})
  assert.equal(p18.round, 18)
  assert.equal(p18.seed, 0)

  // Synthetic Round 17 has 21 valid + 3 900s timeouts (M0 max, M1 max, M3 max)
  const cov = coverage(rows, 17, models.map((_, i) => i))
  assert.equal(cov.scored.length, 24)
  assert.equal(cov.timedOut, 3)
  assert.ok(cov.scored.filter(r => r.timeout).every(r => r.score === 0))

  const m17 = multiRoundSummary(rows, frustrated)
  assert.deepEqual(m17.rounds, [17])
  const m0 = m17.records.filter(r => r.model === 0)
  assert.equal(m0.reduce((s, r) => s + r.completed, 0), 3)
  assert.equal(m0.reduce((s, r) => s + r.timeouts, 0), 1)
  assert.equal(m0.find(r => r.level === 'max').scoreWithTimeout, 0)
  assert.equal(m0.find(r => r.level === 'max').scoreValidOnly, null)
  assert.equal(isTimeout({valid: false, science: true, error: '周用量读数变化，已暂停'}), false)
  assert.equal(isTimeout({valid: false, science: true, error: '整卷 900 秒截止，未交卷'}), true)
  for(const error of ['Codex 连接超时','本次请求未完成，未计分（等待超时）','中断']){
    assert.equal(isTimeout({valid:false,science:true,error}),false)
  }

  // Empty logs start cleanly at Round 1 on frustrated-10 seed 0
  assert.deepEqual(form([], 1), {version: frustrated10, seed: 0})
  assert.equal(plan([], {round: 1, bank: frustrated10, science: true, picks: [[0, 'high']], budget: 20000}).seed, 0)
})

test('restricted prompts are archive-only and fair whole-sheet resumes keep their own rules',async()=>{
  const seedRow={version,round:1,seed:0,model:2,level:'high',valid:true,science:true,ruleSet:'fair-timed-v1',score:70,logic:70,research:70,ms:100,usage:{inputTokens:2,outputTokens:3,totalTokens:5}}
  const archived={...seedRow,ruleSet:'science-timed-v1'}
  assert.throws(()=>plan([archived],{bank:version,round:1,science:true,picks:[[0,'high']],budget:40000}),/旧规则已归档/)
  const spec=plan([seedRow],{bank:version,round:1,science:true,picks:[[0,'high'],[1,'max']],parallel:2,budget:80000})
  const rows=[seedRow],f=sheet(0,version),sent=[]
  const create=()=>Object.assign(Object.create(Runner.prototype),{
    init:async()=>10,quota:async()=>10,close(){},
    answer:async(model,level,text,strict)=>{
      sent.push({text,strict})
      return {model,level,ms:model?900001:10,retries:0,raw:f.items.map(q=>q.answer).join('|'),usage:{totalTokens:5,inputTokens:2,outputTokens:3}}
    }
  })
  await assert.rejects(create().run(0,'high',0,{science:true,ruleSet:archived.ruleSet}),/已归档/)
  assert.equal(sent.length,0)
  await new Job(spec,create,r=>rows.push(r)).start()
  assert.equal(sent.length,2)
  assert.ok(sent.every(s=>s.strict&&s.text===fairRules+'\n'+f.prompt))
  assert.match(fairRules,/不限制你的内部推理方法/)
  const added=rows.slice(1)
  assert.equal(added.length,2)
  assert.ok(added.every(r=>r.ruleSet==='fair-timed-v1'&&r.promptHash===createHash('sha256').update(sent[0].text).digest('hex')))
  assert.ok(added.every(r=>!['raw','answers','partial','parts'].some(k=>k in r)))
  assert.deepEqual(coverage(rows,1,[0,1]).scored.map(r=>r.score).sort((a,b)=>a-b),[0,100])
  assert.throws(()=>plan(rows,{...spec,bank:version,picks:[[1,'max']]}))
})

test('perq-untimed-v1 removes 900s cutoff, preserves archive guards, resumes faults, and ranks within 3 points across 3 rounds',async()=>{
  assert.ok(!/900|限时|超时|禁止穷举|禁止.*搜索|禁止.*模拟|反复试错/.test(perqUntimedRules))
  assert.match(perqUntimedRules,/不设固定时间上限/)
  assert.match(perqUntimedRules,/不限制你的内部推理方法/)
  if(process.platform==='win32')assert.ok(existsSync(findCodexBin()),'codex.exe should resolve on Windows')

  // Runner.answer does not arm a 900s timer when timed=false
  let timerSet=null
  const rUntimed=Object.assign(Object.create(Runner.prototype),{
    supports:()=>true,wipeEmptyCwd(){},
    async rpc(method){
      if(method==='thread/start')return {thread:{id:'t'},model:'gpt-6.3-astra',reasoningEffort:'max',modelProvider:'radar_local'}
      if(method==='turn/start'){
        timerSet=rUntimed.timer
        setImmediate(()=>{
          rUntimed.event('item/completed',{threadId:'t',item:{type:'agentMessage',text:'OK'}})
          rUntimed.event('thread/tokenUsage/updated',{threadId:'t',tokenUsage:{last:{inputTokens:10,outputTokens:20,totalTokens:30}}})
          rUntimed.event('turn/completed',{threadId:'t',turn:{status:'completed'}})
        })
        return {turn:{id:'turn'}}
      }
    }
  })
  const probeAns=await rUntimed.answer(0,'max','fixture',true,{timed:false})
  assert.equal(timerSet,null)
  assert.equal(probeAns.raw,'OK')

  // Archived Round 1 (science-timed-v1) and Round 2 (perq-timed-v1) cannot be extended; Round 3 defaults to perq-untimed-v1
  const r1Archived={version,round:1,seed:0,model:0,level:'high',valid:true,science:true,ruleSet:'science-timed-v1',score:80,logic:80,research:80,ms:1000,usage:{inputTokens:10,outputTokens:10,totalTokens:20}}
  const r2Archived={version,round:2,seed:1,model:0,level:'high',valid:true,science:true,ruleSet:perqRuleSet,score:75,logic:75,research:75,ms:2000,usage:{inputTokens:10,outputTokens:10,totalTokens:20}}
  assert.throws(()=>plan([r1Archived,r2Archived],{bank:version,round:2,science:true,picks:[[1,'high']],budget:40000}),/旧规则已归档/)

  const f2=sheet(2,version)
  const sent=[]
  const runner=Object.assign(Object.create(Runner.prototype),{
    init:async()=>10,quota:async()=>10,close(){},
    answer:async(model,level,text,strict,opts)=>{
      assert.equal(strict,true)
      assert.equal(opts.timed,false)
      const i=sent.length
      sent.push(text)
      // Simulate >900s single question completing cleanly without timeout
      return {model,level,ms:i===0?1150000:200000,retries:0,raw:f2.items[i].answer,usage:{inputTokens:100,outputTokens:200,totalTokens:300}}
    }
  })
  const res=await runner.runPerQuestion(0,'max',2)
  assert.equal(sent.length,4)
  for(let i=0;i<4;i++)assert.equal(sent[i],perqPrompt(2,i,version,perqUntimedRuleSet))
  assert.ok(!sent[0].includes('全猜 50 得 0 分')&&sent[3].includes('全猜 50 得 0 分'))
  assert.equal(res.valid,true)
  assert.equal(res.ruleSet,perqUntimedRuleSet)
  assert.equal(res.limitMs,null)
  assert.deepEqual(res.qTimeout,[false,false,false,false])
  assert.equal(res.score,100)
  assert.equal(res.ms,1750000)
  assert.equal(completionMs(res),1750000)

  // Job plans Round 3 as perq-untimed-v1, resumes fault without re-asking Q1/Q2, and tracks charged tokens
  const rows=[r1Archived,r2Archived]
  const spec=plan(rows,{bank:version,round:3,science:true,picks:[[0,'high']],budget:40000})
  assert.equal(spec.ruleSet,perqUntimedRuleSet)
  assert.equal(spec.seed,2)

  let call=0
  const failingRunner=()=>Object.assign(Object.create(Runner.prototype),{
    init:async()=>10,quota:async()=>10,close(){},
    answer:async(m,l,text)=>{
      call++
      if(call<=2)return {model:m,level:l,ms:500,retries:0,raw:f2.items[call-1].answer,usage:{inputTokens:10,outputTokens:20,totalTokens:30}}
      throw Error('Codex 连接超时')
    }
  })
  const job1=new Job(spec,failingRunner,r=>rows.push(r),()=>{})
  await job1.start()
  assert.equal(job1.spent,60)
  const faultRow=rows.at(-1)
  assert.equal(faultRow.valid,false)
  assert.equal(faultRow.questions.length,2)
  assert.ok(!JSON.stringify(faultRow).match(/"answer"\s*:/))

  const askedOnResume=[]
  const specResume=plan(rows,{bank:version,round:3,science:true,picks:[[0,'high']],budget:40000})
  const resumeRunner=()=>Object.assign(Object.create(Runner.prototype),{
    init:async()=>10,quota:async()=>10,close(){},
    answer:async(m,l,text)=>{
      askedOnResume.push(text)
      const qIdx=askedOnResume.length+1
      return {model:m,level:l,ms:500,retries:0,raw:f2.items[qIdx].answer,usage:{inputTokens:10,outputTokens:20,totalTokens:30}}
    }
  })
  const job2=new Job(specResume,resumeRunner,r=>rows.push(r),()=>{})
  await job2.start()
  assert.equal(askedOnResume.length,2)
  assert.equal(askedOnResume[0],perqPrompt(2,2,version,perqUntimedRuleSet))
  assert.equal(askedOnResume[1],perqPrompt(2,3,version,perqUntimedRuleSet))
  assert.equal(job2.spent,60)
  const doneRow=rows.at(-1)
  assert.equal(doneRow.valid,true)
  assert.equal(doneRow.score,100)
  assert.equal(doneRow.usage.totalTokens,120)
  assert.equal(doneRow.charged.totalTokens,60)
  assert.equal(cost(rows.slice(2)),120)
  assert.ok(!JSON.stringify(doneRow).match(/"(?:raw|parts|answers|partial|answer)"\s*:/))

  // multiRoundSummary separates perq-untimed-v1 from archived rounds and ranks within 3 points
  const mk=(round,model,level,score,ms,tok)=>({
    version,round,seed:round-1,model,level,valid:true,science:true,ruleSet:perqUntimedRuleSet,
    score,logic:score,research:score,ms,usage:{totalTokens:tok},
    questions:[0,1,2,3].map(i=>({i,ms:ms/4,format:true,timeout:false,usage:{totalTokens:tok/4}}))
  })
  const untimedRows=[
    r1Archived,r2Archived,
    ...[3,4,5].flatMap(rd=>[
      mk(rd,0,'max',88,2000000,60000),
      mk(rd,0,'high',86,1000000,40000),
      mk(rd,1,'ultra',82,800000,30000)
    ])
  ]
  const m=multiRoundSummary(untimedRows,version,perqUntimedRuleSet)
  assert.deepEqual(m.rounds,[3,4,5])
  assert.deepEqual(comparableRounds(untimedRows,5),[3,4,5])
  assert.equal(scoreMargin,3)
  // 0/high (86) is within 3 pts of 0/max (88) and cheaper/faster, so 0/high wins both time & token rankings!
  const byTime=multiRoundRanking(m,[0,1],'time')
  assert.deepEqual(byTime.map(x=>[x.row.model,x.row.level,x.place]),[[0,'high',1],[0,'max',2],[1,'ultra',3]])
  const byTok=multiRoundRanking(m,[0,1],'total')
  assert.deepEqual(byTok.map(x=>[x.row.model,x.row.level,x.place]),[[0,'high',1],[0,'max',2],[1,'ultra',3]])
})

test('legacy perq-timed-v1 isolates 900s timeouts and remains readable for Round 2 archive',async()=>{
  assert.ok(!/禁止穷举|禁止.*搜索|禁止.*模拟|反复试错/.test(perqRules))
  assert.match(perqRules,/本题单独 900 秒硬时限.*超时本题记 0 分/)
  const f1=sheet(1,version)
  const sent=[]
  const runner=Object.assign(Object.create(Runner.prototype),{
    init:async()=>10,quota:async()=>10,close(){},
    answer:async(model,level,text,strict,opts)=>{
      assert.equal(strict,true)
      assert.equal(opts.timed,true)
      const i=sent.length
      sent.push(text)
      if(i===0){
        runner.abortTurn()
        throw Object.assign(Error('整卷 900 秒截止，未交卷'),{deadlineExceeded:true,usage:{inputTokens:10,outputTokens:20,totalTokens:30}})
      }
      return {model,level,ms:1000+i,retries:0,raw:f1.items[i].answer,usage:{inputTokens:100,outputTokens:200,totalTokens:300}}
    }
  })
  const res=await runner.runPerQuestion(0,'max',1,{ruleSet:perqRuleSet})
  assert.equal(runner.stopped,undefined)
  assert.equal(sent.length,4)
  for(let i=0;i<4;i++)assert.equal(sent[i],perqPrompt(1,i,version,perqRuleSet))
  assert.equal(res.valid,true)
  assert.equal(res.ruleSet,perqRuleSet)
  assert.deepEqual(res.qTimeout,[true,false,false,false])
  assert.equal(res.score,75)
  assert.equal(res.usage.totalTokens,930)

  const avgRows=[
    {version,round:1,seed:0,model:0,level:'high',valid:true,science:true,ruleSet:'science-timed-v1',score:80,logic:80,research:80,ms:1000,usage:{totalTokens:20}},
    {version,round:2,seed:1,model:0,level:'high',valid:true,science:true,ruleSet:perqRuleSet,score:60,logic:50,research:70,qTimeout:[false,false,false,false],ms:2000,usage:{totalTokens:1000}},
    {version,round:3,seed:2,model:0,level:'high',valid:true,science:true,ruleSet:perqRuleSet,score:75,logic:80,research:70,qTimeout:[false,true,false,false],ms:3000,usage:{totalTokens:1200}},
    {version,round:4,seed:3,model:0,level:'high',valid:true,science:true,ruleSet:perqRuleSet,score:75,logic:70,research:80,qTimeout:[false,false,false,false],ms:4000,usage:{totalTokens:1400}}
  ]
  const m=multiRoundSummary(avgRows,version,perqRuleSet)
  assert.deepEqual(m.rounds,[2,3,4])
  const rec=m.records.find(r=>r.model===0&&r.level==='high')
  assert.equal(rec.completed,3)
  assert.equal(rec.itemTimeouts,1)
  assert.equal(rec.scoreWithTimeout,70)
  assert.equal(rec.avgTokens,1200)
})

test('shortest complete time wins regardless of score, exact ties share a place',()=>{
  const fast={valid:true,ms:1001,score:35}
  const slow={valid:true,ms:1002,score:100}
  const lost={valid:false,ms:500,deadlineExceeded:true}
  const ranked=speedRanking([slow,fast,lost,{...fast,score:50}])
  assert.deepEqual(ranked.map(x=>[x.ms,x.place]),[[1001,1],[1001,1],[1002,3],[null,null]])
  assert.equal(ranked[0].row,fast)
  assert.equal(completionMs({valid:true,ms:0}),null)
  assert.equal(completionMs({...fast,timeout:true}),null)
})

test('only whole timed papers enter finish-time averages, while score still includes timeouts',()=>{
  const questions=[1000,2000,3000,4000].map((ms,i)=>({i,ms,format:true,timeout:false}))
  const row={model:1,level:'ultra',valid:true,version,ruleSet:perqRuleSet,questions,
    round:1,score:90,logic:90,research:90,ms:10000,qTimeout:Array(4).fill(false)}
  const incomplete={...row,round:2,ms:900001,score:60,qTimeout:[true,false,false,false]}
  assert.equal(completionMs(row),10000)
  for(const q of [{format:false},{timeout:true},{ms:900001},{i:3},{ms:null}]){
    assert.equal(completionMs({...row,questions:[{...questions[0],...q},...questions.slice(1)]}),null)
  }
  assert.equal(completionMs({...row,questions:questions.slice(1)}),null)
  const other={...row,round:3,ms:14000,questions:questions.map(q=>({...q,ms:q.ms+1000}))}
  const summary=multiRoundSummary([incomplete,row,other,{...incomplete,model:0},{...row,model:3},
    ...[1,2,3].map(round=>({...other,round,model:2}))],version,perqRuleSet)
  const ranked=multiRoundSpeedRanking(summary,[0,1,2,3])
  assert.deepEqual(ranked.map(x=>[x.row.model,x.place,x.row.meanFinishMs,x.row.finished]),
    [[2,1,14000,3],[0,null,null,0],[1,null,12000,2],[3,null,10000,1]])
  assert.equal(ranked[2].row.scoreWithTimeout,80)
})

test('per-question timeouts keep scores but incomplete receipts cannot price a full run',()=>{
  const receipt={usage:{totalTokens:30}}
  const row={model:0,level:'max',version,ruleSet:perqRuleSet,round:2,valid:true,score:0,logic:0,research:0,
    usage:{},questions:Array.from({length:4},()=>({timeout:true})),qTimeout:[true,true,true,true]}
  const partial={...row,round:3,score:25,logic:50,usage:receipt.usage,questions:[receipt,...row.questions.slice(1)],qTimeout:[false,true,true,true]}
  const full={...row,round:4,score:50,logic:50,research:50,usage:{totalTokens:120},questions:Array(4).fill(receipt),qTimeout:Array(4).fill(false)}
  assert.deepEqual([row,partial,full].map(completeTokens),[null,null,120])
  const rec=multiRoundSummary([row,partial,full],version,perqRuleSet).records.find(r=>r.model===0&&r.level==='max')
  assert.deepEqual([rec.avgTokens,rec.scoreWithTimeout,rec.itemTimeouts],[null,25,7])
})

test('result-only timed receipts retain consistent scores, usage and prompt identity after a reset',()=>{
  const seen=new Set()
  const mean=xs=>Math.round(sum(xs)/xs.length*100)/100
  const check=r=>{
    assert.ok(!JSON.stringify(r).match(/"(?:raw|parts|answers|partial)"\s*:/))
    assert.equal(r.promptHash,createHash('sha256').update(timedScienceRules+'\n'+sheet(r.seed,frustrated10).prompt).digest('hex'))
    assert.equal(r.limitMs,900000)
    if(!r.valid)return
    assert.ok(r.ms<=r.limitMs&&r.retries===0)
    assert.equal(r.usage.inputTokens+r.usage.outputTokens,r.usage.totalTokens)
    assert.ok(r.points.length===4&&r.points.every(p=>Number.isFinite(p)&&p>=0&&p<=100))
    assert.deepEqual([r.logic,r.research,r.score],[mean(r.points.slice(0,2)),mean(r.points.slice(2)),mean(r.points)])
  }
  const fixture={seed:0,valid:true,points:[85,45,100,20],logic:65,research:60,score:62.5,
    ms:100,retries:0,limitMs:900000,usage:{inputTokens:2,outputTokens:3,totalTokens:5},
    promptHash:createHash('sha256').update(timedScienceRules+'\n'+sheet(0,frustrated10).prompt).digest('hex')}
  check(fixture)
  assert.throws(()=>check({...fixture,score:63}))
  assert.throws(()=>check({...fixture,answers:[]}))
  for(const r of readRows().filter(r=>r.version===frustrated10&&r.ruleSet==='science-timed-v1')){
    const key=[r.seed,r.model,r.level].join('/')
    assert(!seen.has(key))
    seen.add(key)
    check(r)
  }
})

test('Runner isolates Codex cwd to an empty temporary directory, wipes it per run, and removes it on close', async () => {
  const runner = new Runner()
  try {
    assert.ok(existsSync(runner.emptyCwd))
    assert.notEqual(resolve(runner.emptyCwd).toLowerCase(), resolve(process.cwd()).toLowerCase())
    assert.deepEqual(readdirSync(runner.emptyCwd), [])
    writeFileSync(join(runner.emptyCwd, 'leak.txt'), 'old answer')
    assert.deepEqual(readdirSync(runner.emptyCwd), ['leak.txt'])
    runner.models=[{model:'gpt-6.3-astra',supportedReasoningEfforts:[{reasoningEffort:'high'}]}]
    runner.rpc=async method=>{
      if(method==='thread/start')return {thread:{id:'test'},model:'gpt-6.3-astra',reasoningEffort:'high',modelProvider:'radar_local'}
      if(method==='turn/start')throw Error('synthetic failure')
    }
    await assert.rejects(runner.answer(0,'high','fixture',true),/synthetic failure/)
    assert.deepEqual(readdirSync(runner.emptyCwd), [])
  } finally {
    const dir = runner.emptyCwd
    await runner.close()
    assert.equal(existsSync(dir), false)
  }
})

test('resolveBatchRounds and planSeries support user-defined run counts across CLI and MultiRoundJob', async () => {
  const archived = {version, round: 1, seed: 0, model: 0, level: 'high', valid: true, science: true, ruleSet: 'science-timed-v1'}
  const completeR2 = models.flatMap((_, m) => levels.map(l => ({version, round: 2, seed: 1, model: m, level: l, valid: true, science: true, ruleSet: perqUntimedRuleSet})))
  const baseRows = [archived, ...completeR2, {version, round: 3, seed: 2, model: 0, level: 'high', valid: true, science: true, ruleSet: perqUntimedRuleSet}]

  assert.deepEqual(resolveBatchRounds('4次', baseRows, version), [3, 4, 5, 6])
  assert.deepEqual(resolveBatchRounds('--runs=2', baseRows, version), [3, 4])
  assert.deepEqual(resolveBatchRounds('6+3', baseRows, version), [6, 7, 8])
  assert.deepEqual(resolveBatchRounds('6-8', baseRows, version), [6, 7, 8])
  assert.deepEqual(resolveBatchRounds('3,5,7', baseRows, version), [3, 5, 7])
  assert.throws(() => resolveBatchRounds('0次', baseRows, version), /1–64/)
  assert.throws(() => resolveBatchRounds('65次', baseRows, version), /1–64/)

  const store = [...baseRows]
  const series = planSeries(store, {bank: version, round: 3, runs: 3, picks: [[0, 'high'], [1, 'high']], budget: 20000, parallel: 1, science: true})
  assert.deepEqual(series.rounds, [3, 4, 5])
  assert.equal(series.totalPicks, 5)
  assert.throws(() => planSeries(store, {bank: version, round: 3, runs: 0, picks: [[0, 'high']], budget: 10000, parallel: 1, science: true}), /1–64/)
  assert.throws(() => planSeries(store, {bank: version, round: 1, runs: 2, picks: [[0, 'high']], budget: 10000, parallel: 1, science: true}), /旧规则已归档/)

  const fakeRunner = () => Object.assign(Object.create(Runner.prototype), {
    init: async () => 12,
    quota: async () => 12,
    close() {},
    answer: async (model, level, text, strict, opts) => {
      assert.equal(strict, true)
      assert.equal(opts.timed, false)
      for (let s = 0; s < 8; s++) {
        const f = sheet(s, version)
        const idx = f.items.findIndex((_, qi) => text === perqPrompt(s, qi, version, perqUntimedRuleSet))
        if (idx >= 0) return {model, level, ms: 500, retries: 0, raw: f.items[idx].answer, usage: {inputTokens: 10, outputTokens: 20, totalTokens: 30}}
      }
      throw Error('unexpected prompt')
    }
  })

  const job = new MultiRoundJob(series, fakeRunner, r => store.push(r), () => {}, () => ({rows: store, extras: []}))
  await job.start()
  assert.equal(job.busy, false)
  assert.equal(job.state().done, 5)
  assert.equal(job.message, '全部 3 轮已完成')
  assert.equal(store.filter(r => r.round === 3 && r.valid).length, 2)
  assert.equal(store.filter(r => r.round === 4 && r.valid).length, 2)
  assert.equal(store.filter(r => r.round === 5 && r.valid).length, 2)
})
