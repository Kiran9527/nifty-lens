// Minimal read-only V3 decoder. Field numbers are verified against docs/MarketDataFeed.proto.
// Unknown fields are skipped, and lengths are checked before reading.
type Value=number|Uint8Array;
export async function feedBytes(data:unknown):Promise<Uint8Array|null>{
  if(ArrayBuffer.isView(data))return new Uint8Array(data.buffer,data.byteOffset,data.byteLength);
  if(Object.prototype.toString.call(data)==='[object ArrayBuffer]')return new Uint8Array(data as ArrayBuffer);
  if(data&&typeof data==='object'&&'arrayBuffer' in data&&typeof data.arrayBuffer==='function')return new Uint8Array(await data.arrayBuffer());
  return null;
}
function message(bytes:Uint8Array):Map<number,Value[]>{let p=0;const out=new Map<number,Value[]>();const varint=()=>{let n=0,s=0;for(let i=0;i<10;i++){if(p>=bytes.length)throw new Error('Truncated varint');const b=bytes[p++];n+=(b&127)*2**s;if(!(b&128))return n;s+=7;}throw new Error('Invalid varint');};while(p<bytes.length){const tag=varint(),field=Math.floor(tag/8),wire=tag&7;let v:Value;if(!field)throw new Error('Invalid protobuf tag');if(wire===0)v=varint();else if(wire===1){if(p+8>bytes.length)throw new Error('Truncated double');v=new DataView(bytes.buffer,bytes.byteOffset+p,8).getFloat64(0,true);p+=8;}else if(wire===2){const n=varint();if(n<0||p+n>bytes.length)throw new Error('Invalid field length');v=bytes.slice(p,p+n);p+=n;}else if(wire===5){if(p+4>bytes.length)throw new Error('Truncated fixed32');p+=4;continue;}else throw new Error('Unsupported protobuf wire type');out.set(field,[...(out.get(field)||[]),v]);}return out;}
const nested=(m:Map<number,Value[]>,f:number)=>{const v=m.get(f)?.[0];return v instanceof Uint8Array?message(v):new Map<number,Value[]>();};
export function decodeFeed(bytes:Uint8Array){const root=message(bytes),time=Number(root.get(3)?.[0]||0),ticks:{instrument:string;price:number;time:number;previousClose:number}[]=[];
for(const entry of root.get(2)||[]){if(!(entry instanceof Uint8Array))continue;const map=message(entry),key=map.get(1)?.[0];if(!(key instanceof Uint8Array))continue;const feed=nested(map,2),full=nested(feed,2),index=nested(full,2),market=nested(full,1);let ltpc=nested(feed,1);if(!ltpc.size)ltpc=nested(index.size?index:market,1);if(!ltpc.size)ltpc=nested(nested(feed,3),1);const price=Number(ltpc.get(1)?.[0]),ts=Number(ltpc.get(2)?.[0]||time),previousClose=Number(ltpc.get(4)?.[0]);if(Number.isFinite(price)&&price>0)ticks.push({instrument:new TextDecoder().decode(key),price,time:ts,previousClose});}return {time,ticks,type:Number(root.get(1)?.[0]||0)};}
