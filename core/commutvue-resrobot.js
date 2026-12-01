import {stockholmWallClockToInstant} from './commutevue-stockholm-clock.js';
// National journey-planner boundary. This module is not wired into production until
// credentials, provider response shapes and end-to-end verification are tested.
const BASE='https://api.resrobot.se/v2.1';
export function resRobotConfigured(env=process.env){
 return typeof env.RESROBOT_API_KEY==='string'&&env.RESROBOT_API_KEY.trim().length>0;
}
// Preserve provider train identity only when a single explicit product identifier
// exists. Never derive it from a display name, mode or station pair.
export function resRobotServiceIdentity(leg){
 const products=Array.isArray(leg?.Product)?leg.Product:leg?.Product&&typeof leg.Product==='object'?[leg.Product]:[];
 if(products.length!==1)return null;
 const value=products[0]?.num;
 if(typeof value!=='string'&&typeof value!=='number')return null;
 const id=String(value).trim();
 return /^[0-9]{1,8}$/.test(id)?id:null;
}
export function normalizeResRobotLeg(leg){
 if(!leg||typeof leg!=='object')return null;
 const origin=leg.Origin||leg.origin;
 const destination=leg.Destination||leg.destination;
 const departure=origin?.date&&origin?.time?origin.date+'T'+origin.time:null;
 const arrival=destination?.date&&destination?.time?destination.date+'T'+destination.time:null;
 if(!origin?.name||!destination?.name||!departure||!arrival)return null;
 const products=Array.isArray(leg.Product)?leg.Product:[leg.Product];
 const product=products.length===1?products[0]:null;
 const publicName=typeof product?.name==='string'?product.name.trim():'';
 const prefix=typeof product?.catOutL==='string'&&product.catOutL.trim()?product.catOutL.trim()+' ':null;
 const nameNumber=prefix&&publicName.startsWith(prefix)?publicName.slice(prefix.length):null;
 const publicLine=[product?.displayNumber,product?.line,nameNumber].map(value=>typeof value==='string'?value.trim():'').find(value=>/^\d{1,5}[A-Z]?$/.test(value));
 return {from:origin.name,to:destination.name,departure,arrival,mode:leg.Product?.[0]?.catOut||leg.Product?.catOut||(/^walk$/i.test(String(leg.type||''))?'WALK':null),serviceId:resRobotServiceIdentity(leg),...(publicLine?{publicLine}:{})};
}
export function normalizeResRobotTrips(payload){
 if(payload?.errorCode)return [];
 const rawTrips=payload?.Trip;
 const trips=Array.isArray(rawTrips)?rawTrips:rawTrips&&typeof rawTrips==='object'?[rawTrips]:[];
 if(!trips.length)return [];
 return trips.map(trip=>{
  const rawLegs=trip?.LegList?.Leg;
  const legs=Array.isArray(rawLegs)?rawLegs:rawLegs&&typeof rawLegs==='object'?[rawLegs]:[];
  if(!legs.length)return null;
  const normalized=legs.map(normalizeResRobotLeg);
  if(normalized.some(leg=>!leg))return null;
  return {legs:normalized,departure:normalized[0].departure,arrival:normalized.at(-1).arrival,verified:false};
 }).filter(Boolean);
}
export async function lookupResRobotStops(query,{apiKey,fetchImpl=fetch}={}){
 if(!apiKey)throw new Error('resrobot_not_configured');
 if(typeof query!=='string'||!query.trim())throw new Error('missing_stop_query');
 const url=new URL(BASE+'/location.name');
 url.searchParams.set('input',query.trim());
 url.searchParams.set('format','json');
 url.searchParams.set('accessId',apiKey);
 const response=await fetchImpl(url,{signal:AbortSignal.timeout(8000)});
 if(!response.ok)throw new Error('resrobot_stop_lookup_unavailable');
 const body=await response.json();
 if(body?.errorCode)return [];
 const entries=Array.isArray(body?.StopLocation)?body.StopLocation:body?.stopLocationOrCoordLocation||[];
 return entries.flatMap(item=>{
  const stop=item?.StopLocation||item;
  // ResRobot documents extId as the public stop ID for other APIs; id is internal.
  const publicId=typeof stop?.extId==='string'?stop.extId:'';
  return /^\d{9}$/.test(publicId)&&typeof stop.name==='string'&&stop.name.trim()?[{id:publicId,name:stop.name}]:[];
 });
}
// Parse only an explicit Swedish arrive-by instruction; unsupported dates fail closed.
export function parseSwedishArrivalDeadline(question,{now=new Date()}={}){
 const text=String(question||'');
 const today=/\b(?:framme|ankomma|anlända)\s+senast\s+(?:kl\.?\s*)?(\d{1,2})[.:](\d{2})\s+(?:idag|i dag)\b/iu.exec(text);
 if(today){
  if(Number(today[1])>23||Number(today[2])>59)return {invalid:true,today:true};
  const date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Stockholm',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
  const time=today[1].padStart(2,'0')+':'+today[2];
  return {date,time,cutoff:date+'T'+time,explicitYear:false,today:true};
 }
 const monthPattern='januari|februari|mars|april|maj|juni|juli|augusti|september|oktober|november|december';
 const timeFirst=/\b(?:framme|ankomma|anlända)\s+senast\s+(?:kl\.?\s*)?(\d{1,2})[.:](\d{2})\s+den\s+(\d{1,2})\s+(januari|februari|mars|april|maj|juni|juli|augusti|september|oktober|november|december)(?:\s+(\d{4}))?/iu.exec(text);
 const dateFirst=new RegExp('\\b(?:den\\s+)?(\\d{1,2})\\s+('+monthPattern+')(?:\\s+(\\d{4}))?[\\s\\S]{0,180}?\\b(?:framme|ankomma|anlända)\\s+senast\\s+(?:kl\\.?\\s*)?(\\d{1,2})[.:](\\d{2})','iu').exec(text);
 const match=timeFirst||(dateFirst?[dateFirst[0],dateFirst[4],dateFirst[5],dateFirst[1],dateFirst[2],dateFirst[3]]:null);
 if(!match)return null;
 const months=['januari','februari','mars','april','maj','juni','juli','augusti','september','oktober','november','december'];
 const hour=Number(match[1]),minute=Number(match[2]),day=Number(match[3]),month=months.indexOf(match[4].toLocaleLowerCase('sv-SE'))+1;
 if(hour>23||minute>59||!month)return {invalid:true};
 const stockholm=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Stockholm',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 const yearNow=Number(stockholm.find(part=>part.type==='year').value);
 const year=match[5]?Number(match[5]):yearNow;
 const valid=new Date(Date.UTC(year,month-1,day));
 if(valid.getUTCFullYear()!==year||valid.getUTCMonth()!==month-1||valid.getUTCDate()!==day)return {invalid:true};
 const date=String(year).padStart(4,'0')+'-'+String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0');
 const time=String(hour).padStart(2,'0')+':'+String(minute).padStart(2,'0');
 return {date,time,cutoff:date+'T'+time,explicitYear:!!match[5]};
}
// Parse an explicit Spanish arrival deadline without interpreting it as a live query.
// A date must be fully specified; never infer tomorrow's timetable from today's board.
export function parseSpanishArrivalDeadline(question){
 const q=String(question||'');
 const time=/\b(?:llegar|estar|llegue|llegada)\s+(?:(?:a\s+)?m[aá]s\s+tardar\s+(?:a\s+)?|antes\s+de\s+)(?:las?\s+)?(\d{1,2})[.:](\d{2})/iu.exec(q);
 const date=/\b(\d{1,2})\s+de\s+(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\s+de\s+(\d{4})/iu.exec(q);
 if(!time||!date)return null;
 const months=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
 const hour=Number(time[1]),minute=Number(time[2]),day=Number(date[1]),month=months.indexOf(date[2].toLowerCase())+1,year=Number(date[3]);
 const valid=new Date(Date.UTC(year,month-1,day));
 if(hour>23||minute>59||year<2020||year>2100||valid.getUTCFullYear()!==year||valid.getUTCMonth()!==month-1||valid.getUTCDate()!==day)return {invalid:true};
 const isoDate=String(year)+'-'+String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0');
 const clock=String(hour).padStart(2,'0')+':'+String(minute).padStart(2,'0');
 return {date:isoDate,time:clock,cutoff:isoDate+'T'+clock,explicitYear:true};
}
export async function planResRobotTrip(fromId,toId,{apiKey,fetchImpl=fetch,arriveBy=null,departureWindow=null,earliestDeparture=false,trainOnly=false,directOnly=false}={}){
 if(!apiKey)throw new Error('resrobot_not_configured');
 if(!fromId||!toId)throw new Error('missing_stop_id');
 const url=new URL(BASE+'/trip');
 url.searchParams.set('originId',fromId);
 url.searchParams.set('destId',toId);
 if(departureWindow){url.searchParams.set('date',departureWindow.date);url.searchParams.set('time',departureWindow.start);}
 if(arriveBy){url.searchParams.set('date',arriveBy.date);url.searchParams.set('time',arriveBy.time);url.searchParams.set('searchForArrival','1');}
 url.searchParams.set('format','json');
 url.searchParams.set('accessId',apiKey);
 const response=await fetchImpl(url,{signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw new Error('resrobot_trip_unavailable');
 return normalizeResRobotTrips(await response.json());
}

const cleanName=value=>String(value||'').toLocaleLowerCase('sv-SE').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
// ResRobot station labels can contain the Swedish station suffix and a municipality.
// Strip only explicit provider formatting, not arbitrary extra words or place names.
const stationLabel=value=>String(value||'')
 .replace(/\s*\([^()]*\)\s*$/u,'')
 .replace(/\s+(?:station|stn)\s*$/iu,'')
 .trim();
export function chooseResRobotStop(stops,requested){
 const name=cleanName(requested);
 if(!name||!Array.isArray(stops))return null;
 const exact=stops.filter(stop=>cleanName(stop.name)===name);
 const candidates=exact.length?exact:stops.filter(stop=>cleanName(stationLabel(stop.name))===name);
 // Duplicate names for one public stop ID are not an ambiguity. Distinct IDs are.
 const byId=new Map(candidates.filter(stop=>typeof stop?.id==='string'&&stop.id.length>0).map(stop=>[stop.id,stop]));
 return byId.size===1?[...byId.values()][0]:null;
}
// Rank only chronologically valid provider journeys; never invent an alternative.
export function rankResRobotTrips(trips,{earliestDeparture=false}={}){
 const candidates=trips.flatMap(trip=>{
  if(!Array.isArray(trip?.legs)||!trip.legs.length)return [];
  const legs=trip.legs;
  // ResRobot times are Swedish wall-clock values, not UTC or server-local times.
  // Reject nonexistent or ambiguous DST wall clocks rather than silently guessing.
  const instant=value=>{const iso=stockholmWallClockToInstant(value);return iso===null?NaN:Date.parse(iso);};
  const times=legs.map(leg=>[instant(leg.departure),instant(leg.arrival)]);
  if(times.some(([start,end])=>!Number.isFinite(start)||!Number.isFinite(end)||end<start))return [];
  if(times.some(([start],i)=>i>0&&start<times[i-1][1]))return [];
  // A transfer must connect at the same named stop. Otherwise the itinerary
  // may silently teleport between stations and must not be presented as valid.
  if(legs.some((leg,i)=>i>0&&cleanName(legs[i-1].to)!==cleanName(leg.from)))return [];

  const minutes=(times.at(-1)[1]-times[0][0])/60000;
  if(minutes<=0||minutes>1440)return [];
  const transfers=Math.max(0,legs.filter(leg=>leg.from!==leg.to).length-1);
  return [{trip,minutes,transfers,departureMs:times[0][0]}];
 });
 // Faster first; within 15 minutes prefer fewer transfers.
 // Stable total order: earliest arrival among reasonable alternatives, with a
 // deterministic transfer penalty instead of a non-transitive pairwise threshold.
 const seen=new Set();
 return candidates.sort((a,b)=>(earliestDeparture?a.departureMs-b.departureMs:0)||(a.minutes+a.transfers*10)-(b.minutes+b.transfers*10)||a.minutes-b.minutes||a.transfers-b.transfers).flatMap(item=>{
  const key=JSON.stringify(item.trip.legs.map(leg=>[leg.from,leg.to,leg.departure,leg.arrival,leg.mode]));
  if(seen.has(key))return [];
  seen.add(key);
  return [item.trip];
 });
}
// Trafiklab national bus stops verified for the Tyresö–Gullmarsplan corridor.
const TYRESO_BUS_STOPS=new Map([['tyreso centrum','740000778'],['gullmarsplan','740021705']]);
export function isTyresoBusCorridor(from,to){
 if(!from||!to)return false;
 const origin=cleanName(from),destination=cleanName(to);
 return origin!==destination&&TYRESO_BUS_STOPS.has(origin)&&TYRESO_BUS_STOPS.has(destination);
}
export async function planNationalSwedenJourney(from,to,{apiKey,fetchImpl=fetch,arriveBy=null,departureWindow=null,earliestDeparture=false,trainOnly=false,directOnly=false,busOnly=false}={}){
 if(!apiKey)return {status:'not_configured',trips:[]};
 try{
  // Expand established station abbreviations before the provider lookup.
  const aliases=new Map([
   ['goteborg c','Göteborg Centralstation'],
   ['stockholm c','Stockholm Centralstation'],
   ['stockholm central','Stockholm Centralstation']
  ]);
  const canonicalStop=name=>aliases.get(cleanName(name))||name;
  from=canonicalStop(from);
  to=canonicalStop(to);
  const useBusStops=busOnly&&isTyresoBusCorridor(from,to);
  const resolve=async name=>{
   const verifiedId=useBusStops&&TYRESO_BUS_STOPS.get(cleanName(name));
   if(verifiedId)return {id:verifiedId,name};
   const stops=await lookupResRobotStops(name,{apiKey,fetchImpl});
   const stop=chooseResRobotStop(stops,name);
   if(stop||cleanName(name)!=='tyreso')return stop;
   const hub='Tyresö centrum';
   return chooseResRobotStop(await lookupResRobotStops(hub,{apiKey,fetchImpl}),hub);
  };
  const [origin,destination]=await Promise.all([
   resolve(from),resolve(to)
  ]);
  if(!origin||!destination)return {status:'ambiguous_stop',trips:[]};
  // A resolved identical stop ID is not a journey; never request or display one.
  if(origin.id===destination.id)return {status:'same_stop',trips:[]};
  const trips=await planResRobotTrip(origin.id,destination.id,{apiKey,fetchImpl,arriveBy,departureWindow});
  const ranked=rankResRobotTrips(trips,{earliestDeparture}).filter(trip=>{
   const travelLegs=trip.legs.filter(leg=>leg.mode!=='WALK'&&cleanName(leg.from)!==cleanName(leg.to));
   return (!directOnly||travelLegs.length===1)&&(!busOnly||travelLegs.length>0&&travelLegs.every(leg=>/^(?:BLT|BRE|BXB|BAX)$/.test(leg.mode||'')))&&(!trainOnly||travelLegs.length>0&&travelLegs.every(leg=>/^J[A-Z]{2}$/.test(leg.mode||'')));
  }).filter(trip=>!arriveBy||(trip.arrival.slice(0,16)<=arriveBy.cutoff&&trip.arrival.slice(0,10)===arriveBy.date&&(!arriveBy.notBefore||trip.departure.slice(0,19)>=arriveBy.notBefore)));
  if(departureWindow)ranked.splice(0,ranked.length,...ranked.filter(trip=>trip.departure.slice(0,10)===departureWindow.date&&trip.departure.slice(11,16)>=departureWindow.start&&trip.departure.slice(11,16)<=departureWindow.end));
  // For an arrive-by request, lead with the latest feasible departure rather than
  // the shortest-duration trip. Preserve the existing ranking for other queries.
  if(arriveBy)ranked.sort((a,b)=>b.departure.localeCompare(a.departure)||a.arrival.localeCompare(b.arrival));
  return {status:ranked.length?'schedule_available':'no_journeys',trips:ranked.slice(0,3)};
 }catch{return {status:'provider_unavailable',trips:[]};}
}
