import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareRegionalPublication} from './commutevue-regional-publication-gate.js';
const now=1763748000000;
const departure={tripId:'t1',originStopId:'J',destinationStopId:'C',scheduledDeparture:'18:39:00',predictedDeparture:new Date(now+300000).toISOString(),routeShortName:'43',tripHeadsign:'Bålsta',evidence:'regional_trip_update'};
const proof={status:'route_matched',feedTimestampMs:now,departures:[departure]};
test('publication is disabled by default even with verified route evidence',()=>assert.equal(prepareRegionalPublication({proof,now}).reason,'publication_disabled'));
test('complete opted-in evidence produces display-safe regional departures',()=>{
 const result=prepareRegionalPublication({proof,enabled:true,now});
 assert.equal(result.status,'ready');
 assert.equal(result.departures[0].destination,'Bålsta');
 assert.equal(result.departures[0].destinationStopId,'C');
 assert.equal(result.departures[0].line,'43');
 assert.equal(result.departures[0].delayMinutes,null);
 const delayed={...proof,departures:[{...departure,delayMinutes:4}]};
 assert.equal(prepareRegionalPublication({proof:delayed,enabled:true,now}).departures[0].delayMinutes,4);
});
test('missing terminal, line, schedule or evidence fails closed',()=>{
 for(const patch of [{tripHeadsign:null},{routeShortName:null},{scheduledDeparture:null},{evidence:'unverified'},{destinationStopId:'J'}]){
  assert.equal(prepareRegionalPublication({proof:{...proof,departures:[{...departure,...patch}]},enabled:true,now}).status,'unavailable');
 }
});
test('stale prediction and duplicate trip IDs fail closed',()=>{
 const stale={...departure,predictedDeparture:new Date(now-180000).toISOString()};
 assert.equal(prepareRegionalPublication({proof:{...proof,departures:[stale]},enabled:true,now}).reason,'no_upcoming_departures');
 assert.equal(prepareRegionalPublication({proof:{...proof,departures:[departure,departure]},enabled:true,now}).reason,'duplicate_trip');
});

test('publication enforces precise live departure window boundaries',()=>{
 const at=ms=>({...departure,predictedDeparture:new Date(ms).toISOString()});
 for(const ms of [now,now+7200000]){
  assert.equal(prepareRegionalPublication({proof:{status:'route_matched',feedTimestampMs:now,departures:[at(ms)]},enabled:true,now}).status,'ready');
 }
 for(const ms of [now+7200001]){
  assert.equal(prepareRegionalPublication({proof:{status:'route_matched',feedTimestampMs:now,departures:[at(ms)]},enabled:true,now}).reason,'invalid_prediction');
 }
});
test('publication excludes passed departures while retaining upcoming trains',()=>{
 const passed={...departure,tripId:'passed',predictedDeparture:new Date(now-60000).toISOString()};
 const result=prepareRegionalPublication({proof:{status:'route_matched',feedTimestampMs:now,departures:[passed,departure]},enabled:true,now});
 assert.equal(result.status,'ready');
 assert.deepEqual(result.departures.map(d=>d.tripId),['t1']);
 assert.equal(prepareRegionalPublication({proof:{status:'route_matched',feedTimestampMs:now,departures:[passed]},enabled:true,now}).reason,'no_upcoming_departures');
});
test('publication sorts verified departures by predicted time without changing their destination headsigns',()=>{
 const later={...departure,tripId:'later',tripHeadsign:'Kungsängen',predictedDeparture:new Date(now+900000).toISOString()};
 const earlier={...departure,tripId:'earlier',tripHeadsign:'Bålsta',predictedDeparture:new Date(now+60000).toISOString()};
 const result=prepareRegionalPublication({proof:{status:'route_matched',feedTimestampMs:now,departures:[later,earlier]},enabled:true,now});
 assert.equal(result.status,'ready');
 assert.deepEqual(result.departures.map(x=>x.tripId),['earlier','later']);
 assert.deepEqual(result.departures.map(x=>x.destination),['Bålsta','Kungsängen']);
});

test('publication exposes verified arrival only if chronologically valid',()=>{
 const arrival=new Date(now+1500000).toISOString();
 const withArrival=predictedArrival=>prepareRegionalPublication({proof:{...proof,departures:[{...departure,predictedArrival}]},enabled:true,now}).departures[0];
 assert.equal(withArrival(arrival).predictedArrival,arrival);
 assert.equal(withArrival(new Date(now+1000).toISOString()).predictedArrival,null);
 assert.equal(withArrival('invalid').predictedArrival,null);
 assert.equal(withArrival(undefined).predictedArrival,null);
});

test('publication reports only allowlisted non-sensitive proof failure categories',()=>{
 assert.equal(prepareRegionalPublication({proof:{status:'unavailable',reason:'station_ids_not_in_snapshot',departures:[]},enabled:true,now}).reason,'station_ids_not_in_snapshot');
 assert.equal(prepareRegionalPublication({proof:{status:'unavailable',reason:'secret-key=https://private.example',departures:[]},enabled:true,now}).reason,'no_verified_route');
});

test('actual GTFS-RT proof failures are preserved without leaking arbitrary text',()=>{
 for(const reason of ['no_verified_updates','stale_or_missing_feed']){
  assert.equal(prepareRegionalPublication({proof:{status:'unavailable',reason,departures:[]},enabled:true,now}).reason,reason);
 }
});

test('snapshot authentication and date failures are reported as bounded categories',()=>{
 for(const reason of ['unauthenticated_snapshot','invalid_or_stale_snapshot','missing_or_oversized_artifact','invalid_artifact_encoding','missing_snapshot_file','invalid_or_missing_snapshot_file']){
  assert.equal(prepareRegionalPublication({proof:{status:'unavailable',reason,departures:[]},enabled:true,now}).reason,reason);
 }
});

test('publication preserves only fresh provider timestamps',()=>{
 for(const timestamp of [now,now-120000]){
  const result=prepareRegionalPublication({proof:{...proof,feedTimestampMs:timestamp},enabled:true,now});
  assert.equal(result.updatedAt,new Date(timestamp).toISOString());
 }
 for(const timestamp of [undefined,null,now+1,now-120001,String(now),NaN]){
  const result=prepareRegionalPublication({proof:{...proof,feedTimestampMs:timestamp},enabled:true,now});
  assert.equal(result.updatedAt,undefined);
  assert.equal(result.status,'unavailable');
  assert.equal(result.reason,'stale_or_missing_feed');
 }
});

test('publication retains verified cancellations without predictions and preserves feed time',()=>{
 const cancelled={...departure,tripId:'cancelled',cancelled:true,scheduled:new Date(now+60000).toISOString(),predictedArrival:new Date(now+900000).toISOString(),delayMinutes:4};
 const result=prepareRegionalPublication({proof:{...proof,feedTimestampMs:now-1000,departures:[departure,cancelled]},enabled:true,now});
 assert.equal(result.status,'ready');assert.equal(result.updatedAt,new Date(now-1000).toISOString());
 const [d]=result.departures;assert.equal(d.cancelled,true);assert.equal(d.predictedDeparture,null);assert.equal(d.predictedArrival,null);assert.equal(d.delayMinutes,null);
});


test('cancelled-only regional feed is publishable only with a fresh provider timestamp',()=>{
 const cancelled={...departure,cancelled:true,scheduled:new Date(now+60000).toISOString(),predictedDeparture:null};
 const publish=feedTimestampMs=>prepareRegionalPublication({proof:{...proof,feedTimestampMs,departures:[cancelled]},enabled:true,now});
 const result=publish(now-120000);
 assert.equal(result.status,'ready');
 assert.equal(result.updatedAt,new Date(now-120000).toISOString());
 assert.equal(result.departures[0].cancelled,true);
 assert.equal(result.departures[0].predictedDeparture,null);
 for(const timestamp of [undefined,now-120001,now+1]){
  const rejected=publish(timestamp);
  assert.equal(rejected.reason,'stale_or_missing_feed');
  assert.deepEqual(rejected.departures,[]);
 }
});

test('regional publication retains safe optional labels for active and cancelled trips',()=>{
 const labels={routeLongName:'Pendeltåg',tripShortName:'1234'};
 const arrival=new Date(now+1500000).toISOString();
 const active={...departure,...labels,predictedArrival:arrival,delayMinutes:4};
 const cancelled={...active,tripId:'cancelled',cancelled:true,scheduled:new Date(now+60000).toISOString()};
 const result=prepareRegionalPublication({proof:{...proof,feedTimestampMs:now-1000,departures:[active,cancelled]},enabled:true,now});
 assert.equal(result.status,'ready');
 assert.equal(result.updatedAt,new Date(now-1000).toISOString());
 const [c,a]=result.departures;
 for(const d of [c,a]){
  assert.equal(d.routeLongName,labels.routeLongName);
  assert.equal(d.tripShortName,labels.tripShortName);
 }
 assert.equal(c.cancelled,true);
 assert.equal(c.predictedDeparture,null);
 assert.equal(c.predictedArrival,null);
 assert.equal(c.delayMinutes,null);
 assert.equal(a.predictedArrival,arrival);
 assert.equal(a.delayMinutes,4);
 for(const d of [active,cancelled]){
  for(const invalid of [undefined,null,123,'','x'.repeat(121),'bad\nlabel']){
   const p=prepareRegionalPublication({proof:{...proof,departures:[{...d,routeLongName:invalid,tripShortName:invalid}]},enabled:true,now});
   assert.equal(p.status,'ready');
   assert.equal(p.departures[0].routeLongName,null);
   assert.equal(p.departures[0].tripShortName,null);
  }
 }
});
