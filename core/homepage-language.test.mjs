import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
test("homepage retains all thirteen language choices and descriptive labels",()=>{
 const expected=[
  ['en','English'],['es','Español'],['sv','Svenska'],['hi','हिन्दी (Hindi)'],
  ['zh-CN','简体中文 (Chinese)'],['ru','Русский (Russian)'],['ar','العربية (Arabic)'],['el','Ελληνικά (Greek)'],['tr','Türkçe (Turkish)'],['fa','فارسی (Persian)'],['fr','Français (French)'],['pt-BR','Português (Brasil)'],['it','Italiano (Italian)']
 ];
 const options=[...html.matchAll(/<option value="([^"]+)">([^<]+)<\/option>/g)].map(m=>[m[1],m[2]]);
 assert.deepEqual(options,expected);
});
test("English is default for first-time visitors and explicit language persists across VUEs",()=>{
 assert.match(html,/<html lang="en">/);
 assert.match(html,/let initialLanguage="en"/);
 assert.match(html,/sessionStorage\.getItem\(VUE_LANGUAGE_KEY\)/);
 assert.match(html,/supportedLanguages\.has\(saved\)/);
 assert.match(html,/setLanguage\(initialLanguage\)/);
 
 assert.doesNotMatch(html,/sessionStorage\.getItem\("vueapps-language-v2"\)/);
 assert.doesNotMatch(html,/sessionStorage\.setItem\("vueapps-language-v2"/);
 assert.match(html,/document\.documentElement\.dir=languageDirection\(lang\)/);
});
test("homepage hero and navigation retain brand and product promises",()=>{
 assert.match(html,/VUEAPPS\.se/);
 assert.match(html,/THE PORTAL TO KNOWLEDGE/);
 assert.match(html,/href="\.\/\?vue=anyvue#vue-router"/);
 assert.match(html,/href="\.\/\?vue=anivue#vue-router"/);
});

test("FOODVUE and other standalone tools use the same explicit portal language",()=>{
 const tools=readFileSync(new URL("../apps/tools.js",import.meta.url),"utf8");
 assert.match(tools,/sessionStorage\.getItem\('vue-language'\)/);
 assert.doesNotMatch(tools,/sessionStorage\.getItem\(storageKey\+'-language'\)/);
 assert.doesNotMatch(tools,/sessionStorage\.setItem\(storageKey\+'-language'/);
});

test("all standalone specialist interfaces share one explicit language key",()=>{
 const files=['antiqvue','musicgearvue','vinylvue','possessions','vue-backlog','medivue','tools'];
 for(const file of files){const code=readFileSync(new URL('../apps/'+file+'.js',import.meta.url),'utf8');
  assert.match(code,/sessionStorage\.getItem\('vue-language'\)/,file);
  assert.match(code,/sessionStorage\.setItem\('vue-language',language\)/,file);
 }
 const help=readFileSync(new URL('../apps/anyvue-help.js',import.meta.url),'utf8');
 assert.match(help,/sessionStorage\.getItem\('vue-language'\)/);
});

test("newly added languages keep specialist navigation inside localized VUECORE",()=>{
 assert.match(html,/extendedOnlyLanguages=new Set\(\["el","tr","fa","fr","pt-BR"\]\)/);
 assert.match(html,/specialistPageDomains\.has\(domain\)/);
 assert.match(html,/location\.assign\("\.\/\?vue="\+encodeURIComponent\(domain\)\+"#vue-router"\)/);
 assert.match(html,/if\(!extendedOnlyLanguages\.has\(language\)\)return/);
});
test("ANYVUE preview keeps its heading before the follow-up widget",()=>{
 const page=readFileSync(new URL("../anyvue.html",import.meta.url),"utf8");
 assert.match(page,/<section class="hero">[\s\S]*?<h1>ANY-VUE<\/h1>[\s\S]*?<\/section>/);
});

test("all linked standalone VUE pages are covered by extended-language routing",()=>{
 const match=html.match(/specialistPageDomains=new Set\(\[([^\]]+)\]\)/);
 assert.ok(match);
 const covered=new Set([...match[1].matchAll(/"([^"]+)"/g)].map(m=>m[1]));
 const linked=[...html.matchAll(/href="\.\/([a-z]+vue)\.html"/g)].map(m=>m[1]);
 for(const domain of linked)assert.ok(covered.has(domain),'Missing extended-language navigation for '+domain);
});

test("automatic language events cannot override a valid explicit user selection",()=>{
 assert.match(html,/const automatic=event\.detail\?\.automatic===true/);
 assert.match(html,/if\(automatic\)\{try\{const explicit=sessionStorage\.getItem\(VUE_LANGUAGE_KEY\);if\(supportedLanguages\.has\(explicit\)\)\{picker\.value=explicit;return\}/);
 assert.match(html,/sessionStorage\.setItem\(VUE_LANGUAGE_KEY,picker\.value\)/);
});

test("COMMUTE-VUE portal description and action are localized in all eleven languages",()=>{
 const languages=['en','sv','es','fr','el','tr','fa','hi','zh-CN','ru','ar'];
 const block=html.slice(html.indexOf('const commutePortalTranslations='),html.indexOf('function setLanguage('));
 assert.ok(block.includes('const commutePortalTranslations='));
 for(const lang of languages){
  const key=lang==='zh-CN'?"'zh-CN'":lang;
  assert.match(block,new RegExp("(?:^|\\n) "+key.replace('-','\\-')+":\\{description:"));
 }
 assert.match(html,/commuteCard\.querySelector\('p'\)\.textContent=commute\.description/);
 assert.match(html,/commuteCard\.querySelector\('a'\)\.textContent=commute\.ask/);
 assert.match(html,/localizedVueName\('commutvue',lang\)/);
 assert.match(html,/vueBrandName\('commutvue'\)/);
});
