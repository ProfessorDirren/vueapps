import test from 'node:test';
import assert from 'node:assert/strict';
import {SPECIALISTS,specialistGuide} from './specialists.js';
import {routeQuestion} from './router.js';
import {formatExposeResearch,exposeSearchOptions} from './exposevue.js';
import {preflightVue} from '../scripts/vue-release-check.mjs';
import {POST} from '../api/vue-router.js';
import {readFile} from 'node:fs/promises';

const citation='https://www.nih.gov/research';
const report={status:'completed',output:[{type:'web_search_call',status:'completed'},{type:'message',content:[{type:'output_text',text:'Research funding was disclosed.',annotations:[{type:'url_citation',url:citation,start_index:0,end_index:31}]}]}]};
const question='EXPOSE-VUE: Fact-check documented industry funding.';
test('EXPOSE-VUE inherits routing and localized public guides without intercepting unrelated questions',()=>{
 assert.deepEqual(preflightVue('exposevue',question),{ok:true,problems:[]});
 assert.match(SPECIALISTS.exposevue.method,/contrary evidence/);
 for(const language of ['en','sv','es','hi','zh-CN','ru','ar','fr','el','tr','fa','pt-BR','it'])assert.equal(specialistGuide('exposevue',language).questions.length,3,language);
 for(const q of ['EXPOSE-VUE: forskning','Professor Dirren: granska detta','Fact-check the funding','Vilka intressekonflikter finns?','Corrupción política','事实核查','Big Food och Big Pharma','Forskningsfusk'])assert.equal(routeQuestion(q,'medivue').domain,'exposevue',q);
 assert.equal(routeQuestion('När går nästa tåg?','exposevue').domain,'commutvue');
 assert.equal(routeQuestion('Vad betyder E330?','exposevue').domain,'foodvue');
 assert.equal(routeQuestion('Min hund är sjuk','exposevue').domain,'anivue');
});
test('research results contain only public tool-cited URLs and no independent verification claim',()=>{
 const result=formatExposeResearch(report,'en');
 assert.equal(result.verified,false);assert.equal(result.research_status,'sources_retrieved');
 assert.deepEqual(result.source_urls,[citation]);assert.match(result.answer,/\[1\]/);
 const untrusted=structuredClone(report);
 untrusted.output[1].content[0].text='Research funded. https://invented.example/claim';
 untrusted.output[1].content[0].annotations.push({type:'url_citation',url:'http://localhost/private',end_index:1});
 assert.doesNotMatch(formatExposeResearch(untrusted,'en').answer,/invented\.example|localhost/);
 const missing=structuredClone(report);missing.output[1].content[0].annotations=[];
 assert.equal(formatExposeResearch(missing,'sv').research_status,'sources_unavailable');
 assert.match(formatExposeResearch(missing,'sv').answer,/Inget påstående har styrkts/);
 assert.equal(formatExposeResearch({...report,output:report.output.slice(1)},'en').kind,'local_guidance');
 assert.equal(exposeSearchOptions().max_tool_calls,3);
});
test('portal includes dedicated link and card',async()=>{
 const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
 assert.match(html,/data-gd-vue="exposevue"/);assert.match(html,/id="app-exposevue"/);
});
test('router calls the shared budget and required web search, returns cited results',async()=>{
 const old=globalThis.fetch;
 const keys=['OPENAI_API_KEY','UPSTASH_REDIS_REST_URL','UPSTASH_REDIS_REST_TOKEN','ANTIQVUE_DAILY_MODEL_CALL_LIMIT'];
 const before=Object.fromEntries(keys.map(k=>[k,process.env[k]]));Object.assign(process.env,{OPENAI_API_KEY:'test',UPSTASH_REDIS_REST_URL:'https://redis.example',UPSTASH_REDIS_REST_TOKEN:'test',ANTIQVUE_DAILY_MODEL_CALL_LIMIT:'40'});
 let calls=0,budget=0;
 globalThis.fetch=async (url,options)=>{
  const b=JSON.parse(options.body);
  if(url==='https://redis.example'){if(String(b[3]).startsWith('antiqvue:global:')){budget++;return Response.json({result:1})}return Response.json({result:[]})}
  calls++;
  assert.equal(url,'https://api.openai.com/v1/responses');
  assert.equal(b.store,false);assert.equal(b.tool_choice,'required');assert.equal(b.tools[0].type,'web_search');assert.equal(b.max_tool_calls,3);
  assert.match(b.instructions,/Swedish/);assert.match(b.instructions,/contrary evidence/);
  return Response.json(report);
 };
 const request=q=>new Request('https://localhost/api/vue-router',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:q,language:'sv',previous:'exposevue'})});
 try{
  const r=await POST(request(question));assert.equal(r.status,200);const d=await r.json();assert.equal(d.domain,'exposevue');assert.equal(d.verified,false);assert.equal(d.research_status,'sources_retrieved');assert.deepEqual(d.source_urls,[citation]);assert.equal(calls,1);assert.equal(budget,1);
  const urgent=await POST(request('EXPOSE-VUE: Min hund kan inte andas'));assert.equal((await urgent.json()).emergency,true);assert.equal(calls,1);
 }finally{globalThis.fetch=old;for(const k of keys)if(before[k]===undefined)delete process.env[k];else process.env[k]=before[k]}
});
