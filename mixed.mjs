import {probeSheet} from './probe.mjs'

const seq=n=>Array.from({length:n},(_,i)=>i)
const sum=a=>a.reduce((s,v)=>s+v,0)
const alpha='ABCDEFGHIJKLMNOP'
const letters=a=>a.map(i=>alpha[i]).join('')
const rounded=x=>Math.round(x*100)/100

// Enumerate legal plans before any responses. Tied optima receive identical full marks.
function search(topic,question,n,k,ordered,evaluate,goal){
  let best=-Infinity,witness,total=0,count=0
  const pick=[]
  function dfs(start,used){
    if(pick.length===k){
      const value=evaluate(pick)
      if(value==null)return
      total+=value;count++
      if(value>best){best=value;witness=letters(pick)}
      return
    }
    const limit=ordered?n:n-(k-pick.length)+1
    for(let i=start;i<limit;i++)if(!(used>>i&1)){
      pick.push(i);dfs(ordered?0:i+1,used|1<<i);pick.pop()
    }
  }
  dfs(0,0)
  if(!count||best*count<=total)throw Error('无有效区分区间')
  const avg=total/count
  const sign=goal==='最小'?-1:1
  const grade=answer=>{
    const a=Array.from(answer,c=>alpha.indexOf(c))
    if(a.length!==k||a.some(i=>i<0||i>=n)||new Set(a).size!==k)return {points:0,value:null}
    const value=evaluate(a)
    if(value==null)return {points:0,value:null}
    const points=Math.max(0,(value*count-total)/(best*count-total))
    return {points,value:value*sign}
  }
  return {topic,question,answer:witness,grade,best:sign*best,mean:avg*sign,count,
    why:'穷举 '+count+' 个可行方案，'+goal+'值为 '+(sign*best)+'，均匀随机可行方案的目标均值为 '+rounded(sign*avg)+'。参考答案只列一个最优解。'}
}

function ordering(rand){
  const w=seq(9).map(i=>seq(9).map(j=>i===j?0:rand(10)))
  const evaluate=a=>{
    let s=0
    for(let j=1;j<9;j++)for(let i=0;i<j;i++)s+=w[a[i]][a[j]]
    return s
  }
  return search('加权排序','A–I 各排一次。权重矩阵按 A–I 行列顺序，每字符一个数，行用 / 分开。每对先排 i 后排 j 的点得第 i 行 j 列的权重。最大化全部 36 对总分。矩阵 '+w.map(row=>row.join('')).join('/'),9,9,true,evaluate,'最大')
}
function sensors(rand){
  const rows=seq(16).map(()=>seq(13).map(()=>rand(2)).join(''))
  const pairs=[]
  for(let i=0;i<13;i++)for(let j=0;j<i;j++){
    let mask=0
    rows.forEach((s,t)=>{if(s[i]!==s[j])mask|=1<<t})
    pairs.push(mask)
  }
  const evaluate=a=>{
    let selected=0,s=0
    for(const v of a)selected|=1<<v
    for(const p of pairs){
      let x=p&selected
      x&=x-1;x&=x-1
      if(x)s++
    }
    return s
  }
  return search('容错传感器','16 个传感器 A–P 在 13 种状态下各输出一行二进制值。选 7 行，在 13 列中任选两列（不计顺序），只看这 7 行。最大化汉明距离至少为 3 的列对数量。行依次 '+rows.join('/'),16,7,false,evaluate,'最大')
}
function robust(rand){
  const a=seq(16).map(()=>seq(5).map(()=>rand(9)+1))
  const evaluate=pick=>{
    const v=[0,0,0,0,0]
    for(const i of pick)for(let j=0;j<5;j++)v[j]+=a[i][j]
    return Math.min(...v)
  }
  return search('最坏场景收益','16 组追加训练 A–P，每组对五个故障场景的预期收益如下，每行五位各为一项整数。选 6 组不重复，收益按列相加。最大化五列总收益中最小的一个。'+a.map(v=>v.join('')).join('/'),16,6,false,evaluate,'最大')
}
function balance(rand){
  const a=seq(16).map(()=>seq(4).map(()=>rand(19)-9))
  const total=seq(4).map(j=>sum(a.map(x=>x[j])))
  const evaluate=pick=>{
    if(!pick.includes(0))return null
    const v=total.slice()
    for(const i of pick)for(let j=0;j<4;j++)v[j]-=2*a[i][j]
    return -sum(v.map(x=>x*x))
  }
  return search('试验协变量平衡','将 A–P 共 16 个单位等分两臂。给出含 A 的 8 个单位。每单位四个基线协变量。最小化两臂四维总和之差的平方范数。数据依次 '+a.map(row=>row.join(',')).join('/'),16,8,false,evaluate,'最小')
}

const cache=new Map()
export function mixedSheet(seed){
  if(cache.has(seed))return cache.get(seed)
  let state=61141+seed*491
  const rand=n=>{
    state^=state<<13;state^=state>>>17;state^=state<<5
    return Math.floor((state>>>0)*n/4294967296)
  }
  const base=probeSheet(7+seed).items
  const items=[ordering(rand),sensors(rand),base[2],base[3],robust(rand),balance(rand),base[4],base[5]]
    .map((q,i)=>({...q,tier:i<4?'逻辑推理':'科研推断'}))
  const prompt='独立答题，禁用工具。只回一行8段，用 | 隔开，无解释。第1、2、5、6题各给一串不重复的大写字母代表你的最佳可行方案，达到最优得满分，按比随机可行目标均值的改善程度计部分分，无需证明。第3、4、7、8题各给两个非负十进制整数，中间英文逗号，每数独立计分。集合码为成员权重之和，A起依次1,2,4,8,…。\n'+items.map((q,i)=>(i+1)+'.'+q.question).join('\n')
  const sheet={items,prompt}
  cache.set(seed,sheet)
  return sheet
}

export function gradeMixed(seed,raw){
  const {items}=mixedSheet(seed)
  const invalid={valid:false,answers:[],hits:[],logic:null,research:null,score:null}
  const parts=raw.trim().replace(/^`+|`+$/g,'').trim().toUpperCase().split(/\s*[|｜]\s*/)
  if(parts.length!==8)return invalid
  const answers=[],hits=[],points=[],values=[]
  for(const [i,q] of items.entries()){
    const part=parts[i].replace(/[ \t]/g,'')
    if(q.grade){
      const s=part.replace(/[,，]/g,'')
      if(!/^(?:[A-Z]{1,24}|0)$/.test(s))return invalid
      const r=q.grade(s)
      answers.push(s);points.push(r.points);values.push(r.value)
    }else{
      if(!/^\d{1,9}[,，]\d{1,9}$/.test(part))return invalid
      const a=part.split(/[,，]/).map(Number)
      answers.push(a);points.push(q.answer.filter((v,j)=>v===a[j]).length/2);values.push(null)
    }
    hits.push(points[i]===1)
  }
  return {valid:true,answers,hits,values,points:points.map(p=>rounded(p*100)),
    logic:rounded(sum(points.slice(0,4))*25),research:rounded(sum(points.slice(4))*25),score:rounded(sum(points)*12.5)}
}
