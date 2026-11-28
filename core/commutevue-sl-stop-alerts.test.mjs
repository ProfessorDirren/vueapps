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
