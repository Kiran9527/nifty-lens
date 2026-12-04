import {aggregate,atr,bucket,FIVE,MINUTE,patterns,quantile,session,type Candle} from './market';

export type BigMoveStrength='Weak'|'Moderate'|'Strong'|'Very Strong';
export type BigMoveStatus='WAIT'|'WATCH'|'BREAKOUT CONFIRMED'|'INVALIDATED';
export type BigMoveQuote={price:number;time:number;clientReceivedAt?:number;receivedAt?:number};
export type BigMoveBasis={target:number;asOf:number;buyAbove:number;stop:number;targets:[number,number,number,number];atr:number;strength:BigMoveStrength;score:number;qualified:boolean;reasons:string[];previous:{open:number;high:number;low:number;close:number};indicators:{ema9:number;ema21:number;rsi:number;macd:number;macdSignal:number;volumeRatio:number|null;support:number;resistance:number;momentum5:number;momentum10:number;momentum20:number;bullishPattern:string|null}};
export type BigMoveValidation={candidates:number;breakouts:number;falseBreakouts:number;falseBreakoutRate:number|null;targetHits:[number,number,number,number];probabilities:[number|null,number|null,number|null,number|null];expectedMovement:number|null;method:string};
export type BigMoveResult={instrument:string;reason:string|null;basis:BigMoveBasis|null;validation:BigMoveValidation|null};
export type BigMoveBuyMoment={kind:'Big movement buy moment';instrument:string;label:string;target:number;confirmedAt:number;quotePrice:number;buyAbove:number;stop:number;targets:[number,number,number,number];strength:BigMoveStrength;source:'Client-observed live quote'};
export type BigMoveSignal={key:string;status:BigMoveStatus;reason:string;lastQuoteTime:number;lastReceivedAt:number;lastPrice:number|null;previousPrice:number|null;confirmedAt:number|null;confirmedPrice:number|null;recentPrices:number[]};

const tickUp=(price:number)=>Math.ceil((price-1e-8)*20)/20;
const tickDown=(price:number)=>Math.floor((price+1e-8)*20)/20;
const emaSeries=(values:number[],period:number)=>{const out:number[]=[];const alpha=2/(period+1);let value=values[0];for(const v of values){value=alpha*v+(1-alpha)*value;out.push(value);}return out;};
const rsi=(values:number[])=>{let gains=0,losses=0;for(let i=values.length-14;i<values.length;i++){const delta=values[i]-values[i-1];gains+=Math.max(0,delta);losses+=Math.max(0,-delta);}return losses===0?gains===0?50:100:100-100/(1+gains/losses);};
const median=(values:number[])=>values.length?quantile(values,.5):null;

export function bigMoveBasis(candles:Candle[],target:number):BigMoveBasis|null{
  const cs=candles.filter(c=>c.complete&&c.time<target).sort((a,b)=>a.time-b.time);
  if(cs.length<60||cs.at(-1)!.time!==target-FIVE)return null;
  const previous=cs.at(-1)!,last5=cs.slice(-5),last10=cs.slice(-10),last20=cs.slice(-20),volatility=atr(cs,14);
  if(volatility==null||volatility<=0)return null;
  const closes=cs.map(c=>c.close),ema9=emaSeries(closes,9).at(-1)!,ema21=emaSeries(closes,21).at(-1)!,fast=emaSeries(closes,12),slow=emaSeries(closes,26),macdValues=fast.map((v,i)=>v-slow[i]),macd=macdValues.at(-1)!,macdSignal=emaSeries(macdValues,9).at(-1)!,macdBefore=macdValues.at(-2)!;
  const resistance=Math.max(...last10.map(c=>c.high)),support=Math.min(...last10.map(c=>c.low));
  const volumes=last20.map(c=>c.volume);const volumeRatio=volumes.every(v=>v!=null&&v>0)?previous.volume!/(volumes.slice(0,-1).reduce((sum:number,v)=>sum+v!,0)/19):null;
  const bullishPattern=patterns(cs.slice(-3)).find(p=>p.bias==='Bullish'&&p.primary)?.name||null;
  const momentum5=previous.close-cs.at(-6)!.close,momentum10=previous.close-cs.at(-11)!.close,momentum20=previous.close-cs.at(-21)!.close;
  let score=0;const reasons:string[]=[];
  if(previous.close>ema9&&ema9>ema21){score+=2;reasons.push('Price above rising EMA stack');}
  if(ema9>emaSeries(closes.slice(0,-1),9).at(-1)!){score++;reasons.push('EMA 9 rising');}
  const rsiValue=rsi(closes);if(rsiValue>=52&&rsiValue<=80){score++;reasons.push('RSI supports bullish momentum');}
  if(macd>macdSignal&&macd>macdBefore){score++;reasons.push('MACD momentum rising');}
  if(momentum5>0&&momentum5>momentum10/2&&momentum10>0){score++;reasons.push('Recent price acceleration');}
  if(momentum20>0){score++;reasons.push('20-candle trend is positive');}
  if(previous.close>previous.open&&previous.close>=previous.low+(previous.high-previous.low)*.7){score++;reasons.push('Strong previous candle close');}
  if(bullishPattern){score++;reasons.push(`${bullishPattern} pattern`);}
  if(volumeRatio!=null&&volumeRatio>=1.5){score++;reasons.push('Volume spike');}
  const strength:BigMoveStrength=score>=7?'Very Strong':score>=5?'Strong':score>=3?'Moderate':'Weak';
  // A separate resistance breakout. Never reads the current or a future candle.
  const momentumBuffer=score>=7?.08:score>=5?.12:.16;
  const buffer=Math.max(.05,Math.min(volatility*momentumBuffer,Math.max(.25,previous.close*.012)));
  const buyAbove=tickUp(Math.max(previous.high,Math.max(...last5.map(c=>c.high)),resistance)+buffer);
  const stop=Math.max(.05,tickDown(Math.min(previous.low-.05,Math.max(support-.05,buyAbove-volatility*1.2))));
  const qualified=score>=5&&previous.close>=ema9&&momentum5>0&&macd>macdSignal&&buyAbove-previous.close<=Math.max(volatility*1.75,2);
  if(!qualified)reasons.push('Wait for a stronger setup before confirming a breakout');
  return {target,asOf:previous.time,buyAbove,stop,targets:[10,20,30,40].map(n=>tickUp(buyAbove+n)) as BigMoveBasis['targets'],atr:volatility,strength,score,qualified,reasons,previous:{open:previous.open,high:previous.high,low:previous.low,close:previous.close},indicators:{ema9,ema21,rsi:rsiValue,macd,macdSignal,volumeRatio,support,resistance,momentum5,momentum10,momentum20,bullishPattern}};
}

export function backtestBigMove(candles:Candle[],minutes:Candle[],limit=600):BigMoveValidation{
  const cs=candles.filter(c=>c.complete).sort((a,b)=>a.time-b.time),byTime=new Map<number,Candle[]>();
  for(const minute of minutes)if(minute.complete){const key=bucket(minute.time,5);const path=byTime.get(key)||[];path.push(minute);byTime.set(key,path);}
  let candidates=0,breakouts=0,falseBreakouts=0;const targetHits:[number,number,number,number]=[0,0,0,0],moves:number[]=[];
  for(let i=Math.max(60,cs.length-limit);i<cs.length;i++){
    const candle=cs[i],basis=bigMoveBasis(cs.slice(Math.max(0,i-100),i),candle.time);
    if(!basis?.qualified)continue;
    candidates++;
    const path=(byTime.get(candle.time)||[]).sort((a,b)=>a.time-b.time);
    if(path.length!==5||path.some((m,j)=>m.time!==candle.time+j*MINUTE))continue;
    // The first observed minute crossing is a fill proxy; gaps above the level are excluded.
    const crossed=path.findIndex(m=>m.high>=basis.buyAbove&&m.open<=basis.buyAbove);
    if(crossed<0)continue;
    breakouts++;
    const after=path.slice(crossed),peak=Math.max(...after.map(m=>m.high));
    moves.push(Math.max(0,peak-basis.buyAbove));
    [10,20,30,40].forEach((points,j)=>{if(peak>=basis.buyAbove+points)targetHits[j]++;});
    if(candle.close<basis.buyAbove||after.slice(1).some(m=>m.low<=basis.stop))falseBreakouts++;
  }
  const enough=breakouts>=30;
  return {candidates,breakouts,falseBreakouts,falseBreakoutRate:enough?falseBreakouts/breakouts:null,targetHits,probabilities:targetHits.map(n=>enough?n/breakouts:null) as BigMoveValidation['probabilities'],expectedMovement:enough?median(moves):null,method:'Chronological prior-candle setup; first crossing minute and same-candle high proxy. Intraminute fill and stop order are unknown.'};
}

export function buildBigMove(instrument:string,instrumentType:string|undefined,minutes:Candle[],now=Date.now()):BigMoveResult{
  if(!instrument.startsWith('NSE_FO|')||!['CE','PE'].includes(instrumentType||''))return {instrument,reason:'Select an active NSE call or put option.',basis:null,validation:null};
  const candles=aggregate(minutes,5,now),target=bucket(now,5),basis=bigMoveBasis(candles,target);
  if(!basis)return {instrument,reason:`At least 60 completed option candles and the immediately previous 5-minute candle are required. ${candles.length} available.`,basis:null,validation:null};
  return {instrument,reason:null,basis,validation:backtestBigMove(candles,minutes)};
}

export function advanceBigMoveSignal(previous:BigMoveSignal|null,basis:BigMoveBasis|null,instrument:string,quote:BigMoveQuote|null,now:number,source:string,marketStatus:string):BigMoveSignal{
  const key=`${instrument}:${basis?.target??'none'}`;
  const state=previous?.key===key?previous:{key,status:'WAIT' as const,reason:'Waiting for a fresh live quote.',lastQuoteTime:0,lastReceivedAt:0,lastPrice:null,previousPrice:null,confirmedAt:null,confirmedPrice:null,recentPrices:[]};
  const waiting=(reason:string):BigMoveSignal=>({...state,status:state.status==='INVALIDATED'?'INVALIDATED':'WAIT',reason,lastPrice:null,previousPrice:null,confirmedAt:state.status==='INVALIDATED'?state.confirmedAt:null,confirmedPrice:state.status==='INVALIDATED'?state.confirmedPrice:null,recentPrices:[]});
  if(!basis)return waiting('A completed 5-minute option candle is required.');
  if(!session(now)||marketStatus!=='NORMAL_OPEN')return waiting('Market is closed or exchange status is unverified.');
  if(now<basis.target||now>=basis.target+FIVE)return waiting('This signal interval has expired.');
  if(!quote||source!=='LIVE'||!Number.isFinite(quote.price)||now-quote.time>10000||quote.time>now+2000||quote.time<basis.target)return waiting('Waiting for a fresh live quote in this candle.');
  const arrival=quote.clientReceivedAt||quote.receivedAt||quote.time;
  if(quote.time<state.lastQuoteTime||quote.time===state.lastQuoteTime&&arrival<=state.lastReceivedAt)return state;
  const prices=[...state.recentPrices.slice(-3),quote.price],crossed=state.lastPrice!=null&&state.lastPrice<basis.buyAbove&&quote.price>=basis.buyAbove;
  const acceleration=prices.length>=3&&prices.at(-1)!>prices.at(-2)!&&prices.at(-2)!>prices.at(-3)!&&prices.at(-1)!-prices.at(-3)!>=Math.max(.1,basis.atr*.05);
  let status:BigMoveStatus='WATCH',reason='Monitoring the breakout level.';
  if(state.status==='INVALIDATED'){status='INVALIDATED';reason='The stop was reached in this candle; wait for the next setup.';}
  else if(state.confirmedAt!=null){status=quote.price<=basis.stop?'INVALIDATED':'BREAKOUT CONFIRMED';reason=status==='INVALIDATED'?'Price fell to the suggested stop.':'Confirmed in this candle; monitor targets and risk.';}
  else if(!basis.qualified){reason='Setup momentum is not strong enough for confirmation.';}
  else if(crossed&&acceleration){status='BREAKOUT CONFIRMED';reason='Fresh crossing with rising live ticks and qualified historical momentum.';}
  else if(quote.price>=basis.buyAbove){reason='Above the level; fresh crossing and rising ticks are still required.';}
  return {...state,status,reason,lastQuoteTime:quote.time,lastReceivedAt:arrival,previousPrice:state.lastPrice,lastPrice:quote.price,confirmedAt:status==='BREAKOUT CONFIRMED'?state.confirmedAt||quote.time:state.confirmedAt,confirmedPrice:status==='BREAKOUT CONFIRMED'?state.confirmedPrice??quote.price:state.confirmedPrice,recentPrices:prices};
}
