import assert from 'node:assert/strict';
import test from 'node:test';
import {nextCandleBuyPlan} from '../tmp/trade-plan.mjs';

const now=Date.UTC(2026,11,3,4,15)+30_000;
const target=now-30_000;
const base={forecast:{target,high:111,afterBuy:{entry:100,target:109,samples:40,pathSamples:90},ready:true},entries:{buy:100,sell:94,asOf:target-300_000},decision:{signal:'BUY',stop:95,setup:'Engulfing bar',reasons:[]},analysis:{strategies:[{valid:true,result:'Bullish'}]},quotePrice:99,quoteAgeSeconds:2,marketStatus:'NORMAL_OPEN',source:'LIVE',now};

test('plan waits for a live crossing in the forecast candle',()=>{
  const p=nextCandleBuyPlan(base);
  assert.equal(p.status,'WATCH TRIGGER');
  assert.equal(p.target,109);
  assert.equal(p.rr,1.8);
  assert.equal(nextCandleBuyPlan({...base,quotePrice:100}).status,'TRIGGER REACHED');
  assert.equal(nextCandleBuyPlan({...base,quotePrice:102}).status,'PAST ENTRY');
});

test('stale, unopened, unvalidated and weak reward cases remain WAIT',()=>{
  for(const changed of [
    {quoteAgeSeconds:12},{forecast:{...base.forecast,target:target+300_000}},
    {forecast:{...base.forecast,ready:false}},{forecast:{...base.forecast,afterBuy:{...base.forecast.afterBuy,target:106}}},
    {forecast:{...base.forecast,afterBuy:{...base.forecast.afterBuy,samples:10}}},
    {decision:{...base.decision,signal:'WAIT'}},{marketStatus:'NORMAL_CLOSE'},
    {analysis:{strategies:[]}}
  ]){
    const p=nextCandleBuyPlan({...base,...changed});
    assert.equal(p.status,'WAIT');
    assert.equal(p.target,null);
  }
});
