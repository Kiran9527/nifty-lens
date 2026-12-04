import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {randomBytes,randomUUID,pbkdf2Sync} from 'node:crypto';
import {createServer} from 'node:net';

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
  const report=await fetch(`${base}/api/report/today`,{headers:{Cookie:cookie.split(';')[0]}});
  assert.equal(report.status,200,`Today report returned ${report.status}: ${report.ok?'':await report.text()}`);
  assert.match(report.headers.get('content-type')||'',/spreadsheetml/);
  const bytes=new Uint8Array(await report.arrayBuffer());
  assert.equal(String.fromCharCode(...bytes.slice(0,2)),'PK');
  console.log('Vercel smoke passed: guarded API, owner login, Turso-backed demo snapshot and Excel report.');
}finally{
  child.kill();
}
