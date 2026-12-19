import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeRegionalSnapshot} from './commutevue-regional-snapshot-codec.js';
import {signRegionalSnapshot} from './commutevue-regional-snapshot-auth.js';
import {matchProvisionedRegionalJourney} from './commutevue-regional-runtime-proof.js';
const now=1763718000000,serviceDate='20261121',signingKey='test-only-key-for-regional-snapshots-123';
const snapshot={status:'validated',serviceDate,validatedAtMs:now-1000,tripStops:new Map([['forward',['J','X','C']],['reverse',['C','X','J']]])};
const payload=encodeRegionalSnapshot(snapshot,{allowedTripIds:new Set(['forward','reverse'])});
const encodedEnvelope=Buffer.from(signRegionalSnapshot(payload,{key:signingKey})).toString('base64');
const evidence={status:'trip_evidence_unverified',feedTimestampMs:now-10000,trips:[{tripId:'forward',stops:[{stopId:'J',departure:{unixTime:Math.floor((now+600000)/1000)}}]}]};
const args={encodedEnvelope,signingKey,serviceDate,originStopIds:new Set(['J']),destinationStopIds:new Set(['C']),evidence,now};
test('provisioned authenticated corridor matches fresh forward regional departure',()=>{
 const result=matchProvisionedRegionalJourney(args);
 assert.equal(result.status,'route_matched');
 assert.equal(result.departures[0].tripId,'forward');
});
test('runtime proof rejects missing, tampered, stale and mismatched inputs',()=>{
 const cases=[
 {encodedEnvelope:undefined},
 {encodedEnvelope:encodedEnvelope.slice(0,-4)+'AAAA'},
 {signingKey:'wrong-key'},
 {serviceDate:'20261122'},
 {now:now+25*3600000},
 {originStopIds:new Set(['UNKNOWN'])},
 {destinationStopIds:new Set()},
 {evidence:{...evidence,feedTimestampMs:now-300000}},
 {evidence:{...evidence,trips:[{tripId:'reverse',stops:[{stopId:'C',departure:{unixTime:Math.floor((now+600000)/1000)}}]}]}}
 ];
 for(const overrides of cases){
  const result=matchProvisionedRegionalJourney({...args,...overrides});
  assert.equal(result.status,'unavailable');
  assert.deepEqual(result.departures,[]);
 }
});

test('regional journey proof accepts authenticated file and rejects tampered file even with valid env fallback',()=>{
 const dir=mkdtempSync(join(tmpdir(),'commutvue-proof-')),filePath=join(dir,'snapshot.json');
 try{
  writeFileSync(filePath,Buffer.from(encodedEnvelope,'base64'));
  const result=matchProvisionedRegionalJourney({...args,filePath,encodedEnvelope:undefined});
  assert.equal(result.status,'route_matched');
  writeFileSync(filePath,'tampered');
  const bad=matchProvisionedRegionalJourney({...args,filePath});
  assert.equal(bad.status,'unavailable');
  assert.deepEqual(bad.departures,[]);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

import {buildSignedRegionalCorridorSnapshot} from '../scripts/commutevue-build-regional-snapshot.mjs';
import {extractGTFSRealtimeTripEvidence} from './commutevue-gtfsrt-trip-evidence.js';
import {prepareRegionalPublication} from './commutevue-regional-publication-gate.js';
import {verifySignedRegionalSnapshot} from './commutevue-regional-snapshot-auth.js';

// Entirely synthetic archive and feed fixtures: no live service is implied.
function fixtureZip(files){
 const locals=[],centrals=[];let offset=0;
 for(const [name,text] of Object.entries(files)){
  const filename=Buffer.from(name),data=Buffer.from(text);
  const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50);local.writeUInt32LE(data.length,18);local.writeUInt32LE(data.length,22);local.writeUInt16LE(filename.length,26);
  const central=Buffer.alloc(46);central.writeUInt32LE(0x02014b50);central.writeUInt32LE(data.length,20);central.writeUInt32LE(data.length,24);central.writeUInt16LE(filename.length,28);central.writeUInt32LE(offset,42);
  locals.push(local,filename,data);centrals.push(central,filename);offset+=local.length+filename.length+data.length;
 }
 const directory=Buffer.concat(centrals),end=Buffer.alloc(22),count=Object.keys(files).length;
 end.writeUInt32LE(0x06054b50);end.writeUInt16LE(count,8);end.writeUInt16LE(count,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...locals,directory,end]);
}
const fixtureDay='20261219',fixtureNow=Date.parse('2026-12-19T15:00:00Z');
function alternateFixture({duplicate=false,frequency=false}={}){
 const files={
  'stops.txt':'stop_id,stop_name,location_type,parent_station\nP,Start,0,\nJ,Jordbro,1,\nC,Stockholm City,1,\nX,Other stop,0,\n',
  'routes.txt':'route_id,route_type,route_short_name,route_long_name\nr1,2,43,Test regional rail\nr2,2,44,Test regional express\n',
  'trips.txt':'trip_id,route_id,service_id,direction_id,trip_headsign,trip_short_name\na,r1,s,0,Test destination,A\nb,r2,s,1,Test express,B\n'+(duplicate?'outside,r1,s,0,Other destination,C\n':''),
  'calendar_dates.txt':'service_id,date,exception_type\ns,20261219,1\n',
  'stop_times.txt':'trip_id,arrival_time,departure_time,stop_id,stop_sequence\na,15:55:00,15:55:00,P,1\na,16:15:00,16:15:00,J,2\na,16:35:00,16:35:00,C,3\nb,16:25:00,16:25:00,J,1\nb,16:45:00,16:45:00,C,2\n'+(duplicate?'outside,15:55:00,15:55:00,P,1\noutside,16:45:00,16:45:00,X,2\n':'')
 };
 if(frequency)files['frequencies.txt']='trip_id,start_time,end_time,headway_secs,exact_times\na,15:00:00,18:00:00,600,0\n';
 return buildSignedRegionalCorridorSnapshot({archive:fixtureZip(files),serviceDate:fixtureDay,validatedAtMs:fixtureNow-1000,signingKey});
}
const vi=value=>{let n=BigInt(value);const out=[];while(n>=128n){out.push(Number(n&127n)|128);n>>=7n;}out.push(Number(n));return out;};
const vf=(n,value)=>[n*8,...vi(value)];
const lf=(n,p)=>[n*8+2,...vi(p.length),...p];
const sf=(n,value)=>lf(n,[...Buffer.from(value)]);
const fixtureStamp=fixtureNow-15000;
function fixtureFeedBytes({day=fixtureDay,conflicting=true}={}){
 const alt=lf(1,[...sf(5,'r1'),...vf(6,0),...sf(2,'15:55:00'),...sf(3,day),...vf(4,3)]);
 const live=(id,originSequence,departureDelay,arrivalDelay)=>[
  ...lf(1,[...sf(1,id),...sf(3,fixtureDay)]),
  ...lf(2,[...sf(4,'J'),...vf(1,originSequence),...lf(3,vf(1,departureDelay))]),
  ...lf(2,[...sf(4,'C'),...vf(1,originSequence+1),...lf(2,vf(1,arrivalDelay))])
 ];
 const entity=(id,update)=>lf(2,[...sf(1,id),...lf(3,update)]);
 return Uint8Array.from([
  ...lf(1,[...sf(1,'2.0'),...vf(3,fixtureStamp/1000)]),
  ...entity('cancel',alt),
  ...(conflicting?entity('stale-a',live('a',2,60,60)):[]),
  ...entity('live-b',live('b',1,120,180))
 ]);
}
const fixtureFeed=options=>extractGTFSRealtimeTripEvidence(fixtureFeedBytes(options));
function fixturePublication(snapshot,evidence=fixtureFeed()){
 const proof=matchProvisionedRegionalJourney({
  encodedEnvelope:Buffer.from(snapshot.envelope).toString('base64'),signingKey,serviceDate:fixtureDay,
  originStopIds:snapshot.originStopIds,destinationStopIds:snapshot.destinationStopIds,evidence,now:fixtureNow
 });
 return prepareRegionalPublication({proof,enabled:true,now:fixtureNow});
}
test('complete archive to signed corridor to GTFS-RT decoder, journey proof and publication',()=>{
 const snapshot=alternateFixture();
 const decoded=verifySignedRegionalSnapshot(snapshot.envelope,{key:signingKey,expectedServiceDate:fixtureDay,now:fixtureNow});
 assert.deepEqual([...decoded.cancellationTripIds].sort(),['a','b']);
 const result=fixturePublication(snapshot);
 assert.equal(result.status,'ready');
 assert.equal(result.updatedAt,new Date(fixtureStamp).toISOString());
 assert.equal(result.departures.length,2);
 const cancelled=result.departures.find(d=>d.tripId==='a'),active=result.departures.find(d=>d.tripId==='b');
 assert.equal(cancelled.cancelled,true);
 assert.equal(cancelled.scheduled,'2026-12-19T15:15:00.000Z');
 assert.equal(cancelled.predictedDeparture,null);
 assert.equal(cancelled.predictedArrival,null);
 assert.equal(cancelled.delayMinutes,null);
 assert.equal(active.predictedDeparture,'2026-12-19T15:27:00.000Z');
 assert.equal(active.predictedArrival,'2026-12-19T15:48:00.000Z');
 assert.equal(active.delayMinutes,2);
 assert.equal(active.tripShortName,'B');
});
test('alternate cancellation is not certified when a duplicate is outside the corridor or a frequency trip exists',()=>{
 for(const fixture of [{duplicate:true},{frequency:true}]){
  const snapshot=alternateFixture(fixture);
  const decoded=verifySignedRegionalSnapshot(snapshot.envelope,{key:signingKey,expectedServiceDate:fixtureDay,now:fixtureNow});
  assert.equal(decoded.tripStops.has('outside'),false);
  assert.equal(decoded.cancellationTripIds.has('a'),false);
  const result=fixturePublication(snapshot,fixtureFeed({conflicting:false}));
  assert.deepEqual(result.departures.map(d=>d.tripId),['b']);
 }
});
test('alternate cancellation rejects other service days, stale feeds and legacy snapshots without certificates',()=>{
 const snapshot=alternateFixture();
 assert.deepEqual(fixturePublication(snapshot,fixtureFeed({day:'20261220',conflicting:false})).departures.map(d=>d.tripId),['b']);
 assert.equal(fixturePublication(snapshot,{...fixtureFeed(),feedTimestampMs:fixtureNow-180000}).status,'unavailable');
 const decoded=verifySignedRegionalSnapshot(snapshot.envelope,{key:signingKey,expectedServiceDate:fixtureDay,now:fixtureNow});
 delete decoded.cancellationTripIds;
 const legacy={...snapshot,envelope:signRegionalSnapshot(encodeRegionalSnapshot(decoded,{allowedTripIds:new Set(decoded.tripStops.keys())}),{key:signingKey})};
 assert.deepEqual(fixturePublication(legacy,fixtureFeed({conflicting:false})).departures.map(d=>d.tripId),['b']);
});

test('COMMUTE-VUE POST returns certified cancellations, live arrival, delay and provider timestamp',async()=>{
 const {POST}=await import('../api/vue-router.js');
 const snapshot=alternateFixture();
 const env={
  COMMUTVUE_REGIONAL_PUBLICATION_ENABLED:'true',COMMUTVUE_REGIONAL_SHADOW_ENABLED:undefined,
  COMMUTVUE_REGIONAL_ORIGIN_STOP_IDS:[...snapshot.originStopIds].join(','),
  COMMUTVUE_REGIONAL_DESTINATION_STOP_IDS:[...snapshot.destinationStopIds].join(','),
  COMMUTVUE_REGIONAL_SIGNED_SNAPSHOT_BASE64:Buffer.from(snapshot.envelope).toString('base64'),
  COMMUTVUE_REGIONAL_SIGNED_SNAPSHOT_FILE:undefined,COMMUTVUE_REGIONAL_SNAPSHOT_SOURCE:undefined,
  COMMUTEVUE_SNAPSHOT_SIGNING_KEY:signingKey,TRAFIKLAB_REGIONAL_REALTIME_KEY:'regional-fixture-key',
  COMMUTVUE_SWEDEN_LIVE_ENABLED:undefined,TRAFIKLAB_API_KEY:undefined,TRAFIKLAB_REGIONAL_STATIC_KEY:undefined,
  TRAFIKVERKET_API_KEY:undefined,RESROBOT_API_KEY:undefined
 };
 const before=Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]]));
 const oldFetch=globalThis.fetch,oldNow=Date.now,oldProbe=globalThis.__commutvueRegionalProbeAt;
 const apply=values=>{for(const [key,value] of Object.entries(values)){if(value===undefined)delete process.env[key];else process.env[key]=value;}};
 try{
  apply(env);Date.now=()=>fixtureNow;globalThis.__commutvueRegionalProbeAt=fixtureNow;
  globalThis.fetch=async url=>{
   if(String(url).startsWith('https://opendata.samtrafiken.se/gtfs-rt/sl/TripUpdates.pb?'))return new Response(fixtureFeedBytes(),{status:200});
   return new Response('',{status:403});
  };
  const request=new Request('https://localhost/api/vue-router',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:'Visa de två nästa pendeltågen från Jordbro till Stockholm City.',language:'sv'})});
  const response=await POST(request),body=await response.json();
  assert.equal(response.status,200);
  assert.equal(body.domain,'commutvue');
  assert.equal(body.verified,true);
  assert.equal(body.evidence_status,'live_verified');
  assert.equal(body.live_diagnostic,'regional_live_verified');
  assert.equal(body.updated_at,new Date(fixtureStamp).toISOString());
  assert.deepEqual(body.departures.map(d=>d.tripId),['a','b']);
  assert.equal(body.departures[0].cancelled,true);
  assert.equal(body.departures[0].predictedDeparture,null);
  assert.equal(body.departures[0].predictedArrival,null);
  assert.equal(body.departures[1].delayMinutes,2);
  assert.equal(body.departures[1].predictedArrival,'2026-12-19T15:48:00.000Z');
  assert.match(body.answer,/Inställd/);
  assert.match(body.answer,/Försening: 2 min/);
  assert.match(body.answer,/Beräknad ankomst Stockholm City 16:48/);
  assert.doesNotMatch(JSON.stringify(body),/regional-fixture-key|test-only-key-for-regional-snapshots/);
 }finally{
  apply(before);globalThis.fetch=oldFetch;Date.now=oldNow;
  if(oldProbe===undefined)delete globalThis.__commutvueRegionalProbeAt;else globalThis.__commutvueRegionalProbeAt=oldProbe;
 }
});
