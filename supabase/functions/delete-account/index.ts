import { createClient } from 'npm:@supabase/supabase-js@2';

const allowed = new Set((Deno.env.get('OPS_WEB_ORIGINS') || 'https://d1detorres.github.io').split(','));
Deno.serve(async request => {
  const origin = request.headers.get('origin') || '';
  if (origin && !allowed.has(origin)) return new Response(null, { status:403 });
  const headers = {'Access-Control-Allow-Origin':origin||'https://d1detorres.github.io',
    'Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store','Content-Type':'application/json','Vary':'Origin'};
  const respond = (message: string, status: number) => new Response(JSON.stringify({message}), {status,headers});
  if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(request.method!=='POST')return respond('Method unavailable.',405);
  const token=request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if(!token)return respond('Sign in required.',401);
  const body=await request.json().catch(()=>null);
  if(body?.confirm!=='DELETE')return respond('Explicit confirmation is required.',400);
  const url=Deno.env.get('SUPABASE_URL')!;
  const privileged=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
  const {data:{user},error:authError}=await privileged.auth.getUser(token);
  if(authError||!user)return respond('Sign in required.',401);
  const client=createClient(url,Deno.env.get('SUPABASE_ANON_KEY')!,{auth:{persistSession:false},
    global:{headers:{Authorization:'Bearer '+token}}});
  const {data:allowedToDelete,error:checkError}=await client.rpc('ops_can_delete');
  if(checkError||!allowedToDelete)return respond('Transfer organization ownership before deleting your account.',409);
  const {error}=await privileged.auth.admin.deleteUser(user.id);
  return error?respond('The account could not be removed. Contact the project operator.',409):respond('Account deleted.',200);
});
