import type {RealtimeChannel,SupabaseClient} from '@supabase/supabase-js';
import type {Account,Payload} from './types';

const url=import.meta.env.VITE_SUPABASE_URL?.trim();
const key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
const local=import.meta.env.VITE_LOCAL_API==='true';
export const provider=local?'local':url&&key?'supabase':'unconfigured';
let clientPromise:Promise<SupabaseClient>|undefined;
function hosted(){
  supported();
  return clientPromise??=import('@supabase/supabase-js').then(({createClient})=>createClient(url,key,{auth:{
    storageKey:'scipnet-operations-session',flowType:'pkce',detectSessionInUrl:true,persistSession:true,autoRefreshToken:true,
  },global:{fetch:(input,init)=>fetch(input,{...init,cache:'no-store'})}})).catch(error=>{clientPromise=undefined;throw error;});
}
function errorMessage(message:unknown){return typeof message==='string'?message:'The service could not complete the request.';}
async function request<T>(route:string,data?:Payload):Promise<T>{
  const response=await fetch('/api/'+route,{
    method:data?'POST':'GET',credentials:'same-origin',cache:'no-store',
    headers:data?{'Content-Type':'application/json'}:undefined,body:data?JSON.stringify(data):undefined,
  });
  const parsed=await response.json();
  if(!response.ok)throw new Error(errorMessage(parsed?.message));
  return parsed as T;
}
const supported=()=>{if(provider==='unconfigured')throw new Error('The backend is awaiting configuration. The public demo is available.');};
const baseLink=(mode?:string)=>location.origin+location.pathname+(mode?'?auth='+mode:'');
export function currentHash(){return location.hash.slice(1).startsWith('/')?location.hash.slice(1):'/';}
export async function getAccount():Promise<Account|null>{
  if(local)return (await request<{account:Account|null}>('session')).account;
  if(provider==='supabase'){const {data,error}=await (await hosted()).auth.getSession();if(error)throw error;
    return data.session?{id:data.session.user.id,email:data.session.user.email||''}:null;}
  return null;
}
export function watchAccount(fn:(account:Account|null,recovery:boolean)=>void){
  let stopped=false;
  let unsubscribe:(()=>void)|undefined;
  if(provider==='supabase')void hosted().then(client=>{
    if(stopped)return;
    const listener=client.auth.onAuthStateChange((event,session)=>{
      fn(session?{id:session.user.id,email:session.user.email||''}:null,event==='PASSWORD_RECOVERY');
    });
    unsubscribe=()=>listener.data.subscription.unsubscribe();
  }).catch(()=>null);
  return ()=>{stopped=true;unsubscribe?.();};
}
export async function authenticate(action:'login'|'register',email:string,password:string){
  supported();
  if(local)return request<{account:Account|null}>('auth/'+action,{email,password});
  const client=await hosted();
  const {data,error}=action==='register'
    ?await client.auth.signUp({email,password,options:{emailRedirectTo:baseLink('verified')}})
    :await client.auth.signInWithPassword({email,password});
  if(error)throw error;
  return {account:data.session&&data.user?{id:data.user.id,email:data.user.email||''}:null};
}
export async function authRecover(email:string){
  supported();
  if(local)return request<{message:string;resetToken?:string}>('auth/recover',{email});
  const {error}=await (await hosted()).auth.resetPasswordForEmail(email,{redirectTo:baseLink('reset')});
  if(error)throw error;
  return {message:'If that account exists, a password reset link will arrive by email.'};
}
export async function authUpdate(password:string,token?:string){
  supported();
  if(local)return request<{message:string}>('auth/update',{password,token});
  const {error}=await (await hosted()).auth.updateUser({password});
  if(error)throw error;
  return {message:'Password updated.'};
}
export async function signOut(){
  if(local)await request('auth/logout',{});
  else if(provider==='supabase'){const {error}=await (await hosted()).auth.signOut();if(error)throw error;}
}
export async function deleteAccount(){
  if(local)return request('auth/delete',{confirm:'DELETE'});
  supported();
  const client=await hosted();
  const {data,error}=await client.functions.invoke('delete-account',{body:{confirm:'DELETE'}});
  if(error){
    const safe=error.context instanceof Response?await error.context.json().catch(()=>null):null;
    throw new Error(safe?.message||error.message);
  }
  await client.auth.signOut({scope:'local'});
  return data;
}
export async function rpc<T>(method:'ops_query'|'ops_command'|'ops_create'|'ops_join'|'ops_directory'|'ops_messages',p:Payload):Promise<T>{
  supported();
  if(local)return request<T>('rpc/'+method,p);
  const {data,error}=await (await hosted()).rpc(method,{p});
  if(error)throw new Error(error.code==='42501'?error.message:/^(22|23)/.test(error.code)?'Invalid or conflicting values. Check the form and try again.':error.message);
  return data as T;
}
export const query=<T>(org:string,action:string,extra:Payload={})=>rpc<T>('ops_query',{...extra,org,action});
export const command=<T=object>(org:string,action:string,extra:Payload={})=>rpc<T>('ops_command',{...extra,org,action});

export function observe(org:string,refresh:()=>void){
  const delay=local?1800:15000;
  let known:number|null=null;
  let running=false;
  const check=async()=>{
    if(running||document.hidden)return;
    running=true;
    try{
      const revision=await query<number>(org,'signal');
      if(known!==null&&known!==revision)refresh();
      known=revision;
      if(!local)refresh();
    }catch{refresh();}finally{running=false;}
  };
  let stopped=false;
  let client:SupabaseClient|undefined;
  let channel:RealtimeChannel|undefined;
  if(provider==='supabase')void hosted().then(connection=>{
    if(stopped)return;
    client=connection;
    channel=client.channel('ops-'+org).on('postgres_changes',{
      schema:'public',table:'ops_signals',event:'UPDATE',filter:'org=eq.'+org,
    },refresh).subscribe();
  }).catch(()=>null);
  const timer=window.setInterval(check,delay);
  void check();
  document.addEventListener('visibilitychange',check);
  window.addEventListener('focus',check);
  return ()=>{
    stopped=true;
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange',check);
    window.removeEventListener('focus',check);
    if(channel)void client?.removeChannel(channel);
  };
}
