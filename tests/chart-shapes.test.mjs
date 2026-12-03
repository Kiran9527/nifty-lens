import assert from 'node:assert/strict';
import test from 'node:test';
import {fallingBroadeningWedges,wedgeUpperAt} from '../tmp/chart-shapes.mjs';

const first=Date.UTC(2026,11,3,3,45);
function fixture({converging=false,breakout=true,complete=true,gap=false,breakdown=false,interval=5}={}){
  return Array.from({length:40},(_,i)=>{
    const upper=110-.2*i,lower=100-(converging?.05:.6)*i,mid=(upper+lower)/2;
    let open=mid-.3,close=mid+.3,high=mid+1,low=mid-1;
    if([4,14,24].includes(i))high=upper;
    if([8,18,28].includes(i))low=lower;
    if(i===31&&breakdown){open=lower+1;close=lower-2;high=open+1;low=close-1;}
    if(i===33&&breakout){open=upper-.6;close=upper+2;high=close+1;low=open-1;}
    const perDay=Math.floor(375/interval),session=Math.floor(i/perDay),bar=i%perDay;
    return {time:first+session*86400000+(bar+(gap&&i>=33?1:0))*interval*60000,open,high,low,close,complete:i===33?complete:true,volume:null};
  });
}

test('descending expanding boundaries are found and a close confirms breakout',()=>{
  const bars=fixture(),wedges=fallingBroadeningWedges(bars,5),confirmed=wedges.find(w=>w.breakout===33);
  assert(confirmed);
  assert(confirmed.upperEnd<confirmed.upperStart);
  assert(confirmed.lowerEnd<confirmed.lowerStart);
  assert(confirmed.upperEnd-confirmed.lowerEnd>confirmed.upperStart-confirmed.lowerStart);
  assert(bars[33].close>wedgeUpperAt(confirmed,33));
  assert(confirmed.confirmedAt<confirmed.breakout);
});

test('a 15-minute shape can cross the normal overnight session boundary',()=>{
  const wedges=fallingBroadeningWedges(fixture({interval:15}),15);
  assert(wedges.some(w=>w.breakout===33));
});

test('converging boundaries, incomplete bars and a session gap cannot create a breakout label',()=>{
  assert.equal(fallingBroadeningWedges(fixture({converging:true}),5).length,0);
  assert(fallingBroadeningWedges(fixture({complete:false}),5).every(w=>w.breakout==null));
  assert(fallingBroadeningWedges(fixture({breakout:false}),5).every(w=>w.breakout==null));
  assert(fallingBroadeningWedges(fixture({gap:true}),5).every(w=>w.breakout==null));
  assert(fallingBroadeningWedges(fixture({breakdown:true}),5).every(w=>w.breakout==null));
});
