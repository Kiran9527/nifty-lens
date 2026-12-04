import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {CandleChart} from '../tmp/candle-chart.mjs';
import {aggregate,bookPatternOccurrences,demoCandles} from '../tmp/market.mjs';

test('clean chart opens on price and keeps pattern review available',()=>{
  const html=renderToStaticMarkup(React.createElement(CandleChart,{label:'Demo',minutes:demoCandles().slice(0,375).map((c,i)=>({...c,volume:100+i})),forecast:null,analysis:null}));
  assert.match(html,/aria-pressed="true">Price/);
  assert.match(html,/>Patterns<\/button>/);
  assert.doesNotMatch(html,/class="chart-pattern-inspector"/);
  assert.doesNotMatch(html,/>Volume<\/text>/);
  assert.equal((html.match(/style="cursor:pointer"/g)||[]).length,0);
  assert(bookPatternOccurrences(aggregate(demoCandles().slice(0,375),5),5).length>0);
  assert.match(html,/observedMoveArrow/);
  assert.match(html,/aria-label="Chart history"/);
  assert.match(html,/aria-label="Chart view"/);
  assert.match(html,/>Shapes<\/button>/);
  assert.doesNotMatch(html,/class="chart-structure-inspector"/);
});
