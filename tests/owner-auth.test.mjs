import assert from 'node:assert/strict';
import test from 'node:test';
import {randomBytes,pbkdf2Sync} from 'node:crypto';
import {makeOwnerCookie,ownerFromCookie,safeReturnPath,verifyOwnerPassword} from '../tmp/owner-auth.mjs';

test('owner password and signed cookie reject wrong credentials and tampering',async()=>{
  const password='local-test-password',salt=randomBytes(16),secret=randomBytes(32);
  process.env.APP_PASSWORD_HASH=`${salt.toString('hex')}:${pbkdf2Sync(password,salt,210000,32,'sha256').toString('hex')}`;
  process.env.APP_SESSION_SECRET=secret.toString('base64');
  process.env.APP_OWNER_ID='test-owner';
  assert.equal(await verifyOwnerPassword(password),true);
  assert.equal(await verifyOwnerPassword('wrong'),false);
  const cookie=await makeOwnerCookie();
  assert.match(cookie,/HttpOnly; Secure; SameSite=Lax/);
  assert.equal(await ownerFromCookie(cookie),'test-owner');
  const value=cookie.split(';')[0];
  assert.equal(await ownerFromCookie(value.slice(0,-3)+'abc'),null);
  process.env.APP_OWNER_ID='other-owner';
  assert.equal(await ownerFromCookie(value),null);
});

test('login return path stays on the app origin',()=>{
  const origin='https://nifty-lens.example';
  assert.equal(safeReturnPath('/connect?setup=1',origin),'/connect?setup=1');
  for(const value of ['https://evil.example','//evil.example','/\\evil.example','/login'])assert.equal(safeReturnPath(value,origin),'/');
});
