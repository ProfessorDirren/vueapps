import {loadSunoPilot,sunoTrackLink} from '../core/suno-pilot.js';

// Labels follow the actual VUECORE selection, never an English audio fallback.
const COPY={
 en:['🎸 Music on Suno','Listen to the selected language on Suno ↗','No song is available in this language yet.'],
 sv:['🎸 Musik på Suno','Lyssna på valt språk på Suno ↗','Ingen låt finns på det här språket ännu.'],
 es:['🎸 Música en Suno','Escuchar en el idioma seleccionado en Suno ↗','Todavía no hay una canción en este idioma.'],
 fr:['🎸 Musique sur Suno','Écouter dans la langue choisie sur Suno ↗','Aucune chanson disponible dans cette langue pour le moment.'],
 it:['🎸 Musica su Suno','Ascolta nella lingua selezionata su Suno ↗','Non è ancora disponibile una canzone in questa lingua.'],
 'pt-BR':['🎸 Música no Suno','Ouvir no idioma selecionado no Suno ↗','Ainda não há uma música neste idioma.'],
 hi:['🎸 Suno पर संगीत','चुनी हुई भाषा में Suno पर सुनें ↗','इस भाषा में अभी कोई गीत उपलब्ध नहीं है।'],
 'zh-CN':['🎸 Suno 音乐','在 Suno 上收听所选语言的歌曲 ↗','此语言暂无歌曲。'],
 ru:['🎸 Музыка на Suno','Слушать на выбранном языке на Suno ↗','На этом языке пока нет песни.'],
 ar:['🎸 موسيقى على Suno','استمع باللغة المختارة على Suno ↗','لا تتوفر أغنية بهذه اللغة بعد.'],
 el:['🎸 Μουσική στο Suno','Ακούστε στην επιλεγμένη γλώσσα στο Suno ↗','Δεν υπάρχει ακόμη τραγούδι σε αυτήν τη γλώσσα.'],
 tr:['🎸 Suno’da müzik','Suno’da seçilen dilde dinle ↗','Bu dilde henüz şarkı yok.'],
 fa:['🎸 موسیقی در Suno','به زبان انتخاب‌شده در Suno گوش دهید ↗','هنوز آهنگی به این زبان موجود نیست.']
};
export function mountSunoPilot({after,documentRef=document,windowRef=window}={}){
 let storage;try{storage=windowRef.sessionStorage}catch{}
 const tracks=loadSunoPilot({hash:windowRef.location.hash,storage,replaceHash:()=>windowRef.history.replaceState(windowRef.history.state,'',windowRef.location.pathname+windowRef.location.search+(windowRef.location.pathname.endsWith('vinylvue.html')?'':'#vue-router'))});
 // Keep the pilot invisible outside a configured session or cleared catalog.
 if(!after||!Object.keys(tracks).length)return ()=>{};
 const details=documentRef.createElement('details');
 details.id='vue-suno-music';details.hidden=true;details.open=false;
 details.style.cssText='margin:12px 0;padding:12px;border:1px solid #3b777c;border-radius:10px;text-align:start';
 const summary=documentRef.createElement('summary');summary.style.cursor='pointer';
 const link=documentRef.createElement('a');link.target='_blank';link.rel='noopener noreferrer';link.style.cssText='display:inline-block;margin-top:8px;color:#70d6bb';
 const status=documentRef.createElement('p');status.setAttribute('role','status');
 details.append(summary,link,status);after.after(details);
 return ({active,language})=>{
  details.hidden=!active;
  if(!active)details.open=false;
  const labels=COPY[language]||COPY.en;
  summary.textContent=labels[0];link.textContent=labels[1];status.textContent=labels[2];
  const url=sunoTrackLink(language,tracks);
  link.hidden=!url;link.style.display=url?'inline-block':'none';status.hidden=Boolean(url);
  if(url)link.href=url;else link.removeAttribute('href');
 };
}
