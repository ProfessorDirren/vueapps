import test from 'node:test';
import assert from 'node:assert/strict';
import {createTrafikverketJourneyProbe} from './commutevue-trafikverket-adapter.js';
const origin={LocationSignature:'J',ActivityType:'Avgang',AdvertisedTrainIdent:'43',AdvertisedTimeAtLocation:'2026-11-21T10:00:00+01:00',EstimatedTimeAtLocation:'2026-11-21T10:03:00+01:00'};
const destination={LocationSignature:'Sci',ActivityType:'Ankomst',AdvertisedTrainIdent:'43',AdvertisedTimeAtLocation:'2026-11-21T10:25:00+01:00'};
const result=(type,items)=>new Response(JSON.stringify({RESPONSE:{RESULT:[{[type]:items}]}}));
test('COMMUTEVUE probe combines independent station, departure and arrival evidence',async()=>{
 const seen=[];
 const fetcher=async(_url,options)=>{
  const body=options.body;seen.push(body);
  if(body.includes('TrainStation'))return result('TrainStation',[body.includes('Jordbro')?{AdvertisedLocationName:'Jordbro',LocationSignature:'J'}:{AdvertisedLocationName:'Stockholm City',LocationSignature:'Sci'}]);
  return result('TrainAnnouncement',[body.includes('value="Avgang"')?origin:destination]);
 };
 const probe=createTrafikverketJourneyProbe({apiKey:'fake',fetcher,now:()=>Date.parse('2026-11-21T09:55:00+01:00')});
 const response=await probe({from:'Jordbro',to:'Stockholm City'});
 assert.equal(response.status,'matched');
 assert.equal(response.departures.length,1);
 assert.equal(seen.length,4);
});
test('COMMUTEVUE probe refuses missing destination evidence',async()=>{
 const fetcher=async(_url,options)=>{
  const body=options.body;
  if(body.includes('TrainStation'))return result('TrainStation',[body.includes('Jordbro')?{AdvertisedLocationName:'Jordbro',LocationSignature:'J'}:{AdvertisedLocationName:'Stockholm City',LocationSignature:'Sci'}]);
  return result('TrainAnnouncement',body.includes('value="Avgang"')?[origin]:[]);
 };
 const probe=createTrafikverketJourneyProbe({apiKey:'fake',fetcher,now:()=>Date.parse('2026-11-21T09:55:00+01:00')});
 const response=await probe({from:'Jordbro',to:'Stockholm City'});
 assert.equal(response.status,'unavailable');
 assert.equal(response.departures.length,0);
});

test('COMMUTEVUE probe fails closed on station lookup provider errors',async()=>{
 const probe=createTrafikverketJourneyProbe({apiKey:'fake',fetcher:async()=>new Response('{}')});
 const result=await probe({from:'Jordbro',to:'Stockholm City'});
 assert.equal(result.status,'unavailable');
 assert.equal(result.reason,'invalid_response');
 assert.deepEqual(result.departures,[]);
});
test('COMMUTEVUE probe fails closed when announcement provider is unavailable',async()=>{
 const fetcher=async(_url,options)=>options.body.includes('TrainStation')
  ?result('TrainStation',[options.body.includes('Jordbro')?{AdvertisedLocationName:'Jordbro',LocationSignature:'J'}:{AdvertisedLocationName:'Stockholm City',LocationSignature:'Sci'}])
  :new Response('upstream unavailable',{status:503});
 const probe=createTrafikverketJourneyProbe({apiKey:'fake',fetcher});
 const response=await probe({from:'Jordbro',to:'Stockholm City'});
 assert.equal(response.status,'unavailable');
 assert.equal(response.reason,'http_error');
 assert.deepEqual(response.departures,[]);
});

test('COMMUTEVUE counts upstream estimate coverage before matching without exposing announcements',async()=>{
 const fetcher=async(_url,options)=>{
  const body=options.body;
  if(body.includes('TrainStation'))return result('TrainStation',[body.includes('Jordbro')?{AdvertisedLocationName:'Jordbro',LocationSignature:'J'}:{AdvertisedLocationName:'Stockholm City',LocationSignature:'Sci'}]);
  if(body.includes('value="Avgang"'))return result('TrainAnnouncement',[origin,{...origin,AdvertisedTrainIdent:'44',EstimatedTimeAtLocation:undefined,Canceled:true}]);
  return result('TrainAnnouncement',[destination]);
 };
 const probe=createTrafikverketJourneyProbe({apiKey:'fake',fetcher,now:()=>Date.parse('2026-11-21T09:55:00+01:00')});
 const response=await probe({from:'Jordbro',to:'Stockholm City'});
 assert.deepEqual(response.coverage,{originCount:2,destinationCount:1,originEstimatedCount:1,originPlannedEstimatedCount:0,destinationEstimatedCount:0,originActualCount:0,originCancelledCount:1,originDeviationCount:0});
 assert.equal(response.departures.length,1);
});

test('COMMUTEVUE classifies matched route as estimated only when upstream supplies an explicit forecast',async()=>{
 const fetcher=async(_url,options)=>{
  const body=options.body;
  if(body.includes('TrainStation'))return result('TrainStation',[body.includes('Jordbro')?{AdvertisedLocationName:'Jordbro',LocationSignature:'J'}:{AdvertisedLocationName:'Stockholm City',LocationSignature:'Sci'}]);
  return result('TrainAnnouncement',[body.includes('value="Avgang"')?origin:destination]);
 };
 const probe=createTrafikverketJourneyProbe({apiKey:'fake',fetcher,now:()=>Date.parse('2026-11-21T09:55:00+01:00')});
 const response=await probe({from:'Jordbro',to:'Stockholm City'});
 assert.equal(response.departures[0].evidence.status,'estimated');
 assert.equal(response.departures[0].evidence.delayMinutes,3);
});
test('COMMUTEVUE leaves matched timetable-only routes unverified for delay',async()=>{
 const fetcher=async(_url,options)=>{
  const body=options.body;
  if(body.includes('TrainStation'))return result('TrainStation',[body.includes('Jordbro')?{AdvertisedLocationName:'Jordbro',LocationSignature:'J'}:{AdvertisedLocationName:'Stockholm City',LocationSignature:'Sci'}]);
  return result('TrainAnnouncement',[body.includes('value="Avgang"')?{...origin,EstimatedTimeAtLocation:undefined,ModifiedTime:'2026-11-21T09:58:00+01:00'}:destination]);
 };
 const probe=createTrafikverketJourneyProbe({apiKey:'fake',fetcher,now:()=>Date.parse('2026-11-21T09:55:00+01:00')});
 const response=await probe({from:'Jordbro',to:'Stockholm City'});
 assert.equal(response.departures[0].evidence.status,'timetable_only');
 assert.equal(response.departures[0].evidence.delayMinutes,null);
});

test('COMMUTEVUE counts only nonempty provider deviation messages',async()=>{
 const fetcher=async(_url,options)=>{
  const body=options.body;
  if(body.includes('TrainStation'))return result('TrainStation',[body.includes('Jordbro')?{AdvertisedLocationName:'Jordbro',LocationSignature:'J'}:{AdvertisedLocationName:'Stockholm City',LocationSignature:'Sci'}]);
  return result('TrainAnnouncement',[body.includes('value="Avgang"')?{...origin,Deviation:[' ','Signal fault']}:{...destination,Deviation:[]}]);
 };
 const probe=createTrafikverketJourneyProbe({apiKey:'fake',fetcher,now:()=>Date.parse('2026-11-21T09:55:00+01:00')});
 const response=await probe({from:'Jordbro',to:'Stockholm City'});
 assert.equal(response.coverage.originDeviationCount,1);
 assert.equal(response.departures[0].evidence.status,'estimated');
});

import {joinNationalTrainEvidence} from './commutevue-strict-train-evidence-join.js';

const nationalNow=Date.parse('2026-11-21T09:55:00+01:00');
const plannedLeg={from:'Jordbro',to:'Stockholm City',mode:'JST',serviceId:'43',departure:'2026-11-21T10:00:00',arrival:'2026-11-21T10:25:00'};
const nationalOrigin={...origin,ModifiedTime:'2026-11-21T09:54:30+01:00'};
const nationalDestination={...destination,EstimatedTimeAtLocation:'2026-11-21T10:32:00+01:00',ModifiedTime:'2026-11-21T09:54:00+01:00'};
async function fixtureNational({origins=[nationalOrigin],destinations=[nationalDestination],leg=plannedLeg}={}){
 const fetcher=async(_url,options)=>{
  const body=options.body;
  if(body.includes('TrainStation'))return result('TrainStation',[body.includes('Jordbro')?{AdvertisedLocationName:'Jordbro',LocationSignature:'J'}:{AdvertisedLocationName:'Stockholm City',LocationSignature:'Sci'}]);
  return result('TrainAnnouncement',body.includes('value="Avgang"')?origins:destinations);
 };
 return createTrafikverketJourneyProbe({apiKey:'fixture',fetcher,now:()=>nationalNow})({from:plannedLeg.from,to:plannedLeg.to,arrivalTime:plannedLeg.arrival,plannedLeg:leg});
}
const joinFixture=probe=>joinNationalTrainEvidence(plannedLeg,probe,{originSignature:'J',destinationSignature:'Sci',stationMap:{Jordbro:'J','Stockholm City':'Sci'},now:nationalNow,maxProviderAgeMs:120000});
test('national planned rail proof requires exact train and both times, keeps two independent forecasts and older provider modification',async()=>{
 const proof=await fixtureNational();
 assert.equal(proof.status,'matched');
 assert.equal(proof.departures[0].estimatedTime,'2026-11-21T09:03:00.000Z');
 assert.equal(proof.departures[0].estimatedDestinationArrival,'2026-11-21T09:32:00.000Z');
 assert.equal(proof.departures[0].providerUpdatedAt,'2026-11-21T08:54:00.000Z');
 assert.equal(proof.departures[0].evidence.delayMinutes,3);
 const joined=joinFixture(proof);
 assert.equal(joined.verified,true);
 assert.equal(joined.updatedAt,'2026-11-21T08:54:00.000Z');
 assert.equal(joined.estimatedArrival,'2026-11-21T09:32:00.000Z');
 for(const overrides of [
  {leg:{...plannedLeg,serviceId:'44'}},
  {leg:{...plannedLeg,serviceId:null}},
  {leg:{...plannedLeg,arrival:'2026-11-21T10:26:00'}},
  {leg:{...plannedLeg,mode:'BLT'}},
  {destinations:[{...nationalDestination,AdvertisedTrainIdent:'44'}]}
 ])assert.equal((await fixtureNational(overrides)).status,'unavailable');
});
test('national cancellation at either independently matched endpoint suppresses all forecasts',async()=>{
 for(const overrides of [
  {origins:[{...nationalOrigin,Canceled:true}]},
  {destinations:[{...nationalDestination,Canceled:true}]}
 ]){
  const proof=await fixtureNational(overrides);
  assert.equal(proof.departures[0].cancelled,true);
  assert.equal(proof.departures[0].estimatedTime,null);
  assert.equal(proof.departures[0].estimatedDestinationArrival,null);
  assert.equal(proof.departures[0].evidence.status,'cancelled');
  assert.equal(proof.departures[0].evidence.delayMinutes,null);
  assert.equal(joinFixture(proof).cancelled,true);
 }
 assert.equal((await fixtureNational({origins:[nationalOrigin,{...nationalOrigin,Canceled:true}]})).status,'unavailable');
 assert.equal((await fixtureNational({destinations:[nationalDestination,{...nationalDestination,Canceled:true}]})).status,'unavailable');
 assert.equal((await fixtureNational({origins:[{...nationalOrigin,Canceled:true,TimeAtLocation:nationalOrigin.AdvertisedTimeAtLocation}]})).status,'unavailable');
});
test('national publication grade rejects missing, stale and future provider modifications or missing forecasts',async()=>{
 for(const overrides of [
  {origins:[{...nationalOrigin,ModifiedTime:undefined}]},
  {origins:[{...nationalOrigin,ModifiedTime:'2026-11-21T09:50:00+01:00'}]},
  {destinations:[{...nationalDestination,ModifiedTime:'2026-11-21T09:56:00+01:00'}]},
  {origins:[{...nationalOrigin,EstimatedTimeAtLocation:undefined}]},
  {destinations:[{...nationalDestination,EstimatedTimeAtLocation:'2026-11-21T09:59:00+01:00'}]},
  {destinations:[{...nationalDestination,EstimatedTimeAtLocation:undefined}]}
 ])assert.equal(joinFixture(await fixtureNational(overrides)),null);
 const fresh=await fixtureNational();
 assert.equal(joinFixture({...fresh,departures:[{...fresh.departures[0],providerUpdatedAt:new Date(nationalNow).toISOString()}]}),null);
});
