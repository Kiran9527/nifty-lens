import ExcelJS from 'exceljs';
import { zlibSync } from 'fflate';
import { aggregate, atr, bookPatternMove, bookPatternOccurrences, bookPatternSpan, day, entryLevels, IST, MINUTE, round, type Candle, type Outcome, type Pattern, type Trade } from './market';
import { db, loadCandles, record } from './store';
import type { SavedForecast } from './service';
import type { BigMoveBuyMoment } from './big-move';

const dateTime = (time: number) => new Date(time + IST).toISOString().slice(0, 16).replace('T', ' ') + ' IST';
const dateTimeSeconds = (time: number) => new Date(time + IST).toISOString().slice(0, 19).replace('T', ' ') + ' IST';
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
  trades: Trade[]; patterns: { time: number; pattern: Pattern; next1: number | null; next3: number | null; next5: number | null; next10: number | null }[];
  buyMoments: (BigMoveBuyMoment & { laterHigh: number | null; laterMove: number | null })[];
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
  const buyMomentRows = await db().prepare("SELECT payload FROM strategy_signals WHERE owner=? AND created_at>=? AND created_at<? AND json_extract(payload,'$.kind')='Big movement buy moment' ORDER BY created_at").bind(owner, start, end).all<{ payload: string }>();
  const buyMoments = await Promise.all(buyMomentRows.results.map(async row => {
    const moment = JSON.parse(row.payload) as BigMoveBuyMoment;
    const firstLaterMinute = Math.ceil(moment.confirmedAt / MINUTE) * MINUTE;
    const later = await db().prepare('SELECT high FROM candles WHERE owner=? AND source=? AND instrument=? AND interval=1 AND complete=1 AND time>=? AND time<? AND time+60000<=? ORDER BY time').bind(owner, 'real', moment.instrument, firstLaterMinute, moment.target + 5 * MINUTE, now).all<{ high: number }>();
    const laterHigh = later.results.length ? Math.max(...later.results.map(c => c.high)) : null;
    return { ...moment, laterHigh, laterMove: laterHigh == null ? null : round(laterHigh - moment.quotePrice) };
  }));
  const patterns = bookPatternOccurrences(candles, 5).flatMap(event => event.patterns.map(pattern => {
    const index = candles.findIndex(c => c.time === event.time);
    return { time: event.time, pattern, next1: bookPatternMove(candles, index, 1, 5, pattern.bias).points, next3: bookPatternMove(candles, index, 3, 5, pattern.bias).points, next5: bookPatternMove(candles, index, 5, 5, pattern.bias).points, next10: bookPatternMove(candles, index, 10, 5, pattern.bias).points };
  }));
  return { date, generatedAt: now, label: selected?.label || 'No selected instrument', instrument, source: selected?.provider || 'Unavailable', minutes, candles, forecasts: forecasts.map(forecast => ({ forecast, result: results.get(forecast.id) || null })), trades: tradeRows.results.map(row => JSON.parse(row.payload) as Trade), buyMoments, patterns, levels };
}

const headerFill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B3440' } } as const;
const green = 'FF137C5B', red = 'FFC64558';
type PatternEvent = TodayData['patterns'][number];
export function patternReadout(event: PatternEvent, candles: Candle[]) {
  const index = candles.findIndex(c => c.time === event.time);
  if (index < 0) return { high: null, low: null, scenario: 'Pattern candle unavailable.', observed: 'Outcome unavailable.' };
  const span = bookPatternSpan(event.pattern.name);
  const group = candles.slice(Math.max(0, index - span + 1), index + 1);
  const high = round(Math.max(...group.map(c => c.high))), low = round(Math.min(...group.map(c => c.low)));
  const bias = event.pattern.bias;
  const scenario = bias === 'Bullish' ? `At detection, bullish watch: a later 5m close above ${high} supports upward follow-through; a close below ${low} invalidates the pattern.` : bias === 'Bearish' ? `At detection, bearish watch: a later 5m close below ${low} supports downward follow-through; a close above ${high} invalidates the pattern.` : `At detection, neutral pattern: wait for a 5m close above ${high} or below ${low} to establish direction.`;
  const observed = event.next5 == null ? 'Five-candle outcome pending; only completed later candles appear in the snapshot.' : `Five completed candles later, close moved ${event.next5 >= 0 ? '+' : ''}${event.next5.toFixed(2)} points from the pattern close (${round(candles[index].close)} to ${round(candles[index + 5].close)}). ${bias === 'Neutral' ? 'The shape had no directional bias.' : event.next5 === 0 ? 'Price finished unchanged.' : (event.next5 > 0 ? 'Bullish' : 'Bearish') === bias ? 'Movement matched the pattern bias.' : 'Movement went against the pattern bias.'}`;
  return { high, low, scenario, observed };
}
function sheet(workbook: ExcelJS.Workbook, name: string, headers: string[], widths: number[]) {
  const ws = workbook.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1, showGridLines: false }] });
  ws.columns = headers.map((header, i) => ({ header, key: String(i), width: widths[i] || 17 }));
  ws.getRow(1).height = 26;
  ws.getRow(1).eachCell(cell => { cell.fill = headerFill; cell.font = { name: 'Arial', size: 10, bold: true, color: { argb: 'FFFFFFFF' } }; cell.alignment = { vertical: 'middle', horizontal: 'center' }; });
  ws.autoFilter = { from: 'A1', to: { row: 1, column: headers.length } };
  return ws;
}
function row(ws: ExcelJS.Worksheet, values: (string | number | Date | null)[]) {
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
    ['Detected pattern occurrences', data.patterns.length],
    ['Confirmed big movement buy moments', data.buyMoments.length], ['Latest buy moment (IST)', data.buyMoments.length ? dateTimeSeconds(data.buyMoments.at(-1)!.confirmedAt) : null],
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
  summary.getCell('D11').value = 'Pattern snapshots show completed 5m candles; future moves stay blank until measured.';
  summary.getCell('D12').value = 'Pattern scenarios are conditional; observed moves do not predict future candles.';
  if (!data.minutes.length) summary.getCell('D13').value = 'No completed candles saved for this instrument today.';
  if (data.candles.length) { summary.getCell('D13').value = 'Today’s completed five minute candlesticks'; summary.getCell('D13').font = { name: 'Arial', bold: true, color: { argb: 'FF173642' } }; const png = candlePng(data.candles); const imageId = wb.addImage({ base64: Buffer.from(png).toString('base64'), extension: 'png' }); summary.addImage(imageId, { tl: { col: 3, row: 13 }, ext: { width: 900, height: 360 } }); }
  const cs = sheet(wb, 'Candles 5m', ['Time IST', 'Open', 'High', 'Low', 'Close', 'Volume'], [24, 17, 17, 17, 17, 17]);
  for (const c of data.candles) row(cs, [dateTime(c.time), c.open, c.high, c.low, c.close, num(c.volume)]);
  const fs = sheet(wb, 'Forecasts', ['Target IST', 'Direction', 'Expected high', 'Actual high', 'High error', 'Expected low', 'Actual low', 'Low error', 'Actual direction', 'Decision', 'Setup', 'Status'], [24, 17, 18, 18, 16, 18, 18, 16, 18, 15, 26, 15]);
  for (const { forecast: f, result: r } of data.forecasts) row(fs, [dateTime(f.target), f.direction, f.high, r?.actualHigh ?? null, r?.highError ?? null, f.low, r?.actualLow ?? null, r?.lowError ?? null, r?.actualDirection ?? null, f.decision?.signal || 'WAIT', f.strategy, r ? 'Settled' : 'Awaiting result']);
  const ts = sheet(wb, 'Paper trades', ['Opened IST', 'Instrument', 'Side', 'Quantity', 'Entry', 'Stop', 'Target', 'Status', 'Exit', 'Closed IST', 'Net P&L INR', 'Reason'], [24, 34, 12, 12, 16, 16, 16, 14, 16, 24, 18, 38]);
  for (const t of data.trades) { const r = row(ts, [dateTime(t.openedAt), t.instrument, t.side, t.quantity, t.entry, t.stop, t.target, t.status, t.exit ?? null, t.closedAt ? dateTime(t.closedAt) : null, t.pnl ?? null, t.reason || null]); r.getCell(3).font = { color: { argb: t.side === 'BUY' ? green : red } }; }
  const bm = sheet(wb, 'Buy moments', ['Confirmed IST', 'Option', 'Instrument key', '5m window IST', 'Premium at confirmation', 'Buy above', 'Points above level', 'Suggested stop', 'Target +10', 'Target +20', 'Target +30', 'Target +40', 'Momentum', 'Signal', 'Order status', 'Later completed-minute high', 'Later high minus premium'], [27, 30, 30, 24, 23, 17, 20, 18, 17, 17, 17, 17, 16, 22, 20, 27, 27]);
  bm.getColumn(1).numFmt = 'dd mmm yyyy hh:mm:ss'; bm.getColumn(4).numFmt = 'dd mmm yyyy hh:mm';
  for (const moment of data.buyMoments) { const r = row(bm, [new Date(moment.confirmedAt + IST), moment.label, moment.instrument, new Date(moment.target + IST), moment.quotePrice, moment.buyAbove, round(moment.quotePrice - moment.buyAbove), moment.stop, ...moment.targets, moment.strength, 'BREAKOUT CONFIRMED', 'No order placed', moment.laterHigh, moment.laterMove]); for (const col of [5, 6, 9, 10, 11, 12]) r.getCell(col).font = { name: 'Arial', size: 10, color: { argb: green } }; r.getCell(8).font = { name: 'Arial', size: 10, color: { argb: red } }; }
  if (!data.buyMoments.length) row(bm, ['No confirmed big movement buy moments were saved today.']);
  const ps = sheet(wb, 'Patterns', ['Detected IST', 'Pattern', 'Bias', 'Primary', 'Pattern high', 'Pattern low', 'Next 1 close move', 'Next 3 close move', 'Next 5 close move', 'Next 10 close move', 'Outcome', 'Why detected', 'What happened', 'Next movement to watch', 'Chart'], [24, 29, 16, 12, 18, 18, 23, 23, 23, 24, 16, 75, 88, 105, 18]);
  const ss = wb.addWorksheet('Pattern snapshots', { views: [{ showGridLines: false }] });
  ss.columns = [{ width: 35 }, { width: 22 }, { width: 24 }, { width: 22 }, { width: 22 }, { width: 22 }, { width: 22 }];
  ss.getCell('A1').value = 'Pattern snapshots · selected instrument · completed five minute candles';
  ss.getCell('A1').font = { name: 'Arial', size: 14, bold: true, color: { argb: 'FF173642' } };
  ss.getCell('A2').value = 'Red box = pattern candles. Line and arrow = measured five-candle move. Later candles are shown only after completion.';
  for (const [i, event] of data.patterns.entries()) {
    const { time, pattern, next1, next3, next5, next10 } = event;
    const readout = patternReadout(event, data.candles);
    const result = next5 == null ? 'Pending' : next5 === 0 ? 'Flat' : (next5 > 0 ? 'Bullish' : 'Bearish') === pattern.bias ? 'Matched bias' : 'Against bias';
    const r = row(ps, [dateTime(time), pattern.name, pattern.bias, pattern.primary ? 'Yes' : 'No', readout.high, readout.low, next1, next3, next5, next10, result, pattern.reason, readout.observed, readout.scenario, 'View snapshot']);
    const block = 4 + i * 19;
    r.getCell(15).value = { text: 'View snapshot', hyperlink: `#'Pattern snapshots'!A${block}` };
    r.getCell(15).font = { name: 'Arial', size: 10, underline: true, color: { argb: 'FF12678A' } };
    ss.getCell(`A${block}`).value = `${dateTime(time)} · ${pattern.name}`;
    ss.getCell(`A${block}`).font = { name: 'Arial', size: 12, bold: true, color: { argb: 'FF173642' } };
    ss.getCell(`C${block}`).value = `${pattern.bias} · ${result}`;
    ss.getCell(`D${block}`).value = next5 == null ? 'Next 5: pending' : `Next 5: ${next5 >= 0 ? '+' : ''}${next5.toFixed(2)} pts`;
    ss.getCell(`A${block + 1}`).value = pattern.reason;
    const index = data.candles.findIndex(c => c.time === time), from = Math.max(0, index - 9), window = data.candles.slice(from, Math.min(data.candles.length, index + 6));
    const png = candlePng(window, { width: 720, height: 240, focusIndex: index - from, span: bookPatternSpan(pattern.name), measuredNext5: next5 != null });
    const imageId = wb.addImage({ base64: Buffer.from(png).toString('base64'), extension: 'png' });
    ss.addImage(imageId, { tl: { col: 0, row: block + 1 }, ext: { width: 720, height: 240 } });
  }
  const bytes = await wb.xlsx.writeBuffer();
  return new Uint8Array(bytes);
}

function candlePng(candles: Candle[], options: { width?: number; height?: number; focusIndex?: number; span?: number; measuredNext5?: boolean } = {}): Uint8Array {
  const width = options.width || 900, height = options.height || 360, left = 20, right = 20, top = 18, bottom = 28;
  const pixels = new Uint8Array(width * height * 4);
  for (let i = 0; i < pixels.length; i += 4) { pixels[i] = 250; pixels[i + 1] = 252; pixels[i + 2] = 253; pixels[i + 3] = 255; }
  const set = (x: number, y: number, color: [number, number, number]) => { if (x < 0 || x >= width || y < 0 || y >= height) return; const i = (y * width + x) * 4; pixels[i] = color[0]; pixels[i + 1] = color[1]; pixels[i + 2] = color[2]; };
  const line = (x1: number, y1: number, x2: number, y2: number, color: [number, number, number]) => { const n = Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1), 1); for (let i = 0; i <= n; i++) set(Math.round(x1 + (x2 - x1) * i / n), Math.round(y1 + (y2 - y1) * i / n), color); };
  const min = Math.min(...candles.map(c => c.low)), max = Math.max(...candles.map(c => c.high)), pad = Math.max((max - min) * .06, .05), lo = min - pad, hi = max + pad;
  const y = (value: number) => Math.round(top + (hi - value) / (hi - lo) * (height - top - bottom));
  for (let j = 0; j <= 4; j++) { const yy = Math.round(top + j * (height - top - bottom) / 4); line(left, yy, width - right, yy, [221, 230, 233]); }
  const step = (width - left - right) / candles.length, body = Math.max(2, Math.min(10, Math.floor(step * .62)));
  candles.forEach((c, i) => { const x = Math.round(left + step * (i + .5)), color: [number, number, number] = c.close >= c.open ? [24, 160, 115] : [218, 75, 91]; line(x, y(c.high), x, y(c.low), color); const a = y(Math.max(c.open, c.close)), b = y(Math.min(c.open, c.close)); for (let xx = x - Math.floor(body / 2); xx <= x + Math.floor(body / 2); xx++) line(xx, a, xx, Math.max(a + 1, b), color); });
  if (options.focusIndex != null && candles[options.focusIndex]) {
    const focus = options.focusIndex, first = Math.max(0, focus - (options.span || 1) + 1);
    const group = candles.slice(first, focus + 1), x1 = Math.max(left, Math.round(left + step * first + step * .08)), x2 = Math.min(width - right, Math.round(left + step * (focus + 1) - step * .08));
    const y1 = Math.max(2, y(Math.max(...group.map(c => c.high))) - 8), y2 = Math.min(height - 2, y(Math.min(...group.map(c => c.low))) + 8);
    line(x1, y1, x2, y1, [225, 67, 78]); line(x1, y2, x2, y2, [225, 67, 78]); line(x1, y1, x1, y2, [225, 67, 78]); line(x2, y1, x2, y2, [225, 67, 78]);
    const divider = Math.round(left + step * (focus + 1));
    for (let yy = top; yy < height - bottom; yy += 6) line(divider, yy, divider, Math.min(yy + 2, height - bottom), [112, 139, 150]);
    if (options.measuredNext5 && candles[focus + 5]) {
      const end = candles[focus + 5], ax = Math.round(left + step * (focus + .5)), bx = Math.round(left + step * (focus + 5.5));
      const ay = y(candles[focus].close), by = y(end.close), color: [number, number, number] = end.close >= candles[focus].close ? [21, 145, 105] : [204, 62, 76];
      line(ax + 8, ay, bx - 8, by, color); line(bx - 8, by, bx - 16, by - 5, color); line(bx - 8, by, bx - 16, by + 5, color);
    }
  }
  const raw = new Uint8Array(height * (width * 4 + 1));
  for (let yy = 0; yy < height; yy++) raw.set(pixels.subarray(yy * width * 4, (yy + 1) * width * 4), yy * (width * 4 + 1) + 1);
  const be = (n: number) => new Uint8Array([n >>> 24, n >>> 16, n >>> 8, n]);
  const chunk = (type: string, body: Uint8Array) => { const name = new TextEncoder().encode(type), content = new Uint8Array(name.length + body.length); content.set(name); content.set(body, name.length); let crc = -1; for (const byte of content) { crc ^= byte; for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0); } const out = new Uint8Array(body.length + 12); out.set(be(body.length)); out.set(content, 4); out.set(be((crc ^ -1) >>> 0), body.length + 8); return out; };
  const ihdr = new Uint8Array(13); ihdr.set(be(width)); ihdr.set(be(height), 4); ihdr[8] = 8; ihdr[9] = 6;
  const parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlibSync(raw)), chunk('IEND', new Uint8Array())];
  const png = new Uint8Array(parts.reduce((n, part) => n + part.length, 0)); let offset = 0; for (const part of parts) { png.set(part, offset); offset += part.length; } return png;
}
