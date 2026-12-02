import test from 'node:test';
import assert from 'node:assert/strict';
import {seal,unseal} from '../tmp/crypto.mjs';
import {decodeFeed,feedBytes} from '../tmp/protobuf.mjs';
import {runInNewContext} from 'node:vm';
test('AES-GCM uses random IVs and rejects tampering and wrong key size',async()=>{const key=Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64'),value='test-only-broker-secret',a=await seal(value,key),b=await seal(value,key);assert.notEqual(a,b);assert.equal(await unseal(a,key),value);assert(!a.includes(value));const bytes=Buffer.from(a,'base64');bytes[16]^=1;await assert.rejects(unseal(bytes.toString('base64'),key));await assert.rejects(seal(value,'abcd'));});
const concat=(...a)=>Buffer.concat(a.map(x=>Buffer.from(x)));
function vi(n){const a=[];do{let b=n%128;n=Math.floor(n/128);if(n)b|=128;a.push(b);}while(n);return Buffer.from(a);}
const bytes=(field,b)=>concat(vi(field*8+2),vi(b.length),b);
const num=(field,n)=>{const b=Buffer.alloc(8);b.writeDoubleLE(n);return concat(vi(field*8+1),b);};
test('V3 index full feed fixture decodes known price, exchange timestamp and instrument',()=>{const ts=1793347200000,ltpc=concat(num(1,24500.25),vi(16),vi(ts),num(4,24450)),index=bytes(1,ltpc),full=bytes(2,index),feed=bytes(2,full),entry=concat(bytes(1,Buffer.from('NSE_INDEX|Nifty 50')),bytes(2,feed)),root=concat(vi(8),vi(1),bytes(2,entry),vi(24),vi(ts));const r=decodeFeed(root);assert.equal(r.type,1);assert.equal(r.ticks.length,1);assert.equal(r.ticks[0].price,24500.25);assert.equal(r.ticks[0].time,ts);assert.equal(r.ticks[0].instrument,'NSE_INDEX|Nifty 50');assert.equal(r.ticks[0].previousClose,24450);});
test('malformed and truncated protobuf packets are rejected',()=>{assert.throws(()=>decodeFeed(new Uint8Array([18,120,1])));assert.throws(()=>decodeFeed(new Uint8Array([0])));});
test('feed accepts ArrayBuffers from the worker runtime and binary views with offsets',async()=>{
  const foreign=runInNewContext('new Uint8Array([8,1]).buffer');
  assert.equal(foreign instanceof ArrayBuffer,false);
  assert.deepEqual([...await feedBytes(foreign)],[8,1]);
  assert.deepEqual([...await feedBytes(new Uint8Array([9,8,1,9]).subarray(1,3))],[8,1]);
  assert.deepEqual([...await feedBytes(new Blob([new Uint8Array([8,1])]))],[8,1]);
  assert.equal(await feedBytes('untrusted text'),null);
});

test('V3 full index feed retains provider minute OHLC and packet timestamps for the forming candle',()=>{const ts=1793347200000,ltpc=concat(num(1,24500.25),vi(16),vi(ts)),ohlc=concat(bytes(1,Buffer.from('I1')),num(2,24500),num(3,24505),num(4,24498),num(5,24500.25),vi(56),vi(ts-ts%60000)),marketOHLC=bytes(1,ohlc),index=concat(bytes(1,ltpc),bytes(2,marketOHLC)),feed=bytes(2,bytes(2,index)),entry=concat(bytes(1,Buffer.from('NSE_INDEX|Nifty 50')),bytes(2,feed)),root=concat(bytes(2,entry),vi(24),vi(ts+20)),r=decodeFeed(root);assert.equal(r.ticks[0].packetTime,ts+20);assert.equal(r.ticks[0].candles.length,1);assert.equal(r.ticks[0].candles[0].interval,'I1');assert.equal(r.ticks[0].candles[0].high,24505);assert.equal(r.ticks[0].candles[0].complete,false);});
