# Nifty Lens

Private NIFTY 50 price-action research terminal. The same interface can run on Vercel with Next.js and Turso, or on the original Site with Vinext and Cloudflare D1.

## Open the app

The original Site project ID is recorded in `.openai/hosting.json`. The Vercel deployment uses its own URL and owner password. In the app:

1. Click **Log in to Upstox** or open `/connect`. Register the displayed callback URL in your personal Upstox developer app.
2. Enter your Upstox API key and secret in the connection page. **Save securely & continue to Upstox login** encrypts them on the backend and opens official OAuth. Alternatively, use runtime environment values.
3. Complete phone-number sign-in and the requested OTP/PIN prompts on Upstox. The terminal requests market data immediately after authorization. The LIVE label requires a fresh exchange quote. Never paste access tokens into the browser console or local storage.
4. Fetch historical one-minute candles (up to 90 days per action, in API-compliant 28-day chunks).
5. Run **Backtest lab → Run validation**. Results are measured from up to 400 chronological out-of-sample forecasts; the first 100 withhold probabilities.
6. Keep the terminal open for server-side streaming and candle refresh. Timely new forecasts are persisted at five-minute boundaries. Missing intervals are never backfilled as early live forecasts.

When connected data has fewer than 420 completed five-minute candles, refresh automatically loads about two weeks of recent one-minute history for the selected instrument. During an open session, the **Live preview** estimates the next unopened five-minute candle from completed candles and the latest quote. It updates with the live quote and is not recorded as an early forecast. Early forecasts are still created only at the actual boundary; probabilities remain withheld until chronological validation supplies at least 100 out-of-sample forecasts.
7. Use **Paper desk** to select a verified NIFTY derivative and simulate execution with its own prices. Configure risk limits first.

**Select an NSE stock:** In the analysis-instrument bar, search by company name or trading symbol, choose a verified NSE equity, and click **Select**. The chart, live quote, candle history, forecasts, and validation then use that stock. **NIFTY 50** switches back to the index. Historical candles, forecasts, and validation stay separated by instrument. In Paper desk, choose the selected stock to simulate a stock position using its own fresh quote and candles. Live order placement remains locked.

**Select an F&O contract:** Choose **F&O futures**, **F&O calls**, or **F&O puts**, search the underlying symbol (and optionally an option strike), then select a specific unexpired NSE contract. The chart and research use that contract's own quote and candles. Paper desk uses its own lot size and requires a fresh contract quote. Short-lived or thinly traded contracts may not have enough completed candles for a forecast; the app does not substitute the underlying stock's history or price.

**Buy and sell entries:** The forecast panel shows two watch levels from the selected instrument's last completed five-minute high/low, each offset by a 10% ATR buffer rounded to ₹0.05 ticks. Live levels require a fresh quote and normal market status. They are possible breakout levels, not trade signals; the separate decision can still be WAIT. In Paper desk, **Calculate stop / target from saved methods** also shows simulated buy and sell entry prices for the selected instrument. These include configured spread and slippage, and paper execution recalculates from a fresh quote.

**Expected after entry:** The forecast panel compares the buy watch level with the next candle's forecast high. This is a possible candle range, not a post-entry path: the high may occur before a buy trigger. Paper desk shows estimated net results at the selected target and stop after buying or selling, including configured spread, slippage, charges and quantity. Those scenarios assume fills at the entered levels; paper execution refreshes its quote and a stop gap can cause a worse exit.

**Explore without broker credentials:** sign in to the workspace, then select **Synthetic demo**. Indicators and forecasts are computed from a deterministic synthetic dataset, never presented as live data. Run validation, create paper positions and advance the replay five minutes at a time. Historical and demo records remain separated. Existing forecasts retain their original probabilities after a new validation run; the next forecast uses the new validation state.

## Vercel deployment

The Vercel project uses `npm run build` (`next build --webpack`). `vercel.json` selects Next.js and `.next` is the build output. Connect a Turso database through Vercel Marketplace and select its Starter plan. The integration supplies `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` to the Vercel project. A new database needs `npm run db:init:vercel` once with those two values available to the command.

Configure these Vercel environment variables for Production and Preview:

| Name | Purpose |
| --- | --- |
| `APP_PASSWORD_HASH` | `saltHex:hashHex`, with a 16-byte random salt and PBKDF2-SHA256, 210,000 iterations, 32-byte output. |
| `APP_SESSION_SECRET` | At least 32 random bytes, base64 encoded; signs owner session cookies. |
| `APP_OWNER_ID` | Stable owner ID; use the same value after redeploying. |
| `TOKEN_ENCRYPTION_KEY` | 32 random bytes, base64 encoded; encrypts saved Upstox app secrets and OAuth tokens. Keep it stable. |
| `UPSTOX_REDIRECT_URI` | Exact production callback, `https://<your-vercel-domain>/api/broker/callback`. Register it in the Upstox developer app. |

The owner password is entered at `/login`; Upstox sign-in follows on `/connect`. No broker keys are needed to use the synthetic demo. Generate secrets outside the repository and never commit them. Vercel rejects unauthenticated API requests even if someone sends forged Site authentication headers. The original Site continues using its own authentication and D1 database. Its build command is `npm run build:sites`.

The original Site's D1 tables were empty when this migration was prepared, so no historical records needed transfer. If records are later written there, export and import them before retiring that Site; encrypted broker tokens require special handling because their encryption key is host specific.

## Local development

Requires Node 22.13 or newer.

```powershell
npm ci
npm run build:sites
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_milky_king_cobra.sql
npm run dev
```

Visit the printed localhost URL. Use the local Sign in with ChatGPT link; the starter emulates a local test account. Hosted authentication is owned by Sites. Apply the initial local migration once, not on every start.

To run the Vercel version locally, set `TURSO_DATABASE_URL=file:tmp/local-vercel.db` and the owner authentication variables in your local environment, run `npm run db:init:vercel`, then `npm run dev:vercel`. Browser cookies use `Secure`, so owner sign-in needs HTTPS when testing outside Vercel.

Local broker setup uses an untracked `.dev.vars` file:

```text
TOKEN_ENCRYPTION_KEY=<32 cryptographically random bytes in base64>
UPSTOX_REDIRECT_URI=https://your-registered-origin/api/broker/callback
```

Optional `UPSTOX_CLIENT_ID` and `UPSTOX_CLIENT_SECRET` runtime values take precedence over per-user encrypted developer-app configuration. Never commit actual values. On the hosted private Site, encryption and redirect values have already been configured.

```powershell
npm test
npm run typecheck
npm run test:smoke
node tests/connect-smoke.mjs
```

Unit tests cover validation, aggregation, pattern fixtures, temporal leakage, first-touch ambiguity, cost-aware paper exits, encryption/tamper rejection and protobuf decoding. Smoke tests require the local dev server; they create **local demo test records**, run chronological validation, simulate a position and verify auth/CSRF/order locks. They refuse non-local origins. Validation has a one-minute cooldown.

## Architecture

- `lib/market.ts`: pure price-action analysis, indicators, regimes, historical analogue model, walk-forward metrics, paper exits.
- `lib/broker.ts`, `lib/crypto.ts`, `lib/protobuf.ts`, `lib/stream.ts`: OAuth exchange, encrypted secrets/tokens, official instrument-search verification with instrument-file fallback, V3 REST and a server-side WebSocket feed bridged to browser SSE.
- `lib/service.ts`, `lib/store.ts`: orchestration, persistence and source separation.
- `app/api/[...path]/route.ts`: authenticated API, same-origin mutation checks, history import, risk controls, reports.
- `db/schema.ts`, `drizzle/`: 18 logical tables, indexes and append-only forecast/result triggers.
- `app/page.tsx`, `app/connect/page.tsx`, `components/candle-chart.tsx`: terminal, Upstox login/setup and interactive SVG chart.
- `lib/live-candles.ts`, `components/quote-freshness.tsx`: display-only forming candles, provider minute-OHLC seeding, millisecond timing and protection against stale snapshot rollback.
- `docs/IMPLEMENTATION.md`: phased plan, model contract, source references and operational limits.

## Forecast methodology

Completed-candle features describe normalized body, wicks, moving-average distance, momentum, time of day and primary patterns. Only earlier finished outcomes enter the analogue population. Median volatility-scaled excursions estimate high/low; empirical 10th/90th percentiles give descriptive intervals. Empirical frequencies show sample counts and Wilson intervals. This is a research baseline, not a proven predictive edge. Evaluation compares it with an unconditional historical baseline.

Upper-first, lower-first and neither are exclusive. Both-touched is an overlapping event. Historical minute paths are volatility-scaled consistently with the forecast. A minute that first hits both levels remains ambiguous. Daily/15m/30m contexts use only fully aggregated candles. Index volume is not invented; unavailable volume prevents VWAP.

The book-based strategies include pin-bar trend/confluence/level variants; engulfing trend, 8/21 SMA, Fibonacci, trendline, zones and range variants; inside-bar compression, confirmed breakouts and false breakouts; range boundaries, Fibonacci and reaction zones. Supplementary candlestick recognizers are shown separately. Numeric detection thresholds are explicit engineering choices requiring independent validation. The book prefers higher timeframes; five-minute use is experimental.

The chart opens in **Patterns** view. It marks each completed candle containing a detected book pattern with one small marker; tap a marker or open **Browse all occurrences** to choose a named pattern. The view includes the book's pin bar, engulfing, inside bar and false-breakout setups, plus Doji and its dragonfly/gravestone variants, morning/evening star, hammer, shooting star, Harami and tweezers. Forming candles are not labelled, and gaps reset multi-candle recognition. A detected shape is not a qualified strategy or trade signal.

The selected pattern's candle group is boxed and named; other patterns stay in the occurrence list to keep the price chart legible. The **Structure** view shows HH/HL/LH/LL swings, while **Indicators** shows moving averages, zones, volume and the estimate when available. **More** exposes individual layers and zoom. An instrument with actual traded volume gets a matching volume histogram when Volume is enabled; the index remains without invented volume.

**Shapes view:** The document-pattern catalog is drawn as candle-group boxes. All named formations are available as filters with counts for the visible completed candles. Select a box or an occurrence to see its rule and observed 1, 3, 5 or 10-candle follow-through. The chart does not draw unnamed chart shapes in this view. The 16 names were checked against the pattern chapters and inside-bar strategy section of *The Candlestick Trading Bible*; the page map is in `docs/BOOK_PATTERNS.md`. Flags and triangles are only mentioned as possible levels on page 114, without a detection rule in the book, so they are not treated as document patterns.

**Next-candle buy plan:** The panel shows a buy trigger based on the last completed five-minute high plus an ATR buffer. A post-entry target is available only when at least 30 comparable historical one-minute paths crossed that trigger and the estimated median high after the first crossing minute offers at least 1.5 times the planned risk. The panel reports WAIT until the forecast covers the current candle, the exchange is open, the quote is fresh, at least 100 out-of-sample forecasts have been validated, and the contextual decision is BUY. It says TRIGGER REACHED when a fresh quote is at or above entry; this is a watch state, not an order or a confirmed fill. It stops suggesting entry when price has moved more than a quarter of the planned risk beyond the trigger. The strategy remains research and paper trading; no live orders are submitted.

**Pattern follow through:** The Patterns overlay checks 16 named formations from the supplied candlestick document. Choose an occurrence and a 1, 3, 5 or 10 candle window. The chart boxes the formation candles and draws an arrow to the later close; the review panel reports the observed close change and favorable/adverse high and low excursions. All pattern names remain in the catalog, including zero counts for shapes absent from the visible chart. Only fully completed, contiguous intraday candles from the same session are measured. Recent patterns without enough later candles show **Awaiting candles**. These are historical observations, not predictions or entry signals. The examples in the document are visual interpretations; the app uses explicit OHLC rules and does not claim every visual example has a unique mechanical definition.

**Browse history and structure:** Drag the slider above the chart or use Earlier/Later to move through loaded candles. The selected historical end stays fixed while new live candles arrive; Latest returns to the current edge. Pattern outcomes can use later completed candles already loaded beyond the visible window, and selecting an occurrence brings its follow-through into view. The Structure view boxes confirmed swing highs and lows and labels higher high (HH), higher low (HL), lower high (LH), and lower low (LL). Swing classification uses all loaded earlier candles, so labels do not change when the visible window or zoom changes. Two later completed candles are required to confirm each swing. If price crosses the last confirmed high or low before a new swing is confirmed, the summary says it is awaiting confirmation. It does not mark an unconfirmed live extreme as a swing.

## Live-data checks

After authorizing an actual local Upstox session, set `RUN_LIVE_SMOKE=1` and run `node tests/live-smoke.mjs`. This opt-in, local-only check reads three successive fresh provider ticks and verifies actual intraday candles. It does not place orders or print tokens. The browser uses SSE so streaming works through the local Vite router; the backend connects to the official Upstox V3 WebSocket. Binary packets from different runtime contexts are normalized before decoding.

## Limits and verification

- No live connection or live model performance can be verified until the owner supplies Upstox app credentials and authorizes the account.
- Live execution is disabled, with a server-side 403 guard. Static outbound IP, account permissions and applicable exchange/algo requirements are not verified for this host.
- This is personal research, not an unapproved multi-user market-data redistribution service. The original Site stays private; Vercel access requires the owner password.
- Refresh is driven by an open terminal; no unattended scheduler or guaranteed 24/7 collection is configured.
- Fresh boundary forecasts require the latest completed five-minute window, a quote no older than five seconds, and verified normal exchange status. Stale conditions show WAIT.
- Quote timestamps determine LIVE/DELAYED labels. Historical imports are labelled unverified provenance. Synthetic data and its measured results remain DEMO.
- Raw tick storage is limited to the latest quote. Logs retain 30 days. Candle reads use the latest 15,000 minute bars; immutable forecast/result history is retained.
- Paper risk checks reserve open-position risk and costs atomically. Paper fills are simulations. Ambiguous minute exits choose stop first; gaps can exceed planned risk. Stop/target references use the selected derivative, with ATR/2R fallback when a swing/zone is unavailable.
- CSV reports include costs and net realized P&L for daily/weekly windows ending at the latest recorded trade date. Forecast accuracy and paper returns are separate.
- Build/typechecking, unit tests and local API smoke tests are verified. Browser visual QA was blocked by unavailable browser integration and the desktop URL-detection safeguard.

No ±5-point accuracy claim or profitable-trading claim is made. Predictions are estimates and can fail.

## Current candle and timing
The chart labels each interval by start and end time in Asia/Kolkata. During the regular index session it includes the forming candle, seeded with official minute OHLC when available and updated on every received quote. Missing earlier observations are labelled partial. Observed candles never enter the closed-candle forecasting inputs. Slower REST responses cannot overwrite newer quotes, including quotes sharing a trade timestamp but carrying newer provider packet timestamps.

Exchange, server and browser times are shown with millisecond precision. Quote age updates every 100 ms; actual prices update when messages arrive. Display precision does not guarantee sub-millisecond delivery. Negative clock-based delays are labelled clock offset. Closed-session status is shown explicitly; after-hours quotes update the price marker without fabricating regular-session candles. Secondary tabs poll the shared quote every 250 ms; the upstream-owning connection forwards messages directly.
