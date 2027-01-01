import {isRegisteredSpecialist} from '../core/specialists.js';
import {specialistLabel} from './specialist-labels.js';
import {localizedVueName,vueBrandName} from '../core/vue-names.js';
const vueTitle=id=>id==='CORE-VUE'?id:localizedVueName(id,document.documentElement.lang)+' ('+vueBrandName(id)+')';
import {detectInputLanguage} from '../core/language-detection.js';
import {mountVuecoreVideoInput,VIDEO_LABELS,videoBlocksSubmission} from '../core/video-input.js';
import {VueMemory,obviousIdentifier} from '../core/memory.js';
import {routingFields} from '../core/router.js';
import {readFavorite,rememberFavorite,favoriteCommand} from '../core/favorites.js';
import {ROUTER_TEXT} from './router-content.js';
import {specialistExample} from './specialist-examples.js';
import {createAnswerSpeech} from './answer-speech.js';
import {mountSunoPilot} from './suno-pilot.js';
const answerSpeech=createAnswerSpeech();
const $=id=>document.getElementById(id),panel=$('vue-router'),input=$('vue-router-question');
const skivbackShortcut=document.createElement('p');
const skivbackLink=document.createElement('a');
skivbackLink.href='https://skivback.nu/';
skivbackLink.target='_blank';
skivbackLink.rel='noopener noreferrer';
skivbackLink.style.color='var(--gd-aqua, #70d6bb)';
skivbackShortcut.hidden=true;
skivbackShortcut.append(skivbackLink);
$('vue-router-hint').after(skivbackShortcut);
const renderSunoPilot=mountSunoPilot({after:skivbackShortcut});

let busy=false,active=null,photo=null,loadingPhoto=false;const memories=new Map();let storage=null;let favoritesStorage=null;try{favoritesStorage=localStorage}catch{}// Keep stored assessments available, but never reopen one on a fresh page load.
try{storage=sessionStorage}catch{}
const favorite=readFavorite(favoritesStorage).favorite;if(favorite&&active?.domain!==favorite){const m=new VueMemory({domain:favorite,storage});memories.set(favorite,m);active={domain:favorite,memory:m,caseId:null}}

// A specialist deep link selects a VUECORE domain without starting a separate UI.
const requestedSpecialist=new URLSearchParams(location.search).get('vue');
if(requestedSpecialist&&isRegisteredSpecialist(requestedSpecialist)){
 const m=memories.get(requestedSpecialist)||new VueMemory({domain:requestedSpecialist,storage});
 memories.set(requestedSpecialist,m);
 active={domain:requestedSpecialist,memory:m,caseId:null};
 window.addEventListener('load',()=>input?.focus({preventScroll:true}),{once:true});
}
const photoDropLabels={
 en:'Drop an image here',sv:'Släpp en bild här',es:'Suelta una imagen aquí',
 fr:'Déposez une image ici',it:'Trascina un’immagine qui','pt-BR':'Solte uma imagem aqui',
 hi:'यहाँ एक चित्र छोड़ें','zh-CN':'将一张图片拖到这里',ru:'Перетащите сюда изображение',
 ar:'أفلت صورة هنا',el:'Αποθέστε μια εικόνα εδώ',tr:'Bir görseli buraya bırakın',fa:'یک تصویر اینجا رها کنید'
};
const photoProgressLabels={
 en:'Analysing the photo…',sv:'Analyserar bilden…',es:'Analizando la foto…',
 fr:'Analyse de la photo…',it:'Analisi della foto…','pt-BR':'Analisando a foto…',
 hi:'फ़ोटो का विश्लेषण हो रहा है…','zh-CN':'正在分析照片…',ru:'Анализируем фото…',
 ar:'جارٍ تحليل الصورة…',el:'Ανάλυση φωτογραφίας…',tr:'Fotoğraf analiz ediliyor…',fa:'در حال تحلیل تصویر…'
};
const t=()=>ROUTER_TEXT[document.documentElement.lang]||ROUTER_TEXT.en;
const provenanceLabel={en:'AI assessment · Not independently verified',es:'Evaluación de IA · Sin verificación independiente',sv:'AI-bedömning · Inte oberoende verifierad',hi:'AI आकलन · स्वतंत्र रूप से सत्यापित नहीं', 'zh-CN':'AI 评估 · 未经独立核实',ru:'Оценка ИИ · Независимо не проверено',ar:'تقييم بالذكاء الاصطناعي · غير متحقق منه بشكل مستقل'};

const previousAnswerNotices={en:'Previous answer (original language; not translated)',es:'Respuesta anterior (idioma original; sin traducir)',sv:'Tidigare svar (originalspråk; inte översatt)',hi:'पिछला उत्तर (मूल भाषा; अनुवादित नहीं)','zh-CN':'先前的回答（原语言，未翻译）',ru:'Предыдущий ответ (язык оригинала; без перевода)',ar:'إجابة سابقة (باللغة الأصلية؛ لم تُترجم)'};
Object.assign(provenanceLabel,{
 fr:'Évaluation IA · Non vérifiée indépendamment',
 el:'Αξιολόγηση AI · Χωρίς ανεξάρτητη επαλήθευση',
 tr:'Yapay zekâ değerlendirmesi · Bağımsız doğrulanmadı',
 fa:'ارزیابی هوش مصنوعی · بدون تأیید مستقل'
});
Object.assign(previousAnswerNotices,{
 fr:'Réponse précédente (langue originale ; non traduite)',
 el:'Προηγούμενη απάντηση (αρχική γλώσσα, χωρίς μετάφραση)',
 tr:'Önceki yanıt (özgün dil; çevrilmedi)',
 fa:'پاسخ قبلی (زبان اصلی؛ ترجمه نشده)'
});
function updateAnswerLanguageNotices(){for(const article of $('vue-router-replies').querySelectorAll('article[data-answer-language]')){const lang=article.dataset.answerLanguage;let notice=article.querySelector('[data-original-language-notice]');if(lang===document.documentElement.lang){notice?.remove();continue}if(!notice){notice=document.createElement('p');notice.dataset.originalLanguageNotice='';notice.setAttribute('role','note');article.insertBefore(notice,article.firstChild)}notice.textContent=(previousAnswerNotices[document.documentElement.lang]||previousAnswerNotices.en)+(lang==='und'?'':' · '+lang.toUpperCase());}}
function render(){updateAnswerLanguageNotices();
 skivbackShortcut.hidden=active?.domain!=='vinylvue';
 renderSunoPilot({active:active?.domain==='vinylvue',language:document.documentElement.lang});
 skivbackLink.textContent=document.documentElement.lang==='sv'?'Öppna Skivback ↗':'Open Skivback ↗';
 $('vue-router-photo-drop').textContent=photoDropLabels[document.documentElement.lang]||photoDropLabels.en;for(const heading of $('vue-router-replies').querySelectorAll('strong[data-vue-domain]'))heading.textContent=vueTitle(heading.dataset.vueDomain);panel.querySelectorAll('[data-router]').forEach(el=>el.textContent=t()[Number(el.dataset.router)]);input.placeholder=photo?t()[24]:specialistExample(active?.domain,document.documentElement.lang,t()[2]);const send=$('vue-router-send');
send.textContent=t()[photo?20:0];
if(photo){
 const photoAction=$('vue-router-photo-action');
 if(send.parentElement!==photoAction)photoAction.append(send);
}else{
 const status=$('vue-router-status');
 if(send.nextElementSibling!==status)status.before(send);
}$('vue-router-specialist').textContent=active&&!photo?t()[7]+' · '+vueTitle(active.domain):'';$('vue-router-favorite').textContent=readFavorite(favoritesStorage).favorite?t()[13]+' · '+vueTitle(readFavorite(favoritesStorage).favorite):'';}
const replyTimestampLabels={
 en:['Question','Answer','Traffic data updated','Traffic data update time not supplied'],
 sv:['Fråga ställd','Svar mottaget','Trafikdata uppdaterad','Ingen uppdateringstid från trafikleverantören'],
 es:['Pregunta','Respuesta','Datos de tráfico actualizados','El proveedor no indicó la hora de actualización'],
 fr:['Question','Réponse','Données de trafic mises à jour','Heure de mise à jour non fournie'],
 hi:['प्रश्न','उत्तर','यातायात डेटा अपडेट','प्रदाता ने अपडेट समय नहीं दिया'],
 'zh-CN':['提问时间','回答时间','交通数据更新时间','服务商未提供更新时间'],
 ru:['Вопрос','Ответ','Данные обновлены','Поставщик не указал время обновления'],
 ar:['وقت السؤال','وقت الإجابة','تحديث بيانات النقل','لم يحدد المزود وقت التحديث'],
 el:['Ερώτηση','Απάντηση','Ενημέρωση δεδομένων','Δεν δόθηκε ώρα ενημέρωσης'],
 tr:['Soru zamanı','Yanıt zamanı','Ulaşım verisi güncellendi','Sağlayıcı güncelleme saatini vermedi'],
 fa:['زمان پرسش','زمان پاسخ','به‌روزرسانی داده حمل‌ونقل','ارائه‌دهنده زمان به‌روزرسانی را اعلام نکرد'],
 'pt-BR':["Pergunta", "Resposta", "Dados de trânsito atualizados", "A fonte não informou o horário da atualização"],
 it:['Domanda','Risposta','Dati sul traffico aggiornati','Il fornitore non ha indicato l’orario di aggiornamento']
};
function formatReplyTimestamp(value,language){const time=Date.parse(value||'');if(!Number.isFinite(time))return '';return new Intl.DateTimeFormat(language==='sv'?'sv-SE':language,{dateStyle:'medium',timeStyle:'short'}).format(time)}
function renderAnswer(element,answer,sourceUrls=[]){
 const safeUrls=new Set(Array.isArray(sourceUrls)?sourceUrls.filter(url=>typeof url==='string'&&url.startsWith('https://')):[]);
 const appendText=(target,text)=>{
  for(const segment of text.split(/(https:\/\/[^\s<>"\]]+)/gu)){
   if(safeUrls.has(segment)){
    const link=document.createElement('a');link.href=segment;link.target='_blank';link.rel='noopener noreferrer';link.textContent=segment;target.append(link);
   }else target.append(segment);
  }
 };
 const parts=answer.split(/\*\*([^*\r\n]+)\*\*/u);
 if(parts.length===1&&!safeUrls.size){element.textContent=answer;return}
 parts.forEach((text,index)=>{
  if(index%2===0){appendText(element,text);return}
  const emphasis=document.createElement('b');
  emphasis.textContent=text;
  element.append(emphasis);
 });
}
function reply(question,answer,domain=active?.domain,kind='local_guidance',scroll=true,answerLanguage=document.documentElement.lang,metadata={}){const article=document.createElement('article'),q=document.createElement('p'),a=document.createElement('p');article.dataset.answerLanguage=answerLanguage;q.textContent=question;renderAnswer(a,answer,domain==='exposevue'?metadata.sourceUrls:[]);a.style.whiteSpace='pre-wrap';const name=document.createElement('strong');name.dataset.vueDomain=domain||'anyvue';name.textContent=vueTitle(name.dataset.vueDomain);article.append(name,q,a);const labels=replyTimestampLabels[answerLanguage]||replyTimestampLabels.en;const askedAt=formatReplyTimestamp(metadata.askedAt,answerLanguage),answeredAt=formatReplyTimestamp(metadata.answeredAt,answerLanguage);if(askedAt||answeredAt||domain==='commutvue'){const timestamps=document.createElement('p');timestamps.dataset.replyTimestamps='';timestamps.setAttribute('role','note');timestamps.style.fontSize='0.82em';timestamps.style.opacity='0.78';const rows=[];if(askedAt)rows.push(labels[0]+': '+askedAt);if(answeredAt)rows.push(labels[1]+': '+answeredAt);if(domain==='commutvue'){const updatedAt=formatReplyTimestamp(metadata.updatedAt,answerLanguage);rows.push(updatedAt?labels[2]+': '+updatedAt:labels[3]);}timestamps.textContent=rows.join(' · ');article.append(timestamps)}if(kind==='ai_unverified'){const provenance=document.createElement('p');provenance.textContent=provenanceLabel[document.documentElement.lang]||provenanceLabel.en;provenance.setAttribute('role','note');article.append(provenance)}if(typeof answerSpeech!=='undefined')answerSpeech.attach(article,a,answerLanguage);const replies=$('vue-router-replies');replies.insertBefore(article,replies.firstChild);updateAnswerLanguageNotices();if(scroll)article.scrollIntoView({behavior:'smooth',block:'nearest'});}
function syncInputLanguage(question){try{if(sessionStorage.getItem('vue-language'))return}catch{}const detectedLanguage=detectInputLanguage(question);if(!detectedLanguage||detectedLanguage===document.documentElement.lang)return;const languagePicker=document.getElementById('language');if(!languagePicker)return;languagePicker.value=detectedLanguage;languagePicker.dispatchEvent(new CustomEvent('change',{bubbles:true,detail:{automatic:true}}));}
async function submit(){answerSpeech.stop();if(videoBlocksSubmission(!$('vue-router-video-panel').hidden)){$('vue-router-status').textContent=(VIDEO_LABELS[document.documentElement.lang]||VIDEO_LABELS.en)[3];return;}const question=input.value.trim()||(photo?t()[24]:'');if(busy||loadingPhoto)return;const photoConsent=$('vue-router-photo-public');
if(photo&&!photoConsent.checked){
 $('vue-router-status').textContent=t()[22];
 photoConsent.focus();
 return;
}if(question.length<3){$('vue-router-status').textContent=t()[11];return}const chosen=favoriteCommand(question);if(chosen&&!photo){try{rememberFavorite(favoritesStorage,chosen,true);const m=memories.get(chosen)||new VueMemory({domain:chosen,storage});memories.set(chosen,m);active={domain:chosen,memory:m,caseId:null};input.value='';$('vue-router-status').textContent=t()[14]+' · '+vueTitle(chosen);render()}catch{$('vue-router-status').textContent=t()[5]}return}if(obviousIdentifier(question)){$('vue-router-status').textContent=t()[6];return}syncInputLanguage(question);
const askedAt=new Date().toISOString();const requestedLanguage=document.documentElement.lang;const newCase=!!photo||/nytt ärende|nytt föremål|börja nytt|new case|new object|novo caso|nuevo caso|новое дело|新案例|حالة جديدة|नया मामला/iu.test(question);let memorySaved=true;busy=true;input.setAttribute('aria-busy','true');input.disabled=true;$('vue-router-send').disabled=true;
const photoProgress=$('vue-router-photo-progress');
const progressText=photo?(photoProgressLabels[requestedLanguage]||photoProgressLabels.en):t()[4];
if(photo){
 $('vue-router-photo-progress-text').textContent=progressText;
 photoProgress.hidden=false;
}
$('vue-router-status').textContent=progressText;
try{const response=await fetch('/api/vue-router',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question,...(photo?{image:photo,image_public:true}:{}),language:requestedLanguage,previous:active?.domain||null,auto_language:!sessionStorage.getItem('vue-language'),newCase,fields:active?.caseId&&!newCase?active.memory.active()?.fields||{}:{},history:active?.caseId&&!newCase?active.memory.history(question):[]}),signal:AbortSignal.timeout(90000)});if(!response.ok){const error=Error('unavailable');error.photo=response.status===400&&!!photo;error.status=response.status;throw error}const data=await response.json();if(typeof data.answer!=='string'||!data.answer.trim())throw Error('answer');if(data.domain){try{let m;if(active?.domain===data.domain&&active.caseId&&!newCase)m=active.memory;else{m=memories.get(data.domain)||new VueMemory({domain:data.domain,storage});m.create(question.slice(0,70),{description:question,...routingFields(data.domain,question)});memories.set(data.domain,m)}const previousDomain=active?.domain;active={domain:data.domain,memory:m,caseId:m.db.active};try{rememberFavorite(favoritesStorage,data.domain);$('vue-router-hint-other').textContent=previousDomain&&previousDomain!==data.domain?t()[12]+' · '+vueTitle(data.domain):'';m.append({question,answer:data.answer,kind:data.kind==='local_guidance'||data.kind==='safety_rule'?'local_guidance':'ai_unverified'});if(data.domain!=='medivue')storage?.setItem('vue-core-router-active-v1',JSON.stringify({domain:data.domain,id:m.db.active}))}catch{memorySaved=false}}catch{memorySaved=false}}reply(question,data.answer,data.domain||'CORE-VUE',data.kind,true,requestedLanguage,{askedAt,answeredAt:new Date().toISOString(),updatedAt:data.domain==='commutvue'?data.updated_at:null,sourceUrls:data.domain==='exposevue'?data.source_urls:[]});const focusLabel=(data.specialist_path&&specialistLabel(data.specialist_path,document.documentElement.lang))||data.sub_specialist;if(focusLabel){const focus=document.createElement('p');focus.textContent=t()[25]+' · '+focusLabel;$('vue-router-replies').append(focus)}input.value='';if(!data.clarify||data.private)clearPhoto();$('vue-router-status').textContent=memorySaved?'':t()[16];render();const link=$('vue-router-workspace');link.hidden=!data.workspace||data.workspace.startsWith('./?vue=')&&data.workspace.endsWith('#vue-router');if(!link.hidden){link.href=data.workspace;link.textContent=t()[8]+' · '+vueTitle(data.domain)}}catch(error){const unavailable={en:{429:'Daily AI limit reached or temporarily unavailable. Please try again later.',503:'AI service is not configured or temporarily unavailable.',502:'AI service could not complete the request. Please try again later.'},sv:{429:'Dagens AI-gräns är nådd eller tillfälligt otillgänglig. Försök senare.',503:'AI-tjänsten är inte konfigurerad eller tillfälligt otillgänglig.',502:'AI-tjänsten kunde inte slutföra svaret. Försök senare.'},es:{429:'Se alcanzó el límite diario de IA o el servicio no está disponible. Inténtalo más tarde.',503:'El servicio de IA no está configurado o no está disponible.',502:'El servicio de IA no pudo completar la respuesta. Inténtalo más tarde.'},hi:{429:'दैनिक AI सीमा पूरी हो गई है या सेवा अस्थायी रूप से उपलब्ध नहीं है। बाद में प्रयास करें।',503:'AI सेवा कॉन्फ़िगर नहीं है या अस्थायी रूप से उपलब्ध नहीं है।',502:'AI सेवा उत्तर पूरा नहीं कर सकी। बाद में प्रयास करें।'},'zh-CN':{429:'今日 AI 使用额度已达到上限或暂时不可用，请稍后再试。',503:'AI 服务尚未配置或暂时不可用。',502:'AI 服务未能完成回答，请稍后再试。'},ru:{429:'Дневной лимит ИИ достигнут или сервис временно недоступен. Повторите попытку позже.',503:'Сервис ИИ не настроен или временно недоступен.',502:'Сервис ИИ не смог завершить ответ. Повторите попытку позже.'},ar:{429:'تم بلوغ الحد اليومي للذكاء الاصطناعي أو أن الخدمة غير متاحة مؤقتًا. حاول لاحقًا.',503:'خدمة الذكاء الاصطناعي غير مهيأة أو غير متاحة مؤقتًا.',502:'تعذر على خدمة الذكاء الاصطناعي إكمال الإجابة. حاول لاحقًا.'}};Object.assign(unavailable,{fr:{429:'Limite quotidienne d’IA atteinte ou service temporairement indisponible. Réessayez plus tard.',503:'Le service d’IA n’est pas configuré ou est temporairement indisponible.',502:'Le service d’IA n’a pas pu terminer la réponse. Réessayez plus tard.'},el:{429:'Το ημερήσιο όριο AI εξαντλήθηκε ή η υπηρεσία δεν είναι προσωρινά διαθέσιμη. Δοκιμάστε αργότερα.',503:'Η υπηρεσία AI δεν έχει ρυθμιστεί ή δεν είναι προσωρινά διαθέσιμη.',502:'Η υπηρεσία AI δεν μπόρεσε να ολοκληρώσει την απάντηση. Δοκιμάστε αργότερα.'},tr:{429:'Günlük yapay zekâ sınırına ulaşıldı veya hizmet geçici olarak kullanılamıyor. Daha sonra tekrar deneyin.',503:'Yapay zekâ hizmeti yapılandırılmamış veya geçici olarak kullanılamıyor.',502:'Yapay zekâ hizmeti yanıtı tamamlayamadı. Daha sonra tekrar deneyin.'},fa:{429:'سقف روزانه هوش مصنوعی پر شده یا سرویس موقتاً در دسترس نیست. بعداً دوباره تلاش کنید.',503:'سرویس هوش مصنوعی پیکربندی نشده یا موقتاً در دسترس نیست.',502:'سرویس هوش مصنوعی نتوانست پاسخ را کامل کند. بعداً دوباره تلاش کنید.'}});const lang=document.documentElement.lang;const messages=unavailable[lang]||unavailable.en;$('vue-router-status').textContent=error.photo?t()[23]:(messages[error.status]||t()[5])}finally{photoProgress.hidden=true;busy=false;input.removeAttribute('aria-busy');input.disabled=false;$('vue-router-send').disabled=false;input.focus({preventScroll:true})}}
input.addEventListener('input',event=>{if(!event.isComposing&&!busy)syncInputLanguage(input.value)});
input.addEventListener('compositionend',()=>{if(!busy)syncInputLanguage(input.value)});
input.onkeydown=event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.ctrlKey&&!event.altKey&&!event.metaKey&&!event.isComposing){event.preventDefault();event.stopPropagation();if(!event.repeat&&!photo)void submit()}};$('vue-router-send').onclick=event=>{event.preventDefault();void submit()};
new MutationObserver(render).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});document.addEventListener('vueapps:languagechange',event=>{answerSpeech.stop();if(!event.detail?.automatic){$('vue-router-replies').replaceChildren();$('vue-router-hint-other').textContent='';$('vue-router-status').textContent='';}render()});render();input.focus({preventScroll:true});
window.addEventListener('pageshow',()=>window.scrollTo({top:0,left:0,behavior:'instant'}));

function clearPhoto(){photo=null;$('vue-router-photo-preview').removeAttribute('src');$('vue-router-photo-panel').hidden=true;$('vue-router-photo-public').checked=false;for(const id of ['vue-router-camera-file','vue-router-gallery-file'])$(id).value='';render()}
async function choosePhoto(file){if(busy||loadingPhoto||!file)return;if(!['image/jpeg','image/png','image/webp','image/heic','image/heif'].includes(file.type)||file.size>10*1024*1024){$('vue-router-status').textContent=t()[23];return}let objectUrl;loadingPhoto=true;$('vue-router-send').disabled=true;$('vue-router-status').textContent=t()[4];try{objectUrl=URL.createObjectURL(file);const img=new Image();img.src=objectUrl;await img.decode();if(img.naturalWidth<128||img.naturalHeight<128||img.naturalWidth*img.naturalHeight>100000000)throw Error();const scale=Math.min(1,1600/Math.max(img.naturalWidth,img.naturalHeight)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));const ctx=canvas.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);const data=canvas.toDataURL('image/jpeg',0.85);if(data.length>4*1024*1024)throw Error();photo=data;$('vue-router-photo-preview').src=data;$('vue-router-photo-panel').hidden=false;$('vue-router-photo-public').checked=false;$('vue-router-status').textContent='';render();const consent=$('vue-router-photo-public');const consentLabel=consent.closest('label')||consent;consentLabel.scrollIntoView({behavior:'smooth',block:'center'});consent.focus({preventScroll:true})}catch{$('vue-router-status').textContent=t()[23];}finally{if(objectUrl)URL.revokeObjectURL(objectUrl);loadingPhoto=false;$('vue-router-send').disabled=false}}
for(const id of ['vue-router-camera-file','vue-router-gallery-file'])$(id).onchange=event=>{
 const file=event.target.files?.[0];
 event.target.value='';
 void choosePhoto(file);
};
const photoDrop=$('vue-router-photo-drop');
photoDrop.addEventListener('dragover',event=>{
 if(!event.dataTransfer?.types.includes('Files'))return;
 event.preventDefault();
 event.dataTransfer.dropEffect=busy||loadingPhoto?'none':'copy';
 if(!busy&&!loadingPhoto)photoDrop.setAttribute('data-dragging','');
});
photoDrop.addEventListener('dragleave',()=>photoDrop.removeAttribute('data-dragging'));
photoDrop.addEventListener('drop',event=>{
 const files=event.dataTransfer?.files;
 if(!files?.length)return;
 event.preventDefault();
 photoDrop.removeAttribute('data-dragging');
 if(busy||loadingPhoto)return;
 if(files.length!==1){$('vue-router-status').textContent=t()[23];return}
 void choosePhoto(files[0]);
});
$('vue-router-camera').onclick=()=>{if(!busy&&!loadingPhoto)$('vue-router-camera-file').click()};$('vue-router-gallery').onclick=()=>{if(!busy&&!loadingPhoto)$('vue-router-gallery-file').click()};$('vue-router-photo-remove').onclick=()=>{if(!busy&&!loadingPhoto)clearPhoto()};


mountVuecoreVideoInput({isBusy:()=>busy||loadingPhoto});
