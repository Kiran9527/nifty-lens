import {api,indexInstrument,validateTick} from './broker';
import {decodeFeed} from './protobuf';
import {put,record,audit} from './store';
import {refresh} from './service';
import {FIVE,bucket} from './market';
export async function openStream(request:Request,ctx:ExecutionContext){
  const owner=request.headers.get('oai-authenticated-user-id');if(!owner)return new Response('Authentication required',{status:401});
  try{const inst=await indexInstrument(owner),auth=await api(owner,'/v3/feed/market-data-feed/authorize'),url=new URL(auth.authorized_redirect_uri);if(url.protocol!=='wss:'||!url.hostname.endsWith('.upstox.com'))throw new Error('Invalid authorized feed URL');url.protocol='https:';const res=await fetch(url,{headers:{Upgrade:'websocket'}});const upstream=res.webSocket;if(!upstream)throw new Error('Upstox WebSocket upgrade failed');const pair=new WebSocketPair(),client=pair[0],server=pair[1];server.accept();upstream.accept();let lastTime=0,lastPersist=0,boundary=0,closed=false;
  const close=()=>{if(closed)return;closed=true;try{upstream.close(1000,'Terminal disconnected');}catch{}try{server.close(1000,'Feed closed');}catch{}};
  upstream.send(new TextEncoder().encode(JSON.stringify({guid:crypto.randomUUID(),method:'sub',data:{mode:'full',instrumentKeys:[inst.instrument_key]}})));
  upstream.addEventListener('message',event=>{try{if(!(event.data instanceof ArrayBuffer))return;const feed=decodeFeed(new Uint8Array(event.data));for(const t of feed.ticks){if(t.instrument!==inst.instrument_key||!validateTick(t)||t.time<=lastTime)continue;lastTime=t.time;server.send(JSON.stringify({type:'tick',...t,receivedAt:Date.now(),source:Date.now()-t.time<5000?'LIVE':'DELAYED'}));if(Date.now()-lastPersist>2000){lastPersist=Date.now();ctx.waitUntil((async()=>{const old=await record<any>('market_ticks',owner,`${owner}:quote`);if(!old||t.time>=old.time)await put('market_ticks',owner,`${owner}:quote`,{...t,marketStatus:old?.marketStatus||'Streaming · status unverified',receivedAt:Date.now()});})());}const target=bucket(t.time,5);if(target!==boundary&&Date.now()-target<10000){boundary=target;ctx.waitUntil(refresh(owner).catch(e=>audit(owner,'BOUNDARY_REFRESH_ERROR',{message:String(e)})));}}}catch{server.send(JSON.stringify({type:'error',message:'Invalid feed packet discarded.'}));}});
  upstream.addEventListener('close',close);upstream.addEventListener('error',close);server.addEventListener('close',close);server.addEventListener('error',close);server.addEventListener('message',event=>{if(event.data==='ping')server.send(JSON.stringify({type:'pong'}));});
  return new Response(null,{status:101,webSocket:client});
  }catch(e){await audit(owner,'STREAM_CONNECT_ERROR',{message:String(e)});return Response.json({error:e instanceof Error?e.message:'Feed connection failed'},{status:502});}
}
