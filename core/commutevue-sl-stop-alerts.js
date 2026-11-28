const endpoint='https://deviations.integration.sl.se/v1/messages?line=67';
const stopName='frösunda torg';

export function hasSlStopAlertCoverage(journey,mode){
 return mode==='BUS'&&journey.region==='stockholm'&&!journey.needsClarification&&
  [journey.from,journey.to].some(name=>name?.trim().toLocaleLowerCase('sv-SE')===stopName);
}

export async function loadSlStopAlerts({fetcher=fetch,now=Date.now()}={}){
 const response=await fetcher(endpoint,{headers:{accept:'application/json'},signal:AbortSignal.timeout(2500)});
 if(!response.ok)throw new Error('SL deviations unavailable');
 const messages=await response.json();
 if(!Array.isArray(messages)||messages.length>1000)throw new Error('Invalid SL deviations');
 const alerts=messages.flatMap(message=>{
  const line=message?.scope?.lines?.find(line=>String(line.designation)==='67'&&line.transport_mode==='BUS');
  const matchesStop=message?.scope?.stop_areas?.some(area=>area.id===50392&&area.name?.toLocaleLowerCase('sv-SE')===stopName);
  const start=Date.parse(message?.publish?.from),end=Date.parse(message?.publish?.upto);
  const modified=Date.parse(message?.modified);
  const variant=message?.message_variants?.find(variant=>variant.language==='sv');
  if(!line||!matchesStop||!(start<=now&&now<end)||!(modified<=now)||!Number.isSafeInteger(message.deviation_case_id)||!variant?.header?.trim())return [];
  return [{id:'sl-'+message.deviation_case_id,title:variant.header.trim().slice(0,240),description:(variant.details||'').slice(0,1200),
   type:'disruption',status:'active',affectedLines:['67'],startAt:message.publish.from,endAt:message.publish.upto,modified}];
 }).slice(0,20);
 if(!alerts.length)throw new Error('No matching SL stop alerts');
 return {sourceUrl:endpoint,updatedAt:new Date(Math.max(...alerts.map(alert=>alert.modified))).toISOString(),alerts};
}
