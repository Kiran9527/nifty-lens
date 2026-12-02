import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeInstruments,findNiftyIndex} from '../tmp/instruments.mjs';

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
