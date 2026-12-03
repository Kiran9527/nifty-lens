import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeInstruments,findNiftyIndex,selectableInstrument} from '../tmp/instruments.mjs';

test('index lookup uses the official returned key and rejects similarly named instruments',()=>{
  const items=normalizeInstruments([{name:'Nifty 50',segment:'NSE_INDEX',instrument_type:'INDEX',instrument_key:'NSE_INDEX|provider-validated-key',trading_symbol:'NIFTY'},{name:'Nifty Next 50',segment:'NSE_INDEX',instrument_type:'INDEX',instrument_key:'NSE_INDEX|another-index'}]);
  assert.equal(findNiftyIndex(items).instrument_key,'NSE_INDEX|provider-validated-key');
  assert.throws(()=>findNiftyIndex(items.slice(1)));
  assert.throws(()=>findNiftyIndex(normalizeInstruments([{...items[0],segment:'NSE_FO',instrument_key:'NSE_FO|contract',instrument_type:'FUT'}])));
});
test('instrument response validation rejects malformed lists and normalizes derivative expiry',()=>{
  assert.throws(()=>normalizeInstruments({data:[]}));
  assert.equal(normalizeInstruments([{name:'Nifty 50',segment:'NSE_INDEX',instrument_key:'NSE_FO|wrong'}]).length,0);
  const [item]=normalizeInstruments([{name:'NIFTY',segment:'NSE_FO',instrument_key:'NSE_FO|test',instrument_type:'FUT',expiry:'2026-12-31',lot_size:50}]);
  assert.equal(item.expiry,Date.parse('2026-12-31T15:30:00+05:30'));
  assert.equal(item.lot_size,50);
});
test('analysis selection accepts NSE equities and NIFTY 50 but rejects unverified derivatives and other indexes',()=>{
 const items=normalizeInstruments([
  {name:'Reliance Industries Ltd',segment:'NSE_EQ',instrument_key:'NSE_EQ|INE002A01018',instrument_type:'EQ',trading_symbol:'RELIANCE'},
  {name:'Nifty 50',segment:'NSE_INDEX',instrument_key:'NSE_INDEX|Nifty 50',instrument_type:'INDEX'},
  {name:'Nifty Bank',segment:'NSE_INDEX',instrument_key:'NSE_INDEX|Nifty Bank',instrument_type:'INDEX'},
  {name:'NIFTY',segment:'NSE_FO',instrument_key:'NSE_FO|123',instrument_type:'FUT'},
 ]);
 assert.equal(selectableInstrument(items,'NSE_EQ|INE002A01018')?.trading_symbol,'RELIANCE');
 assert.equal(selectableInstrument(items,'NSE_INDEX|Nifty 50')?.name,'Nifty 50');
 assert.equal(selectableInstrument(items,'NSE_INDEX|Nifty Bank'),undefined);
 assert.equal(selectableInstrument(items,'NSE_FO|123'),undefined);
});
test('F&O selection requires a supported active contract with a valid lot size',()=>{
 const now=Date.parse('2026-12-03T12:00:00+05:30');
 const items=normalizeInstruments([
  {name:'RELIANCE INDUSTRIES LTD',segment:'NSE_FO',instrument_key:'NSE_FO|59097',instrument_type:'FUT',trading_symbol:'RELIANCE FUT 29 DEC 26',expiry:'2026-12-29',lot_size:500},
  {name:'RELIANCE INDUSTRIES LTD',segment:'NSE_FO',instrument_key:'NSE_FO|132725',instrument_type:'CE',trading_symbol:'RELIANCE 1450 CE 29 DEC 26',expiry:'2026-12-29',lot_size:500},
  {name:'RELIANCE INDUSTRIES LTD',segment:'NSE_FO',instrument_key:'NSE_FO|expired',instrument_type:'PE',expiry:'2026-11-26',lot_size:500},
  {name:'RELIANCE INDUSTRIES LTD',segment:'NSE_FO',instrument_key:'NSE_FO|no-lot',instrument_type:'FUT',expiry:'2026-12-29'},
 ]);
 assert.equal(selectableInstrument(items,'NSE_FO|59097',now)?.lot_size,500);
 assert.equal(selectableInstrument(items,'NSE_FO|132725',now)?.instrument_type,'CE');
 assert.equal(selectableInstrument(items,'NSE_FO|expired',now),undefined);
 assert.equal(selectableInstrument(items,'NSE_FO|no-lot',now),undefined);
});
