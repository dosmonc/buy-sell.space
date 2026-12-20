'use strict';
const $=id=>document.getElementById(id);
const number=n=>typeof n==='number'&&Number.isFinite(n)?n.toLocaleString():'Unavailable';
const create=(tag,value)=>{const e=document.createElement(tag);if(value!==undefined)e.textContent=value;return e;};
let pending=null;
function clearReport(){ $('report').hidden=true;$('cards').replaceChildren();$('details').replaceChildren();$('meta').textContent='';}
function card(name,value,source){const e=create('div');e.className='card';e.append(create('span',name),create('strong',number(value)),create('span',source));$('cards').append(e);}
function table(title,rows,columns){const e=create('section');e.append(create('h2',title));if(rows===null||rows===undefined){e.append(create('p','Unavailable'));}else if(!rows.length){e.append(create('p','No rows returned.'));}else{const t=create('table'),h=create('thead'),head=create('tr');for(const [label] of columns)head.append(create('th',label));h.append(head);t.append(h);const body=create('tbody');for(const item of rows){const tr=create('tr');for(const [,key] of columns){const val=item[key];tr.append(create('td',typeof val==='number'?number(val):String(val??'Unavailable')));}body.append(tr);}t.append(body);e.append(t);}$('details').append(e);}
function render(r){
 const ga=r.ga||{},gsc=r.gsc||{};$('meta').textContent=r.range.start+' – '+r.range.end+' · retrieved '+new Date(r.observedAt).toLocaleString()+' · GA4: '+ga.status+' · GSC: '+gsc.status+(ga.timeZone?' · GA4 timezone: '+ga.timeZone:'');
 card('Sessions',ga.totals?.sessions,'Google Analytics 4');card('Page/screen views',ga.totals?.views,'Google Analytics 4');card('Search clicks',gsc.totals?.clicks,'Search Console web search');card('Search impressions',gsc.totals?.impressions,'Search Console web search');card('AI citations',null,'No verified source connected');card('CRM leads',null,'No verified source connected');
 table('Daily traffic',ga.daily,[['Date','date'],['Sessions','sessions'],['Views','views']]);table('Traffic channels',ga.channels,[['Channel','channel'],['Sessions','sessions']]);table('Top 20 page paths',ga.pages,[['Page','path'],['Views','views']]);table('Daily search discovery',gsc.daily,[['Date','date'],['Clicks','clicks'],['Impressions','impressions']]);$('report').hidden=false;
}
$('controls').addEventListener('submit',async event=>{event.preventDefault();if(pending)pending.abort();const request=new AbortController();pending=request;clearReport();$('status').textContent='Retrieving measured data…';
 try{const query=new URLSearchParams({property:$('property').value,days:$('days').value});const response=await fetch('/api/measured?'+query,{headers:{Authorization:'Bearer '+$('token').value},cache:'no-store',signal:request.signal});const data=await response.json();if(!response.ok)throw Error(data.error||'Request failed');if(request.signal.aborted)return;render(data);$('status').textContent='Source response received. Unavailable metrics are not estimated.';}catch(e){if(!request.signal.aborted)$('status').textContent=e.message||'Unable to retrieve source data.';}finally{if(pending===request)pending=null;}
});
$('clear').addEventListener('click',()=>{pending?.abort();pending=null;$('token').value='';clearReport();$('status').textContent='Locked. Data cleared from this view.';});
for(const id of ['property','days'])$(id).addEventListener('change',()=>{pending?.abort();pending=null;clearReport();$('status').textContent='Filters changed. Load the new selection.';});
