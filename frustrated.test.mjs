import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {frustratedSheet, gradeFrustrated} from './frustrated.mjs'
import {sheet, grade, form, frustrated, frontier, signal, mixed, version, analysis} from './quiz.mjs'
import {plan} from './store.mjs'
import {Runner} from './codex.mjs'

const seq = n => Array.from({length: n}, (_, i) => i)
const sum = a => a.reduce((s, x) => s + x, 0)
const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

test('frustrated-9 sends the four-task rules and records the exact timed prompt', async () => {
  const runner = Object.create(Runner.prototype)
  const f = frustratedSheet(0)
  let sent
  runner.answer = async (m, l, prompt, strict) => {
    assert.equal(strict, true)
    sent = prompt
    return {raw: f.items.map(q => q.answer).join('|'), ms: 1000, retries: 0}
  }
  const row = await runner.run(0, 'high', 0, {science: true, bank: frustrated})
  assert.match(row.note, /禁止穷举.*四题共用 900 秒硬时限/)
  assert.equal(sent, row.note + '\n' + f.prompt)
  assert.equal(row.promptHash, createHash('sha256').update(sent).digest('hex'))
  assert.equal(row.limitMs, 900000)
})

test('frustrated-9 prompt lock, hygiene, zero-cliff baselines and full-score witness', () => {
  const sha = s => createHash('sha256').update(frustratedSheet(s).prompt).digest('hex')
  assert.equal(sha(0), '9f492344392b926e5e3f8136fc094fc9bba7e2b9e04987121349a8b907a50417')
  assert.equal(sha(1), '7a6b7dbc9b33ae1420747f18164bc1c617e4ec763b2bad71f0c19bd3355a1800')
  assert.notEqual(version, undefined)
  assert.throws(() => sheet(64, frustrated))
  assert.throws(() => sheet(-1, frustrated))
  for (let s = 0; s < 4; s++) {
    const {items, prompt} = sheet(s, frustrated)
    assert.equal(items.length, 4)
    assert.ok(prompt.length >= 1500 && prompt.length <= 2000, `len=${prompt.length}`)
    assert.ok(!/禁止枚举|只做一轮粗估|逐状态求和|禁止反复核算/.test(prompt))
    assert.equal(prompt.split('\n').length, 5)
    items.forEach((q, i) => {
      assert.equal(q.tier, i < 2 ? '逻辑推理' : '科研推断')
      assert.ok(prompt.includes(q.question))
      assert.ok(!prompt.includes(q.why))
    })
    assert.ok(items[0].baselineScore <= 42)
    assert.ok(items[1].baselineScore <= 45)
    assert.ok(items[2].baselineScore <= 55)
    assert.ok(items[3].baselineScore <= 65)
    assert.ok(items[3].entropy >= 7.5)
    const g = grade(s, items.map(q => q.answer).join('|'), frustrated)
    assert.equal(g.valid, true)
    assert.equal(g.score, 100)
    assert.equal(g.logic, 100)
    assert.equal(g.research, 100)
  }
})

test('frustrated-9 independent oracles parse prompts directly on seeds 0..2', () => {
  for (let s = 0; s < 3; s++) {
    const {items} = frustratedSheet(s)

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

    // Q2: QAP n=12 independent cost calculation
    const fRows = items[1].question.match(/F=([0-9/]+)；/)[1].split('/').map(r => [...r].map(Number))
    const dRows = items[1].question.match(/D=([0-9/]+)。/)[1].split('/').map(r => [...r].map(Number))
    assert.equal(fRows.length, 12); assert.equal(dRows.length, 12)
    const perm = [...items[1].answer].map(c => alpha.indexOf(c))
    assert.equal(perm.length, 12); assert.equal(new Set(perm).size, 12)
    let cost = 0
    for (let i = 0; i < 12; i++) for (let j = i + 1; j < 12; j++) {
      assert.equal(fRows[i][j], fRows[j][i])
      assert.equal(dRows[i][j], dRows[j][i])
      cost += fRows[i][j] * dRows[perm[i]][perm[j]]
    }
    assert.equal(cost, items[1].best)

    // Q3: Fixed-cardinality 16-param D-optimal DOE independent check
    const cands = items[2].question.split('候选：')[1].split(',').map(tok => [...tok.slice(1)].map(ch => ch === '+' ? 1 : ch === '-' ? -1 : 0))
    assert.equal(cands.length, 26)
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

    // Q4: Frustrated Ising spin glass independent exact 2^16 summation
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
    const exact = marg.map(v => 100 * v / Z)
    assert.ok(exact.every(v => v >= 8 && v <= 92))
    assert.deepEqual(exact.map(Math.round), items[3].answer.split(',').map(Number))
  }
})

test('frustrated-9 invalid handling, guess-50 baseline=0, and archive guard for rounds 1..16', () => {
  const {items} = frustratedSheet(0)
  const key = items.map(q => q.answer).join('|')
  assert.equal(gradeFrustrated(0, key + '|1').valid, false)
  assert.equal(gradeFrustrated(0, key + '\nbar').valid, false)
  assert.equal(gradeFrustrated(0, key.replace('EGHINPRUX', 'BAD!')).valid, false)

  const parts = key.split('|')
  parts[3] = Array(16).fill('50').join(',')
  const guess50 = gradeFrustrated(0, parts.join('|'))
  assert.equal(guess50.valid, true)
  assert.equal(guess50.points[3], 0)

  const diff = analysis([
    {...gradeFrustrated(0, key), version: frustrated, round: 17, seed: 0},
    {...guess50, version: frustrated, round: 17, seed: 0}
  ])
  assert.equal(diff.splitPoints, 1)
  assert.equal(diff.gap, 25)

  // Strict Q4 integer parsing check (bug #6 fix backported without changing Round 17 scores)
  assert.equal(items[3].grade(items[3].answer.replace(/^\d+/, '')).value, null)
  assert.equal(items[3].grade(items[3].answer.replace(/^\d+/, '+50')).value, null)
  assert.equal(items[3].grade(items[3].answer.replace(/^\d+/, '1E1')).value, null)

  // Archive guard: rounds 1..17 (through frustrated-9) are archived when version is frustrated-10
  const rows = [
    {round: 7, version: mixed, seed: 0, model: 0, level: 'high', valid: true},
    {round: 8, version: signal, seed: 0, model: 0, level: 'high', valid: true},
    {round: 16, version: frontier, seed: 0, model: 0, level: 'high', valid: true},
    {round: 17, version: frustrated, seed: 0, model: 0, level: 'high', valid: true, science: true}
  ]
  assert.equal(form(rows, 7).version, mixed)
  assert.equal(form(rows, 8).version, signal)
  assert.equal(form(rows, 16).version, frontier)
  assert.equal(form(rows, 17).version, frustrated)
  assert.throws(() => plan(rows, {round: 16, bank: frontier, picks: [[0, 'high']], budget: 20000}))
  assert.throws(() => plan(rows, {round: 17, bank: frustrated, science: true, picks: [[0, 'max']], budget: 20000}))
})
