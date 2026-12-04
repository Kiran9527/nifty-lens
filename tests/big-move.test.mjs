import test from 'node:test';
import assert from 'node:assert/strict';
import {bigMoveBasis,buildBigMove,backtestBigMove,advanceBigMoveSignal} from '../tmp/big-move.mjs';
import {FIVE,MINUTE} from '../tmp/market.mjs';

const start=Date.UTC(2026,11,4,3,45);
const candles=Array.from({length:70},(_,i)=>{const open=100+i*.75;return {time:start+i*FIVE,open,high:open+1,low:open-.2,close:open+.8,volume:100+i*2,complete:true};});
const target=candles.at(-1).time+FIVE;
const basis=bigMoveBasis(candles,target);

test('independent option breakout basis uses only completed prior candles',()=>{
  assert.ok(basis);
  assert.ok(basis.buyAbove>candles.at(-1).high);
  assert.ok(basis.stop<basis.buyAbove);
  assert.equal(basis.targets[0],basis.buyAbove+10);
  assert.deepEqual(bigMoveBasis([...candles,{...candles.at(-1),time:target,high:999,close:999}],target),basis);
});

test('option-only calculation and insufficient historical validation',()=>{
  const minutes=candles.flatMap(c=>Array.from({length:5},(_,i)=>({time:c.time+i*MINUTE,open:c.open,high:c.high,low:c.low,close:c.close,volume:20,complete:true})));
  assert.match(buildBigMove('NSE_INDEX|Nifty 50','',minutes,target+1000).reason,/option/);
  const result=buildBigMove('NSE_FO|123','CE',minutes,target+1000);
  assert.ok(result.basis);
  assert.equal(result.validation.probabilities[0],null);
  assert.equal(backtestBigMove(candles,minutes).expectedMovement,null);
});

test('live confirmation requires a fresh crossing and rising tick sequence',()=>{
  assert.ok(basis?.qualified);
  const quote=(price,offset)=>({price,time:target+offset});
  let signal=advanceBigMoveSignal(null,basis,'NSE_FO|123',quote(basis.buyAbove-.9,1000),target+1000,'LIVE','NORMAL_OPEN');
  assert.equal(signal.status,'WATCH');
  signal=advanceBigMoveSignal(signal,basis,'NSE_FO|123',quote(basis.buyAbove-.4,2000),target+2000,'LIVE','NORMAL_OPEN');
  assert.equal(signal.status,'WATCH');
  signal=advanceBigMoveSignal(signal,basis,'NSE_FO|123',quote(basis.buyAbove+.1,3000),target+3000,'LIVE','NORMAL_OPEN');
  assert.equal(signal.status,'BREAKOUT CONFIRMED');
  assert.equal(advanceBigMoveSignal(signal,basis,'NSE_FO|123',quote(basis.buyAbove+.1,3000),target+3000,'LIVE','NORMAL_OPEN').confirmedAt,signal.confirmedAt);
  const invalidated=advanceBigMoveSignal(signal,basis,'NSE_FO|123',quote(basis.stop-.1,4000),target+4000,'LIVE','NORMAL_OPEN');
  assert.equal(invalidated.status,'INVALIDATED');
  assert.equal(advanceBigMoveSignal(invalidated,basis,'NSE_FO|123',quote(basis.buyAbove+2,5000),target+5000,'LIVE','NORMAL_OPEN').status,'INVALIDATED');
  assert.equal(advanceBigMoveSignal(signal,basis,'NSE_FO|123',quote(basis.buyAbove+2,5000),target+FIVE,'LIVE','NORMAL_OPEN').status,'WAIT');
});

test('closed, delayed and stale quotes remain WAIT',()=>{
  const quote={price:basis.buyAbove+1,time:target+1000};
  assert.equal(advanceBigMoveSignal(null,basis,'NSE_FO|123',quote,target+1000,'DELAYED','NORMAL_OPEN').status,'WAIT');
  assert.equal(advanceBigMoveSignal(null,basis,'NSE_FO|123',quote,target+15000,'LIVE','NORMAL_OPEN').status,'WAIT');
  assert.equal(advanceBigMoveSignal(null,basis,'NSE_FO|123',quote,target+1000,'LIVE','NORMAL_CLOSED').status,'WAIT');
  const earlier=advanceBigMoveSignal(null,basis,'NSE_FO|123',{price:basis.buyAbove-1,time:target+1000},target+1000,'LIVE','NORMAL_OPEN');
  const expiredQuote=advanceBigMoveSignal(earlier,basis,'NSE_FO|123',null,target+15000,'LIVE','NORMAL_OPEN');
  assert.equal(expiredQuote.lastPrice,null);
  assert.equal(advanceBigMoveSignal(expiredQuote,basis,'NSE_FO|123',{price:basis.buyAbove+1,time:target+16000},target+16000,'LIVE','NORMAL_OPEN').status,'WATCH');
});
