import fs from 'node:fs';
import path from 'node:path';

// Local storage on disk is intended for one Node process. Atomic rename
// protects the existing file if a write is interrupted.
export function fileStore(filename) {
  fs.mkdirSync(path.dirname(filename),{recursive:true});
  let links=[];
  if(fs.existsSync(filename)){
    const data=JSON.parse(fs.readFileSync(filename,'utf8'));
    if(!Array.isArray(data.links))throw new Error('Invalid link storage file');
    links=data.links;
  }
  function persist(next) {
    const temp=filename+'.tmp';
    fs.writeFileSync(temp,JSON.stringify({links:next},null,2),{mode:0o600});
    fs.renameSync(temp,filename);
    links=next;
  }
  return {
    async insert(link){
      if(links.some(item=>item.code===link.code))return false;
      if(links.filter(item=>item.owner===link.owner).length>=100)return 'limit';
      persist([link,...links]); return true;
    },
    async list(owner){return links.filter(item=>item.owner===owner).map(item=>({...item}));},
    async resolve(code,count=true){
      const item=links.find(link=>link.code===code);
      if(!item)return null;
      if(!count)return {...item};
      const updated={...item,clicks:item.clicks+1};
      persist(links.map(link=>link.code===code?updated:link));return updated;
    }
  };
}

// On Vercel (or any multi-instance host), PostgreSQL provides durable
// storage and its primary key enforces unique short codes across instances.
export async function postgresStore(connectionString) {
  const { Pool }=await import('pg');
  const pool=new Pool({connectionString,max:5,connectionTimeoutMillis:10000});
  await pool.query(`CREATE TABLE IF NOT EXISTS shrinkr_links (
      code text PRIMARY KEY,
      url text NOT NULL,
      owner text NOT NULL,
      clicks integer NOT NULL DEFAULT 0,
      created_at timestamptz NOT NULL DEFAULT now()
    )`);
  await pool.query('CREATE INDEX IF NOT EXISTS shrinkr_links_owner_idx ON shrinkr_links(owner,created_at DESC)');
  function shape(row){return row?{code:row.code,url:row.url,owner:row.owner,clicks:Number(row.clicks),createdAt:new Date(row.created_at).toISOString()}:null;}
  return {
    async insert(link){
      // Serialize the per-owner quota check with an advisory transaction lock.
      const client=await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',[link.owner]);
        const n=await client.query('SELECT count(*) FROM shrinkr_links WHERE owner=$1',[link.owner]);
        if(Number(n.rows[0].count)>=100){await client.query('ROLLBACK');return 'limit';}
        const result=await client.query('INSERT INTO shrinkr_links(code,url,owner,clicks,created_at) VALUES($1,$2,$3,$4,$5) ON CONFLICT(code) DO NOTHING',[link.code,link.url,link.owner,link.clicks,link.createdAt]);
        await client.query('COMMIT'); return result.rowCount===1;
      } catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}
      finally{client.release();}
    },
    async list(owner){
      const result=await pool.query('SELECT * FROM shrinkr_links WHERE owner=$1 ORDER BY created_at DESC',[owner]);
      return result.rows.map(shape);
    },
    async resolve(code,count=true){
      const result=await pool.query(count?'UPDATE shrinkr_links SET clicks=clicks+1 WHERE code=$1 RETURNING *':'SELECT * FROM shrinkr_links WHERE code=$1',[code]);
      return shape(result.rows[0]);
    },
    async close(){await pool.end();}
  };
}
