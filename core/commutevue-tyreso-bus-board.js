import {stockholmWallClockToInstant} from './commutevue-stockholm-clock.js';

// A stop-board request differs from a point-to-point journey. Scope the shorthand
// explicitly to the central hub, rather than inventing a destination or claiming
// coverage of every bus in Tyresö municipality.
export function tyresoBusBoardIntent(question){
 const q=String(question||'').normalize('NFC').trim().replace(/\s+/gu,' ').replace(/[?.!]+$/u,'').trim();
 const where='(?:från|vid)\\s+tyresö(?:\\s+centrum)?';
 const when='(?:\\s+(?:just\\s+)?nu)?';
 const condition='(?:försenade(?:\\s+(?:eller|och)\\s+inställda)?|inställda(?:\\s+(?:eller|och)\\s+försenade)?)';
 const patterns=[
  '^(?:(?:visa|kolla)\\s+)?'+condition+'\\s+bussar\\s+'+where+when+'$',
  '^(?:(?:visa|kolla)\\s+)?(?:bussförseningar|förseningar\\s+(?:för|på)\\s+bussar)\\s+'+where+when+'$',
  '^(?:är\\s+bussarna|vilka\\s+bussar)\\s+'+where+'\\s+(?:är\\s+)?'+condition+when+'$',
  '^finns\\s+det\\s+(?:några\\s+)?'+condition+'\\s+bussar\\s+'+where+when+'$'
 ];
 if(!patterns.some(p=>new RegExp(p,'iu').test(q)))return null;
 return /inställda/iu.test(q)&&!/försen/iu.test(q)?'cancellations':'disruptions';
}
export function isTyresoBusDelayBoard(question){return tyresoBusBoardIntent(question)!==null;}
const root='https://transport.integration.sl.se/v1/';
const normalize=value=>String(value??'').normalize('NFC').trim().toLocaleLowerCase('sv-SE');
const limit=8*1024*1024;
let cachedSite=null;
async function get(path,fetcher,bytes=limit){
 const result=await fetcher(root+path,{headers:{accept:'application/json'},signal:AbortSignal.timeout(6000)});
 if(!result.ok)throw Error('SL unavailable');
 if(Number(result.headers?.get?.('content-length'))>bytes)throw Error('SL payload too large');
 const body=await result.text();
 if(Buffer.byteLength(body,'utf8')>bytes)throw Error('SL payload too large');
 return JSON.parse(body);
}
const clock=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Stockholm',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const time=raw=>typeof raw==='string'&&/(?:Z|[+-]\d{2}:\d{2})$/u.test(raw)?Date.parse(raw):Date.parse(stockholmWallClockToInstant(raw)||'');
const cutoff=60*60*1000;
export function classifyTyresoBusBoard(payload,{site,now=Date.now()}={}){
 if(!Array.isArray(payload?.departures)||payload.departures.length>500||!Array.isArray(site?.stop_areas)||!site.stop_areas.length)throw Error('Invalid departure board');
 const stopIds=new Set(site.stop_areas);
 const rows=[];const seen=new Set();
 for(const row of payload.departures){
  if(row?.line?.transport_mode!=='BUS'||!stopIds.has(row.stop_area?.id)||normalize(row.stop_area?.name)!=='tyresö centrum')continue;
  const line=String(row.line?.designation||'').trim(),destination=String(row.destination||'').trim();
  if(!/^\d{1,4}[A-Z]?$/.test(line)||!destination||destination.length>120)continue;
  const scheduled=time(row.scheduled),expected=time(row.expected);
  if(!Number.isFinite(scheduled))continue;
  const cancelled=row.state==='CANCELLED';
  // SL expected times are forecasts. A same-time prediction is not proof of on-time running.
  const hasPrediction=!cancelled&&row.state==='EXPECTED'&&row.journey?.prediction_state==='NORMAL'&&Number.isFinite(expected);
  const departure=hasPrediction?expected:scheduled;
  if(departure<now-120000||departure>now+cutoff||scheduled<now-cutoff)continue;
  const id=[row.journey?.id,row.stop_area.id,line,scheduled,destination].join('|');
  if(seen.has(id))continue;seen.add(id);
  const delayMinutes=hasPrediction?Math.round((expected-scheduled)/60000):null;
  rows.push({line,destination,scheduled:new Date(scheduled).toISOString(),expected:hasPrediction?new Date(expected).toISOString():null,cancelled,delayMinutes:delayMinutes>0?delayMinutes:null});
 }
 return rows.sort((a,b)=>Date.parse(a.expected||a.scheduled)-Date.parse(b.expected||b.scheduled));
}
export async function loadTyresoBusBoard({fetcher=fetch,now=Date.now()}={}){
 // Cache only the official site mapping, never a delay forecast.
 let site=fetcher===globalThis.fetch&&cachedSite&&now-cachedSite.at<86400000?cachedSite.site:null;
 if(!site){
  const sites=await get('sites?expand=true',fetcher);
  if(!Array.isArray(sites)||sites.length>30000)throw Error('Invalid sites');
  const match=sites.filter(s=>normalize(s?.name)==='tyresö centrum'&&Number.isSafeInteger(s.id)&&Array.isArray(s.stop_areas)&&s.stop_areas.length&&s.stop_areas.every(Number.isSafeInteger));
  if(match.length!==1)throw Error('Ambiguous Tyresö centrum site');
  site=match[0];
  if(fetcher===globalThis.fetch)cachedSite={site,at:now};
 }
 const payload=await get('sites/'+site.id+'/departures?forecast=60',fetcher,500000);
 return {departures:classifyTyresoBusBoard(payload,{site,now}),sourceUrl:root+'sites/'+site.id+'/departures?forecast=60'};
}
// The national Tyresö centrum stop ID is already validated in the ResRobot
// corridor. The realtime board is still accepted only with an exact BUS platform
// name/ID match and a fresh provider timestamp, not merely the national ID.
export async function loadTyresoTrafiklabBoard({fetcher=fetch,now=Date.now(),apiKey=process.env.TRAFIKLAB_API_KEY}={}){
 if(!apiKey||process.env.COMMUTVUE_SWEDEN_LIVE_ENABLED!=='true')throw Error('Trafiklab not configured');
 const sourceUrl='https://realtime-api.trafiklab.se/v1/departures/740000778';
 const url=new URL(sourceUrl);url.searchParams.set('key',apiKey);
 const res=await fetcher(url.toString(),{headers:{accept:'application/json'},signal:AbortSignal.timeout(6000)});
 if(!res.ok||Number(res.headers?.get?.('content-length'))>500000)throw Error('Trafiklab unavailable');
 const body=await res.text();if(Buffer.byteLength(body,'utf8')>500000)throw Error('Trafiklab payload too large');
 const board=JSON.parse(body),updated=time(board.timestamp);
 if(!Number.isFinite(updated)||updated>now||now-updated>120000||!Array.isArray(board.stops)||!Array.isArray(board.departures)||board.departures.length>500)throw Error('Stale or invalid board');
 const stops=new Set(board.stops.filter(s=>normalize(s?.name)==='tyresö centrum'&&s.transport_modes?.includes('BUS')&&typeof s.id==='string').map(s=>s.id));
 if(!stops.size)throw Error('No verified Tyresö centrum BUS platform');
 const rows=[];const seen=new Set();
 for(const row of board.departures){
  if(row.route?.transport_mode!=='BUS'||!stops.has(row.stop?.id))continue;
  const line=String(row.route.designation||row.route.name||'').trim(),destination=String(row.route.direction||row.route.destination?.name||'').trim();
  const scheduled=time(row.scheduled),expected=time(row.realtime),cancelled=row.canceled===true||row.departureCanceled===true;
  if(!/^\d{1,4}[A-Z]?$/.test(line)||!destination||destination.length>120||!Number.isFinite(scheduled))continue;
  const predicted=!cancelled&&row.is_realtime===true&&Number.isFinite(expected),departure=predicted?expected:scheduled;
  if(departure<now-120000||departure>now+cutoff||scheduled<now-cutoff)continue;
  const id=[row.trip?.trip_id,row.stop.id,line,scheduled,destination].join('|');if(seen.has(id))continue;seen.add(id);
  const delay=predicted?Math.round((expected-scheduled)/60000):null;
  rows.push({line,destination,scheduled:new Date(scheduled).toISOString(),expected:predicted?new Date(expected).toISOString():null,cancelled,delayMinutes:delay>0?delay:null});
 }
 return {departures:rows.sort((a,b)=>Date.parse(a.expected||a.scheduled)-Date.parse(b.expected||b.scheduled)),sourceUrl,updatedAt:new Date(updated).toISOString()};
}
export async function tyresoBusDelayAnswer(options={}){
 const scope='Jag visar Tyresö centrum (inte alla hållplatser i kommunen), kommande 60 minuter.';
 const base={domain:'commutvue',region:'stockholm',workspace:'./?vue=commutvue#vue-router',clarify:false,updated_at:null,departures:[],verified:false,disruptions:{status:'unknown',alerts:[]}};
 try{
  let board,source='SL Transport';
  try{board=await loadTyresoBusBoard(options);}catch{board=await loadTyresoTrafiklabBoard(options);source='Trafiklab';}
  const {departures,sourceUrl,updatedAt}=board;
  const cancellationOnly=options.intent==='cancellations';
  const delayed=departures.filter(d=>d.cancelled||(!cancellationOnly&&d.delayMinutes>0));
  const rows=(delayed.length?delayed:departures).slice(0,10);
  const heading=delayed.length?(cancellationOnly?'Inställda bussar enligt ':'Försenade eller inställda bussar enligt ')+source+':':departures.length?(cancellationOnly?'Ingen inställelse kunde bekräftas i de hämtade uppgifterna. Nästa bussavgångar:':'Ingen försening eller inställelse kunde bekräftas i de hämtade uppgifterna. Nästa bussavgångar:'):'Inga användbara bussavgångar hittades på avgångstavlan just nu.';
  const lines=rows.map(d=>`Buss ${d.line} mot ${d.destination} · tidtabell ${clock.format(new Date(d.scheduled))}${d.cancelled?' · INSTÄLLD':cancellationOnly?' · inställelse ej bekräftad':d.delayMinutes>0?' · prognos '+clock.format(new Date(d.expected))+' · +'+d.delayMinutes+' min':' · försening ej bekräftad'}`);
  return {...base,answer:[scope,heading,...lines,'Källa: '+source+(cancellationOnly?'. Avsaknad av bekräftad inställelse är inte bevis på att bussen går.':'. Prognoser kan ändras; utebliven försening är inte bevis på att bussen är i tid.')].join('\n'),departures:cancellationOnly&&!delayed.length?rows.map(d=>({...d,delayMinutes:null,expected:null})):rows,source_url:sourceUrl,updated_at:updatedAt||null,kind:delayed.length?'verified_live':rows.length?'verified_schedule':'local_guidance',verified:delayed.length>0,evidence_status:delayed.length?'stop_board_live_evidence':rows.length?'stop_board_schedule':'stop_board_empty',live_diagnostic:'sl_stop_board'};
 }catch{
  return {...base,answer:scope+'\nJag kunde inte verifiera en aktuell avgångstavla från trafikleverantören. '+(options.intent==='cancellations'?'Inställelsestatus':'Förseningsstatus')+' är okänd – kontrollera SL:s app eller sl.se. Jag hittar inte på avgångar.',kind:'local_guidance',evidence_status:'live_unavailable',live_diagnostic:'sl_stop_board_unavailable',source_url:null};
 }
}
