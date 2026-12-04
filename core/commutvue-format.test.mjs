import test from 'node:test';
import assert from 'node:assert/strict';
import {formatVerifiedDepartures,verifiedDepartureStatus} from './commutvue-format.js';
const departures=[{line:'40',destination:'Central Station',scheduled:'2026-11-11T15:05:00Z',expected:'2026-11-11T15:09:00Z',delayMinutes:4},{line:'41',destination:'Airport',scheduled:'2026-11-11T15:20:00Z',expected:'2026-11-11T15:20:00Z',delayMinutes:0}];
test('verified departures show local clock times, lines and destinations, one per line',()=>{
 const output=formatVerifiedDepartures(departures,'sv');
 assert.match(output,/^Försening: 4 min · 16:09 · 40 · Central Station/m);
 assert.match(output,/^I tid · 16:20 · 41 · Airport/m);
 assert.equal(output.split('\n').length,2);
 assert.doesNotMatch(output,/Airport.*Försening/);
});
test('verified time follows Stockholm DST rather than server timezone',()=>{
 const summer=[{line:'A',destination:'Station',scheduled:'2026-07-01T10:00:00Z',expected:'2026-07-01T10:00:00Z',delayMinutes:0}];
 assert.match(formatVerifiedDepartures(summer,'en'),/^On time · 12:00/);
 assert.match(formatVerifiedDepartures(departures,'en'),/16:09/);
});
test('missing verified time fails closed',()=>{
 assert.throws(()=>formatVerifiedDepartures([{line:'A',destination:'B'}]),/timestamp/);
});

test('cancelled departure shows scheduled time and localized cancellation, not prediction or delay',()=>{
 const cancelled=[{line:'43',destination:'Bålsta',scheduled:'2026-11-11T15:05:00Z',expected:'2026-11-11T15:29:00Z',delayMinutes:24,cancelled:true}];
 const sv=formatVerifiedDepartures(cancelled,'sv');
 assert.match(sv,/^Inställd · 16:05 · 43 · Bålsta$/);
 assert.doesNotMatch(sv,/Försening|16:29/);
 assert.match(formatVerifiedDepartures(cancelled,'en'),/^Cancelled/);
});

test('regional predictions only report on time when the delay is verified',()=>{
 const departure={predictedDeparture:'2026-11-11T15:05:00Z'};
 assert.equal(verifiedDepartureStatus({...departure,delayMinutes:0},'sv'),'I tid');
 assert.equal(verifiedDepartureStatus({...departure,delayMinutes:null},'sv'),'');
 assert.equal(verifiedDepartureStatus({delayMinutes:0},'sv'),'');
});
