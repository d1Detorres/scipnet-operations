import {useState} from 'react';
import {BadgePlus,Copy,DoorOpen,Plus,ShieldCheck,UserRound} from 'lucide-react';
import {query} from '../lib/backend';
import type {Clearance,Invite,Personnel,Role,Unit} from '../lib/types';
import {dateField,errorText,facilityStates,kindPermissions,kindTitles,optional,permissions,timeValue,useQuery,value} from '../lib/ui';
import {ActionForm,DutyTag,Empty,GoLink,Loading,PageHead,Pager,Panel,Problem,Success,Tag,Time} from './Common';
import {useOps} from './Context';
import {clearName,effectiveLevel,FacilityPlan,personCode,unitName} from './Dashboard';
import {ClearanceSelect,UnitSelect} from './Records';

function PersonDetail({person}:{person:Personnel}){
 const {config,org,stamp,can,mutate,path}=useOps();
 const [message,setMessage]=useState(''),[error,setError]=useState('');
 const history=useQuery(()=>query<{id:string;training:string;issued_at:string;expires_at:string|null;revoked:boolean}[]>(org,'profile_history',{id:person.id}),org+':person:'+person.id+':'+stamp);
 const self=config.me.id===person.id;
 const manager=can('members.manage'),reviewer=can('applications.review');
 const canChange=!self&&(manager||reviewer&&person.status==='pending');
 const approve=async(status:string)=>{setMessage('');setError('');try{await mutate('member_update',{id:person.id,status});setMessage(status==='active'?'Membership approved.':'Membership request rejected.');}catch(error){setError(errorText(error));}};
 return <>
   <PageHead label={personCode(person.id)} title={person.character} description={person.callsign||unitName(config,person.rank)} actions={<GoLink href={path('personnel')}>Back to roster</GoLink>}/>
   {message&&<Success>{message}</Success>}{error&&<Problem>{error}</Problem>}
   <div className="workspace-pair"><Panel title="Personnel file" label="CHARACTER RECORD">
    <div className="actions"><DutyTag state={person.status}/><DutyTag state={person.duty}/><Tag tone="warn">LEVEL {effectiveLevel(config,person)}</Tag></div>
    <dl className="details-grid"><dt>Department</dt><dd>{unitName(config,person.department)}</dd><dt>Rank</dt><dd>{unitName(config,person.rank)}</dd>
    <dt>Facility</dt><dd>{unitName(config,person.facility)}</dd><dt>Unit</dt><dd>{unitName(config,person.task_force)}</dd><dt>Joined</dt><dd><Time value={person.joined_at}/></dd></dl>
    <p className="info-copy">{person.biography||'No biography on file.'}</p>
    {person.status==='pending'&&canChange&&<div className="actions"><button className="button primary" onClick={()=>void approve('active')}>Approve membership</button><button className="button" onClick={()=>void approve('removed')}>Reject membership</button></div>}
    {!self&&person.status==='active'&&<div className="actions"><button className="button compact" onClick={()=>void mutate('mute',{id:person.id}).then(()=>setMessage('Messages from this character are muted.')).catch(e=>setError(errorText(e)))}>Mute messages</button><button className="button compact" onClick={()=>void mutate('unmute',{id:person.id}).then(()=>setMessage('Messages unmuted.')).catch(e=>setError(errorText(e)))}>Unmute</button></div>}
   </Panel><Panel title="Training & qualifications" label="SERVICE RECORD">
    {history.data?.length?<ul className="listing">{history.data.map(q=><li key={q.id}><span>{unitName(config,q.training)}</span><DutyTag state={q.revoked?'Revoked':'Issued'}/><Time value={q.expires_at}/></li>)}</ul>:<Empty>No visible qualifications.</Empty>}
    {!self&&can('training.manage')&&<details><summary>Issue or revoke a qualification</summary><ActionForm submit="Save qualification" notice="Qualification updated." onSave={d=>mutate('qualify',{id:person.id,training:value(d,'training'),expires_at:timeValue(d,'expiry'),remove:d.has('remove')})}>
     <UnitSelect config={config} kind="training" label="Training program" required/><label>Expiry<input type="datetime-local" name="expiry"/></label>
     <label className="check"><input type="checkbox" name="remove"/> Revoke qualification</label></ActionForm></details>}
    </Panel></div>
   {manager&&!self&&<Panel title="Personnel administration" label="ASSIGNMENTS & RANK" className="rule-panel">
    <ActionForm key={person.id} submit="Save personnel changes" notice="Personnel record updated." onSave={d=>mutate('member_update',{id:person.id,
      department:optional(d,'department'),division:optional(d,'division'),rank:optional(d,'rank'),facility:optional(d,'facility'),
      task_force:optional(d,'task_force'),status:value(d,'status'),reason:value(d,'reason'),
      ...(config.owner?{clearance:Number(value(d,'clearance')),temporary_clearance:value(d,'temporary')?Number(value(d,'temporary')):null,
       clearance_until:timeValue(d,'clearance_until'),override:d.has('override')}:{}),
    })}>
      <div className="fields"><UnitSelect config={config} kind="department" label="Department" initial={person.department}/>
       <UnitSelect config={config} kind="division" label="Division" initial={person.division}/>
       <UnitSelect config={config} kind="rank" label="Rank" initial={person.rank}/>
       <UnitSelect config={config} kind="facility" label="Facility" initial={person.facility}/>
       <UnitSelect config={config} kind="task-force" label="Task force" field="task_force" initial={person.task_force}/>
       <label>Membership status<select name="status" defaultValue={person.status}><option value="pending">Pending</option><option value="active">Active</option><option value="suspended">Suspended</option><option value="removed">Removed</option></select></label>
      </div>
      {config.owner&&<div className="fields"><label>Permanent clearance<ClearanceSelect rows={config.clearances} initial={person.clearance} flat/></label>
       <label>Temporary clearance<select name="temporary" defaultValue={person.temporary_clearance??''}><option value="">None</option>{config.clearances.map(c=><option key={c.level} value={c.level}>Level {c.level} · {c.label}</option>)}</select></label>
       <label>Clearance expiry<input type="datetime-local" name="clearance_until" defaultValue={dateField(person.clearance_until)}/></label>
       <label className="check"><input type="checkbox" name="override"/> Override a missing rank qualification</label></div>}
      <label>Reason<input name="reason" maxLength={500} placeholder="Optional unless overriding a requirement"/></label>
    </ActionForm></Panel>}
   {config.owner&&!self&&person.status==='active'&&<div className="workspace-pair rule-panel">
    <Panel title="Delegate a role" label="ADMINISTRATIVE PERMISSIONS">
     <ActionForm submit="Update role assignment" notice="Role assignment updated." onSave={d=>mutate('role_assign',{id:person.id,role:value(d,'role'),scope:optional(d,'scope'),remove:d.has('remove')})}>
      <label>Role<select name="role" required><option value="">Select role</option>{config.roleCatalog.map(role=><option value={role.id} key={role.id}>{role.name}</option>)}</select></label>
      <label>Scope<select name="scope"><option value="">Entire organization</option>{config.units.filter(r=>['department','facility'].includes(r.kind)).map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>
      <label className="check"><input type="checkbox" name="remove"/> Revoke this role assignment</label>
     </ActionForm>
    </Panel>
    <Panel title="Transfer ownership" label="OWNER RECOVERY"><p>Transfers organization-wide authority to this active permanent member.</p><ActionForm submit="Transfer ownership" onSave={async d=>{await mutate('transfer',{id:person.id,confirm:value(d,'confirm'),reason:value(d,'reason')});}}>
     <label>Enter {config.org.code} to confirm<input name="confirm" required/></label><label>Reason<input name="reason" maxLength={500}/></label></ActionForm></Panel>
   </div>}
 </>;
}

export function PersonnelPage({id}:{id?:string}){
 const {org,stamp,path,config}=useOps();
 const [typed,setTyped]=useState(''),[q,setQ]=useState(''),[cursors,setCursors]=useState<string[]>([]);
 const after=cursors.at(-1);
 const state=useQuery(()=>query<Personnel[]>(org,'roster',{id,after,q,limit:26}),[org,stamp,id,after,q].join(':'));
 if(id)return state.data?.[0]?<PersonDetail person={state.data[0]}/>:state.error?<Problem>{state.error}</Problem>:state.data?<Empty>No personnel record is visible.</Empty>:<Loading/>;
 const roster=state.data?.slice(0,25)||[];
 return <><PageHead label="PERSONNEL ADMINISTRATION" title="Personnel directory" description="Review fictional identities, duty status, ranks, and assignments." actions={<GoLink href={path('profile')}><UserRound size={16}/> My profile</GoLink>}/>
 <Panel>
  <form className="filters" onSubmit={e=>{e.preventDefault();setQ(typed);setCursors([]);}}><label>Find personnel<input type="search" value={typed} onChange={e=>setTyped(e.target.value)} placeholder="Character name or callsign"/></label><button className="button">Search roster</button></form>
  {state.loading&&<Loading/>}{state.error&&<Problem>{state.error}</Problem>}
  {state.data&&roster.length===0&&<Empty>No visible personnel match the query.</Empty>}
  {roster.length>0&&<div className="table-wrap"><table><thead><tr><th>Personnel</th><th>Department / Rank</th><th>Access</th><th>Status</th></tr></thead><tbody>
   {roster.map(p=><tr key={p.id}><td><a href={path('personnel/'+p.id)}>{p.character}</a><small>{personCode(p.id)}</small></td>
    <td>{unitName(config,p.department)}<small>{unitName(config,p.rank)}</small></td><td><Tag tone="warn">LEVEL {effectiveLevel(config,p)}</Tag></td>
    <td><DutyTag state={p.status==='active'?p.duty:p.status}/></td></tr>)}</tbody></table></div>}
  <Pager count={roster.length} onPrevious={after?()=>setCursors(cursors.slice(0,-1)):undefined} onNext={state.data&&state.data.length>25?()=>setCursors([...cursors,roster.at(-1)!.id]):undefined}/>
 </Panel></>;
}

const unitDescription:Record<string,string>={facility:'Manage the fictional facilities, wings, and zones your organization operates.',
 department:'Inspect your organization’s departments, divisions, and rank hierarchy.',rank:'Manage organization-wide and department-specific ranks.',
 division:'Assign divisions within departments.',zone:'Configure individual areas on a facility floor plan.','task-force':'Manage fictional units, readiness, and deployment records.',
 channel:'Organization communications channels have independent access rules.',training:'Define training programs and award qualifications from personnel files.'};
function UnitForm({kind,unit,parent,onDone}:{kind:string;unit?:Unit;parent?:string;onDone:(id:string)=>void}){
 const {config,mutate}=useOps();
 const details=unit?.details||{};
 return <ActionForm submit={unit?'Save '+kind.replaceAll('-',' '):'Create '+kind.replaceAll('-',' ')} onSave={async d=>{
  const result=await mutate<{id:string}>('unit_save',{id:unit?.id,kind,name:value(d,'name'),code:value(d,'code'),summary:value(d,'summary'),state:value(d,'state')||'Operational',clearance:Number(value(d,'clearance')||0),
   parent:optional(d,'parent'),position:Number(value(d,'position')||0),details:{type:value(d,'type'),location:value(d,'location'),visibility:value(d,'visibility'),
    slow:Number(value(d,'slow')||0),x:Number(value(d,'x')||.15),y:Number(value(d,'y')||.18),w:Number(value(d,'w')||.36),h:Number(value(d,'h')||.3),
    required_training:optional(d,'required_training')}});
  onDone(result.id);
 }}>
  <div className="fields"><label>Name<input name="name" minLength={1} maxLength={100} required defaultValue={unit?.name}/></label><label>Designation<input name="code" maxLength={36} defaultValue={unit?.code}/></label></div>
  <label>Description<textarea name="summary" rows={3} maxLength={1500} defaultValue={unit?.summary}/></label>
  <div className="fields"><ClearanceSelect rows={config.clearances} initial={unit?.clearance}/>
   {['facility','zone'].includes(kind)&&<label>Operational status<select name="state" defaultValue={unit?.state||'Operational'}>{facilityStates.map(s=><option key={s}>{s}</option>)}</select></label>}
   {kind==='task-force'&&<label>Readiness<select name="state" defaultValue={unit?.state||'Ready'}><option>Ready</option><option>In training</option><option>Deployed</option><option>On standby</option><option>Unavailable</option></select></label>}
   {kind==='facility'&&<><label>Facility type<input name="type" defaultValue={String(details.type||'')}/></label><label>Fictional location<input name="location" defaultValue={String(details.location||'')}/></label></>}
   {kind==='zone'&&<UnitSelect config={config} kind="facility" field="parent" label="Facility" initial={unit?.parent||parent} required/>}
   {['division','rank'].includes(kind)&&<UnitSelect config={config} kind="department" field="parent" label="Parent department" initial={unit?.parent||parent}/>}
   {kind==='rank'&&<><label>Rank order<input name="position" type="number" defaultValue={unit?.position||0}/></label><UnitSelect config={config} kind="training" field="required_training" label="Required training" initial={String(details.required_training||'')}/></>}
   {kind==='channel'&&<><label>Visibility<select name="visibility" defaultValue={String(details.visibility||'open')}><option value="open">All eligible members</option><option value="private">Named members</option></select></label>
   <label>Slow mode (seconds)<input name="slow" type="number" min="0" max="90" defaultValue={Number(details.slow||0)}/></label></>}
  </div>
  {kind==='zone'&&<div className="fields">{[['x','Horizontal start',.15],['y','Vertical start',.18],['w','Width',.36],['h','Height',.3]].map(([key,label,fallback])=><label key={key}>{label} (0–1)<input name={String(key)} type="number" min="0" max="1" step=".01" defaultValue={Number(details[String(key)]??fallback)}/></label>)}</div>}
 </ActionForm>;
}

export function UnitsPage({kind,id,parent}:{kind:string;id?:string;parent?:string}){
 const {config,can,path,mutate}=useOps();
 const [editing,setEditing]=useState(false),[error,setError]=useState(''),[zone,setZone]=useState<Unit|null>(null);
 const rows=config.units.filter(u=>u.kind===kind),item=rows.find(r=>r.id===id);
 const editable=can(kindPermissions[kind]||kindPermissions.facility);
 if(id==='new')return <><PageHead label="ORGANIZATION STRUCTURE" title={'Create '+kind.replaceAll('-',' ')} description={unitDescription[kind]}/><Panel title="Configuration"><UnitForm kind={kind} parent={parent} onDone={id=>{location.hash=kind==='zone'&&parent?path('facility/'+parent):path(kind+'/'+id);}}/></Panel></>;
 if(id&&!item)return <Empty>This item is unavailable.</Empty>;
 if(item){
   const display=item.kind==='facility'?config.units.filter(n=>n.kind==='zone'&&n.parent===item.id):config.units.filter(n=>n.parent===item.id);
   return <><PageHead label={item.code||kindTitles[kind]} title={item.name} description={item.summary} actions={<>
    {editable&&<button className="button primary" onClick={()=>setEditing(!editing)}>{editing?'Close editor':'Edit '+kind.replaceAll('-',' ')}</button>}
    <GoLink href={path(kind)}>Back to {kindTitles[kind]?.toLowerCase()}</GoLink></>}/>
    {error&&<Problem>{error}</Problem>}
    {editing?<Panel title="Edit configuration"><UnitForm key={item.id} kind={kind} unit={item} onDone={()=>setEditing(false)}/></Panel>:
     <Panel title={kind==='facility'?'Facility diagram':'Unit status'} label="OPERATIONAL PROFILE" action={<DutyTag state={item.state}/>}>
       <p className="info-copy">{item.details.location||item.details.type||'Organization-defined roleplay unit'} · {clearName(config,item.clearance)}</p>
       {kind==='facility'&&<><FacilityPlan rows={display} select={setZone}/><div className="actions">{display.map(r=><button type="button" className="button compact" key={r.id} onClick={()=>setZone(r)}>{r.name} · {r.state}</button>)}
        {editable&&<GoLink href={path('zone/new?parent='+item.id)}>Add zone</GoLink>}</div></>}
       {kind==='task-force'&&<GoLink href={path('operation')}>View operations</GoLink>}
       {kind==='training'&&<GoLink href={path('personnel')}>Award through personnel records</GoLink>}
       {kind==='channel'&&<GoLink href={path('communications/'+item.id)}>Open channel</GoLink>}
     </Panel>}
    {zone&&<Panel title={zone.name} action={<button className="button" onClick={()=>setZone(null)}>Close zone</button>}>
     <p>{zone.summary||zone.state}</p>{editable&&<UnitForm key={zone.id} kind="zone" unit={config.units.find(u=>u.id===zone.id)||zone} onDone={()=>setZone(null)}/>}</Panel>}
    {kind==='department'&&<Panel title="Department structure" action={editable&&<div className="actions"><a className="button compact" href={path('division/new?parent='+item.id)}>Add division</a><a className="button compact" href={path('rank/new?parent='+item.id)}>Add rank</a></div>}>
     <div className="tree">{display.sort((a,b)=>a.position-b.position).map(r=><a href={path(r.kind+'/'+r.id)} key={r.id}><Tag>{r.kind}</Tag> {r.name}</a>)}</div>{!display.length&&<Empty>No divisions or ranks assigned.</Empty>}</Panel>}
    {editable&&<div className="actions rule-panel"><button className="button" onClick={()=>{if(confirm('Archive this item?'))void mutate('unit_archive',{id:item.id}).then(()=>{location.hash=path(kind);}).catch(e=>setError(errorText(e)));}}>Archive {kind.replaceAll('-',' ')}</button></div>}
   </>;
 }
 return <><PageHead label="ORGANIZATION STRUCTURE" title={kindTitles[kind]} description={unitDescription[kind]}
 actions={<>{kind==='department'&&<><a className="button" href={path('rank')}>Ranks</a><a className="button" href={path('division')}>Divisions</a></>}{editable&&<GoLink primary href={path(kind+'/new')}><Plus size={16}/> Create {kind.replaceAll('-',' ')}</GoLink>}</>}/>
 <div className="unit-grid">{rows.map(row=><a className="panel unit-card" key={row.id} href={path(kind+'/'+row.id)}><p className="eyebrow">{row.code||kind.toUpperCase()}</p><h2>{row.name}</h2><p>{row.summary||String(row.details.type||'Organization-defined record')}</p><DutyTag state={row.state}/></a>)}</div>
 {!rows.length&&<Empty>No {kindTitles[kind]?.toLowerCase()} are visible.</Empty>}</>;
}

function RoleEditor({role,close}:{role?:Role;close:()=>void}){
 const {mutate}=useOps();
 const [preview,setPreview]=useState<string[]>(role?.permissions||[]);
 return <ActionForm submit="Save role" onSave={async d=>{await mutate('role_save',{id:role?.id,name:value(d,'name'),permissions:d.getAll('grants')});close();}}>
  <label>Role name<input name="name" defaultValue={role?.name} required maxLength={80}/></label>
  <div className="permission-grid">{permissions.map(perm=><label className="check" key={perm}><input name="grants" type="checkbox" value={perm} checked={preview.includes(perm)} onChange={e=>setPreview(e.target.checked?[...preview,perm]:preview.filter(p=>p!==perm))}/>{perm.replaceAll('.',' · ')}</label>)}</div>
  <details><summary>Permission preview</summary><p>{preview.length?preview.join(', '):'No administrative permissions selected.'} A role may be assigned to an organization, department, or facility. Clearance requirements still apply.</p></details>
 </ActionForm>;
}
function ClearanceEditor({item,onClose}:{item?:Clearance;onClose:()=>void}){
 const {mutate}=useOps();
 return <ActionForm submit="Save clearance" onSave={async d=>{await mutate('clearance_save',{level:Number(value(d,'level')),position:Number(value(d,'position')),label:value(d,'label'),color:value(d,'color')});onClose();}}>
  <div className="fields"><label>Level code<input name="level" type="number" min="0" max="1000" readOnly={Boolean(item)} defaultValue={item?.level} required/></label>
  <label>Authority order<input name="position" type="number" defaultValue={item?.position} required/></label>
  <label>Label<input name="label" defaultValue={item?.label} maxLength={64} required/></label><label>Color<input name="color" type="color" defaultValue={item?.color||'#9c6e60'}/></label></div>
 </ActionForm>;
}
function InvitationSettings(){
 const {org,stamp,mutate}=useOps(),[code,setCode]=useState(''),[error,setError]=useState(''),[copied,setCopied]=useState('');
 const state=useQuery(()=>query<Invite[]>(org,'invites'),org+':invites:'+stamp);
 const join=location.origin+location.pathname+'#/join?code='+encodeURIComponent(code);
 const copy=async(value:string)=>{try{await navigator.clipboard.writeText(value);setCopied('Copied.');}catch{setCopied('Select and copy the code manually.');}};
 return <Panel title="Group access codes" label="INVITATIONS">
  <ActionForm submit="Generate code" onSave={async d=>{const result=await mutate<{code:string}>('invite_create',{label:value(d,'label'),max_uses:value(d,'limit')?Number(value(d,'limit')):null,expires_at:timeValue(d,'expiry'),guest_hours:value(d,'guest')?Number(value(d,'guest')):null});setCopied('');setCode(result.code);}}>
   <div className="fields"><label>Invitation label<input name="label" maxLength={80} placeholder="Group access"/></label>
    <label>Maximum uses<input name="limit" type="number" min="1" placeholder="Reusable if blank"/></label>
    <label>Expiration<input name="expiry" type="datetime-local"/></label><label>Guest hours<input name="guest" type="number" min="1" max="720" placeholder="Permanent if blank"/></label></div>
  </ActionForm>
  {code&&<div className="invite-success"><p>Save this code now. It is shown once.</p><output data-invite-code>{code}</output><div className="actions"><button className="button" onClick={()=>void copy(code)}><Copy size={15}/> Copy code</button><button className="button" onClick={()=>void copy(join)}>Copy invitation link</button><a href={join}>Open invitation</a></div>{copied&&<Success>{copied}</Success>}</div>}
  {(state.error||error)&&<Problem>{state.error||error}</Problem>}
  {state.data?.length?<div className="table-wrap"><table><thead><tr><th>Invitation</th><th>Uses</th><th>Expiry</th><th>Status</th></tr></thead><tbody>{state.data.map(item=><tr key={item.id}><td>{item.label}</td><td>{item.uses} / {item.max_uses??'∞'}</td><td><Time value={item.expires_at}/></td><td>{item.revoked?<Tag>Revoked</Tag>:<button className="button compact" onClick={()=>{if(confirm('Revoke this invitation code?'))void mutate('invite_revoke',{id:item.id}).catch(e=>setError(errorText(e)));}}>Revoke</button>}</td></tr>)}</tbody></table></div>:<Empty>No generated invitations.</Empty>}
 </Panel>;
}

export function Settings(){
 const {config,can,path,mutate}=useOps();
 const [role,setRole]=useState<Role|'new'|null>(null),[clearance,setClearance]=useState<Clearance|'new'|null>(null),[problem,setProblem]=useState('');
 const settings=config.org;
 function exportConfig(){
  const safe={version:1,name:settings.name,code:settings.code,description:settings.description,rules:settings.rules,accent:settings.accent,
   template:settings.template,clearances:config.clearances,roles:config.roleCatalog.map(({name,permissions})=>({name,permissions})),
   units:config.units.filter(unit=>['department','rank','division','facility','zone','task-force','training'].includes(unit.kind)).map(row=>({kind:row.kind,name:row.name,code:row.code,state:row.state,clearance:row.clearance}))};
  const url=URL.createObjectURL(new Blob([JSON.stringify(safe,null,2)],{type:'application/json'}));const link=document.createElement('a');link.href=url;link.download='scipnet-configuration.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 }
 if(!config.owner&&!can('invitations.manage'))return <Problem>Administration is unavailable for this role.</Problem>;
 return <><PageHead label="ORGANIZATION ADMINISTRATION" title="Organization settings" description="Configure member access, organizational structure, and roleplay defaults."
 actions={config.owner&&<button className="button" onClick={exportConfig}>Export configuration</button>}/>
 {problem&&<Problem>{problem}</Problem>}
 {can('invitations.manage')&&<InvitationSettings/>}
 {config.owner&&<>
  <Panel title="Organization identity" label="DIRECTORY SETTINGS" className="rule-panel">
   <ActionForm submit="Save organization settings" notice="Organization settings saved." onSave={d=>mutate('org_update',{name:value(d,'name'),code:value(d,'code'),description:value(d,'description'),rules:value(d,'rules'),visibility:value(d,'visibility'),approval:d.has('approval'),accent:value(d,'accent'),default_clearance:Number(value(d,'default_clearance')),default_department:optional(d,'default_department'),default_rank:optional(d,'default_rank')})}>
    <div className="fields"><label>Organization name<input name="name" defaultValue={settings.name} required minLength={2} maxLength={80}/></label><label>Abbreviation<input name="code" defaultValue={settings.code} required maxLength={12}/></label>
    <label>Accent color<input name="accent" type="color" defaultValue={settings.accent}/></label>
    <label>Visibility<select name="visibility" defaultValue={settings.visibility}><option value="private">Private</option><option value="public">Public listing</option></select></label></div>
    <label>Description<textarea name="description" defaultValue={settings.description} maxLength={1000} rows={2}/></label>
    <label>Rules<textarea name="rules" defaultValue={settings.rules} maxLength={4000} rows={3}/></label>
    <div className="fields"><label>Default clearance<ClearanceSelect rows={config.clearances} initial={settings.default_clearance} name="default_clearance" flat/></label>
    <UnitSelect config={config} kind="department" field="default_department" label="Default department" initial={settings.default_department}/>
    <UnitSelect config={config} kind="rank" field="default_rank" label="Default rank" initial={settings.default_rank}/></div>
    <label className="check"><input type="checkbox" name="approval" defaultChecked={settings.approval}/> Require approval when using an access code</label>
   </ActionForm>
  </Panel>
  <div className="workspace-pair rule-panel">
   <Panel title="Administrative roles" action={<button className="button compact" onClick={()=>setRole('new')}><Plus size={15}/> Add role</button>}>
    {role&&<RoleEditor key={role==='new'?'new':role.id} role={role==='new'?undefined:role} close={()=>setRole(null)}/>}
    <ul className="listing">{config.roleCatalog.map(r=><li key={r.id}><span>{r.name}<small>{r.permissions.length} permissions</small></span><button className="button compact" onClick={()=>setRole(r)}>Edit role</button>
     <button className="button compact" onClick={()=>{if(confirm('Remove this role and its assignments?'))void mutate('role_delete',{id:r.id}).catch(e=>setProblem(errorText(e)));}}>Remove</button></li>)}</ul>
   </Panel>
   <Panel title="Clearance hierarchy" action={<button className="button compact" onClick={()=>setClearance('new')}><BadgePlus size={15}/> Add level</button>}>
    {clearance&&<ClearanceEditor key={clearance==='new'?'new':clearance.level} item={clearance==='new'?undefined:clearance} onClose={()=>setClearance(null)}/>}
    <ul className="listing">{config.clearances.map(row=><li key={row.level}><span><Tag>LEVEL {row.level}</Tag> {row.label}<small>Order {row.position}</small></span><button className="button compact" onClick={()=>setClearance(row)}>Edit level</button>
     {row.level!==0&&row.level!==settings.default_clearance&&<button className="button compact" onClick={()=>{if(confirm('Remove this unused clearance level?'))void mutate('clearance_delete',{level:row.level}).catch(e=>setProblem(errorText(e)));}}>Remove</button>}</li>)}</ul>
   </Panel>
  </div>
  <div className="actions"><GoLink href={path('personnel')}><DoorOpen size={16}/> Assign roles in Personnel</GoLink><GoLink href={path('audit')}><ShieldCheck size={16}/> Review audit log</GoLink></div>
  <details className="rule-panel"><summary>Recover the owner’s document access</summary>
   <p className="info-copy">Remove an explicit denial against your own account for a known record. Other clearance and compartment requirements still apply, and this action is recorded.</p>
   <ActionForm submit="Remove my explicit denial" notice="Recovery operation recorded." onSave={d=>mutate('record_recover',{id:value(d,'record'),reason:value(d,'reason')})}>
    <label>Record ID<input name="record" required minLength={36} maxLength={36}/></label>
    <label>Reason<input name="reason" required maxLength={500}/></label>
   </ActionForm>
  </details>
 </>}</>;
}
