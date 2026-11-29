import {formatDisruptionAlert} from './commutvue-disruptions.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeDisruptions,queryDisruptions} from './commutvue-disruptions.js';
test('global disruption adapter accepts verified regional alert evidence',async()=>{
 const result=await queryDisruptions({provider:'paris',from:'A',to:'B',adapter:async()=>({sourceUrl:'https://example.org/alerts',updatedAt:'2026-11-11T18:00:00Z',alerts:[{id:'x',title:'Service interruption',type:'suspension',status:'active',affectedLines:['RER A']}]})});
 assert.equal(result.status,'verified');
 assert.equal(result.alerts[0].type,'suspension');
});
test('no adapter means unknown, never clear traffic',async()=>{
 assert.equal((await queryDisruptions({provider:'stockholm'})).status,'unknown');
});
test('provider errors fail closed without leaking secrets',async()=>{
 const result=await queryDisruptions({provider:'santiago',adapter:async()=>{throw Error('secret token')}});
 assert.deepEqual(result,{status:'unavailable',provider:'santiago',alerts:[]});
});
test('rejects unverified alerts and insecure evidence URLs',()=>{
 assert.throws(()=>normalizeDisruptions({provider:'paris',sourceUrl:'http://example.org',updatedAt:'2026-11-11T18:00:00Z',alerts:[]}));
 assert.throws(()=>normalizeDisruptions({provider:'paris',sourceUrl:'https://example.org',updatedAt:'2026-11-11T18:00:00Z',alerts:[{id:'x',title:'A',type:'invented',status:'active',affectedLines:[]}]}));
});

test('Portuguese relocation text preserves lines, stop letters and locations',()=>{
 const alert={title:'Nytt hållplatsläge',description:'Linje 873, 875 och 890 från hållplatsläge H flyttas till Bollmoravägen södra. Se anslag.'};
 assert.match(formatDisruptionAlert(alert,'pt-BR'),/Linhas 873, 875 e 890 do ponto H.*Bollmoravägen södra/);
 assert.match(formatDisruptionAlert({...alert,description:'Linje 816, 819, 821 och 823 Avgår från läge C, som flyttas till utanför Pressbyrån i Tyresö Centrum.'},'pt-BR'),/816, 819, 821 e 823.*ponto C.*Pressbyrån i Tyresö Centrum/);
 assert.match(formatDisruptionAlert({...alert,description:'Gäller till på fredag.'},'pt-BR'),/Mensagem original: Gäller till på fredag/);
});

test('Portuguese bus cancellation text preserves departure details and reason',()=>{
 const alert={title:'Inställd avgång',description:'Inställd avgång för buss linje 67 mellan Skansen kl 14:06 och Odenplan pga personalbrist.'};
 assert.equal(formatDisruptionAlert(alert,'pt-BR'),'⚠ Partida cancelada — Partida da linha de ônibus 67 de Skansen às 14:06 para Odenplan cancelada por falta de pessoal.');
 assert.match(formatDisruptionAlert({...alert,description:'Bussen är inställd resten av kvällen.'},'pt-BR'),/Mensagem original: Bussen är inställd resten av kvällen/);
});
