import {aggregate,bucket,day,MINUTE,session,type Candle} from './market';

export type FeedCandle=Candle&{interval:string};
export type LiveQuote={price:number;time:number;packetTime?:number;receivedAt?:number;clientReceivedAt?:number;previousClose?:number;candles?:FeedCandle[];transport?:string};
export type ObservedMinute=Candle&{partial:boolean;observedFrom:number;updatedAt:number};
export type DisplayCandle=Candle&{partial?:boolean;observedFrom?:number};
function validOHLC(c:Candle){return Number.isSafeInteger(c.time)&&c.time%MINUTE===0&&[c.open,c.high,c.low,c.close].every(n=>Number.isFinite(n)&&n>0)&&c.high>=Math.max(c.open,c.close)&&c.low<=Math.min(c.open,c.close);}
export function newerQuote(next:LiveQuote,previous?:LiveQuote|null){
  if(!previous||next.time>previous.time)return true;if(next.time<previous.time)return false;
  const nextPacket=next.packetTime||0,previousPacket=previous.packetTime||0;
  if(nextPacket!==previousPacket)return nextPacket>previousPacket;
  return next.price!==previous.price;
}

// Display-only observations. These never enter the analysis/forecast candle store.
export function observeQuote(previous:ObservedMinute[],quote:LiveQuote):ObservedMinute[]{
  if(!Number.isFinite(quote.price)||quote.price<=0||!Number.isSafeInteger(quote.time)||!session(quote.time))return previous;
  const map=new Map(previous.map(c=>[c.time,c]));
  for(const c of quote.candles||[]){if(!['I1','1m','1minute'].includes(c.interval)||!validOHLC(c)||day(c.time)!==day(quote.time)||c.time>quote.time)continue;
    const old=map.get(c.time),updatedAt=quote.packetTime||quote.time;
    if(!old||updatedAt>=old.updatedAt)map.set(c.time,{time:c.time,open:c.open,high:c.high,low:c.low,close:c.close,volume:c.volume,complete:false,partial:false,observedFrom:c.time,updatedAt});
  }
  const time=Math.floor(quote.time/MINUTE)*MINUTE,old=map.get(time);
  const frameTime=quote.packetTime||quote.time;
  if(!old||frameTime>=old.updatedAt)map.set(time,{time,open:old?.open??quote.price,high:Math.max(old?.high??quote.price,quote.price),low:Math.min(old?.low??quote.price,quote.price),close:quote.price,volume:old?.volume??null,complete:false,partial:old?.partial??true,observedFrom:old?.observedFrom??quote.time,updatedAt:frameTime});
  return [...map.values()].filter(c=>day(c.time)===day(quote.time)).sort((a,b)=>a.time-b.time).slice(-375);
}

export function chartCandles(minutes:Candle[],interval:number,quote:LiveQuote|null,observations:ObservedMinute[]=[]):DisplayCandle[]{
  const canonical=aggregate(minutes,interval),verified=new Map(canonical.map(c=>[c.time,c]));
  if(!quote||!session(quote.time))return canonical;
  const live=observeQuote(observations,quote),map=new Map<number,DisplayCandle>(minutes.map(c=>[c.time,c]));
  for(const c of live){const official=map.get(c.time);if(official?.complete)continue;map.set(c.time,official?{...c,open:official.open,high:Math.max(official.high,c.high),low:Math.min(official.low,c.low),volume:official.volume,partial:false,observedFrom:c.time}:c);}
  const touched=new Set(live.map(c=>bucket(c.time,interval))),groups=new Map<number,DisplayCandle[]>();
  for(const c of map.values()){if(!session(c.time)||c.time>quote.time)continue;const start=bucket(c.time,interval);if(!touched.has(start))continue;groups.set(start,[...(groups.get(start)||[]),c]);}
  for(const [time,raw]of groups){if(verified.has(time))continue;const cs=raw.sort((a,b)=>a.time-b.time),lastMinute=Math.min(Math.floor(quote.time/MINUTE)*MINUTE,time+(interval===1440?375:interval)*MINUTE-MINUTE),expected=Math.floor((lastMinute-time)/MINUTE)+1;
    const partial=cs.length!==expected||cs.some((c,i)=>c.time!==time+i*MINUTE||c.partial);
    verified.set(time,{time,open:cs[0].open,high:Math.max(...cs.map(c=>c.high)),low:Math.min(...cs.map(c=>c.low)),close:cs.at(-1)!.close,volume:cs.every(c=>c.volume!=null)?cs.reduce((s,c)=>s+c.volume!,0):null,complete:false,partial,observedFrom:cs[0].observedFrom??cs[0].time} as DisplayCandle);
  }
  return [...verified.values()].sort((a,b)=>a.time-b.time);
}

export function mergeQuoteSnapshot<T extends {mode:string;instrument?:string;source:string;quote:LiveQuote|null;broker:{connected:boolean}}>(previous:T|null,incoming:T):T{
  if(!previous||previous.mode!==incoming.mode||previous.instrument!==incoming.instrument||!previous.quote)return incoming;
  if(!incoming.quote)return incoming.broker.connected?{...incoming,quote:previous.quote,source:previous.source}:incoming;
  if(!newerQuote(previous.quote,incoming.quote))return incoming;
  return {...incoming,quote:previous.quote,source:incoming.broker.connected?previous.source:'DELAYED'};
}
