import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import {createInterface} from 'node:readline'
import {existsSync,readFileSync,readdirSync,mkdtempSync,rmSync,realpathSync,lstatSync} from 'node:fs'
import {join} from 'node:path'
import {homedir,tmpdir} from 'node:os'
import {sheet,slug,grade,signal,frontier,frustrated,frustrated10,strictBanks,version} from './quiz.mjs'
import {scienceRules,scienceLimitMs} from './frontier.mjs'
import {fairRules} from './frustrated10.mjs'
import {accountWindows} from './capacity.mjs'
// Historical prompt, only for verifying stored hashes. Never send on new attempts.
export const timedScienceRules = scienceRules.replace('六题共用','四题共用').replace('超时不补考','超时不补考，超时未交卷按 0 分计入排行榜')+'第四题全猜 50 得 0 分，最优整数估计得 100 分，按均方根误差线性计分，最低 0 分。'
const expired = () => Object.assign(Error('整卷 900 秒截止，未交卷'), {deadlineExceeded:true})
// Historical per-question 900 s timed protocol (Round 2 archive).
export const perqRuleSet='perq-timed-v1'
export const perqRules=fairRules.replace('四题共用 900 秒硬时限，超时未交卷按 0 分计入排行榜','本次只发一道题，本题单独 900 秒硬时限，只能提交一次，超时本题记 0 分，不补考')
// Current per-question untimed protocol: no artificial 900 s cutoff; rank by quality, then time / tokens within 3 pts.
export const perqUntimedRuleSet='perq-untimed-v1'
export const perqUntimedRules='本次为单题单次评测。禁用一切外部工具与联网，禁止重试；不设固定时间上限，将完整记录作答用时与 Token 消耗。不限制你的内部推理方法（允许数学推导、启发式构造、局部改进或近似估计），按所交可行解或估计的客观质量连续评分；综合得分相近时，按完成用时和总 Token 比较。'
const perqIntro='独立求解，禁用外部工具。只回一行答案，不加解释或题号。按连续质量评分（0–100，无效/不可行记 0）。'
const q4Note='全猜 50 得 0 分，最优整数估计得 100 分，按均方根误差线性计分，最低 0 分。'
export function perqPrompt(seed,i,bank=frustrated10,ruleSet=perqUntimedRuleSet){
  const {items}=sheet(seed,bank)
  const rules=ruleSet===perqRuleSet?perqRules:perqUntimedRules
  return rules+(i===3?q4Note:'')+'\n'+perqIntro+'\n'+items[i].question
}
// Grade one item on its own. Formatting problems zero only this item.
export function gradePerq(seed,i,raw,bank=frustrated10){
  const q=sheet(seed,bank).items[i]
  const s=String(raw??'').trim().replace(/^`+|`+$/g,'').trim().replaceAll('，',',').toUpperCase()
  if(!s||/[\n|｜]/.test(s))return {points:0,value:null,format:false}
  const r=q.grade(s)
  return {points:Math.round(r.points*100)/100,value:r.value,format:r.value!==null}
}
export function summarizePerq(questions){
  const pts=questions.map(q=>q.points),r2=x=>Math.round(x*100)/100
  return {valid:true,points:pts,values:questions.map(q=>q.value??null),
    hits:pts.map(p=>p>=99.99),qTimeout:questions.map(q=>!!q.timeout),
    logic:r2((pts[0]+pts[1])/2),research:r2((pts[2]+pts[3])/2),score:r2(pts.reduce((a,b)=>a+b,0)/4)}
}
// On Windows `codex` on PATH is often a .cmd shim; locate the native codex.exe binary directly.
export function findCodexBin(){
  if(process.platform!=='win32')return 'codex'
  const dirs=(process.env.PATH||'').split(';').filter(Boolean)
  for(const dir of dirs){
    const direct=join(dir,'codex.exe')
    if(existsSync(direct))return direct
  }
  const arch=process.arch==='arm64'?['codex-win32-arm64','aarch64-pc-windows-msvc']:['codex-win32-x64','x86_64-pc-windows-msvc']
  for(const dir of dirs){
    if(!existsSync(join(dir,'codex.cmd')))continue
    const candidates=[
      join(dir,'node_modules','@openai','codex','node_modules','@openai',arch[0],'vendor',arch[1],'bin','codex.exe'),
      join(dir,'node_modules','@openai','codex','vendor',arch[1],'bin','codex.exe')
    ]
    for(const bin of candidates)if(existsSync(bin))return bin
  }
  return 'codex.exe'
}
export const deadlineNote='单次连接约 15 分钟后会断开，请留出余量，目标在约 5 分钟内提交最佳答案。'

export class Runner {
  #ownedCwd
  next=0
  pending=new Map()
  constructor({inspectOnly=false}={}){
    const dir=process.env.CODEX_HOME||join(homedir(),'.codex')
    const conf=join(dir,'config.toml')
    const mcp=existsSync(conf)?[...readFileSync(conf,'utf8').matchAll(/^\s*\[mcp_servers\.([\w-]+)\]/gm)].map(m=>m[1]):[]
    const args=['app-server','-c','model_providers.radar_local={name="OpenAI",wire_api="responses",requires_openai_auth=true,supports_websockets=true,stream_idle_timeout_ms=3600000,stream_max_retries=0,request_max_retries=0}',
      ...['apps','plugins','computer_use','hooks','memories','image_generation','shell_tool','view_image','multi_agent'].flatMap(f=>['--disable',f]),
      ...mcp.flatMap(name=>['-c','mcp_servers.'+name+'.enabled=false']),'-c','web_search="disabled"','-c','project_doc_max_bytes=0']
    this.inspectOnly=inspectOnly
    if(!inspectOnly)this.emptyCwd=this.#ownedCwd=realpathSync(mkdtempSync(join(tmpdir(),'radar-empty-')))
    this.child=spawn(findCodexBin(),args,{stdio:['pipe','pipe','ignore'],windowsHide:true,cwd:this.emptyCwd})
    this.closed=new Promise(resolve=>this.child.once('close',resolve))
    const closed=()=>{for(const task of this.pending.values())task.reject(Error('无法连接本机 Codex'));this.pending.clear();this.fail?.(Error('Codex 已断开'))}
    this.child.on('error',closed).on('exit',closed)
    this.child.stdin.on('error',closed)
    createInterface({input:this.child.stdout}).on('line',line=>{
      let x
      try{x=JSON.parse(line)}catch{return}
      if(x.method){
        if(x.id!=null) this.send({id:x.id,error:{code:-32601,message:'Unavailable'}})
        else this.event?.(x.method,x.params)
        return
      }
      const p=this.pending.get(x.id)
      if(!p)return
      this.pending.delete(x.id)
      if(x.error)p.reject(Error('Codex 请求失败 '+p.method+' ('+x.error.code+')'))
      else p.resolve(x.result)
    })
  }
  send(x){this.child.stdin.write(JSON.stringify(x)+'\n')}
  rpc(method,params={}){
    return new Promise((resolve,reject)=>{
      const id=++this.next
      const timer=setTimeout(()=>{this.pending.delete(id);reject(Error('Codex 连接超时'))},20000)
      this.pending.set(id,{method,resolve:x=>{clearTimeout(timer);resolve(x)},reject:e=>{clearTimeout(timer);reject(e)}})
      this.send({id,method,params})
    })
  }
  wipeEmptyCwd(){
    if(!this.#ownedCwd||this.emptyCwd!==this.#ownedCwd||lstatSync(this.emptyCwd).isSymbolicLink()||
      realpathSync(this.emptyCwd)!==this.#ownedCwd)throw Error('临时目录身份异常，已停止')
    for(const name of readdirSync(this.#ownedCwd)){
      rmSync(join(this.#ownedCwd,name),{recursive:true,force:true,maxRetries:3})
    }
  }
  async close(){
    if(!this.#ownedCwd&&!this.inspectOnly)return
    if(this.child.pid!=null&&!this.child.killed&&this.child.exitCode===null){
      try{this.child.kill()}catch{}
    }
    let timer
    try{
      await Promise.race([this.closed,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('等待隔离进程退出超时')),5000)})])
    }finally{clearTimeout(timer)}
    if(this.inspectOnly)return
    this.wipeEmptyCwd()
    rmSync(this.#ownedCwd,{recursive:true,force:true,maxRetries:3})
    this.#ownedCwd=null
  }
  async init(){
    await this.rpc('initialize',{clientInfo:{name:'radar_local',version:'1.0.0'},capabilities:{experimentalApi:true}})
    this.send({method:'initialized'})
    const {account}=await this.rpc('account/read')
    if(account?.type!=='chatgpt')throw Error('仅支持已用 ChatGPT 登录的本机 Codex')
    this.models=(await this.rpc('model/list',{limit:50})).data
    if(this.inspectOnly)return this.quota()
    const lists=await this.rpc('skills/list',{cwds:[this.emptyCwd]})
    this.skipSkills=lists.data.flatMap(d=>d.skills.map(s=>({path:s.path,enabled:false})))
    return this.quota()
  }
  async quota(){
    this.windows=accountWindows(await this.rpc('account/rateLimits/read'))
    return this.windows.week
  }
  supports(model,level){
    return this.models.some(m=>m.model===slug(model)&&m.supportedReasoningEfforts.some(e=>e.reasoningEffort===level))
  }
  async run(model,level,seed,options={}){
    const bank=options.bank??version
    const {prompt}=options.test??sheet(seed,bank)
    const judge=options.test?.grade??(raw=>grade(seed,raw,bank))
    if(options.science){
      if(!strictBanks.includes(bank)||options.split||options.previous||options.test)throw Error('严格限时整卷只允许整卷一次作答')
      const ruleSet=bank===frustrated10?(options.ruleSet??'fair-timed-v1'):'science-legacy'
      if(bank===frustrated10&&ruleSet!=='fair-timed-v1')throw Error('旧规则已归档，逐题限时请使用逐题入口')
      const note=bank===frustrated10?fairRules:bank===frustrated?scienceRules.replace('六题共用','四题共用'):scienceRules
      const text=note+'\n'+prompt
      const stamp={promptHash:createHash('sha256').update(text).digest('hex'),limitMs:scienceLimitMs,note,ruleSet}
      try{
        const {raw,...meta}=await this.answer(model,level,text,true)
        if(meta.ms>scienceLimitMs||meta.retries){
          throw Object.assign(meta.ms>scienceLimitMs?expired():Error('禁止重试，本卷未计分'),{usage:meta.usage})
        }
        return {...meta,...stamp,...judge(raw)}
      }catch(e){e.trial=e.deadlineExceeded?{...stamp,deadlineExceeded:true}:stamp;throw e}
    }
    if(!options.split){
      const {raw,...meta}=await this.answer(model,level,prompt)
      return {...meta,...judge(raw)}
    }
    // Recovery mode for incomplete long calls. Keep the original numbering and item text.
    const [intro,...questions]=prompt.split('\n')
    const signalPart=bank===signal&&!options.test
    const frontierPart=bank===frontier&&!options.test
    const frustratedPart=[frustrated,frustrated10].includes(bank)&&!options.test
    const parts=[],usage={}
    const add=u=>{for(const [k,v] of Object.entries(u??{}))if(Number.isFinite(v))usage[k]=(usage[k]??0)+v}
    const previous=options.previous?.parts??(options.previous?[options.previous]:[])
    parts.push(...previous)
    const size=options.chunk??4
    const start=parts.reduce((n,p)=>n+p.answers.length,0)
    const timed=signalPart&&start>0
    for(let i=start;i<questions.length;){
      const count=options.test||i%2||timed&&i===start?1:(frontierPart||frustratedPart)?Math.min(size,questions.length-i):Math.min(size,4-(i%4))
      const head=options.test?'独立求解，禁用工具。只需快速提交较优可行解，可用启发式近似，无需证明或穷举。只回一串大写字母。':
        frustratedPart?intro.replace(/4\s*段/,count+' 段'):
        frontierPart?intro.replace(/6\s*段/,count+' 段')+(options.timeHint?deadlineNote:''):
        signalPart?intro.replace(/8\s*段/,count+' 段')+(timed?'本次为限时续测，单次连接约15分钟会断开。请在约5分钟内提交当前最佳可行答案，允许近似解。':''):
        count===4?intro.replace('8段','4段').replace('1、2、5、6',i?'5、6':'1、2').replace('3、4、7、8',i?'7、8':'3、4'):
        '独立答题，禁用工具。只回一行'+(count===2?'两段，用 | 隔开，每题一段':'一段')+'，无解释。'+
        (i%4<2?'每题给一串不重复的大写字母代表你的最佳可行方案，达到最优得满分，按比随机可行目标均值的改善程度计部分分。只需快速提交较优的可行方案。可用启发式近似，不必穷举、证明最优或计算最终得分，请避免长时间搜索。':
        '每题给两个非负十进制整数，中间英文逗号，每数独立计分。集合码为成员权重之和，A起依次1,2,4,8,…。')
      const text=[head,...questions.slice(i,i+count)].join('\n')
      try{
        if(i>0&&await this.quota()!==options.before)throw Error('周用量读数变化，已暂停')
        if(this.stopped)throw Error('中断')
        const {raw,...meta}=await this.answer(model,level,text)
        add(meta.usage)
        // The unasked fields never enter a prompt and are discarded after validation.
        const fields=options.test?['A','A']:frustratedPart?['0','0','0','0']:frontierPart?['0','0','0','0','0','0']:['0','0','0,0','0,0','0','0','0,0','0,0']
        fields.splice(i,count,raw.trim().replace(/^`+|`+$/g,''))
        const parsed=judge(fields.join('|'))
        if(!parsed.valid)throw Error('分卷格式异常')
        parts.push({...meta,start:i,promptHash:createHash('sha256').update(text).digest('hex'),heuristic:timed||!signalPart&&!frontierPart&&count<4&&i%4<2,timed,answers:parsed.answers.slice(i,i+count)})
        i+=count
        options.progress?.(i,questions.length)
      }catch(e){
        add(e.usage)
        if(usage.totalTokens)e.usage=usage
        if(parts.length)e.partial={parts,answers:parts.flatMap(p=>p.answers)}
        throw e
      }
    }
    const raw=parts.flatMap(r=>r.answers).join('|')
    const charged=previous.length?{...usage}:undefined
    for(const part of previous)add(part.usage)
    const sum=k=>parts.reduce((n,p)=>n+p[k],0)
    return {model,level,at:Date.now(),ms:sum('ms'),retries:sum('retries'),
      usage,charged,parts,split:true,note:nameForSplit(model,level,parts.length)+(options.timeHint?' 每题均提示“'+deadlineNote+'”':parts.some(p=>p.timed)?' 第 '+(parts.find(p=>p.timed).start+1)+' 题起提示连接时限并允许提交近似解。':parts.some(p=>p.heuristic)?' 优化题分段提示可快速提交近似解。':''),...judge(raw)}
  }
  // Run the four items as independent requests. `done` holds items already
  // answered before an infrastructure fault so a resume never re-asks them.
  async runPerQuestion(model,level,seed,{bank=frustrated10,ruleSet=perqUntimedRuleSet,done=[],beforeQuestion,beforeSend,progress}={}){
    const timed=ruleSet===perqRuleSet
    const questions=done.slice()
    const usage={},chargedUsage={}
    const add=(dst,u)=>{for(const [k,v] of Object.entries(u??{}))if(Number.isFinite(v))dst[k]=(dst[k]??0)+v}
    for(const q of questions)add(usage,q.usage)
    for(let i=questions.length;i<4;i++){
      try{await beforeQuestion?.(i)}catch(e){e.questions=questions;throw e}
      if(this.stopped)throw Object.assign(Error('中断'),{questions})
      const text=perqPrompt(seed,i,bank,ruleSet)
      const promptHash=createHash('sha256').update(text).digest('hex')
      try{
        const {raw,...meta}=await this.answer(model,level,text,true,{timed,beforeSend})
        if(meta.retries)throw Object.assign(Error('禁止重试，本题未计分'),{usage:meta.usage})
        const g=gradePerq(seed,i,raw,bank)
        questions.push({i,points:g.points,value:g.value,format:g.format,ms:meta.ms,timing:meta.timing,usage:meta.usage,promptHash,timeout:false})
        add(usage,meta.usage);add(chargedUsage,meta.usage)
      }catch(e){
        if(e.deadlineExceeded){
          questions.push({i,points:0,value:null,format:false,ms:scienceLimitMs,timing:e.timing,usage:e.usage,promptHash,timeout:true})
          add(usage,e.usage);add(chargedUsage,e.usage)
        }else{
          e.questions=questions
          throw e
        }
      }
      progress?.(i+1,4,questions[i])
    }
    const ms=questions.reduce((n,q)=>n+q.ms,0)
    const charged=done.length?chargedUsage:undefined
    return {model,level,at:Date.now(),ms,retries:0,usage,charged,questions,ruleSet,limitMs:timed?scienceLimitMs:null,perQuestion:true,science:true,...summarizePerq(questions)}
  }
  async answer(model,level,prompt,science=false,{probe=false,timed=science,beforeSend}={}){
    if(this.inspectOnly)throw Error('只读预检禁止发题')
    const name=slug(model)
    if(!this.supports(model,level))throw Error('本机不支持该组合')
    const thread=await this.rpc('thread/start',{ephemeral:true,model:name,modelProvider:'radar_local',approvalPolicy:'never',sandbox:'read-only',environments:[],
      baseInstructions:'Answer the quiz unaided. Do not use tools. Return only the requested short answers in the specified format.',
      developerInstructions:'No tools. No commentary.',config:{model_reasoning_effort:level,service_tier:'default',skills:{config:this.skipSkills}},serviceTier:null})
    if(thread.model!==name||thread.reasoningEffort!==level||thread.modelProvider!=='radar_local')throw Error('模型或档位与选择不符，已停止')
    if(this.stopped)throw Error('中断')
    const id=thread.thread.id
    // A peer may have suspended the batch while thread/start was in flight.
    try{beforeSend?.()}catch(error){
      this.rpc('thread/unsubscribe',{threadId:id}).catch(()=>{})
      throw Object.assign(error,{notSent:true})
    }
    const start=performance.now()
    const elapsed=()=>Math.round(performance.now()-start)
    const timing=this.live={startedAt:Date.now(),ackMs:null,activityMs:null,answerMs:null}
    const finish=()=>({...timing,elapsedMs:elapsed()})
    let raw='',usage,issue,retries=0
    try{
      await new Promise((resolve,reject)=>{
        this.fail=reject
        const limit=probe?30000:timed?scienceLimitMs:science?null:1200000
        this.timer=limit?setTimeout(()=>{this.abortTurn();reject(probe?Error('并发检测超时'):timed?expired():Error('单次超时，已中断'))},limit):null
        this.event=(method,p)=>{
          if(p?.threadId!==id)return
          // The local RPC acknowledgement is not evidence that inference started.
          // Never retain a reasoning or message delta in timing telemetry.
          const answerEvent=method==='item/agentMessage/delta'||method==='item/completed'&&p.item?.type==='agentMessage'
          if(answerEvent)timing.answerMs??=elapsed()
          if(answerEvent||method.startsWith('item/reasoning/')||
            ['item/started','item/completed'].includes(method)&&p.item?.type==='reasoning')timing.activityMs??=elapsed()
          if(process.env.RADAR_DEBUG&&!method.includes('delta'))console.log(method,p.item?.type||'',p.error?.codexErrorInfo?Object.keys(p.error.codexErrorInfo).join():'')
          if(method==='thread/tokenUsage/updated')usage=p.tokenUsage?.last
          if(method==='error'&&p.willRetry){
            retries++
            if(science||probe){this.abortTurn();reject(Error('禁止重试，本卷未计分'));return}
          }
          if(method==='model/rerouted'||method==='model/changed')issue='发生模型切换'
          if(method==='item/completed'&&p.item.type==='agentMessage')raw=p.item.text
          if(method==='item/started'&&!['agentMessage','reasoning','userMessage'].includes(p.item.type)){
            this.abortTurn();reject(Error('检测到额外工具请求，已停止'))
          }
          if(method==='turn/completed'){
            if(p.turn.status==='completed')return resolve()
            // Keep only the protocol's error class. The upstream message may contain private data.
            const info=p.turn.error?.codexErrorInfo
            const kind=typeof info==='string'?info:Object.keys(info||{})[0]
            const label=/^[a-zA-Z]{2,50}$/.test(kind||'')?kind:''
            const msg=p.turn.error?.message??''
            const reason=/timed? ?out|timeout|deadline/i.test(msg)?'等待超时':/stream|disconnected|connection|socket/i.test(msg)?'连接中断':
              /rate limit|quota/i.test(msg)?'用量限制':/context length/i.test(msg)?'上下文限制':label
            reject(Error('本次请求未完成，未计分'+(reason?'（'+reason+'）':'')))
          }
        }
        this.rpc('turn/start',{threadId:id,model:name,effort:level,input:[{type:'text',text:prompt,text_elements:[]}]}).then(x=>{
          if(this.live!==timing)return
          timing.ackMs=elapsed()
          this.current={threadId:id,turnId:x.turn.id}
          if(this.stopped)this.interrupt()
        },reject)
      })
      if(timed&&performance.now()-start>scienceLimitMs)throw expired()
      if(issue)throw Error(issue)
      if(!usage?.totalTokens||![usage.inputTokens,usage.outputTokens,usage.totalTokens].every(n=>Number.isSafeInteger(n)&&n>=0)||
        usage.totalTokens!==usage.inputTokens+usage.outputTokens)throw Error('用量回执缺失或不一致，已停止')
      return {model,level,at:Date.now(),ms:elapsed(),timing:finish(),retries,usage,raw}
    }catch(error){
      error.timing=finish()
      if(usage?.totalTokens)error.usage=usage
      throw error
    }finally{
      clearTimeout(this.timer);this.event=this.current=this.fail=this.live=null
      this.rpc('thread/unsubscribe',{threadId:id}).catch(()=>{})
      try{this.wipeEmptyCwd()}catch{throw Object.assign(Error('临时目录清理失败，已停止'),{usage})}
    }
  }
  abortTurn(){if(this.current)this.rpc('turn/interrupt',this.current).catch(()=>{})}
  interrupt(){
    this.stopped=true
    this.abortTurn()
    // Cancellation must not turn into a scored timeout if the RPC never returns.
    this.fail?.(Error('中断'))
  }
}
function nameForSplit(model,level,n){
  return slug(model)+' '+level+' 分 '+n+' 次完成同一套原题，分卷的上下文和请求开销与整卷不同。'
}
