// Shared by the setup dialog and server. Estimates are reservations, never account limits.
export const reserve=([,level])=>({high:20000,xhigh:30000,max:50000,ultra:50000})[level]
export const budgets=[10000,20000,30000,40000,80000,120000,200000,400000,800000,1000000]
export const probeReserve=1000
function steps(width){
  const waves=[]
  if(width>1){
    for(let n=1;n<width;n*=2)waves.push(n)
    waves.push(width)
  }
  return {width,waves,probes:waves.reduce((a,b)=>a+b,0)}
}
export function preview(picks,maximum,budget){
  let width=0,held=0
  for(const pair of picks.slice(0,maximum)){
    const next=held+reserve(pair)
    // Retain the original soft-budget allowance for a single oversize question.
    if(width&&next+steps(width+1).probes*probeReserve>budget)break
    width++
    held=next
  }
  return steps(width)
}

export function accountWindows(response){
  const limits=response.rateLimitsByLimitId?.codex??response.rateLimits
  const windows=[limits?.primary,limits?.secondary].filter(Boolean)
  if(response.ordinaryUsageAllowed===false||limits?.spendControlReached||limits?.rateLimitReachedType||!windows.length||windows.some(w=>!Number.isFinite(w.usedPercent)||w.usedPercent<0||w.usedPercent>=100))
    throw Error('账户额度不足或无法确认额度，已停止')
  const week=windows.find(w=>w.windowDurationMins===10080)
  if(!week||week.usedPercent>=98)throw Error('周额度不足或无法确认额度，已停止')
  const other=windows.find(w=>w!==week)
  return {week:week.usedPercent,short:other?{minutes:other.windowDurationMins,used:other.usedPercent}:null}
}
