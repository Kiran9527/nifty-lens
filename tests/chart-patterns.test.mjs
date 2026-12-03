import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {CandleChart} from '../tmp/candle-chart.mjs';
import {aggregate,bookPatternOccurrences,demoCandles} from '../tmp/market.mjs';

test('chart marks completed book-pattern occurrences and lists their names',()=>{
  const html=renderToStaticMarkup(React.createElement(CandleChart,{label:'Demo',minutes:demoCandles().slice(0,375).map((c,i)=>({...c,volume:100+i})),forecast:null,analysis:null}));
  const count=Number(html.match(/Book patterns \((\d+) in view\)/)?.[1]);
  assert(count>0);
  assert.match(html,/Browse all \d+ occurrences/);
  assert.match(html,/<title>\d{2}:\d{2} IST/);
  assert.match(html,/>Volume<\/text>/);
  assert.equal((html.match(/style="cursor:pointer"/g)||[]).length,bookPatternOccurrences(aggregate(demoCandles().slice(0,375),5),5).length);
  assert.match(html,/Tap a marker or choose a pattern below/);
  assert.match(html,/Next completed candles/);
  assert.match(html,/pattern-review-drawing/);
  assert.match(html,/observedMoveArrow/);
  assert.match(html,/Patterns checked from the document \(16\)/);
  assert.match(html,/aria-label="Chart history"/);
  assert.match(html,/aria-label="Chart view"/);
  assert.match(html,/>Shapes<\/button>/);
  assert.match(html,/aria-pressed="true">Patterns/);
  assert.doesNotMatch(html,/class="chart-structure-inspector"/);
});
