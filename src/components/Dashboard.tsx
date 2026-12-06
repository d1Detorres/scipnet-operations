import {Activity,ArrowUpRight,Building2,CalendarClock,FileText,MapPinned,Radio,Shield,UsersRound} from 'lucide-react';
import {query} from '../lib/backend';
import type {Config,Personnel,RecordRow,Summary,Unit} from '../lib/types';
import {duties,kindTitles,link,useQuery,value} from '../lib/ui';
import {ActionForm,DutyTag,Empty,GoLink,Loading,MonitorStatus,PageHead,Panel,Problem,Tag,Time} from './Common';
import {useOps} from './Context';
export const unitName=(config:Config,id:string|null|undefined)=>config.units.find(row=>row.id===id)?.name||'Unassigned';
export const clearName=(config:Config,level:number)=>config.clearances.find(row=>row.level===level)?.label||'Level '+level;
export function effectiveLevel(config:Config,person:Personnel=config.me){
 const positions=new Map(config.clearances.map(row=>[row.level,row.position]));
 const temporary=person.temporary_clearance;
 return temporary!==null&&(positions.get(temporary)??-1)>(positions.get(person.clearance)??0)?temporary:person.clearance;
}
export const personCode=(id:string)=>'PERS-'+id.slice(0,6).toUpperCase();
export function FacilityPlan({rows,select}:{rows:Unit[];select?:(row:Unit)=>void}){
 return <div className="facility-plan" aria-label="Fictional facility floor plan">
  <div className="plan-lines" aria-hidden="true"></div>
  {rows.length?rows.map((row,i)=>{
     const bounded=(name:string,fallback:number)=>Math.max(0,Math.min(1,Number(row.details[name]??fallback)));
     const x=bounded('x',.1+i*.15),y=bounded('y',.2+i*.12),w=Math.min(1-x,bounded('w',.32)),h=Math.min(1-y,bounded('h',.28));
     const props={style:{left:(x*100)+'%',top:(y*100)+'%',width:(w*100)+'%',height:(h*100)+'%'},className:'plan-zone '+(/lockdown|breach|compromised/i.test(row.state)?'danger':'')};
     return select?<button type="button" key={row.id} {...props} onClick={()=>select(row)}><b>{row.code||row.name}</b><span>{row.name}</span></button>
       :<div key={row.id} {...props}><b>{row.code||row.name}</b><span>{row.name}</span></div>;
   }):<p>Facility diagram has no configured zones.</p>}
 </div>;
}
export function RecentTable({rows,path}:{rows:RecordRow[];path:(r:RecordRow)=>string}){
 if(!rows.length)return <Empty>No visible records yet.</Empty>;
 return <div className="table-wrap"><table><thead><tr><th>Record</th><th>State</th><th>Updated</th></tr></thead><tbody>
  {rows.map(row=><tr key={row.id}><td><a href={path(row)}>{row.title}</a><small>{kindTitles[row.kind]} {row.identifier&&'· '+row.identifier}</small></td><td><DutyTag state={row.state}/></td><td><Time value={row.updated_at}/></td></tr>)}
 </tbody></table></div>;
}
export function PersonnelCard({config}:{config:Config}){
 const p=config.me,clear=effectiveLevel(config);
 return <article className="identity-card">
   <header><span>SCP FOUNDATION</span><span>PERSONNEL IDENTIFICATION</span></header>
   <div className="identity-content"><div className="identity-icon"><Shield size={37}/></div><div><p className="eyebrow">{personCode(p.id)}</p><h3>{p.character}</h3><p>{unitName(config,p.rank)} · {unitName(config,p.department)}</p><Tag tone="warn">LEVEL {clear} · {clearName(config,clear)}</Tag></div></div>
   <footer><span>{unitName(config,p.facility)}</span><DutyTag state={p.duty}/></footer>
 </article>;
}
export default function Dashboard(){
 const {config,org,stamp,path,can,mutate}=useOps();
 const state=useQuery(()=>query<Summary>(org,'dashboard'),org+':overview:'+stamp);
 const facility=config.units.find(f=>f.id===config.me.facility)||config.units.find(f=>f.kind==='facility');
 const data=state.data;
 const stats=[{label:'Visible personnel',n:data?.members,icon:UsersRound,view:'personnel'},
  {label:'Personnel on duty',n:data?.onDuty,icon:Activity,view:'personnel'},{label:'Active incidents',n:data?.incidents,icon:Radio,view:'incident'},
  {label:'Facilities',n:data?.facilities,icon:Building2,view:'facility'}];
 return <>
  <div className="workspace-hero"><div><p className="eyebrow"><span className="pulse"/> {config.org.code} / OPERATIONS DIRECTORY</p><h1>Command center</h1>
  <p>{config.org.description||'Monitor your facilities, personnel, and authorized operations records.'}</p>
  <div className="actions">{can('operations.manage')&&<GoLink primary href={path('incident/new')}>Declare incident</GoLink>}<GoLink href={path('document')}>Browse documents</GoLink></div></div>
  <aside><MonitorStatus>NETWORK CONNECTED</MonitorStatus><span>{facility?.name||config.org.name}</span><small>FICTIONAL OPERATIONS WORKSPACE</small></aside></div>
  {state.error&&<Problem>{state.error}</Problem>}
  <div className="metrics">{stats.map(({label,n,icon:Icon,view})=><a href={path(view)} key={label}><span className="feature-icon"><Icon size={20}/></span><div><p>{label}</p><b>{n??'–'}</b></div><ArrowUpRight size={14} className="metric-arrow"/></a>)}</div>
  <div className="workspace-pair">
    <Panel title="Operations activity" label="RECENT RECORDS" action={<a className="text-link" href={path('announcement')}>Announcements</a>}>
     {state.loading?<Loading/>:<RecentTable rows={data?.recent||[]} path={row=>path(row.kind+'/'+row.id)}/>}
    </Panel>
    <Panel title="Personnel identity" label="YOUR PROFILE" action={<a className="text-link" href={path('profile')}>Edit profile</a>}>
      <PersonnelCard config={config}/>
      <ActionForm className="duties" submit="Update" notice="Duty status updated." onSave={d=>mutate('self_update',{duty:value(d,'duty')})}>
       <label>Fictional duty status<select name="duty" defaultValue={config.me.duty}>{duties.map(x=><option key={x}>{x}</option>)}</select></label>
      </ActionForm>
    </Panel>
  </div>
  <div className="workspace-pair">
   <Panel title={facility?.name||'Facility overview'} label="FACILITY NETWORK" action={facility&&<a className="text-link" href={path('facility/'+facility.id)}>Facility dossier</a>}>
    {facility?<><FacilityPlan rows={config.units.filter(row=>row.kind==='zone'&&row.parent===facility.id)}/><div className="panel-foot"><MapPinned size={16}/><span>{facility.details.location||'Fictional facility diagram'}</span><DutyTag state={facility.state}/></div></>:<Empty>Add a facility to display its diagram here.</Empty>}
   </Panel>
   <Panel title="Your queue" label="PERSONAL DASHBOARD">
    <div className="queue"><a href={path('inbox')}><Radio size={18}/> Notifications <b>{data?.unread??'–'} unread</b></a>
     <a href={path('event')}><CalendarClock size={18}/> Upcoming events <b>{data?.events??'–'} visible</b></a>
     <a href={path('document')}><FileText size={18}/> Documents <b>Open archive</b></a>
     <a href={path('training')}><Shield size={18}/> Training <b>View programs</b></a>
     {can('applications.review')&&<a href={path('application')}><UsersRound size={18}/> Applications <b>Review queue</b></a>}
     {config.owner&&<a href={path('settings')}><Building2 size={18}/> Administration <b>Open settings</b></a>}</div>
   </Panel>
  </div>
  {config.org.rules&&<Panel className="rule-panel" title="Organization rules"><p>{config.org.rules}</p></Panel>}
 </>;
}
export function Profile(){
 const {config,mutate,org,stamp}=useOps();
 const history=useQuery(()=>query<{id:string;training:string;issued_at:string;expires_at:string|null;revoked:boolean}[]>(org,'profile_history',{id:config.me.id}),org+':qualifications:'+stamp);
 return <><PageHead label="PERSONNEL RECORD" title={config.me.character} description="Character identity for this organization."/>
 <div className="workspace-pair"><Panel title="Profile settings"><ActionForm onSave={d=>mutate('self_update',{character:value(d,'character'),callsign:value(d,'callsign'),duty:value(d,'duty'),biography:value(d,'biography'),visibility:value(d,'visibility')})} notice="Profile updated.">
  <div className="fields"><label>Character name<input name="character" defaultValue={config.me.character} minLength={2} maxLength={72} required/></label><label>Callsign<input name="callsign" maxLength={36} defaultValue={config.me.callsign}/></label></div>
  <div className="fields"><label>Duty status<select name="duty" defaultValue={config.me.duty}>{duties.map(d=><option key={d}>{d}</option>)}</select></label><label>Roster visibility<select name="visibility" defaultValue={config.me.visibility}><option value="roster">Roster</option><option value="private">Private</option></select></label></div>
  <label>Biography<textarea name="biography" rows={5} maxLength={4000} defaultValue={config.me.biography}/></label>
 </ActionForm></Panel><Panel title="Personnel identification"><PersonnelCard config={config}/></Panel></div>
 <Panel className="rule-panel" title="Qualifications">{history.error&&<Problem>{history.error}</Problem>}{history.data?.length?<ul className="listing">{history.data.map(q=><li key={q.id}><b>{unitName(config,q.training)}</b><Time value={q.issued_at}/><DutyTag state={q.revoked?'Revoked':'Issued'}/></li>)}</ul>:<Empty>No qualifications recorded.</Empty>}</Panel></>;
}
export function RelatedFacility({unit}:{unit:Unit}){
 const {path}=useOps();return <a className="text-link" href={path('facility/'+unit.id)}>{unit.name}</a>;
}
export const demoLink=link('/demo');
