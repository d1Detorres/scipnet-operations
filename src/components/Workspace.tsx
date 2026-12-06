import {useCallback,useEffect,useState} from 'react';
import {Activity,Bell,BookOpen,Building2,CalendarDays,ChevronDown,ClipboardCheck,FileLock2,FileText,FlaskConical,GitBranch,LayoutDashboard,Menu,MessageSquare,Network,Search,Settings2,Shield,Sun,TerminalSquare,UsersRound,X} from 'lucide-react';
import type {Account,Config,Payload} from '../lib/types';
import {command,observe,query} from '../lib/backend';
import {archives,navigate,useQuery} from '../lib/ui';
import {Brand,GoLink,Loading,MonitorStatus,Problem} from './Common';
import {Operations} from './Context';
import Dashboard,{Profile} from './Dashboard';
import {Records} from './Records';
import {PersonnelPage,Settings,UnitsPage} from './Administration';
import {Audit,Communications,Inbox,Moderation,OpenRecord,SearchDialog,Terminal} from './Systems';

const groups=[
 {name:'Command',entries:[['dashboard','Command center',LayoutDashboard],['incident','Incidents',Activity],['operation','Operations',Network],['event','Events',CalendarDays],['announcement','Announcements',RadioIcon]]},
 {name:'Foundation',entries:[['personnel','Personnel',UsersRound],['department','Departments',GitBranch],['facility','Facilities',Building2],['task-force','Task forces',Shield],['anomaly','Anomalies',FlaskConical],['document','Documents',FileLock2],['training','Training',ClipboardCheck],['application','Applications',FileText],['proposal','Governance',Network]]},
 {name:'Services',entries:[['communications','Communications',MessageSquare],['inbox','Notifications',Bell],['terminal','Terminal',TerminalSquare],['profile','My personnel file',UsersRound]]},
] as const;
function RadioIcon({size=18}:{size?:number}){return <Activity size={size}/>;}
const units=new Set(['department','division','rank','facility','zone','task-force','training','channel']);
const records=new Set(['document','anomaly','incident','event','operation','announcement','application','proposal','directive','message']);

export default function Workspace({account,org,view,id,search}:{account:Account;org:string;view:string;id?:string;search:URLSearchParams}){
 const [stamp,setStamp]=useState(0),[finder,setFinder]=useState(false),[drawer,setDrawer]=useState(false),[appearance,setAppearance]=useState(false);
 const [theme,setTheme]=useState(localStorage.getItem('scipnet-ops-theme')||'dark'),[motion,setMotion]=useState(localStorage.getItem('scipnet-ops-motion')||'system');
 const [font,setFont]=useState(Number(localStorage.getItem('scipnet-ops-font')||100));
 const path=useCallback((target:string)=>'#/work/'+org+'/'+target,[org]);
 const refresh=useCallback(()=>setStamp(n=>n+1),[]);
 const mutate=useCallback(async <T,>(action:string,extra:Payload={})=>{
   const result=await command<T>(org,action,extra);refresh();return result;
 },[org,refresh]);
 const configState=useQuery(()=>query<Config>(org,'config'),org+':cfg:'+stamp);
 useEffect(()=>observe(org,refresh),[org,refresh]);
 useEffect(()=>{
  const listener=(event:KeyboardEvent)=>{
    if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();setFinder(true);}
    if(event.key==='Escape')setDrawer(false);
  };
  window.addEventListener('keydown',listener);return()=>window.removeEventListener('keydown',listener);
 },[]);
 useEffect(()=>{setDrawer(false);setFinder(false);},[view,id]);
 useEffect(()=>{
  document.documentElement.dataset.theme=theme;
  document.documentElement.dataset.motion=motion;
  document.documentElement.style.setProperty('--user-font',font+'%');
  localStorage.setItem('scipnet-ops-theme',theme);localStorage.setItem('scipnet-ops-motion',motion);localStorage.setItem('scipnet-ops-font',String(font));
  return()=>{document.documentElement.dataset.theme='dark';document.documentElement.removeAttribute('data-motion');document.documentElement.style.removeProperty('--user-font');};
 },[theme,motion,font]);
 const config=configState.data;
 if(!config)return <div className="guard"><Brand/><main id="main">{configState.error?<><Problem>{configState.error}</Problem><GoLink href="#/organizations">My organizations</GoLink></>:<Loading/>}</main></div>;
 const can=(key:string)=>config.owner||config.permissions.includes(key);
 let content;
 if(view==='dashboard')content=<Dashboard/>;
 else if(view==='profile')content=<Profile/>;
 else if(view==='personnel')content=<PersonnelPage key={id||'roster'} id={id}/>;
 else if(units.has(view))content=<UnitsPage key={view+':'+id} kind={view} id={id} parent={search.get('parent')||undefined}/>;
 else if(records.has(view))content=<Records key={view+':'+id} kind={view} id={id}/>;
 else if(view==='communications')content=<Communications key={id||'general'} id={id}/>;
 else if(view==='inbox')content=<Inbox/>;
 else if(view==='audit')content=<Audit/>;
 else if(view==='settings')content=<Settings/>;
 else if(view==='moderation')content=<Moderation/>;
 else if(view==='terminal')content=<Terminal/>;
 else if(view==='open'&&id)content=<OpenRecord id={id}/>;
 else content=<div><Problem>This workspace page is unavailable.</Problem><GoLink href={path('dashboard')}>Command center</GoLink></div>;
 return <Operations.Provider value={{org,config,account,stamp,refresh,mutate,path,can}}>
 <a className="skip" href="#main" onClick={e=>{e.preventDefault();document.getElementById('main')?.focus();}}>Skip to workspace content</a>
 <header className="workspace-header">
   <button type="button" className="icon-button menu-toggle" aria-label={drawer?'Close workspace navigation':'Open workspace navigation'} aria-controls="workspace-nav" aria-expanded={drawer} onClick={()=>setDrawer(!drawer)}>{drawer?<X size={22}/>:<Menu size={22}/>}</button>
   <Brand destination={path('dashboard')}/><a className="org-switch" href="#/organizations"><b>{config.org.code}</b><span>Switch organization</span><ChevronDown size={15}/></a>
   <div className="workspace-tools"><button type="button" className="global-search" onClick={()=>setFinder(true)}><Search size={17}/><span>Search workspace</span><kbd aria-hidden="true">Ctrl K</kbd></button>
    <a className="icon-button notification-icon" href={path('inbox')} aria-label="Notifications"><Bell size={19}/></a><button type="button" className="icon-button" onClick={()=>setAppearance(!appearance)} aria-label="Appearance settings" aria-expanded={appearance}><Sun size={20}/></button></div>
   {appearance&&<div className="appearance panel"><h2>Appearance</h2><label>Interface theme<select value={theme} onChange={e=>setTheme(e.target.value)}><option value="dark">Dark operations</option><option value="light">Light operations</option></select></label>
   <label>Text scale<select value={font} onChange={e=>setFont(Number(e.target.value))}><option value="100">Default</option><option value="110">Large</option><option value="120">Extra large</option></select></label>
   <label>Motion<select value={motion} onChange={e=>setMotion(e.target.value)}><option value="system">System setting</option><option value="reduce">Reduce motion</option></select></label></div>}
 </header>
 <div className="workspace-layout"><aside id="workspace-nav" className={'workspace-nav '+(drawer?'drawer-open':'')}>
   <div className="nav-org" style={{borderLeftColor:config.org.accent}}><MonitorStatus>PERSONNEL NETWORK</MonitorStatus><b>{config.org.name}</b><span>{config.me.character}</span></div>
   <nav aria-label="Workspace navigation">{groups.map(group=><div className="nav-group" key={group.name}><p>{group.name}</p>{group.entries.map(([target,label,Icon])=>
    <a href={path(target)} aria-current={view===target?'page':undefined} key={target}><Icon size={17}/>{label}</a>)}</div>)}
    {(can('invitations.manage')||can('audit.read')||can('moderation.manage'))&&<div className="nav-group"><p>Administration</p>
     {(can('invitations.manage')||config.owner)&&<a href={path('settings')} aria-current={view==='settings'?'page':undefined}><Settings2 size={17}/> Organization settings</a>}
     {can('audit.read')&&<a href={path('audit')} aria-current={view==='audit'?'page':undefined}><ClipboardCheck size={17}/> Audit log</a>}
     {can('moderation.manage')&&<a href={path('moderation')} aria-current={view==='moderation'?'page':undefined}><Shield size={17}/> Moderation</a>}</div>}
     <div className="nav-group"><p>Public references</p><a href={archives}><BookOpen size={17}/> SCiPNET Archives</a></div>
   </nav>
 </aside><main id="main" tabIndex={-1} className="workspace-main">
   <div className="breadcrumbs"><a href="#/organizations">ORGANIZATIONS</a><span>/</span><a href={path('dashboard')}>{config.org.code}</a><span>/</span><b>{view.replaceAll('-',' ').toUpperCase()}</b></div>
   {content}<footer className="workspace-footer"><span>SCiPNET Operations · Fictional roleplay</span><a href="#/legal/privacy">Privacy</a><a href="#/legal/licensing">Licensing</a></footer>
 </main></div>
 <SearchDialog open={finder} close={()=>setFinder(false)}/>
 </Operations.Provider>;
}
export const leaveWorkspace=()=>navigate('/organizations');
