import React,{lazy,Suspense,useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import '@fontsource-variable/inter';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/ibm-plex-mono/latin-400.css';
import './styles.css';
import {getAccount,watchAccount} from './lib/backend';
import {navigate,usePath} from './lib/ui';
import type {Account} from './lib/types';
import {Authentication,Onboarding,Organizations} from './components/Entry';
import {Landing,Legal} from './components/Public';
import {GoLink,Loading,Problem} from './components/Common';

const Workspace=lazy(()=>import('./components/Workspace'));
const Demo=lazy(()=>import('./components/Demo'));
const Directory=lazy(()=>import('./components/Directory'));

function Application(){
 const [account,setAccount]=useState<Account|null>(null),[loading,setLoading]=useState(true);
 const path=usePath(),[route,query='']=path.split('?'), segments=route.split('/').filter(Boolean),search=new URLSearchParams(query);
 const [view,org,screen,id]=segments;
 const needsAccount=Boolean(new URLSearchParams(location.search).get('auth'))||['signin','register','recover','reset','create','join','work','organizations'].includes(view);
 useEffect(()=>{
   if(!needsAccount)return;
   let active=true;
   const off=watchAccount((person,recovery)=>{if(active){setAccount(person);if(recovery)navigate('/reset');}});
   void getAccount().then(user=>{
     if(!active)return;
     setAccount(user);
     const context=new URLSearchParams(location.search).get('auth');
     if(context){const cleared=new URL(location.href);cleared.searchParams.delete('auth');history.replaceState(history.state,'',cleared);}
     if(context==='reset')navigate('/reset');
     else if(context==='verified'&&user)navigate('/organizations');
   }).catch(()=>null).finally(()=>{if(active)setLoading(false);});
   return()=>{active=false;off();};
 },[needsAccount]);
 useEffect(()=>{
  if(location.hash.startsWith('#/'))window.scrollTo(0,0);
  document.title=(!view?'Foundation roleplay':view==='work'?'Organization workspace':view==='demo'?'Site-19 demonstration':view.replaceAll('-',' '))+' · SCiPNET Operations';
 },[path,view]);
 if(!view)return <Landing/>;
 if(view==='legal')return <Legal page={org||'privacy'}/>;
 if(view==='demo')return <Suspense fallback={<Loading/>}><Demo/></Suspense>;
 if(view==='directory')return <Suspense fallback={<Loading/>}><Directory/></Suspense>;
 if(loading)return <Loading/>;
 if(['signin','register','recover','reset'].includes(view))
  return <Authentication key={view} kind={view} search={search} account={account} onAccount={setAccount}/>;
 if(view==='create'||view==='join')return <Onboarding key={path} kind={view} account={account} current={path} search={search}/>;
 if(view==='organizations'&&account)return <Organizations account={account} onAccount={setAccount}/>;
 if(view==='work'&&account&&org)return <Suspense fallback={<Loading/>}><Workspace key={account.id+':'+org} account={account} org={org} view={screen||'dashboard'} id={id} search={search}/></Suspense>;
 if(view==='work'||view==='organizations')return <Authentication kind="signin" search={new URLSearchParams('next=/organizations')} account={account} onAccount={setAccount}/>;
 return <main className="public-wrap legal"><Problem>This page is unavailable.</Problem><GoLink href="#/">Operations homepage</GoLink></main>;
}

createRoot(document.getElementById('root')!).render(<React.StrictMode><Application/></React.StrictMode>);
