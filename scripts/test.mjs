import {build} from 'esbuild';
import {spawnSync} from 'node:child_process';
for(const name of ['market','chart-shapes','trade-plan','big-move','crypto','protobuf','oauth','instruments','live-candles'])await build({entryPoints:[`lib/${name}.ts`],bundle:true,platform:'node',format:'esm',outfile:`tmp/${name}.mjs`});
await build({entryPoints:['lib/today-report.ts'],bundle:true,platform:'node',format:'esm',outfile:'tmp/today-report.mjs',packages:'external',alias:{'@runtime-env':'./lib/vercel-env.ts'}});
await build({entryPoints:['lib/owner-auth.ts'],bundle:true,platform:'node',format:'esm',outfile:'tmp/owner-auth.mjs'});
await build({entryPoints:['lib/vercel-env.ts'],bundle:true,platform:'node',format:'esm',external:['@libsql/client'],outfile:'tmp/vercel-env.mjs'});
await build({entryPoints:['app/page.tsx'],bundle:true,platform:'node',format:'esm',external:['react','react/*','lucide-react'],outfile:'tmp/home.mjs'});
await build({entryPoints:['components/candle-chart.tsx'],bundle:true,platform:'node',format:'esm',external:['react','react/*'],outfile:'tmp/candle-chart.mjs'});
const r=spawnSync(process.execPath,['--test','tests/market.test.mjs','tests/chart-shapes.test.mjs','tests/trade-plan.test.mjs','tests/big-move.test.mjs','tests/chart-patterns.test.mjs','tests/security-feed.test.mjs','tests/hydration.test.mjs','tests/oauth.test.mjs','tests/instruments.test.mjs','tests/live-candles.test.mjs','tests/owner-auth.test.mjs','tests/vercel-env.test.mjs','tests/today-report.test.mjs'],{stdio:'inherit'});process.exitCode=r.status||0;
