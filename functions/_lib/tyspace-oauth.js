// Tyspace owner-only Google OAuth. Never return or log OAuth tokens.
const encoder = new TextEncoder(), decoder = new TextDecoder();
export const scopes = 'https://www.googleapis.com/auth/analytics.readonly https://www.googleapis.com/auth/webmasters.readonly';
export const redirectUri = 'https://tyspace.pages.dev/api/oauth/callback';
export const b64 = a=>btoa(String.fromCharCode(...a)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const unb64=v=>Uint8Array.from(atob(v.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-v.length%4)%4)),c=>c.charCodeAt(0));
export const random=()=>b64(crypto.getRandomValues(new Uint8Array(32)));
export const digest=async s=>b64(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(s))));
export async function ownerAuthorized(req,secret){
  if(typeof secret!=='string'||secret.length<32)return false;
  const [a,b]=await Promise.all([req.headers.get('Authorization')||'','Bearer '+secret].map(digest));
  let diff=0; for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);return diff===0;
}
export function oauthConfigured(env){return !!(env.TYSPACE_AUTH&&env.GOOGLE_OAUTH_CLIENT_ID&&env.GOOGLE_OAUTH_CLIENT_SECRET&&typeof env.TYSPACE_OAUTH_ENCRYPTION_KEY==='string'&&env.TYSPACE_OAUTH_ENCRYPTION_KEY.length>=32);}
async function key(env){return crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',encoder.encode(env.TYSPACE_OAUTH_ENCRYPTION_KEY)),{name:'AES-GCM'},false,['encrypt','decrypt']);}
export async function seal(env,value){const iv=crypto.getRandomValues(new Uint8Array(12));const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(env),encoder.encode(JSON.stringify(value)));return b64(iv)+'.'+b64(new Uint8Array(ciphertext));}
export async function open(env,value){const [iv,data]=value.split('.');return JSON.parse(decoder.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:unb64(iv)},await key(env),unb64(data))));}
export async function exchange(env,params){const body=new URLSearchParams({...params,client_id:env.GOOGLE_OAUTH_CLIENT_ID,client_secret:env.GOOGLE_OAUTH_CLIENT_SECRET});
  const result=await fetch('https://oauth2.googleapis.com/token',{method:'POST',body});
  if(!result.ok)throw Error('Google OAuth exchange failed');return result.json();}
const keyName='google-oauth-refresh-v1';
export async function saveRefresh(env,refresh){if(typeof refresh!=='string'||!refresh)throw Error('Refresh token missing');await env.TYSPACE_AUTH.put(keyName,await seal(env,{refresh}));}
export async function refreshAccess(env){const encrypted=await env.TYSPACE_AUTH.get(keyName);if(!encrypted)return null;const {refresh}=await open(env,encrypted);
  const value=await exchange(env,{grant_type:'refresh_token',refresh_token:refresh});if(typeof value.access_token!=='string'||!value.access_token)throw Error('Access token missing');return value.access_token;}
