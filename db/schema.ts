import { sqliteTable, text, integer, real, index, uniqueIndex } from 'drizzle-orm/sqlite-core';
const record = (name: string) => sqliteTable(name, {
  id: text('id').primaryKey(), owner: text('owner').notNull(),
  instrument: text('instrument').notNull().default(''),
  createdAt: integer('created_at').notNull(), payload: text('payload').notNull(),
}, t => [index(`${name}_owner_time`).on(t.owner, t.createdAt)]);
export const users = record('users');
export const brokerConnections = record('broker_connections');
export const instruments = record('instruments');
export const marketTicks = record('market_ticks');
export const candles = sqliteTable('candles', {
  id: text('id').primaryKey(), owner: text('owner').notNull(), instrument: text('instrument').notNull(),
  source: text('source').notNull(), time: integer('time').notNull(), interval: integer('interval').notNull(),
  open: real('open').notNull(), high: real('high').notNull(), low: real('low').notNull(), close: real('close').notNull(),
  volume: real('volume'), complete: integer('complete').notNull(),
}, t => [uniqueIndex('candles_identity').on(t.owner,t.instrument,t.source,t.interval,t.time), index('candles_lookup').on(t.owner,t.source,t.time)]);
export const indicatorValues = record('indicator_values');
export const supportResistanceZones = record('support_resistance_zones');
export const detectedPatterns = record('detected_patterns');
export const strategySignals = record('strategy_signals');
export const marketRegimes = record('market_regimes');
export const candlePredictions = record('candle_predictions');
export const actualCandleResults = record('actual_candle_results');
export const predictionMetrics = record('prediction_metrics');
export const paperTrades = record('paper_trades');
export const tradeHistory = record('trade_history');
export const riskSettings = record('risk_settings');
export const notifications = record('notifications');
export const systemLogs = record('system_logs');
