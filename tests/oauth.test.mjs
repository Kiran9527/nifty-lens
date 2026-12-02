import test from 'node:test';
import assert from 'node:assert/strict';
import {authorizationUrl,validOAuthState} from '../tmp/oauth.mjs';

test('phone-login authorization uses only the official Upstox host and preserves state/callback',()=>{
  const url=new URL(authorizationUrl({clientId:'public-app-key',redirect:'http://localhost:5173/api/broker/callback'},'random-state'));
  assert.equal(url.origin,'https://api.upstox.com');
  assert.equal(url.pathname,'/v2/login/authorization/dialog');
  assert.equal(url.searchParams.get('response_type'),'code');
  assert.equal(url.searchParams.get('redirect_uri'),'http://localhost:5173/api/broker/callback');
  assert.equal(url.searchParams.get('state'),'random-state');
  assert.deepEqual([...url.searchParams.keys()].sort(),['client_id','redirect_uri','response_type','state']);
});
test('OAuth callback requires a nonexpired user state and matching HttpOnly-cookie nonce',()=>{
  const expected={state:'nonce',expires:200};
  assert(validOAuthState(expected,'nonce','nonce',100));
  assert(!validOAuthState(expected,'nonce','nonce',200));
  assert(!validOAuthState(expected,'different','nonce',100));
  assert(!validOAuthState(expected,'nonce',undefined,100));
  assert(!validOAuthState(null,'nonce','nonce',100));
});
