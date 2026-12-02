# Nifty Lens implementation

The input directory was empty. Stack: React/Vinext, Cloudflare Worker backend, D1 (SQLite), server-side Upstox OAuth. Private hosting. No broker credentials supplied.

## Phases and checks
1. Responsive terminal and SVG candle chart; typecheck/build/browser checks.
2. User-bound OAuth state and HttpOnly cookie, AES-GCM encrypted tokens, verified instrument master, V3 quotes and binary WebSocket decoding. Live verification requires the owner's Upstox app.
3. Validated timestamps, IST session-aligned aggregation, historical/intraday minute collection, deduplication, gap exclusion. Test incomplete candles.
4–6. Pure detectors, contextual strategies, confirmed swings, zones, SMA/ATR and regimes; fixture tests.
7–8. Rolling historical analogue estimator and chronological one-step walk-forward. Test future invariance and avoid invented probabilities.
9. Append-only forecast/result records, sample counts, error metrics, baseline comparison.
10. Persistent paper ledger, costs, slippage, spread, conservative ambiguous OHLC exits, daily/weekly CSV reports.
11. Live orders unavailable: account eligibility, static egress and regulatory requirements cannot be verified. No placement endpoint.

## Model contract
Features use only completed candles preceding the target. Analogue outcomes finish before prediction. Median excursions predict high/low; empirical 10–90 percentiles give descriptive 80% intervals whose actual coverage is evaluated. Target/direction frequencies include sample size and Wilson intervals. The historical target open is used only as the known opening reference, never as a feature. Training minimum 300 candles, at least 60 neighbours; probabilities withheld until 100 out-of-sample forecasts. Actionable decisions additionally require validated directional edge, contextual setup, higher-timeframe alignment, 1.5 reward/risk and freshness. Thresholds are engineering choices requiring validation.

Upper-first/lower-first/neither are exclusive; both-touched overlaps. Minute OHLC identifies first-touch only if the first hitting minute does not touch both. Ambiguous sequences stay unknown. OHLC ordering is never invented.

## Book interpretation
Local reference: 168 pages. Pin bars/trend/confluence/ranges pp.81–108; engulfing pp.109–136; inside bars/false breaks pp.137–157. The book emphasizes higher timeframes (pp.70,83); five-minute adaptation is experimental. Wick thresholds, swing windows, clustering tolerance and model thresholds are implementation parameters. Supply/demand zones describe observed reactions, not knowledge of institutional orders. Supplementary patterns are separate modules. No book accuracy claims are imported.

## Official references checked 2026-12-02
- https://upstox.com/developer/api-documentation/authentication/
- https://upstox.com/developer/api-documentation/v3/get-historical-candle-data/
- https://upstox.com/developer/api-documentation/v3/get-market-data-feed/
- https://upstox.com/developer/api-documentation/get-full-market-quote-v3/
- https://upstox.com/developer/api-documentation/instruments/
- https://upstox.com/developer/api-documentation/announcements/algo-trading-circular/
- https://upstox.com/developer/api-documentation/api-usage-policy/

Minute history begins 2022; 1–15 minute requests limited to one month per call. Standard streaming allows two connections/user, binary protobuf subscriptions. Orders require registered static IP; algo eligibility/registration must be independently verified. Personal-only use; business onboarding is on hold.

## Operational limits
Browser-driven refresh creates timely five-minute forecasts. No unattended scheduler is configured: closing every tab stops forecast generation. Missed intervals are never backfilled as early live forecasts. WebSockets reconnect with backoff; REST fallback is labelled by exchange timestamps. No guaranteed static outbound IP. Index volume/depth/OI/VWAP unavailable unless meaningfully supplied. Multi-timeframe context uses complete candles. Connected exchange status is authoritative; clock-only status is unverified. Raw tick retention is bounded; immutable forecasts and results retained.

## Live-data repairs
The login-success URL is not a data verification. Index lookup now validates the instrument via the official authenticated search API so blocked instrument-file downloads cannot prevent quotes. File downloads fall back to filtered official search results. Browser SSE bridges the upstream Upstox V3 WebSocket through the local router. Binary buffers from other worker runtime contexts are supported. An opt-in live smoke check verifies three increasing exchange timestamps and imported intraday candles.
