const endpoint='https://deviations.integration.sl.se/v1/messages';
const normalize=value=>typeof value==='string'?value.normalize('NFC').trim().toLocaleLowerCase('sv-SE'):'';

export function hasSlStopAlertCoverage(journey,mode){
 return mode==='BUS'&&journey.region==='stockholm'&&!journey.needsClarification&&
  Boolean(journey.from&&journey.to);
}

export async function loadSlStopAlerts({from,to,fetcher=fetch,now=Date.now()}={}){
 const names=new Set([normalize(from),normalize(to)].filter(Boolean));
 const response=await fetcher(endpoint,{headers:{accept:'application/json'},signal:AbortSignal.timeout(3500)});
 if(!response.ok)throw new Error('SL deviations unavailable');
 const messages=await response.json();
 if(!Array.isArray(messages)||messages.length>1000)throw new Error('Invalid SL deviations');
 const candidates=messages.flatMap(message=>{
  const areas=Array.isArray(message?.scope?.stop_areas)?message.scope.stop_areas:[];
  const stops=areas.filter(area=>area?.type==='BUSTERM'&&Number.isSafeInteger(area.id)&&names.has(normalize(area.name)));
  const lines=Array.isArray(message?.scope?.lines)?message.scope.lines:[];
  const affectedLines=[...new Set(lines.filter(line=>line?.transport_mode==='BUS').map(line=>String(line.designation??'')).filter(line=>/^\d+[A-Z]?$/.test(line)))];
  const start=Date.parse(message?.publish?.from),end=Date.parse(message?.publish?.upto);
  const modified=Date.parse(message?.modified);
  const variants=Array.isArray(message?.message_variants)?message.message_variants:[];
  const variant=variants.find(item=>item?.language==='sv'&&typeof item.header==='string'&&item.header.trim());
  if(!stops.length||!affectedLines.length||!(start<=now&&now<end)||!(modified<=now)||!Number.isSafeInteger(message.deviation_case_id)||!variant)return [];
  return [{id:'sl-'+message.deviation_case_id,title:variant.header.trim().slice(0,240),
   description:typeof variant.details==='string'?variant.details.slice(0,1200):'',
   type:'disruption',status:'active',affectedLines,startAt:message.publish.from,endAt:message.publish.upto,modified,stops}];
 });
 const idsByName=new Map([...names].map(name=>[name,new Set()]));
 for(const {stops} of candidates)for(const stop of stops)idsByName.get(normalize(stop.name)).add(stop.id);
 const alerts=candidates.filter(({stops})=>stops.some(stop=>idsByName.get(normalize(stop.name)).size===1))
  .sort((a,b)=>b.modified-a.modified).slice(0,20);
 if(!alerts.length)throw new Error('No matching SL stop alerts');
 return {sourceUrl:endpoint,updatedAt:new Date(alerts[0].modified).toISOString(),alerts};
}
