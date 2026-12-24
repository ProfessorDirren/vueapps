import test from 'node:test';
import assert from 'node:assert/strict';
import {parseSunoPilotHash,sunoTrackLink,loadSunoPilot,SUNO_PILOT_KEY,PUBLISHED_SUNO_TRACKS} from './suno-pilot.js';
import {mountSunoPilot} from '../apps/suno-pilot.js';
const en='11111111-2222-3333-4444-555555555555',sv='aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
test('Private pilot validates locale and UUID; no URLs, redirects or language fallback',()=>{
 const tracks=parseSunoPilotHash(`#suno-pilot=en:${en},sv:${sv},fr:https://evil.example,en:bad,xx:${sv}`);
 assert.deepEqual(tracks,{en,sv});
 assert.equal(sunoTrackLink('en',tracks),`https://suno.com/song/${en}`);
 assert.equal(sunoTrackLink('sv',tracks),`https://suno.com/song/${sv}`);
 assert.equal(sunoTrackLink('es',tracks),null);
 assert.equal(sunoTrackLink('en',{en:'javascript:alert(1)'}),null);
 assert.deepEqual(PUBLISHED_SUNO_TRACKS,{});
});
test('Pilot stores only valid per-language links in the browser session',()=>{
 const values=new Map(),storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
 let replaced=0;
 assert.deepEqual(loadSunoPilot({hash:'#vue-router',storage}),{});
 assert.deepEqual(loadSunoPilot({hash:`#suno-pilot=en:${en}`,storage,replaceHash:()=>replaced++}),{en});
 assert.equal(replaced,1);assert.equal(JSON.parse(values.get(SUNO_PILOT_KEY)).en,en);
 assert.deepEqual(loadSunoPilot({hash:`#suno-pilot=sv:${sv}`,storage}),{en,sv});
 assert.deepEqual(loadSunoPilot({hash:'#vue-router',storage}),{en,sv});
});
test('VINYL pilot is closed, no autoplay or iframe, hides missing language link and other domains',()=>{
 const element=tag=>({tag,style:{},children:[],append(...nodes){this.children.push(...nodes)},setAttribute(){},removeAttribute(key){delete this[key]}});
 const docs={createElement:element};let details;
 const after={after(node){details=node}};
 const win={location:{hash:`#suno-pilot=en:${en}`,pathname:'/',search:'?vue=vinylvue'},history:{replaceState(){}}};
 const render=mountSunoPilot({after,documentRef:docs,windowRef:win});
 assert.equal(details.tag,'details');assert.equal(details.open,false);assert.equal(details.hidden,true);
 render({active:true,language:'en'});assert.equal(details.hidden,false);assert.equal(details.open,false);
 const [summary,link,status]=details.children;
 assert.equal(link.href,`https://suno.com/song/${en}`);assert.equal(link.target,'_blank');assert.equal(status.hidden,true);
 details.open=true;render({active:true,language:'sv'});
 assert.equal(details.open,true);assert.equal(link.hidden,true);assert.equal(link.href,undefined);assert.equal(status.hidden,false);assert.match(summary.textContent,/Musik/);
 render({active:false,language:'sv'});assert.equal(details.hidden,true);
 assert.deepEqual(details.children.map(n=>n.tag),['summary','a','p']);
});
