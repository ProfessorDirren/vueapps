/** Provider-neutral disruption contract shared by every COMMUTVUE region.
 * A provider must supply authenticated, current evidence. Missing data is UNKNOWN, never "clear".
 */
export const DISRUPTION_STATUS=Object.freeze({verified:'verified',unknown:'unknown',unavailable:'unavailable'});
export function normalizeDisruptions({provider,sourceUrl,updatedAt,alerts}={}){
 if(typeof provider!=='string'||!provider.trim())throw new TypeError('Provider required');
 if(typeof sourceUrl!=='string'||!/^https:\/\//i.test(sourceUrl)||!Number.isFinite(Date.parse(updatedAt)))throw new TypeError('Verified HTTPS source and timestamp required');
 if(!Array.isArray(alerts)||alerts.length>100)throw new TypeError('Bounded alerts required');
 const items=alerts.map(a=>{
  if(!a||typeof a.id!=='string'||!a.id.trim()||typeof a.title!=='string'||!a.title.trim()||!['delay','cancellation','suspension','maintenance','disruption','other'].includes(a.type)||!Array.isArray(a.affectedLines)||a.affectedLines.some(x=>typeof x!=='string')||!['active','upcoming','resolved'].includes(a.status))throw new TypeError('Invalid provider alert');
  return Object.freeze({id:a.id,title:a.title,type:a.type,status:a.status,affectedLines:[...a.affectedLines],description:typeof a.description==='string'?a.description:'',startAt:Number.isFinite(Date.parse(a.startAt))?new Date(a.startAt).toISOString():null,endAt:Number.isFinite(Date.parse(a.endAt))?new Date(a.endAt).toISOString():null});
 });
 return Object.freeze({status:DISRUPTION_STATUS.verified,provider,sourceUrl,updatedAt:new Date(updatedAt).toISOString(),alerts:items});
}
export async function queryDisruptions({provider,from,to,adapter}={}){
 if(typeof adapter!=='function')return {status:DISRUPTION_STATUS.unknown,provider,alerts:[]};
 try{
  const result=await adapter({provider,from,to});
  return normalizeDisruptions({...result,provider});
 }catch{
  return {status:DISRUPTION_STATUS.unavailable,provider,alerts:[]};
 }
}

const PORTUGUESE_ALERT_TITLES=new Map([
 ['nytt hållplatsläge','Mudança no local da parada'],
 ['inställd avgång','Partida cancelada'],
 ['försenad avgång','Partida atrasada']
]);

function translateStopRelocation(description){
 const moved=/^Linje (\d+(?:, \d+)*(?: och \d+)?) från hållplatsläge ([A-Z]) flyttas till ([^.\n]+)\. Se anslag\.$/iu.exec(description);
 if(moved){
  const [,lines,position,location]=moved;
  return 'Linhas '+lines.replace(' och ',' e ')+' do ponto '+position+' passam a sair de '+location+'. Consulte os avisos no local.';
 }
 const outside=/^Linje (\d+(?:, \d+)*(?: och \d+)?) avgår från läge ([A-Z]), som flyttas till utanför ([^.\n]+)\.$/iu.exec(description);
 if(outside){
  const [,lines,position,location]=outside;
  return 'Linhas '+lines.replace(' och ',' e ')+' saem do ponto '+position+', que será transferido para a área externa de '+location+'.';
 }
 return null;
}

function translateSlDelay(description){
 const delay=/^(\d+) ([^.\n]+?) försenad cirka\s*(\d+) min pga framkomlighetsproblem\.$/iu.exec(description);
 if(!delay)return null;
 const [,line,destination,minutes]=delay;
 return 'Linha '+line+' com destino a '+destination+' está com atraso de cerca de '+minutes+' min devido a dificuldades de circulação.';
}

function translateSlCancellation(description){
 const cancellation=/^Inställd avgång för buss linje (\d+[A-Z]?) mellan ([^.\n]+?) kl\.?\s+((?:[01]\d|2[0-3]):[0-5]\d) och ([^.\n]+?) (?:pga|på grund av) personalbrist\.$/iu.exec(description);
 if(!cancellation)return null;
 const [,line,origin,time,destination]=cancellation;
 return 'Partida da linha de ônibus '+line+' de '+origin+' às '+time+' para '+destination+' cancelada por falta de pessoal.';
}

export function formatDisruptionAlert(alert,language){
 const title=language==='pt-BR'?PORTUGUESE_ALERT_TITLES.get(alert.title.trim().toLowerCase()):null;
 const translated=title===PORTUGUESE_ALERT_TITLES.get('inställd avgång')?translateSlCancellation(alert.description):
  title===PORTUGUESE_ALERT_TITLES.get('försenad avgång')?translateSlDelay(alert.description):
  title===PORTUGUESE_ALERT_TITLES.get('nytt hållplatsläge')?translateStopRelocation(alert.description):null;
 if(translated)return '⚠ '+title+' — '+translated;
 if(title)return '⚠ '+title+(alert.description?' — Mensagem original: '+alert.description:'');
 return '⚠ '+alert.title+(alert.description?' — '+alert.description:'');
}
