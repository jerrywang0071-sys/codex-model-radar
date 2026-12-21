// Only the prompt goes to the model.
import {mixedSheet,gradeMixed} from './mixed.mjs'
import {signalSheet,gradeSignal} from './signal.mjs'
import {frontierSheet,gradeFrontier} from './frontier.mjs'
import {frustratedSheet,gradeFrustrated} from './frustrated.mjs'
import {frustrated10Sheet,gradeFrustrated10} from './frustrated10.mjs'
import {probeSheet} from './probe.mjs'
import {openSheet,gradeOpen} from './open.mjs'
import {focusSheet} from './focus.mjs'
const count = (lo, hi, f) => {
  let n = 0
  for (let i = lo; i <= hi; i++) if (f(i)) n++
  return n
}
const topics = ['JS 数组','JS 微任务','CSS 网格','CSS 选择器','计数','整除','组合','搜索']
export const models = ['GPT-6.3 Astra','GPT-6.2 Astra','GPT-6.2 Sol','GPT-6.1 Sol','GPT-6 Astra','GPT-6 Sol']
export const levels = ['high','xhigh','max','ultra']
export const slug = i => models[i].replace(' ','-').toLowerCase()
export const legacy = 'micro-1'
export const layered = 'micro-2'
export const focus = 'micro-3'
export const published = 'open-4'
export const probe = 'probe-5'
export const mixed = 'mixed-6'
export const signal = 'signal-7'
export const frontier = 'frontier-8'
export const frustrated = 'frustrated-9'
export const frustrated10 = 'frustrated-10'
export const strictBanks = [frontier, frustrated, frustrated10]
export const version = frustrated10
// A transport timeout is not proof the model used up its 900 seconds.
export const isTimeout = r => !r.valid && Boolean(r.science) &&
  (r.deadlineExceeded === true || r.error === '整卷 900 秒截止，未交卷')
function original(seed) {
  const k = seed % 7
  const base = 3+k, end=4+k
  const a = [,2,,end]
  a[0]=base
  const sum=a.map((x,i)=>{delete a[i+1];return x+i}).reduce((s,x)=>s+x,0)
  const width=600+10*k, min=220+2*k, gap=10+k, size=40+5*k
  const last=400+17*k, length=9+k%3, ones=4+k%2, divisor=7+k, cap=650+19*k
  const dx=4+k%2,dy=4+k%3
  function paths(x,y) {
    if(x>dx||y>dy||x===2&&y===2)return 0
    if(x===dx&&y===dy)return 1
    return paths(x+1,y)+paths(x,y+1)+paths(x+1,y+1)
  }
  const rows=[
    [`JS: let a=[,2,,${end}];a[0]=${base};a.map((x,i)=>{delete a[i+1];return x+i}).reduce((s,x)=>s+x,0) 的值`,sum],
    ['浏览器 JS 输出拼接: let p=console.log;Promise.resolve().then(()=>p(1)).then(()=>p(2));queueMicrotask(()=>{p(3);queueMicrotask(()=>p(4))});(async()=>{await 0;p(5)})();p(6)',613524],
    [`空 CSS grid 内容宽${width}px,gap:${gap}px,列 minmax(${min}px,1fr) 2fr 1fr,第2列宽多少px`,(width-2*gap-min)*2/3],
    [`${size}个并列li无其他兄弟,匹配 li:nth-child(3n+2):not(:nth-last-child(4n+1)) 的数量`,count(1,size,i=>i%3===2&&(size-i)%4!==0)],
    [`1到${last}中恰好被4,6,9之一整除的整数个数`,count(1,last,i=>[4,6,9].filter(n=>i%n===0).length===1)],
    [`100到${cap}中各位互异且被${divisor}整除的整数个数`,count(100,cap,i=>i%divisor===0&&new Set(String(i)).size===3)],
    [`长${length}恰含${ones}个1且不含000的二进制串个数`,count(0,2**length-1,i=>{const s=i.toString(2).padStart(length,'0');return !s.includes('000')&&s.split('1').length===ones+1})],
    [`从(0,0)到(${dx},${dy})每步加(1,0),(0,1)或(1,1),不经(2,2)的路径数`,paths(0,0)]
  ]
  // Each variant has integer answers including the grid track.
  const prompt='独立心算，禁用工具。只回8个十进制整数，依次逗号分隔，无解释。区间含两端。\n'+rows.map(r=>r[0]).join('\n')
  return {prompt,items:rows.map(([question,answer],i)=>({topic:topics[i],question,answer}))}
}
export function grade(seed, raw, bank=version) {
  const parts=raw.trim().split(/\s*[,，]\s*/)
  const {items}=sheet(seed,bank)
  if(bank===frustrated10)return gradeFrustrated10(seed,raw)
  if(bank===frustrated)return gradeFrustrated(seed,raw)
  if(bank===frontier)return gradeFrontier(seed,raw)
  if(bank===signal)return gradeSignal(seed,raw)
  if(bank===mixed)return gradeMixed(seed,raw)
  if(bank===published)return gradeOpen(raw)
  if(bank===focus||bank===probe){
    const valid=parts.length===16&&parts.every(s=>/^\d{1,9}$/.test(s))
    if(!valid)return {valid:false,answers:[],hits:[],score:null,logic:null,research:null}
    const answers=items.map((_,i)=>parts.slice(i*2,i*2+2).map(Number))
    const checks=items.map((q,i)=>q.answer.map((v,j)=>answers[i][j]===v))
    const hits=checks.map(x=>x.every(Boolean))
    const section=start=>checks.slice(start,start+4).flat().filter(Boolean).length*12.5
    const logic=section(0),research=section(4)
    return {valid,answers,checks,hits,score:(logic+research)/2,logic,research}
  }
  const valid=parts.length===items.length&&parts.every(s=>/^\d{1,9}$/.test(s))
  const answers=valid?parts.map(Number):[]
  const hits=items.map((p,i)=>p.answer===answers[i])
  return {valid,answers,hits,score:100*hits.filter(Boolean).length/items.length}
}

// Rotate deterministic forms only after the final archived round.
export function form(rows,round) {
  const old=rows.find(r=>r.round===round)
  if(old)return {version:old.version,seed:old.seed}
  const last=Math.max(0,...rows.filter(r=>r.version!==version).map(r=>r.round))
  return {version,seed:(round-last-1)%([signal,...strictBanks].includes(version)?64:7)}
}

function mergeCost(weights) {
  const n=weights.length,dp=Array.from({length:n},()=>Array(n).fill(0))
  for(let len=2;len<=n;len++){
    for(let i=0;i+len<=n;i++){
      const j=i+len-1
      let best=Infinity
      for(let cut=i;cut<j;cut++)best=Math.min(best,dp[i][cut]+dp[cut+1][j])
      dp[i][j]=best+weights.slice(i,j+1).reduce((a,b)=>a+b)
    }
  }
  return dp[0][n-1]
}
function orders(prefix='',rest='1234567'){
  if(!rest)return [prefix]
  const out=[]
  for(const d of rest){
    if(d==='3'&&(rest.includes('1')||rest.includes('2')))continue
    if(d==='5'&&rest.includes('2')||d==='6'&&rest.includes('4')||d==='7'&&rest.includes('5'))continue
    if(d==='3'&&prefix.endsWith('4')||d==='4'&&prefix.endsWith('3'))continue
    out.push(...orders(prefix+d,rest.replace(d,'')))
  }
  return out
}
const legal=orders()
function flip(mask){
  let out=0
  for(let i=0;i<9;i++)if(mask>>i&1){
    out^=1<<i
    if(i%3)out^=1<<(i-1)
    if(i%3!==2)out^=1<<(i+1)
    if(i>=3)out^=1<<(i-3)
    if(i<6)out^=1<<(i+3)
  }
  return out
}
function challenge(k) {
  const digits='123456789'.slice(k%4)+('123456789'.slice(0,k%4))
  const array=digits.slice(0,4).split('').map(Number)
  if(k>=4)array.reverse()
  const a=array.slice()
  const js=a.map((x,i)=>{a.splice(i,1);return x+i}).join('')+a.join('')
  const width=350+5*k
  // A freezes at 180. B and C share the remaining deficit in a 4:1 ratio.
  const flex=200-4*(480-width)/5
  const d=Array.from({length:7},(_,j)=>1+(j+k)%7)
  // Browser microtask order for the two Promise chains and the queueMicrotask below.
  const log=Number([6,0,2,4,5,1,3].map(i=>d[i]).join(''))
  const n=[81,93,105,115,123,139,147][k]
  const missed=count(0,n-1,x=>{
    let l=0,r=n
    while(l<r){const m=(l+r)>>1;if(m<x)l=m+1;else r=m-1}
    return l!==x
  })
  const heaps=[6,2,7,3,5,9,4].map(x=>1+(x-1+2*k)%9)
  const rank=[37,24,42,19,33,27,39][k]
  if(!legal[rank-1])throw Error('无效排序序号')
  const board=[355,213,421,315,245,469,348][k]
  const presses=Array.from({length:512},(_,i)=>i).find(i=>flip(i)===board)
  const len=12+k%3,ones=6+k%2,pattern=k%2?'010':'101'
  const strings=count(0,2**len-1,i=>{
    const s=i.toString(2).padStart(len,'0')
    if(s.includes('111')||s.split('1').length!==ones+1)return false
    let matches=0
    for(let j=0;j<=s.length-3;j++)if(s.startsWith(pattern,j))matches++
    return matches===2
  })
  const rows=[
    ['数组变更', 'JS 最终字符串转整数：let a=['+array+'];a.map((x,i)=>{a.splice(i,1);return x+i}).join("")+a.join("")',Number(js)],
    ['Flex 收缩','横向单行flex内容宽'+width+'px，无间距边框内外边距。三空项flex-basis为200,200,100px，shrink为1,2,1，min-width为180,0,0px。第二项最终宽几px？',flex],
    ['微任务队列','浏览器JS日志依序拼接：let p=console.log,t=Promise.resolve();t.then(()=>{p('+d[0]+');return t}).then(()=>p('+d[1]+'));t.finally(()=>p('+d[2]+')).then(()=>p('+d[3]+'));queueMicrotask(()=>{p('+d[4]+');queueMicrotask(()=>p('+d[5]+'))});p('+d[6]+')',log],
    ['二分边界','JS 对每个整数0≤x<'+n+'执行 let l=0,r='+n+';while(l<r){let m=(l+r)>>1;if(m<x)l=m+1;else r=m-1} 最终l≠x的x有几个？',missed],
    ['区间优化','一行石堆['+heaps+']，每次合并相邻两堆，代价为两堆重量之和。合成一堆的最小总代价？',mergeCost(heaps)],
    ['约束排序','排列1234567，1和2都在3前，2在5前，4在6前，5在7前，3与4不相邻。合法排列按字典序升序第'+rank+'个（从1起）？',Number(legal[rank-1])],
    ['状态搜索','3×3灯从左到右逐行编号0至8，状态整数的第i位(最低位为0号)表示灯i，1为亮。初态'+board+'。按i翻转自身和上下左右邻灯，边界不绕回。使全灭的按键集合编码Σ2^i是多少？每键最多按一次。',presses],
    ['重叠计数','长'+len+'的二进制串，恰有'+ones+'个1，不含111，子串'+pattern+'恰出现2次（允许重叠）。有几个？',strings]
  ]
  const items=rows.map(([topic,question,answer],i)=>({topic,question,answer,tier:i<2?'基础':i<5?'进阶':'挑战'}))
  return {items,prompt:'独立解题，禁用工具。只回8个十进制非负整数，按题号用逗号分隔，无解释。\n'+items.map((q,i)=>(i+1)+'.'+q.question).join('\n')}
}
export function sheet(seed,bank=version){
  const maxSeed=[signal,...strictBanks].includes(bank)?64:7
  if(!Number.isInteger(seed)||seed<0||seed>=maxSeed)throw Error('无效试卷')
  if(bank===legacy)return original(seed)
  if(bank===layered)return challenge(seed)
  if(bank===focus)return focusSheet(seed)
  if(bank===mixed)return mixedSheet(seed)
  if(bank===signal)return signalSheet(seed)
  if(bank===frontier)return frontierSheet(seed)
  if(bank===frustrated)return frustratedSheet(seed)
  if(bank===frustrated10)return frustrated10Sheet(seed)
  if(bank===probe)return probeSheet(seed)
  if(bank!==published)throw Error('未知题库')
  if(seed!==0)throw Error('公开校准卷仅有一套')
  return openSheet()
}

export function analysis(rows){
  const scored=rows.filter(r=>r.valid)
  if(new Set(scored.map(r=>[r.version,r.round,r.seed].join('/'))).size>1)throw Error('仅支持同轮同卷')
  const total=scored.length
  const itemCount=total?scored[0].hits.length:8
  const hits=Array.from({length:itemCount},(_,i)=>scored.filter(r=>r.hits[i]).length)
  const scores=scored.map(r=>r.score)
  const splitChecks=total<2||!scored[0].checks?null:
    scored[0].checks.flat().filter((v,i)=>scored.some(r=>r.checks.flat()[i]!==v)).length
  const splitPoints=total<2||!scored[0].points?null:scored[0].points.filter((v,i)=>scored.some(r=>r.points[i]!==v)).length
  return {total,hits,splitChecks,splitPoints,perfect:scores.filter(s=>s===100).length,
    split:total<2?null:hits.filter(n=>n>0&&n<total).length,
    gap:total<2?null:+(Math.max(...scores)-Math.min(...scores)).toFixed(4)}
}

// Only compare completed answers on the same prompt. Neither latency nor
// usage enters the count of unequal score pairs.
export function coverage(rows,round,ids,extras=[]){
  const done=new Map()
  let seed=null
  for(const r of rows){
    const timeout=isTimeout(r)
    if((!r.valid&&!timeout)||r.round!==round||![mixed,signal,...strictBanks].includes(r.version)||!ids.includes(r.model))continue
    if(seed!==null&&seed!==r.seed)throw Error('同轮不同卷')
    seed=r.seed
    const key=r.model+'/'+r.level
    if(!done.has(key))done.set(key,timeout?{...r,timeout:true,score:0,logic:0,research:0}:r)
  }
  const scored=[...done.values()]
  const timedOut=scored.filter(r=>r.timeout).length
  const groups=new Map()
  for(const r of scored){
    if(!groups.has(r.score))groups.set(r.score,[])
    groups.get(r.score).push(r)
  }
  const original=[...groups.values()].filter(g=>g.length>1)
  const tieData=new Map(scored.map(r=>[r,[]]))
  const ties=[]
  function refine(group,index){
    if(group.length<2)return
    const answers=group.map(r=>extras.find(x=>x.valid&&x.round===round&&x.version===r.version&&x.seed===r.seed&&x.tie===index&&x.model===r.model&&x.level===r.level))
    if(answers.some(x=>!x)){ties.push(group);return}
    const subgroups=new Map()
    group.forEach((r,i)=>{
      const x=answers[i]
      tieData.get(r).push(x)
      if(!subgroups.has(x.score))subgroups.set(x.score,[])
      subgroups.get(x.score).push(r)
    })
    for(const g of subgroups.values())refine(g,index+1)
  }
  for(const group of original)refine(group,0)
  const compare=(a,b)=>{
    if(a.score!==b.score)return b.score-a.score
    const x=tieData.get(a),y=tieData.get(b)
    for(let i=0;i<Math.min(x.length,y.length);i++)if(x[i].score!==y[i].score)return y[i].score-x[i].score
    return 0
  }
  const count=n=>n*(n-1)/2
  const pairs=count(scored.length)
  const unequal=pairs-ties.reduce((a,g)=>a+count(g.length),0)
  const primary=pairs-original.reduce((a,g)=>a+count(g.length),0)
  return {scored,timedOut,ties,primary,tieData,compare,unequal,pairs,expected:ids.length*levels.length}
}

// Different instructions and time budgets make same-bank scores incomparable.
export function roundRule(rows, round){
  const {version:bank}=form(rows,round)
  if(bank!==frustrated10)return undefined
  const saved=rows.find(r=>r.round===round)
  return saved?saved.ruleSet??'unknown':'perq-untimed-v1'
}
export function comparableRounds(rows,round,start=1){
  const bank=form(rows,round).version,rule=roundRule(rows,round)
  return Array.from({length:round-start+1},(_,k)=>start+k)
    .filter(n=>form(rows,n).version===bank&&roundRule(rows,n)===rule)
}
// A resumed or timed-out submission may only have receipts for a subset of its items.
export function completeTokens(row){
  if(row.questions?.some(q=>!q.usage?.totalTokens))return null
  return row.usage?.totalTokens||null
}

// A scored timeout has consumed time, but has no finish time.
export function completionMs(row){
  if(!row?.valid||row.timeout||row.deadlineExceeded||row.qTimeout?.some(Boolean))return null
  if(row.ruleSet==='perq-timed-v1'||row.ruleSet==='perq-untimed-v1'){
    const qs=row.questions
    const cap=row.ruleSet==='perq-timed-v1'?900000:Infinity
    if(!Array.isArray(qs)||qs.length!==4||qs.some((q,i)=>q?.i!==i||q.timeout!==false||
      q.format!==true||!Number.isFinite(q.ms)||q.ms<=0||q.ms>cap))return null
    return qs.reduce((sum,q)=>sum+q.ms,0)
  }
  return Number.isFinite(row.ms)&&row.ms>0?row.ms:null
}

// Equal millisecond times share a place. Scores never break a speed tie.
export function speedRanking(list,getMs=completionMs){
  const sorted=list.map(row=>({row,ms:getMs(row)})).sort((a,b)=>(a.ms??Infinity)-(b.ms??Infinity))
  let place=null
  return sorted.map(({row,ms},i)=>{
    if(ms!==null&&ms!==sorted[i-1]?.ms)place=i+1
    return {row,ms,place:ms===null?null:place}
  })
}

// Pairwise "within 3" is not transitive. Rebuild the shortlist at each place
// so an entry never jumps ahead of a score more than 3 points higher.
export const scoreMargin=3
export function performanceRanking(list,metric,roundCount=null){
  if(!['time','total'].includes(metric))throw Error('排名指标无效')
  const remaining=[],unranked=[],ranked=[]
  for(const row of list){
    const multi=roundCount!==null
    const score=multi?row.scoreWithTimeout:row.score
    const ms=multi?row.meanFinishMs:completionMs(row)
    const tokens=multi?row.avgTokens:completeTokens(row)
    const cost=metric==='time'?ms:tokens
    const entry={row,score,ms,tokens,cost,place:null}
    const complete=(!multi||row.finished===roundCount)&&Number.isFinite(ms)&&ms>0
    if(complete&&Number.isFinite(score)&&Number.isFinite(cost)&&cost>0)remaining.push(entry)
    else unranked.push(entry)
  }
  remaining.sort((a,b)=>b.score-a.score)
  while(remaining.length){
    const cutoff=remaining[0].score-scoreMargin
    let winner=0
    for(let i=1;i<remaining.length&&remaining[i].score>=cutoff-1e-10;i++){
      if(remaining[i].cost<remaining[winner].cost)winner=i
    }
    const [entry]=remaining.splice(winner,1),last=ranked.at(-1)
    entry.place=last?.score===entry.score&&last.cost===entry.cost?last.place:ranked.length+1
    ranked.push(entry)
  }
  return ranked.concat(unranked.sort((a,b)=>b.score-a.score))
}
export function multiRoundSpeedRanking(summary,ids){
  const records=summary.records.filter(r=>r.attempts>0&&ids.includes(r.model))
  return speedRanking(records,r=>r.finished===summary.rounds.length?r.meanFinishMs:null)
}
export function multiRoundRanking(summary,ids,metric){
  const records=summary.records.filter(r=>r.attempts>0&&ids.includes(r.model))
  return performanceRanking(records,metric,summary.rounds.length)
}
// Aggregate timed attempts for one protocol across independent rounds.
// Timeouts count as 0 in scoreWithTimeout so slow/hanging combos cannot inflate rank.
export function multiRoundSummary(rows,bank=version,ruleSet=bank===frustrated10?'perq-untimed-v1':undefined){
  const byKey=new Map(),roundSet=new Set()
  for(const r of rows){
    const timeout=isTimeout(r)
    if(r.version!==bank||(!r.valid&&!timeout)||(ruleSet&&(r.ruleSet??'unknown')!==ruleSet))continue
    const key=[r.round,r.model,r.level].join('/')
    if(byKey.has(key))continue
    byKey.set(key,timeout?{...r,timeout:true,score:0,logic:0,research:0}:r)
    roundSet.add(r.round)
  }
  const entries=[...byKey.values()],rounds=[...roundSet].sort((a,b)=>a-b)
  const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null
  const sd=a=>{if(a.length<2)return null;const m=mean(a);return Math.sqrt(a.reduce((s,x)=>s+(x-m)**2,0)/(a.length-1))}
  const records=models.flatMap((name,model)=>levels.map(level=>{
    const list=entries.filter(r=>r.model===model&&r.level===level)
    const valids=list.filter(r=>!r.timeout)
    const scores=list.map(r=>r.score)
    const toks=list.map(completeTokens).filter(Number.isFinite)
    const finishes=list.map(completionMs).filter(Number.isFinite)
    const s=sd(scores)
    return {name,model,level,attempts:list.length,completed:valids.length,timeouts:list.length-valids.length,
      itemTimeouts:list.reduce((n,r)=>n+(r.qTimeout?r.qTimeout.filter(Boolean).length:0),0),
      scoreWithTimeout:mean(scores),scoreValidOnly:mean(valids.map(r=>r.score)),
      logic:mean(list.map(r=>r.logic)),research:mean(list.map(r=>r.research)),
      sd:s,se:s==null?null:s/Math.sqrt(list.length),avgTokens:['perq-timed-v1','perq-untimed-v1'].includes(ruleSet)&&toks.length!==list.length?null:mean(toks),
      avgMs:mean(list.filter(r=>Number.isFinite(r.ms)).map(r=>r.ms)),
      finished:finishes.length,meanFinishMs:mean(finishes),
      map:new Map(list.map(r=>[r.round,r]))}
  }))
  let comparedPairs=0,distinguishablePairs=0
  for(let i=0;i<records.length;i++)for(let j=i+1;j<records.length;j++){
    const a=records[i],b=records[j]
    const diffs=rounds.filter(rd=>a.map.has(rd)&&b.map.has(rd)).map(rd=>a.map.get(rd).score-b.map.get(rd).score)
    if(diffs.length<2)continue
    comparedPairs++
    const dMean=mean(diffs),dSe=sd(diffs)/Math.sqrt(diffs.length)
    if(dSe===0?dMean!==0:Math.abs(dMean)>2*dSe)distinguishablePairs++
  }
  return {bank,rounds,records,comparedPairs,distinguishablePairs}
}

// Compare matching rounds only. The first complete pair for each form counts once.
export function paired(rows,ids,level,through){
  if(ids.length!==2||ids[0]===ids[1])return null
  const rounds=new Map()
  for(const r of rows){
    if(!r.valid||r.version!==probe||r.level!==level||r.round>through||!ids.includes(r.model))continue
    if(!rounds.has(r.round))rounds.set(r.round,new Map())
    const both=rounds.get(r.round)
    if(!both.has(r.model))both.set(r.model,r)
  }
  const used=new Set(),pairs=[]
  for(const n of [...rounds.keys()].sort((a,b)=>a-b)){
    const [a,b]=ids.map(id=>rounds.get(n).get(id))
    if(!a||!b||a.seed!==b.seed||used.has(a.seed))continue
    used.add(a.seed)
    pairs.push([a,b])
  }
  if(pairs.length<2)return null
  const summary=ids.map((model,i)=>{
    const sum=fn=>pairs.reduce((s,p)=>s+fn(p[i]),0)
    const mean=k=>+(sum(r=>r[k])/pairs.length).toFixed(3)
    return {model,logic:mean('logic'),research:mean('research'),score:mean('score'),
      correct:sum(r=>r.checks.flat().filter(Boolean).length),
      tokens:sum(r=>r.usage.totalTokens),ms:sum(r=>r.ms),
      wins:pairs.filter(p=>p[i].score>p[1-i].score).length}
  })
  return {summary,rounds:pairs.map(p=>p[0].round),ties:pairs.filter(([a,b])=>a.score===b.score).length}
}
