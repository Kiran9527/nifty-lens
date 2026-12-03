import {bucket,FIVE,round,type Analysis,type Forecast} from './market';

type EntryLevels={buy:number;sell:number;asOf:number};
type Decision={signal:string;setup?:string;stop?:number|null;reasons?:string[]};

/** A read-only watch plan. A forecast high covers the whole candle, not just time after entry. */
export function nextCandleBuyPlan(input:{
  forecast:Forecast|null;entries:EntryLevels|null;decision:Decision|null;
  analysis:Analysis|null;quotePrice:number|null;quoteAgeSeconds:number|null;
  marketStatus:string;source:string;now:number|null;
}){
  const {forecast:f,entries,decision,analysis,quotePrice,quoteAgeSeconds,marketStatus,source,now}=input;
  const entry=entries?.buy??null,estimate=f?.high??null,afterBuy=f?.afterBuy??null;
  const stop=entry!=null&&decision?.stop!=null&&decision.stop<entry?decision.stop:null;
  const risk=stop!=null&&entry!=null?entry-stop:null;
  const reward=afterBuy!=null&&entry!=null?afterBuy.target-entry:null;
  const rr=risk!=null&&risk>0&&reward!=null?round(reward/risk):null;
  const sameCandle=now!=null&&f?.target===bucket(now,5)&&entries?.asOf===f.target-FIVE;
  const validEstimate=entry!=null&&afterBuy!=null&&Math.abs(afterBuy.entry-entry)<.051&&afterBuy.samples>=30&&afterBuy.target>entry&&risk!=null&&risk>0&&rr!=null&&rr>=1.5;
  const qualified=source==='LIVE'&&marketStatus==='NORMAL_OPEN'&&quoteAgeSeconds!=null&&quoteAgeSeconds<10&&
    sameCandle&&f?.ready===true&&decision?.signal==='BUY'&&validEstimate&&
    analysis?.strategies.some(s=>s.valid&&s.result==='Bullish')===true;
  const reached=qualified&&quotePrice!=null&&entry!=null&&quotePrice>=entry;
  const chase=Boolean(reached&&risk!=null&&entry!=null&&quotePrice!=null&&quotePrice>entry+risk*.25);
  const status=qualified?(chase?'PAST ENTRY':reached?'TRIGGER REACHED':'WATCH TRIGGER'):'WAIT';
  const reason=qualified?(chase?'Price is too far beyond the planned entry. Reassess instead of chasing.':reached?'Fresh quote reached the buy level. Verify the broker fill and order price before treating it as a position.':'Wait for a fresh quote to cross the buy level during this five-minute candle.'):
    !f?'A next-candle forecast needs more completed history.':!sameCandle?'The estimate is for a future or earlier candle; wait for its live five-minute interval.':
    source!=='LIVE'||marketStatus!=='NORMAL_OPEN'||quoteAgeSeconds==null||quoteAgeSeconds>=10?'Wait for an open session and a fresh live quote.':
    !f.ready?'Run out-of-sample validation before using a setup.':decision?.signal!=='BUY'?`No qualified buy signal: ${decision?.reasons?.[0]||'context is not aligned'}.`:
    !afterBuy?'At least 30 comparable one-minute paths crossing the buy trigger are required.':
    !validEstimate?'Post-entry target does not reach 1.5 times the planned risk beyond the buy trigger.':'No confirmed bullish book setup.';
  return {status,reason,entry,stop,estimate,target:qualified?afterBuy!.target:null,postEntrySamples:afterBuy?.samples??0,risk:risk==null?null:round(risk),reward:reward==null?null:round(reward),rr,setup:decision?.setup||null,forecastWindow:f?.target??null};
}
