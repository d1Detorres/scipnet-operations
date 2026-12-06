import {useState} from 'react';
import {Activity,ArrowRight,Building2,CalendarDays,FileLock2,LayoutDashboard,Radio,Shield,UsersRound} from 'lucide-react';
import type {Unit} from '../lib/types';
import {Brand,DutyTag,GoLink,MonitorStatus,Panel,Tag} from './Common';
import {FacilityPlan} from './Dashboard';
const roles=[
 {name:'Class-D Personnel',level:0,person:'D-1042',team:'Class-D Personnel Administration',assignment:'Participant briefing',focus:'Check your assigned schedule and general instructions.'},
 {name:'Junior Researcher',level:1,person:'Dr. Jules Finch',team:'Scientific Department',assignment:'Research orientation',focus:'Review containment orientation and current research assignments.'},
 {name:'Security Officer',level:2,person:'Officer Imani Holt',team:'Security Department',assignment:'Checkpoint continuity',focus:'Review the site’s access restrictions and coordinator updates.'},
 {name:'Senior Researcher',level:3,person:'Dr. Avery Vale',team:'Scientific Department',assignment:'Wing C review',focus:'Review the exercise report and research briefing.'},
 {name:'MTF Commander',level:4,person:'Cmdr. Rowan Pike',team:'Mobile Task Forces',assignment:'Recovery exercise',focus:'Review fictional unit readiness and assigned event objectives.'},
 {name:'Site Director',level:4,person:'Director Mira Chen',team:'Site Administration',assignment:'Exercise command',focus:'Review the site’s readiness, incident briefings and upcoming exercise.'},
 {name:'O5 Council Member',level:5,person:'O5-8',team:'Overwatch Council',assignment:'Executive review',focus:'Review the council agenda and authorized executive records.'},
];
const sample=[
 {id:'ANN–019',title:'Site-19 orientation',type:'Announcement',level:0,state:'Published',body:'Personnel assigned to the exercise will receive their fictional duty schedule through site administration.'},
 {id:'EVT–029',title:'Research wing walkthrough',type:'Event',level:1,state:'Scheduled',body:'Meet the training coordinator in the fictional Research Wing. Attendance is recorded in the exercise log.'},
 {id:'INC–019-27',title:'Containment drill',type:'Incident',level:2,state:'Monitoring',body:'The Site-19 containment drill is in its monitoring phase. Wing C remains restricted while participants debrief.'},
 {id:'DOC–RAISA-028',title:'Wing C review',type:'Document',level:3,state:'Approved',body:'The coordinator has approved the exercise review. Research personnel can record observations for the fictional after-action report.'},
 {id:'OP–R07',title:'Recovery exercise',type:'Operation',level:4,state:'Planned',body:'The recovery unit is assigned to the fictional assessment exercise. The event coordinator will issue the next phase at briefing.'},
 {id:'DIR–05-011',title:'Executive review agenda',type:'Directive',level:5,state:'Published',body:'The council will review exercise outcomes and vote on the next archive release.'},
];
const zone=(id:string,name:string,state:string,x:number,y:number,w:number,h:number):Unit=>({id,kind:'zone',name,code:id,summary:'',state,parent:null,clearance:0,position:0,archived:false,details:{x,y,w,h}});
const zones=[zone('A','Administration','Operational',.1,.14,.34,.28),zone('B','Research Wing','Operational',.51,.14,.37,.28),zone('C','Containment Wing','Restricted',.1,.53,.78,.31)];

export default function Demo(){
 const [role,setRole]=useState(3),[tab,setTab]=useState('dashboard'),[selected,setSelected]=useState<(typeof sample)[number]|null>(null),[activeZone,setZone]=useState<Unit|null>(null);
 const personnel=roles[role];
 const visible=sample.filter(r=>r.level<=personnel.level);
 const content=tab==='records'?visible:visible.slice(-4).reverse();
 return <>
 <header className="workspace-header demo-header"><Brand/><span className="demo-label"><Shield size={16}/> READ-ONLY DEMO</span><div className="workspace-tools"><GoLink href="#/create" primary>Create organization</GoLink></div></header>
 <div className="workspace-layout demo-layout">
  <aside className="workspace-nav demo-nav"><div className="nav-org"><MonitorStatus>DEMONSTRATION</MonitorStatus><b>Foundation Central Command</b><span>Site-19 · Fictional data</span></div>
   <nav aria-label="Demo sections" className="nav-group"><p>Workspace</p>{[['dashboard','Command center',LayoutDashboard],['records','Authorized records',FileLock2],['facility','Facility overview',Building2]].map(([key,name,Icon])=>{
    const Visual=Icon as typeof Building2;return <button key={String(key)} aria-pressed={tab===key} onClick={()=>{setTab(String(key));setSelected(null);}}><Visual size={17}/>{String(name)}</button>;})}
   </nav>
   <div className="demo-fine"><p>This demonstration uses fictional examples and isolated read-only data.</p><a href="#/">Operations homepage <ArrowRight size={15}/></a></div>
  </aside>
  <main id="main" className="workspace-main"><div className="breadcrumbs"><a href="#/">OPERATIONS</a><span>/</span><b>SITE-19 DEMONSTRATION</b></div>
   <div className="demo-banner"><span><Shield size={17}/> Read-only demonstration. All personnel, records, and counts are fictional examples.</span><label>Demo perspective<select value={role} onChange={e=>{setRole(Number(e.target.value));setSelected(null);}}>{roles.map((r,i)=><option value={i} key={r.name}>{r.name}</option>)}</select></label></div>
   <div className="demo-mobile-nav" aria-label="Demo sections">{[['dashboard','Command center'],['records','Records'],['facility','Facility']].map(([key,label])=><button className="button" key={key} aria-pressed={tab===key} onClick={()=>{setTab(key);setSelected(null);}}>{label}</button>)}</div>
   <div className="workspace-hero demo-hero"><div><p className="eyebrow"><span className="pulse"/> SITE-19 / DEMONSTRATION ORGANIZATION</p><h1>{tab==='records'?'Authorized records':tab==='facility'?'Facility overview':'Command center'}</h1><p>{personnel.focus}</p></div><aside><MonitorStatus>DEMO ONLINE</MonitorStatus><span>Site-19</span><small>FOUNDATION CENTRAL COMMAND</small></aside></div>
   {tab==='dashboard'&&<div className="metrics">{[[UsersRound,'Sample personnel','28'],[Activity,'Personnel on duty','12'],[Radio,'Visible incidents',String(visible.filter(x=>x.type==='Incident').length)],[CalendarDays,'Visible events',String(visible.filter(x=>x.type==='Event').length)]].map(([Icon,label,n])=>{
     const Visual=Icon as typeof UsersRound;return <div className="metric" key={String(label)}><span className="feature-icon"><Visual size={20}/></span><div><p>{String(label)}</p><b>{String(n)}</b></div></div>;})}</div>}
   {tab!=='facility'&&<div className="workspace-pair"><Panel title={tab==='records'?'Authorized records':'Operations activity'} label="EXAMPLE RECORDS">
    <div className="table-wrap"><table><thead><tr><th>Record</th><th>Access</th><th>State</th></tr></thead><tbody>{content.map(row=><tr key={row.id}><td><button className="text-button" onClick={()=>setSelected(row)}>{row.title}</button><small>{row.id} · {row.type}</small></td><td><Tag>LEVEL {row.level}</Tag></td><td><DutyTag state={row.state}/></td></tr>)}</tbody></table></div>
   </Panel><Panel title="Personnel identification" label="YOUR DEMO PERSPECTIVE"><article className="identity-card">
    <header><span>SCP FOUNDATION</span><span>DEMO PERSONNEL</span></header><div className="identity-content"><div className="identity-icon"><Shield size={36}/></div><div><p className="eyebrow">{personnel.team}</p><h3>{personnel.person}</h3><p>{personnel.name}</p><Tag tone="warn">LEVEL {personnel.level}</Tag></div></div>
    <footer><span>{personnel.assignment}</span><DutyTag state="On duty"/></footer></article></Panel></div>}
   {selected&&<Panel className="rule-panel" title={selected.title} label={selected.id} action={<button className="button compact" onClick={()=>setSelected(null)}>Close record</button>}><p>{selected.body}</p></Panel>}
   {tab!=='records'&&<Panel className="rule-panel" title="Site-19 facility diagram" label="FICTIONAL FLOOR PLAN"><FacilityPlan rows={zones} select={setZone}/>
    {activeZone&&<div className="panel-foot"><b>{activeZone.name}</b><DutyTag state={activeZone.state}/></div>}</Panel>}
   <footer className="workspace-footer"><span>SCiPNET Operations · Fictional roleplay</span><a href="#/legal/licensing">Licensing</a></footer>
  </main>
 </div></>;
}
