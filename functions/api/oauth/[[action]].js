import {scopes,redirectUri,random,digest,ownerAuthorized,oauthConfigured,seal,open,exchange,saveRefresh} from '../../_lib/tyspace-oauth.js';
const baseHeaders={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow'};
const json=(value,status=200,extra={})=>new Response(JSON.stringify(value),{status,headers:{...baseHeaders,...extra,'Content-Type':'application/json'}});
const cookieName='__Host-tyspace-oauth';
const clearCookie=cookieName+'=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0';
const finish=status=>new Response(null,{status:303,headers:{...baseHeaders,'Set-Cookie':clearCookie,Location:'/measured?oauth='+status}});
export async function onRequest({request,env,params}){
  const url=new URL(request.url),action=Array.isArray(params.action)?params.action.join('/'):params.action;
  if(url.origin!=='https://tyspace.pages.dev')return json({error:'Production callback only'},404);
  if(action==='start'){
    if(request.method!=='POST')return json({error:'Method not allowed'},405);
    if(!await ownerAuthorized(request,env.TYSPACE_OWNER_TOKEN))return json({error:'Owner authentication required'},401);
    if(!oauthConfigured(env))return json({error:'OAuth not configured'},503);
    const state=random(),verifier=random(),challenge=await digest(verifier);
    const sealed=await seal(env,{state,verifier,expires:Date.now()+600000});
    const authorize=new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authorize.search=new URLSearchParams({client_id:env.GOOGLE_OAUTH_CLIENT_ID,redirect_uri:redirectUri,response_type:'code',scope:scopes,access_type:'offline',prompt:'consent',state,code_challenge:challenge,code_challenge_method:'S256'}).toString();
    return json({authorizationUrl:authorize.href},200,{'Set-Cookie':cookieName+'='+sealed+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=600'});
  }
  if(action!=='callback'||request.method!=='GET')return json({error:'Not found'},404);
  if(!oauthConfigured(env)||url.searchParams.has('error'))return finish('failed');
  try{
    const raw=(request.headers.get('Cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='))?.slice(cookieName.length+1);
    if(!raw)return finish('failed');
    const pending=await open(env,raw);
    const code=url.searchParams.get('code'),state=url.searchParams.get('state');
    if(!code||!state||state!==pending.state||pending.expires<Date.now())return finish('failed');
    const tokens=await exchange(env,{grant_type:'authorization_code',code,redirect_uri:redirectUri,code_verifier:pending.verifier});
    if(!tokens.scope||!scopes.split(' ').every(x=>tokens.scope.split(' ').includes(x)))return finish('failed');
    await saveRefresh(env,tokens.refresh_token);
    return finish('connected');
  }catch{return finish('failed');}
}
