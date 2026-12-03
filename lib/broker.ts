import {seal,unseal} from './crypto';
import { env } from 'cloudflare:workers';
import { record,put,remove,audit } from './store';
import { validateCandles,MINUTE,session,type Candle } from './market';
import {normalizeInstruments,findNiftyIndex,selectableInstrument,type Instrument} from './instruments';
export type {Instrument} from './instruments';
export const BROKER='https://api.upstox.com';
export type Connection={encrypted:string;expires:number;connectedAt:number;account:string};
export async function encrypt(value:string){if(!env.TOKEN_ENCRYPTION_KEY)throw new Error('TOKEN_ENCRYPTION_KEY is not configured.');return seal(value,env.TOKEN_ENCRYPTION_KEY);}
export async function decrypt(value:string){if(!env.TOKEN_ENCRYPTION_KEY)throw new Error('TOKEN_ENCRYPTION_KEY is not configured.');return unseal(value,env.TOKEN_ENCRYPTION_KEY);}
export function configured(){return !!(env.UPSTOX_CLIENT_ID&&env.UPSTOX_CLIENT_SECRET&&env.UPSTOX_REDIRECT_URI&&env.TOKEN_ENCRYPTION_KEY);}
export async function brokerConfig(owner:string){if(configured())return {clientId:env.UPSTOX_CLIENT_ID!,clientSecret:env.UPSTOX_CLIENT_SECRET!,redirect:env.UPSTOX_REDIRECT_URI!};const app=await record<{clientId:string;encryptedSecret:string}>('broker_connections',owner,`${owner}:app`);if(!app||!env.TOKEN_ENCRYPTION_KEY||!env.UPSTOX_REDIRECT_URI)return null;return {clientId:app.clientId,clientSecret:await decrypt(app.encryptedSecret),redirect:env.UPSTOX_REDIRECT_URI};}
export async function isConfigured(owner:string){return !!await brokerConfig(owner);}
export async function connectionStatus(owner:string){
  const app=await brokerConfig(owner),connection=await record<Connection>('broker_connections',owner,owner),selected=await record<Instrument>('instruments',owner,`${owner}:selected`),metadata=await record<{instrument:string}>('indicator_values',owner,`${owner}:dataset`),key=selected?.instrument_key||metadata?.instrument,quote=key?.startsWith('NSE_')?(await record<{time:number}>('market_ticks',owner,`${owner}:quote:${key}`))||(key.startsWith('NSE_INDEX|')?await record<{time:number}>('market_ticks',owner,`${owner}:quote`):null):await record<{time:number}>('market_ticks',owner,`${owner}:quote`);
  return {configured:!!app,connected:!!connection&&connection.expires>Date.now(),expires:connection?.expires||null,encryptionReady:!!env.TOKEN_ENCRYPTION_KEY,redirectUri:env.UPSTOX_REDIRECT_URI||null,liveVerified:!!connection&&connection.expires>Date.now()&&!!quote&&Date.now()-quote.time<10000,lastQuoteAt:quote?.time||null};
}
export async function saveApp(owner:string,clientId:string,secret:string){if(!env.TOKEN_ENCRYPTION_KEY||!env.UPSTOX_REDIRECT_URI)throw new Error('Hosting encryption key and redirect URI must be configured first.');await put('broker_connections',owner,`${owner}:app`,{clientId,encryptedSecret:await encrypt(secret)});await remove('broker_connections',owner,owner);await audit(owner,'BROKER_APP_CONFIGURED',{at:Date.now()});}
export async function token(owner:string){const c=await record<Connection>('broker_connections',owner,owner);if(!c)throw new Error('Connect Upstox first.');if(c.expires<=Date.now())throw new Error('Upstox token expired. Reconnect your account.');return decrypt(c.encrypted);}
export async function api(owner:string,path:string){const t=await token(owner);const res=await fetch(BROKER+path,{headers:{Authorization:`Bearer ${t}`,Accept:'application/json'},signal:AbortSignal.timeout(12000)});if(res.status===401){await remove('broker_connections',owner,owner);await audit(owner,'TOKEN_EXPIRED',{path});throw new Error('Upstox session expired; reconnect.');}if(!res.ok){await audit(owner,'UPSTOX_ERROR',{path:path.split('?')[0],status:res.status});throw new Error(res.status===429?'Upstox rate limit reached. Retry after cooldown.':`Upstox request failed (${res.status}).`);}const data=await res.json() as {status:string;data:unknown};if(data.status!=='success')throw new Error('Upstox did not return success.');return data.data as Record<string,any>;}
export async function exchange(owner:string,code:string){const config=await brokerConfig(owner);if(!config)throw new Error('Broker app is not configured.');const response=await fetch(`${BROKER}/v2/login/authorization/token`,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},body:new URLSearchParams({code,client_id:config.clientId,client_secret:config.clientSecret,redirect_uri:config.redirect,grant_type:'authorization_code'}),signal:AbortSignal.timeout(12000)});if(!response.ok)throw new Error('Upstox token exchange failed. Start connection again.');const data=await response.json() as {access_token:string;user_id?:string};if(!data.access_token)throw new Error('Token missing from Upstox response.');const tomorrow=new Date(Date.now()+19800000);tomorrow.setUTCHours(3,30,0,0);if(tomorrow.getTime()-19800000<=Date.now())tomorrow.setUTCDate(tomorrow.getUTCDate()+1);await put('broker_connections',owner,owner,{encrypted:await encrypt(data.access_token),expires:tomorrow.getTime()-19800000,connectedAt:Date.now(),account:data.user_id||'Upstox account'});await audit(owner,'BROKER_CONNECTED',{at:Date.now()});}
export async function searchInstruments(owner:string,query:string,segments='INDEX,EQ,FO',instrumentType?:'FUT'|'CE'|'PE'){
  const params=new URLSearchParams({query:query.slice(0,50),exchanges:'NSE',segments,records:'30',page_number:'1'});
  if(instrumentType)params.set('instrument_types',instrumentType);
  return normalizeInstruments(await api(owner,`/v2/instruments/search?${params}`));
}
export async function indexInstrument(owner:string){
  const cached=await record<{at:number;item:Instrument}>('instruments',owner,`${owner}:verified-index`);
  if(cached&&Date.now()-cached.at<86400000)return findNiftyIndex([cached.item]);
  const index=findNiftyIndex(await searchInstruments(owner,'NIFTY 50','INDEX'));
  await put('instruments',owner,`${owner}:verified-index`,{at:Date.now(),item:index,source:'Official Upstox Instrument Search API'});
  return index;
}
export async function selectedInstrument(owner:string):Promise<Instrument>{
  const saved=await record<Instrument>('instruments',owner,`${owner}:selected`);
  return saved||indexInstrument(owner);
}
export async function selectInstrument(owner:string,key:string,searchQuery?:string,instrumentType?:'FUT'|'CE'|'PE'):Promise<Instrument>{
  if(!/^NSE_(EQ|INDEX|FO)\|.{3,100}$/.test(key))throw new Error('Choose a verified NSE stock, F&O contract or the NIFTY 50 index.');
  const current=await selectedInstrument(owner);
  const segment=key.startsWith('NSE_EQ|')?'EQ':key.startsWith('NSE_FO|')?'FO':'INDEX';
  const query=segment==='INDEX'?'NIFTY 50':segment==='EQ'?key.slice('NSE_EQ|'.length):searchQuery?.trim()||'';
  if(segment==='FO'&&(query.length<2||query.length>50||!instrumentType))throw new Error('Search for the F&O contract again before selecting it.');
  const matches=current.instrument_key===key?[current]:await searchInstruments(owner,query,segment,instrumentType);
  const instrument=selectableInstrument(matches,key);
  if(instrument?.segment==='NSE_FO'&&instrument.instrument_type!==instrumentType)throw new Error('The F&O contract type changed. Search again.');
  if(!instrument)throw new Error('The selected instrument could not be verified with Upstox. Search again.');
  await put('instruments',owner,`${owner}:selected`,instrument);
  await put('indicator_values',owner,`${owner}:dataset`,{instrument:key,label:instrument.segment==='NSE_FO'?instrument.trading_symbol:instrument.name,provider:'Upstox',segment:instrument.segment,instrumentType:instrument.instrument_type,tradingSymbol:instrument.trading_symbol,lotSize:instrument.lot_size||1,expiry:instrument.expiry||null});
  await audit(owner,'INSTRUMENT_SELECTED',{instrument:key});
  return instrument;
}
export async function master(owner:string){
  const cached=await record<{at:number;items:Instrument[]}>('instruments',owner,`${owner}:master`);if(cached&&Date.now()-cached.at<86400000)return cached.items;
  let items:Instrument[],source='Official NSE master';
  try{
    const response=await fetch('https://assets.upstox.com/market-quote/instruments/exchange/NSE.json.gz',{signal:AbortSignal.timeout(12000)});if(!response.ok)throw new Error(`Instrument download returned HTTP ${response.status}.`);
    let bytes=new Uint8Array(await response.arrayBuffer());if(bytes[0]===31&&bytes[1]===139)bytes=new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
    items=normalizeInstruments(JSON.parse(new TextDecoder().decode(bytes))).filter(x=>x.segment==='NSE_INDEX'||(x.segment==='NSE_FO'&&/NIFTY/i.test(x.name)&&!/BANK|FIN|MID|NEXT/i.test(x.name)));
    findNiftyIndex(items);
  }catch(e){
    await audit(owner,'INSTRUMENT_MASTER_FALLBACK',{message:e instanceof Error?e.message:'Instrument download unavailable'});
    const [index,derivatives]=await Promise.all([indexInstrument(owner),searchInstruments(owner,'NIFTY','FO')]);items=[index,...derivatives];source='Official Upstox Instrument Search API · filtered results';
  }
  await put('instruments',owner,`${owner}:master`,{at:Date.now(),items,source});return items;
}
export function brokerCandles(raw:unknown,now=Date.now()):Candle[]{if(!Array.isArray(raw))throw new Error('Invalid candle response');return validateCandles(raw.map((r:any[])=>({time:Date.parse(r[0]),open:r[1],high:r[2],low:r[3],close:r[4],volume:r[5]>0?r[5]:null,complete:Date.parse(r[0])+MINUTE<=now})),now).filter(c=>session(c.time));}
export function validateTick(t:{price:number;time:number},now=Date.now()){return Number.isFinite(t.price)&&t.price>0&&Number.isSafeInteger(t.time)&&t.time<=now+10000&&t.time>now-86400000;}
