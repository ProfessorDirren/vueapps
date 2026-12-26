import test from 'node:test';
import assert from 'node:assert/strict';
import {isTyresoBusDelayBoard,tyresoBusBoardIntent,classifyTyresoBusBoard,tyresoBusDelayAnswer} from './commutevue-tyreso-bus-board.js';
import {POST} from '../api/vue-router.js';
const now=Date.parse('2026-12-25T10:00:00Z');
const site={id:1234,name:'Tyresö centrum',stop_areas:[88]};
const row={line:{designation:'873',transport_mode:'BUS'},stop_area:{id:88,name:'Tyresö centrum'},destination:'Gullmarsplan',scheduled:'2026-12-25T11:10:00',expected:'2026-12-25T11:17:00',state:'EXPECTED',journey:{id:1,prediction_state:'NORMAL'}};
const mockFetch=async url=>Response.json(url.includes('/sites?')?[site]:{departures:[row]});

test('SWAT shorthand is a Tyresö bus departure board, not a journey or future request',()=>{
 for(const q of ['försenade bussar från tyresö','Försenade bussar från Tyresö centrum just nu?','Är bussarna från Tyresö försenade?'])assert.ok(isTyresoBusDelayBoard(q),q);
 for(const q of ['försenade bussar från Tyresö till Gullmarsplan','försenade bussar från Tyresö imorgon','försenade tåg från Tyresö','sjuk hund','försenade bussar från Handen'])assert.equal(isTyresoBusDelayBoard(q),false,q);
});
test('only scoped SL bus forecasts and explicit cancellations are published; stale and mismatched rows rejected',()=>{
 const rows=classifyTyresoBusBoard({departures:[row,{...row,journey:{id:2,prediction_state:'NORMAL'},state:'CANCELLED',expected:null,scheduled:'2026-12-25T11:20:00'},
  {...row,journey:{id:3,prediction_state:'UNKNOWN'}},{...row,journey:{id:4,prediction_state:'NORMAL'},expected:row.scheduled},{...row,stop_area:{id:99,name:'Tyresö centrum'}},{...row,stop_area:{id:88,name:'Different stop'}},
  {...row,line:{designation:'43',transport_mode:'TRAIN'}},{...row,scheduled:'2026-12-25T09:10:00',expected:'2026-12-25T09:17:00'},{...row,scheduled:'2026-12-25T12:30:00',expected:'2026-12-25T12:37:00'}]},{site,now});
 assert.equal(rows.length,4);assert.equal(rows.filter(x=>x.delayMinutes===7).length,1);assert.equal(rows.filter(x=>x.cancelled).length,1);assert.equal(rows.filter(x=>x.delayMinutes===null).length,3);
});
test('exact SWAT API sequence returns Tyresö centre delayed buses instead of asking for a destination',async t=>{
 t.mock.timers.enable({apis:['Date'],now:new Date(now)});
 t.mock.method(globalThis,'fetch',mockFetch);
 const response=await POST(new Request('https://localhost/api/vue-router',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:'försenade bussar från tyresö',language:'sv',previous:'anivue',history:[{question:'sjuk hund',answer:'Beskriv symtomen.'}]})}));
 const data=await response.json();assert.equal(response.status,200);assert.equal(data.domain,'commutvue');assert.equal(data.clarify,false);assert.equal(data.verified,true);
 assert.match(data.answer,/Tyresö centrum/);assert.match(data.answer,/Buss 873 mot Gullmarsplan/);assert.match(data.answer,/\+7 min/);assert.doesNotMatch(data.answer,/Vilken station|hund/);assert.equal(data.updated_at,null);
});
test('unknown rather than no delays on empty unavailable or ambiguous SL board',async()=>{
 for(const fetcher of [async()=>Response.json({}, {status:429}),async url=>Response.json(url.includes('/sites?')?[site,{...site,id:22}]:{departures:[row]})]){
  const r=await tyresoBusDelayAnswer({fetcher,now});assert.equal(r.verified,false);assert.match(r.answer,/Förseningsstatus är okänd/);assert.deepEqual(r.departures,[]);
 }
 const r=await tyresoBusDelayAnswer({fetcher:async url=>Response.json(url.includes('/sites?')?[site]:{departures:[{...row,expected:row.scheduled}]}),now});
 assert.equal(r.verified,false);assert.match(r.answer,/Ingen försening eller inställelse kunde bekräftas/);assert.equal(r.departures[0].delayMinutes,null);
});

test('Trafiklab fallback requires a fresh board, exact BUS platform and realtime flag; no key exposure',async t=>{
 const oldFlag=process.env.COMMUTVUE_SWEDEN_LIVE_ENABLED;process.env.COMMUTVUE_SWEDEN_LIVE_ENABLED='true';
 t.after(()=>{if(oldFlag===undefined)delete process.env.COMMUTVUE_SWEDEN_LIVE_ENABLED;else process.env.COMMUTVUE_SWEDEN_LIVE_ENABLED=oldFlag;});
 const rt={route:{designation:'873',direction:'Gullmarsplan',transport_mode:'BUS'},stop:{id:'tyreso-bus'},trip:{trip_id:'trip'},scheduled:'2026-12-25T11:10:00',realtime:'2026-12-25T11:17:00',is_realtime:true};
 const board={timestamp:'2026-12-25T10:59:30',stops:[{name:'Tyresö centrum',id:'tyreso-bus',transport_modes:['BUS']}],departures:[rt,{...rt,trip:{trip_id:'schedule'},is_realtime:false},{...rt,stop:{id:'other'}}]};
 const fetcher=async url=>url.includes('transport.integration.sl.se')?Response.json({}, {status:429}):Response.json(board);
 const result=await tyresoBusDelayAnswer({fetcher,now,apiKey:'fixture-secret'});
 assert.equal(result.verified,true);assert.match(result.answer,/\+7 min/);assert.match(result.answer,/Källa: Trafiklab/);assert.equal(result.departures.length,1);assert.doesNotMatch(JSON.stringify(result),/fixture-secret/);
 board.timestamp='2026-12-25T10:40:00';
 const stale=await tyresoBusDelayAnswer({fetcher,now,apiKey:'fixture-secret'});assert.equal(stale.verified,false);assert.equal(stale.evidence_status,'live_unavailable');
});

test('natural Swedish disruption questions stay scoped to the Tyresö bus board',()=>{
 for(const q of ['Vilka bussar från Tyresö centrum är inställda just nu?','Inställda bussar från Tyresö','Finns det några inställda bussar vid Tyresö centrum?','Är bussarna från Tyresö inställda?'])assert.equal(tyresoBusBoardIntent(q),'cancellations',q);
 for(const q of ['Vilka bussar från Tyresö centrum är försenade eller inställda just nu?','Vilka bussar från Tyresö är försenade?','Visa försenade och inställda bussar från Tyresö centrum'])assert.equal(tyresoBusBoardIntent(q),'disruptions',q);
 for(const q of ['Vilka bussar från Tyresö till Gullmarsplan är inställda?','Inställda bussar från Tyresö imorgon','Inställda bussar från Tyresö strand','Inställda tåg från Tyresö'])assert.equal(tyresoBusBoardIntent(q),null,q);
});
test('production reproduction: cancellation question routes to the board and distinguishes delays from cancellations',async t=>{
 t.mock.timers.enable({apis:['Date'],now:new Date(now)});
 const cancelled={...row,journey:{id:2,prediction_state:'NORMAL'},state:'CANCELLED',expected:null,scheduled:'2026-12-25T11:20:00'};
 t.mock.method(globalThis,'fetch',async url=>Response.json(url.includes('/sites?')?[site]:{departures:[row,cancelled]}));
 for(const question of ['Vilka bussar från Tyresö centrum är inställda just nu?','Finns det några inställda bussar vid Tyresö centrum?']){
 const response=await POST(new Request('https://localhost/api/vue-router',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question,language:'en',auto_language:true,previous:'vinylvue'})}));
 const data=await response.json();assert.equal(response.status,200);assert.equal(data.domain,'commutvue');assert.equal(data.clarify,false);assert.equal(data.verified,true);
 assert.match(data.answer,/Inställda bussar enligt SL Transport/);assert.match(data.answer,/INSTÄLLD/);assert.doesNotMatch(data.answer,/Vilken station|\+7 min/);assert.equal(data.departures.length,1);assert.equal(data.departures[0].cancelled,true);
 }
});
test('cancellation-only requests never equate a delay or unavailable board with confirmed cancellation',async()=>{
 const result=await tyresoBusDelayAnswer({fetcher:mockFetch,now,intent:'cancellations'});
 assert.equal(result.verified,false);assert.match(result.answer,/Ingen inställelse kunde bekräftas/);assert.doesNotMatch(result.answer,/\+7 min/);assert.equal(result.departures[0].cancelled,false);
 const missing=await tyresoBusDelayAnswer({fetcher:async()=>Response.json({}, {status:429}),now,intent:'cancellations',apiKey:''});
 assert.match(missing.answer,/Inställelsestatus är okänd/);assert.equal(missing.verified,false);
});
