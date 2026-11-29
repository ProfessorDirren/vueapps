const endpoint='https://deviations.integration.sl.se/v1/messages';
const normalize=value=>typeof value==='string'?value.normalize('NFC').trim().toLocaleLowerCase('sv-SE'):'';

export function hasSlStopAlertCoverage(journey,mode){
 return (mode==='BUS'||mode==='BOAT')&&journey.region==='stockholm'&&!journey.needsClarification&&
  Boolean(journey.from&&journey.to);
}

export async function loadSlStopAlerts({from,to,mode='BUS',fetcher=fetch,now=Date.now()}={}){
 const names=new Set([normalize(from),normalize(to)].filter(Boolean));
 const response=await fetcher(endpoint,{headers:{accept:'application/json'},signal:AbortSignal.timeout(3500)});
 if(!response.ok)throw new Error('SL deviations unavailable');
 const messages=await response.json();
 if(!Array.isArray(messages)||messages.length>1000)throw new Error('Invalid SL deviations');
 const candidates=messages.flatMap(message=>{
  const areas=Array.isArray(message?.scope?.stop_areas)?message.scope.stop_areas:[];
  const stops=areas.filter(area=>area?.type==='BUSTERM'&&Number.isSafeInteger(area.id)&&names.has(normalize(area.name)));
  const lines=Array.isArray(message?.scope?.lines)?message.scope.lines:[];
  const affectedLines=[...new Set(lines.filter(line=>line?.transport_mode===(mode==='BOAT'?'SHIP':'BUS')).map(line=>String(line.designation??'')).filter(line=>/^\d+[A-Z]?$/.test(line)))];
  const start=Date.parse(message?.publish?.from),end=Date.parse(message?.publish?.upto);
  const modified=Date.parse(message?.modified);
  const variants=Array.isArray(message?.message_variants)?message.message_variants:[];
  const variant=variants.find(item=>item?.language==='sv'&&typeof item.header==='string'&&item.header.trim());
  if(!affectedLines.length||!(start<=now&&now<end)||!(modified<=now)||!Number.isSafeInteger(message.deviation_case_id)||!variant)return [];
  let description=typeof variant.details==='string'?variant.details:'';
  let type='disruption';
  if(mode==='BOAT'){
   type='cancellation';
   const [intro,...rows]=description.split(/\r?\n/u);
   // Ferry messages may have only line scope. Require an explicit cancellation
   // and match each departure row to both requested stops in the stated order.
   if(!/inställd/iu.test(variant.header+' '+intro))return [];
   const relevant=rows.filter(row=>{
    const match=/^\s*Avgången\s+(?:[01]\d|2[0-3]):[0-5]\d\s+från\s+(.+?)\s+mot\s+(.+?)\s*\.?\s*$/iu.exec(row);
    return match&&normalize(match[1])===normalize(from)&&normalize(match[2])===normalize(to);
   });
   if(!relevant.length)return [];
   description=[intro,...relevant].join('\n');
  }else if(normalize(variant.header)==='inställd avgång'){
   const match=/^Inställd avgång för buss linje (\d+[A-Z]?) mellan (.+?) kl\.?\s+(?:[01]\d|2[0-3]):[0-5]\d och (.+?)(?:\s+pga\b|\s+på grund av\b|[.]?$)/iu.exec(description.trim());
   if(match&&affectedLines.includes(match[1].toUpperCase())&&normalize(match[2])===normalize(from)&&normalize(match[3])===normalize(to))type='cancellation';
   else if(!stops.length)return [];
  }else if(!stops.length)return [];
  return [{id:'sl-'+message.deviation_case_id,title:variant.header.trim().slice(0,240),
   description:description.slice(0,1200),
   type,status:'active',affectedLines,startAt:message.publish.from,endAt:message.publish.upto,modified,stops}];
 });
 const idsByName=new Map([...names].map(name=>[name,new Set()]));
 for(const {stops} of candidates)for(const stop of stops)idsByName.get(normalize(stop.name)).add(stop.id);
 const alerts=candidates.filter(({stops,type})=>type==='cancellation'||stops.some(stop=>idsByName.get(normalize(stop.name)).size===1))
  .sort((a,b)=>b.modified-a.modified).slice(0,20);
 if(!alerts.length)throw new Error('No matching SL stop alerts');
 return {sourceUrl:endpoint,updatedAt:new Date(alerts[0].modified).toISOString(),alerts};
}
