import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import {renderToString} from 'react-dom/server';
import Home from '../tmp/home.mjs';

test('initial page markup stays identical across server/client clocks and a five-minute boundary',()=>{
  const originalNow=Date.now,originalLocation=Object.getOwnPropertyDescriptor(globalThis,'location');
  try{
    Date.now=()=>Date.parse('2026-12-02T09:09:59Z');
    delete globalThis.location;
    const serverMarkup=renderToString(React.createElement(Home));
    for(const timestamp of ['2026-12-02T09:10:00Z','2026-12-02T09:10:05Z']){
      Date.now=()=>Date.parse(timestamp);
      Object.defineProperty(globalThis,'location',{configurable:true,value:{origin:'http://localhost:5173'}});
      const initialClientMarkup=renderToString(React.createElement(Home));
      assert(serverMarkup===initialClientMarkup,'Initial page HTML changed when the clock advanced before hydration.');
    }
    assert.match(serverMarkup,/<span class="ist-clock">--:--:--/);
    assert.match(serverMarkup,/<strong class="mono">--:--/);
  }finally{
    Date.now=originalNow;
    if(originalLocation)Object.defineProperty(globalThis,'location',originalLocation);else delete globalThis.location;
  }
});
