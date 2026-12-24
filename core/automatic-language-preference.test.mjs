import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {detectInputLanguage} from './language-detection.js';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const router=readFileSync(new URL('../apps/router.js',import.meta.url),'utf8');
test('automatic language is session-scoped, distinct from explicit manual preference',()=>{
 assert.match(router,/detail:\{automatic:true\}/);
 assert.match(html,/const automatic=event\.detail\?\.automatic===true/);
 assert.match(html,/if\(automatic\)\{try\{const explicit=sessionStorage\.getItem\(VUE_LANGUAGE_KEY\)/);
 assert.match(html,/sessionStorage\.setItem\(VUE_AUTO_LANGUAGE_KEY,picker\.value\)/);
 assert.match(html,/sessionStorage\.setItem\(VUE_LANGUAGE_KEY,picker\.value\)/);
 assert.match(html,/sessionStorage\.removeItem\(VUE_AUTO_LANGUAGE_KEY\)/);
});
test('keyboard layout cannot override explicit or text-detected language',()=>{
 assert.equal(detectInputLanguage('Min hund är sjuk och behöver hjälp'),'sv');
 assert.equal(detectInputLanguage('Mi perro está enfermo y necesito ayuda'),'es');
 assert.equal(detectInputLanguage('Testing testing'),null);
 assert.doesNotMatch(router,/navigator\.keyboard\.getLayoutMap|KeyboardLayoutMap|navigator\.language/);
});

test('explicit manual selection takes precedence over automatic detection for every VUE',()=>{
 assert.match(router,/function syncInputLanguage\(question\)\{try\{if\(sessionStorage\.getItem\('vue-language'\)\)return\}catch\{\}/);
 assert.match(router,/language:requestedLanguage,previous:active\?\.domain/);
 assert.match(html,/sessionStorage\.setItem\(VUE_LANGUAGE_KEY,picker\.value\)/);
});

test('router API requests auto-detect language only when no explicit manual preference exists',()=>{
 assert.match(router,/auto_language:!sessionStorage\.getItem\('vue-language'\)/);
});

 test('SWAT demo phrases auto-detect Swedish on a fresh page without overriding manual locale',async()=>{
 const {detectVueInputLanguage}=await import('./vuecore-language.js');
 for(const question of ['sjuk hund','försenade bussar från tyresö']){assert.equal(detectInputLanguage(question),'sv');assert.equal(detectVueInputLanguage(question,'en'),'sv');}
 assert.equal(detectInputLanguage('hund'),null);
 });
