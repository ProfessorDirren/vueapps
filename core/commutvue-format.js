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
  const arrival=d.cancelled!==true&&typeof d.predictedArrival==='string'?Date.parse(d.predictedArrival):NaN;
  const arrivalLabel={sv:'Beräknad ankomst',en:'Expected arrival',es:'Llegada prevista',fr:'Arrivée prévue','pt-BR':'Chegada prevista'}[locale]||'Expected arrival';
  const arrivalText=Number.isFinite(arrival)&&arrival>=millis?arrivalLabel+' '+new Intl.DateTimeFormat(locale,{timeZone:'Europe/Stockholm',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(arrival):'';
  return [status,time,d.line,d.destination,arrivalText].filter(Boolean).join(' · ');
 }).join('\n');
}

export function formatRegionalDepartures(departures,language='en'){
 const regionalDetailLabels={
  'pt-BR':{scheduled:'Horário oficial',predicted:'Partida atualizada',delay:'Atraso não confirmado',source:'Fonte: SL Regional GTFS-RT'},
  sv:{scheduled:'Tidtabell',predicted:'Uppdaterad avgång',delay:'Försening ej verifierad',source:'Källa: SL Regional GTFS-RT'},
  en:{scheduled:'Timetable',predicted:'Updated departure',delay:'Delay not verified',source:'Source: SL Regional GTFS-RT'},
  es:{scheduled:'Horario',predicted:'Salida actualizada',delay:'Retraso no verificado',source:'Fuente: SL Regional GTFS-RT'},
  fr:{scheduled:'Horaire',predicted:'Départ actualisé',delay:'Retard non vérifié',source:'Source : SL Regional GTFS-RT'},
  it:{scheduled:'Orario',predicted:'Partenza aggiornata',delay:'Ritardo non verificato',source:'Fonte: SL Regional GTFS-RT'}
 };
 // Destination arrivals are optional and must originate from the same authenticated
 // regional trip update; never derive them from the timetable or journey duration.
 const arrivalLabels={'pt-BR':'Chegada prevista a Stockholm City',sv:'Beräknad ankomst Stockholm City',en:'Expected arrival at Stockholm City',es:'Llegada prevista a Stockholm City',fr:'Arrivée prévue à Stockholm City',it:'Arrivo previsto a Stockholm City',hi:'Stockholm City पर अनुमानित आगमन','zh-CN':'预计抵达 Stockholm City',ru:'Ожидаемое прибытие в Stockholm City',ar:'الوصول المتوقع إلى Stockholm City',el:'Προβλεπόμενη άφιξη Stockholm City',tr:'Stockholm City tahmini varış',fa:'زمان پیش‌بینی‌شده رسیدن به Stockholm City'};
 const unverifiedArrivalLabels={
  sv:'Ankomst ej verifierad',en:'Arrival unverified',es:'Llegada sin verificar',fr:'Arrivée non vérifiée',it:'Arrivo non verificato',
  'pt-BR':'Chegada não confirmada',hi:'आगमन की पुष्टि नहीं हुई','zh-CN':'到达时间未核实',ru:'Прибытие не подтверждено',
  ar:'لم يُؤكَّد وقت الوصول',el:'Η άφιξη δεν έχει επιβεβαιωθεί',tr:'Varış doğrulanmadı',fa:'زمان رسیدن تأیید نشده است'
 };
 const regionalDetails=regionalDetailLabels[language]||regionalDetailLabels.en;
 const regionalClock=new Intl.DateTimeFormat(language==='sv'?'sv-SE':'en-GB',{timeZone:'Europe/Stockholm',hour:'2-digit',minute:'2-digit'});
 return departures.map(d=>{
  // GTFS service times can exceed 24:00; show the clock time without inventing a delay.
  const scheduledParts=typeof d.scheduledDeparture==='string'?d.scheduledDeparture.split(':'):[];
  const scheduled=scheduledParts.length===3&&/^[0-9]{2,3}$/.test(scheduledParts[0])?String(Number(scheduledParts[0])%24).padStart(2,'0')+':'+scheduledParts[1]:'—';
  if(d.cancelled===true){
   return [verifiedDepartureStatus(d,language),d.line+' → '+d.destination,regionalDetails.scheduled+' '+scheduled].join('\n');
  }
  const status=verifiedDepartureStatus(d,language)||regionalDetails.delay;
  const departure=regionalClock.format(new Date(d.predictedDeparture));
  const arrival=d.predictedArrival?regionalClock.format(new Date(d.predictedArrival)):'';
  const timing=regionalDetails.predicted+' '+departure;
  const arrivalText=arrival?(arrivalLabels[language]||arrivalLabels.en)+' '+arrival:(unverifiedArrivalLabels[language]||unverifiedArrivalLabels.en);
  const lines=[timing+' · '+status,arrivalText,d.line+' → '+d.destination];
  if(scheduled!=='—'&&scheduled!==departure)lines.push(regionalDetails.scheduled+' '+scheduled);
  return lines.join('\n');
 }).join('\n\n')+'\n\n'+regionalDetails.source;
}

/** Interleave verified regional and timetable-only rows before applying the
 * requested count. A cancellation is ordered by its scheduled instant, never
 * by an absent or conflicting prediction.
 */
export function selectCommuteDepartures(regionalDepartures,scheduleOnlyDepartures,departureLimit){
 return [
  ...regionalDepartures.map(d=>({departure:d,time:d.cancelled===true?d.scheduled:d.predictedDeparture,regional:true})),
  ...scheduleOnlyDepartures.map(d=>({departure:d,time:d.scheduled,regional:false}))
 ].filter(row=>Number.isFinite(Date.parse(row.time))).sort((a,b)=>Date.parse(a.time)-Date.parse(b.time)).slice(0,departureLimit);
}
