import {prepareRegionalPublication} from './commutevue-regional-publication-gate.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyRegionalJourney} from './commutevue-regional-journey-proof.js';
const now=1763718000000;
const input={evidence:{status:'trip_evidence_unverified',feedTimestampMs:now-20000,trips:[{tripId:'trip-1',stops:[{stopId:'J',departure:{unixTime:Math.floor(now/1000)+300}}]}]},tripStops:new Map([['trip-1',['J','S','C']]]),originStopIds:new Set(['J']),destinationStopIds:new Set(['C']),now};
test('requires static route order and fresh feed timestamp',()=>{
 const result=verifyRegionalJourney(input);
 assert.equal(result.status,'route_matched');
 assert.equal(result.departures[0].destinationStopId,'C');
});
test('rejects reversed route',()=>assert.equal(verifyRegionalJourney({...input,tripStops:new Map([['trip-1',['C','S','J']]])}).status,'unavailable'));
test('rejects unknown regional static trip',()=>assert.equal(verifyRegionalJourney({...input,tripStops:new Map()}).status,'unavailable'));
test('rejects stale feed timestamp',()=>assert.equal(verifyRegionalJourney({...input,evidence:{...input.evidence,feedTimestampMs:now-180000}}).status,'unavailable'));
test('rejects missing feed timestamp',()=>assert.equal(verifyRegionalJourney({...input,evidence:{...input.evidence,feedTimestampMs:undefined}}).status,'unavailable'));
test('rejects missing stop mappings',()=>assert.equal(verifyRegionalJourney({...input,originStopIds:undefined}).status,'unavailable'));

test('verifies a fresh SL realtime prediction against timed static GTFS stop objects',()=>{
 const timed=new Map([['trip-1',[{stop:'J',departureTime:'08:54:00',sequence:10},{stop:'S',sequence:11},{stop:'C',arrivalTime:'09:24:00',sequence:19}]]]);
 const result=verifyRegionalJourney({...input,tripStops:timed});
 assert.equal(result.status,'route_matched');
 assert.equal(result.departures[0].originStopId,'J');
 assert.equal(result.departures[0].destinationStopId,'C');
});
test('rejects duplicate trip updates and ambiguous repeated origin stop updates',()=>{
 const trip=input.evidence.trips[0];
 assert.equal(verifyRegionalJourney({...input,evidence:{...input.evidence,trips:[trip,{...trip}]}}).status,'unavailable');
 assert.equal(verifyRegionalJourney({...input,evidence:{...input.evidence,trips:[{...trip,stops:[...trip.stops,...trip.stops]}]}}).status,'unavailable');
});

test('rejects old and distant realtime departures even when feed timestamp is fresh',()=>{
 const withTime=unixTime=>({...input,evidence:{...input.evidence,trips:[{tripId:'trip-1',stops:[{stopId:'J',departure:{unixTime}}]}]}});
 assert.equal(verifyRegionalJourney(withTime(Math.floor((now-180000)/1000))).status,'unavailable');
 assert.equal(verifyRegionalJourney(withTime(Math.floor((now+10800000)/1000))).status,'unavailable');
 assert.equal(verifyRegionalJourney(withTime(Math.floor((now+300000)/1000))).status,'route_matched');
});

test('rejects future-dated SL realtime feed timestamp even if a trip looks valid',()=>{
 const result=verifyRegionalJourney({...input,evidence:{...input.evidence,feedTimestampMs:now+60000}});
 assert.equal(result.status,'unavailable');
 assert.equal(result.reason,'stale_or_missing_feed');
});
test('reports stale SL feed as unavailable before route matching',()=>{
 const result=verifyRegionalJourney({...input,evidence:{...input.evidence,feedTimestampMs:now-180000}});
 assert.equal(result.reason,'stale_or_missing_feed');
 assert.deepEqual(result.departures,[]);
});

test('matches real-shaped SL Regional GTFS IDs only when trip, stop order and prediction agree',()=>{
 const origin='9022001006161002',destination='9022001005310001';
 const tripId='14010000668275260';
 const regional={...input,
  tripStops:new Map([[tripId,[{stop:origin,sequence:2,departureTime:'18:09:00'},{stop:'9022001006161003',sequence:3},{stop:destination,sequence:11,arrivalTime:'18:39:00'}]]]),
  originStopIds:new Set([origin]),
  destinationStopIds:new Set([destination]),
  evidence:{status:'trip_evidence_unverified',feedTimestampMs:now-14000,trips:[{tripId,stops:[{stopId:origin,departure:{unixTime:Math.floor(now/1000)+300}}]}]}
 };
 const matched=verifyRegionalJourney(regional);
 assert.equal(matched.status,'route_matched');
 assert.equal(matched.departures.length,1);
 assert.equal(matched.departures[0].evidence,'regional_trip_update');
 assert.equal(matched.departures[0].destinationStopId,destination);
 assert.equal(verifyRegionalJourney({...regional,tripStops:new Map([[tripId,[{stop:destination},{stop:origin}]]])}).status,'unavailable');
 assert.equal(verifyRegionalJourney({...regional,evidence:{...regional.evidence,trips:[{...regional.evidence.trips[0],tripId:'different-trip'}]}}).status,'unavailable');
 assert.equal(verifyRegionalJourney({...regional,destinationStopIds:new Set(['1617'])}).status,'unavailable');
});

test('attaches scheduled time, route number and terminal destination to verified live departure',()=>{
 const tripStops=new Map([['trip-1',[{stop:'J',departureTime:'17:24:00',sequence:1},{stop:'C',arrivalTime:'17:42:00',sequence:2}]]]);
 const tripMetadata=new Map([['trip-1',{routeShortName:'43',tripHeadsign:'Bålsta'}]]);
 const result=verifyRegionalJourney({...input,tripStops,tripMetadata});
 assert.equal(result.status,'route_matched');
 assert.equal(result.departures[0].scheduledDeparture,'17:24:00');
 assert.equal(result.departures[0].routeShortName,'43');
 assert.equal(result.departures[0].tripHeadsign,'Bålsta');
});

test('keeps Bålsta and Kungsängen as train terminals when Stockholm City is the requested stop',()=>{
 const origin='J',destination='C';
 const tripStops=new Map([
  ['towards-balsta',[{stop:origin,sequence:1},{stop:destination,sequence:2},{stop:'B',sequence:3}]],
  ['towards-kungsangen',[{stop:origin,sequence:1},{stop:destination,sequence:2},{stop:'K',sequence:3}]]
 ]);
 const tripMetadata=new Map([
  ['towards-balsta',{routeShortName:'43',tripHeadsign:'Bålsta'}],
  ['towards-kungsangen',{routeShortName:'43',tripHeadsign:'Kungsängen'}]
 ]);
 const evidence={status:'trip_evidence_unverified',feedTimestampMs:now-10000,trips:[
  {tripId:'towards-balsta',stops:[{stopId:origin,departure:{unixTime:Math.floor(now/1000)+300}}]},
  {tripId:'towards-kungsangen',stops:[{stopId:origin,departure:{unixTime:Math.floor(now/1000)+600}}]}
 ]};
 const result=verifyRegionalJourney({evidence,tripStops,tripMetadata,originStopIds:new Set([origin]),destinationStopIds:new Set([destination]),now});
 assert.equal(result.status,'route_matched');
 assert.deepEqual(result.departures.map(x=>x.tripHeadsign),['Bålsta','Kungsängen']);
 assert.deepEqual(result.departures.map(x=>x.destinationStopId),[destination,destination]);
});

test('rejects ambiguous repeated origin or destination in static stop sequence',()=>{
 const repeatedOrigin=new Map([['trip-1',['J','S','J','C']]]);
 const repeatedDestination=new Map([['trip-1',['J','C','S','C']]]);
 for(const tripStops of [repeatedOrigin,repeatedDestination]){
  const result=verifyRegionalJourney({...input,tripStops});
  assert.equal(result.status,'unavailable');
  assert.deepEqual(result.departures,[]);
 }
 const distinct=new Map([['trip-1',['J','S','C','D']]]);
 assert.equal(verifyRegionalJourney({...input,tripStops:distinct}).status,'route_matched');
});

test('only exact unique downstream realtime stop can verify destination arrival',()=>{
 const departure=Math.floor(now/1000)+300;
 const arrival=departure+1200;
 const trip={tripId:'trip-1',stops:[{stopId:'J',departure:{unixTime:departure}},{stopId:'C',arrival:{unixTime:arrival}}]};
 const withTrip=t=>verifyRegionalJourney({...input,evidence:{...input.evidence,trips:[t]}}).departures[0];
 assert.equal(withTrip(trip).predictedArrival,new Date(arrival*1000).toISOString());
 assert.equal(withTrip({...trip,stops:[trip.stops[0]]}).predictedArrival,null);
 assert.equal(withTrip({...trip,stops:[...trip.stops,trip.stops[1]]}).predictedArrival,null);
 assert.equal(withTrip({...trip,stops:[trip.stops[0],{stopId:'S',arrival:{unixTime:arrival}}]}).predictedArrival,null);
 assert.equal(withTrip({...trip,stops:[trip.stops[0],{stopId:'C',arrival:{unixTime:departure-1}}]}).predictedArrival,null);
});

test('regional delays are derived from the matched origin event only',()=>{
 for(const [delaySeconds,expected] of [[180,3],[-120,0],[undefined,null]]){
  const trip=input.evidence.trips[0];
  const stop=trip.stops[0];
  const evidence={...input.evidence,trips:[{...trip,stops:[{...stop,departure:{...stop.departure,delaySeconds}}]}]};
  assert.equal(verifyRegionalJourney({...input,evidence}).departures[0].delayMinutes,expected);
 }
});

test('joins sequence-only stop updates and rejects contradictory stop identifiers',()=>{
 const tripStops=new Map([['trip-1',[{stop:'J',sequence:10},{stop:'C',sequence:19}]]]);
 const origin={stopSequence:10,departure:{unixTime:now/1000+300}};
 const destination={stopSequence:19,arrival:{unixTime:now/1000+1500}};
 const prove=stops=>verifyRegionalJourney({...input,tripStops,evidence:{...input.evidence,trips:[{tripId:'trip-1',stops}]}});
 assert.equal(prove([origin,destination]).departures[0].predictedArrival,new Date(now+1500000).toISOString());
 assert.equal(prove([{...origin,stopId:'C'},destination]).status,'unavailable');
 assert.equal(prove([origin,{...origin,stopSequence:11,stopId:'J'}]).status,'unavailable');
});

test('verifies delay-only events against the matching Stockholm service date',()=>{
 const startDate='20251121';
 const serviceNow=Date.parse('2025-11-21T09:00:00Z');
 const tripStops=new Map([['trip-1',[{stop:'J',departureTime:'10:05:00'},{stop:'C',arrivalTime:'10:25:00'}]]]);
 const stops=[{stopId:'J',departure:{delaySeconds:120}},{stopId:'C',arrival:{delaySeconds:180}}];
 const prove=(date,events=stops)=>verifyRegionalJourney({...input,tripStops,serviceDate:startDate,now:serviceNow,
  evidence:{...input.evidence,feedTimestampMs:serviceNow-1000,trips:[{tripId:'trip-1',startDate:date,stops:events}]}});
 const [departure]=prove(startDate).departures;
 assert.equal(departure.predictedDeparture,'2025-11-21T09:07:00.000Z');
 assert.equal(departure.predictedArrival,'2025-11-21T09:28:00.000Z');
 assert.equal(prove(undefined).status,'unavailable');
 assert.equal(prove('20251120').status,'unavailable');
 assert.equal(prove(startDate,[{stopId:'J',departure:{delaySeconds:120,unixTime:serviceNow/1000+360}}]).departures[0].predictedDeparture,'2025-11-21T09:06:00.000Z');
});

test('cancelled trip needs dated static route and no realtime prediction',()=>{
 const serviceDate='20251121', now=Date.parse('2025-11-21T09:00:00Z');
 const tripStops=new Map([['trip-1',[{stop:'J',departureTime:'10:05:00'},{stop:'C'}]]]);
 const trip={tripId:'trip-1',startDate:serviceDate,cancelled:true,stops:[]};
 const prove=t=>verifyRegionalJourney({...input,now,serviceDate,tripStops,evidence:{...input.evidence,feedTimestampMs:now-1000,trips:[t]}});
 const [d]=prove(trip).departures;
 assert.equal(d.cancelled,true);assert.equal(d.scheduled,'2025-11-21T09:05:00.000Z');assert.equal(d.predictedDeparture,null);assert.equal(d.predictedArrival,null);assert.equal(d.delayMinutes,null);
 assert.equal(prove({...trip,startDate:undefined}).status,'unavailable');
});

test('skipped origin or destination cancels only the requested dated journey',()=>{
 const serviceDate='20251121', now=Date.parse('2025-11-21T09:00:00Z');
 const tripStops=new Map([['trip-1',[{stop:'J',sequence:1,departureTime:'10:05:00'},{stop:'S',sequence:2},{stop:'C',sequence:3}]]]);
 const stops=[{stopId:'J',departure:{unixTime:now/1000+300,delaySeconds:120}},{stopId:'C',arrival:{unixTime:now/1000+1500}}];
 const prove=(updates,startDate=serviceDate)=>verifyRegionalJourney({...input,now,serviceDate,tripStops,evidence:{...input.evidence,feedTimestampMs:now-1000,trips:[{tripId:'trip-1',startDate,stops:updates}]}});
 for(const i of [0,1]){
  const updates=stops.map((s,j)=>i===j?{...s,skipped:true}:s);
  const result=prove(updates); const [d]=result.departures;
  assert.equal(d.cancelled,true); assert.equal(d.predictedDeparture,null); assert.equal(d.predictedArrival,null); assert.equal(d.delayMinutes,null); assert.equal(result.feedTimestampMs,now-1000);
  assert.equal(prove(updates,'20251120').status,'unavailable');
 }
 assert.equal(prove([...stops,{stopId:'S',skipped:true}]).departures[0].cancelled,undefined);
});

test('cancelled regional journeys preserve route and train metadata',()=>{
 const serviceDate='20251121', now=Date.parse('2025-11-21T09:00:00Z');
 const tripStops=new Map([['trip-1',[{stop:'J',departureTime:'10:05:00'},{stop:'C'}]]]);
 const meta={routeShortName:'43',routeLongName:'Regional rail',tripHeadsign:'C',tripShortName:'123'};
 const result=verifyRegionalJourney({...input,now,serviceDate,tripStops,tripMetadata:new Map([['trip-1',meta]]),evidence:{...input.evidence,feedTimestampMs:now-1000,trips:[{tripId:'trip-1',startDate:serviceDate,cancelled:true,stops:[]}]}});
 assert.equal(result.status,'route_matched');
 for(const [key,value] of Object.entries(meta))assert.equal(result.departures[0][key],value);
});

test('conflicting skipped destination cannot be published as a running journey',()=>{
 const serviceDate='20251121', now=Date.parse('2025-11-21T09:00:00Z');
 const tripStops=new Map([['trip-1',[{stop:'J',sequence:1,departureTime:'10:05:00'},{stop:'C',sequence:2}]]]);
 const origin={stopId:'J',departure:{unixTime:now/1000+300}};
 const destination={stopId:'C',arrival:{unixTime:now/1000+1500}};
 for(const skipped of [{stopId:'C',skipped:true},{stopId:'wrong',stopSequence:2,skipped:true}]){
  const result=verifyRegionalJourney({...input,now,serviceDate,tripStops,evidence:{...input.evidence,feedTimestampMs:now-1000,trips:[{tripId:'trip-1',startDate:serviceDate,stops:[origin,destination,skipped]}]}});
  assert.equal(result.status,'unavailable');
  assert.deepEqual(result.departures,[]);
 }
});

 test('certified alternate cancellation preserves provider timestamp and suppresses conflicting predictions',()=>{
 const serviceDate='20251121', now=Date.parse('2025-11-21T09:00:00Z');
 const tripStops=new Map([['trip-1',[{stop:'J',departureTime:'10:05:00'},{stop:'C',arrivalTime:'10:25:00'}]]]);
 const tripMetadata=new Map([['trip-1',{routeId:'r',directionId:0,routeShortName:'43',tripHeadsign:'C'}]]);
 const descriptor={cancelled:true,routeId:'r',directionId:0,startDate:serviceDate,startTime:'10:05:00'};
 const evidence={...input.evidence,feedTimestampMs:now-1000,unresolvedCancellations:[descriptor],trips:[{tripId:'trip-1',startDate:serviceDate,stops:[{stopId:'J',departure:{unixTime:now/1000+300,delaySeconds:120}},{stopId:'C',arrival:{unixTime:now/1000+1500}}]}]};
 const result=verifyRegionalJourney({...input,now,serviceDate,tripStops,tripMetadata,cancellationTripIds:new Set(['trip-1']),evidence});
 assert.equal(result.feedTimestampMs,now-1000);
 assert.equal(result.departures.length,1);
 assert.equal(result.departures[0].cancelled,true);
 for(const field of ['predictedDeparture','predictedArrival','delayMinutes'])assert.equal(result.departures[0][field],null);
 });

test('certified cancellation and active arrival survive the proof-to-publication contract',()=>{
 const serviceDate='20251121', now=Date.parse('2025-11-21T09:00:00Z');
 const ids=['cancelled','active'];
 const tripStops=new Map(ids.map(id=>[id,[{stop:'J',departureTime:'10:05:00'},{stop:'C',arrivalTime:'10:25:00'}]]));
 const tripMetadata=new Map(ids.map(id=>[id,{routeShortName:'43',tripHeadsign:'C'}]));
 const trips=ids.map(tripId=>({tripId,startDate:serviceDate,cancelled:tripId==='cancelled',stops:[{stopId:'J',departure:{unixTime:now/1000+420,delaySeconds:120}},{stopId:'C',arrival:{unixTime:now/1000+1500}}]}));
 const proof=verifyRegionalJourney({...input,now,serviceDate,tripStops,tripMetadata,evidence:{...input.evidence,feedTimestampMs:now-1000,trips}});
 const result=prepareRegionalPublication({proof,enabled:true,now});
 assert.equal(result.status,'ready');
 assert.equal(result.updatedAt,new Date(now-1000).toISOString());
 const c=result.departures.find(d=>d.tripId==='cancelled'), a=result.departures.find(d=>d.tripId==='active');
 assert.equal(c.cancelled,true);
 for(const field of ['predictedDeparture','predictedArrival','delayMinutes'])assert.equal(c[field],null);
 assert.equal(a.predictedDeparture,new Date(now+420000).toISOString());
 assert.equal(a.predictedArrival,new Date(now+1500000).toISOString());
 assert.equal(a.delayMinutes,2);
});

 test('publication rejects stale or future provider timestamps even for certified cancellations',()=>{
 const serviceDate='20251121', now=Date.parse('2025-11-21T09:00:00Z');
 const tripStops=new Map([['trip-1',[{stop:'J',departureTime:'10:05:00'},{stop:'C'}]]]);
 const proof=verifyRegionalJourney({...input,now,serviceDate,tripStops,tripMetadata:new Map([['trip-1',{routeShortName:'43',tripHeadsign:'C'}]]),evidence:{...input.evidence,feedTimestampMs:now-1000,trips:[{tripId:'trip-1',startDate:serviceDate,cancelled:true,stops:[]}]}});
 assert.equal(prepareRegionalPublication({proof,enabled:true,now}).status,'ready');
 for(const feedTimestampMs of [undefined,now-120001,now+1]){
  const result=prepareRegionalPublication({proof:{...proof,feedTimestampMs},enabled:true,now});
  assert.equal(result.reason,'stale_or_missing_feed');
  assert.deepEqual(result.departures,[]);
 }
 assert.equal(prepareRegionalPublication({proof,enabled:false,now}).reason,'publication_disabled');
});

 test('dated explicit cancellation wins over duplicate predictions through publication',()=>{
 const serviceDate='20251121', now=Date.parse('2025-11-21T09:00:00Z');
 const tripStops=new Map([['trip-1',[{stop:'J',departureTime:'10:05:00'},{stop:'C',arrivalTime:'10:25:00'}]]]);
 const active={tripId:'trip-1',startDate:serviceDate,stops:[{stopId:'J',departure:{unixTime:now/1000+420,delaySeconds:120}},{stopId:'C',arrival:{unixTime:now/1000+1500}}]};
 const cancelled={tripId:'trip-1',startDate:serviceDate,cancelled:true,stops:[]};
 const prove=trips=>verifyRegionalJourney({...input,now,serviceDate,tripStops,tripMetadata:new Map([['trip-1',{routeShortName:'43',tripHeadsign:'C'}]]),evidence:{...input.evidence,feedTimestampMs:now-1000,trips}});
 for(const trips of [[active,cancelled],[cancelled,active],[cancelled,cancelled,active]]){
 const result=prepareRegionalPublication({proof:prove(trips),enabled:true,now});
 assert.equal(result.status,'ready');assert.equal(result.updatedAt,new Date(now-1000).toISOString());
 assert.equal(result.departures.length,1);const [d]=result.departures;
 assert.equal(d.cancelled,true);for(const field of ['predictedDeparture','predictedArrival','delayMinutes'])assert.equal(d[field],null);
 }
 assert.equal(prove([active,{...cancelled,startDate:'20251120'}]).status,'unavailable');
 assert.equal(prove([active,active]).status,'unavailable');
 });
