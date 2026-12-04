import ExcelJS from 'exceljs';
import { zlibSync } from 'fflate';
import { aggregate, atr, bookPatternMove, bookPatternOccurrences, day, entryLevels, IST, type Candle, type Outcome, type Pattern, type Trade } from './market';
import { db, loadCandles, record } from './store';
import type { SavedForecast } from './service';

const dateTime = (time: number) => new Date(time + IST).toISOString().slice(0, 16).replace('T', ' ') + ' IST';
const pct = (n: number, d: number) => d ? n / d : null;
const mean = (values: number[]) => values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
const num = (value: number | null | undefined) => value == null || !Number.isFinite(value) ? null : value;
export function istDayBounds(now = Date.now()) {
  const date = day(now);
  const start = Date.parse(`${date}T00:00:00Z`) - IST;
  return { date, start, end: start + 86400000 };
}

type TodayData = {
  date: string; generatedAt: number; label: string; instrument: string; source: string;
  minutes: Candle[]; candles: Candle[]; forecasts: { forecast: SavedForecast; result: Outcome | null }[];
  trades: Trade[]; patterns: { time: number; pattern: Pattern; next5: number | null; next10: number | null }[];
  levels: ReturnType<typeof entryLevels>;
};

export async function loadTodayReport(owner: string, now = Date.now()): Promise<TodayData> {
  const { date, start, end } = istDayBounds(now);
  const selected = await record<{ instrument: string; label: string; provider: string }>('indicator_values', owner, `${owner}:dataset`);
  const instrument = selected?.instrument || '';
  const rows = instrument ? await db().prepare('SELECT time,open,high,low,close,volume,complete FROM candles WHERE owner=? AND source=? AND instrument=? AND interval=1 AND time>=? AND time<? ORDER BY time').bind(owner, 'real', instrument, start, end).all<Candle>() : { results: [] as Candle[] };
  const minutes = rows.results.filter(c => !!c.complete && c.time + 60000 <= now).map(c => ({ ...c, complete: true }));
  const candles = aggregate(minutes, 5, now);
  const history = instrument ? aggregate(await loadCandles(owner, 'real', instrument), 5, now) : [];
  const levels = candles.length && (history.at(-1)?.time ?? 0) >= start ? entryLevels(history.at(-1) || null, atr(history)) : null;
  const forecastRows = instrument ? await db().prepare("SELECT payload FROM candle_predictions WHERE owner=? AND instrument=? AND created_at>=? AND created_at<? AND json_extract(payload,'$.kind')='Early forecast' ORDER BY created_at").bind(owner, instrument, start, end).all<{ payload: string }>() : { results: [] as { payload: string }[] };
  const forecasts = forecastRows.results.map(row => JSON.parse(row.payload) as SavedForecast);
  const resultRows = instrument ? await db().prepare("SELECT payload FROM actual_candle_results WHERE owner=? AND id IN (SELECT id FROM candle_predictions WHERE owner=? AND instrument=? AND created_at>=? AND created_at<? AND json_extract(payload,'$.kind')='Early forecast')").bind(owner, owner, instrument, start, end).all<{ payload: string }>() : { results: [] as { payload: string }[] };
  const results = new Map(resultRows.results.map(row => { const r = JSON.parse(row.payload) as Outcome; return [r.id, r] as const; }));
  const tradeRows = await db().prepare("SELECT payload FROM paper_trades WHERE owner=? AND json_extract(payload,'$.source')='real' AND json_extract(payload,'$.openedAt')>=? AND json_extract(payload,'$.openedAt')<? ORDER BY json_extract(payload,'$.openedAt')").bind(owner, start, end).all<{ payload: string }>();
  const patterns = bookPatternOccurrences(candles, 5).flatMap(event => event.patterns.map(pattern => {
    const index = candles.findIndex(c => c.time === event.time);
    const next5 = bookPatternMove(candles, index, 5, 5, pattern.bias);
    const next10 = bookPatternMove(candles, index, 10, 5, pattern.bias);
    return { time: event.time, pattern, next5: next5.points, next10: next10.points };
  }));
  return { date, generatedAt: now, label: selected?.label || 'No selected instrument', instrument, source: selected?.provider || 'Unavailable', minutes, candles, forecasts: forecasts.map(forecast => ({ forecast, result: results.get(forecast.id) || null })), trades: tradeRows.results.map(row => JSON.parse(row.payload) as Trade), patterns, levels };
}

const headerFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B3440' } } as const;
const green = 'FF137C5B', red = 'FFC64558';
function sheet(workbook: ExcelJS.Workbook, name: string, headers: string[], widths: number[]) {
  const ws = workbook.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1, showGridLines: false }] });
  ws.columns = headers.map((header, i) => ({ header, key: String(i), width: widths[i] || 17 }));
  ws.getRow(1).height = 26;
  ws.getRow(1).eachCell(cell => { cell.fill = headerFill; cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } }; cell.alignment = { vertical: 'middle', horizontal: 'center' }; });
  ws.autoFilter = { from: 'A1', to: { row: 1, column: headers.length } };
  return ws;
}
function row(ws: ExcelJS.Worksheet, values: (string | number | null)[]) {
  const r = ws.addRow(values.map(v => v ?? ''));
  r.eachCell(cell => { cell.font = { name: 'Arial', size: 10, color: { argb: 'FF24343D' } }; cell.alignment = { vertical: 'middle' }; });
  if (r.number % 2 === 0) r.eachCell(cell => { cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3F7F8' } }; });
  return r;
}

export async function makeTodayWorkbook(data: TodayData): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Nifty Lens';
  wb.created = new Date(data.generatedAt);
  const summary = wb.addWorksheet('Today summary', { views: [{ showGridLines: false }] });
  summary.columns = [{ width: 27 }, { width: 25 }, { width: 4 }, { width: 30 }, { width: 24 }, ...Array.from({ length: 8 }, () => ({ width: 12 }))];
  summary.getCell('A2').value = 'Today full report'; summary.getCell('A2').font = { name: 'Arial', size: 15, bold: true, color: { argb: 'FF173642' } };
  const settled = data.forecasts.filter(x => x.result), directional = settled.filter(x => x.forecast.direction !== 'Uncertain');
  const closed = data.trades.filter(t => t.status === 'CLOSED' && t.pnl != null);
  const high = data.minutes.length ? Math.max(...data.minutes.map(c => c.high)) : null;
  const low = data.minutes.length ? Math.min(...data.minutes.map(c => c.low)) : null;
  const metrics: [string, string | number | null][] = [
    ['Date (IST)', data.date], ['Generated (IST)', dateTime(data.generatedAt)], ['Instrument', data.label], ['Instrument key', data.instrument || 'None selected'],
    ['Data source', data.source], ['Completed 1m candles', data.minutes.length], ['Completed 5m candles', data.candles.length],
    ['Open', data.minutes.at(0)?.open ?? null], ['High', high], ['Low', low], ['Last completed close', data.minutes.at(-1)?.close ?? null],
    ['Buy watch level', data.levels?.buy ?? null], ['Sell watch level', data.levels?.sell ?? null],
    ['Saved early forecasts', data.forecasts.length], ['Settled forecasts', settled.length],
    ['Direction accuracy', pct(directional.filter(x => x.forecast.direction === x.result!.actualDirection).length, directional.length)],
    ['Direction sample', directional.length], ['Mean high error (points)', mean(settled.map(x => x.result!.highError))],
    ['Mean low error (points)', mean(settled.map(x => x.result!.lowError))],
    ['Paper entries', data.trades.length], ['Closed paper trades', closed.length], ['Realized paper P&L (INR)', closed.reduce((sum, t) => sum + (t.pnl || 0), 0)],
  ];
  metrics.forEach(([label, value], i) => { const r = i + 4; summary.getCell(`A${r}`).value = label; summary.getCell(`B${r}`).value = value ?? 'Unavailable'; summary.getCell(`A${r}`).font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FF4B6570' } }; summary.getCell(`B${r}`).font = { name: 'Arial', size: 10, color: { argb: 'FF173642' } }; });
  summary.getCell('B19').numFmt = '0.0%';
  summary.getCell('D4').value = 'Scope'; summary.getCell('D4').font = { bold: true, color: { argb: 'FF173642' } };
  summary.getCell('D5').value = 'Selected instrument OHLC · today in IST';
  summary.getCell('D6').value = 'OHLC uses completed saved 1m candles.';
  summary.getCell('D7').value = 'Watch levels are estimates from the latest completed 5m candle.';
  summary.getCell('D8').value = 'Accuracy uses settled live early forecasts only.';
  summary.getCell('D9').value = 'Uncertain forecasts are excluded from direction accuracy.';
  summary.getCell('D10').value = 'Entries and P&L are simulated paper trades across instruments.';
  summary.getCell('D11').value = 'Patterns use completed 5m candles; future moves remain blank until measured.';
  if (!data.minutes.length) summary.getCell('D12').value = 'No completed candles saved for this instrument today.';
  if (data.candles.length) { summary.getCell('D13').value = 'Today’s completed five minute candlesticks'; summary.getCell('D13').font = { name: 'Arial', bold: true, color: { argb: 'FF173642' } }; const png = candlePng(data.candles); const imageId = wb.addImage({ base64: Buffer.from(png).toString('base64'), extension: 'png' }); summary.addImage(imageId, { tl: { col: 3, row: 13 }, ext: { width: 900, height: 360 } }); }
  const cs = sheet(wb, 'Candles 5m', ['Time IST', 'Open', 'High', 'Low', 'Close', 'Volume'], [24, 17, 17, 17, 17, 17]);
  for (const c of data.candles) row(cs, [dateTime(c.time), c.open, c.high, c.low, c.close, num(c.volume)]);
  const fs = sheet(wb, 'Forecasts', ['Target IST', 'Direction', 'Expected high', 'Actual high', 'High error', 'Expected low', 'Actual low', 'Low error', 'Actual direction', 'Decision', 'Setup', 'Status'], [24, 17, 18, 18, 16, 18, 18, 16, 18, 15, 26, 15]);
  for (const { forecast: f, result: r } of data.forecasts) row(fs, [dateTime(f.target), f.direction, f.high, r?.actualHigh ?? null, r?.highError ?? null, f.low, r?.actualLow ?? null, r?.lowError ?? null, r?.actualDirection ?? null, f.decision?.signal || 'WAIT', f.strategy, r ? 'Settled' : 'Awaiting result']);
  const ts = sheet(wb, 'Paper trades', ['Opened IST', 'Instrument', 'Side', 'Quantity', 'Entry', 'Stop', 'Target', 'Status', 'Exit', 'Closed IST', 'Net P&L INR', 'Reason'], [24, 34, 12, 12, 16, 16, 16, 14, 16, 24, 18, 38]);
  for (const t of data.trades) { const r = row(ts, [dateTime(t.openedAt), t.instrument, t.side, t.quantity, t.entry, t.stop, t.target, t.status, t.exit ?? null, t.closedAt ? dateTime(t.closedAt) : null, t.pnl ?? null, t.reason || null]); r.getCell(3).font = { color: { argb: t.side === 'BUY' ? green : red } }; }
  const ps = sheet(wb, 'Patterns', ['Detected IST', 'Pattern', 'Bias', 'Primary', 'Next 5 close move (pts)', 'Next 10 close move (pts)', 'Reason'], [24, 29, 16, 12, 25, 25, 75]);
  for (const { time, pattern, next5, next10 } of data.patterns) row(ps, [dateTime(time), pattern.name, pattern.bias, pattern.primary ? 'Yes' : 'No', next5, next10, pattern.reason]);
  const bytes = await wb.xlsx.writeBuffer();
  return new Uint8Array(bytes);
}

function candlePng(candles: Candle[]): Uint8Array {
  const width = 900, height = 360, left = 20, right = 20, top = 18, bottom = 28;
  const pixels = new Uint8Array(width * height * 4);
  for (let i = 0; i < pixels.length; i += 4) { pixels[i] = 250; pixels[i + 1] = 252; pixels[i + 2] = 253; pixels[i + 3] = 255; }
  const set = (x: number, y: number, color: [number, number, number]) => { if (x < 0 || x >= width || y < 0 || y >= height) return; const i = (y * width + x) * 4; pixels[i] = color[0]; pixels[i + 1] = color[1]; pixels[i + 2] = color[2]; };
  const line = (x1: number, y1: number, x2: number, y2: number, color: [number, number, number]) => { const n = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1), 1); for (let i = 0; i <= n; i++) set(Math.round(x1 + (x2 - x1) * i / n), Math.round(y1 + (y2 - y1) * i / n), color); };
  const min = Math.min(...candles.map(c => c.low)), max = Math.max(...candles.map(c => c.high)), pad = Math.max((max - min) * .06, .05), lo = min - pad, hi = max + pad;
  const y = (value: number) => Math.round(top + (hi - value) / (hi - lo) * (height - top - bottom));
  for (let j = 0; j <= 4; j++) { const yy = Math.round(top + j * (height - top - bottom) / 4); line(left, yy, width - right, yy, [221, 230, 233]); }
  const step = (width - left - right) / candles.length, body = Math.max(2, Math.min(10, Math.floor(step * .62)));
  candles.forEach((c, i) => { const x = Math.round(left + step * (i + .5)), color: [number, number, number] = c.close >= c.open ? [24, 160, 115] : [218, 75, 91]; line(x, y(c.high), x, y(c.low), color); const a = y(Math.max(c.open, c.close)), b = y(Math.min(c.open, c.close)); for (let xx = x - Math.floor(body / 2); xx <= x + Math.floor(body / 2); xx++) line(xx, a, xx, Math.max(a + 1, b), color); });
  const raw = new Uint8Array(height * (width * 4 + 1));
  for (let yy = 0; yy < height; yy++) raw.set(pixels.subarray(yy * width * 4, (yy + 1) * width * 4), yy * (width * 4 + 1) + 1);
  const be = (n: number) => new Uint8Array([n >>> 24, n >>> 16, n >>> 8, n]);
  const chunk = (type: string, body: Uint8Array) => { const name = new TextEncoder().encode(type), content = new Uint8Array(name.length + body.length); content.set(name); content.set(body, name.length); let crc = -1; for (const byte of content) { crc ^= byte; for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0); } const out = new Uint8Array(body.length + 12); out.set(be(body.length)); out.set(content, 4); out.set(be((crc ^ -1) >>> 0), body.length + 8); return out; };
  const ihdr = new Uint8Array(13); ihdr.set(be(width)); ihdr.set(be(height), 4); ihdr[8] = 8; ihdr[9] = 6;
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlibSync(raw)), chunk('IEND', new Uint8Array())];
  const png = new Uint8Array(parts.reduce((n, part) => n + part.length, 0)); let offset = 0; for (const part of parts) { png.set(part, offset); offset += part.length; } return png;
}
