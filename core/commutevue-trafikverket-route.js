import {stockholmWallClockToInstant} from './commutevue-stockholm-clock.js';
/**
 * Fail-closed evidence matching for Trafikverket train announcements.
 * Both station boards must independently report the same train, with arrival
 * after departure inside a bounded journey window (including midnight).
 * An estimated departure is never inferred from the destination board.
 */
const timestamp=value=>typeof value==='string'&&value.trim()?Date.parse(value):NaN;
const id=value=>typeof value==='string'||typeof value==='number'?String(value).trim():'';
const validTrain=value=>/^\d{1,8}$/.test(id(value));
const validStation=value=>typeof value==='string'&&/^[A-Za-zÅÄÖåäö0-9]{1,12}$/.test(value);
export function matchTrafikverketTrainRoute({origin,destination,originSignature,destinationSignature,now=Date.now(),maxJourneyMs=10800000}={}){
 if(!Array.isArray(origin)||!Array.isArray(destination)||!validStation(originSignature)||!validStation(destinationSignature)||originSignature===destinationSignature||!Number.isFinite(now))return [];
 const cancelledDepartures=new Set(origin.filter(o=>o?.Canceled===true&&o?.LocationSignature===originSignature&&o?.ActivityType==='Avgang'&&validTrain(id(o.AdvertisedTrainIdent))&&Number.isFinite(timestamp(o.AdvertisedTimeAtLocation))).map(o=>id(o.AdvertisedTrainIdent)+'|'+timestamp(o.AdvertisedTimeAtLocation)));
 const cancelledArrivals=new Set(destination.filter(d=>d?.Canceled===true&&d?.LocationSignature===destinationSignature&&d?.ActivityType==='Ankomst'&&validTrain(id(d.AdvertisedTrainIdent))&&Number.isFinite(timestamp(d.AdvertisedTimeAtLocation))).map(d=>id(d.AdvertisedTrainIdent)+'|'+timestamp(d.AdvertisedTimeAtLocation)));
 const destinationByTrain=new Map();
 for(const d of destination){
  const t=timestamp(d?.AdvertisedTimeAtLocation),train=id(d?.AdvertisedTrainIdent);
  if(d?.LocationSignature!==destinationSignature||d?.ActivityType!=='Ankomst'||d?.Canceled===true||!validTrain(train)||!Number.isFinite(t))continue;
  const key=train;
  const entries=destinationByTrain.get(key)||new Set();entries.add(JSON.stringify({planned:t,estimated:timestamp(d?.EstimatedTimeAtLocation)}));destinationByTrain.set(key,entries);
 }
 const matched=[];
 const originForecasts=new Map();
 for(const o of origin){
  const train=id(o?.AdvertisedTrainIdent),advertised=timestamp(o?.AdvertisedTimeAtLocation);
  if(o?.LocationSignature!==originSignature||o?.ActivityType!=='Avgang'||o?.Canceled===true||!validTrain(train)||!Number.isFinite(advertised))continue;
  const key=train+'|'+advertised;
  const forecast=Number.isFinite(timestamp(o?.EstimatedTimeAtLocation))?timestamp(o.EstimatedTimeAtLocation):null;
  const known=originForecasts.get(key)||new Set();known.add(forecast);originForecasts.set(key,known);
 }
 const seenOrigin=new Set();
 for(const o of origin){
  const advertised=timestamp(o?.AdvertisedTimeAtLocation),estimated=timestamp(o?.EstimatedTimeAtLocation),actual=timestamp(o?.TimeAtLocation),modified=timestamp(o?.ModifiedTime),train=id(o?.AdvertisedTrainIdent);
  if(o?.LocationSignature!==originSignature||o?.ActivityType!=='Avgang'||o?.Canceled===true||!validTrain(train)||!Number.isFinite(advertised)||advertised<now-120000||advertised>now+7200000)continue;
  // Train identity and chronological stop order establish the same journey,
  // including services that legitimately cross Swedish midnight.
  // A strict calendar-date equality would discard those journeys.
  const later=[...(destinationByTrain.get(train)||[])].map(x=>JSON.parse(x)).filter(x=>x.planned>advertised&&x.planned-advertised<=maxJourneyMs);
  if(later.length!==1||cancelledDepartures.has(train+'|'+advertised)||cancelledArrivals.has(train+'|'+later[0].planned))continue;
  const originKey=train+'|'+advertised;
  // Conflicting forecasts for the same departure cannot be resolved safely.
  if(originForecasts.get(originKey)?.size!==1||seenOrigin.has(originKey))continue;
  seenOrigin.add(originKey);
  matched.push({train,advertisedTime:o.AdvertisedTimeAtLocation,estimatedTime:Number.isFinite(estimated)?o.EstimatedTimeAtLocation:null,destinationArrival:new Date(later[0].planned).toISOString(),estimatedDestinationArrival:Number.isFinite(later[0].estimated)?new Date(later[0].estimated).toISOString():null,hasEstimatedTime:Number.isFinite(estimated),hasActualTime:Number.isFinite(actual),hasModifiedTime:Number.isFinite(modified)});
 }
 return matched;
}

/** A national itinerary supplies a stronger identity than a station board.
 * Match the explicit ResRobot train number and BOTH planned times against
 * independently resolved Trafikverket stations. Keep cancellations even
 * with no forecasts; duplicate contradictory endpoint records fail closed.
 * ModifiedTime is the record's last modification, never a feed timestamp.
 */
const zonedTime=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,7})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)?Date.parse(value):NaN;
const localTime=value=>Date.parse(stockholmWallClockToInstant(value)||'');
const minute=value=>Math.floor(value/60000);
function selectPlannedEndpoint(records,signature,activity,train,planned){
 const unique=new Map();
 for(const item of records){
  if(item?.LocationSignature!==signature||item.ActivityType!==activity||id(item.AdvertisedTrainIdent)!==train||minute(zonedTime(item.AdvertisedTimeAtLocation))!==minute(planned))continue;
  const estimate=zonedTime(item.EstimatedTimeAtLocation),modified=zonedTime(item.ModifiedTime),actual=zonedTime(item.TimeAtLocation);
  const cancelled=item.Canceled===true;
  const record={advertised:zonedTime(item.AdvertisedTimeAtLocation),cancelled,estimated:!cancelled&&Number.isFinite(estimate)?estimate:null,modified:Number.isFinite(modified)?modified:null,actual:Number.isFinite(actual)?actual:null};
  // Ignore obsolete forecasts on a cancelled call, but reject contradictory actual passage.
  if(cancelled&&Number.isFinite(actual))return null;
  if(!cancelled&&item.EstimatedTimeAtLocation!=null&&!Number.isFinite(estimate))return null;
  unique.set(JSON.stringify(record),record);
 }
 return unique.size===1?[...unique.values()][0]:null;
}
export function matchTrafikverketPlannedTrainLeg({leg,origin,destination,originSignature,destinationSignature,now=Date.now()}={}){
 if(!leg||typeof leg.serviceId!=='string'||!/^\d{1,8}$/.test(leg.serviceId)||!/^J[A-Z]{2}$/.test(leg.mode||'')||!Array.isArray(origin)||!Array.isArray(destination)||!validStation(originSignature)||!validStation(destinationSignature)||originSignature===destinationSignature||!Number.isFinite(now))return null;
 const departure=localTime(leg.departure),arrival=localTime(leg.arrival);
 if(!Number.isFinite(departure)||!Number.isFinite(arrival)||departure<now-120000||departure>now+7200000||arrival<=departure||arrival-departure>6*3600000)return null;
 const from=selectPlannedEndpoint(origin,originSignature,'Avgang',leg.serviceId,departure);
 const to=selectPlannedEndpoint(destination,destinationSignature,'Ankomst',leg.serviceId,arrival);
 if(!from||!to)return null;
 const cancelled=from.cancelled||to.cancelled;
 // A previously recorded actual is not a forecast of an upcoming journey.
 if(cancelled&&(from.actual!==null||to.actual!==null))return null;
 const validModified=value=>Number.isSafeInteger(value)&&value>0&&value<=now;
 const originModifiedTime=validModified(from.modified)?new Date(from.modified).toISOString():null;
 const destinationModifiedTime=validModified(to.modified)?new Date(to.modified).toISOString():null;
 const providerUpdatedAt=originModifiedTime&&destinationModifiedTime?new Date(Math.min(from.modified,to.modified)).toISOString():null;
 const predictedDeparture=!cancelled&&from.actual===null&&Number.isSafeInteger(from.estimated)&&from.estimated>=now-120000&&from.estimated<=now+7200000?from.estimated:null;
 const predictedArrival=!cancelled&&to.actual===null&&Number.isSafeInteger(to.estimated)&&to.estimated>=(predictedDeparture??departure)&&to.estimated<=(predictedDeparture??departure)+6*3600000?to.estimated:null;
 return {train:leg.serviceId,advertisedTime:new Date(from.advertised).toISOString(),destinationArrival:new Date(to.advertised).toISOString(),
  estimatedTime:predictedDeparture!==null?new Date(predictedDeparture).toISOString():null,
  estimatedDestinationArrival:predictedArrival!==null?new Date(predictedArrival).toISOString():null,
  ...(cancelled?{cancelled:true}:{}),hasEstimatedTime:predictedDeparture!==null,hasActualTime:from.actual!==null,
  hasModifiedTime:originModifiedTime!==null,originModifiedTime,destinationModifiedTime,providerUpdatedAt};
}
