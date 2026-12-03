export type Candle = { time: number; open: number; high: number; low: number; close: number; volume: number | null; complete: boolean };
export type Bias = 'Bullish' | 'Bearish' | 'Neutral';
export type Pattern = { name: string; bias: Bias; primary: boolean; reason: string };
export type Zone = { low: number; high: number; kind: string; touches: number; label?:string };
export const MINUTE = 60000, FIVE = 300000, IST = 19800000;
export const mean = (a: number[]) => a.length ? a.reduce((s,v)=>s+v,0)/a.length : 0;
export function quantile(a: number[], q: number) { const s=[...a].sort((a,b)=>a-b), p=(s.length-1)*q, i=Math.floor(p); return s.length ? s[i]+(s[Math.ceil(p)]-s[i])*(p-i) : 0; }
export const round = (v: number) => Math.round(v*100)/100;
export const day = (t:number) => new Date(t+IST).toISOString().slice(0,10);
export function session(t:number) { const d=new Date(t+IST), m=d.getUTCHours()*60+d.getUTCMinutes(); return d.getUTCDay()>0 && d.getUTCDay()<6 && m>=555 && m<930; }
export function bucket(t:number, n:number) { const base=Math.floor((t+IST)/86400000)*86400000-IST+555*MINUTE; return n===1440 ? base : base+Math.floor((t-base)/(n*MINUTE))*n*MINUTE; }
export function validateCandles(input: unknown, now=Date.now()): Candle[] {
  if(!Array.isArray(input)||input.length>100000) throw new Error('Expected at most 100,000 OHLC candles.');
  const map=new Map<number,Candle>();
  for(const v of input) { const c=v as Candle;
    if(!Number.isSafeInteger(c.time)||c.time%MINUTE!==0||c.time>now+MINUTE||![c.open,c.high,c.low,c.close].every(n=>typeof n==='number'&&Number.isFinite(n)&&n>0)||c.high<Math.max(c.open,c.close)||c.low>Math.min(c.open,c.close)||c.high<c.low||(c.volume!=null&&(!Number.isFinite(c.volume)||c.volume<0))) throw new Error('Invalid OHLC, timestamp or volume.');
    const next={...c,volume:c.volume&&c.volume>0?c.volume:null,complete:c.complete!==false&&c.time+MINUTE<=now};
    const old=map.get(c.time); if(old&&JSON.stringify(old)!==JSON.stringify(next)) throw new Error('Conflicting duplicate candle.'); map.set(c.time,next);
  }
  return [...map.values()].sort((a,b)=>a.time-b.time);
}
export function aggregate(input:Candle[], n:number, now=Date.now()):Candle[] {
  if(n===1) return input.filter(c=>c.complete&&c.time+MINUTE<=now);
  const groups=new Map<number,Candle[]>();
  for(const c of input) if(c.complete&&session(c.time)) {const t=bucket(c.time,n); groups.set(t,[...(groups.get(t)||[]),c]);}
  return [...groups].flatMap(([time,cs])=>{
    const expected=n===1440?375:Math.min(n,Math.floor((bucket(time,1440)+375*MINUTE-time)/MINUTE));
    if(cs.length!==expected||new Set(cs.map(c=>c.time)).size!==expected||cs.some((c,i)=>c.time!==time+i*MINUTE)||cs.at(-1)!.time+MINUTE>now) return [];
    return [{time,open:cs[0].open,high:Math.max(...cs.map(c=>c.high)),low:Math.min(...cs.map(c=>c.low)),close:cs.at(-1)!.close,volume:cs.every(c=>c.volume!=null)?cs.reduce((s,c)=>s+c.volume!,0):null,complete:true}];
  }).sort((a,b)=>a.time-b.time);
}
export function sma(cs:Candle[], n:number) {return cs.length>=n?mean(cs.slice(-n).map(c=>c.close)):null;}
export function atr(cs:Candle[], n=14) {const x=cs.slice(-n-1);return x.length>n?mean(x.slice(1).map((c,i)=>Math.max(c.high-c.low,Math.abs(c.high-x[i].close),Math.abs(c.low-x[i].close)))):null;}
export function pivots(cs:Candle[],w=2) {
  const highs:{i:number;p:number}[]=[],lows:{i:number;p:number}[]=[];
  for(let i=w;i<cs.length-w;i++){const x=cs.slice(i-w,i+w+1);if(x.every(c=>c.high<=cs[i].high)&&x.some(c=>c.high<cs[i].high)) highs.push({i,p:cs[i].high});if(x.every(c=>c.low>=cs[i].low)&&x.some(c=>c.low>cs[i].low)) lows.push({i,p:cs[i].low});}return {highs,lows};
}
export type SwingPoint={index:number;time:number;price:number;kind:'HH'|'HL'|'LH'|'LL'|'H'|'L';confirmedAt:number};
export function confirmedSwings(cs:Candle[],intervalMinutes:number,w=2):SwingPoint[]{
  const out:SwingPoint[]=[],last:{high:number|null;low:number|null}={high:null,low:null};
  for(let i=w;i<cs.length-w;i++){
    const group=cs.slice(i-w,i+w+1),center=cs[i];
    if(group.some((c,j)=>!c.complete||(intervalMinutes!==1440&&(day(c.time)!==day(center.time)||j>0&&c.time!==group[j-1].time+intervalMinutes*MINUTE))))continue;
    const high=group.every((c,j)=>j===w||center.high>c.high),low=group.every((c,j)=>j===w||center.low<c.low);
    if(high){out.push({index:i,time:center.time,price:center.high,kind:last.high==null?'H':center.high>last.high?'HH':center.high<last.high?'LH':'H',confirmedAt:cs[i+w].time});last.high=center.high;}
    if(low){out.push({index:i,time:center.time,price:center.low,kind:last.low==null?'L':center.low>last.low?'HL':center.low<last.low?'LL':'L',confirmedAt:cs[i+w].time});last.low=center.low;}
  }
  return out;
}
export function swingStructureState(swings:SwingPoint[],latestClose:number|null){
  const high=[...swings].reverse().find(p=>p.kind==='HH'||p.kind==='LH'),low=[...swings].reverse().find(p=>p.kind==='HL'||p.kind==='LL');
  const lastHigh=[...swings].reverse().find(p=>p.kind==='HH'||p.kind==='LH'||p.kind==='H'),lastLow=[...swings].reverse().find(p=>p.kind==='HL'||p.kind==='LL'||p.kind==='L');
  if(latestClose!=null&&lastHigh&&latestClose>lastHigh.price)return 'Above last swing high · awaiting confirmation';
  if(latestClose!=null&&lastLow&&latestClose<lastLow.price)return 'Below last swing low · awaiting confirmation';
  if(high?.kind==='HH'&&low?.kind==='HL')return 'Uptrend (HH + HL)';
  if(high?.kind==='LH'&&low?.kind==='LL')return 'Downtrend (LH + LL)';
  return 'Mixed / forming';
}
export function chartWindowEnd(candles:Candle[],baseEnd:number,anchorTime:number|null){
  const limit=Math.max(0,Math.min(candles.length,baseEnd));
  if(anchorTime==null)return limit;
  let lo=0,hi=limit;while(lo<hi){const mid=Math.floor((lo+hi)/2);if(candles[mid].time<=anchorTime)lo=mid+1;else hi=mid;}
  return Math.max(1,lo);
}
function singleCandlePatterns(c:Candle):Pattern[]{
  const b=Math.abs(c.close-c.open),r=c.high-c.low,u=c.high-Math.max(c.open,c.close),l=Math.min(c.open,c.close)-c.low,out:Pattern[]=[];
  const add=(name:string,bias:Bias,primary:boolean,reason:string)=>out.push({name,bias,primary,reason});
  if(r<=0)return out;
  if(l>=2*Math.max(b,r*.05)&&l>=r*.6&&c.close>=c.low+r*.65&&u<r*.25)add('Pin bar','Bullish',true,'Long lower wick rejects lower prices; close in upper third.');
  if(u>=2*Math.max(b,r*.05)&&u>=r*.6&&c.close<=c.low+r*.35&&l<r*.25)add('Pin bar','Bearish',true,'Long upper wick rejects higher prices; close in lower third.');
  if(b/r<=.1){add('Doji','Neutral',false,'Body ≤ 10% of full range.');if(u<=r*.1&&l>=r*.6)add('Dragonfly Doji','Bullish',false,'Open and close near the high with a long lower shadow.');if(l<=r*.1&&u>=r*.6)add('Gravestone Doji','Bearish',false,'Open and close near the low with a long upper shadow.');}
  return out;
}
export function patterns(cs:Candle[]):Pattern[] {
  if(!cs.length)return [];const c=cs.at(-1)!,b=Math.abs(c.close-c.open),r=c.high-c.low,u=c.high-Math.max(c.open,c.close),l=Math.min(c.open,c.close)-c.low,bull=c.close>c.open,out=singleCandlePatterns(c);
  if(cs.length<2||r<=0)return out;const p=cs.at(-2)!,pb=Math.abs(p.close-p.open);
  const add=(name:string,bias:Bias,primary:boolean,reason:string)=>out.push({name,bias,primary,reason});
  if(p.close<p.open&&bull&&c.open<=p.close&&c.close>=p.open&&b>pb) add('Engulfing bar','Bullish',true,'Real body engulfs the previous bearish real body.');
  if(p.close>p.open&&!bull&&c.open>=p.close&&c.close<=p.open&&b>pb) add('Engulfing bar','Bearish',true,'Real body engulfs the previous bullish real body.');
  if(c.high<=p.high&&c.low>=p.low) add('Inside bar','Neutral',true,'Full range contained by mother candle; no breakout confirmed.');
  if(cs.length>=3){const m=cs.at(-3)!;if(p.high<=m.high&&p.low>=m.low){if(c.close>m.high) add('Inside breakout','Bullish',true,'Close above mother high.');if(c.close<m.low) add('Inside breakout','Bearish',true,'Close below mother low.');if(c.high>m.high&&c.close<m.high&&c.close>m.low)add('Inside false breakout','Bearish',true,'Upper mother boundary swept; close back inside.');if(c.low<m.low&&c.close>m.low&&c.close<m.high)add('Inside false breakout','Bullish',true,'Lower mother boundary swept; close back inside.');}}
  const trend=cs.length>6?p.close-cs.at(-6)!.close:0;
  if(l>=2*Math.max(b,r*.05)&&u<=r*.15)add(trend<0?'Hammer':'Hanging Man',trend<0?'Bullish':'Bearish',false,'Lower shadow with small body; preceding context determines name.');
  if(u>=2*Math.max(b,r*.05)&&l<=r*.15)add(trend>0?'Shooting Star':'Inverted Hammer',trend>0?'Bearish':'Bullish',false,'Upper shadow with small body, classified by preceding trend.');
  if(b/r>=.9)add('Marubozu',bull?'Bullish':'Bearish',false,'Body ≥ 90% of full range.');
  if(Math.max(c.open,c.close)<Math.max(p.open,p.close)&&Math.min(c.open,c.close)>Math.min(p.open,p.close)&&b<pb*.75&&p.close!==p.open)add(p.close<p.open?'Bullish Harami':'Bearish Harami',p.close<p.open?'Bullish':'Bearish',false,'Smaller real body contained inside the preceding larger body; body colors need not differ.');
  const tol=Math.max(.05,(atr(cs)||r)*.08);
  if(Math.abs(c.high-p.high)<=tol&&p.close>p.open&&!bull)add('Tweezer Top','Bearish',false,'Consecutive upper rejection at matching highs.');
  if(Math.abs(c.low-p.low)<=tol&&p.close<p.open&&bull)add('Tweezer Bottom','Bullish',false,'Consecutive lower rejection at matching lows.');
  if(cs.length>=3){const a=cs.at(-3)!;if(a.close<a.open&&pb<(a.open-a.close)*.35&&bull&&c.close>(a.open+a.close)/2)add('Morning Star','Bullish',false,'Three-body reversal through first body midpoint; no gap required.');if(a.close>a.open&&pb<(a.close-a.open)*.35&&!bull&&c.close<(a.open+a.close)/2)add('Evening Star','Bearish',false,'Three-body reversal through first body midpoint; no gap required.');const z=cs.slice(-3);if(z.every(x=>x.close>x.open&&(x.close-x.open)/(x.high-x.low)>.6)&&z[1].close>z[0].close&&z[2].close>z[1].close&&z.slice(1).every((x,i)=>x.open>=z[i].open&&x.open<=z[i].close))add('Three White Soldiers','Bullish',false,'Three advancing strong bodies opening within prior bodies.');if(z.every(x=>x.close<x.open&&(x.open-x.close)/(x.high-x.low)>.6)&&z[1].close<z[0].close&&z[2].close<z[1].close&&z.slice(1).every((x,i)=>x.open<=z[i].open&&x.open>=z[i].close))add('Three Black Crows','Bearish',false,'Three declining strong bodies opening within prior bodies.');}
  if(cs.length>=5){const a=cs.at(-5)!,mid=cs.slice(-4,-1);if(mid.every(x=>x.high<a.high&&x.low>a.low&&Math.abs(x.close-x.open)<Math.abs(a.close-a.open)*.6)){if(a.close>a.open&&bull&&c.close>a.high)add('Rising Three Methods','Bullish',false,'Contained three-candle pause followed by bullish range break.');if(a.close<a.open&&!bull&&c.close<a.low)add('Falling Three Methods','Bearish',false,'Contained three-candle pause followed by bearish range break.');}}
  return out;
}
export const BOOK_PATTERN_CATALOG=['Pin bar','Engulfing bar','Inside bar','Inside breakout','Inside false breakout','Doji','Dragonfly Doji','Gravestone Doji','Morning Star','Evening Star','Hammer','Shooting Star','Bullish Harami','Bearish Harami','Tweezer Top','Tweezer Bottom'] as const;
const bookPatternNames=new Set<string>(BOOK_PATTERN_CATALOG);
export function bookPatternSpan(name:string){return ['Morning Star','Evening Star','Inside breakout','Inside false breakout'].includes(name)?3:['Engulfing bar','Inside bar','Bullish Harami','Bearish Harami','Tweezer Top','Tweezer Bottom'].includes(name)?2:1;}
export type PatternMove={status:'Measured'|'Pending';candles:number;from:number;to:number|null;points:number|null;favorable:number|null;adverse:number|null;direction:Bias|null;aligned:boolean|null};
export function bookPatternMove(candles:Candle[],index:number,horizon:number,intervalMinutes:number,bias:Bias):PatternMove{
  const base=candles[index];if(!base||!Number.isInteger(horizon)||horizon<1)throw new Error('Invalid pattern movement window.');
  const next=candles.slice(index+1,index+1+horizon),pending:PatternMove={status:'Pending',candles:horizon,from:base.close,to:null,points:null,favorable:null,adverse:null,direction:null,aligned:null};
  if(!base.complete||next.length<horizon||next.some((c,j)=>!c.complete||(intervalMinutes!==1440&&(c.time!==candles[index+j].time+intervalMinutes*MINUTE||day(c.time)!==day(base.time)))))return pending;
  const to=next.at(-1)!.close,points=round(to-base.close),direction:Bias=points>0?'Bullish':points<0?'Bearish':'Neutral';
  return {status:'Measured',candles:horizon,from:base.close,to,points,favorable:round(bias==='Bearish'?base.close-Math.min(...next.map(c=>c.low)):Math.max(...next.map(c=>c.high))-base.close),adverse:round(bias==='Bearish'?Math.max(...next.map(c=>c.high))-base.close:base.close-Math.min(...next.map(c=>c.low))),direction,aligned:bias==='Neutral'||direction==='Neutral'?null:direction===bias};
}
export function bookPatternOccurrences(candles:Candle[],intervalMinutes:number){
  const out:{time:number;patterns:Pattern[]}[]=[],history:Candle[]=[];
  for(const c of candles){
    if(!c.complete)continue;
    if(intervalMinutes!==1440&&history.length&&c.time!==history.at(-1)!.time+intervalMinutes*MINUTE)history.length=0;
    history.push(c);if(history.length>16)history.shift();
    const found=patterns(history).filter(p=>bookPatternNames.has(p.name));
    if(found.length)out.push({time:c.time,patterns:found});
  }
  return out;
}
export function analyze(cs:Candle[]) {
  const c=cs.at(-1);if(!c)return null;
  const a=atr(cs)||c.high-c.low||1,s8=sma(cs,8),s21=sma(cs,21),s50=sma(cs,50),s200=sma(cs,200),sw=pivots(cs.slice(-120)),h=sw.highs.slice(-2),l=sw.lows.slice(-2);
  const structure=h.length===2&&l.length===2?(h[1].p>h[0].p&&l[1].p>l[0].p?'Bullish':h[1].p<h[0].p&&l[1].p<l[0].p?'Bearish':'Neutral'):'Neutral';
  const trend:Bias=s21&&s50&&s8?(s8>s21&&s21>s50&&structure!=='Bearish'?'Bullish':s8<s21&&s21<s50&&structure!=='Bullish'?'Bearish':'Neutral'):'Neutral';
  const recent=cs.slice(-20),rh=Math.max(...recent.map(x=>x.high)),rl=Math.min(...recent.map(x=>x.low)),eff=Math.abs(c.close-recent[0].open)/(recent.reduce((s,x)=>s+x.high-x.low,0)||1),vol=mean(cs.slice(-60).map(x=>x.high-x.low)),ps=patterns(cs);
  const touchesHigh=recent.filter(x=>rh-x.high<a*.3).length,touchesLow=recent.filter(x=>x.low-rl<a*.3).length,side=eff<.18&&touchesHigh>=2&&touchesLow>=2;
  let regime=trend==='Neutral'?'Choppy / unclear':`${eff>.35?'Strong':'Weak'} ${trend.toLowerCase()} trend`;
  if(side)regime='Sideways range';if(a>vol*1.7)regime='High volatility';if(a<vol*.55)regime='Low volatility';if(ps.some(x=>x.name==='Inside breakout'))regime='Breakout attempt';if(ps.some(x=>x.name==='Inside false breakout'))regime='Failed breakout';
  const zones:Zone[]=[];for(const [pts,kind]of [[sw.lows,'Support'],[sw.highs,'Resistance']] as const){for(const x of pts){const z=zones.find(z=>z.kind===kind&&Math.abs((z.high+z.low)/2-x.p)<a*.35);if(z){z.touches++;z.low=Math.min(z.low,x.p-a*.12);z.high=Math.max(z.high,x.p+a*.12);}else zones.push({low:x.p-a*.12,high:x.p+a*.12,kind,touches:1});}}
  for(const [pts,kind]of [[sw.lows,'Demand'],[sw.highs,'Supply']] as const){for(const x of pts.slice(-4)){const base=cs.slice(-120),next=base.slice(x.i+1,x.i+4),move=kind==='Demand'?Math.max(...next.map(v=>v.close))-x.p:x.p-Math.min(...next.map(v=>v.close));if(move>a*1.5)zones.push({low:x.p-a*.2,high:x.p+a*.2,kind,touches:1});}}
  for(const z of zones){if(z.kind==='Resistance'&&c.close>z.high&&cs.slice(-8,-1).some(p=>p.close>z.high)&&c.low<=z.high+a*.25){z.kind='Support';z.label='Previous resistance turned support';}else if(z.kind==='Support'&&c.close<z.low&&cs.slice(-8,-1).some(p=>p.close<z.low)&&c.high>=z.low-a*.25){z.kind='Resistance';z.label='Previous support turned resistance';}else z.label=`${z.touches>=3?'Major':'Intraday'} ${z.kind.toLowerCase()}`;}
  const support=zones.filter(z=>z.kind==='Support'&&z.low<c.close).sort((a,b)=>b.high-a.high)[0],resistance=zones.filter(z=>z.kind==='Resistance'&&z.high>c.close).sort((a,b)=>a.low-b.low)[0];
  const lastH=sw.highs.at(-1),lastL=sw.lows.at(-1);const fib=lastH&&lastL?[.5,.618].map(r=>({ratio:r,price:lastH.i>lastL.i?lastH.p-(lastH.p-lastL.p)*r:lastL.p+(lastH.p-lastL.p)*r})):[];
  const near=(p:number)=>c.low<=p+a*.25&&c.high>=p-a*.25;
  const confluence:string[]=[];if(trend!=='Neutral')confluence.push(`${trend} trend`);if(support&&near(support.high))confluence.push('Horizontal support');if(resistance&&near(resistance.low))confluence.push('Horizontal resistance');if((s8&&near(s8))||(s21&&near(s21)))confluence.push('8 / 21 SMA dynamic level');if(fib.some(f=>near(f.price)))confluence.push('50 / 61.8% Fibonacci');if(!confluence.some(s=>s.startsWith('Horizontal'))&&zones.some(z=>['Supply','Demand'].includes(z.kind)&&near((z.high+z.low)/2)))confluence.push('Supply / demand reaction');
  const pts=trend==='Bullish'?sw.lows:sw.highs;let trendline:number|null=null;if(pts.length>=2){const [p,q]=pts.slice(-2);trendline=q.p+(q.p-p.p)/(q.i-p.i)*(Math.min(120,cs.length)-1-q.i);if(near(trendline))confluence.push('Confirmed swing trendline');}
  const atBoundary=c.close-rl<a*.7||rh-c.close<a*.7;
  const strategies=['Pin bar','Engulfing bar','Inside bar','Inside false breakout','Fibonacci','Moving average','Support / resistance','Supply / demand','Sideways boundary'].map(name=>{
    const found=ps.find(p=>name==='Inside bar'?(p.name==='Inside bar'||p.name==='Inside breakout'):p.name===name),context=confluence.length>=2&&(!side||atBoundary),valid=!!found&&found.bias!=='Neutral'&&context&&(found.bias===trend||side||name==='Inside false breakout');
    let result=found?.bias||'None',reason=found?.reason||'No matching formation in the latest completed candle.';
    if(name==='Fibonacci'){result=fib.some(f=>near(f.price))?(trend==='Bearish'?'Resistance':'Support'):'None';reason='Confirmed recent swing retracements; confluence only.';}
    if(name==='Moving average'){result=trend;reason='8/21/50 alignment and confirmed structure; 200 SMA is broader context.';}
    if(name==='Support / resistance'){result=support&&near(support.high)?'Support':resistance&&near(resistance.low)?'Resistance':'None';reason='Clusters of confirmed swing reactions, expressed as zones.';}
    if(name==='Supply / demand'){result=zones.find(z=>['Supply','Demand'].includes(z.kind)&&near((z.high+z.low)/2))?.kind||'None';reason='Observed displacement from a confirmed swing; no order-book assumption.';}
    if(name==='Sideways boundary'){result=side?(atBoundary?'At boundary':'Mid-range · WAIT'):'No range';reason=`${touchesHigh} upper / ${touchesLow} lower touches; midpoint ${round((rh+rl)/2)}.`;}
    const directional=!!found&&found.bias!=='Neutral',withTrend=directional&&found!.bias===trend,atSupport=!!support&&near(support.high),atResistance=!!resistance&&near(resistance.low),atFib=fib.some(f=>near(f.price)),atLine=trendline!=null&&near(trendline),atMA=(n:8|21)=>{const ma=n===8?s8:s21;return ma!=null&&near(ma);};
    const variants=name==='Pin bar'?[{name:'With prevailing trend',valid:withTrend},{name:'With independent confluence',valid:directional&&confluence.length>=2},{name:'At support',valid:directional&&atSupport},{name:'At resistance',valid:directional&&atResistance},{name:'At dynamic 21 SMA',valid:withTrend&&atMA(21)}]:name==='Engulfing bar'?[{name:'With prevailing trend',valid:withTrend},{name:'At support / resistance',valid:directional&&(atSupport||atResistance)},{name:'With 8 SMA',valid:withTrend&&atMA(8)&&!side},{name:'With 21 SMA',valid:withTrend&&atMA(21)&&!side},{name:'Near Fibonacci retracement',valid:directional&&atFib},{name:'Near confirmed trendline',valid:directional&&atLine},{name:'In supply / demand zone',valid:directional&&zones.some(z=>['Supply','Demand'].includes(z.kind)&&near((z.high+z.low)/2))},{name:'At sideways boundary',valid:directional&&side&&atBoundary}]:name==='Inside bar'?[{name:'Bullish breakout',valid:ps.some(p=>p.name==='Inside breakout'&&p.bias==='Bullish')},{name:'Bearish breakout',valid:ps.some(p=>p.name==='Inside breakout'&&p.bias==='Bearish')},{name:'Compression at support',valid:!!found&&atSupport},{name:'Compression at resistance',valid:!!found&&atResistance},{name:'Near Fibonacci',valid:!!found&&atFib},{name:'Prevailing trend context',valid:!!found&&trend!=='Neutral'}]:name==='Inside false breakout'?[{name:'Bullish failed breakdown',valid:found?.bias==='Bullish'&&context},{name:'Bearish failed breakout',valid:found?.bias==='Bearish'&&context},{name:'Fibonacci confluence',valid:directional&&atFib}]:[];
    return {name,result,valid,reason,variants,timeframe:'5m',confirmation:valid?'Context aligned; require statistical and higher-timeframe validation.':found?'Await trend, meaningful level and breakout/rejection confirmation.':'No actionable setup.',invalidation:found?.bias==='Bullish'?`Close below ${round(c.low)}`:found?.bias==='Bearish'?`Close above ${round(c.high)}`:'No active setup'};
  });
  const today=cs.filter(x=>day(x.time)===day(c.time)),v=today.reduce((s,x)=>s+(x.volume||0),0),vwap=v>0?today.reduce((s,x)=>s+(x.high+x.low+x.close)/3*(x.volume||0),0)/v:null;
  return {trend,structure,regime,atr:a,sma:{8:s8,21:s21,50:s50,200:s200},vwap,patterns:ps,zones:zones.filter(z=>Math.abs((z.high+z.low)/2-c.close)<a*10),support,resistance,fib,trendline,confluence,strategies,range:{high:rh,low:rl,mid:(rh+rl)/2,touchesHigh,touchesLow},intraday:{high:Math.max(...today.map(x=>x.high)),low:Math.min(...today.map(x=>x.low))},side,atBoundary};
}
export type Analysis=NonNullable<ReturnType<typeof analyze>>;
export function entryLevels(last:Candle|null,atrValue:number|null|undefined){
  if(!last||!Number.isFinite(atrValue)||!atrValue||atrValue<=0)return null;
  const tick=0.05,buffer=Math.max(tick,Math.ceil(atrValue*0.1/tick)*tick);
  const buy=Math.ceil((last.high+buffer-1e-9)/tick)*tick;
  const sell=Math.floor((last.low-buffer+1e-9)/tick)*tick;
  return sell>0?{buy:round(buy),sell:round(sell),buffer:round(buffer),asOf:last.time}:null;
}
export function features(cs:Candle[]) {const a=atr(cs)||1,c=cs.at(-1)!,s8=sma(cs,8)||c.close,s21=sma(cs,21)||c.close;const ps=patterns(cs);return [(c.close-c.open)/a,(c.close-s21)/a,(s8-s21)/a,(c.high-c.low)/a,(c.high-Math.max(c.open,c.close))/a,(Math.min(c.open,c.close)-c.low)/a,(c.close-cs.at(-6)!.close)/a,ps.some(x=>x.primary&&x.bias==='Bullish')?1:0,ps.some(x=>x.primary&&x.bias==='Bearish')?1:0,Math.sin(((c.time+IST)%86400000)/86400000*2*Math.PI),a];}
export type Sample={x:number[];up:number;down:number;body:number;range:number;first:'upper'|'lower'|'neither'|'unknown';both:boolean;time:number;regime:string;strategy:string;path?:{up:number;down:number}[];};
export function firstTouch(minutes:Candle[],ref:number){let first:Sample['first']='neither',both=false,up=false,down=false;for(const c of minutes){const u=c.high>=ref+10,d=c.low<=ref-10;if(first==='neither'&&(u||d))first=u&&d?'unknown':u?'upper':'lower';up ||=u;down ||=d;}both=up&&down;return {first,both};}
export function buildSamples(cs:Candle[],minutes:Candle[]=[]):Sample[]{const out:Sample[]=[];const byTime=new Map<number,Candle[]>();for(const c of minutes){const t=bucket(c.time,5);byTime.set(t,[...(byTime.get(t)||[]),c]);}for(let i=60;i<cs.length;i++){const c=cs[i],history=cs.slice(Math.max(0,i-240),i);if(c.time!==cs[i-1].time+FIVE)continue;const a=atr(history)||1,m=(byTime.get(c.time)||[]).sort((x,y)=>x.time-y.time),ordered=m.length===5&&m.every((v,j)=>v.complete&&v.time===c.time+j*MINUTE),touch=ordered?firstTouch(m,c.open):{first:(c.high<c.open+10&&c.low>c.open-10?'neither':'unknown') as Sample['first'],both:c.high>=c.open+10&&c.low<=c.open-10};const an=analyze(history)!;out.push({x:features(history),up:(c.high-c.open)/a,down:(c.open-c.low)/a,body:(c.close-c.open)/a,range:(c.high-c.low)/a,path:ordered?m.map(v=>({up:(v.high-c.open)/a,down:(c.open-v.low)/a})):undefined,...touch,time:c.time,regime:an.regime,strategy:an.patterns.find(p=>p.primary)?.name||'No pattern'});}return out;}
export function frequency(n:number,total:number){if(!total)return null;const p=n/total,z=1.96,d=1+z*z/total,m=(p+z*z/(2*total))/d,w=z*Math.sqrt(p*(1-p)/total+z*z/(4*total*total))/d;return {p,n,total,interval:[Math.max(0,m-w),Math.min(1,m+w)]};}
export type Forecast=NonNullable<ReturnType<typeof forecast>>;
export function rebaseForecast<T extends Forecast>(value:T,reference:number):T{
  if(!Number.isFinite(reference)||reference<=0)return value;
  const shift=reference-value.reference,move=(price:number)=>round(price+shift);
  return {...value,reference,high:move(value.high),low:move(value.low),highInterval:value.highInterval.map(move),lowInterval:value.lowInterval.map(move),afterBuy:value.afterBuy?{...value.afterBuy,entry:move(value.afterBuy.entry),target:move(value.afterBuy.target)}:null,baseline:{high:move(value.baseline.high),low:move(value.baseline.low)}};
}
export function forecast(cs:Candle[],ref:number,target:number,samples:Sample[],validated=0){
  if(cs.length<300||!Number.isFinite(ref)||ref<=0)return null;const a=atr(cs)||1,x=features(cs),eligible=samples.filter(s=>s.time+FIVE<=target).slice(-1500);
  if(eligible.length<120)return null;
  const centers=x.map((_,j)=>mean(eligible.map(s=>s.x[j])));
  const scales=x.map((_,j)=>Math.max(.15,Math.sqrt(mean(eligible.map(s=>(s.x[j]-centers[j])**2)))));
  const peers=eligible.map(s=>({s,d:s.x.reduce((sum,v,j)=>sum+((v-x[j])/scales[j])**2,0)})).sort((a,b)=>a.d-b.d).slice(0,Math.max(60,Math.min(120,Math.round(Math.sqrt(eligible.length)*3)))).map(x=>x.s);
  const up=peers.map(s=>s.up*a),down=peers.map(s=>s.down*a),body=peers.map(s=>s.body*a),n=peers.length,ready=validated>=100;
  const freq=(f:(s:Sample)=>boolean)=>ready?frequency(peers.filter(f).length,n):null;
  const bullish=freq(s=>s.body*a>1),bearish=freq(s=>s.body*a< -1),sideways=freq(s=>Math.abs(s.body*a)<=1),thresholds=[5,10,15].map(t=>({points:t,up:freq(s=>s.up*a>=t),down:freq(s=>s.down*a>=t)}));
  const ordered=peers.map(s=>{let first:Sample['first']='neither';if(s.path?.length===5){for(const m of s.path){const u=m.up*a>=10,d=m.down*a>=10;if(first==='neither'&&(u||d))first=u&&d?'unknown':u?'upper':'lower';}}else{const u=s.up*a>=10,d=s.down*a>=10;first=u&&d?'unknown':u?'upper':d?'lower':'neither';}return {...s,first};});
  const sequence=ordered.filter(s=>s.first!=='unknown');const first=(s:string)=>ready&&sequence.length>=60?frequency(sequence.filter(p=>p.first===s).length,sequence.length):null;
  const buyLevel=entryLevels(cs.at(-1)||null,a),buyOffset=buyLevel?buyLevel.buy-ref:null;
  const fullPaths=peers.filter(s=>s.path?.length===5),postCrossing=buyOffset!=null&&buyOffset>0?fullPaths.flatMap(s=>{
    const at=s.path!.findIndex(m=>m.up*a>=buyOffset);
    return at<0?[]:[Math.max(...s.path!.slice(at).map(m=>m.up*a))];
  }):[];
  const afterBuy=buyLevel&&postCrossing.length>=30?{entry:buyLevel.buy,target:round(ref+quantile(postCrossing,.5)),samples:postCrossing.length,pathSamples:fullPaths.length,method:'Median high from first trigger-crossing minute onward'}:null;
  const b=mean(body),direction=ready?(bullish!.p>.55?'Bullish':bearish!.p>.55?'Bearish':sideways!.p>.4?'Sideways':'Uncertain'):'Uncertain';
  return {id:`${target}`,target,createdAt:Date.now(),asOf:target,reference:ref,high:round(ref+quantile(up,.5)),low:round(ref-quantile(down,.5)),highInterval:[round(ref+quantile(up,.1)),round(ref+quantile(up,.9))],lowInterval:[round(ref-quantile(down,.9)),round(ref-quantile(down,.1))],afterBuy,expectedBody:round(b),expectedRange:round(mean(peers.map(s=>s.range*a))),direction,bullish,bearish,sideways,smallRange:freq(s=>s.range*a<=10),thresholds,upperFirst:first('upper'),lowerFirst:first('lower'),neither:first('neither'),both:freq(s=>s.up*a>=10&&s.down*a>=10),sequenceSamples:sequence.length,samples:n,trainingSamples:eligible.length,validated,ready,method:'Rolling historical analogues · v1',confidence:ready?'Empirical · validation required':'Unvalidated',baseline:{high:round(ref+quantile(eligible.map(s=>s.up*a),.5)),low:round(ref-quantile(eligible.map(s=>s.down*a),.5))}};
}
export function evaluate(f:Forecast,c:Candle,minutes:Candle[]=[]){const t=minutes.length===5?firstTouch(minutes,f.reference):{first:'unknown',both:c.high>=f.reference+10&&c.low<=f.reference-10};return {id:f.id,target:c.time,actualHigh:c.high,actualLow:c.low,actualClose:c.close,highError:Math.abs(f.high-c.high),lowError:Math.abs(f.low-c.low),highCovered:c.high>=f.highInterval[0]&&c.high<=f.highInterval[1],lowCovered:c.low>=f.lowInterval[0]&&c.low<=f.lowInterval[1],actualDirection:c.close-f.reference>1?'Bullish':c.close-f.reference< -1?'Bearish':'Sideways',up10:c.high>=f.reference+10,down10:c.low<=f.reference-10,...t,baselineHighError:Math.abs(f.baseline.high-c.high),baselineLowError:Math.abs(f.baseline.low-c.low)};}
export type Outcome=ReturnType<typeof evaluate>;
export function metrics(rows:{forecast:Forecast;result:Outcome;regime?:string;strategy?:string}[]){
  const r=rows.map(x=>x.result),he=r.map(x=>x.highError),le=r.map(x=>x.lowError),direction=rows.filter(x=>x.forecast.direction!=='Uncertain'),seq=rows.filter(x=>x.result.first!=='unknown'&&x.forecast.upperFirst&&x.forecast.lowerFirst&&x.forecast.neither);
  const group=(key:(x:typeof rows[number])=>string)=>Object.entries(Object.groupBy(rows,key)).map(([name,items])=>({name,n:items!.length,highMAE:round(mean(items!.map(x=>x.result.highError))),lowMAE:round(mean(items!.map(x=>x.result.lowError)))}));
  return {falseSignals:direction.filter(x=>x.forecast.direction!==x.result.actualDirection).length,missedOpportunities:rows.filter(x=>x.forecast.direction==='Uncertain'&&(x.result.up10||x.result.down10)).length,n:r.length,from:r[0]?.target||null,to:r.at(-1)?.target||null,highMAE:r.length?round(mean(he)):null,lowMAE:r.length?round(mean(le)):null,highMedian:r.length?round(quantile(he,.5)):null,lowMedian:r.length?round(quantile(le,.5)):null,highWithin5:frequency(he.filter(x=>x<=5).length,r.length),lowWithin5:frequency(le.filter(x=>x<=5).length,r.length),direction:frequency(direction.filter(x=>x.forecast.direction===x.result.actualDirection).length,direction.length),bullishAccuracy:frequency(direction.filter(x=>x.forecast.direction==='Bullish'&&x.result.actualDirection==='Bullish').length,direction.filter(x=>x.forecast.direction==='Bullish').length),bearishAccuracy:frequency(direction.filter(x=>x.forecast.direction==='Bearish'&&x.result.actualDirection==='Bearish').length,direction.filter(x=>x.forecast.direction==='Bearish').length),highCoverage:frequency(r.filter(x=>x.highCovered).length,r.length),lowCoverage:frequency(r.filter(x=>x.lowCovered).length,r.length),up10:frequency(r.filter(x=>x.up10).length,r.length),down10:frequency(r.filter(x=>x.down10).length,r.length),firstTouch:frequency(seq.filter(x=>{const p=x.forecast;return [['upper',p.upperFirst!.p],['lower',p.lowerFirst!.p],['neither',p.neither!.p]].sort((a,b)=>Number(b[1])-Number(a[1]))[0][0]===x.result.first;}).length,seq.length),baselineHighMAE:r.length?round(mean(r.map(x=>x.baselineHighError))):null,baselineLowMAE:r.length?round(mean(r.map(x=>x.baselineLowError))):null,byRegime:group(x=>x.regime||'Unknown'),byStrategy:group(x=>x.strategy||'No pattern'),byTime:group(x=>new Date(x.forecast.target+IST).toISOString().slice(11,13)+':00 IST'),waitQuality:frequency(rows.filter(x=>x.forecast.direction==='Uncertain'&&x.result.actualDirection==='Sideways').length,rows.filter(x=>x.forecast.direction==='Uncertain').length)};
}
export function walkForward(cs:Candle[],minutes:Candle[],limit=400){const samples=buildSamples(cs,minutes),rows:{forecast:Forecast;result:Outcome;regime:string;strategy:string}[]=[];const byTime=new Map<number,Candle[]>();for(const c of minutes){const t=bucket(c.time,5);byTime.set(t,[...(byTime.get(t)||[]),c]);}for(let i=Math.max(300,cs.length-limit);i<cs.length;i++){const c=cs[i];if(c.time!==cs[i-1].time+FIVE)continue;const history=cs.slice(Math.max(0,i-1600),i),f=forecast(history,c.open,c.time,samples,rows.length);if(!f)continue;const a=analyze(history)!;rows.push({forecast:f,result:evaluate(f,c,byTime.get(c.time)||[]),regime:a.regime,strategy:a.patterns.find(p=>p.primary)?.name||'No pattern'});}return {rows,metrics:metrics(rows)};}
export function decision(a:Analysis|null,f:Forecast|null,context:{trend:string}[],fresh:boolean,validatedDirection:{p:number;interval:number[]}|null){
  const reasons:string[]=[];if(!fresh)reasons.push('Fresh opening reference unavailable.');if(!f?.ready)reasons.push('At least 100 out-of-sample forecasts required.');if(!validatedDirection||validatedDirection.interval[0]<=.5)reasons.push('Directional edge not established above chance.');const setup=a?.strategies.find(s=>s.valid),bias=setup?.result;if(!setup)reasons.push('No contextual book setup confirmed.');if(!bias||context.length<2||context.some(x=>x.trend!==bias))reasons.push('15m / 30m context is not aligned.');if(a&&(a.regime.includes('Choppy')||a.side&&!a.atBoundary))reasons.push('Unclear structure or middle of range.');const sign=bias==='Bullish'?1:-1,entry=f?.reference||0,stop=a?entry-sign*Math.max(a.atr*.75,1):0,target=f?(sign===1?f.high:f.low):0,risk=Math.abs(entry-stop),reward=Math.max(0,(target-entry)*sign),rr=risk?reward/risk:0;if(rr<1.5)reasons.push('Expected reward/risk below 1.5.');return {signal:reasons.length?'WAIT':sign===1?'BUY':'SELL',reasons,setup:setup?.name||'None',entry:entry||null,stop:entry?round(stop):null,target1:target||null,target2:entry&&a?round(entry+sign*a.atr*2):null,risk:round(risk),reward:round(reward),rr:round(rr),invalidation:setup?.invalidation||'Await a confirmed setup.'};
}
export const defaultRisk={maxRisk:1000,maxDailyLoss:3000,maxTrades:5,quantity:1,spread:0.5,slippage:0.5,feePerSide:20,taxBps:2,stopMethod:'ATR',targetMethod:'2R',notify:false,probabilityThreshold:0.65};
export type Risk=typeof defaultRisk;
export function paperProjection(side:'BUY'|'SELL',entry:number,stop:number,target:number,quantity:number,risk:Risk){
  const sign=side==='BUY'?1:-1;
  if(![entry,stop,target,quantity].every(Number.isFinite)||entry<=0||stop<=0||target<=0||!Number.isInteger(quantity)||quantity<=0||(entry-stop)*sign<=0||(target-entry)*sign<=0)return null;
  const outcome=(level:number)=>{const exit=level-sign*(risk.slippage+risk.spread/2),costs=risk.feePerSide*2+(entry+exit)*quantity*risk.taxBps/10000;return {exit:round(exit),net:round((exit-entry)*sign*quantity-costs)};};
  return {atTarget:outcome(target),atStop:outcome(stop)};
}
export type Trade={id:string;source:string;instrument:string;side:'BUY'|'SELL';quantity:number;entry:number;stop:number;target:number;openedAt:number;status:string;exit?:number;closedAt?:number;pnl?:number;costs?:number;reason?:string;risk:Risk;lastEvaluated?:number};
export function tradeExit(t:Trade,c:Candle):Trade {if(t.status!=='OPEN'||c.time<t.openedAt||c.time<=(t.lastEvaluated||0))return t;const buy=t.side==='BUY',stop=buy?c.low<=t.stop:c.high>=t.stop,target=buy?c.high>=t.target:c.low<=t.target;if(!stop&&!target)return {...t,lastEvaluated:c.time};const gapStop=buy?c.open<t.stop:c.open>t.stop,px=stop?(gapStop?c.open:t.stop):t.target,exit=px+(buy?-1:1)*(t.risk.slippage+t.risk.spread/2),costs=t.risk.feePerSide*2+(t.entry+exit)*t.quantity*t.risk.taxBps/10000,pnl=(buy?exit-t.entry:t.entry-exit)*t.quantity-costs;return {...t,status:'CLOSED',exit:round(exit),closedAt:c.time+MINUTE,pnl:round(pnl),costs:round(costs),reason:stop&&target?'Both hit in minute; conservative stop-first':stop?'Stop loss':'Target',lastEvaluated:c.time};}
export function demoCandles():Candle[]{let seed=73,price=24500;const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;},out:Candle[]=[];for(let d=0;d<28;d++){const start=Date.UTC(2026,9,5+d,3,45);if(!session(start))continue;for(let i=0;i<375;i++){const drift=Math.sin(d*.8)*.34+Math.sin(i/60)*.21,open=price,close=open+drift+(rand()-.5)*6,high=Math.max(open,close)+rand()*3.5,low=Math.min(open,close)-rand()*3.5;out.push({time:start+i*MINUTE,open:round(open),high:round(high),low:round(low),close:round(close),volume:null,complete:true});price=close;}}return out;}
