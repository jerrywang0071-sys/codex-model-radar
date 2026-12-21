// Self-contained generators. The model receives only prompt, never the checks or solution notes.
const range=n=>Array.from({length:n},(_,i)=>i)
const letters='ABCDEFGH'
const names=xs=>xs.map(j=>letters[j]).join('')
const mask=xs=>xs.reduce((v,i)=>v|(1<<i),0)
const bits=(x,n=8)=>range(n).filter(i=>x>>i&1)
const has=(v,i)=>Boolean(v>>i&1)
const sum=a=>a.reduce((x,y)=>x+y,0)
function random(seed){
  let x=seed
  return n=>{x=(Math.imul(1664525,x)+1013904223)>>>0;return Math.floor(n*x/4294967296)}
}
function draw(r,n,k){
  const pool=range(n)
  return range(k).map(()=>pool.splice(r(pool.length),1)[0])
}
function generate(build){
  for(let j=0;j<5000;j++){const result=build();if(result)return result}
  throw Error('未找到符合约束的题目')
}
const problem=(topic,question,answer,why,data)=>({topic,question,answer,why,data})

function speakers(r){
  return generate(()=>{
    const rules=range(8).map((_,i)=>[draw(r,7,3).map(j=>j>=i?j+1:j).sort(),r(3)])
    const valid=range(256).filter(m=>rules.every(([group,k],i)=>has(m,i)===(group.filter(j=>has(m,j)).length===k)))
    if(valid.length<3||valid.length>8)return
    const fixed=valid.reduce((a,b)=>a&b)
    if(!fixed)return
    const claims=rules.map(([g,k])=>names(g)+'='+k).join('，')
    return problem('自指约束','A–H 各说一句，按人顺序为 '+claims+'。XYZ=k 表示三人中恰有 k 人说真话。求所有自洽分配的真话者集合码之和、所有分配中恒真者的集合码。',[sum(valid),fixed],
      '将每人的真假与本人断言的真值逐一比对，所有可行真话者集合为 '+valid.map(m=>names(bits(m))||'空集').join('、')+'。取交集得到 '+names(bits(fixed))+'。',{rules})
  })
}
function knowledge(r){
  return generate(()=>{
    const pairs=draw(r,30,14).map(v=>10*(1+Math.floor(v/6))+v%6+1).sort((x,y)=>x-y)
    const key=(x,i)=>i===1?x%10:Math.floor(x/10)
    const knows=(x,i,set)=>set.filter(y=>key(x,i)===key(y,i)).length===1
    const a=pairs.filter(x=>!knows(x,0,pairs)&&pairs.filter(y=>key(x,0)===key(y,0)).every(y=>!knows(y,1,pairs)))
    const b=a.filter(x=>knows(x,1,a))
    const c=b.filter(x=>knows(x,0,b))
    if(c.length<2||a.length<6||b.length===c.length)return
    return problem('公共知识','候选数 '+pairs+'。甲只知十位，乙只知个位，均完美推理，规则与候选是共同知识。依次公开真话。甲“我不知道数，且确定乙起初也不知道”。乙“我现在知道了”。甲“我现在也知道了”。分别求第二句、第三句后剩余候选数值之和。',[sum(b),sum(c)],
      '先排除原本唯一的十位以及可能遇到唯一个位的整行。三次公开发言后分别剩下 ['+a+']、['+b+']、['+c+']。',{pairs})
  })
}
function counterexample(r){
  const edges=[[0,3],[1,3],[1,4],[2,5],[4,6],[3,7]]
  return generate(()=>{
    const [i,j,k,l,m,n,o,p]=draw(r,8,8)
    let total=0,first
    function walk(seq,used){
      if(seq.length===8){
        const pos=a=>seq.indexOf(a)
        if((pos(i)<pos(j))!==(pos(k)<pos(l))||Math.abs(pos(m)-pos(n))===1)return
        if(pos(o)<pos(p)&&pos(3)<pos(5)){
          total++
          first??=seq.map(t=>t+1).join('')
        }
        return
      }
      for(let t=0;t<8;t++)if(!has(used,t)&&!edges.some(([u,v])=>v===t&&!has(used,u)))walk([...seq,t],used|1<<t)
    }
    walk([],0)
    if(total<12||total>120)return
    return problem('最小反例','全排列12345678，< 指出现在前。要求1<4，2<4，2<5，3<6，5<7，4<8，且('+ (i+1)+'<'+(j+1)+')⇔('+(k+1)+'<'+(l+1)+')，'+(m+1)+'与'+(n+1)+'不相邻。命题“若'+(o+1)+'<'+(p+1)+'则6<4”的反例有几个？字典序最小反例写成八位数。',[total,+first],
      '反例必须同时满足前件和 4<6。按可选的最小编号依次扩展拓扑序，再筛双条件和不相邻条件。首个可行序列为 '+first+'，共 '+total+' 个。',{edges,indices:[i,j,k,l,m,n,o,p]})
  })
}
function decision(r){
  return generate(()=>{
    const rows=draw(r,128,10).sort((a,b)=>a-b),cost=range(7).map(()=>1+r(4))
    const memo=new Map()
    function root(set){
      return cost.map((c,i)=>{
        const yes=set.filter(x=>has(x,i)),no=set.filter(x=>!has(x,i))
        return !yes.length||!no.length?Infinity:c+Math.max(solve(yes),solve(no))
      })
    }
    function solve(set){
      if(set.length<2)return 0
      const key=set.join()
      if(!memo.has(key))memo.set(key,Math.min(...root(set)))
      return memo.get(key)
    }
    const costs=root(rows),best=Math.min(...costs),winners=range(7).filter(i=>costs[i]===best)
    if(!costs.every(Number.isFinite)||winners.length<2||winners.length>4)return
    return problem('自适应决策','未知数取自 '+rows+'。实验 A–G 分别可读其二进制从低到高第0–6位，费用依次 '+cost+'。可根据已读结果选下一实验，须唯一确定该数。求最低最坏总费用、所有能达最优的首实验集合码。',[best,mask(winners)],
      '对每个候选集取本次费用加左右子集最优费用的较大值，再对实验取最小值。A–G 作为首选的最坏费用分别为 '+costs+'，最优首选 '+names(winners)+'。',{rows,cost})
  })
}

// D-separation via ancestral moralization, after cutting all arrows out of X.
function adjust(edges,condition){
  const keep=new Set([7,8,...bits(condition,7)])
  for(let j=8;j>=0;j--)if(keep.has(j))for(const [s,t] of edges)if(t===j)keep.add(s)
  const graph=range(9).map(()=>new Set())
  for(const t of keep){
    const family=[t,...edges.filter(e=>e[1]===t).map(e=>e[0])]
    for(const i of family)for(const j of family)graph[i].add(j)
  }
  const reach=new Set([7])
  for(const i of reach)for(const j of graph[i])if(!has(condition,j))reach.add(j)
  return !reach.has(8)
}
function causal(r){
  return generate(()=>{
    const edges=[]
    for(let i=0;i<7;i++)for(let j=i+1;j<9;j++)if(r(100)<(j<7?30:39))edges.push([i,j])
    if(edges.length>15||new Set(edges.flat()).size!==9)return
    const valid=range(128).filter(m=>adjust(edges,m))
    const minimal=valid.filter(m=>!valid.some(x=>x!==m&&(x&m)===x))
    if(minimal.length<2||minimal.length>5||valid.length<7||valid.length>65)return
    if(!valid.some(x=>bits(127^x).some(i=>!valid.includes(x|1<<i))))return
    const label=i=>'ABCDEFGXY'[i]
    const dag=edges.map(([i,j])=>label(i)+'→'+label(j)).join('，')
    return problem('因果识别','DAG 仅含 X→Y，'+dag+'。A–G 均为处理前变量。删 X→Y 后，使 X 与 Y d-分离的调整集有几个（含所有合格超集）？取其中没有合格真子集的那些集合，求它们的并集码。',[valid.length,minimal.reduce((a,b)=>a|b,0)],
      '对每个候选集合取 X、Y 与集合的祖先图，道德化后移除条件变量，检查连通性。合格集合共 '+valid.length+' 个，其中不含更小合格子集的有 '+minimal.map(x=>names(bits(x))).join('、')+'。额外调整可能打开碰撞路径。',{edges})
  })
}
function paired(r){
  return generate(()=>{
    const data=range(2).map(()=>range(9).map(()=>1+r(8)).map(v=>r(5)<2?-v:v))
    const threshold=Math.abs(sum(data[0]))
    const tails=[0,0]
    for(let m=0;m<512;m++){
      const [a,b]=data.map(xs=>Math.abs(sum(xs.map((v,i)=>has(m,i)?-v:v))))
      if(a>=threshold)tails[0]++
      if(Math.max(a,b)>=threshold)tails[1]++
    }
    if(tails[0]<8||tails[0]>96||tails[1]<=tails[0]+8||tails[1]>192)return
    return problem('配对检验','两种 MAPPO 方法在9对独立训练种子上，两个指标的同序配对差为 ['+data[0]+']、['+data[1]+']。零假设下每对可独立交换方法标签，两指标同步。统计量为差和的绝对值。以指标1原统计量为阈值，512种交换中指标1达标、两指标最大值达标各有几种？均含等号。',tails,
      '以训练种子对为交换单位，两个指标共用同一个符号向量。阈值为 '+threshold+'，原始双侧尾概率为 '+tails[0]+'/512，同时考虑两个指标后为 '+tails[1]+'/512。',{data})
  })
}
function weights(k){
  const [a,b]=[[2,7],[3,8],[1,5],[3,10],[2,9],[4,11],[3,11]][k]
  const c=b-a,s=a*a+c*c
  // Second moments of reward times new/old likelihood ratios.
  const num=b*b*(s*s-4*a*a*c*c),den=16*a*a*c*c*s
  const gcd=(x,y)=>y?gcd(y,x%y):x,g=gcd(num,den)
  return problem('离策略评估','两智能体均选0或1，共享公平随机位Z。给定Z，旧策略动作条件独立，各取1概率在Z=0时为'+a+'/'+b+'，在Z=1时为'+c+'/'+b+'。新策略给定Z时独立且均匀，Z分布不变。动作相同奖1，否则0。旧分布单样本下，令U=奖励×给定Z的联合动作概率比，V=奖励×边缘化Z后的联合动作概率比（比值均为新/旧）。求Var(U)−Var(V)。答最简分子、分母。',[num/g,den/g],
    '两种未归一化重要性估计的期望均为 1/2。令 p='+a+'/'+b+'，q=1−p。二阶矩分别为 (1/p²+1/q²)/16 和 1/[4(p²+q²)]。相减约分即可。联合动作的边缘分布保留了共享随机位带来的相关性。',{a,b})
}
function ablation(r){
  return generate(()=>{
    const table=range(3).map(()=>{
      const base=5+r(7),a=7+r(8),b=7+r(8)
      return [base,base+a,base+b,base+Math.max(a,b)+4+r(10)]
    })
    const bounds=table.map(([w,a,b,t])=>[Math.max(0,t-a-b+w),t-Math.max(a,b)])
    const target=range(3).map(i=>bounds[i][0]+r(bounds[i][1]-bounds[i][0]+1))
    const different=sum(table.map(([w,a,b,t],i)=>2*t-a-b-2*target[i]))
    const options=[]
    for(let a=0;a<=bounds[0][1];a++)for(let b=a;b<=bounds[1][1];b++){
      const c=sum(target)-a-b
      if(a>=bounds[0][0]&&b>=bounds[1][0]&&c>=bounds[2][0]&&c<=bounds[2][1])options.push([a,b,c])
    }
    options.sort((x,y)=>score(x)-score(y))
    function score([a,b,c]){return a+2*b+4*c}
    if(options.length<7||score(options.at(-1))-score(options[0])<9)return
    return problem('消融识别','三张地图各40个配对场景，胜负二值，同一场景加任一模块均不会由胜变负。各图按无、仅A、仅B、A+B的胜场为 '+table.map(row=>'['+row+']').join('')+'。跨图共'+different+'个场景的仅A与仅B胜负不同。令Si为第i图仅A+B获胜而其余三种都败的场景数。已知S1≤S2，问S1+2S2+4S3的可达最小、最大值。',[score(options[0]),score(options.at(-1))],
      '记四个胜场为 w,a,b,t。单调性给出 max(0,t−a−b+w) ≤ S ≤ t−max(a,b)。两单模块胜负不同的场景数为 2t−a−b−2S。合并三图约束得到 ΣS='+sum(target)+'。最小和最大分别由 ['+options[0]+'] 和 ['+options.at(-1)+'] 达到。',{table,different})
  })
}
const cache=new Map()
export function focusSheet(k){
  if(cache.has(k))return cache.get(k)
  const r=random(97361+k*1757)
  const items=[speakers(r),knowledge(r),counterexample(r),decision(r),causal(r),paired(r),weights(k),ablation(r)]
  items.forEach((item,i)=>item.tier=i<4?'逻辑推理':'科研推断')
  const prompt='独立解题，禁止工具。每题按顺序给两个十进制非负整数，共16个，英文逗号分隔，不加解释。集合码为成员对应权重之和，A至H依次为1,2,4,8,16,32,64,128。\n'+items.map((x,i)=>(i+1)+'.'+x.question).join('\n')
  cache.set(k,{items,prompt})
  return cache.get(k)
}
