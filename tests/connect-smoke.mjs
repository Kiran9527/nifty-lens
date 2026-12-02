import assert from 'node:assert/strict';
const base=process.env.TEST_ORIGIN||'http://localhost:5173';
assert(['localhost','127.0.0.1'].includes(new URL(base).hostname),'Connection smoke tests require a local preview.');
const page=await fetch(base+'/connect');const html=await page.text();assert.equal(page.status,200);assert.match(html,/Connect your Upstox account/);
const login=await fetch(base+'/signin-with-chatgpt?return_to=/connect',{redirect:'manual'}),cookie=login.headers.get('set-cookie').split(';')[0];const headers={Cookie:cookie};
const status=await fetch(base+'/api/broker/status',{headers});const j=await status.json();assert.equal(status.status,200);assert(!('clientSecret' in j));assert(!('encrypted' in j));assert(j.redirectUri?.endsWith('/api/broker/callback'));
console.log('Connection status:',{configured:j.configured,authorized:j.connected,backendReady:j.encryptionReady,liveVerified:j.liveVerified});
if(!j.configured){const start=await fetch(base+'/api/broker/connect',{headers,redirect:'manual'});assert.equal(start.status,302);assert.equal(start.headers.get('location'),'/connect?setup=required');console.log('Missing developer app redirects to guided connection page: OK');}
const stale=await fetch(base+'/api/broker/callback?state=bad&code=bad',{headers,redirect:'manual'});assert.equal(stale.status,302);assert.equal(stale.headers.get('location'),'/connect?error=state');
const denied=await fetch(base+'/api/broker/callback?error=access_denied',{headers,redirect:'manual'});assert.equal(denied.headers.get('location'),'/connect?error=denied');
const anon=await fetch(base+'/api/broker/connect',{redirect:'manual'});assert.equal(anon.status,302);assert.match(anon.headers.get('location'),/signin-with-chatgpt/);
console.log('Login page, private status, callback recovery and sign-in redirects: OK');
