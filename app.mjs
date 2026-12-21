import {tiebreak} from './tiebreak.mjs'
import {budgets,preview} from './capacity.mjs'
import {summarize,combos} from './stability.mjs'
import {paper} from './replicate.mjs'
import {models,levels,sheet,layered,focus,published,probe,mixed,signal,frontier,frustrated,frustrated10,strictBanks,version,form,analysis,paired,coverage,isTimeout,multiRoundSummary,roundRule,comparableRounds,completeTokens,completionMs,speedRanking,performanceRanking,multiRoundRanking,scoreMargin} from './quiz.mjs'
const $=id=>document.getElementById(id)
const colors=['#2870ea','#8150dd','#009977','#d7800d','#df507d','#078fae']
const icons={
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  token:'<ellipse cx="12" cy="6.5" rx="8" ry="3.5"/><path d="M4 6.5v5c0 5 16 5 16 0v-5M4 12v5c0 5 16 5 16 0v-5"/>',
  check:'<path stroke-width="2.7" d="m5 12 5 5L20 7"/>',
  moon:'<path d="M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z"/>',
  sun:'<circle cx="12" cy="12" r="4.5"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>',
  astra:'<path fill="currentColor" stroke="none" d="M12 0q1.4 10.5 12 12-10.6 1.5-12 12Q10.5 13.5 0 12 10.5 10.5 12 0"/>',
  copy:'<rect x="8" y="8" width="13" height="13" rx="3"/><path d="M5 16H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v1"/>',
  run:'<path d="M6 4.5q0-2 2-1l12 7.5q1.6 1 0 2L8 20.5q-2 1-2-1z" stroke="none" fill="currentColor"/>',
  x:'<path d="M5 5l14 14M19 5 5 19"/>',
  trophy:'<path d="M6 3h12v6a6 6 0 1 1-12 0ZM6 5H2q0 7 5 7m11-7h4q0 7-5 7m-5 3v5m-4 1h8"/>',
  bolt:'<path d="M13.5 2 4 14h7l-1 8 10-13h-7z"/>',
  calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/>'
}
const icon=(name,n=17)=>'<svg width="'+n+'" height="'+n+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[name]+'</svg>'
const num=n=>Number.isFinite(n)?n.toLocaleString('en-US'):'未知'
const tokenLabel=r=>completeTokens(r)?num(r.usage.totalTokens):r.usage?.totalTokens?'≥'+num(r.usage.totalTokens):'未知'
const stamp=t=>new Intl.DateTimeFormat('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}).format(t)
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const btn=(a,t,c='',extra='')=>'<button class="'+c+'" data-action="'+a+'" '+extra+'>'+t+'</button>'
const dot=i=>'<i class="dot" style="--c:'+colors[i]+'"></i>'
const select=(id,entries,selected)=>'<div class="select"><select id="'+id+'" aria-label="'+({measure:'全档对比指标',metric:'曲线指标',cap:'单批软预算',target:'目标轮次',parallel:'并发检测上限'}[id])+'">'+entries.map(([v,t])=>'<option value="'+v+'" '+(v==selected?'selected':'')+'>'+t+'</option>').join('')+'</select></div>'
const badge=(name,c)=>'<span class="badge" style="--c:'+c+'">'+icon(name,20)+'</span>'
const all=models.map((_,i)=>i)
let rows=[],extras=[],job,round=1,level='high',visible=new Set(all),metric='score',graph='compare',draft,latest=1,online=false
let trials=[],anchor=9,excludedRounds=new Set()
const path=()=>['tasks','history','stability'].includes(location.hash.slice(1))?location.hash.slice(1):'overview'
const inRound=()=>rows.filter(r=>r.round===round)
const currentForm=()=>form(rows,round)
const bankLabel=bank=>bank===frustrated10?'阻挫V2':bank===frustrated?'阻挫极限':bank===frontier?'极限前沿':bank===signal?'高区分盲测':bank===mixed?'综合挑战':bank===probe?'推理盲测':bank===published?'公开基准':bank===focus?'逻辑与科研':bank===layered?'分层卷':'基础卷'
const focused=()=>[focus,published,probe,mixed,signal,...strictBanks].includes(currentForm().version)
const homeRound=()=>form(rows,latest).version===version?latest:latest+1
const marks=r=>[focus,published,probe,mixed,signal,...strictBanks].includes(r.version)&&r.valid?'<div class="marks"><span>逻辑 '+r.logic+'</span><span>科研 '+r.research+'</span></div>':''
const given=(r,i)=>{
 if(r.qTimeout?.[i])return '<small>超时计 0</small>'
 if(r.points)return (r.answers?esc(r.answers[i])+'<br><small>':'<small>')+r.points[i]+' 分'+(r.values?.[i]==null?'':' · 目标 '+r.values[i])+'</small>'
 if(r.checks)return r.checks[i].map((ok,j)=>'<span class="'+(ok?'good':'bad')+'">'+(ok?'✓':'✕')+(r.answers?' '+esc(r.answers[i][j]):' 第'+(j+1)+'项')+'</span>').join('<br>')
 return (r.hits[i]?'✓':'✕')+(r.answers?' '+esc(r.answers[i]):' 已清除')
}
const reason=q=>q.why?'<p class="solution">'+esc(q.why)+'</p>':''
function subjects(){
 if(!focused())return ''
 const items=sheet(currentForm().seed,currentForm().version).items,arr=selected(),half=items.length/2
 return '<section class="subjects">'+['逻辑推理','科研推断'].map((name,i)=>{
   const key=i?'research':'logic',group=items.slice(i*half,(i+1)*half)
   const best=arr.length?Math.max(...arr.map(r=>r[key])):null
   const winners=arr.filter(r=>r[key]===best)
   const info=winners.length?(winners.length===1?models[winners[0].model]:winners.length+' 组并列')+' · '+best+' 分':[focus,probe].includes(currentForm().version)?'4 题 · 8 个评分点':half+' 题 · 连续计分'
   return '<a href="#tasks"><div class="phead"><h2>'+icon(i?'bolt':'astra',19)+name+'</h2><small>权重 50%</small></div><p>'+group.map(q=>q.topic).join(' · ')+'</p><div class="phead"><b>'+info+'</b><span>查看题目 ›</span></div></a>'
 }).join('')+'</section>'
}
function comparison(){
 if(currentForm().version!==probe)return ''
 const result=paired(rows,selected().map(r=>r.model),level,round)
 if(!result)return ''
 const {summary,rounds,ties}=result
 const head=['模型','综合均分','逻辑均分','科研均分','答对评分点','总 Token','总耗时'].map(x=>'<th>'+x+'</th>').join('')
 const body=summary.map(r=>'<tr><td>'+dot(r.model)+models[r.model]+'</td><td><strong>'+r.score+'</strong></td><td>'+r.logic+'</td><td>'+r.research+'</td><td>'+r.correct+' / '+(16*rounds.length)+'</td><td>'+num(r.tokens)+'</td><td>'+(r.ms/1000).toFixed(1)+' 秒</td></tr>').join('')
 const record=summary.map(r=>models[r.model]+' '+r.wins+' 胜').join(' · ')+' · '+ties+' 平'
 return '<section class="panel breakdown"><div class="phead"><h2>同卷对比 · '+level+'</h2><span class="minor">第 '+rounds.join('、')+' 轮</span></div><div class="scroll"><table><thead><tr>'+head+'</tr></thead><tbody>'+body+'</tbody></table></div><p class="hint">'+record+'。仅计截至本轮双方都完成的盲测卷，每套参数只计首次配对。下方为单轮成绩。</p></section>'
}
function breakdown(){
 const arr=selected(),s=analysis(arr)
 if(!s.total)return ''
 const f=currentForm(),q=sheet(f.seed,f.version).items
 const summary=s.total<2?'至少需要两份同卷成绩':'最高与最低相差 '+s.gap+' 分 · '+(s.splitPoints!==null?s.splitPoints+' / '+q.length+' 题得分不同':s.splitChecks!==null?s.splitChecks+' / 16 个评分点有分歧':s.split+' / '+q.length+' 题有对有错')
 const head=q.map((x,i)=>'<th>'+x.topic+'<br><span class="minor">'+(x.tier||'')+'</span></th>').join('')
 const body=arr.map(r=>'<tr><td>'+dot(r.model)+btn('info-'+rows.indexOf(r),models[r.model])+'</td>'+r.hits.map((hit,i)=>'<td class="'+(hit?'good':r.points?.[i]>0?'':'bad')+'">'+given(r,i)+'</td>').join('')+'</tr>').join('')
 return '<section class="panel breakdown"><div class="phead"><h2>逐题对比</h2><span class="minor">'+summary+'</span></div><div class="scroll"><table><thead><tr><th>'+level+' · '+s.total+' 份</th>'+head+'</tr></thead><tbody>'+body+'</tbody></table></div><p class="hint">满分 '+s.perfect+' / '+s.total+' 份。仅统计当前档位所选的有效答卷，点击模型名可核对标准答案。</p></section>'
}
const isPerqFault=r=>['perq-timed-v1','perq-untimed-v1'].includes(r.ruleSet)&&!r.valid
const isPerqRule=rule=>['perq-timed-v1','perq-untimed-v1'].includes(rule)
const isArchivedRule=rule=>['science-timed-v1','perq-timed-v1'].includes(rule)
const find=(i,l=level,n=round)=>rows.find(r=>r.round===n&&r.model===i&&r.level===l&&r.valid)
const attempt=(i,l=level,n=round)=>rows.find(r=>r.round===n&&r.model===i&&r.level===l&&(r.valid||r.science&&!isPerqFault(r)))||rows.findLast(r=>r.round===n&&r.model===i&&r.level===l&&isPerqFault(r))
const totals=arr=>arr.reduce((n,r)=>n+((r.charged??r.usage)?.totalTokens??0),0)
const selected=()=>all.filter(i=>visible.has(i)).map(i=>find(i)).filter(Boolean)
const metrics={
 thinking:['推理 Token',r=>completeTokens(r)?r.usage.reasoningOutputTokens:null,''],
 total:['总 Token',completeTokens,''],
 score:['得分',r=>r.score,' 分'],
 logic:['逻辑得分',r=>r.logic,' 分'],research:['科研得分',r=>r.research,' 分'],
 time:['完成用时（秒）',r=>{const ms=completionMs(r);return ms===null?null:ms/1000},' 秒'],
 value:['每千 Token 得分',r=>completeTokens(r)?+(1000*r.score/r.usage.totalTokens).toFixed(2):null,'']
}
function theme(dark){
 document.documentElement.classList.toggle('dark',dark)
 $('theme').innerHTML=icon(dark?'sun':'moon',18)
 localStorage.dark=dark?'yes':'no'
}
theme(localStorage.dark==='yes')
$('theme').onclick=()=>theme(localStorage.dark!=='yes')
$('copy').innerHTML=icon('copy')+'<span>复制图片</span>'
$('begin').innerHTML=icon('run')+'开始评测'
let timeout
function toast(msg){$('toast').textContent=msg;clearTimeout(timeout);timeout=setTimeout(()=>$('toast').textContent='',3700)}
async function api(url,data){
 const r=await fetch('/'+url,data?{method:'POST',headers:{'Content-Type':'application/json','X-Radar':'1'},body:JSON.stringify(data)}:{})
 const json=await r.json()
 if(!r.ok)throw Error(json.error||'请求失败')
 return json
}
const seconds=ms=>ms==null?'未观测到':(ms/1000).toFixed(1)+' 秒'
function timingDetails(r){
 const timings=(r.questions??[]).map(q=>q.timing)
 if(r.failedTiming)timings.push(r.failedTiming)
 if(!timings.some(Boolean))return ''
 return '<details class="timing"><summary>逐题用时明细</summary><div class="hint">各时间均从发出请求算起。首次活动指首次可见的推理或作答事件，包含等待，无法单独推算排队时间。</div>'+
   timings.map((t,i)=>!t?'':'<p><b>第 '+(i+1)+' 题'+(t.parallel?' · 上限 '+t.parallel+' 路':'')+'</b>　'+(r.questions?.[i]?.timeout?'超时':r.questions?.[i]?'完成':'中断')+' '+seconds(t.elapsedMs)+'<br>本机确认 '+seconds(t.ackMs)+' · 首次活动 '+seconds(t.activityMs)+' · 答案开始 '+seconds(t.answerMs)+'</p>').join('')+'</details>'
}
function updateClocks(){
 for(const el of document.querySelectorAll('[data-deadline]')){
   const left=Math.max(0,Math.ceil((Number(el.dataset.deadline)-Date.now())/1000))
   el.textContent=left?Math.floor(left/60)+':'+String(left%60).padStart(2,'0'):'已到时'
   el.classList.toggle('bad',left<120)
 }
 for(const el of document.querySelectorAll('[data-started]')){
   const elapsed=Math.max(0,Math.floor((Date.now()-Number(el.dataset.started))/1000))
   el.textContent=Math.floor(elapsed/60)+':'+String(elapsed%60).padStart(2,'0')
 }
}
function jobStatus(j){
 const c=j.capacity
 const untimed=roundRule(rows,j.round)==='perq-untimed-v1'
 const status=(j.busy?btn('stop','停止','link'):'')+(j.series?'<span class="pill">第 '+j.series.current+'/'+j.series.total+' 次（第 '+j.round+' 轮）</span> ':'')+'<b>'+esc(j.message)+'</b> · '+j.done+'/'+j.total+' 组 · '+(j.missing?'≥':'')+num(j.spent)+' Token'
 if(!c)return status
 const waves=c.waves.map(w=>w.n+' 路 '+seconds(w.maxMs)+(w.passed?' ✓':' ×')).join('　')
 const measured=c.measured?'短请求通过 '+c.measured+' 路':c.ceiling===1?'单路运行':'检测上限 '+c.ceiling+' 路'
 return status+'<div class="capacity-line">'+measured+(c.width?' · 调度上限 '+c.width+' 路':'')+(c.probes?' · 检测 '+c.probes+' 次，已知 '+num(c.tokens)+' Token':'')+(c.reason?' · '+esc(c.reason):'')+(j.missing?' · '+j.missing+' 次无用量回执':'')+'</div>'+
  (waves?'<small>'+waves+'</small>':'')+
  (j.active.length?'<div class="inflight">'+j.active.map(({model,level,question,timing:t})=>
    '<div><b>'+models[model]+' '+level+'</b><span>第 '+question+' 题 · '+(!t?'准备中':t.answerMs!=null?'正在作答':t.activityMs!=null?'已见活动':'等待活动')+'</span>'+
    (t?(untimed?'<strong aria-label="已用时间" data-started="'+t.startedAt+'"></strong>':'<strong aria-label="剩余时间" data-deadline="'+(t.startedAt+900000)+'"></strong>'):'')+'</div>').join('')+'</div>':'')
}
let pending=false
async function refresh(first=false){
 if(pending)return
 pending=true
 try{
  const d=await api('state')
  const changed=!online||rows.length!==d.rows.length||extras.length!==(d.extras?.length??0)||trials.length!==(d.trials?.length??0)
  trials=d.trials??[]
  online=true;rows=d.rows;extras=d.extras??[];job=d.job;latest=Math.max(1,...rows.map(r=>r.round))
  if(first||job?.busy&&job.round>round&&changed)round=job?.busy&&!job.replication?job.round:homeRound()
  if(first)level=performanceRanking(inRound(),'time').find(x=>x.place===1)?.row.level??level
  if(changed)render()
  $('status').hidden=!job||(!job.busy&&(job.replication?path()!=='stability':job.round!==round||path()==='stability'))
  if(job){$('status').innerHTML=jobStatus(job);updateClocks()}
 }catch{online=false}
 finally{
  pending=false
  $('connection').className=online?'ok':''
  $('connection').textContent=online?'本地运行中':'服务未连接'
  $('begin').disabled=!online||Boolean(job?.busy)
 }
}
function orbit(i){
 const lines=Array.from({length:36},(_,j)=>{
  const a=j/35
  return '<ellipse cx="'+(100+22*a)+'" cy="'+(90+13*a)+'" rx="'+(69-8*a)+'" ry="'+(29+11*a)+'" transform="rotate('+(-62+i*11+a*104)+' '+(100+22*a)+' '+(90+13*a)+')"/>'
 }).join('')
 return '<svg class="orbit" viewBox="0 0 180 161" preserveAspectRatio="xMaxYMax meet" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width=".83" opacity=".34">'+lines+'</g></svg>'
}
function clock(ms,precise=false){
 if(ms==null)return '—'
 const t=precise?Math.round(ms):Math.round(ms/1000)*1000
 return Math.floor(t/60000)+':'+String(Math.floor(t/1000)%60).padStart(2,'0')+(precise?'.'+String(t%1000).padStart(3,'0'):'')
}
const unfinished=r=>r.timeout||isTimeout(r)||r.qTimeout?.some(Boolean)?'超时':'未完成'
function card(i){
 const r=find(i),failed=!r&&attempt(i),on=visible.has(i),ms=completionMs(r)
 const label=ms!=null?'分':r?'分 · '+unfinished(r):failed?unfinished(failed):'未测'
 const bottom=r?'<span>'+icon('clock',15)+(ms==null?unfinished(r):clock(ms,true))+'</span><span>'+icon('token',15)+tokenLabel(r)+' Token</span>':failed?'<span>'+esc(failed.error||'未完成')+'</span>':'<span>等待本轮评测</span>'
 return btn('pick-'+i,orbit(i)+'<div class="cardtitle">'+badge(models[i].endsWith('Sol')?'sun':'astra',colors[i])+models[i]+'<span class="check">'+icon('check',14)+'</span></div><div class="score">'+(r?.score??'—')+'<small>'+label+'</small></div>'+(r?marks(r):'')+'<div class="bottom">'+bottom+'</div>',
 'card'+(on?'':' off')+(ms!=null?'':' blank'),'aria-pressed="'+on+'" style="--c:'+colors[i]+'" title="点击切换图表中的模型"')
}
const rankingNote='每次从剩余最高分往下看 '+scoreMargin+' 分（含），分别优先选用时最短、Token 最少的组合。'
const rankingTabs=()=>'<div class="switch">'+[['dual','双榜'],['rank','排序明细'],['grid','全档对比']].map(([id,name])=>btn('table-'+id,name,tableView===id?'on':'','aria-pressed="'+(tableView===id)+'"')).join('')+'</div>'
const costTitle=k=>k==='time'?'用时榜':'Token 榜'
const costLabel=(entry,k)=>k==='time'?clock(entry.ms,true):num(Math.round(entry.tokens))
function dualTables(getRanking,count=0){
 return '<div class="dual">'+['time','total'].map(k=>{
   const entries=getRanking(k),time=k==='time',title=costTitle(k)
   const body=entries.map(entry=>{
     const {row:r,score,place}=entry
     const name=dot(r.model)+models[r.model]+' <small>'+r.level+'</small>'
     const rowIdx=count?-1:rows.findIndex(x=>x.round===r.round&&x.model===r.model&&x.level===r.level&&(r.timeout?isTimeout(x):x.valid))
     const missing=count&&r.finished!==count?r.finished+'/'+count+' 卷':entry.ms==null?unfinished(r):'用量缺失'
     return '<tr'+(place===1?' class="winner"':'')+'><td>'+(place??'—')+'</td><td>'+(rowIdx<0?name:btn('info-'+rowIdx,name))+'</td><td>'+fixed(score)+'</td><td>'+(place?costLabel(entry,k):'<span class="minor">'+missing+'</span>')+'</td></tr>'
   }).join('')
   return '<section class="leaderboard '+k+'"><h3>'+icon(time?'clock':'token',17)+title+'</h3><div class="scroll"><table class="ranking" aria-label="'+(count?'多轮':'本轮')+title+'"><thead><tr><th>名次</th><th>模型与档位</th><th>'+(count?'均分':'得分')+'</th><th>'+(count?'平均':'')+(time?'用时':'Token')+'</th></tr></thead><tbody>'+body+'</tbody></table></div></section>'
 }).join('')+'</div>'
}
function recommendations(){
 const body=['time','total'].map(k=>{
   const leaders=performanceRanking(selected(),k).filter(e=>e.place===1)
   return leaders.map(e=>'<div class="rec">'+badge(k==='time'?'clock':'token',k==='time'?'#2870ea':'#009977')+
     '<div><div class="minor">'+costTitle(k)+'第一 · '+fixed(e.score)+' 分</div><strong>'+models[e.row.model]+'</strong></div><strong>'+costLabel(e,k)+'</strong></div>').join('')
 }).join('')
 return '<div class="panel"><div class="phead"><h2>本档第一</h2><span class="pill">'+level+'</span></div><div class="recs">'+(body||'<div class="empty">暂无完整交卷</div>')+'</div></div>'
}
let gridMeasure='rankTime',tableView='dual'
function bonusTable(){
 const xs=extras.filter(r=>r.round===round&&visible.has(r.model))
 if(!xs.length)return ''
 const body=xs.map(r=>'<tr><td>'+dot(r.model)+models[r.model]+'</td><td>'+r.level+symbol(r)+'</td><td>'+(r.tie+1)+'</td><td>'+(r.valid?btn('bonus-'+extras.indexOf(r),r.score+' 分','link'):'未完成')+'</td><td>'+(r.logic??'—')+'</td><td>'+(r.research??'—')+'</td><td>'+(r.usage?num(r.usage.totalTokens):'未知')+'</td><td>'+(r.ms/1000).toFixed(1)+'</td></tr>').join('')
 return '<details class="panel bonus"><summary>同分加试 · '+xs.filter(x=>x.valid).length+' 份有效答卷 · '+num(totals(xs))+' Token</summary><p class="hint">仅在主卷同分组内依次比较相同加试卷，所有同分组合交卷后计入排序。点击分数可核对方案。† 表示分题提交并提示可用近似解。续测合计含已保存分段，汇总时仅计一次。</p><div class="scroll"><table><thead><tr>'+['模型','档位','加试卷','加试分','排序优化','协变量平衡','Token','秒'].map(v=>'<th>'+v+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div></details>'
}
function bonusDetail(r){
 const test=tiebreak(r.tie)
 const body=test.items.map((q,i)=>'<p>'+esc(q.question)+'</p><p>作答　'+(r.answers?esc(r.answers[i]):'已清除（仅保留结果）')+'　目标值 '+(r.values[i]??'不可行')+'<br>最优示例　'+q.answer+'　目标值 '+q.best+'</p>').join('')
 modal(models[r.model]+' · '+r.level+' · 加试 '+(r.tie+1),'<p>两题等权。排序按从随机均值到最优的改善比例计分，最低为零。平衡按（最优值 + 1）除以（实际值 + 1）计分。不可行的方案计零。</p>'+(r.note?'<p>'+esc(r.note)+'</p>':'')+body)
}
const isHeuristic=r=>Boolean(r.heuristic??r.parts?.some(p=>p.heuristic))
const protocol=r=>r.ruleSet==='perq-untimed-v1'?'逐题无时限 · 内部方法不限':r.ruleSet==='perq-timed-v1'?'旧逐题 900 秒 · 内部方法不限'+(r.qTimeout?.some(Boolean)?'（超时 '+r.qTimeout.filter(Boolean).length+' 题计 0）':''):r.ruleSet==='fair-timed-v1'?'整卷 900 秒 · 内部方法不限':r.ruleSet==='science-timed-v1'?'旧整卷 · 限制内部方法':r.science?'科学推理 · 900 秒':r.timeHint?'逐题 · 限时提示':r.split?(isHeuristic(r)?'分段 · 近似提示':'分段'):'整卷'
const symbol=r=>r.split?(isHeuristic(r)?'†':'*'):''
function allLevels(){
 const ids=all.filter(i=>visible.has(i))
 const {scored,timedOut,unequal,primary,pairs,expected,tieData,compare}=coverage(rows,round,ids,extras)
 if(tableView==='dual'){
   const finished=scored.filter(r=>completionMs(r)!=null).length
   return '<section class="panel wide"><div class="phead">'+rankingTabs()+'<span class="minor">'+finished+' / '+scored.length+' 组完整交卷</span></div>'+
     '<p class="hint"><b>得分优先</b>　'+rankingNote+'</p>'+
     (scored.length?dualTables(k=>performanceRanking(scored,k)):'<div class="empty">暂无所选组合的成绩</div>')+'</section>'
 }
 const options=[['rankTime','用时榜'],['rankTotal','Token 榜'],['score','综合得分'],['time','完成用时'],['total','总 Token'],['logic','逻辑推理'],['research','科研推断'],['value','分 / 千 Token']]
 const byTime=gridMeasure==='time',byRank=['rankTime','rankTotal'].includes(gridMeasure)
 const ranking=byRank?performanceRanking(scored,gridMeasure==='rankTime'?'time':'total'):byTime?speedRanking(scored):null
 const places=new Map(ranking?.map(e=>[e.row,e.place]))
 const value=r=>byRank?places.get(r):byTime?completionMs(r):r.timeout?(gridMeasure==='total'?r.usage?.totalTokens:gridMeasure==='value'?null:0):metrics[gridMeasure][1](r)
 const cmp=(a,b)=>gridMeasure==='score'?compare(a,b):Number.isFinite(value(a))&&Number.isFinite(value(b))?(byRank||['total','time'].includes(gridMeasure)?1:-1)*(value(a)-value(b)):Number(Number.isFinite(value(b)))-Number(Number.isFinite(value(a)))
 const ranked=ranking?ranking.map(x=>x.row):scored.slice().sort((a,b)=>cmp(a,b)||a.model-b.model||levels.indexOf(a.level)-levels.indexOf(b.level))
 const best=ranked[0],worst=ranked.findLast(r=>Number.isFinite(value(r)))
 const show=v=>!Number.isFinite(v)?'未知':byTime?clock(v,true):gridMeasure==='total'?num(v):v
 const entry=r=>{
   if(!r)return '<td class="blank">—</td>'
   const v=value(r),first=Number.isFinite(v)&&cmp(r,best)===0
   const finite=Number.isFinite(v)&&worst&&Number.isFinite(value(best))&&Number.isFinite(value(worst))&&value(best)!==value(worst)
   const s=r.timeout?0:first?1:finite?(v-value(worst))/(value(best)-value(worst)):0
   const qTout=r.qTimeout?.filter(Boolean).length
   const time=completionMs(r)
   const msg=models[r.model]+' '+r.level+' · '+(time==null?unfinished(r):'用时 '+clock(time,true))+' · 逻辑 '+r.logic+' · 科研 '+r.research+' · '+tokenLabel(r)+' Token'
   const rowIdx=rows.findIndex(x=>x.round===r.round&&x.model===r.model&&x.level===r.level&&(r.timeout?isTimeout(x):x.valid))
   const label=byRank?(v?'第 '+v+' 名 · '+r.score+' 分':time==null?unfinished(r):'用量缺失'):byTime&&time==null?unfinished(r)+(qTout?' '+qTout+' 题':''):(gridMeasure==='total'?tokenLabel(r):show(v))+(qTout?' <small>超时'+qTout+'</small>':r.timeout?' <small>超时</small>':'')
   return '<td>'+btn('info-'+rowIdx,label+(r.split?' <sup>'+symbol(r)+'</sup>':''),'measure'+(first?' topval':''),'title="'+msg+'" aria-label="'+msg+'，查看答卷" style="--tint:'+Math.round(3+16*s)+'%"')+'</td>'
 }
 const headers=labels=>'<thead><tr>'+labels.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead>'
 const heat=headers(['模型',...levels])+ '<tbody>'+ids.map(i=>'<tr><td>'+dot(i)+models[i]+'</td>'+levels.map(l=>entry(scored.find(r=>r.model===i&&r.level===l))).join('')+'</tr>').join('')+'</tbody>'
 let place=0
 const list=headers(['名次','模型与档位','得分','完成用时','总 Token','逻辑','科研','分 / 千 Token','同分加试','作答方式'])+
   '<tbody>'+ranked.map((r,i)=>{
     if(!i||cmp(r,ranked[i-1])!==0)place=i+1
     const rowIdx=rows.findIndex(x=>x.round===r.round&&x.model===r.model&&x.level===r.level&&(r.timeout?isTimeout(x):x.valid))
     const ms=completionMs(r),position=ranking?ranking[i].place:Number.isFinite(value(r))?place:null
     return '<tr><td>'+(position??'—')+'</td><td>'+btn('info-'+rowIdx,dot(r.model)+models[r.model]+' <small>'+r.level+symbol(r)+'</small>')+'</td>'+
       '<td class="'+((byRank&&position===1)||gridMeasure==='score'?'activeval':'')+'">'+r.score+'</td><td class="'+(byTime&&position===1?'activeval':'')+'">'+(ms==null?unfinished(r):clock(ms,true))+'</td>'+
       ['total','logic','research','value'].map(k=>'<td class="'+(k===gridMeasure?'activeval':'')+'">'+(k==='total'?tokenLabel(r):r.timeout&&k==='value'?'—':metrics[k][1](r)??'—')+'</td>').join('')+'<td>'+(tieData.get(r).map(x=>x.score+symbol(x)).join(' / ')||'—')+'</td><td>'+(r.timeout?'超时计 0':protocol(r))+'</td></tr>'
   }).join('')+'</tbody>'
 const rankView=tableView==='rank'
 const notice=byRank?rankingNote:byTime?'按答题用时从短到长排列，超时或未完成不排名。':
    '<b>已计入 '+scored.length+' / '+expected+' 组</b>'+(timedOut?'（含 '+timedOut+' 组超时计 0）':'')+(gridMeasure==='score'&&pairs?'　主卷 '+primary+' / '+pairs+' 对得分不同。'+(primary!==unequal?'含加试已区分 '+unequal+' / '+pairs+' 对。':''):'')
 return '<section class="panel wide"><div class="phead">'+rankingTabs()+select('measure',options,gridMeasure)+'</div>'+
   '<div class="scroll"><table class="'+(rankView?'ranking':'heat')+'">'+(rankView?list:heat)+'</table></div>'+
   '<p class="hint">'+notice+(scored.some(r=>r.split)?'<br>* 分段作答　† 分段且提示可提交近似解。':'')+'</p></section>'
}
function multiRoundPanel(){
 const bank=currentForm().version
 if(!strictBanks.includes(bank))return ''
 const rule=roundRule(rows,round),perq=isPerqRule(rule),untimed=rule==='perq-untimed-v1'
 const allM=multiRoundSummary(rows,bank,rule)
 if(allM.rounds.length<2)return ''
 const pickedRounds=allM.rounds.filter(n=>!excludedRounds.has(n))
 const roundChips='<div class="round-bar"><span class="minor">参与均值轮次：</span>'+allM.rounds.map(n=>btn('mround-'+n,'第 '+n+' 轮'+(pickedRounds.includes(n)?' ✓':''),pickedRounds.includes(n)?'pill-btn on':'pill-btn','aria-pressed="'+pickedRounds.includes(n)+'"')).join('')+'</div>'
 if(pickedRounds.length<2)return '<section class="panel wide"><div class="phead"><h2>多轮均值双榜</h2><span class="minor">已选 '+pickedRounds.length+' 轮</span></div>'+roundChips+'<p class="hint">请至少保留 2 轮即可生成多卷均值与双榜。</p></section>'
 const m=multiRoundSummary(rows.filter(r=>pickedRounds.includes(r.round)),bank,rule)
 const rank=k=>multiRoundRanking(m,[...visible],k)
 const ranked=rank('time'),rankedTok=rank('total')
 if(!ranked.length)return ''
 const placeTime=new Map(ranked.map(e=>[e.row,e.place])),placeTok=new Map(rankedTok.map(e=>[e.row,e.place]))
 const ids=all.filter(i=>visible.has(i)),scores=ranked.map(e=>e.row.scoreWithTimeout).filter(Number.isFinite)
 const maxScore=scores.length?Math.max(...scores):null,minScore=scores.length?Math.min(...scores):null
 const heatHead='<thead><tr>'+['模型',...levels].map(h=>'<th>'+h+'</th>').join('')+'</tr></thead>'
 const heatBody='<tbody>'+ids.map(i=>'<tr><td>'+dot(i)+models[i]+'</td>'+levels.map(l=>{
   const r=m.records.find(x=>x.model===i&&x.level===l&&x.attempts>0)
   if(!r||r.scoreWithTimeout==null)return '<td class="blank">—</td>'
   const tp=placeTime.get(r),kp=placeTok.get(r),top=tp===1||kp===1||(maxScore!=null&&r.scoreWithTimeout===maxScore)
   const frac=maxScore!=null&&maxScore!==minScore?(r.scoreWithTimeout-minScore)/(maxScore-minScore):0
   const subCost=(r.meanFinishMs==null?'—':clock(r.meanFinishMs,true))+' · '+(r.avgTokens==null?'未知':num(Math.round(r.avgTokens)))
   const subPlace=tp&&kp?'时 #'+tp+' / 量 #'+kp:r.finished+'/'+m.rounds.length+' 卷'
   const tip=models[i]+' '+l+' · 均分 '+fixed(r.scoreWithTimeout)+' · '+subCost+' · '+subPlace
   return '<td><div class="measure'+(top?' topval':'')+'" title="'+tip+'" style="--tint:'+Math.round(3+16*frac)+'%">'+fixed(r.scoreWithTimeout)+' 分<small style="display:block;font-size:11px;font-weight:500;color:var(--minor);margin-top:2px">'+subCost+'<br>'+subPlace+'</small></div></td>'
 }).join('')+'</tr>').join('')+'</tbody>'
 const body=ranked.map(({row:r,place})=>{
   const eff=r.avgTokens&&r.scoreWithTimeout!=null?(1000*r.scoreWithTimeout/r.avgTokens).toFixed(2):'—'
   return '<tr><td>'+(place??'—')+'</td><td>'+dot(r.model)+r.name+' <small>'+r.level+'</small></td><td class="'+(place===1?'activeval':'')+'">'+fixed(r.scoreWithTimeout)+'</td><td>'+clock(r.meanFinishMs,true)+'</td><td>'+(r.avgTokens==null?'未知':num(Math.round(r.avgTokens)))+'</td><td>'+r.finished+'/'+m.rounds.length+'</td>'+(untimed?'':'<td>'+(perq?r.itemTimeouts:r.timeouts)+'</td>')+'<td>'+fixed(r.logic)+'</td><td>'+fixed(r.research)+'</td><td>'+(r.sd==null?'—':r.sd.toFixed(1))+'</td><td>'+eff+'</td></tr>'
 }).join('')
 const cols=['名次','模型与档位','均分','平均用时','均耗 Token','完成卷',...(untimed?[]:['超时'+(perq?'题':'卷')]),'逻辑均分','科研均分','跨卷 SD','分 / 千 Token']
 return '<section class="panel wide"><div class="phead"><h2>'+m.rounds.length+' 卷均值双榜</h2><span class="minor">第 '+m.rounds.join('、')+' 轮</span></div>'+roundChips+'<p class="hint">完成全部已选 '+m.rounds.length+' 卷后，按均分优先（3 分内比花费）分别排用时榜与 Token 榜。</p>'+dualTables(rank,m.rounds.length)+'<details open><summary>多轮全档均值 · 6×4 对比矩阵</summary><div class="scroll"><table class="heat">'+heatHead+heatBody+'</table></div></details><details open><summary>多轮明细 · 用时榜顺序</summary><div class="scroll"><table class="ranking"><thead><tr>'+cols.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div></details></section>'
}
function matrix(){
 const valids=inRound().filter(r=>r.valid&&visible.has(r.model))
 const th=['模型',...levels].map(t=>'<th>'+t+'</th>').join('')
 const trs=all.filter(i=>visible.has(i)).map(i=>'<tr><td>'+dot(i)+models[i]+'</td>'+levels.map(l=>{
  const r=find(i,l)
  return '<td>'+(r?btn('info-'+rows.indexOf(r),r.score+' 分')+' &nbsp; <span class="minor">'+tokenLabel(r)+'</span>':'—')+'</td>'
 }).join('')+'</tr>').join('')
 return '<section class="panel"><div class="phead"><h2>各档位实测</h2><span class="minor">得分 / 总 Token · 点击分数查看答卷</span></div><div class="scroll"><table><thead><tr>'+th+'</tr></thead><tbody>'+trs+'</tbody></table></div><div class="hint">已选模型中有 '+valids.length+' 个有效组合。横线表示暂无有效成绩。每个组合每轮仅保留一次有效答卷。</div></section>'
}
function overview(){
 const graded=[mixed,signal,...strictBanks].includes(currentForm().version)
 const selectedAll=visible.size===all.length
 const curRule=roundRule(rows,round)
 const archive=curRule==='science-timed-v1'?'<p class="hint"><b>旧规则 · 已归档</b>　本轮四题共用 900 秒，提示禁止搜索、枚举和模拟。内部方法无法核实，成绩与新版逐题评测分开统计。</p>':
   curRule==='perq-timed-v1'?'<p class="hint"><b>旧规则 · 已归档</b>　本轮每题单独 900 秒硬时限，因模型无法感知倒计时易超时。新轮次已取消 900 秒限制，单独统计。</p>':''
 return archive+(graded?allLevels()+multiRoundPanel()+bonusTable():'')+'<div class="bar"><div class="tabs">'+levels.map(l=>btn('level-'+l,l,l===level?'on':'','aria-pressed="'+(l===level)+'"')).join('')+'</div><div class="flex"><span>点击卡片筛选 · 已选 '+visible.size+' / 6</span>'+btn('all',selectedAll?'取消全选':'全部选择','link')+'</div></div>'+comparison()+subjects()+'<div class="cards">'+all.map(card).join('')+'</div>'+
 '<div class="split"><div class="panel"><div class="phead"><div class="switch">'+[['compare','模型对比'],['levels','档位曲线'],['trend','历史趋势']].map(([k,t])=>btn('graph-'+k,t,graph===k?'on':'')).join('')+'</div>'+select('metric',Object.entries(metrics).filter(([k])=>focused()||!['logic','research'].includes(k)).map(([v,[name]])=>[v,name]),metric)+'</div><div id="graph"></div><div id="legend" class="legend"></div></div>'+recommendations()+'</div>'+breakdown()+(graded?'':matrix())
}
function history(){
 const arr=inRound().slice().reverse()
 return '<div class="panel"><div class="phead"><h2>评测明细</h2>'+btn('export','导出 CSV','link')+'</div><div class="scroll"><table><tr>'+['模型','档位','得分','总 Token','输入','含缓存命中','输出','含推理','秒','分 / 千 Token','完成时间','答卷'].map(t=>'<th>'+t+'</th>').join('')+'</tr>'+arr.map(r=>{
 const u=r.usage
 return '<tr><td>'+dot(r.model)+models[r.model]+'</td>'+[r.level+symbol(r),r.valid?r.score+marks(r):isTimeout(r)?'0（超时）':isPerqFault(r)&&r.questions?.length?'已完 '+r.questions.length+' / 4':r.partial?'已存 '+r.partial.answers.length+' / '+sheet(r.seed,r.version).items.length:'未完成',tokenLabel(r),u?.inputTokens,u?.cachedInputTokens,u?.outputTokens,u?.reasoningOutputTokens,(r.ms/1000).toFixed(1),r.valid?metrics.value[1](r):'—',stamp(r.at),btn('info-'+rows.indexOf(r),'详情')].map(t=>'<td>'+(t??'未知')+'</td>').join('')+'</tr>'
 }).join('')+'</table></div><p class="hint">仅统计收到回执的 Token。输入已含缓存命中，输出已含推理。每完成一个模型档位自动清除原始作答记录，仅保留分数、目标值与用量结果。续测合并成绩的总量含已保存分段，汇总 CSV 请用 chargedTokens 列。未返回用量的失败请求可能仍产生消耗。</p>'+probeNote()+'</div>'
}
function probeNote(){
 return inRound().filter(r=>r.note).map(r=>'<p class="hint">'+esc(r.note)+'</p>').join('')
}
const sources={
 BBEH:'https://github.com/google-deepmind/bbeh',
 SuperGPQA:'https://huggingface.co/datasets/m-a-p/SuperGPQA',
 FrontierScience:'https://huggingface.co/datasets/openai/frontierscience'
}
function statement(q){
 const link=q.source?'<p class="minor"><a href="'+sources[q.source]+'" target="_blank" rel="noopener noreferrer">'+esc(q.source)+' ↗</a> · #'+q.row+' · '+esc(q.id)+'</p>':''
 return link+'<p style="white-space:pre-wrap;overflow-wrap:anywhere">'+esc(q.question)+'</p>'
}
function tasks(){
 const {version:bank,seed}=currentForm()
 const items=sheet(seed,bank).items
 const stats=analysis(inRound())
 return '<div class="panel questions"><div class="phead"><h2>'+bankLabel(bank)+'</h2><span class="pill">'+bank+' · 卷 '+(seed+1)+'</span></div><p>'+(bank===frustrated10?'阻挫 V2 共 4 题（64 套独立参数卷），逻辑与科研各 2 题、各占 50%。新版逐题独立作答且取消 900 秒限制，允许内部搜索、模拟和估计，禁止外部工具、联网和重试；综合得分在 3 分内时按总用时与总 Token 分别排名。旧限时轮次单独归档。前三题按参考解与随机基线计分，第四题按最优整数估计与全猜 50 的均方根误差计分。':bank===frustrated?'阻挫极限共 4 题（64 套独立参数卷），逻辑与科研各 2 题、各占 50%。全部采用密集阻挫耦合结构与零悬崖固定基数格式，无封闭解且避免稀疏坍缩（含实测最佳的容错分离矩阵、12! 二次指派、16 参固定基数 D-最优、稠密阻挫 Ising 自旋玻璃）。单次整卷约 1,800 字符。':bank===frontier?'极限前沿共 6 题（64 套独立参数卷），逻辑/代码与科研/建模各 3 题、各占 50%。每题搜索空间均达百万至 #P-hard 级，无天花板、无须穷举或证明最优，全部连续 0–100 评分，直接衡量模型在真实难题上的近似、构造与推断质量。单次整卷约 1,920 字符。':bank===signal?'高区分盲测共 8 题（64 套独立参数卷），逻辑/代码与科研/建模各占 50%，全部连续 0–100 评分，不含“禁止枚举”等干扰指令。每题均通过贪心/朴素基线反天花板校准，搜索空间大且不可死记硬背。单次整卷短答约 2,100 字符。':bank===mixed?'同卷 8 题，逻辑和科研各占 50%。每题按百分制评分，综合取 8 题均值。第 3、4、7、8 题各有两个等权答案。其余题按实际方案评分，最优得 100，表现不超过均匀随机可行方案的目标均值时得 0，中间按距离线性计分。无效方案得 0，等值最优解同分。':bank===probe?'本地生成 7 套参数卷。逻辑与科研各 4 题，每题两个评分点，每点 6.25 分。板块各占 50%。集合码从 A 或第 1 位起按 1、2、4、8、16… 加权求和。每个模型只收到相同题面，按 16 个整数独立判分。':bank===published?'固定校准卷选自 BBEH、SuperGPQA（hard）和 FrontierScience（Olympiad）。逻辑与科研各 4 题，各占 50%。每题须完整答对，计 12.5 分。英文原题统一为短答格式，保留原选项顺序。分数仅适用于本地选题。':bank===focus?'每轮两板块各 4 题，每题两个整数分别计分，每个正确答案计 6.25 分。分项满分各 100，综合分取均值。一次提交 16 个整数。集合码为 A 至 H 对应权重 1、2、4、8、16、32、64、128 之和。':'旧卷已归档，每题一个整数，答对一题得 12.5 分。')+'</p><p>本轮所有档位共 '+stats.total+' 份有效答卷，'+stats.perfect+' 份满分。'+(stats.split===null?'样本不足，暂不计算分差。':'有 '+(stats.splitPoints??stats.splitChecks??stats.split)+' 项得分有差异，最高与最低相差 '+stats.gap+' 分。')+'</p>'+items.map((x,i)=>'<details><summary>0'+(i+1)+'　'+(x.tier?x.tier+' · ':'')+x.topic+(x.baselineScore!=null?'　<span class="minor">基线 '+x.baselineScore+' 分</span>':'')+'　<span class="minor">'+(stats.total?stats.hits[i]+' / '+stats.total+' 全对':'暂无成绩')+'</span></summary>'+statement(x)+'<p>参考答案　<strong>'+x.answer+'</strong></p>'+reason(x)+'</details>').join('')+
 '<h3>排名规则</h3><p>'+rankingNote+'花费相同则按得分从高到低排列，两者都相同则并列。用时榜合计所有题的请求耗时，Token 榜合计输入和输出用量。超时和未完成的组合保留得分，不给名次。缺少完整用量回执时不参与 Token 榜。</p></div>'
}
const fmtDiff=x=>x==null?'—':(x>0?'+':'')+x.toFixed(2)
const fixed=x=>x==null?'—':x.toFixed(2)
const wins=x=>x.wins+' / '+x.close+' / '+x.losses
const statusText={up:'前者占优',down:'后者占优',unknown:'证据不足',conflict:'方向冲突'}
function study(){
 const s=summarize(trials),p=s.primary
 const same=s.comparisons.filter(c=>c.diffs.length&&(c.wins===c.diffs.length||c.losses===c.diffs.length))
 const flipped=s.comparisons.filter(c=>c.wins&&c.losses)
 const table=(labels,body)=>'<div class="scroll"><table><thead><tr>'+labels.map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+body.map(data=>'<tr>'+data.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'
 const block=(title,detail)=>'<section class="panel repeat"><div class="phead"><h2>'+title+'</h2></div>'+detail+'</section>'
 const hint=t=>'<p class="hint">'+t+'</p>'
 const byLevel=s.complete?table(['档位','逻辑均分','科研均分','综合均分','每卷 Token'],levels.map(l=>{
   const group=s.records.filter(r=>r.level===l)
   const avg=k=>group.reduce((n,r)=>n+r[k],0)/group.length
   return [l,...['logic','research','score'].map(k=>fixed(avg(k))),num(Math.round(avg('tokens')))]
 })):'' 
 const head=block('升到 max 或 ultra 会更好吗？',
   '<div class="evidence">'+[['全体卷 / 已完成',s.complete+' / '+s.forms.length+' 套'],['高两档均值 − xhigh',fmtDiff(p.avg)],['稳定区分',s.counts.up+s.counts.down+' / 276 对']].map(([t,v])=>'<div><span>'+t+'</span><strong>'+v+'</strong></div>').join('')+'</div>'+
   hint((p.peak>=40?'高两档均值有重复优势。':'尚不能确认升档有稳定收益。')+'每卷先对六个模型等权平均，差值超过 2 分才算胜。主检验胜 / 接近 / 负为 '+wins(p)+'。本板块仅使用 24 组全部交齐的卷。')+
   byLevel+table(['比较档位','平均分差','胜 / 接近 / 负','逐卷分差','判断'],s.shifts.map(x=>[x.to+' − '+x.from,fmtDiff(x.avg),wins(x),x.diffs.map(fmtDiff).join(' · ')||'—',x.status==='up'?'升档占优':x.status==='down'?'低档占优':statusText[x.status]])))
 const cells=r=>[dot(r.model)+models[r.model],r.level,fixed(r.logic),fixed(r.research),fixed(r.score)]
 const name=i=>combos[i].name+' '+combos[i].level
 const choose='<label class="select"><select aria-label="对照组合" id="anchor">'+combos.map((_,i)=>'<option value="'+i+'" '+(i===anchor?'selected':'')+'>'+name(i)+'</option>').join('')+'</select></label>'
 const focusPairs=levels.map((l,i)=>s.comparisons.find(c=>c.a===i&&c.b===8+i))
 const focusView=block('GPT-6.3 Astra 与 GPT-6.2 Sol',hint('只比相同档位、相同题面。分差为 Astra 减去 Sol。超过 2 分算胜，绝对差不超过 2 分算接近。用量为这些共同卷的单次均值。')+
   table(['档位','共同卷','Astra','Sol','逻辑差','科研差','综合差','胜 / 接近 / 负','Token · A / S','判断'],focusPairs.map((c,i)=>{
     const a=c.left,b=c.right,n=c.diffs.length
     return [levels[i],n,fixed(a.score),fixed(b.score),n?fmtDiff(a.logic-b.logic):'—',n?fmtDiff(a.research-b.research):'—',fmtDiff(c.avg),wins(c),
       n?num(Math.round(a.tokens))+' / '+num(Math.round(b.tokens)):'—',c.status==='up'?'Astra 占优':c.status==='down'?'Sol 占优':statusText[c.status]]
   })))
 const sign=s.complete>=2?block('重复表现',
   hint('276 对中，'+same.length+' 对在每次同卷比较时均由同一方领先超过 2 分，'+flipped.length+' 对出现过双方各自领先超过 2 分的情况。序贯检验达标的组合列在下方。')+
   (s.counts.up+s.counts.down?'<details><summary>已达检验门槛 · '+(s.counts.up+s.counts.down)+' 对</summary>'+table(['领先组合','对照组合','共同卷','平均分差','胜 / 接近 / 负'],s.comparisons.filter(c=>['up','down'].includes(c.status)).map(c=>{
     const up=c.status==='up'
     return [name(up?c.a:c.b),name(up?c.b:c.a),c.diffs.length,fmtDiff(up?c.avg:-c.avg),up?wins(c):[c.losses,c.close,c.wins].join(' / ')]
   }))+'</details>':hint('还没有组合达到门槛。'))):''
 const comparisons=block('同卷对比',hint('每行只用该组合与对照都参加、且计划内答卷收齐的卷。分差为本行减对照，平均分和 Token 均按该行共同卷计算。次数列是本行累计已完成次数，括号内为每 7 套计划次数。')+
   '<div class="flex ref">对照组合 '+choose+'</div>'+
   (s.complete?table(['模型','档位','逻辑','科研','综合','Token','次数','共同卷','分差','胜 / 接近 / 负','判断'],s.records.map((r,i)=>{
      const c=s.comparisons.find(t=>t.a===i&&t.b===anchor||t.a===anchor&&t.b===i)
      const n=r.sampled.length
      const avg=f=>r.sampled.reduce((v,x)=>v+f(x),0)/n
      const v=c?(c.a===i?c.left:c.right):{score:avg(x=>x.score),logic:avg(x=>x.logic),research:avg(x=>x.research),tokens:avg(x=>x.usage.totalTokens)}
      let result='对照'
      if(c)result=c.status==='unknown'||c.status==='conflict'?statusText[c.status]:(c.status==='up')===(c.a===i)?'本行占优':'对照占优'
      return [...cells({...r,...v}),num(Math.round(v.tokens)),n+(s.allocation?'（'+s.allocation[i]+'）':''),c?c.diffs.length:n,c?fmtDiff(c.a===i?c.avg:-c.avg):'—',!c?'—':c.a===i?wins(c):[c.losses,c.close,c.wins].join(' / '),result]
   })):hint('等待第一套完整卷，已收答卷列在下方。')))
 const labels=['模型','档位','逻辑','科研','综合','Token','原卷']
 const body=rows=>table(labels,rows.map(r=>[...cells(r),num(r.usage.totalTokens),btn('paper-'+trials.indexOf(r),'核对','link')]))
 const open=s.partial.length?block('第 '+s.next+' 卷 · '+s.partial.length+'/'+s.expected.length+' 组，暂未计入',body(s.partial)):''
 const history=s.forms.map((form,k)=>'<details><summary>复测卷 '+(k+1)+' · '+form.filter(Boolean).length+' 组</summary>'+body(form.filter(Boolean))+'</details>').reverse().join('')
 return focusView+head+sign+comparisons+open+block('原始答卷与判据',hint('前 4 套全体参测，随后用 60,000 除以每组前四套平均 Token，四舍五入并限制在 2–7 次。每 7 套中有两套全员参测，其余按预定名单配对。每对在各自共同卷上依序检验一次，未派发的组合不计为失败。')+history+(s.pilots.length?'<details><summary>校准卷 · 不计入复测</summary>'+body(s.pilots)+'</details>':'')+
   hint('逻辑和科研各占一半。相对每项都猜 50%，估计误差下降多少百分比就得多少分。误差采用均方根，负分表示误差更大。旧轮次、加试和校准卷不参与。未完成 '+s.failed+' 次，其中 '+s.missing+' 次无用量回执。')+
   hint('以整卷为单位，检验在相同出题分布下新卷胜率能否超过一半。每卷按胜或未胜分别乘以 1 + λ 或 1 − λ，取 λ 为 0.5、0.8、1 三种累积乘积的均值，再取历史峰值。主检验峰值 '+fixed(p.peak)+'，门槛 40。其余 282 对均检查两个方向，门槛 22,560，合计误报率上界为 5%。假设新卷独立、服务稳定、缺失无偏。证据不足时也不能认定等效。'))
}
function inspectTrial(r){
 const form=paper(r.seed)
 modal(models[r.model]+' · '+r.level+' · '+(r.seed?'卷 '+r.seed:'校准卷'),'<p class="hint">'+esc(form.prompt.split('\n')[0])+'</p>'+form.items.map((q,i)=>'<p class="hint">'+esc(q.question)+'</p><p class="hint">作答　'+(r.answers?esc(r.answers[i].join(' ')):'已清除（仅保留结果）')+'<br>枚举结果　'+q.target.map(fixed).join(' ')+'<br>全猜 50% 的均方根误差　'+fixed(q.baseline)+' 个百分点</p>').join(''))
}
function render(){
 const p=path(),arr=inRound(),receipts=arr.concat(extras.filter(r=>r.round===round))
 document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('active',a.hash==='#'+p))
 document.querySelector('h1').textContent={overview:'模型表现',history:'历史记录',tasks:'测试题集',stability:'稳定性复测'}[p]
 $('round').parentElement.style.display=p==='stability'?'none':''
 $('begin').style.display=p==='stability'?'none':''
 if(p==='stability'){
   $('meta').innerHTML='同题整卷 · 6 个模型 × 4 档<i></i>'+num(totals(trials))+' Token（含校准，仅已知回执）'
   $('view').innerHTML=study()
   $('status').hidden=!job?.busy&&!job?.replication
   return
 }
 if(!focused()&&['logic','research'].includes(metric))metric='score'
 $('status').hidden=!job||(!job.busy&&job.round!==round)
 $('round').innerHTML=Array.from({length:Math.max(homeRound(),round)},(_,i)=>'<option value="'+(i+1)+'">第 '+(i+1)+' 轮 · '+bankLabel(form(rows,i+1).version)+(isArchivedRule(roundRule(rows,i+1))?' · 旧规则':'')+'</option>').reverse().join('')
 $('round').value=round
 const rRule=roundRule(rows,round)
 const progress=rRule==='perq-untimed-v1'?arr.filter(r=>r.valid).length+' 组已完成':rRule==='perq-timed-v1'?arr.filter(r=>r.valid).length+' 组已计分 · '+arr.filter(r=>r.valid).reduce((n,r)=>n+(r.qTimeout?.filter(Boolean).length??0),0)+' 题超时':arr.filter(r=>r.valid).length+' 份有效 · '+arr.filter(isTimeout).length+' 份超时'
 $('meta').innerHTML=icon('calendar',15)+(receipts.length?stamp(Math.max(...receipts.map(r=>r.at)))+' 更新':'尚未评测')+'<i></i>'+sheet(currentForm().seed,currentForm().version).items.length+' 道题'+([focus,probe].includes(currentForm().version)?' · 16 项':currentForm().version===published?' · 公开基准':'')+'<i></i>'+progress+' · 共 24 组<i></i>'+num(totals(receipts))+' Token'+(receipts.some(r=>!completeTokens(r))?'（仅已知回执）':'')
 $('view').innerHTML=p==='overview'?overview():p==='history'?bonusTable()+history():tasks()
 if($('graph')){chart();observer.disconnect();observer.observe($('graph'))}
}

const observer=new ResizeObserver(()=>chart())
function chart(){
 const el=$('graph')
 if(!el)return
 const [title,val,unit]=metrics[metric],bars=graph==='compare'
 const start=Math.max(1,round-7)
 const xs=bars?all.filter(i=>visible.has(i)):graph==='levels'?levels:comparableRounds(rows,round,start)
 const series=all.filter(i=>visible.has(i)).map(i=>[i,xs.map(x=>bars?(x===i?find(i):null):graph==='levels'?find(i,x):find(i,level,x)).map(r=>r&&Number.isFinite(val(r))?r:null)]).filter(([,arr])=>arr.some(Boolean))
 $('legend').innerHTML=bars?'':series.map(([i])=>'<span>'+dot(i)+models[i]+'</span>').join('')+(graph==='trend'&&xs.length===1?'<span>同规则仅 1 轮，暂无连线</span>':'')
 if(!series.length){el.innerHTML='<div class="empty">'+(metric==='time'?'暂无完整交卷':'暂无所选组合的成绩')+'</div>';return}
 const w=el.clientWidth,h=el.clientHeight,left=w<430?34:46,right=w-14,top=15,base=h-(bars?39:27),span=right-left
 const peak=Math.max(1,...series.flatMap(([,a])=>a.filter(Boolean).map(val)))
 const step=10**Math.floor(Math.log10(peak/4))
 const max=['score','logic','research'].includes(metric)?100:Math.ceil(peak/4/step)*step*4
 const X=j=>left+span*(xs.length===1?.5:bars?(j+.5)/xs.length:.07+.86*j/(xs.length-1))
 const Y=v=>base-(base-top)*v/max
 let svg='<svg viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+title+'">'
 const label=(x,y,t,a='middle',attrs='')=>'<text x="'+x+'" y="'+y+'" text-anchor="'+a+'" '+attrs+'>'+t+'</text>'
 for(let j=0;j<=4;j++){
   const v=j*max/4,y=Y(v)
   svg+='<path d="M'+left+' '+y+'H'+right+'" stroke="var(--line)" stroke-dasharray="'+(j?'4 5':'none')+'"/>'+label(left-8,y+4,num(+v.toFixed(2)),'end')
 }
 xs.forEach((x,j)=>{
   const a=bars?models[x].split(' '):[graph==='levels'?x:'第'+x+'轮']
   svg+=label(X(j),base+18,w<500&&bars?a[0].slice(4):a[0])
   if(a[1])svg+=label(X(j),base+33,a[1])
 })
 const points=[]
 for(const [i,arr] of series){
  const c=colors[i],bw=Math.min(46,span/xs.length*.46)
  let prev
  arr.forEach((r,j)=>{
   if(!r){prev=null;return}
   const x=X(j),valN=val(r),y=Y(valN)
   const ix=points.push({x,y,t:models[i]+' · '+r.level+'　'+num(valN)+(unit||' Token')})-1
   const att='class="mark" tabindex="0" data-point="'+ix+'" aria-label="'+points[ix].t+'"'
   if(bars){
    svg+='<defs><linearGradient id="g'+i+'" x2="0" y2="1"><stop stop-color="'+c+'"/><stop offset="1" stop-opacity=".52" stop-color="'+c+'"/></linearGradient></defs><rect '+att+' x="'+(x-bw/2)+'" y="'+y+'" width="'+bw+'" height="'+Math.max(2,base-y)+'" rx="'+Math.min(7,bw/5)+'" fill="url(#g'+i+')"/>'+label(x,y-7,num(valN),'middle','style="font-weight:600;fill:var(--minor)"')
   }else{
    if(prev)svg+='<path d="M'+prev.x+' '+prev.y+' C'+((prev.x+x)/2)+' '+prev.y+' '+((prev.x+x)/2)+' '+y+' '+x+' '+y+'" stroke="'+c+'" stroke-width="2.6" fill="none"/>'
    svg+='<circle '+att+' cx="'+x+'" cy="'+y+'" r="5" fill="'+c+'" stroke="var(--panel)" stroke-width="2"/>'
   }
   prev={x,y}
  })
 }
 el.innerHTML=svg+'</svg><div hidden id="tip"></div>'
 for(const e of el.querySelectorAll('.mark')){
  e.onfocus=e.onmouseenter=()=>{const p=points[e.dataset.point],t=$('tip');t.textContent=p.t;t.hidden=false;t.style.left=Math.max(t.offsetWidth/2,Math.min(w-t.offsetWidth/2,p.x))+'px';t.style.top=p.y-10+'px'}
  e.onblur=e.onmouseleave=()=>$('tip').hidden=true
 }
}
function modal(title,html){
 $('modal').classList.toggle('setup',title==='开始评测')
 $('inner').innerHTML='<div class="phead"><h2>'+title+'</h2>'+btn('close',icon('x'),'icon','aria-label="关闭"')+'</div>'+html
 if(!$('modal').open)$('modal').showModal()
}
function detail(r){
 const u=r.usage
 modal(models[r.model]+' · '+r.level,(r.note?'<p class="hint">'+esc(r.note)+'</p>':'')+(u?'<p>'+(completeTokens(r)?'总计 ':'回执不全，用量 ')+tokenLabel(r)+' Token · 输入 '+num(u.inputTokens)+' · 输出 '+num(u.outputTokens)+'（含推理 '+num(u.reasoningOutputTokens)+'）</p>':'')+timingDetails(r)+
 (r.valid?'<p>第 '+r.round+' 轮 · '+r.score+' 分 · '+(r.ms/1000).toFixed(1)+' 秒 · '+(metrics.value[1](r)??'—')+' 分 / 千 Token</p>'+marks(r)+sheet(r.seed,r.version).items.map((q,i)=>{const qi=r.questions?.[i];const qMeta=qi?'<br><small>'+(qi.ms/1000).toFixed(1)+' 秒'+(qi.usage?' · '+num(qi.usage.totalTokens)+' Token':'')+'</small>':'';return '<details><summary class="item"><span>0'+(i+1)+'　'+(q.tier?q.tier+' · ':'')+q.topic+'</span><b class="'+(r.hits[i]?'good':'bad')+'">'+(r.checks||r.points?given(r,i)+qMeta:(r.answers?esc(r.answers[i]):'已清除')+(r.hits[i]?'　✓':'　✕　正确值 '+q.answer))+'</b></summary>'+statement(q)+(q.why?'<p>参考答案　'+q.answer+'</p>'+reason(q):'')+'</details>'}).join(''):'<p>'+esc(r.error||'格式不符，未计分')+'</p>'))
}
function toggle(set,x){set.has(x)?set.delete(x):set.add(x)}
function selectedPairs(){return [...draft.models].flatMap(i=>[...draft.levels].map(l=>[i,l]))}
function getPicks(targetRound=draft.round){return selectedPairs().filter(([i,l])=>!find(i,l,targetRound)&&!rows.some(r=>r.round===targetRound&&r.science&&!isPerqFault(r)&&r.model===i&&r.level===l))}
async function inspect(){
 const current=draft
 current.account=null;current.problem=null
 setup()
 try{current.account=await api('capacity',{})}catch(e){current.problem=e.message}
 if(current===draft&&$('modal').open&&$('modal').classList.contains('setup'))setup()
}
const batchBudget=(picks,perq)=>draft.budget??(perq&&picks.length>1?120000:10000)
function planState(){
 const runs=Math.max(1,Math.min(64,Math.trunc(Number(draft.runs)||1)))
 const targetRounds=Array.from({length:runs},(_,k)=>draft.round+k)
 const roundPicks=targetRounds.map(r=>[r,getPicks(r)])
 const picks=roundPicks.flatMap(([,ps])=>ps)
 const activeFirst=roundPicks.find(([,ps])=>ps.length)?.[1]??[]
 const rule=roundRule(rows,draft.round),perq=isPerqRule(rule),untimed=rule==='perq-untimed-v1'
 const calls=roundPicks.reduce((tot,[r,ps])=>tot+ps.reduce((n,[i,l])=>n+(perq?4-(attempt(i,l,r)?.questions?.length??0):1),0),0)
 const avg=rows.filter(r=>r.version===version&&r.ruleSet===rule&&r.valid&&r.usage?.totalTokens)
 const observed=avg.flatMap(r=>perq?r.questions??[]:[r]).filter(q=>q.usage?.totalTokens)
 const estimate=observed.length?Math.round(totals(observed)/observed.length):null
 const account=draft.account
 const unsupported=account&&picks.some(([i,l])=>!account.supported[i].includes(l))
 const ready=account&&!unsupported&&picks.length
 const budget=batchBudget(activeFirst,perq)
 const {width,waves,probes}=preview(activeFirst,perq?draft.parallel:1,budget)
 const spanInfo=runs===1?'仅第 '+draft.round+' 轮':'第 '+targetRounds[0]+'–'+targetRounds.at(-1)+' 轮 · 共 '+runs+' 轮'
 const plan=!picks.length?'请选择所选轮次内还未测过的组合。':unsupported?'<span class="bad">本机暂不支持所选组合，请调整模型或档位。</span>':
   '<b>'+(runs>1?'共 '+runs+' 轮 · 合计 ':'')+picks.length+' 组 · 最多 '+calls+' 次答题</b>'+(estimate?'　按已有回执估计约 '+num(calls*estimate)+' Token':'')+
   (probes?'<div class="probe-path">'+waves.map(n=>'<b>'+n+' 路</b>').join(' → ')+'</div>'+(width<Math.min(activeFirst.length,draft.parallel)?'受预算限制，单轮最多检测 '+width+' 路。':'')+'单轮最多另发 '+probes+' 次短请求，计入预算。正式题超时后，并发数减半。':
   '<br>'+(activeFirst.length>1&&perq&&draft.parallel>1?'预算仅支持单路起跑，调高预算可开启检测。':'单路运行，不额外发送检测请求。'))
 return {runs,perq,untimed,budget,probes,ready,spanInfo,plan}
}
function setup(){
 const {runs,perq,untimed,budget,probes,ready,spanInfo,plan}=planState()
 const options=Array.from({length:latest},(_,i)=>[i+1,'第 '+(i+1)+' 轮 · '+(rows.some(r=>r.round===i+1)?'补测':bankLabel(version))]).filter(([n])=>form(rows,n).version===version&&!isArchivedRule(roundRule(rows,n))).reverse()
 if(rows.length)options.push([latest+1,'第 '+(latest+1)+' 轮 · '+bankLabel(version)])
 const choice=(arr,name)=>arr.map((t,i)=>{const v=name==='levels'?t:i;return btn(name+'-'+v,t,draft[name].has(v)?'on':'','aria-pressed="'+draft[name].has(v)+'"')}).join('')
 const timing=untimed?'四题分开发送，不设时间上限，完整记录完成用时与 Token。':perq?'四题分开发送，每题限时 900 秒，超时仅该题计 0。':'四题共用 900 秒，超时整卷计 0。'
 const account=draft.account
 const check=account?'<b class="good">'+icon('check',16)+'账户已核对</b><span>周用量 '+account.week+'%'+(account.short?' · '+account.short.minutes+' 分钟窗口 '+account.short.used+'%':'')+' · 可用 '+account.supported.flat().length+' 组</span>':
   draft.problem?'<span class="bad">'+esc(draft.problem)+'</span>'+btn('inspect','重试','link'):'正在核对账户和可用档位，不发题…'
 const settings='<div class="settings">'+
   (perq?'<label>并发检测上限'+select('parallel',[1,2,3,4,6,8,12,16,24].map(n=>[n,n===1?'仅串行':n+' 路']),draft.parallel)+'</label>':'')+
   '<label>单轮软预算 <small>Token</small>'+select('cap',(perq?budgets:budgets.slice(0,4)).map(v=>[v,num(v)]),budget)+'</label></div>'
 modal('开始评测','<div class="account" role="status">'+check+'</div>'+
   '<div class="item">起始轮次'+select('target',options,draft.round)+'</div>'+
   '<div class="item">连跑次数 <small class="minor">自由设定（1–64 轮）</small><div class="flex"><input id="runs" class="runs-input" type="number" min="1" max="64" step="1" value="'+runs+'" aria-label="连跑次数"><span id="runsSpan" class="minor">'+spanInfo+'</span></div></div>'+
   '<div class="between"><h3>选择模型</h3>'+btn('chooseAll','全选模型','link')+'</div><div class="choice">'+choice(models,'models')+'</div>'+
   '<h3>推理档位</h3><div class="choice levels">'+choice(levels,'levels')+'</div>'+settings+
   '<div id="runPlan" class="run-plan">'+plan+'</div>'+
   '<div class="hint">'+timing+(perq?'短请求只估计当前承载能力。':'')+'在途请求可能超出软预算。</div>'+
   '<details class="hint"><summary>计分规则与额度保护</summary>允许内部搜索、模拟和估计，禁止外部工具、联网和重试。'+
   (perq?'按通过的最高档调度，周用量读数变化时暂停发题。检测用量只计入当前批次，不计入模型历史成绩。':'')+'仅保存指标，不保存作答内容。</details>'+
   '<div class="actions">'+btn('close','取消','btn')+btn('confirm',probes?'检测并开始':'确认运行','btn primary',ready?'':'disabled')+'</div>')
}
function syncRunsUI(){
 const {probes,ready,spanInfo,plan}=planState()
 const span=$('runsSpan'),box=$('runPlan'),btnEl=document.querySelector('[data-action="confirm"]')
 if(span)span.textContent=spanInfo
 if(box)box.innerHTML=plan
 if(btnEl){btnEl.disabled=!ready;btnEl.textContent=probes?'检测并开始':'确认运行'}
}
$('begin').onclick=()=>{
 const done=i=>rows.some(r=>r.round===round&&r.model===i&&r.level===level&&(r.valid||(r.science&&!isPerqFault(r))))
 const i=all.find(i=>visible.has(i)&&!done(i))??all.find(i=>visible.has(i))??0
 draft={round:isArchivedRule(roundRule(rows,round))?(roundRule(rows,latest)==='perq-untimed-v1'?latest:latest+1):currentForm().version!==version?homeRound():done(i)&&!all.some(j=>!done(j))?latest+1:round,runs:1,models:new Set([i]),levels:new Set([level]),parallel:4}
 inspect()
}
$('modal').onclick=e=>{if(e.target===$('modal'))$('modal').close()}
document.addEventListener('change',e=>{
 if(e.target.id==='anchor'){anchor=Number(e.target.value);render()}
 if(e.target.id==='round'){round=+e.target.value;render()}
 if(e.target.id==='measure'){gridMeasure=e.target.value;render();return}
 if(e.target.id==='metric'){metric=e.target.value;chart()}
 if(e.target.id==='cap'){draft.budget=+e.target.value;setup()}
 if(e.target.id==='parallel'){draft.parallel=+e.target.value;setup()}
 if(e.target.id==='target'){draft.round=+e.target.value;if(!isPerqRule(roundRule(rows,draft.round))&&draft.budget>40000)draft.budget=40000;setup()}
})
document.addEventListener('input',e=>{
 if(e.target.id==='runs'){draft.runs=Math.max(1,Math.min(64,Math.trunc(Number(e.target.value)||1)));syncRunsUI()}
})
document.addEventListener('click',async e=>{
 const b=e.target.closest('[data-action]')
 if(!b)return
 const [a,k]=b.dataset.action.split('-')
 if(a==='paper')return inspectTrial(trials[+k])
 if(a==='close')return $('modal').close()
 if(a==='inspect')return inspect()
 if(a==='bonus')return bonusDetail(extras[+k])
 if(a==='info')return detail(rows[+k])
 if(a==='chooseAll'){draft.models=new Set(all);return setup()}
 if(a==='models'||a==='levels'){toggle(draft[a],a==='models'?+k:k);return setup()}
 if(a==='confirm'||a==='stop'){
  b.disabled=true
  try{
   if(a==='stop')await api('stop',{})
   else{
    const runs=Math.max(1,Math.min(64,Math.trunc(Number(draft.runs)||1)))
    const roundPicks=Array.from({length:runs},(_,k)=>getPicks(draft.round+k))
    const activeFirst=roundPicks.find(ps=>ps.length)??[]
    const perq=isPerqRule(roundRule(rows,draft.round))
    await api('run',{bank:version,picks:runs>1?selectedPairs():getPicks(draft.round),round:draft.round,runs,budget:batchBudget(activeFirst,perq),parallel:perq?'auto':1,maxParallel:draft.parallel,science:strictBanks.includes(version)&&!rows.some(r=>r.round===draft.round&&!r.science)})
    round=draft.round;level=[...draft.levels][0];visible=new Set(all)
    $('modal').close();render()
   }
   await refresh()
  }catch(e){b.disabled=false;$('modal').close();toast(e.message)}
  return
 }
 if(a==='export'){
  const fields=['version','seed','round','model','level','valid','score','logic','research','input','cached','output','reasoning','total','ms','timestamp','split','chargedTokens','parts','heuristic','test','tieRound','timeout','ruleSet','promptHash']
  const data=inRound().concat(extras.filter(r=>r.round===round)).map(r=>[r.version,r.seed,round,models[r.model],r.level,r.valid,isTimeout(r)?0:r.score,isTimeout(r)?0:r.logic,isTimeout(r)?0:r.research,r.usage?.inputTokens,r.usage?.cachedInputTokens,r.usage?.outputTokens,r.usage?.reasoningOutputTokens,r.usage?.totalTokens,r.ms,new Date(r.at).toISOString(),Boolean(r.split),(r.charged??r.usage)?.totalTokens,r.partCount??r.parts?.length??(r.valid?1:0),isHeuristic(r),r.tie===undefined?'main':'tiebreak',r.tie===undefined?'':r.tie+1,isTimeout(r),r.ruleSet,r.promptHash])
  download(new Blob(['\ufeff'+[fields,...data].map(x=>x.join(',')).join('\r\n')],{type:'text/csv'}),'csv');return
 }
 if(a==='table'){tableView=k;render();return}
 if(a==='mround'){const n=+k;excludedRounds.has(n)?excludedRounds.delete(n):excludedRounds.add(n);render();return}
 if(a==='pick')toggle(visible,+k)
 if(a==='all')visible=visible.size===all.length?new Set():new Set(all)
 if(a==='level')level=k
 if(a==='graph')graph=k
 render()
})
function download(blob,ext){
 const a=document.createElement('a')
 a.href=URL.createObjectURL(blob);a.download='radar-'+round+'-'+level+'.'+ext;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)
}
async function capture(){
 const panel=document.querySelector('main'),clone=panel.cloneNode(true),w=panel.offsetWidth,h=panel.offsetHeight
 clone.querySelector('.actions').remove()
 clone.querySelector('#status').remove()
 clone.querySelectorAll('select').forEach(s=>s.replaceWith(document.createTextNode($(s.id).selectedOptions[0].text)))
 clone.querySelector('h1').textContent='降智雷达 · '+(path()==='overview'?level:clone.querySelector('h1').textContent)
 const css=Array.from(document.styleSheets[0].cssRules).map(r=>r.cssText).join('\n').replaceAll(':root','.page')
 clone.className='page '+document.documentElement.className
 clone.style.cssText='box-sizing:border-box;background:var(--bg);color:var(--ink);font-size:14px;padding:24px;width:100%;height:100%'
 const st=document.createElement('style');st.textContent=css;clone.prepend(st)
 const W=w+48,H=h+70
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+W+'" height="'+H+'"><foreignObject width="100%" height="100%">'+new XMLSerializer().serializeToString(clone)+'</foreignObject></svg>'
 const img=new Image();img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);await img.decode()
 const can=document.createElement('canvas');can.width=2*W;can.height=2*H
 can.getContext('2d').drawImage(img,0,0,can.width,can.height)
 return new Promise((ok,fail)=>can.toBlob(b=>b?ok(b):fail()))
}
$('copy').onclick=async()=>{
 try{
  const blob=await capture()
  try{await navigator.clipboard.write([new ClipboardItem({'image/png':blob})]);toast('已复制评测图片')}
  catch{download(blob,'png');toast('剪贴板不可用，已下载图片')}
 }catch{toast('图片生成失败，请使用浏览器截图')}
}
window.addEventListener('hashchange',render)
await refresh(true)
setInterval(()=>refresh(),3000)
setInterval(updateClocks,1000)

