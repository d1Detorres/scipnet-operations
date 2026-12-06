import { createHash,randomBytes,scrypt,timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { createServer } from 'node:http';
import { mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { openDatabase,rpc } from './db.mjs';

const memory=process.env.OPS_TEST_MEMORY==='1';
const port=Number(process.env.OPS_PORT||8761);
const path=resolve(process.env.OPS_DATA_DIR||'.ops-data');
if(!memory)await mkdir(path,{recursive:true});
const db=await openDatabase(memory?'memory://':path);
const secret=()=>randomBytes(32).toString('base64url');
const digest=token=>createHash('sha256').update(token).digest('hex');
const derive=promisify(scrypt);
async function hashPassword(password,salt=randomBytes(16).toString('base64url')){
  const hashed=await derive(password,salt,64);
  return salt+':'+hashed.toString('base64url');
}
async function validPassword(password,stored){
  const baseline=stored||'invalid-test-only-salt:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
  const candidate=await hashPassword(password,baseline.split(':')[0]);
  return Boolean(stored)&&candidate.length===stored.length&&timingSafeEqual(Buffer.from(candidate),Buffer.from(stored));
}
const cookie = (token='',age=0) => 'ops_session='+token+'; HttpOnly; SameSite=Strict; Path=/api; Max-Age='+age;
function reply(res,status,result,headers={}){
  res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers});
  res.end(JSON.stringify(result));
}
async function body(req){
  let size=0;const chunks=[];
  for await(const chunk of req){size+=chunk.length;if(size>1_500_000)throw Object.assign(new Error('Request too large'),{status:413});chunks.push(chunk);}
  const value=chunks.length?JSON.parse(Buffer.concat(chunks).toString('utf8')):{};
  if(!value||Array.isArray(value)||typeof value!=='object')throw Object.assign(new Error('Expected a JSON object'),{status:400});
  return value;
}
async function identity(req){
  const token=req.headers.cookie?.match(/(?:^|;\s*)ops_session=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1];
  if(!token)return {};
  const key=digest(token);
  const {rows}=await db.query('select u.id,u.email from dev.sessions s join auth.users u on u.id=s.user_id where s.digest=$1 and s.expires>now()',[key]);
  return {account:rows[0],key};
}
const quotas=new Map();
function throttle(key,max,windowMs){
  const now=Date.now();
  if(quotas.size>2000)for(const [id,entry] of quotas)if(entry.until<=now)quotas.delete(id);
  const entry=quotas.get(key);
  if(!entry||entry.until<=now){quotas.set(key,{count:1,until:now+windowMs});return true;}
  entry.count++;
  return entry.count<=max;
}
const server=createServer(async (req,res)=>{
  const route=new URL(req.url,'http://127.0.0.1').pathname;
  try{
    if(route==='/api/health')return reply(res,200,{ok:true,mode:'local'});
    const requestOrigin=req.headers.origin;
    const verifiedOrigin=requestOrigin && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(requestOrigin);
    if(requestOrigin&&!verifiedOrigin)return reply(res,403,{message:'Origin denied'});
    if(req.method==='POST'&&!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return reply(res,415,{message:'JSON required'});
    const {account,key}=await identity(req);
    if(route==='/api/session'&&req.method==='GET')return reply(res,200,{account:account||null});
    if(req.method!=='POST')return reply(res,404,{message:'Route unavailable'});
    const values=await body(req);
    if(route.startsWith('/api/auth/')){
      const action=route.slice('/api/auth/'.length);
      if(!throttle('auth:'+req.socket.remoteAddress,45,60_000))return reply(res,429,{message:'Too many account requests. Try again shortly.'});
      if(action==='logout'){
        if(key)await db.query('delete from dev.sessions where digest=$1',[key]);
        return reply(res,200,{account:null},{'Set-Cookie':cookie()});
      }
      if(action==='delete'){
        if(!account||!await rpc(db,account.id,'ops_can_delete'))return reply(res,403,{message:'Transfer organization ownership before deleting this account.'});
        await db.query('delete from auth.users where id=$1',[account.id]);
        return reply(res,200,{account:null},{'Set-Cookie':cookie()});
      }
      const email=String(values.email||'').trim().toLowerCase();
      const password=typeof values.password==='string'?values.password:'';
      if(action==='recover'){
        if(!throttle('recover:'+req.socket.remoteAddress,8,60_000))return reply(res,429,{message:'Try again shortly.'});
        const user=(await db.query('select id from auth.users where email=$1',[email])).rows[0];
        let resetToken;
        if(user){
          resetToken=secret();
          await db.query("insert into dev.resets values($1,$2,now()+interval '15 minutes')",[digest(resetToken),user.id]);
        }
        return reply(res,200,{message:'Local development reset requested.',resetToken});
      }
      if(action==='update'){
        const token=String(values.token||'');
        if(password.length<10||password.length>128||!/^[A-Za-z0-9_-]{43}$/.test(token))return reply(res,400,{message:'Enter a valid reset code and a password of 10–128 characters.'});
        const hashed=await hashPassword(password);
        const changed=await db.transaction(async tx=>{
          const reset=(await tx.query('delete from dev.resets where digest=$1 and expires>now() returning user_id',[digest(token)])).rows[0];
          if(!reset)return false;
          await tx.query('update auth.users set password=$1 where id=$2',[hashed,reset.user_id]);
          await tx.query('delete from dev.sessions where user_id=$1',[reset.user_id]);
          return true;
        });
        return reply(res,changed?200:400,{message:changed?'Password updated. Sign in again.':'Reset code unavailable.'});
      }
      if(!['register','login'].includes(action))return reply(res,404,{message:'Account action unavailable'});
      if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||email.length>254||password.length<10||password.length>128)return reply(res,400,{message:'Enter an email and a password of 10–128 characters.'});
      let user;
      if(action==='register'){
        const hashed=await hashPassword(password);
        user=(await db.query('insert into auth.users(email,password) values($1,$2) on conflict(email) do nothing returning id,email',[email,hashed])).rows[0];
        if(!user)return reply(res,409,{message:'Unable to register that account.'});
      }else{
        const stored=(await db.query('select id,email,password from auth.users where email=$1',[email])).rows[0];
        if(!await validPassword(password,stored?.password))return reply(res,401,{message:'Invalid email or password.'});
        user={id:stored.id,email:stored.email};
      }
      const token=secret();
      if(key)await db.query('delete from dev.sessions where digest=$1',[key]);
      await db.query("insert into dev.sessions values($1,$2,now()+interval '12 hours')",[digest(token),user.id]);
      return reply(res,200,{account:user},{'Set-Cookie':cookie(token,43_200)});
    }
    if(route.startsWith('/api/rpc/')){
      if(route==='/api/rpc/ops_directory')return reply(res,200,await rpc(db,account?.id,'ops_directory',values));
      if(!account)return reply(res,401,{message:'Sign in required.'});
      if(!throttle('rpc:'+account.id,240,60_000))return reply(res,429,{message:'Too many requests. Try again shortly.'});
      return reply(res,200,await rpc(db,account.id,route.slice('/api/rpc/'.length),values));
    }
    return reply(res,404,{message:'Route unavailable'});
  }catch(error){
    if(error.code==='42501')return reply(res,403,{message:error.message});
    if(error.status)return reply(res,error.status,{message:error.message});
    if(error.code?.startsWith('22')||error.code?.startsWith('23')||error instanceof SyntaxError)
      return reply(res,400,{message:'Invalid or conflicting values. Check the form and try again.'});
    console.error(error.code||'LOCAL_ERROR',error.message);
    reply(res,500,{message:'The local backend could not complete the request.'});
  }
});
server.listen(port,'127.0.0.1',()=>console.log('SCiPNET local PostgreSQL API on http://127.0.0.1:'+port));
