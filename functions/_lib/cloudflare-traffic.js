// This adapter reads only fixed, owner-configured Cloudflare RUM sites.
const mapping={rankops:['CF_RANKOPS_SITE_TAG','rankops.net'],land:['CF_LAND_SITE_TAG','buy-sell.land'],dust:['CF_DUST_SITE_TAG','fatherdust.com']};
const source='Cloudflare Web Analytics (RUM)';
function validTag(value){return typeof value==='string'&&/^[a-f0-9]{32}$/i.test(value);}
export async function cloudflareTraffic(env,property,{start,end}){
  const cfg=mapping[property];
  if(!cfg||!env.CF_ANALYTICS_TOKEN||!validTag(env.CF_ANALYTICS_ACCOUNT_ID)||!validTag(env[cfg[0]]))return {source,status:'not configured'};
  const query='query Traffic($account:String!,$site:String!,$host:String!,$from:Time!,$to:Time!){viewer{accounts(filter:{accountTag:$account}){rumPageloadEventsAdaptiveGroups(limit:8,filter:{siteTag:$site,requestHost:$host,datetime_geq:$from,datetime_lt:$to,bot:0},orderBy:[date_ASC]){dimensions{date} count sum{visits}}}}}';
  const endExclusive=new Date(end+'T00:00:00Z');endExclusive.setUTCDate(endExclusive.getUTCDate()+1);
  const periods=[];let current=new Date(start+'T00:00:00Z');while(current<endExclusive){const stop=new Date(current);stop.setUTCDate(stop.getUTCDate()+7);if(stop>endExclusive)stop.setTime(endExclusive.getTime());periods.push([current.toISOString(),stop.toISOString()]);current=stop;}
  try{
    const batches=await Promise.all(periods.map(async([from,to])=>{
      const result=await fetch('https://api.cloudflare.com/client/v4/graphql',{method:'POST',headers:{Authorization:'Bearer '+env.CF_ANALYTICS_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({query,variables:{account:env.CF_ANALYTICS_ACCOUNT_ID,site:env[cfg[0]],host:cfg[1],from,to}})});
      if(!result.ok)throw Error('Cloudflare source request failed');const data=await result.json();
      const rows=data?.data?.viewer?.accounts?.[0]?.rumPageloadEventsAdaptiveGroups;
      if(data.errors?.length||!Array.isArray(rows))throw Error('Cloudflare source unavailable');
      return rows.map(row=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(row.dimensions?.date)||!Number.isFinite(row.count)||!Number.isFinite(row.sum?.visits))throw Error('Invalid source data');return {date:row.dimensions.date,views:row.count,visits:row.sum.visits};});
    }));
    const daily=batches.flat().sort((a,b)=>a.date.localeCompare(b.date));
    return {source,status:'ok',host:cfg[1],timeZone:'UTC',totals:daily.reduce((a,r)=>({visits:a.visits+r.visits,views:a.views+r.views}),{visits:0,views:0}),daily};
  }catch{return {source,status:'unavailable'};}
}
