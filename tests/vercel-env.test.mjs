import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';

test('Turso adapter preserves D1 query and batch behavior',async()=>{
  process.env.TURSO_DATABASE_URL=`file:tmp/vercel-adapter-${randomUUID()}.db`;
  const {env}=await import('../tmp/vercel-env.mjs');
  await env.DB.prepare('CREATE TABLE items (id TEXT PRIMARY KEY, payload TEXT)').run();
  const inserted=await env.DB.prepare('INSERT INTO items VALUES (?,?)').bind('a',JSON.stringify({n:1})).run();
  assert.equal(inserted.meta.changes,1);
  const one=await env.DB.prepare('SELECT payload FROM items WHERE id=?').bind('a').first();
  assert.equal(JSON.parse(one.payload).n,1);
  await env.DB.batch(['b','c'].map(id=>env.DB.prepare('INSERT INTO items VALUES (?,?)').bind(id,JSON.stringify({n:2}))));
  const all=await env.DB.prepare("SELECT id FROM items WHERE json_extract(payload,'$.n')=? ORDER BY id").bind(2).all();
  assert.deepEqual(all.results.map(x=>x.id),['b','c']);
});
