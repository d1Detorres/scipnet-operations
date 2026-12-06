import {createClient} from '@supabase/supabase-js';
import type {Account,Payload} from './types';

const url=import.meta.env.VITE_SUPABASE_URL?.trim();
const key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
const local=import.meta.env.VITE_LOCAL_API==='true';
export const provider=local?'local':url&&key?'supabase':'unconfigured';
const supabase=provider==='supabase'?createClient(url,key,{auth:{
  storageKey:'scipnet-operations-session',
  flowType:'pkce',
  detectSessionInUrl:true,
  persistSession:true,
  autoRefreshToken:true,
},
  global:{fetch:(input,init)=>fetch(input,{...init,cache:'no-store'})},
}):null;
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
const supported=()=>{if(!local&&!supabase)throw new Error('The backend is awaiting configuration. The public demo is available.');};
const baseLink=(mode?:string)=>location.origin+location.pathname+(mode?'?auth='+mode:'');
export function currentHash(){return location.hash.slice(1).startsWith('/')?location.hash.slice(1):'/';}
export async function getAccount():Promise<Account|null>{
  if(local)return (await request<{account:Account|null}>('session')).account;
  if(supabase){const {data,error}=await supabase.auth.getSession();if(error)throw error;
    return data.session?{id:data.session.user.id,email:data.session.user.email||''}:null;}
  return null;
}
export function watchAccount(fn:(account:Account|null,recovery:boolean)=>void){
  const sub=supabase?.auth.onAuthStateChange((event,session)=>{
    fn(session?{id:session.user.id,email:session.user.email||''}:null,event==='PASSWORD_RECOVERY');
  });
  return ()=>sub?.data.subscription.unsubscribe();
}
export async function authenticate(action:'login'|'register',email:string,password:string){
  supported();
  if(local)return request<{account:Account|null}>('auth/'+action,{email,password});
  const client=supabase!;
  const {data,error}=action==='register'
    ?await client.auth.signUp({email,password,options:{emailRedirectTo:baseLink('verified')}})
    :await client.auth.signInWithPassword({email,password});
  if(error)throw error;
  return {account:data.session&&data.user?{id:data.user.id,email:data.user.email||''}:null};
}
export async function authRecover(email:string){
  supported();
  if(local)return request<{message:string;resetToken?:string}>('auth/recover',{email});
  const {error}=await supabase!.auth.resetPasswordForEmail(email,{redirectTo:baseLink('reset')});
  if(error)throw error;
  return {message:'If that account exists, a password reset link will arrive by email.'};
}
export async function authUpdate(password:string,token?:string){
  supported();
  if(local)return request<{message:string}>('auth/update',{password,token});
  const {error}=await supabase!.auth.updateUser({password});
  if(error)throw error;
  return {message:'Password updated.'};
}
export async function signOut(){
  if(local)await request('auth/logout',{});
  else if(supabase){const {error}=await supabase.auth.signOut();if(error)throw error;}
}
export async function deleteAccount(){
  if(local)return request('auth/delete',{confirm:'DELETE'});
  supported();
  const {data,error}=await supabase!.functions.invoke('delete-account',{body:{confirm:'DELETE'}});
  if(error){
    const safe=error.context instanceof Response?await error.context.json().catch(()=>null):null;
    throw new Error(safe?.message||error.message);
  }
  await supabase!.auth.signOut({scope:'local'});
  return data;
}
export async function rpc<T>(method:'ops_query'|'ops_command'|'ops_create'|'ops_join'|'ops_directory'|'ops_messages',p:Payload):Promise<T>{
  supported();
  if(local)return request<T>('rpc/'+method,p);
  const {data,error}=await supabase!.rpc(method,{p});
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
  const channel=supabase?.channel('ops-'+org).on('postgres_changes',{
    schema:'public',table:'ops_signals',event:'UPDATE',filter:'org=eq.'+org,
  },refresh).subscribe();
  const timer=window.setInterval(check,delay);
  void check();
  document.addEventListener('visibilitychange',check);
  window.addEventListener('focus',check);
  return ()=>{
    window.clearInterval(timer);
    document.removeEventListener('visibilitychange',check);
    window.removeEventListener('focus',check);
    if(channel)void supabase?.removeChannel(channel);
  };
}
