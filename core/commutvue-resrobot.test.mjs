import test from 'node:test';
import assert from 'node:assert/strict';
import {resRobotConfigured,normalizeResRobotTrips,lookupResRobotStops,planResRobotTrip,rankResRobotTrips,parseSpanishArrivalDeadline,parseSwedishArrivalDeadline,chooseResRobotStop,planNationalSwedenJourney} from './commutvue-resrobot.js';
test('national adapter requires its own configured key',()=>{
 assert.equal(resRobotConfigured({TRAFIKLAB_API_KEY:'existing'}),false);
 assert.equal(resRobotConfigured({RESROBOT_API_KEY:'key'}),true);
});
test('never invent routes from incomplete or empty provider payloads',()=>{
 assert.deepEqual(normalizeResRobotTrips({}),[]);
 assert.deepEqual(normalizeResRobotTrips({Trip:[{LegList:{Leg:[{Origin:{name:'A'},Destination:{name:'B'}}]}}]}),[]);
});
test('unconfigured adapter never makes network calls',async()=>{
 let called=false;
 const fetchImpl=async()=>{called=true;throw new Error('should not call');};
 await assert.rejects(lookupResRobotStops('Tyresö Centrum',{fetchImpl}),/resrobot_not_configured/);
 await assert.rejects(planResRobotTrip('a','b',{fetchImpl}),/resrobot_not_configured/);
 assert.equal(called,false);
});
test('valid provider legs remain explicitly unverified',()=>{
 const result=normalizeResRobotTrips({Trip:[{LegList:{Leg:[{Origin:{name:'Tyresö Centrum',date:'2026-11-22',time:'12:00:00'},Destination:{name:'Göteborg Centralstation',date:'2026-11-22',time:'16:00:00'}}]}}]});
 assert.equal(result.length,1);
 assert.equal(result[0].verified,false);
 assert.equal(result[0].legs[0].from,'Tyresö Centrum');
});

test('documented StopLocation response yields national stop identifiers',async()=>{
 const fetchImpl=async()=>({ok:true,json:async()=>({StopLocation:[{id:'internal-123',extId:'740098001',name:'GÖTEBORG'}]})});
 const stops=await lookupResRobotStops('Göteborg',{apiKey:'test',fetchImpl});
 assert.deepEqual(stops,[{id:'740098001',name:'GÖTEBORG'}]);
});
test('internal ResRobot id is never substituted when public extId is missing',async()=>{
 const fetchImpl=async()=>({ok:true,json:async()=>({StopLocation:[{id:'internal-123',name:'GÖTEBORG'}]})});
 assert.deepEqual(await lookupResRobotStops('Göteborg',{apiKey:'test',fetchImpl}),[]);
});
test('malformed public stop identifiers fail closed before trip planning',async()=>{
 const entries=[
  {id:'internal',extId:'A=740098001@',name:'Jordbro'},
  {id:'internal',extId:'740098001 ',name:'Jordbro'},
  {id:'internal',extId:'74009800',name:'Jordbro'},
  {id:'internal',extId:740098001,name:'Jordbro'},
  {id:'internal',name:'Jordbro'},
  {id:'internal',extId:'740098001',name:'  '},
  {id:'internal',extId:'740098002',name:'Stockholm City'}
 ];
 const fetchImpl=async()=>({ok:true,json:async()=>({StopLocation:entries})});
 assert.deepEqual(await lookupResRobotStops('Jordbro',{apiKey:'test',fetchImpl}),[{id:'740098002',name:'Stockholm City'}]);
});
test('HTTP 200 service errors fail closed instead of inventing a trip',async()=>{
 const fetchImpl=async()=>({ok:true,json:async()=>({errorCode:'SVC_NO_RESULT'})});
 assert.deepEqual(await planResRobotTrip('a','b',{apiKey:'test',fetchImpl}),[]);
});

test('single trip and single leg objects normalize without inventing realtime',()=>{
 const result=normalizeResRobotTrips({Trip:{LegList:{Leg:{Origin:{name:'Tyresö Centrum',date:'2026-11-22',time:'12:00:00'},Destination:{name:'Göteborg Centralstation',date:'2026-11-22',time:'16:00:00'}}}}});
 assert.equal(result.length,1);
 assert.equal(result[0].legs.length,1);
 assert.equal(result[0].verified,false);
});
test('malformed single leg object fails closed',()=>{
 assert.deepEqual(normalizeResRobotTrips({Trip:{LegList:{Leg:{Origin:{name:'A'}}}}}),[]);
});

test('national ranking rejects nonexistent Stockholm spring DST times',()=>{
 const leg={from:'A',to:'B',departure:'2026-03-29T02:30:00',arrival:'2026-03-29T04:00:00'};
 assert.deepEqual(rankResRobotTrips([{legs:[leg]}]),[]);
});
test('national ranking rejects ambiguous Stockholm autumn DST times',()=>{
 const leg={from:'A',to:'B',departure:'2026-10-25T02:30:00',arrival:'2026-10-25T03:30:00'};
 assert.deepEqual(rankResRobotTrips([{legs:[leg]}]),[]);
});
test('national ranking accepts unambiguous winter and summer schedules',()=>{
 const winter={legs:[{from:'A',to:'B',departure:'2026-11-23T07:00:00',arrival:'2026-11-23T10:20:00'}]};
 const summer={legs:[{from:'A',to:'B',departure:'2026-07-23T07:00:00',arrival:'2026-07-23T10:20:00'}]};
 assert.equal(rankResRobotTrips([winter]).length,1);
 assert.equal(rankResRobotTrips([summer]).length,1);
});

test('Spanish arrive-by deadline for Maria is parsed without guessing a train',()=>{
 const q='Mañana, lunes 23 de noviembre de 2026, necesito viajar desde Jordbro hasta T-Centralen. Tengo que llegar a más tardar a las 10:30 de la mañana.';
 assert.deepEqual(parseSpanishArrivalDeadline(q),{date:'2026-11-23',time:'10:30',cutoff:'2026-11-23T10:30',explicitYear:true});
 assert.equal(parseSpanishArrivalDeadline('¿Cuándo sale el próximo tren?'),null);
 assert.deepEqual(parseSpanishArrivalDeadline('llegar a más tardar a las 10:30 el 31 de febrero de 2026'),{invalid:true});
});

test('ResRobot municipality-qualified station labels resolve only unique public stop IDs',()=>{
 const stops=[
  {id:'740000001',name:'Jordbro station (Haninge kn)'},
  {id:'740000002',name:'Stockholm City station (Stockholm kn)'}
 ];
 assert.deepEqual(chooseResRobotStop(stops,'Jordbro'),stops[0]);
 assert.deepEqual(chooseResRobotStop(stops,'Stockholm City'),stops[1]);
 assert.equal(chooseResRobotStop(stops,'Stockholm'),null);
 assert.equal(chooseResRobotStop([{id:'740000001',name:'Jordbro station (Haninge)'},{id:'740000003',name:'Jordbro station (Stockholm)'}],'Jordbro'),null);
 assert.deepEqual(chooseResRobotStop([{id:'740000001',name:'Jordbro'},{id:'740000001',name:'Jordbro station (Haninge)'}],'Jordbro'),{id:'740000001',name:'Jordbro'});
});
test('Jordbro to Stockholm City ResRobot lookup uses unique station IDs and arrival deadline',async()=>{
 const calls=[];
 const fetchImpl=async url=>{
  const u=new URL(url);calls.push(u);
  if(u.pathname.endsWith('/location.name')){
   const input=u.searchParams.get('input');
   return {ok:true,json:async()=>({StopLocation:[{extId:input==='Jordbro'?'740000001':'740000002',name:input+' station ('+(input==='Jordbro'?'Haninge':'Stockholm')+' kn)'}]})};
  }
  return {ok:true,json:async()=>({Trip:[{LegList:{Leg:[{Origin:{name:'Jordbro',date:'2026-11-23',time:'09:40:00'},Destination:{name:'Stockholm City',date:'2026-11-23',time:'10:15:00'}}]}}]})};
 };
 const result=await planNationalSwedenJourney('Jordbro','Stockholm City',{apiKey:'test',fetchImpl,arriveBy:{date:'2026-11-23',time:'10:30',cutoff:'2026-11-23T10:30'}});
 assert.equal(result.status,'schedule_available');
 assert.equal(result.trips.length,1);
 assert.equal(calls.length,3);
 assert.equal(calls[2].searchParams.get('originId'),'740000001');
 assert.equal(calls[2].searchParams.get('destId'),'740000002');
 assert.equal(calls[2].searchParams.get('searchForArrival'),'1');
});

test('arrive-by results prioritize the latest feasible departure and exclude late arrivals',async()=>{
 const fetchImpl=async url=>{
  const u=new URL(url);
  if(u.pathname.endsWith('/location.name')){
   const name=u.searchParams.get('input');
   return {ok:true,json:async()=>({StopLocation:[{extId:name==='Jordbro'?'740000001':'740000002',name}]})};
  }
  const trip=(departure,arrival)=>({LegList:{Leg:[{Origin:{name:'Jordbro',date:'2026-11-23',time:departure},Destination:{name:'Stockholm City',date:'2026-11-23',time:arrival}}]}});
  return {ok:true,json:async()=>({Trip:[trip('08:54:00','09:24:00'),trip('09:24:00','09:54:00'),trip('09:09:00','09:39:00'),trip('10:14:00','10:44:00')]})};
 };
 const result=await planNationalSwedenJourney('Jordbro','Stockholm City',{apiKey:'test',fetchImpl,arriveBy:{date:'2026-11-23',time:'10:30',cutoff:'2026-11-23T10:30'}});
 assert.equal(result.status,'schedule_available');
 assert.deepEqual(result.trips.map(trip=>trip.departure.slice(11,16)),['09:24','09:09','08:54']);
 assert.equal(result.trips.every(trip=>trip.arrival<='2026-11-23T10:30'),true);
});

test('Swedish Tyresö bus question parses date before arrival deadline',()=>{
 const q='Vilken buss ska jag ta från Tyresö centrum till Gullmarsplan måndag den 23 november 2026 om jag vill vara framme senast kl. 10.00?';
 assert.deepEqual(parseSwedishArrivalDeadline(q),{date:'2026-11-23',time:'10:00',cutoff:'2026-11-23T10:00',explicitYear:true});
 assert.deepEqual(parseSwedishArrivalDeadline('Jag vill vara framme senast kl. 10.00 den 23 november 2026'),{date:'2026-11-23',time:'10:00',cutoff:'2026-11-23T10:00',explicitYear:true});
});


test('fjärrtågsfrågor expanderar Stockholm Central och Göteborg C före hållplatssökningen',async()=>{
 const lookups=[];
 await planNationalSwedenJourney('Stockholm Central','Göteborg C',{apiKey:'test',fetchImpl:async url=>{
  const name=new URL(url).searchParams.get('input');
  lookups.push(name);
  return {ok:true,json:async()=>({StopLocation:[]})};
 }});
 assert.deepEqual(lookups,['Stockholm Centralstation','Göteborg Centralstation']);
});

test('Swedish arrival deadline uses the Stockholm date after local midnight',()=>{
 const now=new Date('2026-11-29T23:15:00Z');
 assert.deepEqual(parseSwedishArrivalDeadline('vara framme senast kl. 9.30 i dag',{now}),{
  date:'2026-11-30',time:'09:30',cutoff:'2026-11-30T09:30',explicitYear:false,today:true
 });
});
