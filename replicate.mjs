// Parallel, paired forms. Only prompt is sent. The two vectors are correlated
// within a call, so the observation used for inference is the entire form.
export const pilotProtocol='paired-marginals-v1'
export const protocol='paired-marginals-v2'
const alphabet='ABCDEFGHIJKLMNOP'
const range=n=>Array.from({length:n},(_,i)=>i)
const ids=range(16)
export function random(seed){
  let s=seed>>>0
  return n=>{
    s=(s+0x6d2b79f5)>>>0
    let z=Math.imul(s^(s>>>15),1|s)
    z^=z+Math.imul(z^(z>>>7),61|z)
    return Math.floor(((z^(z>>>14))>>>0)*n/4294967296)
  }
}
export function shuffle(values,rng){
  const copy=values.slice()
  for(let i=copy.length-1;i>0;i--){
    const j=rng(i+1)
    ;[copy[i],copy[j]]=[copy[j],copy[i]]
  }
  return copy
}
function bits(v){let n=0;for(;v;v&=v-1)n++;return n}
const possible=range(1<<16).filter(v=>bits(v)===8)
const letters=m=>ids.filter(i=>m&(1<<i)).map(i=>alphabet[i]).join('')
const sum=a=>a.reduce((x,y)=>x+y,0)
const rms=a=>Math.sqrt(sum(a.map(x=>x*x))/a.length)
const cache=new Map()

function instance(rng,research,pilot){
  // Logic clues constrain a count to one side of a threshold.
  // Two independent laboratories have a latent sign reversal per laboratory.
  for(let attempt=0;attempt<500;attempt++){
    const truth=possible[rng(possible.length)]
    const flip=[rng(5)===0,rng(5)===0]
    const clues=[]
    while(clues.length<(research?14:pilot?11:7)){
      const mask=shuffle(ids,rng).slice(0,5).reduce((v,i)=>v|(1<<i),0)
      if(clues.some(c=>c.mask===mask))continue
      const lab=clues.length<7?0:1
      const sign=bits(truth&mask)>=3
      const positive=research?(sign!==flip[lab])!==(rng(10)===0):sign
      clues.push({mask,positive,lab})
    }
    if(clues.reduce((u,c)=>u|c.mask,0)!==65535)continue
    const hits=ids.map(()=>0)
    let total=0
    for(const m of possible){
      let a=0,b=0
      for(const {mask,lab,positive} of clues){
        if((bits(m&mask)>=3)!==positive){
          if(lab)b++
          else a++
          if(!research)break
        }
      }
      if(!research&&a+b)continue
      // Omit the common denominator 5*10^7 in both labs.
      const weight=research?(4*9**(7-a)+9**a)*(4*9**(7-b)+9**b):1
      total+=weight
      for(const i of ids)if(m&(1<<i))hits[i]+=weight
    }
    if(!research&&(pilot?(total<45||total>340):(total<360||total>1400)))continue
    const target=hits.map(h=>100*h/total)
    const baseline=rms(target.map(p=>p-50))
    if(baseline<(research?10:17)||baseline>(research?24:33))continue
    const show=cs=>cs.map(c=>letters(c.mask)+(c.positive?'+':'-')).join(' ')
    const question=research?'科研：两实验室各测七组。每个实验室独立有20%概率把本室全部信号反转，随后每条读数再独立有10%概率翻转。观测为 甲 '+show(clues.slice(0,7))+' 乙 '+show(clues.slice(7)):
      '逻辑：所有线索无误。'+show(clues)
    return {clues,question,target,baseline,total}
  }
  throw Error('未生成有效题面')
}
export function paper(seed){
  if(!Number.isInteger(seed)||seed<0||seed>9999)throw Error('无效卷号')
  if(cache.has(seed))return cache.get(seed)
  const rng=random(0x6c12d49b+Math.imul(seed,0x09ff12eb))
  const items=[instance(rng,false,seed===0),instance(rng,true,seed===0)]
  const instruction=seed===0?'无工具快速估计，不必穷举、证明或追求精确。':
    '无工具快速近似推断。只做一轮粗估，禁止枚举、逐状态求和和反复核算，直接提交最佳估计。'
  const prompt=instruction+'两题独立，各自从A到P共16项中等概率选8项为真。每串五字母中至少3真则原信号为+，否则为-。给定各题观测，估计A至P逐项为真的后验概率（整数百分数，按均方根误差评分）。只回两组各16个空格分隔的0到100整数，用 | 隔开。\n'+items.map(q=>q.question).join('\n')
  const form={items,prompt}
  cache.set(seed,form)
  return form
}
export function gradeForm(seed,raw){
  const parts=raw.trim().replace(/^`+|`+$/g,'').trim().split(/\s*[|｜]\s*/)
  const answers=parts.map(part=>part.trim().split(/[\s,，]+/))
  if(answers.length!==2||answers.some(a=>a.length!==16||a.some(v=>!/^\d{1,3}$/.test(v)||Number(v)>100)))return {valid:false}
  const vectors=answers.map(a=>a.map(Number))
  const scores=paper(seed).items.map(({target,baseline},i)=>{
    const error=rms(target.map((p,k)=>vectors[i][k]-p))
    return 100*(1-error/baseline)
  })
  return {valid:true,answers:vectors,logic:scores[0],research:scores[1],score:sum(scores)/2}
}
