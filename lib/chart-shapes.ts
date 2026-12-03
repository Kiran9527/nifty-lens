import {bucket,confirmedSwings,day,MINUTE,type Candle} from './market';

export type FallingBroadeningWedge={
  start:number;end:number;confirmedAt:number;breakout:number|null;
  upperStart:number;upperEnd:number;lowerStart:number;lowerEnd:number;
  score:number;
};

const at=(start:number,end:number,a:number,b:number,index:number)=>a+(b-a)*(index-start)/(end-start);
function adjacentTradingBars(previous:Candle,next:Candle,intervalMinutes:number){
  if(intervalMinutes===1440)return next.time>previous.time;
  if(next.time===previous.time+intervalMinutes*MINUTE)return true;
  const sessionEnd=bucket(previous.time,1440)+375*MINUTE;
  return previous.time<sessionEnd&&previous.time+intervalMinutes*MINUTE>=sessionEnd&&next.time===bucket(next.time,1440)&&day(next.time)>day(previous.time);
}

/** Uses only confirmed pivots and completed candles supplied by the caller. */
export function fallingBroadeningWedges(candles:Candle[],intervalMinutes:number):FallingBroadeningWedge[]{
  if(candles.length<18)return [];
  const swings=confirmedSwings(candles,intervalMinutes,2),highs=swings.filter(p=>p.kind==='H'||p.kind==='HH'||p.kind==='LH'),lows=swings.filter(p=>p.kind==='L'||p.kind==='HL'||p.kind==='LL'),candidates:FallingBroadeningWedge[]=[];
  for(let h=1;h<highs.length;h++)for(let l=1;l<lows.length;l++){
    const [h1,h2]=[highs[h-1],highs[h]],[l1,l2]=[lows[l-1],lows[l]];
    const start=Math.min(h1.index,l1.index),end=Math.max(h2.index,l2.index),length=end-start;
    if(length<12||length>80||h1.index>=h2.index||l1.index>=l2.index)continue;
    if(Math.abs(h1.index-l1.index)>length*.45||Math.abs(h2.index-l2.index)>length*.45)continue;
    if(candles.slice(start,end+1).some((c,i)=>!c.complete||i>0&&!adjacentTradingBars(candles[start+i-1],c,intervalMinutes)))continue;
    const highSlope=(h2.price-h1.price)/(h2.index-h1.index),lowSlope=(l2.price-l1.price)/(l2.index-l1.index);
    if(!(highSlope<0&&lowSlope<highSlope))continue;
    const upper=(i:number)=>h1.price+highSlope*(i-h1.index),lower=(i:number)=>l1.price+lowSlope*(i-l1.index);
    const upperStart=upper(start),upperEnd=upper(end),lowerStart=lower(start),lowerEnd=lower(end),widthStart=upperStart-lowerStart,widthEnd=upperEnd-lowerEnd;
    if(widthStart<=0||widthEnd<widthStart*1.2)continue;
    let within=0;for(let i=start;i<=end;i++){const width=upper(i)-lower(i),c=candles[i];if(c.close<=upper(i)+width*.12&&c.close>=lower(i)-width*.12)within++;}
    const containment=within/(length+1);if(containment<.85)continue;
    const confirmedAt=Math.max(h2.index,l2.index)+2;
    if(confirmedAt>=candles.length||!candles[confirmedAt].complete)continue;
    let breakout:number|null=null;
    for(let i=confirmedAt;i<Math.min(candles.length,end+16);i++){
      const c=candles[i],prev=candles[i-1];
      if(!c.complete||!adjacentTradingBars(prev,c,intervalMinutes))break;
      const buffer=Math.max(.05,(upper(i)-lower(i))*.025);
      if(c.close<lower(i)-buffer)break;
      if(prev.close<=upper(i-1)+buffer&&c.close>upper(i)+buffer){breakout=i;break;}
    }
    candidates.push({start,end,confirmedAt,breakout,upperStart,upperEnd,lowerStart,lowerEnd,score:containment*2+Math.min(2,widthEnd/widthStart)+length*.01+(breakout==null?0:1)});
  }
  candidates.sort((a,b)=>b.score-a.score||b.end-a.end);
  const selected:FallingBroadeningWedge[]=[];
  for(const candidate of candidates){if(selected.length>=3)break;if(selected.some(other=>Math.max(0,Math.min(candidate.end,other.end)-Math.max(candidate.start,other.start)+1)/Math.min(candidate.end-candidate.start+1,other.end-other.start+1)>.5))continue;selected.push(candidate);}
  return selected.sort((a,b)=>a.start-b.start);
}

export function wedgeUpperAt(wedge:FallingBroadeningWedge,index:number){return at(wedge.start,wedge.end,wedge.upperStart,wedge.upperEnd,index);}
