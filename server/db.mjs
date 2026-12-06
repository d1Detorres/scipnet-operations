import { readFile,readdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { PGlite } from '@electric-sql/pglite';

const setup = [
  'create role anon nologin;',
  'create role authenticated nologin;',
  'create schema auth;',
  'create table auth.users(id uuid primary key default gen_random_uuid(),email text unique not null,password text,created_at timestamptz default now());',
  "create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;",
  'grant usage on schema auth to authenticated,anon;',
  'grant execute on function auth.uid() to authenticated,anon;',
  'create schema dev;',
  'create table dev.sessions(digest text primary key,user_id uuid references auth.users(id) on delete cascade, expires timestamptz not null);',
  'create table dev.resets(digest text primary key,user_id uuid references auth.users(id) on delete cascade, expires timestamptz not null);',
  'create table dev.migrations(name text primary key);',
].join('\n');
const methods=new Set(['ops_create','ops_join','ops_query','ops_command','ops_can_delete','ops_directory','ops_messages']);

export async function openDatabase(directory='memory://') {
  const db=new PGlite(directory);
  await db.waitReady;
  if(!(await db.query("select to_regclass('dev.migrations') name")).rows[0].name)await db.exec(setup);
  const path=resolve('supabase/migrations');
  for (const name of (await readdir(path)).filter(name=>name.endsWith('.sql')).sort()) {
    if((await db.query('select 1 from dev.migrations where name=$1',[name])).rows.length)continue;
    const sql=await readFile(resolve(path,name),'utf8');
    await db.transaction(async tx=>{
      try {await tx.exec(sql);}
      catch(error){error.message=name+': '+error.message;throw error;}
      await tx.query('insert into dev.migrations values($1)',[name]);
    });
  }
  return db;
}

export async function rpc(db,account,method,payload) {
  if(!methods.has(method))throw new Error('Unknown database method');
  return db.transaction(async tx=>{
    await tx.exec(account?'set local role authenticated':'set local role anon');
    await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[account||'']);
    const result=method==='ops_can_delete'
      ?await tx.query('select public.ops_can_delete() as result')
      :await tx.query('select public.'+method+'($1::jsonb) as result',[JSON.stringify(payload)]);
    return result.rows[0].result;
  });
}
