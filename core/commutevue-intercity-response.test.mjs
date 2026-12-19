import test from 'node:test';
import assert from 'node:assert/strict';
import {parseCommuteQuestion} from './commutvue-query.js';
import {POST} from '../api/vue-router.js';
const question='Hur kommer jag snabbast och enklast från Tyresö Centrum till Göteborg Centralstation?';
test('Known intercity endpoints do not trigger missing-station clarification',()=>{
 const journey=parseCommuteQuestion(question);
 assert.equal(journey.from,'Tyresö Centrum');
 assert.equal(journey.to,'Göteborg Centralstation');
 assert.equal(journey.needsClarification,false);
 assert.equal(journey.unsupportedIntercity,true);
 assert.equal(journey.region,null);
});
test('API acknowledges endpoints and fails closed without invented departures',async()=>{
 const response=await POST(new Request('https://localhost/api/vue-router',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question,language:'sv',auto_language:false})}));
 const body=await response.json();
 assert.equal(response.status,200);
 assert.equal(body.domain,'commutvue');
 assert.equal(body.clarify,false);
 assert.equal(body.verified,false);
 assert.equal(body.evidence_status,'unsupported_intercity');
 assert.match(body.answer,/Tyresö Centrum/);
 assert.match(body.answer,/Göteborg Centralstation/);
 assert.doesNotMatch(body.answer,/Ange avreseort/);
 assert.deepEqual(body.departures,[]);
});

test('national API shadow verifies exact cancelled train and provider timestamps but does not publish unapproved live evidence',async()=>{
 const origin='Stockholm Centralstation',destination='Göteborg Centralstation';
 const fixtureNow=Date.parse('2026-12-19T15:00:00Z');
 const savedFetch=globalThis.fetch,savedInfo=console.info,savedNow=Date.now;
 const env={RESROBOT_API_KEY:'resrobot-fixture-key',TRAFIKVERKET_API_KEY:'trafikverket-fixture-key',COMMUTVUE_TRAFIKVERKET_SHADOW_ENABLED:'true'};
 const before=Object.fromEntries(Object.keys(env).map(key=>[key,process.env[key]]));
 const logs=[],calls=[];
 try{
  Object.assign(process.env,env);Date.now=()=>fixtureNow;
  console.info=(name,body)=>{if(name==='commutevue_national_trafikverket_shadow')logs.push(JSON.parse(body));};
  globalThis.fetch=async (input,options={})=>{
   const url=new URL(String(input));calls.push(url.hostname);
   if(url.hostname==='api.resrobot.se'){
    if(url.pathname.endsWith('location.name')){
     const name=url.searchParams.get('input');
     return Response.json({StopLocation:[{id:'internal-'+name,extId:name===origin?'740098001':'740098002',name}]});
    }
    return Response.json({Trip:[{LegList:{Leg:[{Origin:{name:origin,date:'2026-12-19',time:'16:15:00'},Destination:{name:destination,date:'2026-12-19',time:'19:30:00'},Product:[{num:'1234',catOut:'JST'}]}]}}]});
   }
   if(url.hostname==='api.trafikinfo.trafikverket.se'){
    const xml=options.body||'';
    const isOrigin=xml.includes(origin)||xml.includes('value="Cst"');
    const station=xml.includes('TrainStation');
    const record=station?{AdvertisedLocationName:isOrigin?origin:destination,LocationSignature:isOrigin?'Cst':'G'}:{
     LocationSignature:isOrigin?'Cst':'G',ActivityType:isOrigin?'Avgang':'Ankomst',AdvertisedTrainIdent:'1234',
     AdvertisedTimeAtLocation:isOrigin?'2026-12-19T16:15:00+01:00':'2026-12-19T19:30:00+01:00',
     EstimatedTimeAtLocation:isOrigin?'2026-12-19T16:20:00+01:00':'2026-12-19T19:40:00+01:00',
     ...(isOrigin?{Canceled:true}:{}),ModifiedTime:'2026-12-19T15:59:30+01:00'
    };
    return Response.json({RESPONSE:{RESULT:[{[station?'TrainStation':'TrainAnnouncement']:[record]}]}});
   }
   throw new Error('Unexpected mocked upstream');
  };
  const response=await POST(new Request('https://localhost/api/vue-router',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:'Är nästa direkta tåg från Stockholm Centralstation till Göteborg Centralstation inställt?',language:'sv',auto_language:false})}));
  const body=await response.json();
  assert.equal(response.status,200);
  assert.equal(body.kind,'verified_schedule');
  assert.equal(body.verified,false);
  assert.equal(body.updated_at,null);
  assert.deepEqual(body.departures,[]);
  assert.equal(logs.length,1);
  assert.equal(logs[0].timetableMatchCancelled,true);
  assert.equal(logs[0].publicationGradeCancellation,true);
  assert.equal(calls.filter(host=>host==='api.trafikinfo.trafikverket.se').length,4);
  assert.doesNotMatch(JSON.stringify({body,logs}),/fixture-key/);
 }finally{
  globalThis.fetch=savedFetch;console.info=savedInfo;Date.now=savedNow;
  for(const [key,value] of Object.entries(before)){if(value===undefined)delete process.env[key];else process.env[key]=value;}
 }
});
