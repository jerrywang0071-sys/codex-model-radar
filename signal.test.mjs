import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {signalSheet, gradeSignal} from './signal.mjs'
import {sheet, grade, form, signal, mixed, version} from './quiz.mjs'
import {plan} from './store.mjs'

const seq = n => Array.from({length: n}, (_, i) => i)
const sum = a => a.reduce((s, x) => s + x, 0)
const alpha = 'ABCDEFGHIJKLMNOPQR'

test('signal-7 prompt lock, hygiene, no anti-thinking instruction, and full-score replay', () => {
  const sha = s => createHash('sha256').update(signalSheet(s).prompt).digest('hex')
  assert.equal(sha(0), '98b5746acbd341d28600ae08f3e6d78df4bdfae483c2607f0e73d7ec12336a35')
  assert.equal(sha(1), '0eca7ff94a9945cd896648a1a5d088538b3c790ec1877af7874ddcc7e5b4e700')
  assert.notEqual(version, undefined)
  assert.throws(() => sheet(64, signal))
  assert.throws(() => sheet(-1, signal))
  for (let s = 0; s < 5; s++) {
    const {items, prompt} = sheet(s, signal)
    assert.equal(items.length, 8)
    assert.ok(prompt.length >= 1800 && prompt.length <= 2600, `len=${prompt.length}`)
    assert.ok(!/禁止枚举|只做一轮粗估|逐状态求和/.test(prompt))
    assert.equal(prompt.split('\n').length, 9)
    for (const [i, q] of items.entries()) {
      assert.equal(q.tier, i < 4 ? '逻辑推理' : '科研推断')
      assert.ok(prompt.includes(q.question))
      assert.ok(!prompt.includes(q.why))
      assert.ok(q.baselineScore <= 68, `seed=${s} Q${i + 1} baseline=${q.baselineScore}`)
    }
    const key = items.map(q => q.answer).join('|')
    const g = grade(s, key, signal)
    assert.equal(g.valid, true)
    assert.equal(g.score, 100)
    assert.equal(g.logic, 100)
    assert.equal(g.research, 100)
    assert.ok(g.hits.every(Boolean))
  }
})

test('signal-7 independent oracles parse prompts directly and verify all 8 tasks on seeds 0..3', () => {
  for (let s = 0; s < 4; s++) {
    const {items} = signalSheet(s)

    // Q1: MCM shift-add DAG independent BigInt executor
    const targets = items[0].question.match(/四个奇数系数：([\d、]+)/)[1].split('、').map(Number)
    assert.equal(targets.length, 4)
    const regs = [1n]
    for (const step of items[0].answer.split(',')) {
      const m = step.match(/^(\d+)(?:<<(\d+))?([+-])(\d+)(?:<<(\d+))?$/)
      assert.ok(m, `bad step ${step}`)
      let val = (regs[+m[1]] << BigInt(+(m[2] || 0))) + (m[3] === '+' ? 1n : -1n) * (regs[+m[4]] << BigInt(+(m[5] || 0)))
      if (val < 0n) val = -val
      while (val > 0n && (val & 1n) === 0n) val >>= 1n
      regs.push(val)
    }
    assert.equal(regs.length - 1, 5)
    for (const t of targets) assert.ok(regs.slice(1).includes(BigInt(t)))

    // Q2: Coins exhaustive DP check
    const coinTargets = items[1].question.match(/\{([\d,]+)\}/)[1].split(',').map(Number)
    const maxV = +items[1].question.match(/≤(\d+)/)[1]
    const excess = cs => {
      const coins = [1, ...cs]
      const M = Math.max(...coinTargets), dp = Array(M + 1).fill(999); dp[0] = 0
      for (let x = 1; x <= M; x++) for (const c of coins) if (x >= c) dp[x] = Math.min(dp[x], dp[x - c] + 1)
      return sum(coinTargets.map(x => {
        let r = x, g = 0
        for (const c of coins.slice().reverse()) { g += Math.floor(r / c); r %= c }
        return g - dp[x]
      }))
    }
    const ansC = items[1].answer.split(',').map(Number)
    const valC = excess(ansC)
    let bestC = 0
    for (let a = 2; a <= maxV - 2; a++) for (let b = a + 1; b <= maxV - 1; b++) for (let c = b + 1; c <= maxV; c++) {
      bestC = Math.max(bestC, excess([a, b, c]))
    }
    assert.equal(valC, bestC)
    assert.equal(valC, items[1].best)

    // Q3: Sensors Hamming >= 4 independent check
    const rows = items[2].question.split('行：')[1].split('/')
    assert.equal(rows.length, 18)
    const sel = [...items[2].answer].map(c => alpha.indexOf(c))
    let distPairs = 0
    for (let i = 0; i < 13; i++) for (let j = i + 1; j < 13; j++) {
      let hd = 0
      for (const r of sel) if (rows[r][i] !== rows[r][j]) hd++
      if (hd >= 4) distPairs++
    }
    assert.equal(distPairs, items[2].best)

    // Q4: Orienteering walk simulation
    const cap = +items[3].question.match(/满电 (\d+)/)[1]
    const hub = alpha.indexOf(items[3].question.match(/仅 A 与 ([A-J])/)[1])
    const budget = +items[3].question.match(/总距离≤(\d+)/)[1]
    const adj = seq(10).map(() => Array(10).fill(Infinity))
    for (const m of items[3].question.match(/边与耗电\/距离：([^。]+)/)[1].split(',')) {
      const a = alpha.indexOf(m[0]), b = alpha.indexOf(m[1]), w = +m.slice(2)
      adj[a][b] = adj[b][a] = w
    }
    const prizes = Array(10).fill(0)
    for (const m of items[3].question.match(/节点奖励：([^（]+)/)[1].split(',')) {
      prizes[alpha.indexOf(m[0])] = +m.slice(1)
    }
    const path = [...items[3].answer].map(c => alpha.indexOf(c))
    assert.equal(path[0], 0); assert.equal(path.at(-1), 0)
    let fuel = cap, spent = 0, got = 0
    const seen = new Set([0])
    for (let t = 1; t < path.length; t++) {
      const w = adj[path[t - 1]][path[t]]
      assert.ok(Number.isFinite(w) && w <= fuel)
      spent += w; fuel = (path[t] === 0 || path[t] === hub) ? cap : fuel - w
      if (!seen.has(path[t])) { got += prizes[path[t]]; seen.add(path[t]) }
    }
    assert.ok(spent <= budget)
    assert.equal(got, items[3].best)

    // Q5: D-Optimal determinant check
    const qName = items[4].question.match(/x2x3, (x[123])²/)[1]
    const qIdx = ['x1', 'x2', 'x3'].indexOf(qName)
    const cands = items[4].question.split('候选：')[1].split(',').map(tok => [...tok.slice(1)].map(ch => ch === '+' ? 1 : ch === '-' ? -1 : 0))
    const chosen = [...items[4].answer].map(c => alpha.indexOf(c))
    const M = seq(8).map(() => Array(8).fill(0))
    for (const id of chosen) {
      const [a, b, c] = cands[id], f = [1, a, b, c, a * b, a * c, b * c, cands[id][qIdx] ** 2]
      for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) M[i][j] += f[i] * f[j]
    }
    // Gaussian elimination determinant
    let det = 1
    for (let i = 0; i < 8; i++) {
      let piv = i; for (let r = i + 1; r < 8; r++) if (Math.abs(M[r][i]) > Math.abs(M[piv][i])) piv = r
      if (piv !== i) { [M[i], M[piv]] = [M[piv], M[i]]; det = -det }
      det *= M[i][i]
      for (let r = i + 1; r < 8; r++) { const f = M[r][i] / M[i][i]; for (let c = i + 1; c < 8; c++) M[r][c] -= f * M[i][c] }
    }
    assert.ok(Math.abs(Math.pow(det, 1 / 8) - items[4].best) < 0.02)

    // Q6: Bayes independent exact verification parsed directly from question text
    const ansB = items[5].answer.split(',').map(Number)
    const subs = items[5].question.split(/\(\d+\)/).slice(1)
    assert.equal(subs.length, 6)
    for (let i = 0; i < 6; i++) {
      const txt = subs[i]
      let p
      if (txt.includes('同一批次')) {
        const [prev, sens, spec, bad] = [...txt.matchAll(/(\d+)%/g)].map(m => +m[1] / 100)
        const d = bad + (1 - bad) * sens * sens, h = bad + (1 - bad) * (1 - spec) ** 2
        p = prev * d / (prev * d + (1 - prev) * h)
      } else if (txt.includes('独立病因')) {
        const [pa, pb, y00, y10, y01, y11] = [...txt.matchAll(/(\d+)%/g)].map(m => +m[1] / 100)
        p = (pa * pb * y11) / (pa * pb * y11 + (1 - pa) * pb * y01)
      } else if (txt.includes('短周期')) {
        const q = +txt.match(/(\d+)%/)[1] / 100
        const [L1, L2] = [...txt.matchAll(/(\d+)h/g)].map(m => +m[1])
        p = ((1 - q) * L2) / (q * L1 + (1 - q) * L2)
      } else if (txt.includes('被上报')) {
        const [r1, r0, obs] = [...txt.matchAll(/(\d+)%/g)].map(m => +m[1] / 100)
        p = (obs * r0) / (obs * r0 + (1 - obs) * r1)
      } else if (txt.includes('翻转率')) {
        const [p0, stay, go1, e] = [...txt.matchAll(/(\d+)%/g)].map(m => +m[1] / 100)
        const yy1 = (1 - e) ** 2, yy0 = e ** 2
        const d = stay * yy1 + (1 - stay) * yy0, h = go1 * yy1 + (1 - go1) * yy0
        p = (p0 * d) / (p0 * d + (1 - p0) * h)
      } else {
        const [, a, b] = txt.match(/Beta\((\d+),(\d+)\)/).map(Number)
        const [, n, k] = txt.match(/已观测(\d+)次独立试验成功(\d+)次/).map(Number)
        // Exact numerical integration for Beta posterior predictive over [0,1] (midpoint rule, 2000 bins)
        const N = 2000
        let num = 0, den = 0
        for (let m = 0; m < N; m++) {
          const x = (m + 0.5) / N
          const w = (x ** (a + k - 1)) * ((1 - x) ** (b + n - k - 1))
          num += w * (x ** 3); den += w
        }
        p = num / den
      }
      assert.ok(Math.abs(Math.round(p * 100) - ansB[i]) <= 0, `seed=${s} Q6[${i}] expected ${p * 100}, got ${ansB[i]}`)
    }

    // Q7: SINDy independent check: 9/10 exact matches on training data & exact match on test predictions
    const trainPts = [...items[6].question.matchAll(/\((-?\d+),(-?\d+)\)→(-?\d+)/g)].map(m => [+m[1], +m[2], +m[3]])
    assert.equal(trainPts.length, 10)
    const testPts = [...items[6].question.split('预测新点 ')[1].matchAll(/\((-?\d+),(-?\d+)\)/g)].map(m => [+m[1], +m[2]])
    assert.equal(testPts.length, 5)
    const basis = (x, z) => [1, x, z, x * x, x * z, z * z, Math.abs(x - z), Math.min(x, z)]
    const terms = items[6].law.match(/[+-]?\d+\*(?:1|x²|xz|z²|\|x-z\||min\(x,z\)|x|z)/g)
    const bNames = ['1', 'x', 'z', 'x²', 'xz', 'z²', '|x-z|', 'min(x,z)']
    const lawFn = (x, z) => {
      const f = basis(x, z)
      return sum(terms.map(t => {
        const [co, nm] = t.split('*')
        return Number(co) * f[bNames.indexOf(nm)]
      }))
    }
    assert.equal(trainPts.filter(([x, z, y]) => lawFn(x, z) === y).length, 9)
    assert.deepEqual(testPts.map(([x, z]) => lawFn(x, z)), items[6].answer.split(',').map(Number))

    // Q8: Firefighter independent simulation
    const g = seq(16).map(() => new Set())
    for (const e of items[7].question.match(/边：([^。]+)/)[1].split(',')) {
      const u = alpha.indexOf(e[0]), v = alpha.indexOf(e[1])
      g[u].add(v); g[v].add(u)
    }
    const burned = new Set([0]), prot = new Set()
    const moves = [...items[7].answer].map(c => alpha.indexOf(c))
    let step = 0
    while (true) {
      const frontier = new Set()
      for (const u of burned) for (const v of g[u]) if (!burned.has(v) && !prot.has(v)) frontier.add(v)
      if (!frontier.size) break
      if (step < moves.length) {
        const mv = moves[step++]
        assert.ok(!burned.has(mv) && !prot.has(mv))
        prot.add(mv)
      }
      const next = []
      for (const u of burned) for (const v of g[u]) if (!burned.has(v) && !prot.has(v)) next.push(v)
      for (const v of next) burned.add(v)
    }
    assert.equal(16 - burned.size, items[7].best)
  }
})

test('signal-7 invalid input handling, partial credit, and archive guard for rounds 1..7', () => {
  const key = signalSheet(0).items.map(q => q.answer).join('|')
  assert.equal(gradeSignal(0, key + '|1').valid, false)
  assert.equal(gradeSignal(0, key + '\nextra').valid, false)
  assert.equal(gradeSignal(0, key.replace('CDFILOQ', 'BAD!')).valid, false)

  // Guessing 50 for Q6 yields 0 points; guessing a bad MCM op count yields partial credit
  const parts = key.split('|')
  parts[5] = '50,50,50,50,50,50'
  const gBayes50 = gradeSignal(0, parts.join('|'))
  assert.equal(gBayes50.valid, true)
  assert.equal(gBayes50.points[5], 0)
  assert.ok(gBayes50.score < 90 && gBayes50.score > 85)

  // Exercise archived signal-7 round 8 guard (current version is frustrated-10).
  const rows = [
    {round: 7, version: mixed, seed: 0, model: 0, level: 'high', valid: true},
    {round: 8, version: signal, seed: 0, model: 0, level: 'high', valid: true}
  ]
  assert.equal(form(rows, 7).version, mixed)
  assert.equal(form(rows, 8).version, signal)
  assert.throws(() => plan(rows, {round: 7, bank: mixed, picks: [[0, 'high']], budget: 20000}))
  assert.throws(() => plan(rows, {round: 8, bank: signal, picks: [[0, 'high']], budget: 20000}))
})
