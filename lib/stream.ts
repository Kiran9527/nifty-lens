import {api,selectedInstrument,validateTick} from './broker';
import {decodeFeed,feedBytes} from './protobuf';
import {put,record,audit,db,saveLatestQuote} from './store';
import {newerQuote,type LiveQuote} from './live-candles';
import {refresh} from './service';
import {FIVE,bucket} from './market';
async function upstreamSocket(owner:string){
  const inst=await selectedInstrument(owner),auth=await api(owner,'/v3/feed/market-data-feed/authorize'),url=new URL(auth.authorized_redirect_uri);
  if(inst.segment==='NSE_FO'&&(inst.expiry??0)<=Date.now())throw new Error('The selected F&O contract has expired. Search for a new contract.');
  if(url.protocol!=='wss:'||!url.hostname.endsWith('.upstox.com'))throw new Error('Invalid authorized feed URL');
  if(process.env.APP_SESSION_SECRET){
    const socket=new WebSocket(url.toString());
    await new Promise<void>((resolve,reject)=>{
      const timeout=setTimeout(()=>{socket.close();reject(new Error('Upstox WebSocket timed out.'));},12000);
      socket.addEventListener('open',()=>{clearTimeout(timeout);resolve();},{once:true});
      socket.addEventListener('error',()=>{clearTimeout(timeout);reject(new Error('Upstox WebSocket connection failed.'));},{once:true});
    });
    socket.send(new TextEncoder().encode(JSON.stringify({guid:crypto.randomUUID(),method:'sub',data:{mode:'full',instrumentKeys:[inst.instrument_key]}})));
    return {socket,instrument:inst.instrument_key};
  }
  url.protocol='https:';const response=await fetch(url,{headers:{Upgrade:'websocket'}}),socket=response.webSocket;
  if(!socket)throw new Error(`Upstox WebSocket upgrade failed (HTTP ${response.status})`);socket.accept();
  socket.send(new TextEncoder().encode(JSON.stringify({guid:crypto.randomUUID(),method:'sub',data:{mode:'full',instrumentKeys:[inst.instrument_key]}})));
  return {socket,instrument:inst.instrument_key};
}
// Browser SSE works through both Vite and hosted HTTP routers. The upstream
// transport remains the official Upstox V3 binary WebSocket; no token leaves the server.
export async function openEventStream(owner:string,request:Request){
  const selected=await selectedInstrument(owner),leaseId=crypto.randomUUID(),leaseKey=`${owner}:feed-lease:${selected.instrument_key}`,now=Date.now();
  const claim=await db().prepare("INSERT INTO market_ticks (id,owner,instrument,created_at,payload) VALUES (?,?,'',?,?) ON CONFLICT(id) DO UPDATE SET payload=json_patch(market_ticks.payload,excluded.payload),created_at=excluded.created_at WHERE market_ticks.owner=excluded.owner AND json_extract(market_ticks.payload,'$.expires')<?").bind(leaseKey,owner,now,JSON.stringify({leaseId,expires:now+65000}),now).run();
  const ownsFeed=!!claim.meta.changes;
  const release=()=>db().prepare("DELETE FROM market_ticks WHERE id=? AND owner=? AND json_extract(payload,'$.leaseId')=?").bind(leaseKey,owner,leaseId).run().catch(()=>{});
  let socket:WebSocket|undefined,instrument='';
  if(ownsFeed){try{const upstream=await upstreamSocket(owner);socket=upstream.socket;instrument=upstream.instrument;}catch(e){await release();throw e;}}
  let closed=false,controller:ReadableStreamDefaultController<Uint8Array>,heartbeat:ReturnType<typeof setInterval>,lifetime:ReturnType<typeof setTimeout>,lastTime=0,lastQuote:LiveQuote|null=null,polling=false;
  const encoder=new TextEncoder();
  const stop=()=>{if(closed)return;closed=true;clearInterval(heartbeat);clearTimeout(lifetime);try{socket?.close(1000,'Terminal disconnected');}catch{}if(ownsFeed)void release();try{controller.close();}catch{}};
  const send=(data:unknown)=>{if(closed)return;try{controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));}catch{stop();}};
  const relayStoredQuote=async()=>{if(polling||closed)return;polling=true;try{const q=await record<any>('market_ticks',owner,`${owner}:quote:${selected.instrument_key}`);if(q&&typeof q.price==='number'&&newerQuote(q,lastQuote)){lastQuote=q;lastTime=q.time;send({type:'tick',instrument:selected.instrument_key,...q,transport:'Shared Upstox feed',source:Date.now()-q.time<5000?'LIVE':'DELAYED'});}}catch{}finally{polling=false;}};
  const stream=new ReadableStream<Uint8Array>({start(c){controller=c;send({type:'connected',transport:ownsFeed?'Upstox WebSocket':'Shared Upstox feed'});if(!ownsFeed)void relayStoredQuote();heartbeat=setInterval(()=>{if(closed)return;if(!ownsFeed)void relayStoredQuote();else try{controller.enqueue(encoder.encode(': heartbeat\n\n'));}catch{stop();}},ownsFeed?15000:250);lifetime=setTimeout(stop,ownsFeed?60000:10000);},cancel(){stop();}});
  request.signal.addEventListener('abort',stop,{once:true});if(request.signal.aborted)stop();
  socket?.addEventListener('message',async event=>{const receivedAt=Date.now();try{const bytes=await feedBytes(event.data);if(!bytes)return;const feed=decodeFeed(bytes);for(const tick of feed.ticks){if(tick.instrument!==instrument||!validateTick(tick)||!newerQuote(tick,lastQuote))continue;lastQuote=tick;lastTime=tick.time;send({type:'tick',...tick,transport:'Upstox WebSocket',receivedAt,source:Date.now()-tick.time<5000?'LIVE':'DELAYED'});void saveLatestQuote(owner,instrument,{...tick,receivedAt}).catch(()=>{});}}catch{send({type:'error',message:'Invalid feed packet discarded.'});}});
  socket?.addEventListener('close',stop);socket?.addEventListener('error',stop);
  return new Response(stream,{headers:{'Content-Type':'text/event-stream','Cache-Control':'no-cache, no-transform','X-Accel-Buffering':'no'}});
}
export async function openStream(request:Request,ctx:ExecutionContext){
  const owner=request.headers.get('oai-authenticated-user-id');if(!owner)return new Response('Authentication required',{status:401});
  try{const inst=await selectedInstrument(owner),auth=await api(owner,'/v3/feed/market-data-feed/authorize'),url=new URL(auth.authorized_redirect_uri);if(url.protocol!=='wss:'||!url.hostname.endsWith('.upstox.com'))throw new Error('Invalid authorized feed URL');url.protocol='https:';const res=await fetch(url,{headers:{Upgrade:'websocket'}});const upstream=res.webSocket;if(!upstream)throw new Error('Upstox WebSocket upgrade failed');const pair=new WebSocketPair(),client=pair[0],server=pair[1];server.accept();upstream.accept();let lastTime=0,lastPersist=0,boundary=0,closed=false;
  const close=()=>{if(closed)return;closed=true;try{upstream.close(1000,'Terminal disconnected');}catch{}try{server.close(1000,'Feed closed');}catch{}};
  upstream.send(new TextEncoder().encode(JSON.stringify({guid:crypto.randomUUID(),method:'sub',data:{mode:'full',instrumentKeys:[inst.instrument_key]}})));
  upstream.addEventListener('message',async event=>{try{const bytes=await feedBytes(event.data);if(!bytes)return;const feed=decodeFeed(bytes);for(const t of feed.ticks){if(t.instrument!==inst.instrument_key||!validateTick(t)||t.time<=lastTime)continue;lastTime=t.time;server.send(JSON.stringify({type:'tick',...t,receivedAt:Date.now(),source:Date.now()-t.time<5000?'LIVE':'DELAYED'}));if(Date.now()-lastPersist>2000){lastPersist=Date.now();ctx.waitUntil((async()=>{const old=await record<any>('market_ticks',owner,`${owner}:quote:${inst.instrument_key}`);if(!old||t.time>=old.time)await put('market_ticks',owner,`${owner}:quote:${inst.instrument_key}`,{...t,marketStatus:old?.marketStatus||'Streaming · status unverified',receivedAt:Date.now()});})());}const target=bucket(t.time,5);if(target!==boundary&&Date.now()-target<10000){boundary=target;ctx.waitUntil(refresh(owner).catch(e=>audit(owner,'BOUNDARY_REFRESH_ERROR',{message:String(e)})));}}}catch{server.send(JSON.stringify({type:'error',message:'Invalid feed packet discarded.'}));}});
  upstream.addEventListener('close',close);upstream.addEventListener('error',close);server.addEventListener('close',close);server.addEventListener('error',close);server.addEventListener('message',event=>{if(event.data==='ping')server.send(JSON.stringify({type:'pong'}));});
  return new Response(null,{status:101,webSocket:client});
  }catch(e){await audit(owner,'STREAM_CONNECT_ERROR',{message:String(e)});return Response.json({error:e instanceof Error?e.message:'Feed connection failed'},{status:502});}
}
