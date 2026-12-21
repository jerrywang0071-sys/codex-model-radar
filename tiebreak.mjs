// Paired follow-up for combinations with the same primary score, independent of latency and usage.
const az='ABCDEFGHIJKLMNOPQRSTUVWX'
const seq=n=>Array.from({length:n},(_,i)=>i)
const letters=a=>a.map(i=>az[i]).join('')
const round2=v=>Math.round(v*100)/100
const bits=m=>{const a=[];for(let i=0;m;m>>>=1,i++)if(m&1)a.push(i);return a}
const cache=new Map()

function order(rand){
  const n=14,w=seq(n).map(i=>seq(n).map(j=>i===j?0:rand(10)))
  function value(a){
    let v=0
    for(let j=1;j<n;j++){
      for(let i=0;i<j;i++)v+=w[a[i]][a[j]]
      v+=3*w[a[j-1]][a[j]]
    }
    return v
  }
  // State = set of scheduled jobs and last job. Append one job after all predecessors.
  const size=1<<n,dp=new Int32Array(size*n).fill(-1),parent=new Int8Array(size*n).fill(-1)
  for(let i=0;i<n;i++)dp[(1<<i)*n+i]=0
  for(let m=1;m<size;m++){
    const prev=bits(m)
    for(const j of prev){
      const p=m^(1<<j)
      if(!p)continue
      let base=0
      for(const i of prev)base+=w[i][j]
      const id=m*n+j
      for(const i of prev)if(i!==j){
        const v=dp[p*n+i]+base+3*w[i][j]
        if(v>dp[id]){dp[id]=v;parent[id]=i}
      }
    }
  }
  const last=dp.slice(-n),best=Math.max(...last),answer=[]
  for(let m=size-1,j=last.indexOf(best);m;){
    answer.unshift(j)
    const prev=parent[m*n+j]
    m^=1<<j;j=prev
  }
  const mean=w.flat().reduce((x,y)=>x+y,0)*(0.5+3/n)
  if(value(answer)!==best||best<=mean)throw Error('排序回溯异常')
  return {question:'把 A–N 十四项各排一次。矩阵按字母序列出行和列，每个字符是一个权重。每一对先排 i 后排 j 的项计 W[i,j]，若两项紧邻再额外加 3 倍 W[i,j]。最大化总分。矩阵 '+w.map(a=>a.join('')).join('/'),
    answer:letters(answer),mean,best,value,score:v=>Math.max(0,(v-mean)/(best-mean))*100}
}
function balance(rand){
  const rows=seq(24).map(()=>seq(6).map(()=>rand(10)))
  const delta=seq(6).map(i=>rows.reduce((s,r)=>s+r[i],0))
  const norm=x=>x.reduce((s,v)=>s+v*v,0)
  const value=a=>{
    const x=delta.slice()
    for(const i of a)for(let j=0;j<6;j++)x[j]-=2*rows[i][j]
    return norm(x)
  }
  let best=Infinity,answer,count=0,total=0
  const pick=[]
  function dfs(start){
    if(pick.length===12){
      let s=0
      for(let j=0;j<6;j++)s+=delta[j]*delta[j]
      count++;total+=s
      if(s<best){best=s;answer=pick.slice()}
      return
    }
    for(let i=start;i<=(pick.length?12+pick.length:0);i++){
      pick.push(i)
      for(let j=0;j<6;j++)delta[j]-=2*rows[i][j]
      dfs(i+1)
      for(let j=0;j<6;j++)delta[j]+=2*rows[i][j]
      pick.pop()
    }
  }
  dfs(0)
  if(count!==1352078||value(answer)!==best)throw Error('平衡枚举异常')
  return {question:'随机对照试验有 A–X 共 24 个单位。各有六个基线变量，按字母顺序列出，每个字符是一个数。分两组各 12 个，提交含 A 的一组。最小化六个变量的组间总和差的平方和。数据 '+rows.map(a=>a.join('')).join('/'),
    answer:letters(answer),mean:total/count,best,value,score:v=>100*(1+best)/(1+v)}
}
export function tiebreak(seed){
  if(!Number.isInteger(seed)||seed<0||seed>63)throw Error('加试卷号无效')
  if(cache.has(seed))return cache.get(seed)
  let x=913689+seed*639
  const rand=n=>{x^=x<<13;x^=x>>>17;x^=x<<5;return Math.floor((x>>>0)*n/4294967296)}
  const items=[order(rand),balance(rand)]
  const prompt='独立求解，禁用工具。两题分别按方案质量给分，仅需有质量的可行解，无需证明或穷举。只回一行两串大写字母，用 | 分隔。\n'+items.map((q,i)=>i+1+'.'+q.question).join('\n')
  function grade(raw){
    const answers=raw.trim().toUpperCase().replace(/[ ,，]/g,'').split(/\s*[|｜]\s*/)
    if(answers.length!==2||answers.some(s=>!/^[A-Z]{1,30}$/.test(s)))return {valid:false,score:null}
    const values=answers.map((s,i)=>{
      const a=[...s].map(c=>az.indexOf(c))
      if(a.length!==(i?12:14)||new Set(a).size!==a.length||a.some(v=>v<0||(!i&&v>=14))||(i&&!s.includes('A')))return null
      return items[i].value(a)
    })
    const points=values.map((v,i)=>v===null?0:items[i].score(v))
    return {valid:true,answers,values,logic:round2(points[0]),research:round2(points[1]),score:round2((points[0]+points[1])/2)}
  }
  const out={items,prompt,grade}
  cache.set(seed,out)
  return out
}
