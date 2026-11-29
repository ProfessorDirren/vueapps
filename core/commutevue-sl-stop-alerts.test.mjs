import test from 'node:test';
import assert from 'node:assert/strict';
import {loadSlStopAlerts} from './commutevue-sl-stop-alerts.js';

test('uses exact structured bus stop scope and active dates for SL alerts',async()=>{
 const message={deviation_case_id:1,modified:'2026-11-28T09:00:00Z',
  publish:{from:'2026-11-28T09:00:00Z',upto:'2026-11-28T16:00:00Z'},
  scope:{stop_areas:[{id:1,name:'Nacka strand',type:'BUSTERM'}],lines:[{designation:'443',transport_mode:'BUS'}]},
  message_variants:[{language:'sv',header:'Indragen hållplats'}]};
 const load=(messages,from,now='2026-11-28T10:00:00Z')=>loadSlStopAlerts({from,to:'Slussen',now:Date.parse(now),
  fetcher:async()=>Response.json(messages)});
 assert.deepEqual((await load([message],'Nacka strand')).alerts[0].affectedLines,['443']);
 await assert.rejects(load([message],'Nacka'));
 await assert.rejects(load([message],'Nacka strand','2026-11-28T16:00:00Z'));
 const duplicate={...message,scope:{...message.scope,stop_areas:[{id:2,name:'Nacka strand',type:'BUSTERM'}]}};
 await assert.rejects(load([message,duplicate],'Nacka strand'));
});

test('matches ferry cancellation rows in the requested direction',async()=>{
 const message={deviation_case_id:2,modified:'2026-11-29T08:00:00Z',
  publish:{from:'2026-11-29T08:00:00Z',upto:'2026-11-29T20:00:00Z'},
  scope:{lines:[{designation:'14',transport_mode:'SHIP'}]},
  message_variants:[{language:'sv',header:'Inställda avgångar',details:'Följande avgångar är inställda:\nAvgången 19:27 från Möjaström mot Sollenkroka\nAvgången 20:05 från Sollenkroka mot Möjaström'}]};
 const load=(from,to)=>loadSlStopAlerts({from,to,mode:'BOAT',now:Date.parse('2026-11-29T10:00:00Z'),fetcher:async()=>Response.json([message])});
 const forward=(await load('Möjaström','Sollenkroka')).alerts[0];
 assert.equal(forward.type,'cancellation');
 assert.match(forward.description,/19:27/);
 assert.doesNotMatch(forward.description,/20:05/);
 assert.match((await load('Sollenkroka','Möjaström')).alerts[0].description,/20:05/);
 await assert.rejects(load('Möjaström','Slussen'));
});

test('shows a bus cancellation from a line-scoped notice for the exact direction',async()=>{
 const message={deviation_case_id:3,modified:'2026-11-29T11:00:00Z',
  publish:{from:'2026-11-29T11:00:00Z',upto:'2026-11-29T14:00:00Z'},
  scope:{lines:[{designation:'67',transport_mode:'BUS'}]},
  message_variants:[{language:'sv',header:'Inställd avgång',details:'Inställd avgång för buss linje 67 mellan Skansen kl 14:06 och Odenplan pga personalbrist.'}]};
 const load=(from,to)=>loadSlStopAlerts({from,to,now:Date.parse('2026-11-29T12:00:00Z'),fetcher:async()=>Response.json([message])});
 assert.equal((await load('Skansen','Odenplan')).alerts[0].type,'cancellation');
 await assert.rejects(load('Odenplan','Skansen'));
});
