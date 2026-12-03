import test from 'node:test';
import assert from 'node:assert/strict';
import {chartCandles,observeQuote,mergeQuoteSnapshot,newerQuote} from '../tmp/live-candles.mjs';
import {aggregate,MINUTE} from '../tmp/market.mjs';
const start=Date.parse('2026-11-30T09:15:00+05:30');
const history=Array.from({length:7},(_,i)=>({time:start+i*MINUTE,open:100+i,high:102+i,low:99+i,close:101+i,volume:null,complete:true}));
const quote={price:113,time:start+7*MINUTE+42000,packetTime:start+7*MINUTE+42010,candles:[{interval:'I1',time:start+7*MINUTE,open:108,high:115,low:107,close:113,volume:null,complete:false}]};

test('chart shows the current 5m candle immediately with broker-seeded minute OHLC',()=>{
 const bars=chartCandles(history,5,quote),c=bars.at(-1);
 assert.equal(c.time,start+5*MINUTE);assert.equal(c.open,105);assert.equal(c.high,115);assert.equal(c.low,104);assert.equal(c.close,113);assert.equal(c.complete,false);assert.equal(c.partial,false);
 assert.equal(aggregate(history,5).length,1);assert.equal(history.length,7);assert(history.every(c=>c.complete));
});
test('late subscription without an OHLC snapshot labels the observed candle partial',()=>{
 const q={price:113,time:quote.time};const observed=observeQuote([],q),c=chartCandles(history.slice(0,5),5,q,observed).at(-1);
 assert.equal(c.time,start+5*MINUTE);assert.equal(c.partial,true);assert.equal(c.observedFrom,q.time);assert.equal(c.open,113);
});
test('new ticks move close and extrema, then roll into the new interval without fake empty candles',()=>{
 const one={price:113,time:start+9*MINUTE+59000},two={price:119,time:start+10*MINUTE+10};
 let observed=observeQuote([],one);observed=observeQuote(observed,two);
 const bars=chartCandles(history,5,two,observed);assert.equal(bars.at(-1).time,start+10*MINUTE);assert.equal(bars.at(-1).close,119);assert.equal(bars.at(-1).complete,false);
 const stale=chartCandles(history,5,two,observed);assert.equal(stale.at(-1).time,two.time-two.time%MINUTE);
});
test('out-of-order quotes cannot rewind an observed minute close',()=>{
 const latest={price:113,time:quote.time};const observed=observeQuote([],latest);const old=observeQuote(observed,{price:100,time:quote.time-1000});assert.equal(old.at(-1).close,113);
});
test('slow REST snapshots retain a newer stream quote and preserve source separation',()=>{
 const live={mode:'real',source:'LIVE',quote,broker:{connected:true}},old={mode:'real',source:'LIVE',quote:{price:110,time:quote.time-2000},broker:{connected:true}};
 assert.equal(mergeQuoteSnapshot(live,old).quote.price,113);
 assert.equal(mergeQuoteSnapshot(live,{...old,quote:null}).quote.price,113);
 assert.equal(mergeQuoteSnapshot(live,{...old,quote:null,broker:{connected:false}}).quote,null);
 assert.equal(mergeQuoteSnapshot(live,{...old,broker:{connected:false}}).source,'DELAYED');
 assert.equal(mergeQuoteSnapshot(live,{...old,mode:'demo',source:'DEMO'}).quote.price,110);
});
test('switching instruments discards the previous instrument quote',()=>{
 const nifty={mode:'real',instrument:'NSE_INDEX|Nifty 50',source:'LIVE',quote:{price:25000,time:quote.time+2000},broker:{connected:true}};
 const stock={mode:'real',instrument:'NSE_EQ|INE002A01018',source:'HISTORICAL',quote:null,broker:{connected:true}};
 assert.deepEqual(mergeQuoteSnapshot(nifty,stock),stock);
 assert.deepEqual(mergeQuoteSnapshot(nifty,{...stock,quote:{price:1200,time:quote.time}}).quote.price,1200);
});

test('after-hours quotes do not fabricate a regular-session candle',()=>{const after={price:113,time:Date.parse('2026-11-30T15:33:00+05:30')};const bars=chartCandles(history,5,after,[]);assert.deepEqual(bars,aggregate(history,5));assert(bars.every(c=>c.complete));});

test('same-millisecond prices use provider packet order and cannot be replaced by older REST data',()=>{const current={price:110,time:quote.time,packetTime:quote.time+200},older={price:105,time:quote.time,packetTime:quote.time+100},next={price:111,time:quote.time,packetTime:quote.time+300};assert(!newerQuote(older,current));assert(newerQuote(next,current));assert(!newerQuote({price:100,time:quote.time},current));const observed=observeQuote([],current);assert.equal(observeQuote(observed,older).at(-1).close,110);});
