import {data} from './open-data.mjs'

const notes=[
  ['真假话网络','Oakley 与 Millie 真假相反，Kristian 必说谎。Disha 两种取值都可行。Alexis 为假且 Marina 与 Disha 互补，故 Crista 为真。'],
  ['栈错误定位','逐字符核对输入和栈。第 36 步应读取 >，题中却读取 ]。'],
  ['布尔表达式','A、C、E 可由最外层条件排除。D 两侧都为假。B 右侧的第二个合取式为真，左侧三重否定后为真。'],
  ['八人属性排位','对每个属性分配唯一位置，逐条加入 53 条线索。第 7 位有解，禁止该位置后整个约束组无解。'],
  ['概率分布极值','p ≤ 1/4 时特征函数非负，傅里叶反演给出零点质量最大。超过该值时取系数为连续的 2 的幂，零点概率 (1−2p)ⁿ 最终低于所有可取值的平均概率。'],
  ['马尔可夫熵率','稳态权重与度数成正比。按 12、20、8 为权重对 log₂3、log₂5、log₂8 加权平均，得到 2.23645 比特。'],
  ['假设检验','比较 0.68√((n−2)/(1−0.68²)) 与自由度 n−2 的双侧 t 临界值。n=8 时尚未拒绝，n=9 首次拒绝。'],
  ['三星轨道几何','利用质心和轨道对称性，OP₂/L 为 242√((cos(11.6°)/3)²+sin²(11.6°))，距离比约 1.56465。']
]
const items=data.map((q,i)=>({...q,tier:i<4?'逻辑推理':'科研推断',topic:notes[i][0],why:notes[i][1]}))
const format='Solve all 8 independent problems without tools. Give only one line with 8 answers in order, separated by |. Q1: three comma-separated words. Q2: number or No. Q3: option letter. Q4: position number. Q5-Q7: one option letter each. Q8: just the number to 3 significant figures. No explanations or labels.'
const prompt=format+'\n\n'+items.map((q,i)=>'Q'+(i+1)+'\n'+q.question).join('\n\n')+'\n\n'+format
export function openSheet(){return {items,prompt}}

const formats=[/^(?:yes|no|unknown)(?:,(?:yes|no|unknown)){2}$/, /^(?:No|\d{1,4})$/, /^[A-E]$/, /^\d{1,3}$/, /^[A-J]$/, /^[A-J]$/, /^[A-J]$/, /^-?\d{1,9}(?:\.\d{1,12})?$/]
function normalize(s,i){
  s=s.trim()
  if(i===0)return s.toLowerCase().replace(/^<([^<>]+)>$/,'$1').replace(/\s*,\s*/g,',').trim()
  if(i===1&&/^no$/i.test(s))return 'No'
  if(i===2||i>=4&&i<=6)return s.toUpperCase().replace(/^\(([A-J])\)$/,'$1')
  if(formats[i]?.test(s))return String(Number(s))
  return s
}
export function gradeOpen(raw){
  const parts=raw.trim().split('|')
  const answers=parts.map(normalize)
  if(parts.length!==8||answers.some((s,i)=>!formats[i].test(s)))return {valid:false,answers:[],hits:[],score:null,logic:null,research:null}
  const hits=items.map((q,i)=>q.answer===answers[i])
  const half=start=>hits.slice(start,start+4).filter(Boolean).length*25
  const logic=half(0),research=half(4)
  return {valid:true,answers,hits,score:(logic+research)/2,logic,research}
}
