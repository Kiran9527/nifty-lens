import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { istDayBounds, makeTodayWorkbook, patternReadout } from '../tmp/today-report.mjs';

test('IST report day changes at local midnight', () => {
  const before = istDayBounds(Date.parse('2026-12-03T18:29:59Z'));
  const after = istDayBounds(Date.parse('2026-12-03T18:30:00Z'));
  assert.equal(before.date, '2026-12-03');
  assert.equal(after.date, '2026-12-04');
  assert.equal(after.start, Date.parse('2026-12-03T18:30:00Z'));
});

test('Excel report contains typed OHLC, settled accuracy, trades, and candle image', async () => {
  const start = Date.parse('2026-12-04T03:45:00Z');
  const candle = { time: start, open: 100, high: 105, low: 99, close: 104, volume: 200, complete: true };
  const data = {
    date: '2026-12-04', generatedAt: start + 600000, label: 'Test stock', instrument: 'NSE_EQ|123', source: 'Upstox',
    minutes: [candle], candles: [candle], levels: { buy: 106, sell: 98, buffer: 1, asOf: start },
    forecasts: [{ forecast: { target: start, direction: 'Bullish', high: 106, low: 98, decision: { signal: 'BUY' }, strategy: 'Pin bar' }, result: { id: 'f1', actualHigh: 105, actualLow: 99, highError: 1, lowError: 1, actualDirection: 'Bullish' } }],
    trades: [{ openedAt: start, instrument: 'NSE_EQ|123', side: 'BUY', quantity: 1, entry: 100, stop: 98, target: 106, status: 'CLOSED', exit: 106, closedAt: start + 600000, pnl: 5, reason: 'Target' }],
    buyMoments: [{ kind: 'Big movement buy moment', instrument: 'NSE_FO|123', label: 'Test option CE', target: start, confirmedAt: start + 123000, quotePrice: 108, buyAbove: 106, stop: 98, targets: [116, 126, 136, 146], strength: 'Strong', source: 'Client-observed live quote', laterHigh: 120, laterMove: 12 }],
    patterns: [{ time: start, pattern: { name: 'Pin bar', bias: 'Bullish', primary: true, reason: 'Rejection' }, next1: null, next3: null, next5: null, next10: null }],
  };
  const bytes = await makeTodayWorkbook(data);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(bytes));
  assert.deepEqual(wb.worksheets.map(x => x.name), ['Today summary', 'Candles 5m', 'Forecasts', 'Paper trades', 'Buy moments', 'Patterns', 'Pattern snapshots']);
  assert.equal(wb.getWorksheet('Today summary').getCell('B19').value, 1);
  assert.equal(wb.getWorksheet('Today summary').getCell('B27').value, 1);
  assert.equal(wb.getWorksheet('Today summary').getImages().length, 1);
  assert.equal(wb.getWorksheet('Candles 5m').getCell('C2').value, 105);
  assert.equal(wb.getWorksheet('Paper trades').getCell('K2').value, 5);
  assert.equal(wb.getWorksheet('Buy moments').getCell('A2').value.toISOString().slice(11, 19), '09:17:03');
  assert.equal(wb.getWorksheet('Buy moments').getColumn(1).numFmt, 'dd mmm yyyy hh:mm:ss');
  assert.equal(wb.getWorksheet('Buy moments').getCell('E2').value, 108);
  assert.equal(wb.getWorksheet('Buy moments').getCell('F2').value, 106);
  assert.equal(wb.getWorksheet('Buy moments').getCell('G2').value, 2);
  assert.equal(wb.getWorksheet('Buy moments').getCell('O2').value, 'No order placed');
  assert.equal(wb.getWorksheet('Buy moments').getCell('P2').value, 120);
  assert.equal(wb.getWorksheet('Buy moments').getCell('Q2').value, 12);
  assert.equal(wb.getWorksheet('Patterns').getCell('B2').value, 'Pin bar');
  assert.equal(wb.getWorksheet('Patterns').getCell('L2').value, 'Rejection');
  assert.match(wb.getWorksheet('Patterns').getCell('M2').value, /pending/);
  assert.equal(wb.getWorksheet('Pattern snapshots').getImages().length, 1);
  assert.match(wb.getWorksheet('Patterns').getCell('O2').value.hyperlink, /Pattern snapshots/);
});

test('pattern readout distinguishes observed movement from a conditional watch level', () => {
  const start = Date.parse('2026-12-04T03:45:00Z');
  const candles = Array.from({ length: 6 }, (_, i) => ({ time: start + i * 300000, open: 100 + i, high: 105 + i, low: 99 + i, close: 104 + i, volume: 100, complete: true }));
  const event = { time: start, pattern: { name: 'Pin bar', bias: 'Bullish', primary: true, reason: 'Rejection' }, next1: 1, next3: 3, next5: 5, next10: null };
  const measured = patternReadout(event, candles);
  assert.match(measured.observed, /\+5\.00 points/);
  assert.match(measured.observed, /matched the pattern bias/);
  assert.match(measured.scenario, /close above 105/);
  assert.match(patternReadout({ ...event, next5: null }, candles.slice(0, 1)).observed, /pending/);
});
