import {readFile} from 'node:fs/promises';
import {createClient} from '@libsql/client';

const url=process.env.TURSO_DATABASE_URL,authToken=process.env.TURSO_AUTH_TOKEN;
if(!url)throw new Error('TURSO_DATABASE_URL is required.');
if(!url.startsWith('file:')&&!authToken)throw new Error('TURSO_AUTH_TOKEN is required.');
const client=createClient({url,authToken});
const existing=await client.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='users'");
if(existing.rows.length){console.log('Turso schema already initialized.');process.exit(0);}
const sql=await readFile(new URL('../drizzle/0000_milky_king_cobra.sql',import.meta.url),'utf8');
const statements=sql.split('--> statement-breakpoint').map(x=>x.trim()).filter(Boolean);
for(const statement of statements)await client.execute(statement);
console.log(`Turso schema initialized: ${statements.length} statements.`);
