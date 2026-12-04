'use client';
import {useEffect,useRef,useState} from 'react';
import {advanceBigMoveSignal,type BigMoveQuote,type BigMoveResult,type BigMoveSignal,type BigMoveStatus} from '../lib/big-move';
import {FIVE,bucket,session} from '../lib/market';

const price=(value:number|null|undefined)=>value==null||!Number.isFinite(value)?'—':value.toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2});
const clock=(value:number)=>new Date(value).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',hour12:false});
type Props={mode:'real'|'demo';instrument:string;lastCandle:number|null;quote:(BigMoveQuote&{marketStatus?:string})|null;source:string;market:string;now:number|null};

export function BigMovementCard({mode,instrument,lastCandle,quote,source,market,now}:Props){
  const [result,setResult]=useState<BigMoveResult|null>(null),[error,setError]=useState(''),[signal,setSignal]=useState<BigMoveSignal|null>(null);
  const [reportSaveError,setReportSaveError]=useState<{key:string;message:string}|null>(null),reported=useRef(new Set<string>());
  useEffect(()=>{
    const controller=new AbortController();
    if(!instrument){return ()=>controller.abort();}
    fetch(`/api/big-move?mode=${mode}`,{signal:controller.signal}).then(async response=>{const value=await response.json() as BigMoveResult&{error?:string};if(!response.ok)throw new Error(value.error||'Analysis unavailable.');if(!controller.signal.aborted){setResult(value);setError('');}}).catch(cause=>{if(!controller.signal.aborted){setResult(null);setError(cause instanceof Error?cause.message:String(cause));}});
    return ()=>controller.abort();
  },[mode,instrument,lastCandle]);
  const basis=result?.instrument===instrument?result.basis:null,validation=result?.instrument===instrument?result.validation:null;
  const quoteTime=quote?.time||0,marketStatus=quote?.marketStatus||market;
  useEffect(()=>{
    if(now==null)return;
    let cancelled=false;
    queueMicrotask(()=>{if(!cancelled)setSignal(previous=>advanceBigMoveSignal(previous,basis,instrument,quote,now,source,marketStatus));});
    return ()=>{cancelled=true;};
  },[basis,instrument,quote,now,source,marketStatus]);
  const active=now!=null&&basis&&session(now)&&marketStatus==='NORMAL_OPEN'&&source==='LIVE'&&quoteTime>=basis.target&&now-quoteTime<=10000&&bucket(now,5)===basis.target;
  const status:BigMoveStatus=active&&signal?.key===`${instrument}:${basis.target}`?signal.status:'WAIT';
  const reportKey=`${instrument}:${basis?.target??'none'}`;
  useEffect(()=>{
    if(status!=='BREAKOUT CONFIRMED'||!basis||signal?.confirmedAt==null||signal.confirmedPrice==null||reported.current.has(reportKey))return;
    reported.current.add(reportKey);
    let cancelled=false;
    const body={instrument,target:basis.target,quoteTime:signal.confirmedAt,quotePrice:signal.confirmedPrice};
    void (async()=>{for(let attempt=0;attempt<3;attempt++){try{const response=await fetch('/api/big-move/confirm',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});if(!response.ok){const value=await response.json() as {error?:string};throw new Error(value.error||'Could not save the buy moment.');}if(!cancelled)setReportSaveError(null);return;}catch(cause){if(attempt<2){await new Promise(resolve=>setTimeout(resolve,1000));continue;}reported.current.delete(reportKey);if(!cancelled)setReportSaveError({key:reportKey,message:cause instanceof Error?cause.message:String(cause)});}}})();
    return ()=>{cancelled=true;};
  },[status,basis,signal?.confirmedAt,signal?.confirmedPrice,instrument,reportKey]);
  const reason=error||result?.reason||(!active?now!=null&&!session(now)?'Market is closed.':basis&&now!=null&&bucket(now,5)!==basis.target?'Waiting for the next completed 5-minute candle.':source!=='LIVE'?'Waiting for a fresh live quote.':marketStatus!=='NORMAL_OPEN'?'Exchange status is unverified.':'Waiting for a current option data window.':signal?.reason||'Waiting for a fresh live quote.');
  const probability=(value:number|null|undefined)=>value==null?'Insufficient Data':`${(value*100).toFixed(1)}%`;
  return <section className="big-move-card" aria-label="5-Minute Big Movement Buy Above">
    <div className="big-move-heading"><b>5-Minute Big Movement Buy Above</b><span className={`big-move-status ${status.toLowerCase().replaceAll(' ','-')}`}>{status}</span></div>
    <div className="big-move-window">Upcoming 5-minute candle · {basis?`${clock(basis.target)}–${clock(basis.target+FIVE)} IST`:'Awaiting a completed candle'}</div>
    <p className="big-move-reason">{reason}</p>{reportSaveError?.key===reportKey&&<p className="big-move-save-error">Report save failed: {reportSaveError.message}</p>}
    <div className="big-move-grid"><div><span>Big Movement Buy Above</span><strong className={basis?'green':'muted'}>{price(basis?.buyAbove)}</strong></div><div><span>Expected upward movement</span><strong>{validation?.expectedMovement==null?'Insufficient Data':`+${price(validation.expectedMovement)} pts`}</strong></div><div><span>Suggested stop-loss</span><strong className={basis?'red':'muted'}>{price(basis?.stop)}</strong></div><div><span>Momentum strength</span><strong>{basis?.strength||'Unavailable'}</strong></div></div>
    <div className="big-move-targets">{[10,20,30,40].map((points,index)=><div key={points}><span>{index===3?'40+ pts':`Target ${index+1} · +${points} pts`}</span><b className={basis?'green':'muted'}>{price(basis?.targets[index])}</b><small>{probability(validation?.probabilities[index])}</small></div>)}</div>
    <details className="big-move-details"><summary>Historical validation and momentum checks</summary><p>{validation?`${validation.breakouts} observed breakouts from ${validation.candidates} qualified historical setups. False breakout rate: ${probability(validation.falseBreakoutRate)}.`:'Historical validation unavailable.'}</p><p>{validation?.method||'Waiting for completed option candle history.'}</p>{basis&&<p>ATR {price(basis.atr)} · EMA 9 {price(basis.indicators.ema9)} · EMA 21 {price(basis.indicators.ema21)} · RSI {basis.indicators.rsi.toFixed(1)} · MACD {basis.indicators.macd.toFixed(2)} / {basis.indicators.macdSignal.toFixed(2)} · Volume {basis.indicators.volumeRatio==null?'unavailable':`${basis.indicators.volumeRatio.toFixed(1)}×`} · Support {price(basis.indicators.support)} · Resistance {price(basis.indicators.resistance)}. {basis.reasons.join('; ')}.</p>}<p>Levels are research watch levels, not orders or guaranteed fills. Historical results are hypothetical.</p></details>
  </section>;
}
