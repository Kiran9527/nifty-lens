const cookieName='nifty_owner_session';
const duration=7*86400000;
const encoder=new TextEncoder();
const b64=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const unb64=(value:string)=>Uint8Array.from(atob(value.replaceAll('-','+').replaceAll('_','/')+'='.repeat((4-value.length%4)%4)),c=>c.charCodeAt(0));
const hex=(value:string)=>Uint8Array.from(value.match(/.{2}/g)||[],x=>parseInt(x,16));
const owner=()=>process.env.APP_OWNER_ID||'vercel-owner';

async function sessionKey(){
  const raw=process.env.APP_SESSION_SECRET;
  if(!raw)throw new Error('APP_SESSION_SECRET is not configured.');
  const bytes=unb64(raw);
  if(bytes.length<32)throw new Error('APP_SESSION_SECRET must contain at least 32 random bytes.');
  return crypto.subtle.importKey('raw',bytes,{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
}

export async function verifyOwnerPassword(password:string){
  const value=process.env.APP_PASSWORD_HASH;
  if(!value||!password||password.length>256)return false;
  const [salt,expected]=value.split(':');
  if(!salt||!expected||!/^[0-9a-f]{32}$/i.test(salt)||!/^[0-9a-f]{64}$/i.test(expected))return false;
  const key=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits']);
  const actual=new Uint8Array(await crypto.subtle.deriveBits({name:'PBKDF2',salt:hex(salt),iterations:210000,hash:'SHA-256'},key,256));
  const wanted=hex(expected);let difference=0;
  for(let i=0;i<32;i++)difference|=actual[i]^wanted[i];
  return difference===0;
}

export async function makeOwnerCookie(){
  const payload=b64(encoder.encode(JSON.stringify({v:1,owner:owner(),expires:Date.now()+duration})));
  const signature=new Uint8Array(await crypto.subtle.sign('HMAC',await sessionKey(),encoder.encode(payload)));
  return `${cookieName}=${payload}.${b64(signature)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${duration/1000}`;
}

export async function ownerFromCookie(header:string|null){
  const token=header?.split(';').map(x=>x.trim()).find(x=>x.startsWith(`${cookieName}=`))?.slice(cookieName.length+1);
  if(!token)return null;
  try{
    const [payload,signature]=token.split('.');
    if(!payload||!signature)return null;
    const valid=await crypto.subtle.verify('HMAC',await sessionKey(),unb64(signature),encoder.encode(payload));
    if(!valid)return null;
    const data=JSON.parse(new TextDecoder().decode(unb64(payload))) as {v:number;owner:string;expires:number};
    return data.v===1&&data.owner===owner()&&data.expires>Date.now()?data.owner:null;
  }catch{return null;}
}

export const clearOwnerCookie=`${cookieName}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;

export function safeReturnPath(value:string,origin:string){
  if(!value.startsWith('/')||value.startsWith('//')||value.includes('\\'))return '/';
  try{const url=new URL(value,origin);return url.origin===origin&&url.pathname!=='/login'?`${url.pathname}${url.search}${url.hash}`:'/';}
  catch{return '/';}
}
