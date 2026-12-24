// A language-indexed, link-only catalog. Publish only tracks cleared for the
// intended use. No playback, generation, external request or API credentials.
export const SUNO_LOCALES=Object.freeze(['en','es','sv','hi','zh-CN','ru','ar','el','tr','fa','fr','pt-BR','it']);
export const PUBLISHED_SUNO_TRACKS=Object.freeze({});
export const SUNO_PILOT_KEY='vue-suno-pilot-v1';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function validateSunoTracks(value){
 const result={};
 if(!value||typeof value!=='object')return result;
 for(const locale of SUNO_LOCALES){
  if(Object.hasOwn(value,locale)&&typeof value[locale]==='string'&&uuid.test(value[locale]))result[locale]=value[locale].toLowerCase();
 }
 return result;
}
export function parseSunoPilotHash(hash){
 if(!hash.startsWith('#suno-pilot='))return null;
 const tracks={};
 for(const entry of hash.slice('#suno-pilot='.length).split(',')){
  const [locale,id,...rest]=entry.split(':');
  if(!rest.length&&SUNO_LOCALES.includes(locale)&&uuid.test(id||''))tracks[locale]=id;
 }
 const valid=validateSunoTracks(tracks);
 return Object.keys(valid).length?valid:null;
}
export function sunoTrackLink(locale,tracks){
 const id=validateSunoTracks(tracks)[locale];
 return id?`https://suno.com/song/${id}`:null;
}
export function loadSunoPilot({hash='',storage,replaceHash=()=>{}}={}){
 const supplied=parseSunoPilotHash(hash);
 let saved={};
 try{saved=validateSunoTracks(JSON.parse(storage?.getItem(SUNO_PILOT_KEY)||'{}'))}catch{}
 if(supplied){
  saved={...saved,...supplied};
  try{storage?.setItem(SUNO_PILOT_KEY,JSON.stringify(saved))}catch{}
  // Avoid leaving private demo song IDs in the address bar; they are session-only.
  try{replaceHash()}catch{}
 }
 return {...validateSunoTracks(PUBLISHED_SUNO_TRACKS),...saved};
}
