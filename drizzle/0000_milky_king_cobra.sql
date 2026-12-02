CREATE TABLE `actual_candle_results` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`instrument` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`payload` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `actual_candle_results_owner_time` ON `actual_candle_results` (`owner`,`created_at`);--> statement-breakpoint
CREATE TABLE `broker_connections` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`instrument` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`payload` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `broker_connections_owner_time` ON `broker_connections` (`owner`,`created_at`);--> statement-breakpoint
CREATE TABLE `candle_predictions` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`instrument` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`payload` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `candle_predictions_owner_time` ON `candle_predictions` (`owner`,`created_at`);--> statement-breakpoint
CREATE TABLE `candles` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`instrument` text NOT NULL,
	`source` text NOT NULL,
	`time` integer NOT NULL,
	`interval` integer NOT NULL,
	`open` real NOT NULL,
	`high` real NOT NULL,
	`low` real NOT NULL,
	`close` real NOT NULL,
	`volume` real,
	`complete` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `candles_identity` ON `candles` (`owner`,`instrument`,`source`,`interval`,`time`);--> statement-breakpoint
CREATE INDEX `candles_lookup` ON `candles` (`owner`,`source`,`time`);--> statement-breakpoint
CREATE TABLE `detected_patterns` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`instrument` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`payload` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `detected_patterns_owner_time` ON `detected_patterns` (`owner`,`created_at`);--> statement-breakpoint
CREATE TABLE `indicator_values` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`instrument` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`payload` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `indicator_values_owner_time` ON `indicator_values` (`owner`,`created_at`);--> statement-breakpoint
CREATE TABLE `instruments` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`instrument` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`payload` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `instruments_owner_time` ON `instruments` (`owner`,`created_at`);--> statement-breakpoint
CREATE TABLE `market_regimes` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`instrument` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`payload` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `market_regimes_owner_time` ON `market_regimes` (`owner`,`created_at`);--> statement-breakpoint
CREATE TABLE `market_ticks` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`instrument` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`payload` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `market_ticks_owner_time` ON `market_ticks` (`owner`,`created_at`);--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`instrument` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`payload` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `notifications_owner_time` ON `notifications` (`owner`,`created_at`);--> statement-breakpoint
CREATE TABLE `paper_trades` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`instrument` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`payload` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `paper_trades_owner_time` ON `paper_trades` (`owner`,`created_at`);--> statement-breakpoint
CREATE TABLE `prediction_metrics` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`instrument` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`payload` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `prediction_metrics_owner_time` ON `prediction_metrics` (`owner`,`created_at`);--> statement-breakpoint
CREATE TABLE `risk_settings` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`instrument` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`payload` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `risk_settings_owner_time` ON `risk_settings` (`owner`,`created_at`);--> statement-breakpoint
CREATE TABLE `strategy_signals` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`instrument` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`payload` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `strategy_signals_owner_time` ON `strategy_signals` (`owner`,`created_at`);--> statement-breakpoint
CREATE TABLE `support_resistance_zones` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`instrument` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`payload` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `support_resistance_zones_owner_time` ON `support_resistance_zones` (`owner`,`created_at`);--> statement-breakpoint
CREATE TABLE `system_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`instrument` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`payload` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `system_logs_owner_time` ON `system_logs` (`owner`,`created_at`);--> statement-breakpoint
CREATE TABLE `trade_history` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`instrument` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`payload` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `trade_history_owner_time` ON `trade_history` (`owner`,`created_at`);--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`instrument` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`payload` text NOT NULL
);
--> statement-breakpoint
CREATE INDEX `users_owner_time` ON `users` (`owner`,`created_at`);--> statement-breakpoint
CREATE TRIGGER forecasts_no_update BEFORE UPDATE ON candle_predictions BEGIN SELECT RAISE(ABORT,'Original forecasts are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER forecasts_no_delete BEFORE DELETE ON candle_predictions BEGIN SELECT RAISE(ABORT,'Original forecasts are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER actuals_no_update BEFORE UPDATE ON actual_candle_results BEGIN SELECT RAISE(ABORT,'Actual results are immutable'); END;
--> statement-breakpoint
CREATE TRIGGER actuals_no_delete BEFORE DELETE ON actual_candle_results BEGIN SELECT RAISE(ABORT,'Actual results are immutable'); END;
