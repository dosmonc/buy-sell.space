import assert from 'node:assert/strict';
import {onRequest} from '../functions/api/measured.js';
const token='x'.repeat(64);
const env={TYSPACE_OWNER_TOKEN:token,GA4_RANKOPS_ID:'499148494'};
const req=(query='',auth='',method='GET')=>new Request('https://example.test/api/measured'+query,{method,headers:auth?{Authorization:'Bearer '+auth}:{}});
let r=await onRequest({request:req(),env}); assert.equal(r.status,401); assert.equal(r.headers.get('Cache-Control'),'private, no-store');
r=await onRequest({request:req('',token),env:{}});assert.equal(r.status,401);
r=await onRequest({request:req('',token,'POST'),env});assert.equal(r.status,405);
r=await onRequest({request:req('?property=__proto__',token),env});assert.equal(r.status,400);
r=await onRequest({request:req('?days=365',token),env});assert.equal(r.status,400);
r=await onRequest({request:req('?property=rankops&days=30',token),env});assert.equal(r.status,200);const body=await r.json();assert.equal(body.ga.status,'not configured');assert.equal(body.leads,null);assert.equal(body.citations,null);assert.equal(new Date(body.range.end)-new Date(body.range.start),29*86400000);
r=await onRequest({request:req('',token),env:{...env,GOOGLE_SERVICE_ACCOUNT_JSON:'bad'}});assert.equal(r.status,503);
console.log('Owner authentication, fail-closed configuration, method, range and missing metrics verified.');

import {cloudflareTraffic} from '../functions/_lib/cloudflare-traffic.js';
const cfEnv={CF_ANALYTICS_TOKEN:'fake-test-token',CF_ANALYTICS_ACCOUNT_ID:'a'.repeat(32),CF_LAND_SITE_TAG:'b'.repeat(32)};
assert.equal((await cloudflareTraffic({},'land',{start:'2026-12-01',end:'2026-12-02'})).status,'not configured');
const originalFetch=globalThis.fetch;try{let calls=0;globalThis.fetch=async(url,options)=>{calls++;assert.equal(url,'https://api.cloudflare.com/client/v4/graphql');let input=JSON.parse(options.body);assert.equal(input.variables.host,'buy-sell.land');assert.equal(input.variables.site,'b'.repeat(32));assert.equal(options.headers.Authorization,'Bearer fake-test-token');return Response.json({data:{viewer:{accounts:[{rumPageloadEventsAdaptiveGroups:[{dimensions:{date:'2026-12-01'},count:10,sum:{visits:8}}]}]}}});};const data=await cloudflareTraffic(cfEnv,'land',{start:'2026-12-01',end:'2026-12-07'});assert.equal(calls,1);assert.equal(data.status,'ok');assert.deepEqual(data.totals,{visits:8,views:10});assert.ok(!JSON.stringify(data).includes('fake-test-token'));globalThis.fetch=async()=>Response.json({errors:[{message:'not authorized'}]});assert.equal((await cloudflareTraffic(cfEnv,'land',{start:'2026-12-01',end:'2026-12-07'})).status,'unavailable');}finally{globalThis.fetch=originalFetch;}
console.log('Cloudflare adapter scope, dates, credential isolation, aggregation and error handling verified.');
