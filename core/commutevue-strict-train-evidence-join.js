import {stockholmWallClockToInstant} from './commutevue-stockholm-clock.js';
/**
 * Provider-boundary adapter: turn independently matched train evidence into
 * evidence the national itinerary guard can consume.
 * Do not match stations by fuzzy display names or infer arrival forecasts.
 */
const numeric=value=>typeof value==='string'&&/^[0-9]{1,8}$/.test(value);
const timestamp=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,7})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)?Date.parse(value):NaN;
const sameMinute=(providerTime,resRobotLocalTime)=>{
 const provider=timestamp(providerTime),local=stockholmWallClockToInstant(resRobotLocalTime);
 return Number.isFinite(provider)&&local!==null&&Math.floor(provider/60000)===Math.floor(Date.parse(local)/60000);
};
export function joinNationalTrainEvidence(leg,probe,{originSignature,destinationSignature,stationMap,now=Date.now(),maxProviderAgeMs}={}){
 if(!leg||!numeric(leg.serviceId)||!Array.isArray(probe?.departures)||probe.status!=='matched')return null;
 // Mapping must come from a separately verified station crosswalk.
 if(!stationMap||stationMap[leg.from]!==originSignature||stationMap[leg.to]!==destinationSignature||!originSignature||!destinationSignature||originSignature===destinationSignature)return null;
 if(probe.originSignature!==originSignature||probe.destinationSignature!==destinationSignature)return null;
 const matches=probe.departures.filter(item=>item.train===leg.serviceId&&sameMinute(item.advertisedTime,leg.departure));
 if(matches.length!==1)return null;
 const found=matches[0];
 // Both planned endpoints must match independently; never invent a forecast.
 if(!sameMinute(found.destinationArrival,leg.arrival))return null;
 // Opt-in publication-grade freshness: the timestamp is the older of the
 // two independently modified provider records. Do not substitute query time.
 let freshness={};
 if(maxProviderAgeMs!==undefined){
  const origin=timestamp(found.originModifiedTime),destination=timestamp(found.destinationModifiedTime),updated=timestamp(found.providerUpdatedAt);
  if(!Number.isFinite(now)||!Number.isFinite(maxProviderAgeMs)||maxProviderAgeMs<=0||!Number.isFinite(origin)||!Number.isFinite(destination)||!Number.isFinite(updated)||updated!==Math.min(origin,destination)||Math.max(origin,destination)>now||now-updated>maxProviderAgeMs)return null;
  freshness={updatedAt:new Date(updated).toISOString()};
 }
 // A cancelled service has no meaningful arrival forecast. Report cancellation
 // only after all identity, station and planned-timing checks succeeded.
 if(found.cancelled===true)return {...leg,verified:true,cancelled:true,estimatedDeparture:null,estimatedArrival:null,...freshness};
 if(typeof found.estimatedDestinationArrival!=='string'||!Number.isFinite(timestamp(found.estimatedDestinationArrival)))return null;
 if(found.estimatedTime!=null&&(!Number.isFinite(timestamp(found.estimatedTime))))return null;
 if(maxProviderAgeMs!==undefined&&(!Number.isFinite(timestamp(found.estimatedTime))||timestamp(found.estimatedDestinationArrival)<timestamp(found.estimatedTime)))return null;
 return {...leg,verified:true,estimatedDeparture:found.estimatedTime||null,estimatedArrival:found.estimatedDestinationArrival,...freshness};
}
