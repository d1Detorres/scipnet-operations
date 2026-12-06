import {useEffect,useState} from 'react';
import {ChevronRight,KeyRound,LockKeyhole,Plus,ShieldCheck} from 'lucide-react';
import {authenticate, authRecover,authUpdate,deleteAccount,provider,rpc, signOut} from '../lib/backend';
import type {Account,Organization} from '../lib/types';
import {link,navigate,templates,value,useQuery} from '../lib/ui';
import {ActionForm,Empty,GoLink,Loading,Panel,Problem,Success,Tag} from './Common';
import {PublicFooter,PublicHeader} from './Public';

const safeNext=(input:string|null)=>input&&/^\/(create|join|organizations)(\?.*)?$/.test(input)?input:'/organizations';
const authTarget=(intent:string,current:string)=>link('/'+intent+'?next='+encodeURIComponent(current));
export function Authentication({kind,search,account,onAccount}:{kind:string;search:URLSearchParams;account:Account|null;onAccount:(a:Account|null)=>void}){
 const [message,setMessage]=useState(''),[token,setToken]=useState('');
 const registering=kind==='register',recovering=kind==='recover',resetting=kind==='reset';
 const title=recovering?'Recover access':resetting?'Reset password':registering?'Register account':'Sign in';
 const next=safeNext(search.get('next'));
 useEffect(()=>{if(account&&!recovering&&!resetting)navigate(next);},[account,next,recovering,resetting]);
 return <><PublicHeader/><main className="public-wrap entry-page" id="main">
  <div className="entry-copy"><p className="eyebrow"><LockKeyhole size={15}/> PERSONNEL AUTHENTICATION</p><h1>{title}</h1><p>Create an account using an email address and a password. Each organization keeps a separate fictional personnel profile.</p>
  <GoLink href="#/demo">Explore the public demo</GoLink></div>
  <Panel title={title} label="SCiPNET access">
   {provider==='unconfigured'&&<Problem>The organization backend is awaiting configuration. The Site-19 demo is available.</Problem>}
   {registering&&provider==='supabase'&&<p className="info-copy">Registration requires email verification. If delivery is unavailable, contact the project operator.</p>}
   {message&&<Success>{message}</Success>}{token&&recovering&&<p className="info-copy"><b>Local development only.</b> <a href={link('/reset?token='+encodeURIComponent(token))}>Open recovery form</a></p>}
   <ActionForm submit={recovering?'Send recovery link':resetting?'Save password':registering?'Register':'Sign in'} onSave={async form=>{
     setMessage('');setToken('');
     if(recovering){const result=await authRecover(value(form,'email'));setMessage(result.message);setToken(result.resetToken||'');return;}
     if(resetting){const result=await authUpdate(String(form.get('password')||''),search.get('token')||undefined);setMessage(result.message);navigate('/signin');return;}
     const result=await authenticate(registering?'register':'login',value(form,'email'),String(form.get('password')||''));
     if(result.account){onAccount(result.account);navigate(next);}else setMessage('Check your inbox for a verification link, then sign in.');
   }}>
    {!resetting&&<label>Email address<input name="email" type="email" autoComplete="email" maxLength={254} required/></label>}
    {!recovering&&<label>{resetting?'New password':'Password'}<input name="password" type="password" autoComplete={registering||resetting?'new-password':'current-password'} minLength={10} maxLength={128} required/></label>}
    {registering&&<p className="fine">Use at least 10 characters. <a href="#/legal/privacy">Privacy</a> · <a href="#/legal/terms">Terms</a></p>}
   </ActionForm>
   <div className="entry-alt">{registering?<a href={authTarget('signin',next)}>Already registered? Sign in</a>:<a href={authTarget('register',next)}>Register account</a>}<a href="#/recover">Forgot password?</a></div>
  </Panel>
 </main><PublicFooter/></>;
}

export function Onboarding({kind,account,current,search}:{kind:'create'|'join';account:Account|null;current:string;search:URLSearchParams}){
 const creating=kind==='create', title=creating?'Establish an organization':'Join an organization';
 const [pending,setPending]=useState(false);
 return <><PublicHeader/><main id="main" className="public-wrap entry-page">
  <div className="entry-copy"><p className="eyebrow">{creating?<ShieldCheck size={16}/>:<KeyRound size={16}/>} ORGANIZATION ACCESS</p><h1>{title}</h1><p>{creating?'Choose an editable template, designate your first facility, and open invitations for your community.':'Enter an access code from an organizer and choose the name your character will use in this organization.'}</p><GoLink href="#/demo">View the public demo</GoLink></div>
  <Panel title={creating?'Organization details':'Group access code'} label={creating?'New workspace':'Join request'}>
   {!account?<div className="form-empty"><p>Sign in or register to continue. Your character name is separate from your account.</p><div className="actions"><GoLink primary href={authTarget('signin',current)}>Sign in</GoLink><GoLink href={authTarget('register',current)}>Register</GoLink></div></div>
   :pending?<div className="form-empty"><Success>Your request is awaiting an organization administrator.</Success><GoLink href="#/organizations">My organizations</GoLink></div>
   :<ActionForm submit={creating?'Create organization':'Join organization'} onSave={async form=>{
       if(creating){
         const result=await rpc<{id:string}>('ops_create',{name:value(form,'name'),code:value(form,'code').toUpperCase(),
           description:value(form,'description'),template:value(form,'template'),facility:value(form,'facility'),character:value(form,'character'),
           visibility:value(form,'visibility'),approval:form.has('approval'),rules:value(form,'rules'),clearance:Number(value(form,'clearance'))});
         navigate('/work/'+result.id+'/dashboard');return;
       }
       const result=await rpc<{id:string;status:string;error?:string}>('ops_join',{code:value(form,'code'),character:value(form,'character'),application:value(form,'application')});
       if(result.error)throw new Error(result.error);
       if(result.status==='pending')setPending(true);else navigate('/work/'+result.id+'/dashboard');
     }}>
     {creating?<><label>Organization name<input name="name" required minLength={2} maxLength={80} placeholder="Foundation Central Command"/></label>
       <div className="fields"><label>Abbreviation<input name="code" required minLength={2} maxLength={12} pattern="[A-Za-z0-9\-]+" placeholder="FCC"/></label><label>Initial facility<input name="facility" maxLength={100} placeholder="Site-19"/></label></div>
       <label>Organization template<select name="template">{templates.map(([key,name])=><option key={key} value={key}>{name}</option>)}</select></label>
       <label>Description<textarea name="description" maxLength={1000} rows={2}/></label>
       <div className="fields"><label>Visibility<select name="visibility"><option value="private">Private</option><option value="public">Public listing</option></select></label>
       <label>Starting clearance<select name="clearance"><option value="0">Level 0</option><option value="1">Level 1</option><option value="2">Level 2</option><option value="3">Level 3</option><option value="4">Level 4</option><option value="5">Level 5</option></select></label></div>
       <label className="check"><input type="checkbox" name="approval" defaultChecked/> Require administrator approval</label>
       <label>Organization rules<textarea name="rules" maxLength={4000} rows={2}/></label>
     </>:<label>Access code<input className="code-input" name="code" required maxLength={20} placeholder="XXXXXX-XXXXXX" autoCapitalize="characters" autoComplete="off" defaultValue={search.get('code')||''}/></label>}
     <label>Character name<input name="character" required minLength={2} maxLength={72} placeholder="Dr. Avery Vale"/></label>
     {!creating&&<label>Application note <span className="fine">Optional</span><textarea name="application" maxLength={2000} rows={2} placeholder="Tell the organizer a little about your character."/></label>}
   </ActionForm>}
  </Panel>
 </main><PublicFooter/></>;
}

export function Organizations({account,onAccount}:{account:Account;onAccount:(a:Account|null)=>void}){
 const [tick,setTick]=useState(0);
 const state=useQuery(()=>rpc<Organization[]>('ops_query',{action:'organizations'}),account.id+':'+tick);
 return <><PublicHeader/><main id="main" className="public-wrap legal account-page">
  <p className="eyebrow">PERSONNEL SERVICES</p><h1>My organizations</h1><div className="actions"><GoLink primary href="#/create">Create organization</GoLink><GoLink href="#/join">Join with a code</GoLink><button className="button" onClick={()=>setTick(tick+1)}>Refresh membership</button></div>
  {state.loading&&<Loading/>}{state.error&&<Problem>{state.error}</Problem>}
  {state.data?.length===0&&<Empty>Your organizations will appear here after you create or join one.</Empty>}
  <div className="org-grid">{state.data?.map(row=><Panel key={row.id} title={row.name} label={row.code} action={<Tag tone={row.status==='active'?'good':''}>{row.status}</Tag>}>
    <p>{row.description||'Foundation roleplay workspace'}</p>
    {row.status==='active'?<a className="button" href={link('/work/'+row.id+'/dashboard')}>Open command center <ChevronRight size={16}/></a>:<p className="fine">{row.status==='pending'?'An administrator will review your request.':'Contact your organization administrator about access.'}</p>}
  </Panel>)}
   <a className="org-add" href="#/create"><Plus size={18}/> New organization</a>
  </div>
  <Panel title="Account settings" label="PRIVATE ACCOUNT"><p>{account.email}</p>
    <div className="actions"><a className="button" href="#/recover">Reset password</a><button className="button" onClick={async()=>{await signOut();onAccount(null);navigate('/');}}>Sign out</button></div>
    <details><summary>Delete my account</summary><p>Transfer ownership of any organizations you own before deleting your account.</p>
      <ActionForm submit="Delete my account" onSave={async values=>{if(value(values,'confirm')!=='DELETE')throw new Error('Enter DELETE to confirm.');await deleteAccount();onAccount(null);navigate('/');}}>
        <label>Type DELETE to confirm<input name="confirm" pattern="DELETE" required/></label>
      </ActionForm>
    </details>
  </Panel>
 </main><PublicFooter/></>;
}
