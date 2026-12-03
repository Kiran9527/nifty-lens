export type Instrument={instrument_key:string;name:string;trading_symbol:string;segment:string;instrument_type:string;lot_size?:number;expiry?:number;};
export function normalizeInstruments(raw:unknown):Instrument[]{
  if(!Array.isArray(raw))throw new Error('Upstox returned an invalid instrument list.');
  return raw.flatMap(x=>{
    if(!x||typeof x.instrument_key!=='string'||typeof x.name!=='string'||typeof x.segment!=='string'||!x.instrument_key.startsWith(x.segment+'|'))return [];
    const expiry=typeof x.expiry==='number'?x.expiry:typeof x.expiry==='string'?Date.parse(x.expiry+'T15:30:00+05:30'):undefined;
    return [{instrument_key:x.instrument_key,name:x.name,trading_symbol:typeof x.trading_symbol==='string'?x.trading_symbol:x.name,segment:x.segment,instrument_type:String(x.instrument_type||''),lot_size:typeof x.lot_size==='number'?x.lot_size:undefined,expiry:Number.isFinite(expiry)?expiry:undefined}];
  });
}
export function findNiftyIndex(items:Instrument[]){const index=items.find(x=>x.segment==='NSE_INDEX'&&x.instrument_type==='INDEX'&&/^nifty 50$/i.test(x.name));if(!index)throw new Error('NIFTY 50 could not be verified in the official Upstox instrument response.');return index;}
export function selectableInstrument(items:Instrument[],key:string,now=Date.now()){return items.find(x=>x.instrument_key===key&&x.instrument_key.startsWith(`${x.segment}|`)&&((x.segment==='NSE_EQ'&&x.instrument_type==='EQ')||(x.segment==='NSE_INDEX'&&x.instrument_type==='INDEX'&&/^nifty 50$/i.test(x.name))||(x.segment==='NSE_FO'&&['FUT','CE','PE'].includes(x.instrument_type)&&Number.isInteger(x.lot_size)&&(x.lot_size??0)>0&&Number.isFinite(x.expiry)&&(x.expiry??0)>now)));}
