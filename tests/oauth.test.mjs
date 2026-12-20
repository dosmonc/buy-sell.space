import assert from 'node:assert/strict';
import {onRequest} from '../functions/api/oauth/[[action]].js';
import {seal,open,saveRefresh,refreshAccess} from '../functions/_lib/tyspace-oauth.js';
let value;const env={TYSPACE_OWNER_TOKEN:'a'.repeat(64),TYSPACE_OAUTH_ENCRYPTION_KEY:'b'.repeat(64),GOOGLE_OAUTH_CLIENT_ID:'test-client',GOOGLE_OAUTH_CLIENT_SECRET:'test-secret',TYSPACE_AUTH:{get:async()=>value,put:async(_,v)=>{value=v;}}};
const call=(action,options={},query='')=>onRequest({request:new Request('https://tyspace.pages.dev/api/oauth/'+action+query,options),env,params:{action:[action]}});
assert.equal((await call('start',{method:'POST'})).status,401);
assert.equal((await call('start')).status,405);
assert.equal((await call('callback',{},'?code=test&state=bad')).status,303);
const start=await call('start',{method:'POST',headers:{Authorization:'Bearer '+env.TYSPACE_OWNER_TOKEN}});
assert.equal(start.status,200);const {authorizationUrl}=await start.json();const u=new URL(authorizationUrl);assert.equal(u.origin,'https://accounts.google.com');assert.equal(u.searchParams.get('code_challenge_method'),'S256');assert.equal(u.searchParams.get('redirect_uri'),'https://tyspace.pages.dev/api/oauth/callback');
const cookie=start.headers.get('Set-Cookie');assert.match(cookie,/HttpOnly/);assert.match(cookie,/Secure/);
const sealed=await seal(env,{hello:'world'});assert.deepEqual(await open(env,sealed),{hello:'world'});
await saveRefresh(env,'test-refresh');assert.ok(!value.includes('test-refresh'));assert.deepEqual(await open(env,value),{refresh:'test-refresh'});
const old=globalThis.fetch;try{globalThis.fetch=async(url,opts)=>{assert.equal(url,'https://oauth2.googleapis.com/token');assert.equal(opts.body.get('refresh_token'),'test-refresh');return Response.json({access_token:'test-access'});};assert.equal(await refreshAccess(env),'test-access');}finally{globalThis.fetch=old;}
console.log('OAuth owner-only start, state cookie, PKCE and encryption verified.');
