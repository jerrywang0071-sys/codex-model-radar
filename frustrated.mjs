// Frustrated, dense, zero-cliff benchmark bank (frustrated-9).
// Built directly on the empirical winning DNA of frontier-8 Q1:
//   - 4 tasks (2 logic/code + 2 science/modeling, 50% / 50%)
//   - Every task has dense frustrated O(N^2) interactions & NO sparsity collapse
//   - Fixed-cardinality / unconstrained valid format -> ZERO feasibility cliffs
//   - Compact prompt (~1,500 chars) to keep max/ultra comfortably under 900s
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

// ---------- Q1: Separating Sensor Matrix (n=24, m=16, k=9, Hamming>=5) ----------
// Proven #1 discriminator in Round 10-16: mean=54.8, sd=15.2, 0/18 perfect!
function genSensors(rng) {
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
    let gSel = 0
    for (let s = 0; s < k; s++) {
      let bi = -1, bv = -1
      for (let i = 0; i < n; i++) if (!(gSel & (1 << i))) {
        const v = evalMask(gSel | (1 << i)); if (v > bv) { bv = v; bi = i }
      }
      gSel |= 1 << bi
    }
    const gVal = evalMask(gSel)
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
    let best = gVal, bestSel = gSel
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
    if (best - rMean < 12) continue
    const gScore = 100 * (gVal - rMean) / (best - rMean)
    if (gScore > 42) continue
    const witness = seq(n).filter(i => bestSel & (1 << i)).map(i => alpha[i]).join('')
    return {
      topic: '容错分离矩阵',
      tier: '逻辑推理',
      question: `24 个传感器 A–X 在 16 种状态下的输出（每行 16 位二进制，斜杠分隔）。选 9 个不同传感器，在 120 对无序状态中最大化仅看这 9 行时汉明距离≥5 的状态对数。回 9 个大写字母。行：${rows.join('/')}`,
      answer: witness,
      best,
      mean: round2(rMean),
      baselineScore: round2(Math.max(0, gScore)),
      why: `参考强解 ${witness}（${best}/120 对），随机均值 ${round2(rMean)}，逐步贪心仅 ${gVal} 对（${round2(gScore)} 分）。`,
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
  throw Error('未生成容错分离矩阵')
}

// ---------- Q2: Quadratic Assignment Problem (QAP, n=12, 12!=479M) ----------
function genQAP(rng) {
  const n = 12
  for (let attempt = 0; attempt < 40; attempt++) {
    const F = seq(n).map(() => Array(n).fill(0)), D = seq(n).map(() => Array(n).fill(0))
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      F[i][j] = F[j][i] = rng(10)
      D[i][j] = D[j][i] = 1 + rng(9)
    }
    const ev = p => {
      let s = 0
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) s += F[i][j] * D[p[i]][p[j]]
      return s
    }
    let rTot = 0
    for (let t = 0; t < 800; t++) rTot += ev(shuffle(seq(n), rng))
    const rMean = rTot / 800
    // Greedy flow/distance degree sort
    const fOrd = seq(n).sort((a, b) => sum(F[b]) - sum(F[a]))
    const dOrd = seq(n).sort((a, b) => sum(D[a]) - sum(D[b]))
    const gP = Array(n); fOrd.forEach((f, i) => gP[f] = dOrd[i])
    const gVal = ev(gP)
    const polish = p => {
      p = p.slice(); let cur = ev(p), imp = true
      while (imp) {
        imp = false; let bi = -1, bj = -1
        for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
          [p[i], p[j]] = [p[j], p[i]]; const v = ev(p); [p[i], p[j]] = [p[j], p[i]]
          if (v < cur) { cur = v; bi = i; bj = j; imp = true }
        }
        if (imp) [p[bi], p[bj]] = [p[bj], p[bi]]
      }
      return {p, val: cur}
    }
    let bestP = polish(gP), best = bestP.val
    for (let rep = 0; rep < 30; rep++) {
      let p = shuffle(seq(n), rng), cur = ev(p)
      for (let step = 0; step < 3000; step++) {
        const T = 35.0 * Math.pow(0.01, step / 3000)
        const i = rng(n), j = (i + 1 + rng(n - 1)) % n
        ;[p[i], p[j]] = [p[j], p[i]]; const nv = ev(p)
        if (nv <= cur || rng(10000) / 10000 < Math.exp((cur - nv) / T)) {
          cur = nv
          if (nv < best) { best = nv; bestP = {p: p.slice(), val: nv} }
        } else [p[i], p[j]] = [p[j], p[i]]
      }
      const pl = polish(p)
      if (pl.val < best) { best = pl.val; bestP = pl }
    }
    if (rMean - best < 180) continue
    const gScore = 100 * (rMean - gVal) / (rMean - best)
    if (gScore > 45) continue
    const witness = bestP.p.map(i => alpha[i]).join('')
    return {
      topic: '二次指派优化',
      tier: '逻辑推理',
      question: `12 个设施 0–11 分别指派到 12 个位置 A–L（双射）。最小化 Σ_{i<j} F[i,j]·D[p(i),p(j)]。两矩阵对称，按行列紧凑列出（每行 12 位数字，斜杠分隔）：F=${F.map(r => r.join('')).join('/')}；D=${D.map(r => r.join('')).join('/')}。按设施 0–11 顺序回 12 个不重复大写字母 A–L。`,
      answer: witness,
      best,
      mean: round2(rMean),
      baselineScore: round2(Math.max(0, gScore)),
      why: `参考强解 ${witness}（总代价 ${best}），随机均值 ${round2(rMean)}，流-距度排序仅 ${gVal}（${round2(gScore)} 分）。`,
      grade: raw => {
        const s = raw.replace(/[\s,]/g, '')
        const ids = [...s].map(c => alpha.indexOf(c))
        if (ids.length !== n || ids.some(i => i < 0 || i >= n) || new Set(ids).size !== n) return {points: 0, value: null}
        const v = ev(ids)
        return {points: clamp100((rMean - v) / (rMean - best) * 100), value: v}
      }
    }
  }
  throw Error('未生成 QAP 题目')
}

// ---------- Q3: Fixed-Cardinality 16-Param D-Optimal DOE (5 factors, 26 pick 16, NO budget cliff) ----------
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
function genDOE16(rng) {
  const n = 26, k = 16, p = 16
  for (let attempt = 0; attempt < 50; attempt++) {
    const pool = []
    while (pool.length < n) {
      const pt = seq(5).map(() => rng(3) - 1)
      if (!pool.some(q => q.every((v, i) => v === pt[i]))) pool.push(pt)
    }
    const feat = pool.map(v => {
      const out = [1, ...v]
      for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) out.push(v[i] * v[j])
      return out
    })
    const ev = ids => {
      const M = seq(p).map(() => Array(p).fill(0))
      for (const id of ids) { const f = feat[id]; for (let i = 0; i < p; i++) for (let j = 0; j < p; j++) M[i][j] += f[i] * f[j] }
      const d = det(M); return d > 1e-9 ? Math.pow(d, 1 / p) : 0
    }
    let rTot = 0, nz = 0
    for (let t = 0; t < 400; t++) {
      const ids = shuffle(seq(n), rng).slice(0, k)
      const v = ev(ids); rTot += v; if (v > 0) nz++
    }
    if (nz < 340) continue // ensure random choices are almost always non-singular (smooth landscape!)
    const rMean = rTot / 400
    const hNorm = seq(n).sort((a, b) => sum(pool[b].map(x => x * x)) - sum(pool[a].map(x => x * x))).slice(0, k)
    const hnVal = ev(hNorm)
    let best = hnVal, bestIds = hNorm.slice()
    for (let rep = 0; rep < 20; rep++) {
      const curA = shuffle(seq(n), rng).slice(0, k); let cur = ev(curA)
      for (let step = 0; step < 900; step++) {
        const T = 0.5 * Math.pow(0.02, step / 900)
        const idx = rng(k), old = curA[idx]
        let nv = rng(n); while (curA.includes(nv)) nv = rng(n)
        curA[idx] = nv; const sc = ev(curA)
        if (sc >= cur || (sc > 0 && rng(10000) / 10000 < Math.exp((sc - cur) / T))) {
          cur = sc; if (sc > best) { best = sc; bestIds = curA.slice() }
        } else curA[idx] = old
      }
    }
    if (best - rMean < 1.8) continue
    const hnScore = 100 * (hnVal - rMean) / (best - rMean)
    if (hnScore > 55) continue
    const fmt = v => v.map(x => x === 1 ? '+' : x === -1 ? '-' : '0').join('')
    const witness = bestIds.slice().sort((a, b) => a - b).map(i => alpha[i]).join('')
    return {
      topic: '固定基数D-最优',
      tier: '科研推断',
      question: `16 参数模型：1, x1..x5 及全部 10 个两两交互项 x_i·x_j。26 个候选点 A–Z（五字符表 x1..x5 的 +/-/0）。无预算限制，恰好选 16 个不同点最大化 det(XᵀX)^(1/16)（奇异记 0）。回 16 个大写字母。候选：${pool.map((v, i) => alpha[i] + fmt(v)).join(',')}`,
      answer: witness,
      best: round2(best),
      mean: round2(rMean),
      baselineScore: round2(Math.max(0, hnScore)),
      why: `参考强解 ${witness}（D-效率 ${round2(best)}），随机均值 ${round2(rMean)}（非奇异率 ${nz}/400），高范数角点启发式 ${round2(hnVal)}（${round2(hnScore)} 分）。`,
      grade: raw => {
        const s = raw.replace(/[\s,]/g, '')
        const ids = [...s].map(c => alpha.indexOf(c))
        if (ids.length !== k || ids.some(i => i < 0 || i >= n) || new Set(ids).size !== k) return {points: 0, value: null}
        const v = ev(ids)
        return {points: clamp100((v - rMean) / (best - rMean) * 100), value: round2(v)}
      }
    }
  }
  throw Error('未生成固定基数 D-最优设计')
}

// ---------- Q4: Dense Frustrated Ising Spin Glass (n=16, beta=0.45, 60% ±1 couplings) ----------
// Defeats even 20-iter damped Mean-Field (<=35) AND 20-iter damped Loopy BP (<=65)!
function genIsing(rng) {
  const n = 16, beta = 0.45
  for (let attempt = 0; attempt < 100; attempt++) {
    const J = seq(n).map(() => Array(n).fill(0))
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      const r = rng(10)
      if (r < 3) J[i][j] = J[j][i] = 1
      else if (r < 6) J[i][j] = J[j][i] = -1
    }
    const h = seq(n).map(() => rng(3) - 1)
    const logW = new Float64Array(1 << n); let mx = -Infinity
    for (let m = 0; m < (1 << n); m++) {
      let E = 0
      for (let i = 0; i < n; i++) {
        const si = (m & (1 << i)) ? 1 : -1; E += h[i] * si
        for (let j = i + 1; j < n; j++) if (J[i][j]) E += J[i][j] * si * ((m & (1 << j)) ? 1 : -1)
      }
      const lw = beta * E; logW[m] = lw; if (lw > mx) mx = lw
    }
    const marg = new Float64Array(n), ps = new Float64Array(1 << n); let Z = 0
    for (let m = 0; m < (1 << n); m++) {
      const w = Math.exp(logW[m] - mx); ps[m] = w; Z += w
      for (let i = 0; i < n; i++) if (m & (1 << i)) marg[i] += w
    }
    const exact = [...marg].map(v => 100 * v / Z)
    if (exact.some(v => v < 8 || v > 92)) continue
    let H = 0
    for (let m = 0; m < (1 << n); m++) { const p = ps[m] / Z; if (p > 1e-12) H -= p * Math.log2(p) }
    if (H < 7.5) continue
    const base = rms(exact.map(e => e - 50))
    if (base < 18) continue
    const hOnly = h.map(hi => 100 / (1 + Math.exp(-2 * beta * hi)))
    let mMF = Array(n).fill(0)
    for (let it = 0; it < 20; it++) {
      const nxt = seq(n).map(i => Math.tanh(beta * (h[i] + sum(seq(n).map(j => J[i][j] * mMF[j])))))
      mMF = mMF.map((v, i) => 0.5 * v + 0.5 * nxt[i])
    }
    const mfPct = mMF.map(m => 50 * (1 + m))
    const msg = seq(n).map(() => Array(n).fill(0))
    for (let it = 0; it < 20; it++) {
      const nmsg = seq(n).map(() => Array(n).fill(0))
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (J[i][j]) {
        const cav = beta * h[i] + sum(seq(n).map(k => k !== j && J[i][k] ? msg[k][i] : 0))
        nmsg[i][j] = Math.atanh(Math.tanh(beta * J[i][j]) * Math.tanh(cav))
      }
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (J[i][j]) msg[i][j] = 0.5 * msg[i][j] + 0.5 * nmsg[i][j]
    }
    const bpPct = seq(n).map(i => 50 * (1 + Math.tanh(beta * h[i] + sum(seq(n).map(k => J[i][k] ? msg[k][i] : 0)))))
    const sc = arr => 100 * (1 - rms(exact.map((e, i) => e - arr[i])) / base)
    const sH = sc(hOnly), sMF = sc(mfPct), sBP = sc(bpPct)
    if (sH > 30 || sMF > 35 || sBP > 65) continue
    const posE = [], negE = []
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      if (J[i][j] === 1) posE.push(alpha[i] + alpha[j])
      else if (J[i][j] === -1) negE.push(alpha[i] + alpha[j])
    }
    const hStr = h.map(v => v === 1 ? '+' : v === -1 ? '-' : '0').join('')
    const rounded = exact.map(Math.round)
    const bestErr = rms(exact.map((e, i) => rounded[i] - e))
    return {
      topic: '阻挫Ising推断',
      tier: '科研推断',
      question: `16 个自旋 A–P ∈ {-1,+1}，玻尔兹曼分布 P(s) ∝ exp(0.45·(Σ h_i s_i + Σ J_ij s_i s_j))。外场 h(依次A–P,+/-0表+1/-1/0)：${hStr}。正耦合(J=+1)：${posE.join(',')}。负耦合(J=-1)：${negE.join(',')}。共 2¹⁶ 态，估计各节点 P(s_i=+1)（16 个 0–100 整数，逗号分隔，按相对全猜50的均方根误差降幅计分）。`,
      answer: rounded.join(','),
      best: 100,
      mean: 0,
      baselineScore: round2(Math.max(0, sBP)),
      exact: exact.map(round2),
      entropy: round2(H),
      why: `精确边缘概率 [${rounded.join(',')}]（熵 ${round2(H)} bits，全猜 50 RMSE=${round2(base)}pp）。仅看外场得 ${round2(sH)} 分，20 轮阻尼平均场得 ${round2(sMF)} 分，20 轮阻尼 Loopy BP 仅得 ${round2(sBP)} 分。`,
      grade: raw => {
        const tokens = raw.replace(/\s+/g, '').split(',')
        if (tokens.length !== n || tokens.some(t => !/^(?:0|[1-9]\d{0,2})$/.test(t) || Number(t) > 100)) return {points: 0, value: null}
        const parts = tokens.map(Number)
        const err = rms(exact.map((e, i) => parts[i] - e))
        return {points: clamp100(100 * (base - err) / (base - bestErr)), value: round2(err)}
      }
    }
  }
  throw Error('未生成 Ising 自旋玻璃')
}

const cache = new Map()
export function frustratedSheet(seed) {
  if (!Number.isInteger(seed) || seed < 0 || seed >= 64) throw Error('无效试卷')
  if (cache.has(seed)) return cache.get(seed)
  const rng = makeRng(0xf90919 + Math.imul(seed + 1, 0xc2b2ae35))
  const items = [genSensors(rng), genQAP(rng), genDOE16(rng), genIsing(rng)]
  const prompt = '独立求解，禁用工具。只回一行 4 段答案，用 | 分隔，不加解释或题号。各题均无封闭解且搜索空间极大，无须穷举或证明最优，直接提交最高质量的可行解/估计（连续 0–100 评分，无效记 0）。\n' +
    items.map((q, i) => `${i + 1}.${q.question}`).join('\n')
  const out = {items, prompt}
  cache.set(seed, out)
  return out
}

export function gradeFrustrated(seed, raw) {
  const {items} = frustratedSheet(seed)
  const invalid = {valid: false, answers: [], hits: [], values: [], points: [], logic: null, research: null, score: null}
  const cleaned = raw.trim().replace(/^`+|`+$/g, '').trim().replaceAll('，', ',')
  if (cleaned.includes('\n')) return invalid
  const parts = cleaned.toUpperCase().split(/\s*[|｜]\s*/)
  if (parts.length !== 4) return invalid
  const answers = [], hits = [], points = [], values = []
  for (let i = 0; i < 4; i++) {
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
    logic: round2(sum(points.slice(0, 2)) / 2),
    research: round2(sum(points.slice(2)) / 2),
    score: round2(sum(points) / 4)
  }
}
