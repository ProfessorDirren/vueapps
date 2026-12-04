import {COMMUT_MESSAGES,commuteLocale} from './commutvue.js';

const ON_TIME={
 en:'On time',sv:'I tid',es:'A tiempo',fr:'À l’heure',it:'In orario','pt-BR':'No horário',
 hi:'समय पर','zh-CN':'准点',ru:'По расписанию',ar:'في الموعد',el:'Στην ώρα του',tr:'Zamanında',fa:'به‌موقع'
};

export function verifiedDepartureStatus(departure,language='en'){
 const locale=commuteLocale(language);
 const labels=COMMUT_MESSAGES[locale];
 if(departure.cancelled===true)return labels[6];
 if(departure.delayMinutes>0)return labels[7]+': '+departure.delayMinutes+' min';
 if(departure.delayMinutes===0&&(departure.expected||departure.predictedDeparture))return ON_TIME[locale]||ON_TIME.en;
 return '';
}

// Display the actual verified departure time, never mistake delay for time-to-departure.
export function formatVerifiedDepartures(departures,language='en'){
 const locale=commuteLocale(language);
 return departures.map(d=>{
  // A cancelled departure has no meaningful predicted departure time.
  // Show its scheduled clock time with an explicit cancelled label.
  const timestamp=d.cancelled===true?d.scheduled:d.expected||d.scheduled;
  const millis=Date.parse(timestamp||'');
  if(!Number.isFinite(millis))throw new TypeError('Verified departure timestamp required');
  const time=new Intl.DateTimeFormat(locale,{timeZone:'Europe/Stockholm',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(millis);
  const status=verifiedDepartureStatus(d,language);
  return [status,time,d.line,d.destination].filter(Boolean).join(' · ');
 }).join('\n');
}
