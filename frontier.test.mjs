import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {frontierSheet, gradeFrontier} from './frontier.mjs'
import {scienceRules,scienceLimitMs} from './frontier.mjs'
import {sheet, grade, form, frontier, signal, mixed, version, analysis} from './quiz.mjs'
import {readRows, plan} from './store.mjs'
import {Runner,deadlineNote} from './codex.mjs'

const seq = n => Array.from({length: n}, (_, i) => i)
const sum = a => a.reduce((s, x) => s + x, 0)
const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

test('single-shot science protocol rejects restarts, segments, rerolls and late submissions',async()=>{
  const spec={bank:version,round:1,science:true,picks:[[0,'high']],budget:40000}
  assert.equal(plan([],spec).science,true)
  assert.throws(()=>plan([],{...spec,split:true}))
  const failed={model:0,level:'high',version,seed:0,round:1,science:true,valid:false}
  assert.throws(()=>plan([failed],spec))
  assert.throws(()=>plan([failed],{...spec,science:false,split:true}))
  assert.throws(()=>plan([{...failed,round:64,seed:0}],{...spec,round:65}))
  assert.equal(scienceLimitMs,900000)
  const runner=Object.create(Runner.prototype)
  const f=frontierSheet(1)
  let n=0
  runner.answer=async(m,l,p,strict)=>{
    assert.equal(strict,true)
    assert.equal(p,scienceRules+'\n'+f.prompt)
    assert.match(p,/禁止穷举/)
    n++
    return {raw:f.items.map(q=>q.answer).join('|'),ms:n===2?900001:62000,retries:n===3?1:0}
  }
  assert.equal((await runner.run(0,'high',1,{science:true,bank:frontier})).valid,true)
  await assert.rejects(runner.run(0,'high',1,{science:true,bank:frontier}),e=>e.trial.deadlineExceeded===true&&/截止/.test(e.message))
  await assert.rejects(runner.run(0,'high',1,{science:true,bank:frontier}),/重试/)
  await assert.rejects(runner.run(0,'high',1,{science:true,split:true,bank:frontier}),/整卷/)
  assert.equal(n,3)
})

test('frontier-8 prompt lock, hygiene, no anti-thinking confound, and zero-ceiling check', () => {
  const sha = s => createHash('sha256').update(frontierSheet(s).prompt).digest('hex')
  assert.equal(sha(0), '4c8e43eb8b025a700122e190df81c9b2294c15f714c5212b9654947a3ccc2a3e')
  assert.equal(sha(1), '963f428ab0c2a958a6342fa7f1065837bd4b36bc6e7a6268dce488d4e01d370c')
  assert.notEqual(version, undefined)
  assert.throws(() => sheet(64, frontier))
  assert.throws(() => sheet(-1, frontier))
  for (let s = 0; s < 4; s++) {
    const {items, prompt} = sheet(s, frontier)
    assert.equal(items.length, 6)
    assert.ok(prompt.length >= 1600 && prompt.length <= 2300, `len=${prompt.length}`)
    assert.ok(!/禁止枚举|只做一轮粗估|逐状态求和|禁止反复核算/.test(prompt))
    assert.equal(prompt.split('\n').length, 7)
    for (const [i, q] of items.entries()) {
      assert.equal(q.tier, i < 3 ? '逻辑推理' : '科研推断')
      assert.ok(prompt.includes(q.question))
      assert.ok(!prompt.includes(q.why))
    }
    const g = grade(s, items.map(q => q.answer).join('|'), frontier)
    assert.equal(g.valid, true)
    assert.equal(g.points[0], 100)
    // Q2 Hcub heuristic must sit strictly below the 100-point tight target (anti-ceiling!)
    assert.ok(g.points[1] >= 60 && g.points[1] <= 90, `seed=${s} Q2 hcub=${g.points[1]}`)
    for (const j of [2, 3, 4, 5]) assert.equal(g.points[j], 100)
    assert.ok(items[0].baselineScore <= 42)
    assert.ok(items[2].baselineScore <= 74)
    assert.ok(items[3].baselineScore <= 55)
    assert.ok(items[4].baselineScore <= 58)
    assert.ok(items[5].baselineScore <= 50)
  }
})

test('frontier-8 independent oracles parse prompts directly on seeds 0..2', () => {
  for (let s = 0; s < 3; s++) {
    const {items} = frontierSheet(s)

    // Q1: Separating sensor matrix (24x16, pick 9, Hamming >= 5)
    const rows = items[0].question.split('行：')[1].split('/')
    assert.equal(rows.length, 24)
    const sel = [...items[0].answer].map(c => alpha.indexOf(c))
    assert.equal(sel.length, 9); assert.equal(new Set(sel).size, 9)
    let hdPairs = 0
    for (let i = 0; i < 16; i++) for (let j = i + 1; j < 16; j++) {
      let hd = 0; for (const r of sel) if (rows[r][i] !== rows[r][j]) hd++
      if (hd >= 5) hdPairs++
    }
    assert.equal(hdPairs, items[0].best)

    // Q2: 8-target MCM independent BigInt executor
    const targets = items[1].question.match(/全部 8 个奇数系数：([\d、]+)/)[1].split('、').map(Number)
    assert.equal(targets.length, 8)
    const regs = [1n]
    for (const tok of items[1].answer.split(',')) {
      const m = tok.match(/^(\d+)(?:<<(\d+))?([+-])(\d+)(?:<<(\d+))?$/)
      assert.ok(m, tok)
      let v = (regs[+m[1]] << BigInt(+(m[2] || 0))) + (m[3] === '+' ? 1n : -1n) * (regs[+m[4]] << BigInt(+(m[5] || 0)))
      if (v < 0n) v = -v
      while (v > 0n && (v & 1n) === 0n) v >>= 1n
      regs.push(v)
    }
    for (const t of targets) assert.ok(regs.slice(1).includes(BigInt(t)))

    // Q3: 5-coin adversarial system independent DP check
    const coinTargets = items[2].question.match(/\{([\d,]+)\}/)[1].split(',').map(Number)
    const ansC = items[2].answer.split(',').map(Number)
    assert.equal(ansC.length, 5)
    const coins = [1, ...ansC.slice().sort((a, b) => a - b)]
    const M = Math.max(...coinTargets), dp = Array(M + 1).fill(999); dp[0] = 0
    for (let x = 1; x <= M; x++) for (const c of coins) if (x >= c) dp[x] = Math.min(dp[x], dp[x - c] + 1)
    const excess = sum(coinTargets.map(x => {
      let r = x, g = 0; for (const c of coins.slice().reverse()) { g += Math.floor(r / c); r %= c }
      return g - dp[x]
    }))
    assert.equal(excess, items[2].best)

    // Q4: Budgeted 11-parameter D-optimal DOE independent check
    const B = +items[3].question.match(/总费用≤(\d+)/)[1]
    const cands = items[3].question.split('候选：')[1].split(',').map(tok => ({
      vec: [...tok.slice(1, 5)].map(ch => ch === '+' ? 1 : ch === '-' ? -1 : 0),
      cost: +tok.slice(5)
    }))
    assert.equal(cands.length, 26)
    const chosen = [...items[3].answer].map(c => alpha.indexOf(c))
    assert.ok(sum(chosen.map(i => cands[i].cost)) <= B)
    const mat = seq(11).map(() => Array(11).fill(0))
    for (const id of chosen) {
      const [a, b, c, d] = cands[id].vec
      const f = [1, a, b, c, d, a * b, a * c, a * d, b * c, b * d, c * d]
      for (let i = 0; i < 11; i++) for (let j = 0; j < 11; j++) mat[i][j] += f[i] * f[j]
    }
    let det = 1
    for (let i = 0; i < 11; i++) {
      let piv = i; for (let r = i + 1; r < 11; r++) if (Math.abs(mat[r][i]) > Math.abs(mat[piv][i])) piv = r
      if (piv !== i) { [mat[i], mat[piv]] = [mat[piv], mat[i]]; det = -det }
      det *= mat[i][i]
      for (let r = i + 1; r < 11; r++) { const f = mat[r][i] / mat[i][i]; for (let c = i + 1; c < 11; c++) mat[r][c] -= f * mat[i][c] }
    }
    assert.ok(Math.abs(Math.pow(det, 1 / 11) - items[3].best) < 0.02)

    // Q5: Loopy Noisy-OR independent exact 2^16 summation
    const symDesc = items[4].question.match(/独立触发）：([^。]+)/)[1].split('/')
    assert.equal(symDesc.length, 18)
    const syms = symDesc.map(tok => ({
      pos: tok[0] === '+',
      links: [...tok.slice(1).matchAll(/([A-P])(\d)/g)].map(m => [alpha.indexOf(m[1]), +m[2] / 10])
    }))
    const logW = new Float64Array(65536); let mx = -Infinity
    for (let m = 0; m < 65536; m++) {
      let lw = 0
      for (let d = 0; d < 16; d++) lw += Math.log((m & (1 << d)) ? 0.25 : 0.75)
      for (const sy of syms) {
        let pOff = 0.95
        for (const [d, q] of sy.links) if (m & (1 << d)) pOff *= 1 - q
        lw += Math.log(sy.pos ? 1 - pOff : pOff)
      }
      logW[m] = lw; if (lw > mx) mx = lw
    }
    const marg = Array(16).fill(0); let Z = 0
    for (let m = 0; m < 65536; m++) {
      const w = Math.exp(logW[m] - mx); Z += w
      for (let d = 0; d < 16; d++) if (m & (1 << d)) marg[d] += w
    }
    assert.deepEqual(marg.map(v => Math.round(100 * v / Z)), items[4].answer.split(',').map(Number))

    // Q6: Dual-fire weighted firefighter independent simulation
    const g = seq(24).map(() => new Set())
    for (const e of items[5].question.match(/边：([^。]+)/)[1].split(',')) {
      const u = alpha.indexOf(e[0]), v = alpha.indexOf(e[1]); g[u].add(v); g[v].add(u)
    }
    const vals = Array(24).fill(0)
    for (const m of items[5].question.match(/节点价值：([^。]+)/)[1].split(',')) vals[alpha.indexOf(m[0])] = +m.slice(1)
    const burned = new Set([0, 1]), prot = new Set()
    const rounds = items[5].answer.split(',')
    let r = 0
    while (true) {
      let hasFr = false
      for (const u of burned) for (const v of g[u]) if (!burned.has(v) && !prot.has(v)) hasFr = true
      if (!hasFr) break
      if (r < rounds.length) {
        assert.ok(rounds[r].length <= 2)
        for (const ch of rounds[r++]) {
          const id = alpha.indexOf(ch)
          assert.ok(!burned.has(id) && !prot.has(id))
          prot.add(id)
        }
      }
      const next = []
      for (const u of burned) for (const v of g[u]) if (!burned.has(v) && !prot.has(v)) next.push(v)
      for (const v of next) burned.add(v)
    }
    const saved = sum(seq(24).filter(i => !burned.has(i)).map(i => vals[i]))
    assert.equal(saved, items[5].best)
  }
})

test('frontier-8 invalid handling, prior baseline=0, and archive guard for rounds 1..8', () => {
  const {items} = frontierSheet(0)
  assert.equal(items[4].grade(items[4].answer.replace(/^\d+,/, ',')).value,null)
  assert.equal(items[5].grade(items[5].answer+',CC').value,null)
  const key = items.map(q => q.answer).join('|')
  assert.equal(gradeFrontier(0, key + '|1').valid, false)
  assert.equal(gradeFrontier(0, key + '\nfoo').valid, false)
  assert.equal(gradeFrontier(0, key.replace('EILOPRUVW', 'BAD!')).valid, false)

  // Outputting prior 25% for all 16 diseases yields 0 on Q5
  const parts = key.split('|')
  parts[4] = Array(16).fill('25').join(',')
  const prior = gradeFrontier(0, parts.join('|'))
  assert.equal(prior.valid, true)
  assert.equal(prior.points[4], 0)
  // Singular / over-budget Q4 yields 0
  parts[3] = 'A'
  assert.equal(gradeFrontier(0, parts.join('|')).points[3], 0)

  // analysis() works cleanly on 6-item frontier-8 rounds
  const diff = analysis([
    {...gradeFrontier(0, key), version: frontier, round: 9, seed: 0},
    {...prior, version: frontier, round: 9, seed: 0}
  ])
  assert.equal(diff.splitPoints, 1)
  assert.ok(diff.gap > 16)

  // Archive guard: rounds 1..16 (through frontier-8) are archived when version is frustrated-10.
  const rows = [
    {round: 7, version: mixed, seed: 0, model: 0, level: 'high', valid: true},
    {round: 8, version: signal, seed: 0, model: 0, level: 'high', valid: true},
    {round: 16, version: frontier, seed: 0, model: 0, level: 'high', valid: true}
  ]
  assert.equal(form(rows, 7).version, mixed)
  assert.equal(form(rows, 8).version, signal)
  assert.equal(form(rows, 16).version, frontier)
  assert.throws(() => plan(rows, {round: 8, bank: signal, picks: [[0, 'high']], budget: 20000}))
  assert.throws(() => plan(rows, {round: 16, bank: frontier, picks: [[0, 'high']], budget: 20000}))
})

test('frontier time hint preserves prompts on resume while archived bank is rejected by plan',async()=>{
  const {items,prompt}=frontierSheet(0)
  const runner=Object.create(Runner.prototype),sent=[]
  const [intro,...qs]=prompt.split('\n')
  runner.quota=async()=>39
  runner.answer=async(model,level,text)=>{
    sent.push(text)
    const i=qs.indexOf(text.split('\n')[1])
    assert.equal(text,intro.replace('6 段','1 段')+deadlineNote+'\n'+qs[i])
    if(sent.length===3)throw Error('offline')
    return {model,level,raw:items[i].answer,ms:1,retries:0,usage:{totalTokens:100}}
  }
  const cfg={bank:frontier,round:9,picks:[[1,'max']],budget:40000,timeHint:true,chunk:1,split:true,weekLimit:58}
  assert.throws(()=>plan([{round:8,version:signal,seed:0}],cfg),/旧卷已归档/)
  const opts={...cfg,before:39}
  const fail=await runner.run(1,'max',0,opts).catch(e=>e)
  const r=await runner.run(1,'max',0,{...opts,previous:fail.partial})
  assert.deepEqual(r.answers,items.map(q=>q.answer))
  assert.equal(sent.length,7)
  assert.equal(r.usage.totalTokens,600)
  assert.equal(r.charged.totalTokens,400)
  assert.deepEqual(r.parts.map(p=>p.promptHash),[...new Set(sent)].map(s=>createHash('sha256').update(s).digest('hex')))
})

test('frontier-8 real receipts replay each submitted segment and account for resumes', () => {
  const keys = new Set()
  for (const r of readRows().filter(x => x.version === frontier && x.valid)) {
    const key = [r.round, r.model, r.level].join('/')
    assert.ok(!keys.has(key), key)
    keys.add(key)
    if (r.answers) {
      const g = gradeFrontier(r.seed, r.answers.join('|'))
      for (const field in g) assert.deepEqual(r[field], g[field], key + ' ' + field)
    }
    assert.equal(r.usage.inputTokens + r.usage.outputTokens, r.usage.totalTokens)
    if (r.parts) {
      assert.deepEqual(r.parts.flatMap(p => p.answers), r.answers)
      assert.equal(sum(r.parts.map(p => p.ms)), r.ms)
      assert.equal(sum(r.parts.map(p => p.usage.totalTokens)), r.usage.totalTokens)
      assert.ok(r.parts.every(p => p.model === r.model && p.level === r.level))
    }
  }
})
