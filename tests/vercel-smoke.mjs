import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {randomBytes,randomUUID,pbkdf2Sync} from 'node:crypto';
import {createServer} from 'node:net';
import {createClient} from '@libsql/client';
import ExcelJS from 'exceljs';

const salt=randomBytes(16),password=`test-${randomUUID()}`;
const environment={...process.env,
  VERCEL:'1',
  TURSO_DATABASE_URL:`file:tmp/vercel-smoke-${randomUUID()}.db`,
  APP_OWNER_ID:'smoke-owner',
  APP_PASSWORD_HASH:`${salt.toString('hex')}:${pbkdf2Sync(password,salt,210000,32,'sha256').toString('hex')}`,
  APP_SESSION_SECRET:randomBytes(32).toString('base64'),
};
const init=spawnSync(process.execPath,['scripts/init-turso.mjs'],{env:environment,encoding:'utf8'});
assert.equal(init.status,0,init.stderr||init.stdout);
const port=await new Promise((resolve,reject)=>{
  const server=createServer();
  server.once('error',reject);
  server.listen(0,'127.0.0.1',()=>{const address=server.address();server.close(()=>resolve(address.port));});
});
const base=`http://localhost:${port}`;
const child=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-p',String(port)],{env:environment,stdio:'ignore'});
try{
  let ready=false;
  for(let attempt=0;attempt<100;attempt++){
    if(child.exitCode!==null)throw new Error(`Next.js exited: ${child.exitCode}`);
    try{const response=await fetch(`${base}/login`);if(response.ok){ready=true;break;}}catch{}
    await new Promise(resolve=>setTimeout(resolve,200));
  }
  assert.ok(ready,'Next.js did not start');
  const forged=await fetch(`${base}/api/snapshot?mode=demo`,{headers:{'oai-authenticated-user-id':'forged','oai-authenticated-user-email':'forged@example.com'}});
  assert.equal(forged.status,401,'Vercel must reject Site authentication headers');
  const login=await fetch(`${base}/api/owner-login`,{method:'POST',redirect:'manual',headers:{Origin:base,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({password,return_to:'/'})});
  assert.equal(login.status,303);
  const cookie=login.headers.get('set-cookie');assert.match(cookie,/HttpOnly; Secure; SameSite=Lax/);
  const snapshot=await fetch(`${base}/api/snapshot?mode=demo`,{headers:{Cookie:cookie.split(';')[0]}});
  if(snapshot.status!==200)throw new Error(`Demo snapshot returned ${snapshot.status}: ${await snapshot.text()}`);
  const data=await snapshot.json();
  assert.equal(data.source,'DEMO');
  const bigMove=await fetch(`${base}/api/big-move?mode=demo`,{headers:{Cookie:cookie.split(';')[0]}});
  assert.equal(bigMove.status,200);
  const bigMoveData=await bigMove.json();
  assert.equal(bigMoveData.basis,null);
  assert.match(bigMoveData.reason,/option/);
  const smokeDate=new Date(Date.now()+19800000).toISOString().slice(0,10),smokeTarget=Date.parse(`${smokeDate}T04:30:00Z`);
  const smokeMoment={kind:'Big movement buy moment',instrument:'NSE_FO|smoke',label:'Smoke option CE',target:smokeTarget,confirmedAt:smokeTarget+123000,quotePrice:108,buyAbove:106,stop:98,targets:[116,126,136,146],strength:'Strong',source:'Client-observed live quote'};
  const smokeDb=createClient({url:environment.TURSO_DATABASE_URL});
  await smokeDb.execute({sql:'INSERT INTO strategy_signals (id,owner,instrument,created_at,payload) VALUES (?,?,?,?,?)',args:[`smoke-owner:big-move-buy:${smokeMoment.instrument}:${smokeMoment.target}`,'smoke-owner',smokeMoment.instrument,smokeMoment.confirmedAt,JSON.stringify(smokeMoment)]});
  await smokeDb.execute({sql:'INSERT INTO candles (id,owner,instrument,source,time,interval,open,high,low,close,volume,complete) VALUES (?,?,?,?,?,1,?,?,?,?,?,1)',args:['smoke-later-candle','smoke-owner',smokeMoment.instrument,'real',smokeTarget+180000,110,120,109,118,100]});
  smokeDb.close();
  const repeated=await fetch(`${base}/api/big-move/confirm`,{method:'POST',headers:{Cookie:cookie.split(';')[0],Origin:base,'Content-Type':'application/json'},body:JSON.stringify({instrument:smokeMoment.instrument,target:smokeMoment.target,quoteTime:smokeMoment.confirmedAt,quotePrice:smokeMoment.quotePrice})});
  assert.equal(repeated.status,200);
  assert.equal((await repeated.json()).confirmedAt,smokeMoment.confirmedAt);
  const report=await fetch(`${base}/api/report/today`,{headers:{Cookie:cookie.split(';')[0]}});
  assert.equal(report.status,200,`Today report returned ${report.status}: ${report.ok?'':await report.text()}`);
  assert.match(report.headers.get('content-type')||'',/spreadsheetml/);
  const bytes=new Uint8Array(await report.arrayBuffer());
  assert.equal(String.fromCharCode(...bytes.slice(0,2)),'PK');
  const workbook=new ExcelJS.Workbook();await workbook.xlsx.load(Buffer.from(bytes));
  assert.equal(workbook.getWorksheet('Buy moments').getCell('B2').value,'Smoke option CE');
  assert.equal(workbook.getWorksheet('Buy moments').getCell('E2').value,108);
  assert.equal(workbook.getWorksheet('Buy moments').getCell('P2').value,120);
  assert.equal(workbook.getWorksheet('Buy moments').getCell('Q2').value,12);
  assert.equal(workbook.getWorksheet('Buy moments').rowCount,2);
  console.log('Vercel smoke passed: guarded API, owner login, Turso-backed demo snapshot and Excel report.');
}finally{
  child.kill();
}
