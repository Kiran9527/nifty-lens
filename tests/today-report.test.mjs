import test from 'node:test';
import assert from 'node:assert/strict';
import ExcelJS from 'exceljs';
import { istDayBounds, makeTodayWorkbook } from '../tmp/today-report.mjs';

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
    patterns: [{ time: start, pattern: { name: 'Pin bar', bias: 'Bullish', primary: true, reason: 'Rejection' }, next5: null, next10: null }],
  };
  const bytes = await makeTodayWorkbook(data);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(Buffer.from(bytes));
  assert.deepEqual(wb.worksheets.map(x => x.name), ['Today summary', 'Candles 5m', 'Forecasts', 'Paper trades', 'Patterns']);
  assert.equal(wb.getWorksheet('Today summary').getCell('B19').value, 1);
  assert.equal(wb.getWorksheet('Today summary').getImages().length, 1);
  assert.equal(wb.getWorksheet('Candles 5m').getCell('C2').value, 105);
  assert.equal(wb.getWorksheet('Paper trades').getCell('K2').value, 5);
  assert.equal(wb.getWorksheet('Patterns').getCell('B2').value, 'Pin bar');
});
