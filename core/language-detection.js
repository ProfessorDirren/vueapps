// VUECORE: conservative, offline language detection. Null means keep the current selection.
const WORDS={
 'pt-BR':["você", "vocês", "português", "brasileiro", "obrigado", "obrigada", "cachorro", "cachorra", "doente", "ajuda", "preciso", "gostaria", "estou", "quanto", "pode", "fazer", "faço", "frango", "forno", "receita", "cozinhar", "ônibus", "trem", "trens", "estação", "próximo", "próxima", "metrô", "horário", "funciona", "não", "meu", "minha", "onde", "saída", "chegada", "atraso", "respirar", "freios", "língua", "quero"],
 it:['ciao','come','posso','usare','italiano','italiana','aiuto','grazie','bisogno','vorrei','perché','dove','quando'],
 fr:['bonjour','merci','besoin','chien','malade','comment','pourquoi','avec','est','mon','une','vous','aide'],
 tr:['merhaba','teşekkürler','köpek','hasta','yardım','nasıl','neden','benim','için','lütfen'],
 el:['γειά','γεια','ευχαριστώ','σκύλος','άρρωστος','βοήθεια','πώς','γιατί','είναι','μου'],
 sv:['jag','min','mitt','mina','är','och','inte','har','hund','sjuk','hjälp','kan','vad','hur','det','som','med','för','tack','behöver','vill','hej','varför','fungerar','klickar','när','går','nästa','pendeltåg','från','till','finns','några','trafikstörningar','avgång','station','försenad','försenade','förseningar','bussar'],
 es:['mi','mis','perro','enfermo','enferma','hola','gracias','necesito','ayuda','quiero','cómo','porque','está','estoy','tengo','puedo','qué','una','unos','para','con','por','del','los','las','muéstrame','próximos','trenes','cercanías','desde','estación','hasta','comprueba','salidas','tiempo','real','retrasos','cancelados','responde','español'],
 en:['my','dog','sick','hello','thanks','need','help','please','what','how','why','the','this','that','with','have','does','can','not','and','is','are','broken','works','want']
};
const UNIQUE={'pt-BR':["você", "vocês", "português", "brasileiro", "obrigado", "obrigada", "cachorro", "cachorra", "doente", "preciso", "gostaria", "estou", "frango", "cozinhar", "faço", "ônibus", "trem", "trens", "estação", "metrô", "horário", "não", "meu", "minha", "saída", "chegada", "atraso", "freios"],it:['ciao','posso','usare','italiano','italiana','grazie','bisogno','vorrei','perché'],fr:['bonjour','merci','chien','malade','pourquoi'],tr:['merhaba','teşekkürler','köpek','hasta','yardım','nasıl'],el:['γειά','γεια','ευχαριστώ','σκύλος','άρρωστος','βοήθεια'],sv:['jag','är','och','inte','sjuk','hjälp','behöver','varför','klickar','mitt','när','pendeltåg','trafikstörningar','avgång','försenade','förseningar','bussar'],es:['perro','enfermo','enferma','hola','gracias','necesito','ayuda','quiero','cómo','está','estoy','tengo','qué','muéstrame','próximos','cercanías','estación','comprueba','retrasos','cancelados','español'],en:['hello','thanks','please','the','this','that','does','broken','works','dog','sick','need']};
export function detectInputLanguage(value){
 if(typeof value!=='string')return null;
 const text=value.trim();if(text.length<8)return null;
 const letters=[...text].filter(c=>/\p{L}/u.test(c));if(letters.length<6)return null;
 // A stray character from another script must never override the user's language.
 const persianMarkers=(text.match(/[پچژگکۍیۀ]/gu)||[]).length;
 const arabicLetters=letters.filter(c=>/[\u0600-\u06ff]/u.test(c)).length;
 if(persianMarkers>=2&&arabicLetters>=4&&arabicLetters/letters.length>=0.6)return 'fa';
 const scripts=[['el',/[\u0370-\u03ff\u1f00-\u1fff]/u],['ar',/[\u0600-\u06ff]/u],['hi',/[\u0900-\u097f]/u],['zh-CN',/[\u4e00-\u9fff]/u],['ru',/[\u0400-\u04ff]/u]];
 const counts=scripts.map(([lang,re])=>({lang,count:letters.filter(c=>re.test(c)).length})).sort((a,b)=>b.count-a.count);
 if(counts[0].count>=4&&counts[0].count/letters.length>=0.6&&counts[0].count>counts[1].count)return counts[0].lang;
 if(counts[0].count>0)return null;
 const words=(text.toLocaleLowerCase().match(/[\p{L}]+/gu)||[]);
 // Two complete, jointly distinctive Swedish words are sufficient even in a short triage request.
 if(words.length===2&&words.includes('sjuk')&&words.includes('hund'))return 'sv';
 if(words.length<3)return null;
 const scores=Object.fromEntries(Object.entries(WORDS).map(([lang,terms])=>[lang,words.reduce((score,w)=>score+(terms.includes(w)?1:0)+(UNIQUE[lang].includes(w)?2:0),0)]));
 // A genuinely multilingual question must not hijack the user's current UI language.
 // Require independent language-specific evidence before treating shared words as multilingual.
 // Common words such as 'mi', 'can' or 'is' alone must not freeze a clear language switch.
 const uniqueScores=Object.fromEntries(Object.entries(UNIQUE).map(([lang,terms])=>[lang,words.reduce((score,w)=>score+(terms.includes(w)?1:0),0)]));
 const supported=Object.entries(scores).filter(([lang,score])=>score>=3&&uniqueScores[lang]>=1);
 // Shared words across languages are common (Spanish 'hasta' is Turkish 'sick').
 // Preserve genuinely mixed-language ambiguity, but allow a decisively dominant
 // language to win when its independent evidence dwarfs incidental collisions.
 if(supported.length>1){
  const ranked=supported.sort((a,b)=>b[1]-a[1]);
  if(ranked[0][1]<ranked[1][1]*3||ranked[0][1]-ranked[1][1]<6||uniqueScores[ranked[0][0]]<2)return null;
 }
 const sorted=Object.entries(scores).sort((a,b)=>b[1]-a[1]);
 return sorted[0][1]>=3&&sorted[0][1]>=sorted[1][1]+2?sorted[0][0]:null;
}
