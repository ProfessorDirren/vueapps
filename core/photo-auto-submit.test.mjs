import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const source=readFileSync(new URL('../apps/router.js',import.meta.url),'utf8');
test('photo analysis requires consent and explicit activation of the analyze button',()=>{
 assert.doesNotMatch(source,/\$\('vue-router-photo-public'\)\.addEventListener\('change'/);
 assert.match(source,/if\(photo&&!photoConsent\.checked\)\{[^}]*return;/);
 assert.match(source,/if\(!event\.repeat&&!photo\)void submit\(\)/);
 assert.match(source,/\$\('vue-router-send'\)\.onclick=[^}]*void submit\(\)/);
 assert.match(source,/body:JSON\.stringify\(\{question,\.\.\.\(photo\?\{image:photo,image_public:true\}/);
});
