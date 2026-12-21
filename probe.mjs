// Deterministic local forms. Keep all solver state and explanations out of the prompt.
const seq=n=>Array.from({length:n},(_,i)=>i)
function bits(mask){const out=[];for(let i=0;mask;i++,mask>>>=1)if(mask&1)out.push(i);return out}
const sum=xs=>xs.reduce((a,b)=>a+b,0)
const pack=xs=>sum(xs.map(i=>1<<i))
const name=i=>'ABCDEFGHIJKLMN'[i]
const names=ids=>ids.map(name).join('')
const frac=(a,b)=>{let x=a,y=b;while(y)[x,y]=[y,x%y];return [a/x,b/x]}
const make=(topic,question,answer,why)=>({topic,question,answer,why})
function ordered(rand,take){
  const ops=['<','+','~','!']
  for(let attempt=0;attempt<2000;attempt++){
    const clues=seq(10).map((_,i)=>[...take(7,2),i%4])
    if(new Set(clues.map(([a,b])=>[a,b].sort().join(''))).size<10)continue
    const fact=([a,b,o])=>name(a)+ops[o]+name(b)
    const valid=[]
    function visit(order,rest){
      if(rest.length){for(const i of rest)visit([...order,i],rest.filter(j=>i!==j));return}
      const errors=clues.filter(([a,b,o])=>{
        const d=order.indexOf(b)-order.indexOf(a)
        return ![d>0,d===1,Math.abs(d)===1,Math.abs(d)!==1][o]
      })
      if(errors.length===2)valid.push(order)
    }
    visit([],seq(7))
    if(valid.length<13||valid.length>65)continue
    const target=rand(7)
    const positions=[...new Set(valid.map(order=>order.indexOf(target)))].sort()
    if(positions.length<2||positions.length>5||pack(positions)===15)continue
    return make('含错证词','A–G 排一列。X<Y 指 X 在 Y 左边，X+Y 指 X 紧挨在 Y 左边，X~Y 相邻，X!Y 不相邻。'+clues.map(fact).join('，')+'。恰有两条为假。求合法排列数、'+name(target)+' 所有可能位置的集合码（左起第1位对应1）。',
      [valid.length,pack(positions)],'逐排列核对 10 条，只保留恰好 8 条成立的。可行位置是 '+positions.map(i=>i+1)+'，例如 '+names(valid[0])+'。')
  }
}
function knowledge(rand,take){
  const candidates=seq(486).map(i=>111+Math.floor(i/81)*100+Math.floor(i/9)%9*10+i%9)
  const count=(xs,w,i)=>xs.filter(v=>String(v)[i]===String(w)[i]).length
  for(let attempt=0;attempt<2000;attempt++){
    const worlds=take(486,26).map(i=>candidates[i]).sort()
    const group=(w,i)=>worlds.filter(v=>String(v)[i]===String(w)[i])
    const a=worlds.filter(w=>count(worlds,w,0)>1&&group(w,0).every(v=>count(worlds,v,1)>1&&count(worlds,v,2)>1))
    const b=a.filter(w=>count(a,w,1)>1&&a.filter(v=>String(v)[1]===String(w)[1]).every(v=>count(a,v,2)>1))
    const c=b.filter(w=>count(b,w,2)===1)
    const d=c.filter(w=>count(c,w,0)===1)
    if(a.length===worlds.length||b.length===a.length||c.length<3||d.length<1||d.length===c.length)continue
    return make('多轮公共知识','候选数 '+worlds+'。甲乙丙仅分别知百十个位，均理性，规则共同知识。依次公开真话，知道指确定整个数。甲“我不知道，且确定乙丙起初都不知道”。乙“听完甲后我仍不知道，且确定此时丙不知道”。丙“听完乙后我知道了”。甲“现在我也知道了”。求丙说完、甲最后说完时剩余候选各自之和。',
      [sum(c),sum(d)],'按每句发言前的可能世界判断知识，依次剩余 '+[a,b,c,d].map(v=>'['+v+']').join(' → ')+'。')
  }
}
function game(rand,take){
  for(let attempt=0;attempt<2000;attempt++){
    const n=11,edges=Array.from(new Set(seq(13).map(()=>names(take(n,2).sort((a,b)=>a-b)))))
    if(edges.length<11)continue
    const blocked=seq(n).map(i=>pack(seq(n).filter(j=>j===i||edges.some(e=>e.includes(name(i))&&e.includes(name(j))))))
    if(blocked.some(m=>bits(m).length<2))continue
    const memo=new Map([[0,0]])
    // Positive = win in k moves, negative = loss in k.
    function solve(m){
      if(memo.has(m))return memo.get(m)
      const replies=bits(m).map(i=>solve(m&~blocked[i]))
      const w=replies.filter(x=>x<=0)
      const v=w.length?1-Math.max(...w):-1-Math.max(...replies)
      memo.set(m,v);return v
    }
    const all=(1<<n)-1,depth=solve(all),wins=seq(n).filter(i=>solve(all&~blocked[i])<=0)
    if(depth<3||wins.length<2||wins.length>7)continue
    const alt=rand(n),after=all&~blocked[alt]
    const counter=bits(after).filter(i=>solve(after&~blocked[i])<=0)
    if(!counter.length)continue
    return make('对抗博弈','无向图 A–K，边 '+edges+'。两人轮流选一个剩余点并删除它和它的所有邻点，无点可选者输。求所有能保证取胜的首选点集合码，以及若先手指定选'+name(alt)+'，后手所有能保证取胜的回应点集合码。',
      [pack(wins),pack(counter)],'空图为负。能走到负局面的点为胜着，胜方取最短，败方尽量拖延。A–K 各首选后，对手的带符号步数（正胜负败）为 '+seq(n).map(i=>solve(all&~blocked[i]))+'。指定首选后的制胜回应为 '+names(counter)+'。')
  }
}
function lies(rand,take){
  for(let attempt=0;attempt<2000;attempt++){
    const rows=take(32,6).sort((a,b)=>a-b)
    const masks=seq(5).map(j=>pack(seq(6).filter(i=>rows[i]>>j&1)))
    if(masks.some(m=>m===63||m===0))continue
    const cache=new Map()
    // a has no mismatches, b already has one. A query may repeat.
    function can(a,b,h){
      if(((a|b)&((a|b)-1))===0)return true
      if((h+1)*bits(a).length+bits(b).length>2**h)return false
      const id=(h<<12)+(a<<6)+b
      if(!cache.has(id))cache.set(id,masks.some(m=>both(a,b,h,m)))
      return cache.get(id)
    }
    function both(a,b,h,m){
      return [m,63^m].every(t=>can(a&t,(b&t)|(a&~t),h-1))
    }
    const costs=masks.map(m=>seq(15).find(i=>both(63,0,i+1,m))+1)
    const best=Math.min(...costs),first=seq(5).filter(i=>costs[i]===best)
    if(!best||first.length===5)continue
    return make('容错决策树','未知数属于 '+rows+'。每次可自适应询问其一个二进制位（A–E 对应从低到高的第0–4位，可重复），整局回答至多有一次被对手故意翻转。须保证唯一确定。求最坏情况下最少询问数、所有可达此最优值的首问位集合码。',
      [best,pack(first)],'分别记录尚未出错和已错一次的候选。对每种回答，只保留累计至多错一次的候选，检查剩余深度是否能区分。固定 A–E 为首问时至少需 '+costs+' 次。')
  }
}
function adjust(rand){
  // A..H, U, S, X and Y. X -> Y is already cut.
  const label='ABCDEFGHUSXY'
  for(let attempt=0;attempt<2000;attempt++){
    const edges=[]
    const order=[0,1,8,2,3,4,5,6,7,9,10,11]
    for(let i=0;i<9;i++)for(let j=i+1;j<12;j++){
      if(rand(100)<(j>=9?28:22))edges.push([order[i],order[j]])
    }
    if(![8,9,10,11].every(v=>edges.filter(e=>e.includes(v)).length>=2))continue
    function separated(mask){
      let anc=mask|3072
      for(const [a,b] of edges.slice().reverse())if(anc>>b&1)anc|=1<<a
      const adj=seq(12).map(()=>0)
      for(const j of bits(anc)){
        const family=pack(edges.filter(e=>e[1]===j).map(e=>e[0]))|(1<<j)
        for(const v of bits(family))adj[v]|=family
      }
      let seen=0,next=1024
      while(next!==seen){seen=next;for(const v of bits(seen))next|=adj[v]&~mask}
      return !(seen&2048)
    }
    const valid=seq(256).filter(m=>separated(m|512))
    if(valid.length<9||valid.length>70)continue
    const minimal=valid.filter(m=>!valid.some(v=>v!==m&&(v&m)===v))
    if(minimal.length<2||!seq(256).some(m=>!valid.includes(m)&&separated(m)))continue
    const dag=edges.map(([a,b])=>label[a]+label[b])
    return make('选择偏差','DAG 仅含 XY 及 '+dag+'，AB 表 A→B。U 不可观测，S 已被条件化。删除 XY 边后，有多少个 Z⊆{A,…,H} 使 X 与 Y 给定 Z∪{S} 时 d-分离？再求其中所有按包含关系极小的 Z 的并集码。',
      [valid.length,minimal.reduce((u,v)=>u|v,0)],'在 X、Y、S、Z 的祖先图上道德化，移除 S、Z 后检查 X、Y 连通性。极小集有 '+minimal.map(m=>names(bits(m)))+'。')
  }
}
function permutation(rand){
  for(let attempt=0;attempt<2000;attempt++){
    const data=seq(3).map(()=>seq(10).map(()=>rand(11)-5))
    const obs=data.map(row=>Math.abs(sum(row)))
    if(!(obs[0]>obs[1]&&obs[1]>obs[2]&&obs[1]>=7))continue
    const hist=[0,0,0]
    for(let m=0;m<1024;m++){
      const stats=data.map(row=>Math.abs(sum(row.map((v,i)=>(m>>i&1)?-v:v))))
      for(let j=0;j<3;j++)if(Math.max(...stats.slice(j))>=obs[j])hist[j]++
    }
    if(hist[0]<30||hist[1]<hist[0]+30||hist[1]>740)continue
    return make('逐步随机化检验','10 个独立训练种子上三项指标的配对差按相同顺序为 '+data.map(v=>'['+v+']').join('、')+'。每个种子独立翻号，同一种子三指标同步。统计量为各指标差之和的绝对值，观测值已按降序排列。遍历全部 1024 种翻法，求三项最大值≥第一项观测值的次数、后两项最大值≥第二项观测值的次数。',
      hist.slice(0,2),'观测值为 '+obs+'。保留指标同步性，逐步移除前一指标，各步未做单调化的尾部计数分别为 '+hist+'。')
  }
}
function offpolicy(rand,take){
  for(let attempt=0;attempt<2000;attempt++){
    const [a,b]=take(5,2).map(x=>x+1).sort((i,j)=>i-j)
    if(b-a<2||a+b===6)continue
    const r=seq(4).map(()=>rand(8)+1)
    const weights=[a,b].map(p=>[(6-p)**2,(6-p)*p,p*(6-p),p*p])
    const joint=r.map((_,i)=>weights[0][i]+weights[1][i])
    const marginal=[(12-a-b)**2,(12-a-b)*(a+b),(12-a-b)*(a+b),(a+b)**2]
    let n=0,d=1
    for(let i=0;i<4;i++){
      const m=marginal[i]
      n=n*m+r[i]*joint[i]*d;d*=m
    }
    const ans=frac(Math.abs(2*n-sum(r)*d),4*d)
    if(!ans[0]||ans[1]<40)continue
    return make('离策略评估','行为策略每回合等概率抽一次 p='+a+'/6 或 '+b+'/6，给定 p 后独立做两次 Bernoulli(p) 动作。轨迹 00、01、10、11 的回报依次 '+r+'。目标策略两次独立且 p=1/2。分析员对每条回报乘以目标轨迹概率再除以两个行为动作的无条件边缘概率之积，取样本均值。求该估计的绝对偏差的最简分子、分母。',
      ans,'四轨迹的行为联合概率依次为 ['+joint+']/72，边缘乘积依次为 ['+marginal+']/144。按真实联合概率求加权期望，再减去四个回报的均值，取绝对值。')
  }
}
function stopping(rand){
  const n=10+rand(4),up=3+rand(3),down=2+rand(3),s=1+rand(3),f=1+rand(3)
  const rise=(a,t)=>t?rise(a,t-1)*(a+t-1):1
  const denom=rise(s+f,n)
  function prob(t,w){
    const net=w*2-t
    if(net>=up)return rise(s,w)*rise(f,t-w)*rise(s+f+t,n-t)
    if(net<=-down||t===n)return 0
    return prob(t+1,w+1)+prob(t+1,w)
  }
  const ans=frac(prob(0,0),denom)
  return make('贝叶斯序贯试验','p 只抽一次，先验 Beta('+s+','+f+')。给定 p，逐次独立试验，成功概率 p。净分从 0 起，成功加 1，失败减 1。首次到 +'+up+' 或 −'+down+' 即停，最多 '+n+' 次。求在上限内（含最后一次）先触及正边界的先验预测概率的最简分子、分母。',
    ans,'累计 w 胜、l 负且未停时，下次成功概率为 ('+s+'+w)/('+(s+f)+'+w+l)。正边界取 1，负边界及到期未达取 0，逐步倒推并约分。')
}
const memo=new Map()
export function probeSheet(k){
  if(memo.has(k))return memo.get(k)
  let state=35719+k*317
  function rand(n){
    state=(Math.imul(state,1664525)+1013904223)>>>0
    return Math.floor(state/4294967296*n)
  }
  function take(n,d){
    const a=seq(n)
    return seq(d).map(()=>a.splice(rand(a.length),1)[0])
  }
  const items=[ordered,knowledge,game,lies,adjust,permutation,offpolicy,stopping].map((fn,i)=>({
    ...fn(rand,take),tier:i<4?'逻辑推理':'科研推断'
  }))
  if(items.some(x=>!x.answer))throw Error('未能生成完整试卷')
  const prompt='独立答题，禁用工具。只回16个十进制非负整数，按题号每题两个，全部用英文逗号隔开，禁止解释。集合码为成员权重之和，A起或位置1起依次为1,2,4,8,…。\n'+items.map((q,i)=>i+1+'.'+q.question).join('\n')
  const result={items,prompt}
  memo.set(k,result)
  return result
}
