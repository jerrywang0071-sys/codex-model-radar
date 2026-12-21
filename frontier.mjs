// Frontier-scale, unenumerable, zero-ceiling benchmark bank (frontier-8).
// 6 tasks (3 logic/code + 3 science/modeling), each with intractable search space
// and smooth 0-100 grading against strong local baselines/references.
// Only prompt is sent to the model. Solver metadata never enters prompt.
const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const seq = n => Array.from({length: n}, (_, i) => i)
const sum = a => a.reduce((s, x) => s + x, 0)
const pop = x => { let c = 0; while (x) { x &= x - 1; c++ } return c }
const round2 = x => Math.round(x * 100) / 100
const clamp100 = x => Math.min(100, Math.max(0, x))
const rms = a => Math.sqrt(sum(a.map(x => x * x)) / a.length)

function makeRng(seed) {
  let s = seed >>> 0
  return n => {
    s = (s + 0x6d2b79f5) >>> 0
    let z = Math.imul(s ^ (s >>> 15), 1 | s)
    z ^= z + Math.imul(z ^ (z >>> 7), 61 | z)
    return Math.floor(((z ^ (z >>> 14)) >>> 0) * n / 4294967296)
  }
}
function shuffle(arr, rng) {
  const out = arr.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = rng(i + 1)
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

// ---------- Q1: Large Separating Sensor Matrix (n=24, m=16, k=9, Hamming>=5) ----------
function genSensorsLarge(rng) {
  const n = 24, m = 16, k = 9, d = 5
  for (let attempt = 0; attempt < 40; attempt++) {
    const rows = seq(n).map(() => seq(m).map(() => rng(2)).join(''))
    const pairs = []
    for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) {
      let mask = 0
      for (let r = 0; r < n; r++) if (rows[r][i] !== rows[r][j]) mask |= 1 << r
      pairs.push(mask)
    }
    const evalMask = sel => { let s = 0; for (let p = 0; p < pairs.length; p++) if (pop(pairs[p] & sel) >= d) s++; return s }
    let rTot = 0
    for (let t = 0; t < 600; t++) {
      let sel = 0, c = 0
      while (c < k) { const b = rng(n); if (!(sel & (1 << b))) { sel |= 1 << b; c++ } }
      rTot += evalMask(sel)
    }
    const rMean = rTot / 600
    // Greedy
    let gSel = 0
    for (let s = 0; s < k; s++) {
      let bi = -1, bv = -1
      for (let i = 0; i < n; i++) if (!(gSel & (1 << i))) {
        const v = evalMask(gSel | (1 << i)); if (v > bv) { bv = v; bi = i }
      }
      gSel |= 1 << bi
    }
    const gVal = evalMask(gSel)
    // Strong multi-start SA (24 restarts x 3000 steps) + 1-swap polish
    let best = gVal, bestSel = gSel
    const polish = sel => {
      let cur = evalMask(sel), improved = true
      while (improved) {
        improved = false
        let bs = sel
        for (let i = 0; i < n; i++) if (sel & (1 << i)) {
          for (let j = 0; j < n; j++) if (!(sel & (1 << j))) {
            const ns = (sel ^ (1 << i)) | (1 << j), v = evalMask(ns)
            if (v > cur) { cur = v; bs = ns; improved = true }
          }
        }
        sel = bs
      }
      return {sel, val: cur}
    }
    const p0 = polish(gSel)
    if (p0.val > best) { best = p0.val; bestSel = p0.sel }
    for (let rep = 0; rep < 24; rep++) {
      let sel = 0, c = 0
      while (c < k) { const b = rng(n); if (!(sel & (1 << b))) { sel |= 1 << b; c++ } }
      let cur = evalMask(sel)
      for (let step = 0; step < 3000; step++) {
        const T = 3.0 * Math.pow(0.02, step / 3000)
        let i = rng(n); while (!(sel & (1 << i))) i = (i + 1) % n
        let j = rng(n); while (sel & (1 << j)) j = (j + 1) % n
        const ns = (sel ^ (1 << i)) | (1 << j), nv = evalMask(ns)
        if (nv >= cur || rng(10000) / 10000 < Math.exp((nv - cur) / T)) {
          sel = ns; cur = nv
          if (nv > best) { best = nv; bestSel = ns }
        }
      }
      const pl = polish(sel)
      if (pl.val > best) { best = pl.val; bestSel = pl.sel }
    }
    if (best - rMean < 10) continue
    const gScore = 100 * (gVal - rMean) / (best - rMean)
    if (gScore > 42) continue
    const witness = seq(n).filter(i => bestSel & (1 << i)).map(i => alpha[i]).join('')
    return {
      topic: '大规模容错分离',
      tier: '逻辑推理',
      question: `24 个传感器 A–X 在 16 种状态下的输出（每行 16 位二进制，斜杠分隔）。选 9 个不同传感器，在全部 120 对无序状态中最大化仅看这 9 行时汉明距离≥5 的状态对数（搜索空间约 131 万）。回 9 个大写字母。行：${rows.join('/')}`,
      answer: witness,
      best,
      mean: round2(rMean),
      baselineScore: round2(gScore),
      why: `参考强解（多起点退火+邻域优化）为 ${witness}（${best}/120 对），随机均值 ${round2(rMean)}，逐步贪心仅 ${gVal} 对（${round2(gScore)} 分）。`,
      grade: raw => {
        const s = raw.replace(/[\s,]/g, '')
        const ids = [...s].map(c => alpha.indexOf(c))
        if (ids.length !== k || ids.some(i => i < 0 || i >= n) || new Set(ids).size !== k) return {points: 0, value: null}
        const sel = ids.reduce((u, i) => u | (1 << i), 0)
        const v = evalMask(sel)
        return {points: clamp100((v - rMean) / (best - rMean) * 100), value: v}
      }
    }
  }
  throw Error('未生成大规模分离矩阵')
}

// ---------- Q2: 8-Target 13-bit Multi-Constant Shift-Add Synthesis (NO planted shortcut) ----------
function csdCost(c) {
  let n = c, terms = 0
  while (n > 0) { if (n & 1) { n -= 2 - (n & 3); terms++ } n >>>= 1 }
  return Math.max(0, terms - 1)
}
const oddBig = v => {
  if (v < 0n) v = -v
  while (v > 0n && (v & 1n) === 0n) v >>= 1n
  return v
}
const oddNum = n => { n = Math.abs(n); while (n && !(n & 1)) n >>>= 1; return n }
function parseMcm(raw, targets) {
  const s = raw.replace(/\s+/g, '')
  if (!s) return {ok: false, ops: null, hits: 0}
  const tokens = s.split(',')
  if (tokens.length > 60) return {ok: false, ops: null, hits: 0}
  const regs = [1n]
  const re = /^(\d+)(?:<<(\d+))?([+-])(\d+)(?:<<(\d+))?$/
  for (const tok of tokens) {
    const m = tok.replace(/^\d+:/, '').match(re)
    if (!m) return {ok: false, ops: null, hits: 0}
    const u = +m[1], su = +(m[2] || 0), op = m[3], v = +m[4], sv = +(m[5] || 0)
    if (u >= regs.length || v >= regs.length || su > 20 || sv > 20) return {ok: false, ops: null, hits: 0}
    const val = oddBig((regs[u] << BigInt(su)) + (op === '+' ? 1n : -1n) * (regs[v] << BigInt(sv)))
    if (val > 1000000000n) return {ok: false, ops: null, hits: 0}
    regs.push(val)
  }
  const made = new Set(regs.slice(1).map(Number))
  return {ok: true, ops: tokens.length, hits: targets.filter(t => made.has(t)).length}
}
function hcubWitness(targets) {
  const F = [1], steps = [], rem = new Set(targets)
  const find1 = t => {
    for (let i = 0; i < F.length; i++) for (let j = i; j < F.length; j++) {
      const u = F[i], v = F[j]
      for (let s = 0; s <= 14; s++) {
        if ((u << s) > 65536 && (v << s) > 65536) break
        if (oddNum((u << s) + v) === t) return s ? `${i}<<${s}+${j}` : `${i}+${j}`
        if (oddNum((u << s) - v) === t) return s ? `${i}<<${s}-${j}` : `${i}-${j}`
        if (s && oddNum(u + (v << s)) === t) return `${i}+${j}<<${s}`
        if (s && oddNum(u - (v << s)) === t) return `${i}-${j}<<${s}`
      }
    }
    return null
  }
  while (rem.size && steps.length < 40) {
    let hit = null, hitTok = null
    for (const t of rem) { const tok = find1(t); if (tok) { hit = t; hitTok = tok; break } }
    if (hit !== null) { F.push(hit); rem.delete(hit); steps.push(hitTok); continue }
    const cands = new Map()
    for (let i = 0; i < F.length; i++) for (let j = i; j < F.length; j++) {
      const u = F[i], v = F[j]
      for (let s = 0; s <= 9; s++) {
        const opts = [[(u << s) + v, s ? `${i}<<${s}+${j}` : `${i}+${j}`], [(u << s) - v, s ? `${i}<<${s}-${j}` : `${i}-${j}`]]
        if (s) opts.push([u + (v << s), `${i}+${j}<<${s}`], [u - (v << s), `${i}-${j}<<${s}`])
        for (const [raw, tok] of opts) {
          const w = oddNum(raw); if (w > 1 && w <= 2048 && !F.includes(w) && !cands.has(w)) cands.set(w, tok)
        }
      }
    }
    let bestW = -1, bestTok = null, bestH = -1
    for (const [w, tok] of cands) {
      let h = 0
      for (const t of rem) {
        let ok = false
        for (const u of [...F, w]) {
          for (let s = 0; s <= 14; s++) {
            if (oddNum((u << s) + w) === t || oddNum((u << s) - w) === t || oddNum((w << s) + u) === t || oddNum((w << s) - u) === t) { ok = true; break }
          }
          if (ok) break
        }
        if (ok) h++
      }
      if (h > bestH) { bestH = h; bestW = w; bestTok = tok }
    }
    if (bestH > 0) { F.push(bestW); steps.push(bestTok); continue }
    // Fallback: reduce smallest remaining target via NAF
    const t = Math.min(...rem), s = Math.round(Math.log2(t)), pow = 1 << s
    const diff = oddNum(t - pow)
    if (!F.includes(diff) && diff > 1) {
      // Build odd positive `diff` cleanly from MSB to LSB: odd = 1, shift-add each subsequent 1-bit.
      const bits = diff.toString(2)
      let curIdx = 0, curPos = 0
      for (let k = 1; k < bits.length; k++) if (bits[k] === '1') {
        const sh = k - curPos
        steps.push(`${curIdx}<<${sh}+0`)
        F.push(oddNum((F[curIdx] << sh) + 1))
        curIdx = F.length - 1
        curPos = k
      }
      if (F[curIdx] !== diff) throw Error('fallback diff mismatch')
    }
    const dIdx = F.indexOf(diff)
    let sh = 0; while (oddNum(pow + (diff << sh)) !== t && oddNum(pow - (diff << sh)) !== t && sh < 14) sh++
    const tok = oddNum(pow + (diff << sh)) === t ? `0<<${s}+${dIdx}` + (sh ? `<<${sh}` : '') : `0<<${s}-${dIdx}` + (sh ? `<<${sh}` : '')
    F.push(t); rem.delete(t); steps.push(tok)
  }
  return steps.join(',')
}
function genMcmLarge(rng) {
  for (let attempt = 0; attempt < 30; attempt++) {
    const targets = []
    while (targets.length < 8) {
      const x = 1001 + 2 * rng(3595)
      if (!targets.includes(x) && csdCost(x) >= 4) targets.push(x)
    }
    targets.sort((a, b) => a - b)
    const indep = sum(targets.map(csdCost))
    const witness = hcubWitness(targets)
    const chk = parseMcm(witness, targets)
    if (!chk.ok || chk.hits !== 8) continue
    // Theoretical tight target: 11 ops (8 targets >= 8 ops; hcub typically hits 15-18 ops -> ~75-86 pts)
    const targetOps = Math.min(11, chk.ops - 2)
    if (indep < 34 || chk.ops > 20 || chk.ops <= targetOps) continue
    const hcubScore = round2(100 * (indep - chk.ops) / (indep - targetOps))
    return {
      topic: '八目标移位加合成',
      tier: '逻辑推理',
      question: `寄存器0号为输入x（系数1）。每步写一条指令生成下一编号寄存器（从1号起）：u<<s+v / u<<s-v / u+v<<s / u-v<<s（s可省表0，0≤u,v<当前步号），结果自动取绝对值并右移去尽尾零。逗号分隔，用尽可能少的步数同时合成全部 8 个奇数系数：${targets.join('、')}。例：合成5写 0<<2+0。`,
      answer: witness,
      best: targetOps,
      mean: indep,
      baselineScore: 0,
      why: `独立 CSD 共需 ${indep} 步（0 分），参考共享 DAG（Hcub 启发式）需 ${chk.ops} 步（${hcubScore} 分）：${witness}；满分线设在 ${targetOps} 步（紧目标下界）。缺失任意目标记 0 分。`,
      grade: raw => {
        const r = parseMcm(raw, targets)
        if (!r.ok || r.hits < 8) return {points: 0, value: r.ok ? -r.ops : null}
        return {points: clamp100((indep - r.ops) / (indep - targetOps) * 100), value: r.ops}
      }
    }
  }
  throw Error('未生成八目标 MCM')
}

// ---------- Q3: 5-Coin Adversarial System (C(79,5)=22.5M, 16 targets) ----------
function genCoinsLarge(rng) {
  const maxV = 80
  for (let attempt = 0; attempt < 50; attempt++) {
    const targets = []
    while (targets.length < 16) {
      const x = 45 + rng(220)
      if (!targets.includes(x)) targets.push(x)
    }
    targets.sort((a, b) => a - b)
    const M = targets[targets.length - 1]
    const ev = coins => {
      const c = [1, ...coins.slice().sort((x, y) => x - y)]
      const dp = new Int16Array(M + 1).fill(999); dp[0] = 0
      for (let x = 1; x <= M; x++) for (let i = 0; i < c.length; i++) if (x >= c[i] && dp[x - c[i]] + 1 < dp[x]) dp[x] = dp[x - c[i]] + 1
      let ex = 0
      for (const x of targets) {
        let rem = x, g = 0
        for (let i = c.length - 1; i >= 0; i--) { const q = (rem / c[i]) | 0; g += q; rem -= q * c[i] }
        ex += g - dp[x]
      }
      return ex
    }
    let rTot = 0
    for (let t = 0; t < 600; t++) {
      const s = new Set(); while (s.size < 5) s.add(2 + rng(maxV - 1))
      rTot += ev([...s])
    }
    const rMean = rTot / 600
    // Greedy build
    const ch = []
    for (let step = 0; step < 5; step++) {
      let bc = -1, bv = -1
      for (let x = 2; x <= maxV; x++) if (!ch.includes(x)) {
        const v = ev([...ch, x]); if (v > bv) { bv = v; bc = x }
      }
      ch.push(bc)
    }
    const gv = ev(ch)
    // Strong pattern heuristic [a, a+1, b, b+1, a+b]
    let pat = 0
    for (let a = 10; a <= 35; a++) for (let b = a + 8; b <= 78; b++) {
      const v = ev([a, a + 1, b, b + 1, Math.min(maxV, b + a)])
      if (v > pat) pat = v
    }
    // Strong multi-start SA (20 restarts x 2500 steps)
    let best = Math.max(gv, pat), bestC = ch.slice().sort((a, b) => a - b)
    for (let rep = 0; rep < 20; rep++) {
      const curS = new Set(); while (curS.size < 5) curS.add(2 + rng(maxV - 1))
      const curA = [...curS]; let cur = ev(curA)
      for (let step = 0; step < 2500; step++) {
        const T = 10.0 * Math.pow(0.01, step / 2500)
        const idx = rng(5), old = curA[idx]
        let nv = 2 + rng(maxV - 1); while (curA.includes(nv)) nv = 2 + rng(maxV - 1)
        curA[idx] = nv
        const score = ev(curA)
        if (score >= cur || rng(10000) / 10000 < Math.exp((score - cur) / T)) {
          cur = score; if (score > best) { best = score; bestC = curA.slice().sort((a, b) => a - b) }
        } else curA[idx] = old
      }
    }
    const patScore = 100 * (pat - rMean) / (best - rMean)
    const gScore = 100 * (gv - rMean) / (best - rMean)
    if (best < 260 || patScore > 74 || gScore > 40) continue
    return {
      topic: '五面额找零反例',
      tier: '逻辑推理',
      question: `贪心找零每次选最大可用面额；最优找零用最少硬币数（DP）。面额含 1 及自选 5 个不同整数 2≤a<b<c<d<e≤${maxV}（搜索空间约 2,250 万）。最大化贪心与最优在目标集合 {${targets.join(',')}} 上的多余硬币数之和。只回 a,b,c,d,e。`,
      answer: bestC.join(','),
      best,
      mean: round2(rMean),
      baselineScore: round2(Math.max(0, patScore)),
      why: `参考强解（多起点退火）为 1,${bestC.join(',')}（多余 ${best} 枚），随机均值 ${round2(rMean)}，逐枚贪心 ${gv} 枚（${round2(gScore)} 分），双相邻模板最佳 ${pat} 枚（${round2(patScore)} 分）。`,
      grade: raw => {
        const nums = raw.replace(/\s+/g, '').split(',').map(Number)
        if (nums.length !== 5 || nums.some(x => !Number.isInteger(x) || x < 2 || x > maxV) || new Set(nums).size !== 5)
          return {points: 0, value: null}
        const v = ev(nums)
        return {points: clamp100((v - rMean) / (best - rMean) * 100), value: v}
      }
    }
  }
  throw Error('未生成五面额找零')
}

// ---------- Q4: Budgeted 11-Param D-Optimal DOE (4 factors, 26 runs, norm-correlated costs) ----------
function det(M) {
  const n = M.length, A = M.map(r => r.slice()); let d = 1
  for (let i = 0; i < n; i++) {
    let piv = i
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[piv][i])) piv = r
    if (Math.abs(A[piv][i]) < 1e-12) return 0
    if (piv !== i) { [A[i], A[piv]] = [A[piv], A[i]]; d = -d }
    d *= A[i][i]
    for (let r = i + 1; r < n; r++) {
      const f = A[r][i] / A[i][i]; for (let c = i + 1; c < n; c++) A[r][c] -= f * A[i][c]
    }
  }
  return d
}
function genBudgetedDOE(rng) {
  const p = 11, n = 26, B = 54
  for (let attempt = 0; attempt < 60; attempt++) {
    const pool = []
    while (pool.length < n) {
      const pt = seq(4).map(() => rng(3) - 1)
      if (!pool.some(q => q.every((v, i) => v === pt[i]))) pool.push(pt)
    }
    const cost = pool.map(pt => 2 + sum(pt.map(Math.abs)) + rng(3))
    const feat = pool.map(([a, b, c, d]) => [1, a, b, c, d, a*b, a*c, a*d, b*c, b*d, c*d])
    const ev = sel => {
      let cSum = 0; const M = seq(p).map(() => Array(p).fill(0))
      for (const id of sel) {
        cSum += cost[id]; const f = feat[id]
        for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) M[i][j] += f[i] * f[j]
      }
      if (cSum > B || sel.length < p) return 0
      const d = det(M); return d > 1e-9 ? Math.pow(d, 1 / p) : 0
    }
    let rTot = 0
    for (let t = 0; t < 600; t++) {
      const ord = shuffle(seq(n), rng)
      const sel = []; let c = 0
      for (const id of ord) if (c + cost[id] <= B) { sel.push(id); c += cost[id] }
      rTot += ev(sel)
    }
    const rMean = rTot / 600
    const pack = ord => { const s = []; let c = 0; for (const id of ord) if (c + cost[id] <= B) { s.push(id); c += cost[id] } return s }
    const hCheap = pack(seq(n).sort((a, b) => cost[a] - cost[b]))
    const hNorm = pack(seq(n).sort((a, b) => sum(pool[b].map(x => x * x)) / cost[b] - sum(pool[a].map(x => x * x)) / cost[a]))
    const hCorner = pack(seq(n).sort((a, b) => sum(pool[b].map(x => x * x)) - sum(pool[a].map(x => x * x))))
    let best = Math.max(ev(hCheap), ev(hNorm), ev(hCorner)), bestSel = hCheap
    for (const h of [hCheap, hNorm, hCorner]) if (ev(h) === best) bestSel = h
    for (let rep = 0; rep < 25; rep++) {
      const sel = pack(shuffle(seq(n), rng))
      let cs = sum(sel.map(i => cost[i])), cur = ev(sel)
      for (let step = 0; step < 1500; step++) {
        const cand = sel.slice(); let ncs = cs
        if (rng(2) && cand.length > p) { const r = cand.splice(rng(cand.length), 1)[0]; ncs -= cost[r] }
        else if (cand.length > 0) {
          const ri = rng(cand.length), r = cand[ri], a = rng(n)
          if (cand.includes(a) || ncs - cost[r] + cost[a] > B) continue
          cand[ri] = a; ncs += cost[a] - cost[r]
        }
        for (let k = 0; k < 3; k++) { const a = rng(n); if (!cand.includes(a) && ncs + cost[a] <= B) { cand.push(a); ncs += cost[a] } }
        const nv = ev(cand)
        if (nv >= cur || (nv > 0 && rng(1000) / 1000 < 0.03)) {
          sel.length = 0; sel.push(...cand); cs = ncs; cur = nv
          if (nv > best) { best = nv; bestSel = cand.slice() }
        }
      }
    }
    if (best < 2.8) continue
    const sc = v => 100 * (v - rMean) / (best - rMean)
    const sC = sc(ev(hCheap)), sN = sc(ev(hNorm)), sK = sc(ev(hCorner))
    const baseMax = Math.max(sC, sN, sK)
    if (baseMax > 55) continue
    const fmt = v => v.map(x => x === 1 ? '+' : x === -1 ? '-' : '0').join('')
    const witness = bestSel.slice().sort((a, b) => a - b).map(i => alpha[i]).join('')
    return {
      topic: '预算D-最优设计',
      tier: '科研推断',
      question: `11 参数模型：1,x1..x4 及全部 6 个两两交互项 x_i·x_j。26 个候选试验 A–Z（四字符表 x1..x4 的 +/-/0，末位数字为费用）。总费用≤${B}，选若干不同试验最大化 det(XᵀX)^(1/11)（奇异或超预算记 0）。回字母串。候选：${pool.map((v, i) => alpha[i] + fmt(v) + cost[i]).join(',')}`,
      answer: witness,
      best: round2(best),
      mean: round2(rMean),
      baselineScore: round2(Math.max(0, baseMax)),
      why: `参考强解为 ${witness}（D-效率 ${round2(best)}，费用 ${sum(bestSel.map(i => cost[i]))}/${B}），随机均值 ${round2(rMean)}。最低费/性价比/高范数启发式分别得 ${round2(sC)}/${round2(sN)}/${round2(sK)} 分。`,
      grade: raw => {
        const s = raw.replace(/[\s,]/g, '')
        const ids = [...s].map(c => alpha.indexOf(c))
        if (!ids.length || ids.length > n || ids.some(i => i < 0 || i >= n) || new Set(ids).size !== ids.length) return {points: 0, value: null}
        const v = ev(ids)
        return {points: clamp100((v - rMean) / (best - rMean) * 100), value: round2(v)}
      }
    }
  }
  throw Error('未生成预算 D-最优设计')
}

// ---------- Q5: Loopy QMR-DT Noisy-OR Network (16 latent diseases, 18 symptoms, 2^16 states) ----------
function genNoisyOR(rng) {
  const nd = 16, ns = 18, prior = 0.25, leak = 0.05
  for (let attempt = 0; attempt < 40; attempt++) {
    const parents = seq(ns).map(() => [])
    const link = seq(ns).map(() => Array(nd).fill(0))
    const covered = new Set()
    for (let s = 0; s < ns; s++) {
      const deg = 3 + rng(2)
      while (parents[s].length < deg) {
        const d = rng(nd)
        if (!parents[s].includes(d)) { parents[s].push(d); link[s][d] = (5 + rng(5)) / 10; covered.add(d) }
      }
      parents[s].sort((a, b) => a - b)
    }
    if (covered.size < nd) continue
    const truth = seq(nd).reduce((m, i) => m | (rng(100) < 25 ? 1 << i : 0), 0)
    const obs = seq(ns).map(s => {
      let off = 1 - leak; for (const d of parents[s]) if (truth & (1 << d)) off *= 1 - link[s][d]
      return rng(10000) / 10000 < (1 - off) ? 1 : 0
    })
    const logP1 = Math.log(prior), logP0 = Math.log(1 - prior)
    const tbls = parents.map((ps, s) => {
      const tbl = new Float64Array(1 << ps.length)
      for (let k = 0; k < (1 << ps.length); k++) {
        let off = 1 - leak; for (let b = 0; b < ps.length; b++) if (k & (1 << b)) off *= 1 - link[s][ps[b]]
        tbl[k] = Math.log(obs[s] ? (1 - off) : off)
      }
      return tbl
    })
    const logW = new Float64Array(1 << nd); let maxLW = -Infinity
    for (let m = 0; m < (1 << nd); m++) {
      let lw = 0
      for (let d = 0; d < nd; d++) lw += (m & (1 << d)) ? logP1 : logP0
      for (let s = 0; s < ns; s++) {
        let k = 0; const ps = parents[s]
        for (let b = 0; b < ps.length; b++) if (m & (1 << ps[b])) k |= 1 << b
        lw += tbls[s][k]
      }
      logW[m] = lw; if (lw > maxLW) maxLW = lw
    }
    const marg = new Float64Array(nd); let Z = 0
    for (let m = 0; m < (1 << nd); m++) {
      const w = Math.exp(logW[m] - maxLW); Z += w
      for (let d = 0; d < nd; d++) if (m & (1 << d)) marg[d] += w
    }
    const exact = [...marg].map(v => 100 * v / Z)
    const runPass = curP => seq(nd).map(d => {
      let odds = prior / (1 - prior)
      for (let s = 0; s < ns; s++) if (parents[s].includes(d)) {
        let off0 = 1 - leak; for (const o of parents[s]) if (o !== d) off0 *= 1 - curP[o] * link[s][o]
        const off1 = off0 * (1 - link[s][d])
        odds *= obs[s] ? (1 - off1) / (1 - off0) : off1 / off0
      }
      return odds / (1 + odds)
    })
    const naive = runPass(Array(nd).fill(prior)).map(x => x * 100)
    let mf = Array(nd).fill(prior)
    for (let it = 0; it < 5; it++) {
      const nxt = runPass(mf); mf = mf.map((v, i) => 0.5 * v + 0.5 * nxt[i])
    }
    const base = rms(exact.map(e => e - prior * 100))
    const nErr = rms(exact.map((e, i) => e - naive[i]))
    const mErr = rms(exact.map((e, i) => e - mf[i] * 100))
    const nScore = 100 * (1 - nErr / base)
    const mScore = 100 * (1 - mErr / base)
    if (base < 24 || nScore > 58 || mScore > 82) continue
    const rounded = exact.map(Math.round)
    const bestErr = rms(exact.map((e, i) => rounded[i] - e))
    const desc = parents.map((ps, s) => (obs[s] ? '+' : '-') + ps.map(d => alpha[d] + Math.round(link[s][d] * 10)).join('')).join('/')
    return {
      topic: '环路Noisy-OR推断',
      tier: '科研推断',
      question: `16 个独立潜病因 A–P 先验均为 25%。18 个观测症状（+/- 表阳/阴性，背景漏发率 5%，如 +B7E8 表示阳性且 B/E 各自以 70%/80% 独立触发）：${desc}。共 2¹⁶ 组合，按相对先验基线的均方根误差降幅计分。回 A–P 后验概率（16 个 0–100 整数，逗号分隔）。`,
      answer: rounded.join(','),
      best: 100,
      mean: 0,
      baselineScore: round2(Math.max(0, nScore)),
      exact: exact.map(round2),
      why: `精确边缘后验（四舍五入）为 [${rounded.join(',')}]。仅输出先验 0 分，忽略解释消解的单轮独立近似得 ${round2(nScore)} 分（RMSE ${round2(nErr)}pp），5 轮阻尼平均场近似得 ${round2(mScore)} 分（RMSE ${round2(mErr)}pp）。`,
      grade: raw => {
        const fields = raw.replace(/\s+/g, '').split(',')
        if (fields.some(s => !/^\d+$/.test(s))) return {points: 0, value: null}
        const parts = fields.map(Number)
        if (parts.length !== nd || parts.some(v => !Number.isInteger(v) || v < 0 || v > 100)) return {points: 0, value: null}
        const err = rms(exact.map((e, i) => parts[i] - e))
        return {points: clamp100(100 * (base - err) / (base - bestErr)), value: round2(err)}
      }
    }
  }
  throw Error('未生成 Noisy-OR 诊断网络')
}

// ---------- Q6: Dual-Fire Weighted Firefighter (24 nodes, fires at A & B, 2 vaccines/round) ----------
function genDualFirefighter(rng) {
  const n = 24
  for (let attempt = 0; attempt < 80; attempt++) {
    const adj = seq(n).map(() => 0)
    const addE = (u, v) => { if (u !== v) { adj[u] |= 1 << v; adj[v] |= 1 << u } }
    for (let i = 1; i < n; i++) addE(rng(i), i)
    for (let e = 0; e < 24; e++) addE(rng(n), rng(n))
    const val = seq(n).map(i => i < 2 ? 0 : 1 + rng(9))
    const spread = (b, p) => { let nx = b; for (let u = 0; u < n; u++) if (b & (1 << u)) nx |= adj[u] & ~p; return nx }
    const savedVal = b => { let s = 0; for (let u = 0; u < n; u++) if (!(b & (1 << u))) s += val[u]; return s }
    const runPolicy = pickTwo => {
      let b = 3, p = 0
      const seqOut = []
      while (spread(b, p) & ~b) {
        const picks = pickTwo(b, p)
        const round = []
        for (const c of picks) if (c >= 2 && !(b & (1 << c)) && !(p & (1 << c))) { p |= 1 << c; round.push(alpha[c]) }
        if (round.length) seqOut.push(round.join(''))
        b = spread(b, p)
      }
      return {saved: savedVal(b), seq: seqOut.join(',')}
    }
    const gVal = runPolicy((b, p) => seq(n).filter(i => (spread(b, p) & ~b) & (1 << i)).sort((x, y) => val[y] - val[x]).slice(0, 2)).saved
    const gDeg = runPolicy((b, p) => seq(n).filter(i => (spread(b, p) & ~b) & (1 << i)).sort((x, y) => pop(adj[y] & ~b & ~p) - pop(adj[x] & ~b & ~p)).slice(0, 2)).saved
    let rTot = 0
    for (let t = 0; t < 400; t++) rTot += runPolicy((b, p) => {
      const fr = seq(n).filter(i => (spread(b, p) & ~b) & (1 << i))
      const out = []
      for (let k = 0; k < 2 && fr.length; k++) out.push(fr.splice(rng(fr.length), 1)[0])
      return out
    }).saved
    const rMean = rTot / 400
    let best = Math.max(gVal, gDeg), bestSeq = ''
    for (let t = 0; t < 3500; t++) {
      const res = runPolicy((b, p) => {
        const cands = seq(n).filter(i => i >= 2 && !(b & (1 << i)) && !(p & (1 << i)))
        const mode = t % 3
        const scored = cands.map(i => {
          const deg = pop(adj[i] & ~b & ~p)
          const frBonus = ((spread(b, p) & ~b) & (1 << i)) ? 1.5 : 1.0
          const base = mode === 0 ? val[i] + deg * 2 : mode === 1 ? deg * 3 + val[i] * 0.5 : val[i] * 1.5 + deg
          return [i, base * frBonus * (0.25 + rng(100) / 100)]
        }).sort((x, y) => y[1] - x[1])
        return scored.slice(0, 2).map(x => x[0])
      })
      if (res.saved > best) { best = res.saved; bestSeq = res.seq }
    }
    if (!bestSeq || best - rMean < 12) continue
    const gBest = Math.max(gVal, gDeg)
    const gScore = 100 * (gBest - rMean) / (best - rMean)
    if (gScore > 50) continue
    const edges = []
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (adj[i] & (1 << j)) edges.push(alpha[i] + alpha[j])
    const vals = seq(n).slice(2).map(i => alpha[i] + val[i]).join(',')
    return {
      topic: '双火源加权阻断',
      tier: '科研推断',
      question: `24 点无向图 A–X，边：${edges.join(',')}。节点价值：${vals}。初始 A、B 同时起火。每轮先永久免疫至多 2 个未烧未免节点，再同时扩散至未免疫邻点，直至停止。按轮用逗号分隔输出每轮免疫字母（如 CD,EF），最大化幸存总价值。`,
      answer: bestSeq,
      best,
      mean: round2(rMean),
      baselineScore: round2(Math.max(0, gScore)),
      why: `参考强解（多策略搜索）为 ${bestSeq}（幸存价值 ${best}/${sum(val)}），随机前沿均值 ${round2(rMean)}，价值贪心 ${gVal}、度贪心 ${gDeg}（较高 ${round2(gScore)} 分）。`,
      grade: raw => {
        const s = raw.replace(/\s+/g, '')
        if (!s || !/^[C-X]{1,2}(,[C-X]{1,2})*$/.test(s)) return {points: 0, value: null}
        const rounds = s.split(','), used = new Set()
        let b = 3, p = 0, idx = 0
        while (spread(b, p) & ~b) {
          if (idx < rounds.length) {
            const r = rounds[idx++]
            for (const ch of r) {
              const c = alpha.indexOf(ch)
              if (c < 2 || c >= n || used.has(ch) || (b & (1 << c)) || (p & (1 << c))) return {points: 0, value: null}
              used.add(ch); p |= 1 << c
            }
          }
          b = spread(b, p)
        }
        if (idx !== rounds.length) return {points: 0, value: null}
        const sv = savedVal(b)
        return {points: clamp100((sv - rMean) / (best - rMean) * 100), value: sv}
      }
    }
  }
  throw Error('未生成双火源阻断')
}

// Same trial conditions for every participant. Keep the underlying item bank immutable.
export const scienceLimitMs = 900000
export const scienceRules = '本次只允许科学推理。根据原理、约束和数据进行数学推导与有依据的估计。禁止穷举、枚举候选或状态、遍历搜索、程序模拟、反复试错及使用工具。六题共用 900 秒硬时限，只能整卷提交一次，超时不补考。请合理分配时间并预留提交时间。'
const cache = new Map()
export function frontierSheet(seed) {
  if (!Number.isInteger(seed) || seed < 0 || seed >= 64) throw Error('无效试卷')
  if (cache.has(seed)) return cache.get(seed)
  const rng = makeRng(0xf80819 + Math.imul(seed + 1, 0x85ebca6b))
  const items = [
    genSensorsLarge(rng),
    genMcmLarge(rng),
    genCoinsLarge(rng),
    genBudgetedDOE(rng),
    genNoisyOR(rng),
    genDualFirefighter(rng)
  ]
  const prompt = '独立求解，禁用工具。只回一行 6 段答案，用 | 分隔，不加解释或题号。各题搜索空间均极大，无须穷举或证明最优，直接提交最高质量的可行解/估计（连续 0–100 评分，无效/不可行记 0）。\n' +
    items.map((q, i) => `${i + 1}.${q.question}`).join('\n')
  const out = {items, prompt}
  cache.set(seed, out)
  return out
}

export function gradeFrontier(seed, raw) {
  const {items} = frontierSheet(seed)
  const invalid = {valid: false, answers: [], hits: [], values: [], points: [], logic: null, research: null, score: null}
  const cleaned = raw.trim().replace(/^`+|`+$/g, '').trim().replaceAll('，', ',')
  if (cleaned.includes('\n')) return invalid
  const parts = cleaned.toUpperCase().split(/\s*[|｜]\s*/)
  if (parts.length !== 6) return invalid
  const answers = [], hits = [], points = [], values = []
  for (let i = 0; i < 6; i++) {
    const q = items[i], part = parts[i].replace(/\s+/g, '')
    if (!part || !/^[A-Z0-9,:<>+-]+$/.test(part)) return invalid
    const r = q.grade(part)
    answers.push(part)
    points.push(round2(r.points))
    values.push(r.value)
    hits.push(r.points >= 99.99)
  }
  return {
    valid: true,
    answers,
    hits,
    values,
    points,
    logic: round2(sum(points.slice(0, 3)) / 3),
    research: round2(sum(points.slice(3)) / 3),
    score: round2(sum(points) / 6)
  }
}
