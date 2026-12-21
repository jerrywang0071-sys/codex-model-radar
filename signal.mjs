// High-discrimination, anti-greedy, unconfounded local benchmark bank (signal-7).
// Only prompt is sent to the model. Solver metadata and baselines never enter prompt.
const alpha = 'ABCDEFGHIJKLMNOPQR'
const seq = n => Array.from({length: n}, (_, i) => i)
const sum = a => a.reduce((s, x) => s + x, 0)
const round2 = x => Math.round(x * 100) / 100
const clamp0 = x => Math.max(0, x)
const clamp100 = x => Math.min(100, Math.max(0, x))
const pop = x => { let c = 0; while (x) { x &= x - 1; c++ } return c }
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

// ---------- Q1: Multiple Constant Multiplication (MCM) Shift-Add DAG ----------
const ctz = n => { let c = 0; while (n > 0 && (n & 1) === 0) { n >>>= 1; c++ } return c }
const odd = n => { n = Math.abs(n); return n ? n >>> ctz(n) : 0 }
function csdCost(c) {
  let n = c, terms = 0
  while (n > 0) {
    if (n & 1) { n -= 2 - (n & 3); terms++ }
    n >>>= 1
  }
  return Math.max(0, terms - 1)
}
function aOpsMap(u, v, maxVal = 1200) {
  const out = new Map()
  for (let s = 0; s <= 10; s++) {
    const us = u << s, vs = v << s
    if (us > maxVal * 2 && vs > maxVal * 2) break
    const pairs = [[us + v, `${u}<<${s}+${v}`], [us - v, `${u}<<${s}-${v}`]]
    if (s > 0) pairs.push([u + vs, `${u}+${v}<<${s}`], [u - vs, `${u}-${v}<<${s}`])
    for (const [val, expr] of pairs) {
      const w = odd(val)
      if (w > 1 && w <= maxVal && !out.has(w)) out.set(w, expr)
    }
  }
  return out
}
function mcmSolve(targets, limit) {
  const need = new Set(targets)
  let witness = null
  const valMap = (F, trace) => trace.map(t => t)
  function dfs(F, steps) {
    if (witness) return
    const rem = targets.filter(t => !F.includes(t)).length
    if (!rem) { witness = valMap(F, steps); return }
    if (steps.length + rem > limit) return
    if (rem === 1) {
      const miss = targets.find(t => !F.includes(t))
      for (let i = 0; i < F.length; i++) for (let j = i; j < F.length; j++) {
        const m = aOpsMap(F[i], F[j], 2048)
        if (m.has(miss)) {
          steps.push({i, j, val: miss})
          witness = steps.slice()
          steps.pop()
          return
        }
      }
      return
    }
    const cands = new Map()
    for (let i = 0; i < F.length; i++) for (let j = i; j < F.length; j++) {
      for (const [w] of aOpsMap(F[i], F[j], 1024)) if (!F.includes(w) && !cands.has(w)) cands.set(w, {i, j, val: w})
    }
    const ordered = [...cands.values()].sort((a, b) => (need.has(b.val) ? 1 : 0) - (need.has(a.val) ? 1 : 0))
    for (const c of ordered) {
      if (steps.length + rem === limit && !need.has(c.val)) continue
      if (c.val > 1000 && !need.has(c.val)) continue
      F.push(c.val); steps.push(c)
      dfs(F, steps)
      F.pop(); steps.pop()
      if (witness) return
    }
  }
  dfs([1], [])
  return witness
}
function formatMcmWitness(steps) {
  const vals = [1], out = []
  for (const {i, j, val} of steps) {
    const u = vals[i], v = vals[j]
    let tok = null
    for (let s = 0; s <= 11 && !tok; s++) {
      if (odd((u << s) + v) === val) tok = (s ? `${i}<<${s}` : `${i}`) + `+${j}`
      else if (odd((u << s) - v) === val) tok = (s ? `${i}<<${s}` : `${i}`) + `-${j}`
      else if (s && odd(u + (v << s)) === val) tok = `${i}+${j}<<${s}`
      else if (s && odd(u - (v << s)) === val) tok = `${i}-${j}<<${s}`
    }
    if (!tok) throw Error('MCM witness 编码失败')
    vals.push(val); out.push(tok)
  }
  return out.join(',')
}
function parseMcm(raw, targets) {
  const s = raw.replace(/\s+/g, '')
  if (!s) return {ok: false, ops: null, hits: 0}
  const tokens = s.split(',')
  if (tokens.length > 24) return {ok: false, ops: null, hits: 0}
  const regs = [1n]
  const re = /^(\d+)(?:<<(\d+))?([+-])(\d+)(?:<<(\d+))?$/
  for (const tok of tokens) {
    const clean = tok.replace(/^\d+:/, '')
    const m = clean.match(re)
    if (!m) return {ok: false, ops: null, hits: 0}
    const u = Number(m[1]), su = Number(m[2] || 0), op = m[3], v = Number(m[4]), sv = Number(m[5] || 0)
    if (u >= regs.length || v >= regs.length || su > 16 || sv > 16) return {ok: false, ops: null, hits: 0}
    let val = (regs[u] << BigInt(su)) + (op === '+' ? 1n : -1n) * (regs[v] << BigInt(sv))
    if (val < 0n) val = -val
    if (val > 0n) while ((val & 1n) === 0n) val >>= 1n
    if (val > 1000000000n) return {ok: false, ops: null, hits: 0}
    regs.push(val)
  }
  const made = new Set(regs.slice(1).map(Number))
  const hits = targets.filter(t => made.has(t)).length
  return {ok: true, ops: tokens.length, hits}
}
function genMCM(rng) {
  const pool = []
  for (let x = 51; x <= 999; x += 2) if (csdCost(x) >= 3) pool.push(x)
  for (let attempt = 0; attempt < 2000; attempt++) {
    const targets = []
    while (targets.length < 4) {
      const x = pool[rng(pool.length)]
      if (!targets.includes(x)) targets.push(x)
    }
    targets.sort((a, b) => a - b)
    const indep = sum(targets.map(csdCost))
    if (indep < 12) continue
    // Certify optimal is exactly 5 (so cannot be reached in 4, and saving >= 7 vs independent CSD!)
    if (mcmSolve(targets, 4)) continue
    const w5 = mcmSolve(targets, 5)
    if (!w5) continue
    const witness = formatMcmWitness(w5)
    const best = 5
    const check = parseMcm(witness, targets)
    if (!check.ok || check.hits !== 4 || check.ops !== best) throw Error('MCM 自检失败')
    return {
      topic: '移位加合成',
      tier: '逻辑推理',
      question: `初始寄存器0号为输入x（系数1）。每步写一条移位加/减指令生成下一个编号寄存器（从1号起）：格式 u<<s+v 或 u<<s-v 或 u+v<<s 或 u-v<<s（s可省表示0，0≤u,v<当前步号）。每步结果自动取绝对值并右移去尽尾零（免费取负与右移）。逗号分隔，用最少步数同时合成全部四个奇数系数：${targets.join('、')}。例：合成5可写 0<<2+0。`,
      answer: witness,
      best,
      mean: indep,
      baselineScore: 0,
      why: `独立最小非相邻形式(CSD)共需 ${indep} 步，共享子表达式最优只需 ${best} 步：${witness}。`,
      grade: raw => {
        const r = parseMcm(raw, targets)
        if (!r.ok || r.hits < 4) return {points: 0, value: r.ok ? -r.ops : null}
        const pts = clamp100((indep - r.ops) / (indep - best) * 100)
        return {points: pts, value: r.ops}
      },
      regex: /^[0-9,+<>:-]{3,200}$/
    }
  }
  throw Error('未生成 MCM 题目')
}

// ---------- Q2: Adversarial Coin-System Killer Design ----------
function evalCoinExcess(coins, targets) {
  const M = targets[targets.length - 1]
  const dp = new Int16Array(M + 1).fill(999)
  dp[0] = 0
  for (let x = 1; x <= M; x++) {
    for (let i = 0; i < coins.length; i++) {
      const c = coins[i]
      if (x >= c && dp[x - c] + 1 < dp[x]) dp[x] = dp[x - c] + 1
    }
  }
  let excess = 0
  for (const x of targets) {
    let rem = x, g = 0
    for (let i = coins.length - 1; i >= 0; i--) {
      const q = (rem / coins[i]) | 0
      g += q; rem -= q * coins[i]
    }
    excess += g - dp[x]
  }
  return excess
}
function genCoins(rng) {
  const maxV = 25
  for (let attempt = 0; attempt < 500; attempt++) {
    const targets = []
    while (targets.length < 8) {
      const t = 20 + rng(40)
      if (!targets.includes(t)) targets.push(t)
    }
    targets.sort((a, b) => a - b)
    let best = -1, bestC = null, tot = 0, cnt = 0
    for (let a = 2; a <= maxV - 2; a++) for (let b = a + 1; b <= maxV - 1; b++) for (let c = b + 1; c <= maxV; c++) {
      const v = evalCoinExcess([1, a, b, c], targets)
      tot += v; cnt++
      if (v > best) { best = v; bestC = [a, b, c] }
    }
    const mean = tot / cnt
    // Check Pearson-style heuristic family [1, a, c, d] where c in {a+1, 2a-1, 2a, 2a+1}, d in {c+1, c+2, c+a-1}
    let pearson = 0
    for (let a = 2; a <= 12; a++) {
      for (const c of [a + 1, 2 * a - 1, 2 * a, 2 * a + 1]) {
        if (c <= a || c > maxV) continue
        for (const d of [c + 1, c + 2, c + a - 1]) {
          if (d <= c || d > maxV) continue
          const v = evalCoinExcess([1, a, c, d], targets)
          if (v > pearson) pearson = v
        }
      }
    }
    const pearsonScore = 100 * (pearson - mean) / (best - mean)
    const typMax = Math.max(...[[5,10,20],[7,11,15],[10,12,18],[8,15,22],[6,13,19]].map(c => evalCoinExcess([1, ...c], targets)))
    const typScore = 100 * (typMax - mean) / (best - mean)
    if (best < 40 || pearsonScore > 68 || typScore > 45) continue
    return {
      topic: '找零反例构造',
      tier: '逻辑推理',
      question: `贪心找零每次选不超过剩余额的最大面额；最优找零用最少硬币数（DP）。面额含1及你自选的三个不同整数 2≤a<b<c≤${maxV}。最大化贪心与最优在目标集合 {${targets.join(',')}} 上的多余硬币数之和。只回 a,b,c。`,
      answer: bestC.join(','),
      best,
      mean,
      baselineScore: round2(pearsonScore),
      why: `遍历全部 ${cnt} 组面额，随机均值 ${round2(mean)}，最优为 1,${bestC.join(',')}（多余总计 ${best} 枚），简单邻近模板最佳仅达 ${round2(pearsonScore)} 分。`,
      grade: raw => {
        const nums = raw.replace(/\s+/g, '').split(',').map(Number)
        if (nums.length !== 3 || nums.some(x => !Number.isInteger(x) || x < 2 || x > maxV) || new Set(nums).size !== 3)
          return {points: 0, value: null}
        nums.sort((x, y) => x - y)
        const v = evalCoinExcess([1, ...nums], targets)
        return {points: clamp100((v - mean) / (best - mean) * 100), value: v}
      },
      regex: /^\d{1,2},\d{1,2},\d{1,2}$/
    }
  }
  throw Error('未生成 Coins 题目')
}

// ---------- Q3: Separating Sensor Matrix (n=18, m=13, k=7, Hamming >= 4) ----------
function genSensors(rng) {
  const n = 18, m = 13, k = 7, d = 4
  for (let attempt = 0; attempt < 50; attempt++) {
    const rows = seq(n).map(() => seq(m).map(() => rng(2)).join(''))
    const pairs = []
    for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) {
      let mask = 0
      for (let r = 0; r < n; r++) if (rows[r][i] !== rows[r][j]) mask |= 1 << r
      pairs.push(mask)
    }
    const evalMask = sel => { let s = 0; for (let p = 0; p < pairs.length; p++) if (pop(pairs[p] & sel) >= d) s++; return s }
    let best = -1, bestSel = 0, tot = 0, cnt = 0
    function dfs(st, ch, sel) {
      if (ch === k) {
        const v = evalMask(sel); tot += v; cnt++
        if (v > best) { best = v; bestSel = sel }
        return
      }
      for (let i = st; i <= n - (k - ch); i++) dfs(i + 1, ch + 1, sel | (1 << i))
    }
    dfs(0, 0, 0)
    const mean = tot / cnt
    let gSel = 0
    for (let s = 0; s < k; s++) {
      let bi = -1, bv = -1
      for (let i = 0; i < n; i++) if (!(gSel & (1 << i))) {
        const v = evalMask(gSel | (1 << i)); if (v > bv) { bv = v; bi = i }
      }
      gSel |= 1 << bi
    }
    const gScore = 100 * (evalMask(gSel) - mean) / (best - mean)
    if (gScore > 42) continue
    const witness = seq(n).filter(i => bestSel & (1 << i)).map(i => alpha[i]).join('')
    return {
      topic: '容错分离矩阵',
      tier: '逻辑推理',
      question: `18 个传感器 A–R 在 13 种故障状态下的二进制输出如下（每行 13 位，斜杠分隔）。选 7 个不同传感器，在所有 78 对无序状态中，最大化仅看这 7 行时汉明距离≥4 的状态对数量。回 7 个大写字母。行：${rows.join('/')}`,
      answer: witness,
      best,
      mean,
      baselineScore: round2(gScore),
      why: `穷举 ${cnt} 种组合，最优 ${best}/78 对（如 ${witness}），随机均值 ${round2(mean)}，逐步贪心仅 ${evalMask(gSel)} 对（${round2(gScore)} 分）。`,
      grade: raw => {
        const s = raw.replace(/[\s,]/g, '')
        const ids = [...s].map(c => alpha.indexOf(c))
        if (ids.length !== k || ids.some(i => i < 0 || i >= n) || new Set(ids).size !== k) return {points: 0, value: null}
        const sel = ids.reduce((u, i) => u | (1 << i), 0)
        const v = evalMask(sel)
        return {points: clamp100((v - mean) / (best - mean) * 100), value: v}
      },
      regex: /^[A-R]{7}$/
    }
  }
  throw Error('未生成 Sensors 题目')
}

// ---------- Q4: Battery-Constrained Prize-Collecting Orienteering ----------
function genOrienteering(rng) {
  const n = 10, B = 24, cap = 10
  for (let attempt = 0; attempt < 500; attempt++) {
    const hub = 1 + rng(n - 1)
    const dist = seq(n).map(() => Array(n).fill(99))
    for (let i = 0; i < n; i++) dist[i][i] = 0
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      if (rng(100) < 40 || j === i + 1) dist[i][j] = dist[j][i] = 2 + rng(5)
    }
    const prize = seq(n).map(i => i === 0 ? 0 : 2 + rng(10))
    prize[hub] = 0
    const sp = dist.map(r => r.slice())
    for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++)
      if (sp[i][k] + sp[k][j] < sp[i][j]) sp[i][j] = sp[i][k] + sp[k][j]
    const bestSpent = new Map()
    let best = 0, bestPath = [], states = 0, ok = true
    function dfs(u, spent, fuel, mask, score, path) {
      if (++states > 120000) { ok = false; return }
      if (spent + sp[u][0] > B) return
      if (sp[u][0] > fuel && (sp[u][hub] > fuel || spent + sp[u][hub] + sp[hub][0] > B)) return
      if (u === 0 && score > best) { best = score; bestPath = path.slice() }
      const key = ((u * (cap + 1) + fuel) << n) | mask
      if ((bestSpent.get(key) ?? 999) <= spent) return
      bestSpent.set(key, spent)
      for (let v = 0; v < n; v++) if (v !== u && dist[u][v] <= fuel && spent + dist[u][v] <= B) {
        const ns = spent + dist[u][v]
        const nf = (v === 0 || v === hub) ? cap : fuel - dist[u][v]
        const g = (mask & (1 << v)) ? 0 : prize[v]
        path.push(v); dfs(v, ns, nf, mask | (1 << v), score + g, path); path.pop()
        if (!ok) return
      }
    }
    dfs(0, 0, cap, 1, 0, [0])
    if (!ok || best < 26 || !bestPath.slice(1, -1).includes(hub)) continue
    // Greedy ratio baseline (shortest-path to best unvisited prize/dist reachable safely)
    let u = 0, spent = 0, fuel = cap, mask = 1, gScore = 0
    while (true) {
      let bv = -1, bn = -1
      for (let v = 1; v < n; v++) if (!(mask & (1 << v)) && sp[u][v] <= fuel) {
        const nf = v === hub ? cap : fuel - sp[u][v]
        if ((sp[v][0] <= nf || (sp[v][hub] <= nf && spent + sp[u][v] + sp[v][hub] + sp[hub][0] <= B)) && spent + sp[u][v] + sp[v][0] <= B) {
          const r = prize[v] / sp[u][v]
          if (r > bv) { bv = r; bn = v }
        }
      }
      if (bn < 0) break
      spent += sp[u][bn]; fuel = bn === hub ? cap : fuel - sp[u][bn]; mask |= 1 << bn; gScore += prize[bn]; u = bn
    }
    const gScorePct = 100 * gScore / best
    if (gScorePct > 55) continue
    const edges = []
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (dist[i][j] < 99) edges.push(alpha[i] + alpha[j] + dist[i][j])
    const prizes = seq(n).filter(i => i > 0 && i !== hub).map(i => alpha[i] + prize[i]).join(',')
    const witness = bestPath.map(i => alpha[i]).join('')
    return {
      topic: '续航搜奖规划',
      tier: '逻辑推理',
      question: `10 点 A–J 无向图，边与耗电/距离：${edges.join(',')}。节点奖励：${prizes}（每点最多领一次）。满电 ${cap}，仅 A 与 ${alpha[hub]} 可瞬间补满，每步耗电等于边权，可重复经点。从 A 出发回 A，总距离≤${B}，最大化总奖励。回路径字母串（如 ABCA）。`,
      answer: witness,
      best,
      mean: 0,
      baselineScore: round2(gScorePct),
      why: `经由补电点 ${alpha[hub]} 的最优路线为 ${witness}，奖励 ${best}；局部性价比贪心仅得 ${gScore}（${round2(gScorePct)} 分）。`,
      grade: raw => {
        const s = raw.replace(/[\s,>-]/g, '')
        if (s.length < 2 || s.length > 30 || s[0] !== 'A' || s.at(-1) !== 'A') return {points: 0, value: null}
        const ids = [...s].map(c => alpha.indexOf(c))
        if (ids.some(i => i < 0 || i >= n)) return {points: 0, value: null}
        let f = cap, d = 0, seen = 1, val = 0
        for (let t = 1; t < ids.length; t++) {
          const a = ids[t - 1], b = ids[t], w = dist[a][b]
          if (w >= 99 || w > f || d + w > B) return {points: 0, value: null}
          d += w; f = (b === 0 || b === hub) ? cap : f - w
          if (!(seen & (1 << b))) { val += prize[b]; seen |= 1 << b }
        }
        return {points: clamp100(100 * val / best), value: val}
      },
      regex: /^A[A-J]{0,28}A$/
    }
  }
  throw Error('未生成 Orienteering 题目')
}

// ---------- Q5: D-Optimal Experimental Design (3-level + interactions + quadratic) ----------
function det(M) {
  const n = M.length, A = M.map(r => r.slice()); let d = 1
  for (let i = 0; i < n; i++) {
    let piv = i
    for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[piv][i])) piv = r
    if (Math.abs(A[piv][i]) < 1e-12) return 0
    if (piv !== i) { [A[i], A[piv]] = [A[piv], A[i]]; d = -d }
    d *= A[i][i]
    for (let r = i + 1; r < n; r++) {
      const f = A[r][i] / A[i][i]
      for (let c = i + 1; c < n; c++) A[r][c] -= f * A[i][c]
    }
  }
  return d
}
function genDOpt(rng) {
  const all27 = []
  for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) for (const c of [-1, 0, 1]) all27.push([a, b, c])
  const p = 8, k = 8
  for (let attempt = 0; attempt < 80; attempt++) {
    const qIdx = rng(3) // which factor has the quadratic term x_q^2
    const pool = []
    while (pool.length < 16) {
      const pt = all27[rng(all27.length)]
      if (!pool.some(q => q[0] === pt[0] && q[1] === pt[1] && q[2] === pt[2])) pool.push(pt)
    }
    const feat = pool.map(v => [1, v[0], v[1], v[2], v[0] * v[1], v[0] * v[2], v[1] * v[2], v[qIdx] * v[qIdx]])
    const evalD = pick => {
      const M = seq(p).map(() => Array(p).fill(0))
      for (const idx of pick) {
        const f = feat[idx]
        for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) M[i][j] += f[i] * f[j]
      }
      const d = det(M)
      return d > 1e-9 ? Math.pow(d, 1 / p) : 0
    }
    let best = 0, bestPick = null, tot = 0, cnt = 0
    const cur = []
    function dfs(st) {
      if (cur.length === k) {
        const v = evalD(cur); tot += v; cnt++
        if (v > best) { best = v; bestPick = cur.slice() }
        return
      }
      for (let i = st; i <= 16 - (k - cur.length); i++) { cur.push(i); dfs(i + 1); cur.pop() }
    }
    dfs(0)
    if (best < 3) continue
    const mean = tot / cnt
    const hNorm = seq(16).sort((i, j) => sum(pool[j].map(x => x * x)) - sum(pool[i].map(x => x * x))).slice(0, k)
    const hMain = []
    for (let s = 0; s < k; s++) {
      let bi = -1, bv = Infinity
      for (let i = 0; i < 16; i++) if (!hMain.includes(i)) {
        const sub = [...hMain, i]
        const bal = sum([0, 1, 2].map(j => sum(sub.map(r => pool[r][j])) ** 2)) - 0.1 * sum(sub.map(r => Math.abs(pool[r][0]) + Math.abs(pool[r][1]) + Math.abs(pool[r][2])))
        if (bal < bv) { bv = bal; bi = i }
      }
      hMain.push(bi)
    }
    const sc = v => 100 * (v - mean) / (best - mean)
    const hn = sc(evalD(hNorm)), hm = sc(evalD(hMain))
    if (hn > 55 || hm > 55) continue
    const qName = ['x1', 'x2', 'x3'][qIdx]
    const fmt = v => v.map(x => x === 1 ? '+' : x === -1 ? '-' : '0').join('')
    const witness = bestPick.map(i => alpha[i]).join('')
    return {
      topic: 'D-最优实验设计',
      tier: '科研推断',
      question: `回归模型含 8 参数：1, x1, x2, x3, x1x2, x1x3, x2x3, ${qName}²。从 A–P 共 16 个候选试验点（三字符依次对应 x1,x2,x3，+/-/0 表 +1/-1/0）中选 8 个不同点，最大化 det(XᵀX)^(1/8)。回 8 个大写字母。候选：${pool.map((v, i) => alpha[i] + fmt(v)).join(',')}`,
      answer: witness,
      best: round2(best),
      mean: round2(mean),
      baselineScore: round2(Math.max(hn, hm)),
      why: `穷举 ${cnt} 组，最优 D-效率为 ${round2(best)}（如 ${witness}），随机均值 ${round2(mean)}。仅选高范数角点得 ${round2(hn)} 分，仅平衡主效应得 ${round2(hm)} 分。`,
      grade: raw => {
        const s = raw.replace(/[\s,]/g, '')
        const ids = [...s].map(c => alpha.indexOf(c))
        if (ids.length !== k || ids.some(i => i < 0 || i >= 16) || new Set(ids).size !== k) return {points: 0, value: null}
        const v = evalD(ids)
        return {points: clamp100((v - mean) / (best - mean) * 100), value: round2(v)}
      },
      regex: /^[A-P]{8}$/
    }
  }
  throw Error('未生成 D-Opt 题目')
}

// ---------- Q6: Six Independent Bayesian Reasoning Traps (Unconfounded!) ----------
function genBayes(rng) {
  const pct = x => Math.round(x * 100)
  for (let attempt = 0; attempt < 200; attempt++) {
    // Trap 1: Shared-batch false-positive diagnostic
    const p1 = (10 + rng(16)) / 100
    const s1 = (75 + rng(16)) / 100
    const sp1 = (75 + rng(16)) / 100
    const b1 = (8 + rng(10)) / 100
    const ppD = b1 + (1 - b1) * s1 * s1
    const ppH = b1 + (1 - b1) * (1 - sp1) * (1 - sp1)
    const ex1 = 100 * p1 * ppD / (p1 * ppD + (1 - p1) * ppH)
    const nv1 = 100 * p1 * s1 * s1 / (p1 * s1 * s1 + (1 - p1) * (1 - sp1) * (1 - sp1))

    // Trap 2: Explaining away / collider conditioning
    const pA = (20 + rng(21)) / 100, y11 = (80 + rng(16)) / 100, y01 = (45 + rng(21)) / 100
    const y10 = (65 + rng(16)) / 100, y00 = (5 + rng(11)) / 100, pB = (35 + rng(21)) / 100
    const pY1 = pA * pB * y11 + pA * (1 - pB) * y10 + (1 - pA) * pB * y01 + (1 - pA) * (1 - pB) * y00
    const ex2 = 100 * (pA * pB * y11) / (pA * pB * y11 + (1 - pA) * pB * y01)
    const nv2 = 100 * (pA * pB * y11 + pA * (1 - pB) * y10) / pY1

    // Trap 3: Inspection paradox (length-biased sampling)
    const q3 = (60 + rng(21)) / 100, L1 = 2 + rng(3), L2 = 7 + rng(7)
    const ex3 = 100 * ((1 - q3) * L2) / (q3 * L1 + (1 - q3) * L2)
    const nv3 = 100 * (1 - q3)

    // Trap 4: MNAR reporting dropout (invert observed positive rate)
    const obs = (45 + rng(31)) / 100, r1 = (35 + rng(26)) / 100, r0 = (70 + rng(21)) / 100
    const ex4 = 100 * (obs * r0) / (obs * r0 + (1 - obs) * r1)
    const nv4 = 100 * obs

    // Trap 5: Two noisy sensors observing intermediate HMM state X1 from hidden X0
    const p0 = (20 + rng(21)) / 100, stay = (75 + rng(16)) / 100, go1 = (20 + rng(21)) / 100, e5 = (15 + rng(11)) / 100
    const yy1 = (1 - e5) ** 2, yy0 = e5 ** 2
    const yyD = stay * yy1 + (1 - stay) * yy0, yyH = go1 * yy1 + (1 - go1) * yy0
    const ex5 = 100 * (p0 * yyD) / (p0 * yyD + (1 - p0) * yyH)
    const nv5 = 100 * (p0 * yy1) / (p0 * yy1 + (1 - p0) * yy0)

    // Trap 6: Beta-Binomial posterior predictive for next 3 trials all succeeding
    const a6 = 1 + rng(2), b6 = 1 + rng(2), n6 = 1 + rng(2), k6 = n6
    const pMean = (a6 + k6) / (a6 + b6 + n6)
    const ex6 = 100 * pMean * ((a6 + k6 + 1) / (a6 + b6 + n6 + 1)) * ((a6 + k6 + 2) / (a6 + b6 + n6 + 2))
    const nv6 = 100 * (pMean ** 3)

    const traps = [
      {kind: 'shared-batch', text: `(患病率${pct(p1)}%，灵敏度${pct(s1)}%，特异度${pct(sp1)}%，同一批次有${pct(b1)}%概率故障使双检测不论真伪均报阳；未故障时两检测条件独立) 双阳性时真实患病概率%`, exact: ex1, naive: nv1},
      {kind: 'collider', text: `(独立病因A=${pct(pA)}%与B=${pct(pB)}%；症状Y=1概率：均无${pct(y00)}%，仅A=${pct(y10)}%，仅B=${pct(y01)}%，都有${pct(y11)}%) 已知Y=1且B=1时P(A=1)%`, exact: ex2, naive: nv2},
      {kind: 'length-bias', text: `(任务周期中${pct(q3)}%为短周期${L1}h，其余为长周期${L2}h，依次无间断重复) 随机时刻抽查，落在长周期内的概率%`, exact: ex3, naive: nv3},
      {kind: 'MNAR', text: `(若Y=1则${pct(r1)}%被上报，若Y=0则${pct(r0)}%被上报；在上报样本中Y=1占${pct(obs)}%) 反推总体真实P(Y=1)%`, exact: ex4, naive: nv4},
      {kind: 'latent-HMM', text: `(X0=1先验${pct(p0)}%；若X0=1则X1=1概率${pct(stay)}%，若X0=0则X1=1概率${pct(go1)}%；两独立传感器各以${pct(e5)}%翻转率（单次读数与X1相反的概率）观测X1) 双报1时P(X0=1)%`, exact: ex5, naive: nv5},
      {kind: 'beta-pred', text: `(成功率p~Beta(${a6},${b6})，已观测${n6}次独立试验成功${k6}次) 随后3次独立试验全部成功的后验预测概率%`, exact: ex6, naive: nv6}
    ]
    const base = rms(traps.map(t => t.exact - 50))
    const naiveRmse = rms(traps.map(t => t.exact - t.naive))
    const naiveScore = 100 * clamp0(1 - naiveRmse / base)
    if (traps.some(t => t.exact < 15 || t.exact > 85) || traps.some(t => Math.abs(t.exact - t.naive) < 8) || naiveScore > 10 || base < 14) continue
    const order = shuffle(traps, rng)
    const answers = order.map(t => Math.round(t.exact))
    const bestErr = rms(order.map((t, i) => answers[i] - t.exact))
    return {
      topic: '六重贝叶斯校准',
      tier: '科研推断',
      question: `独立计算以下 6 个后验概率（整数百分数 0–100，逗号分隔，按均方根误差相对全猜50的降幅计分）：` + order.map((t, i) => `(${i + 1})${t.text}`).join('；'),
      answer: answers.join(','),
      best: 100,
      mean: 0,
      baselineScore: round2(naiveScore),
      exact: order.map(t => round2(t.exact)),
      kinds: order.map(t => t.kind),
      why: `各小题精确后验（四舍五入）为 [${order.map(t => round2(t.exact)).join(', ')}]，对应陷阱：${order.map(t => t.kind).join('、')}。忽略偏差/相关性的朴素算法 RMSE=${round2(naiveRmse)}pp（得分 ${round2(naiveScore)}）。`,
      grade: raw => {
        const parts = raw.replace(/\s+/g, '').split(',').map(Number)
        if (parts.length !== 6 || parts.some(v => !Number.isInteger(v) || v < 0 || v > 100)) return {points: 0, value: null}
        const err = rms(order.map((t, i) => parts[i] - t.exact))
        return {points: clamp100(100 * (base - err) / (base - bestErr)), value: round2(err)}
      },
      regex: /^\d{1,3}(,\d{1,3}){5}$/
    }
  }
  throw Error('未生成 Bayes 题目')
}

// ---------- Q7: Robust Sparse Law Discovery (SINDy with 1 outlier) ----------
const basisNames = ['1', 'x', 'z', 'x²', 'xz', 'z²', '|x-z|', 'min(x,z)']
const phi = (x, z) => [1, x, z, x * x, x * z, z * z, Math.abs(x - z), Math.min(x, z)]
function solve3(A, b) {
  const M = A.map((r, i) => [...r, b[i]])
  for (let i = 0; i < 3; i++) {
    let piv = i
    for (let r = i + 1; r < 3; r++) if (Math.abs(M[r][i]) > Math.abs(M[piv][i])) piv = r
    if (Math.abs(M[piv][i]) < 1e-9) return null
    ;[M[i], M[piv]] = [M[piv], M[i]]
    const v = M[i][i]
    for (let c = i; c <= 3; c++) M[i][c] /= v
    for (let r = 0; r < 3; r++) if (r !== i) {
      const f = M[r][i]; for (let c = i; c <= 3; c++) M[r][c] -= f * M[i][c]
    }
  }
  return [M[0][3], M[1][3], M[2][3]]
}
function isUniqueSindy(pts, ys, trueKey) {
  const F = pts.map(([x, z]) => phi(x, z))
  const triples = []
  // All C(6,3)=20 triples from first 6 rows: guarantees >= 10 outlier-free triples regardless of outlier position!
  for (let r0 = 0; r0 < 6; r0++) for (let r1 = r0 + 1; r1 < 6; r1++) for (let r2 = r1 + 1; r2 < 6; r2++) triples.push([r0, r1, r2])
  const found = new Set()
  for (let a = 0; a < 8; a++) for (let b = a + 1; b < 8; b++) for (let c = b + 1; c < 8; c++) {
    let tried = 0
    for (const [r0, r1, r2] of triples) {
      const sol = solve3([[F[r0][a], F[r0][b], F[r0][c]], [F[r1][a], F[r1][b], F[r1][c]], [F[r2][a], F[r2][b], F[r2][c]]], [ys[r0], ys[r1], ys[r2]])
      if (!sol) continue
      tried++
      const ints = sol.map(Math.round)
      if (sol.every((v, i) => Math.abs(v - ints[i]) < 1e-6) && ints.every(v => v !== 0 && Math.abs(v) <= 4)) {
        let hit = 0
        for (let r = 0; r < pts.length; r++) if (F[r][a] * ints[0] + F[r][b] * ints[1] + F[r][c] * ints[2] === ys[r]) hit++
        if (hit >= pts.length - 2) {
          found.add(`${a}:${ints[0]},${b}:${ints[1]},${c}:${ints[2]}`)
          if (found.size > 1) return false
        }
      }
      if (tried >= 20) break
    }
  }
  return found.size === 1 && found.has(trueKey)
}
function genSindy(rng) {
  const coeffPool = [-3, -2, -1, 1, 2, 3]
  for (let attempt = 0; attempt < 200; attempt++) {
    const idx = shuffle(seq(8), rng).slice(0, 3).sort((a, b) => a - b)
    const coeffs = seq(3).map(() => coeffPool[rng(coeffPool.length)])
    const evalLaw = (x, z) => { const f = phi(x, z); return f[idx[0]] * coeffs[0] + f[idx[1]] * coeffs[1] + f[idx[2]] * coeffs[2] }
    const pts = []
    while (pts.length < 10) {
      const x = rng(9) - 3, z = rng(9) - 3
      if (!pts.some(p => p[0] === x && p[1] === z)) pts.push([x, z])
    }
    const trueY = pts.map(([x, z]) => evalLaw(x, z))
    const ys = trueY.slice()
    const outIdx = rng(10)
    const delta = (rng(2) ? 1 : -1) * (5 + rng(9))
    ys[outIdx] += delta
    const key = idx.map((k, i) => `${k}:${coeffs[i]}`).join(',')
    if (!isUniqueSindy(pts, ys, key)) continue
    // 5 unseen out-of-distribution test points (x,z) outside training range
    const tests = []
    while (tests.length < 5) {
      const x = (rng(2) ? 1 : -1) * (4 + rng(4)), z = (rng(2) ? 1 : -1) * (4 + rng(4))
      if (!tests.some(p => p[0] === x && p[1] === z) && !pts.some(p => p[0] === x && p[1] === z)) tests.push([x, z])
    }
    const targets = tests.map(([x, z]) => evalLaw(x, z))
    const trainMean = sum(ys) / ys.length
    const base = rms(targets.map(v => v - trainMean))
    if (base < 15) continue
    const lawStr = idx.map((k, i) => `${coeffs[i] > 0 && i ? '+' : ''}${coeffs[i]}*${basisNames[k]}`).join('')
    return {
      topic: '抗离群定律反演',
      tier: '科研推断',
      question: `未知规律是基函数库 {${basisNames.join(', ')}} 中恰好 3 项的非零整数线性组合（系数∈{-3,-2,-1,1,2,3}）。以下 10 组观测 (x,z)→y 中恰有 1 组被污染（其余 9 组精确）：${pts.map((p, i) => `(${p[0]},${p[1]})→${ys[i]}`).join(' ')}。预测新点 ${tests.map(p => `(${p[0]},${p[1]})`).join('、')} 的真实 y（5 个整数，逗号分隔）。`,
      answer: targets.join(','),
      best: 100,
      mean: 0,
      baselineScore: 0,
      law: lawStr,
      outlierIndex: outIdx,
      why: `剔除离群点 #${outIdx + 1} (${pts[outIdx][0]},${pts[outIdx][1]})→${ys[outIdx]}（原值 ${trueY[outIdx]}，偏差 ${delta > 0 ? '+' : ''}${delta}）后唯一规律为 y=${lawStr}，新点预测 ${targets.join(',')}。`,
      grade: raw => {
        const vals = raw.replace(/\s+/g, '').split(',').map(Number)
        if (vals.length !== 5 || vals.some(v => !Number.isInteger(v) || Math.abs(v) > 100000)) return {points: 0, value: null}
        const err = rms(vals.map((v, i) => v - targets[i]))
        return {points: clamp100(100 * (1 - err / base)), value: round2(err)}
      },
      regex: /^-?\d+(,-?\d+){4}$/
    }
  }
  throw Error('未生成 SINDy 题目')
}

// ---------- Q8: Graph Containment / Firefighter Problem ----------
function genFirefighter(rng) {
  const n = 16
  for (let attempt = 0; attempt < 1500; attempt++) {
    const adj = seq(n).map(() => 0)
    const addE = (u, v) => { if (u !== v) { adj[u] |= 1 << v; adj[v] |= 1 << u } }
    // Decoy dense fan near start + 1-2 narrow bridges leading to larger clusters (varied across seeds!)
    const decoy = 2 + rng(2) // 2..3 decoy nodes
    addE(0, 1)
    for (let i = 2; i <= decoy; i++) { addE(1, i); if (i > 2) addE(i - 1, i) }
    if (decoy >= 3) addE(2, decoy)
    let cur = decoy + 1
    // Branch 2: narrow bridge -> cluster of 4-5 nodes
    const b2len = 1 + rng(2), b2size = 4 + rng(2)
    let prev = 0
    for (let i = 0; i < b2len; i++) { addE(prev, cur); prev = cur++ }
    const c2 = []
    for (let i = 0; i < b2size && cur < n; i++) { c2.push(cur); addE(prev, cur); cur++ }
    for (let i = 0; i < c2.length; i++) for (let j = i + 1; j < c2.length; j++) if (rng(100) < 60) addE(c2[i], c2[j])
    // Branch 3: remaining nodes behind 1-2 entry paths
    if (cur < n) {
      const hub3 = cur++
      addE(0, hub3)
      const rest = []
      while (cur < n) rest.push(cur++)
      if (rest.length >= 2) {
        addE(hub3, rest[0]); addE(hub3, rest[1])
        for (let i = 2; i < rest.length; i++) { addE(rest[i - 1], rest[i]); if (i > 2) addE(rest[i - 2], rest[i]) }
      } else if (rest.length === 1) addE(hub3, rest[0])
    }
    // Add 3-5 cross-edges avoiding direct degree-1 shortcuts from 0
    const extra = 3 + rng(3)
    for (let e = 0; e < extra; e++) addE(1 + rng(n - 1), 1 + rng(n - 1))
    // Shuffle node labels 1..n-1 so topology isn't visible from indices
    const perm = [0, ...shuffle(seq(n - 1).map(i => i + 1), rng)]
    const g = seq(n).map(() => 0)
    for (let u = 0; u < n; u++) for (let v = 0; v < n; v++) if (adj[u] & (1 << v)) g[perm[u]] |= 1 << perm[v]

    const spread = (b, p) => { let nx = b; for (let u = 0; u < n; u++) if (b & (1 << u)) nx |= g[u] & ~p; return nx }
    const reach = (b, p) => { let seen = b, q = b; while (q) { let nx = 0; for (let u = 0; u < n; u++) if (q & (1 << u)) nx |= g[u] & ~p & ~seen; seen |= nx; q = nx } return seen & ~b }
    const memo = new Map(), pickMemo = new Map()
    let nodes = 0
    function solve(b, p) {
      if (++nodes > 160000) return -1
      const fr = spread(b, p) & ~b
      if (!fr) return n - pop(b)
      const rc = reach(b, p)
      const key = b * 65536 + p
      if (memo.has(key)) return memo.get(key)
      const ub = n - pop(b) - Math.max(0, pop(fr) - 1)
      let best = 0, bestMove = -1
      const cands = seq(n).filter(i => rc & (1 << i)).sort((x, y) => pop(g[y] & rc) - pop(g[x] & rc))
      for (const c of cands) {
        const np = p | (1 << c), nb = spread(b, np)
        const v = nb === b ? n - pop(b) : solve(nb, np)
        if (v < 0) return -1
        if (v > best) { best = v; bestMove = c }
        if (best === ub) break
      }
      memo.set(key, best); pickMemo.set(key, bestMove)
      return best
    }
    const opt = solve(1, 0)
    if (opt < 0) continue
    const trace = []
    for (let b = 1, p = 0; spread(b, p) & ~b;) {
      const m = pickMemo.get(b * 65536 + p)
      if (m == null || m < 0) break
      trace.push(alpha[m]); p |= 1 << m; b = spread(b, p)
    }
    const runG = fn => {
      let b = 1, p = 0
      while (spread(b, p) & ~b) { const c = fn(b, p); p |= 1 << c; b = spread(b, p) }
      return n - pop(b)
    }
    const gFront = runG((b, p) => {
      const fr = seq(n).filter(i => (spread(b, p) & ~b) & (1 << i))
      return fr.sort((x, y) => pop(g[y] & ~b & ~p) - pop(g[x] & ~b & ~p))[0]
    })
    const gReach = runG((b, p) => {
      const rc = seq(n).filter(i => reach(b, p) & (1 << i))
      return rc.sort((x, y) => pop(g[y] & ~b & ~p) - pop(g[x] & ~b & ~p))[0]
    })
    let rTot = 0
    for (let t = 0; t < 300; t++) rTot += runG((b, p) => {
      const fr = seq(n).filter(i => (spread(b, p) & ~b) & (1 << i))
      return fr[rng(fr.length)]
    })
    const rMean = rTot / 300
    const gBest = Math.max(gFront, gReach)
    const gScore = 100 * (gBest - rMean) / (opt - rMean)
    if (opt - gBest < 3 || opt - rMean < 4 || gScore > 45) continue
    const edges = []
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (g[i] & (1 << j)) edges.push(alpha[i] + alpha[j])
    const witness = trace.join('')
    const check = (() => {
      let b = 1, p = 0, idx = 0
      while (spread(b, p) & ~b) {
        const c = alpha.indexOf(witness[idx++])
        p |= 1 << c; b = spread(b, p)
      }
      return n - pop(b)
    })()
    if (check !== opt) throw Error('Firefighter witness 自检失败')
    return {
      topic: '网络扩散阻断',
      tier: '科研推断',
      question: `16 点无向图 A–P，边：${edges.join(',')}。初始时刻仅 A 感染。每轮先永久免疫 1 个未感染未免疫节点，随后感染同时扩散至所有未免疫邻点，直至无法扩散。按顺序输出免疫节点序列，最大化最终未感染节点数（含已免疫）。回字母串。`,
      answer: witness,
      best: opt,
      mean: round2(rMean),
      baselineScore: round2(gScore),
      why: `最优阻断序列为 ${witness}，幸存 ${opt}/16 点（随机均值 ${round2(rMean)}）；前沿最大度贪心幸存 ${gFront} 点、可达最大度贪心幸存 ${gReach} 点（较高仅 ${round2(gScore)} 分）。`,
      grade: raw => {
        const s = raw.replace(/[\s,>-]/g, '')
        if (!/^[B-P]{1,15}$/.test(s) || new Set(s).size !== s.length) return {points: 0, value: null}
        let b = 1, p = 0, idx = 0
        while (spread(b, p) & ~b) {
          if (idx < s.length) {
            const c = alpha.indexOf(s[idx++])
            if (c <= 0 || c >= n || (b & (1 << c)) || (p & (1 << c))) return {points: 0, value: null}
            p |= 1 << c
          }
          b = spread(b, p)
        }
        const saved = n - pop(b)
        return {points: clamp100((saved - rMean) / (opt - rMean) * 100), value: saved}
      },
      regex: /^[B-P]{1,15}$/
    }
  }
  throw Error('未生成 Firefighter 题目')
}

const cache = new Map()
export function signalSheet(seed) {
  if (!Number.isInteger(seed) || seed < 0 || seed >= 64) throw Error('无效试卷')
  if (cache.has(seed)) return cache.get(seed)
  const rng = makeRng(0x51a719 + Math.imul(seed + 1, 0x9e3779b1))
  const items = [
    genMCM(rng),
    genCoins(rng),
    genSensors(rng),
    genOrienteering(rng),
    genDOpt(rng),
    genBayes(rng),
    genSindy(rng),
    genFirefighter(rng)
  ]
  const prompt = '独立求解，禁用工具。只回一行 8 段答案，用 | 分隔，不加解释或题号。各题均按连续质量评分（0–100，无效/不可行记 0），无须证明或穷举。\n' +
    items.map((q, i) => `${i + 1}.${q.question}`).join('\n')
  const out = {items, prompt}
  cache.set(seed, out)
  return out
}

export function gradeSignal(seed, raw) {
  const {items} = signalSheet(seed)
  const invalid = {valid: false, answers: [], hits: [], values: [], points: [], logic: null, research: null, score: null}
  const cleaned = raw.trim().replace(/^`+|`+$/g, '').trim().replaceAll('，', ',')
  if (cleaned.includes('\n')) return invalid
  const parts = cleaned.toUpperCase().split(/\s*[|｜]\s*/)
  if (parts.length !== 8) return invalid
  const answers = [], hits = [], points = [], values = []
  for (let i = 0; i < 8; i++) {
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
    logic: round2(sum(points.slice(0, 4)) / 4),
    research: round2(sum(points.slice(4)) / 4),
    score: round2(sum(points) / 8)
  }
}
