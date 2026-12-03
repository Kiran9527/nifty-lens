import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {CandleChart} from '../tmp/candle-chart.mjs';
import {demoCandles} from '../tmp/market.mjs';

test('chart marks completed book-pattern occurrences and lists their names',()=>{
  const html=renderToStaticMarkup(React.createElement(CandleChart,{label:'Demo',minutes:demoCandles().slice(0,375),forecast:null,analysis:null}));
  const count=Number(html.match(/Book patterns \((\d+) in view\)/)?.[1]);
  assert(count>0);
  assert.match(html,/All occurrences \(\d+\)/);
  assert.match(html,/<title>\d{2}:\d{2} IST/);
  assert.match(html,/Completed candles only/);
});
