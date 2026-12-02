import assert from 'node:assert/strict';
const base=process.env.TEST_ORIGIN||'http://localhost:5173';
assert(['localhost','127.0.0.1'].includes(new URL(base).hostname),'Live smoke tests require a local preview.');
if(process.env.RUN_LIVE_SMOKE!=='1')throw new Error('Set RUN_LIVE_SMOKE=1 to test an already authorized local market-data session.');
const login=await fetch(base+'/signin-with-chatgpt?return_to=/',{redirect:'manual'}),cookie=login.headers.get('set-cookie')?.split(';')[0],headers={Cookie:cookie||'',Origin:base,'Content-Type':'application/json'};
const status=await fetch(base+'/api/broker/status',{headers}).then(r=>r.json());assert(status.connected,'Authorize your own Upstox account first.');
const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),20000);let ticks=0,last=0;
try{
 const response=await fetch(base+'/api/stream/events',{headers,signal:controller.signal});assert.equal(response.status,200);assert.match(response.headers.get('content-type'),/text\/event-stream/);
 const reader=response.body.getReader();let buffer='';
 for(;;){const {value,done}=await reader.read();if(done)break;buffer+=new TextDecoder().decode(value);const lines=buffer.split('\n');buffer=lines.pop();for(const line of lines)if(line.startsWith('data: ')){const tick=JSON.parse(line.slice(6));if(tick.type==='tick'){assert(tick.price>0&&Number.isFinite(tick.price));assert(tick.time>last);assert(Date.now()-tick.time<10000);last=tick.time;ticks++;console.log(`Verified fresh streamed quote ${ticks}`);}}if(ticks>=3){await reader.cancel();break;}}
 assert(ticks>=3,'Expected at least three sequential provider updates.');
}finally{clearTimeout(timeout);controller.abort();}
const response=await fetch(base+'/api/snapshot?mode=real',{headers}),snapshot=await response.json();assert.equal(response.status,200);assert.equal(snapshot.source,'LIVE');assert(snapshot.minutes.length>0);console.log(`LIVE data verified; ${snapshot.minutes.length} actual one-minute candles loaded.`);
