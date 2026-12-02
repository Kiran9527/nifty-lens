import {strict as assert} from 'node:assert';
const base=process.env.TEST_ORIGIN||'http://127.0.0.1:5173';
assert(['localhost','127.0.0.1'].includes(new URL(base).hostname),'Smoke tests only run against local previews.');
const login=await fetch(base+'/signin-with-chatgpt?return_to=/',{redirect:'manual'}),cookie=login.headers.get('set-cookie').split(';')[0],headers={Cookie:cookie,Origin:base,'Content-Type':'application/json'};
async function get(path){const r=await fetch(base+path,{headers});return [r,await r.json()];}
async function post(path,body={}){const r=await fetch(base+path,{method:'POST',headers,body:JSON.stringify(body)});return [r,await r.json()];}
const [unauth]=await get('/api/snapshot?mode=real');assert.equal(unauth.status,200);
const denied=await fetch(base+'/api/settings',{method:'POST',headers:{...headers,Origin:'https://wrong.example'},body:'{}'});assert.equal(denied.status,403);
const [,demo]=await get('/api/snapshot?mode=demo');assert(demo.forecast);console.log('Demo indicators and forecast: OK');
const [validated,v]=await post('/api/validate?mode=demo');assert.equal(validated.status,200,JSON.stringify(v));assert(v.metrics.n>=100);console.log('Walk-forward persisted:',v.metrics.n);
const [,before]=await get('/api/snapshot?mode=demo');assert(before.validation.metrics.n>=100);const [ref,references]=await post('/api/paper/references?mode=demo',{instrument:'DEMO',side:'BUY'});assert.equal(ref.status,200,JSON.stringify(references));
const [opened,trade]=await post('/api/paper?mode=demo',{instrument:'DEMO',side:'BUY',quantity:1,stop:before.quote.price-10,target:before.quote.price+20});assert.equal(opened.status,200,JSON.stringify(trade));
const [advanced,res]=await post('/api/paper/advance?mode=demo');assert.equal(advanced.status,200,JSON.stringify(res));
const [,after]=await get('/api/snapshot?mode=demo');const original=after.history.find(f=>f.id===before.forecast.id);assert(original);assert.equal(original.high,before.forecast.high);assert(original.result);console.log('Immutable demo forecast evaluated after replay: OK');
const t=after.trades.find(t=>t.id===trade.id);if(t.status==='OPEN'){const [close,c]=await post('/api/paper/close?mode=demo',{id:trade.id});assert.equal(close.status,200,JSON.stringify(c));assert.equal(c.status,'CLOSED');assert(c.costs>0);}console.log('Paper entry, risk references, replay and close: OK');
const invalid=await post('/api/paper?mode=demo',{instrument:'DEMO',side:'BUY',quantity:100000,stop:1,target:999999});assert.equal(invalid[0].status,400);
const order=await post('/api/orders',{});assert.equal(order[0].status,403);console.log('Live orders locked: OK');
const report=await fetch(base+'/api/report?mode=demo&period=weekly',{headers});assert.equal(report.status,200);assert.match(await report.text(),/net_pnl/);console.log('CSV report: OK');
const noAuth=await fetch(base+'/api/snapshot?mode=real');assert.equal(noAuth.status,401);console.log('Authentication and CSRF guards: OK');
