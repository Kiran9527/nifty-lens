'use client';
import {useEffect,useState} from 'react';
import type {LiveQuote} from '../lib/live-candles';
const stamp=(time?:number)=>time?new Date(time).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata',hour12:false,hour:'2-digit',minute:'2-digit',second:'2-digit',fractionalSecondDigits:3}):'--:--:--.---';
export function QuoteFreshness({quote}:{quote:LiveQuote|null}){
  const [now,setNow]=useState<number|null>(null);
  useEffect(()=>{setNow(Date.now());const timer=setInterval(()=>setNow(Date.now()),100);return()=>clearInterval(timer);},[]);
  const age=quote&&now!==null?now-quote.time:null,providerDelay=quote?.packetTime&&quote.receivedAt?quote.receivedAt-quote.packetTime:null,relayDelay=quote?.clientReceivedAt&&quote.receivedAt?quote.clientReceivedAt-quote.receivedAt:null;
  const ms=(n:number|null)=>n===null?'—':n<0?'Clock offset':`${Math.round(n).toLocaleString('en-IN')} ms`;
  return <div className="quote-freshness"><div><span>Exchange quote · IST</span><b>{stamp(quote?.time)}</b></div><div><span>Quote age · browser clock</span><b className={age!==null&&age>=0&&age<5000?'green':''}>{ms(age)}</b></div><div><span>Provider packet → server</span><b>{ms(providerDelay)}</b></div><div><span>Server → browser arrival</span><b>{ms(relayDelay)}</b></div><p>Updates on received quotes. Millisecond timestamps show measured timing; delivery depends on the provider, network and clock alignment.</p></div>;
}
