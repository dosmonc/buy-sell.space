import {cloudflareTraffic} from '../_lib/cloudflare-traffic.js';
import {oauthConfigured,refreshAccess} from '../_lib/tyspace-oauth.js';
// Private read-only Google analytics endpoint for Cloudflare Pages.
const enc = new TextEncoder();
const properties = {
  rankops: ['GA4_RANKOPS_ID','GSC_RANKOPS_SITE'],
  land: ['GA4_LAND_ID','GSC_LAND_SITE'],
  dust: ['GA4_DUST_ID','GSC_DUST_SITE']
};
const response = (body, status=200) => new Response(JSON.stringify(body), {
  status, headers: {'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Vary':'Authorization'}
});
const b64 = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const b64json = obj => b64(enc.encode(JSON.stringify(obj)));
async function authenticated(req, secret) {
  if (typeof secret !== 'string' || secret.length < 32) return false;
  const supplied = req.headers.get('Authorization') || '';
  const [a,b] = await Promise.all([supplied, 'Bearer '+secret].map(x=>crypto.subtle.digest('SHA-256',enc.encode(x))));
  const aa=new Uint8Array(a), bb=new Uint8Array(b); let diff=0;
  for(let i=0;i<aa.length;i++) diff|=aa[i]^bb[i];
  return diff===0;
}
async function googleToken(raw) {
  const key=JSON.parse(raw);
  if (typeof key.client_email!=='string'||typeof key.private_key!=='string') throw Error('Invalid credentials');
  const pem=key.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,'');
  const cryptoKey=await crypto.subtle.importKey('pkcs8',Uint8Array.from(atob(pem),c=>c.charCodeAt(0)),{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
  const now=Math.floor(Date.now()/1000);
  const unsigned=b64json({alg:'RS256',typ:'JWT'})+'.'+b64json({iss:key.client_email,scope:'https://www.googleapis.com/auth/analytics.readonly https://www.googleapis.com/auth/webmasters.readonly',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3600});
  const jwt=unsigned+'.'+b64(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',cryptoKey,enc.encode(unsigned))));
  const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:jwt})});
  if(!r.ok) throw Error('Google authentication failed');
  const {access_token}=await r.json(); if(!access_token) throw Error('Missing access token'); return access_token;
}
async function post(url,token,body) {
  const r=await fetch(url,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
  if(!r.ok) throw Error('Source request failed');
  return r.json();
}
function range(days) {
  // End three UTC calendar days ago to allow Search Console reporting delays.
  const end=new Date(); end.setUTCDate(end.getUTCDate()-3);
  const start=new Date(end); start.setUTCDate(start.getUTCDate()-days+1);
  return {start:start.toISOString().slice(0,10),end:end.toISOString().slice(0,10)};
}
async function ga(id,token,{start,end}) {
  const api='https://analyticsdata.googleapis.com/v1beta/properties/'+id+':runReport';
  const report=(dimensions,metrics,other={})=>post(api,token,{dateRanges:[{startDate:start,endDate:end}],dimensions:dimensions.map(name=>({name})),metrics:metrics.map(name=>({name})),...other});
  const [total,daily,channels,pages]=await Promise.allSettled([
    report([],['sessions','screenPageViews']),
    report(['date'],['sessions','screenPageViews'],{orderBys:[{dimension:{dimensionName:'date'}}]}),
    report(['sessionDefaultChannelGroup'],['sessions'],{orderBys:[{metric:{metricName:'sessions'},desc:true}]}),
    report(['pagePath'],['screenPageViews'],{limit:20,orderBys:[{metric:{metricName:'screenPageViews'},desc:true}]})
  ]);
  const rows=x=>x.status==='fulfilled'&&Array.isArray(x.value.rows)?x.value.rows:x.status==='fulfilled'?[]:null;
  const v=(r,i)=>Number(r.metricValues[i].value);
  const d=r=>r.dimensionValues[0].value;
  const t=rows(total), day=rows(daily), ch=rows(channels), pg=rows(pages);
  return {source:'Google Analytics 4',status:[t,day,ch,pg].every(x=>x!==null)?'ok':[t,day,ch,pg].every(x=>x===null)?'unavailable':'partial',timeZone:total.status==='fulfilled'?total.value.metadata?.timeZone??null:null,
    totals:t===null?null:t.length?{sessions:v(t[0],0),views:v(t[0],1)}:{sessions:0,views:0},
    daily:day?.map(r=>({date:d(r).replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'),sessions:v(r,0),views:v(r,1)}))??null,
    channels:ch?.map(r=>({channel:d(r),sessions:v(r,0)}))??null,
    pages:pg?.map(r=>({path:d(r),views:v(r,0)}))??null};
}
async function gsc(site,token,{start,end}) {
  const api='https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(site)+'/searchAnalytics/query';
  const report=dimensions=>post(api,token,{startDate:start,endDate:end,dimensions,type:'web',dataState:'final',rowLimit:1000});
  const [total,daily]=await Promise.allSettled([report([]),report(['date'])]);
  const rows=x=>x.status==='fulfilled'?(x.value.rows||[]):null;
  const t=rows(total), d=rows(daily);
  return {source:'Google Search Console (Web, final)',status:t!==null&&d!==null?'ok':t===null&&d===null?'unavailable':'partial',
    totals:t===null?null:t.length?{clicks:t[0].clicks,impressions:t[0].impressions}:{clicks:0,impressions:0},
    daily:d?.map(r=>({date:r.keys[0],clicks:r.clicks,impressions:r.impressions}))??null};
}
export async function onRequest({request,env}) {
  if(request.method!=='GET') return response({error:'Method not allowed'},405);
  if(!await authenticated(request,env.TYSPACE_OWNER_TOKEN)) return response({error:'Owner authentication required'},401);
  const url=new URL(request.url), property=url.searchParams.get('property')||'rankops', days=Number(url.searchParams.get('days')||30);
  if(!Object.hasOwn(properties,property)||![7,30,90].includes(days)) return response({error:'Invalid filters'},400);
  const dates=range(days), [gaVar,gscVar]=properties[property], gaId=env[gaVar], site=env[gscVar];
  const gaConfigured=typeof gaId==='string'&&/^\d+$/.test(gaId), gscConfigured=typeof site==='string'&&site.length>0;
  const result={property,range:dates,observedAt:new Date().toISOString(),ga:{status:'not configured'},gsc:{status:'not configured'},cf:await cloudflareTraffic(env,property,dates),leads:null,citations:null};
  if((!env.GOOGLE_SERVICE_ACCOUNT_JSON&&!oauthConfigured(env))||(!gaConfigured&&!gscConfigured)) return response(result);
  let token;
  try{token=oauthConfigured(env)?await refreshAccess(env):null;if(!token&&env.GOOGLE_SERVICE_ACCOUNT_JSON)token=await googleToken(env.GOOGLE_SERVICE_ACCOUNT_JSON);if(!token)return response({error:'Connect Google using the owner form'},503)}catch{if(result.cf.status==='ok'){if(gaConfigured)result.ga.status='unavailable';if(gscConfigured)result.gsc.status='unavailable';return response(result);}return response({error:'Google credentials unavailable or invalid; reconnect if needed'},503)}
  const [a,s]=await Promise.allSettled([gaConfigured?ga(gaId,token,dates):null,gscConfigured?gsc(site,token,dates):null]);
  if(gaConfigured) result.ga=a.status==='fulfilled'?a.value:{status:'unavailable',source:'Google Analytics 4'};
  if(gscConfigured) result.gsc=s.status==='fulfilled'?s.value:{status:'unavailable',source:'Search Console'};
  return response(result);
}
