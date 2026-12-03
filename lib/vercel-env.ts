import {createClient,type Client,type InValue} from '@libsql/client';

let client:Client|null=null;
function turso(){
  if(client)return client;
  const url=process.env.TURSO_DATABASE_URL,authToken=process.env.TURSO_AUTH_TOKEN;
  if(!url)throw new Error('TURSO_DATABASE_URL is not configured.');
  if(!url.startsWith('file:')&&!authToken)throw new Error('TURSO_AUTH_TOKEN is not configured.');
  client=createClient({url,authToken});
  return client;
}

class Statement {
  constructor(readonly sql:string,readonly args:InValue[]=[]){ }
  bind(...args:InValue[]){return new Statement(this.sql,args);}
  async run(){const result=await turso().execute({sql:this.sql,args:this.args});return {meta:{changes:result.rowsAffected}};}
  async first<T=Record<string,unknown>>():Promise<T|null>{const result=await turso().execute({sql:this.sql,args:this.args});return result.rows.length?Object.fromEntries(Object.entries(result.rows[0])) as T:null;}
  async all<T=Record<string,unknown>>():Promise<{results:T[]}>{const result=await turso().execute({sql:this.sql,args:this.args});return {results:result.rows.map(row=>Object.fromEntries(Object.entries(row)) as T)};}
}

const database={
  prepare(sql:string){return new Statement(sql);},
  async batch(statements:Statement[]){const results=await turso().batch(statements.map(s=>({sql:s.sql,args:s.args})), 'write');return results.map(result=>({results:result.rows,meta:{changes:result.rowsAffected}}));},
};

// Next's server-only alias for cloudflare:workers. The existing Sites build
// still imports the actual Worker binding, while Vercel uses Turso over HTTP.
export const env=new Proxy({DB:database},{get(target,key){return key==='DB'?target.DB:process.env[String(key)];}}) as unknown as Cloudflare.Env;
