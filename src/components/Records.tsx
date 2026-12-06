import {useEffect,useRef,useState,type ReactNode} from 'react';
import {ArrowDownToLine,BookOpen,FileText,Flag,History,LockKeyhole,Plus} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {query} from '../lib/backend';
import type {Clearance,Config,Personnel,RecordDetail,RecordRow,Section,Unit} from '../lib/types';
import {archives,dateField,docTemplates,errorText,kindPermissions,kindTitles,navigate,optional,stateMap,timeValue,useQuery,value} from '../lib/ui';
import {ActionForm,DutyTag,Empty,GoLink,Loading,PageHead,Pager,Panel,Problem,Success,Tag,Time} from './Common';
import {useOps} from './Context';
import {clearName,unitName} from './Dashboard';

export function Markdown({children}:{children:string}){
 return <div className="markdown"><ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml disallowedElements={['img']} components={{
  a:({href,children})=><a href={href} rel="noopener noreferrer" referrerPolicy="no-referrer">{children}</a>,
 }}>{children}</ReactMarkdown></div>;
}
export function ClearanceSelect({rows,initial=0,name='clearance',flat=false}:{rows:Clearance[];initial?:number;name?:string;flat?:boolean}){
 const select=<select name={name} defaultValue={initial}>{rows.map(c=><option key={c.level} value={c.level}>Level {c.level} · {c.label}</option>)}</select>;
 return flat?select:<label>Required clearance{select}</label>;
}
export function UnitSelect({config,kind,label,initial,field,required=false}:{config:Config;kind:string;label:string;initial?:string|null;field?:string;required?:boolean}){
 return <label>{label}<select name={field||kind} aria-label={label} defaultValue={initial||''} required={required}><option value="">{required?'Select '+label.toLowerCase():'None'}</option>
 {config.units.filter(row=>row.kind===kind).map(row=><option key={row.id} value={row.id}>{row.name}</option>)}</select></label>;
}
function titleFor(kind:string){return (kindTitles[kind]||kind).replace(/ies$/,'y').replace(/s$/,'').toLowerCase();}
function descriptor(kind:string){
 return ({document:'Write, review, and publish fictional Foundation records.',anomaly:'Manage original anomalies and private adaptations of credited records.',
 incident:'Declare, monitor, and resolve fictional containment incidents.',event:'Schedule collaborative story sessions and track attendance.',
 operation:'Coordinate fictional unit assignments and operation records.',application:'Submit or review an organization roleplay request.',
 proposal:'Review proposals, cast votes, and record outcomes.',directive:'Publish authorized executive directives.',
 announcement:'Read updates visible to your personnel profile.'} as Record<string,string>)[kind]||'Organization record archive.';
}
function MarkupEditor({body,onChange}:{body:string;onChange:(text:string)=>void}){
 const ref=useRef<HTMLTextAreaElement>(null),[preview,setPreview]=useState(false);
 function format(before:string,after=''){
  const field=ref.current;if(!field)return;
  const {selectionStart:start,selectionEnd:end}=field;
  onChange(body.slice(0,start)+before+body.slice(start,end)+after+body.slice(end));
  requestAnimationFrame(()=>{field.focus();field.setSelectionRange(start+before.length,end+before.length);});
 }
 return <div className="editor"><div className="actions markup-tools" aria-label="Text formatting"><button type="button" onClick={()=>format('## ')}>Heading</button>
  <button type="button" onClick={()=>format('**','**')}>Bold</button><button type="button" onClick={()=>format('- ')}>List</button>
  <button type="button" onClick={()=>format('[','](https://)')}>Link</button><button type="button" onClick={()=>format('\n| Field | Value |\n| --- | --- |\n|  |  |\n')}>Table</button>
  <button type="button" onClick={()=>format('[^1]','\n\n[^1]: Reference')}>Footnote</button><button type="button" onClick={()=>format('███')}>Redaction mark</button>
  <button type="button" aria-pressed={preview} onClick={()=>setPreview(!preview)}>Preview</button></div>
  {preview?<Markdown>{body||'The document is empty.'}</Markdown>:<label>Record text<textarea ref={ref} name="body" value={body} onChange={e=>onChange(e.target.value)} rows={11} maxLength={60000} placeholder="Write the record. Use classified sections to restrict sensitive content."/></label>}
 </div>;
}
type ImportRow={id:string;title:string;authors:string[];source:string;excerpt:string;classification:string;license:string};
function ArchiveImport({onPick}:{onPick:(row:ImportRow)=>void}){
 const [opened,setOpened]=useState(false),[phrase,setPhrase]=useState('');
 const entries=useQuery(async()=>{
    if(!opened)return [];
    const response=await fetch(import.meta.env.BASE_URL+'archives-index.json');
    if(!response.ok)throw new Error('The bundled Archives index is unavailable.');
    return await response.json() as ImportRow[];
  },String(opened));
 return <details open={opened} onToggle={e=>setOpened(e.currentTarget.open)}><summary>Import from SCiPNET Archives</summary>
   <p className="fine">Copies an attributed designation, classification, and excerpt into a private draft. <a href={archives}>Browse full public dossiers</a></p>
   <label>Find an Archives record<input type="search" value={phrase} onChange={e=>setPhrase(e.target.value)} placeholder="SCP-087 or The Stairwell"/></label>
   {entries.error&&<Problem>{entries.error}</Problem>}<ul className="listing import-list">{entries.data?.filter(row=>(row.id+' '+row.title).toLowerCase().includes(phrase.toLowerCase())).slice(0,10).map(row=>
    <li key={row.id}><span><b>{row.id}</b> {row.title}</span><button className="button compact" type="button" onClick={()=>onPick(row)}>Use record</button></li>)}</ul>
  </details>;
}
export function RecordEditor({kind,record,onDone}:{kind:string;record?:RecordDetail;onDone?:(id:string)=>void}){
 const {config,mutate,path,can}=useOps();
 const [body,setBody]=useState(record?.body||''),[imported,setImported]=useState<ImportRow|null>(null);
 const [title,setTitle]=useState(record?.title||''),[identifier,setIdentifier]=useState(record?.identifier||'');
 const [objectClass,setObjectClass]=useState(String(record?.details.object_class||''));
 const [version,setVersion]=useState(record?.version||0);
 const [autosave,setAutosave]=useState(false),[saveNotice,setSaveNotice]=useState('');
 const editingState=record?.state, autosaveAllowed=kind==='document'&&editingState==='Draft'&&record?.mine;
 const baseline=useRef(body),inFlight=useRef(false);
 useEffect(()=>{
  if(!autosave||!autosaveAllowed||!record||body===baseline.current)return;
  const timer=setTimeout(async()=>{
   if(inFlight.current)return;inFlight.current=true;
   try{
    const result=await mutate<{version:number}>('record_save',{id:record.id,version,body});
    baseline.current=body;setVersion(result.version);setSaveNotice('Draft autosaved.');
   }catch(error){setAutosave(false);setSaveNotice(errorText(error));}finally{inFlight.current=false;}
  },1500);
  return ()=>clearTimeout(timer);
 },[autosave,autosaveAllowed,body,record,version,mutate]);
 return <Panel title={record?'Edit '+record.title:'New '+titleFor(kind)} label="RECORD AUTHORING">
  <ActionForm submit={record?'Save revision':kind==='incident'?'Declare incident':'Create '+titleFor(kind)} onSave={async data=>{
    if(inFlight.current)throw new Error('Wait for the draft autosave to finish.');
    const details={...(record?.details||{}),...(imported?{source:imported.source,license:'CC BY-SA 3.0',author_credit:imported.authors.join(', ')}:{}),
      object_class:objectClass,containment:value(data,'containment'),risk:value(data,'risk'),disruption:value(data,'disruption'),
      severity:value(data,'severity'),type:value(data,'type'),phase:value(data,'phase'),threshold:Number(value(data,'threshold')||51),
      require_facility:data.has('require_facility')};
    const result=await mutate<{id:string;version:number}>('record_save',{
      kind,id:record?.id,version:record?version:undefined,title,identifier,body,state:value(data,'state'),
      template:value(data,'template')||'Custom document',clearance:Number(value(data,'clearance')||0),
      department:optional(data,'department'),division:optional(data,'division'),rank:optional(data,'rank'),facility:optional(data,'facility'),
      task_force:optional(data,'task_force'),role:optional(data,'role'),starts_at:timeValue(data,'starts_at'),ends_at:timeValue(data,'ends_at'),
      facility_state:optional(data,'facility_state')||undefined,details,
    });
    baseline.current=body;setVersion(result.version);
    if(onDone)onDone(result.id);else navigate(path(kind+'/'+result.id).slice(1));
  }} after={<a className="button" href={path(record?kind+'/'+record.id:kind)}>Cancel</a>}>
   {kind==='anomaly'&&!record&&<ArchiveImport onPick={row=>{setImported(row);setTitle(row.title);setIdentifier(row.id);setObjectClass(row.classification);setBody('## Description\n\n'+row.excerpt+'\n\nExcerpt from the SCP Wiki. Adapted for this organization.');}}/>}
   <div className="fields"><label>Title<input name="title" value={title} onChange={e=>setTitle(e.target.value)} maxLength={140} required/></label>
    <label>Record identifier<input name="identifier" value={identifier} onChange={e=>setIdentifier(e.target.value)} maxLength={36} placeholder={kind==='anomaly'?'SCP-####':'Optional'}/></label></div>
   <div className="fields"><label>{kind==='document'?'Workflow state':'State'}<select name="state" defaultValue={record?.state||stateMap[kind]?.[0]}>
     {(stateMap[kind]||['Published']).filter(s=>kind!=='document'||can('record.publish')||['Draft','Under review',record?.state].includes(s)).map(s=><option key={s}>{s}</option>)}
   </select></label>{kind==='document'?<label>Template<select defaultValue={record?.template||'Custom document'} name="template">{docTemplates.map(s=><option key={s}>{s}</option>)}</select></label>
   :kind==='incident'?<label>Severity<select name="severity" defaultValue={String(record?.details.severity||'Routine')}><option>Routine</option><option>Elevated</option><option>Critical</option></select></label>
   :kind==='event'?<label>Scenario type<select name="type" defaultValue={String(record?.details.type||'Custom')}><option>Custom</option><option>Containment exercise</option><option>Research session</option><option>Training</option><option>Inspection</option><option>Executive meeting</option></select></label>
   :kind==='proposal'?<label>Approval threshold (%)<input name="threshold" type="number" min="1" max="100" defaultValue={Number(record?.details.threshold||51)}/></label>:null}</div>
   {kind==='anomaly'&&<div className="fields"><label>Object class<input name="object_class" value={objectClass} onChange={e=>setObjectClass(e.target.value)} maxLength={60}/></label><label>Containment class<input name="containment" defaultValue={String(record?.details.containment||'')} maxLength={60}/></label><label>Disruption class<input name="disruption" defaultValue={String(record?.details.disruption||'')} maxLength={60}/></label><label>Risk class<input name="risk" defaultValue={String(record?.details.risk||'')} maxLength={60}/></label></div>}
   {['event','operation'].includes(kind)&&<div className="fields"><label>Start time<input type="datetime-local" name="starts_at" defaultValue={dateField(record?.starts_at)}/></label>
    <label>End time<input type="datetime-local" name="ends_at" defaultValue={dateField(record?.ends_at)}/></label><label>Phase<input name="phase" defaultValue={String(record?.details.phase||'')} maxLength={80}/></label></div>}
   {kind!=='application'&&<><div className="fields"><ClearanceSelect rows={config.clearances} initial={record?.clearance}/><UnitSelect config={config} kind="facility" label="Assigned facility" initial={record?.facility}/>
      {kind==='operation'&&<UnitSelect config={config} kind="task-force" field="task_force" label="Assigned task force" initial={record?.task_force}/>}</div>
     <details><summary>Compartmentalized access</summary>
      <div className="fields"><UnitSelect config={config} kind="department" label="Department restriction" initial={record?.department}/><UnitSelect config={config} kind="division" label="Division restriction" initial={record?.division}/>
       <UnitSelect config={config} kind="rank" label="Rank restriction" initial={record?.rank}/>
       {kind!=='operation'&&<UnitSelect config={config} kind="task-force" field="task_force" label="Task force restriction" initial={record?.task_force}/>}
       <label>Required role<select name="role" defaultValue={record?.role||''}><option value="">None</option>{config.roleCatalog.map(role=><option key={role.id} value={role.id}>{role.name}</option>)}</select></label>
       <label className="check"><input type="checkbox" name="require_facility" defaultChecked={Boolean(record?.details.require_facility)}/> Require assignment to the selected facility</label></div>
     </details></>}
   {kind==='incident'&&can('facilities.manage')&&<label>Set assigned facility status<select name="facility_state"><option value="">Keep current status</option><option>Lockdown</option><option>Restricted</option><option>Evacuated</option><option>Operational</option></select></label>}
   <MarkupEditor body={body} onChange={setBody}/>
   {autosaveAllowed&&<label className="check"><input type="checkbox" checked={autosave} onChange={e=>setAutosave(e.target.checked)}/> Autosave draft text</label>}
   {saveNotice&&<p className="fine" role="status">{saveNotice}</p>}
  </ActionForm>
 </Panel>;
}

function SectionForm({record,part,close}:{record:RecordDetail;part?:Section;close:()=>void}){
 const {config,mutate}=useOps();
 return <ActionForm submit={part?'Save classified section':'Add classified section'} onSave={async d=>{
   await mutate('section_save',{id:record.id,section:part?.id,title:value(d,'title'),body:String(d.get('body')||''),
     position:Number(value(d,'position')||0),clearance:Number(value(d,'clearance')),department:optional(d,'department'),role:optional(d,'role')});close();
 }}>
  <div className="fields"><label>Section heading<input name="title" required maxLength={120} defaultValue={part?.heading}/></label>
  <ClearanceSelect rows={config.clearances} initial={part?.clearance??record.clearance}/><UnitSelect config={config} kind="department" label="Section department" initial={part?.department}/>
  <label>Section role<select name="role" defaultValue={part?.role||''}><option value="">None</option>{config.roleCatalog.map(role=><option key={role.id} value={role.id}>{role.name}</option>)}</select></label>
  <label>Section order<input name="position" type="number" defaultValue={part?.position??0}/></label></div>
  <label>Section text<textarea name="body" rows={5} maxLength={40000} defaultValue={part?.body} required/></label>
 </ActionForm>;
}
async function base64(file:File){
 const data=new Uint8Array(await file.arrayBuffer());let text='';
 for(let i=0;i<data.length;i+=8192)text+=String.fromCharCode(...data.subarray(i,i+8192));
 return btoa(text);
}
function Attachments({record,editable}:{record:RecordDetail;editable:boolean}){
 const {org,mutate}=useOps();
 const [error,setError]=useState('');
 async function get(id:string){
  try{
    const result=await query<{file_name:string;mime:string;data:string}>(org,'attachment',{id});
    const body=Uint8Array.from(atob(result.data),char=>char.charCodeAt(0));
    const url=URL.createObjectURL(new Blob([body],{type:result.mime}));const a=document.createElement('a');a.href=url;a.download=result.file_name;a.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }catch(e){setError(errorText(e));}
 }
 return <Panel title="Attachments">
   {error&&<Problem>{error}</Problem>}{record.attachments.length?<ul className="listing">{record.attachments.map(f=><li key={f.id}><span>{f.file_name}</span><button className="button compact" onClick={()=>void get(f.id)}><ArrowDownToLine size={15}/> Download</button>
   {editable&&<button className="button compact" onClick={()=>{if(confirm('Remove this attachment?'))void mutate('attachment_remove',{id:record.id,file:f.id}).catch(e=>setError(errorText(e)));}}>Remove</button>}</li>)}</ul>:<Empty>No attachments available.</Empty>}
   {editable&&<details><summary>Attach a private file</summary><ActionForm submit="Upload attachment" notice="Attachment saved." onSave={async d=>{
     const file=d.get('file');if(!(file instanceof File)||file.size<1||file.size>1048576)throw new Error('Select a file up to 1 MiB.');
     await mutate('attachment_save',{id:record.id,section:optional(d,'section'),file_name:file.name,mime:file.type,data:await base64(file)});
   }}><label>File (PNG, JPEG, or text)<input type="file" name="file" accept=".txt,.png,.jpg,.jpeg" required/></label>
   <label>Attachment access<select name="section"><option value="">Inherit document</option>{record.sections.map(s=><option key={s.id} value={s.id}>{s.heading}</option>)}</select></label></ActionForm></details>}
 </Panel>;
}
function Exceptions({record}:{record:RecordDetail}){
 const {org,stamp,mutate}=useOps();
 const [rosterSearch,setRosterSearch]=useState('');
 const roster=useQuery(()=>query<Personnel[]>(org,'roster',{q:rosterSearch}),org+':exceptions:'+stamp+':'+rosterSearch);
 return <details><summary>Named access exception</summary><label>Find personnel<input type="search" value={rosterSearch} onChange={e=>setRosterSearch(e.target.value)}/></label>
  <ActionForm submit="Apply access rule" notice="Access rule updated." onSave={d=>mutate('record_access',{id:record.id,personnel:value(d,'personnel'),state:value(d,'effect'),expires_at:timeValue(d,'expires'),remove:d.has('remove')})}>
   <label>Personnel<select name="personnel" required><option value="">Select an eligible member</option>{roster.data?.map(p=><option value={p.id} key={p.id}>{p.character}</option>)}</select></label>
   <div className="fields"><label>Effect<select name="effect"><option value="allow">Allow</option><option value="deny">Deny</option></select></label><label>Expiry<input type="datetime-local" name="expires"/></label></div>
   <label className="check"><input type="checkbox" name="remove"/> Revoke this named rule</label>
  </ActionForm>
 </details>;
}
function Revisions({record}:{record:RecordDetail}){
 const {org,mutate}=useOps();const [revision,setRevision]=useState<number|null>(null),[error,setError]=useState('');
 const comparison=useQuery(()=>revision?query<{title:string;body:string;captured_at:string}>(org,'version',{id:record.id,version:revision}):Promise.resolve(null),org+':revision:'+revision);
 return <Panel title="Revision history" label="DOCUMENT CONTROL">
  {error&&<Problem>{error}</Problem>}{comparison.error&&<Problem>{comparison.error}</Problem>}
  {record.versions.length?<div className="actions">{record.versions.map(v=><button key={v} className="button compact" onClick={()=>setRevision(v)}><History size={15}/> V{v}</button>)}</div>:<Empty>No previous revisions.</Empty>}
  {comparison.data?.body!==undefined&&<><div className="fields revision-pair"><div><h3>Revision {revision} · {comparison.data.title}</h3><Markdown>{comparison.data.body}</Markdown></div><div><h3>Current · {record.title}</h3><Markdown>{record.body}</Markdown></div></div>
   <button className="button" onClick={()=>{if(confirm('Restore the selected revision as a new version?'))void mutate('record_restore',{id:record.id,version:revision}).then(()=>setRevision(null)).catch(e=>setError(errorText(e)));}}>Restore as new revision</button></>}
 </Panel>;
}
function RecordPage({record}:{record:RecordDetail}){
 const {config,can,path,mutate}=useOps();
 const [mode,setMode]=useState<'record'|'reading'|'edit'>('record');
 const [part,setPart]=useState<Section|'new'|null>(null);
 const [error,setError]=useState(''),[notice,setNotice]=useState('');
 const editable=config.owner||can(kindPermissions[record.kind]||'record.edit')||can('record.edit')||record.kind==='application'&&(can('applications.review')||record.mine);
 const action=async(name:string,values:object={})=>{setError('');setNotice('');try{await mutate(name,{id:record.id,...values});setNotice('Record updated.');}catch(e){setError(errorText(e));}};
 if(mode==='edit')return <><PageHead label={kindTitles[record.kind]} title="Edit record" actions={<button className="button" onClick={()=>setMode('record')}>Back to record</button>}/><RecordEditor kind={record.kind} record={record} onDone={()=>setMode('record')}/></>;
 let extras:ReactNode=null;
 if(record.kind==='event')extras=<Panel title="Event attendance"><p className="info-copy">Starts <Time value={record.starts_at}/> · Ends <Time value={record.ends_at}/> · {record.rsvpCount||0} attending</p>
  {['Scheduled','Live'].includes(record.state)&&<div className="actions"><button className="button" onClick={()=>void action('rsvp',{state:'going'})}>Attend</button><button className="button" onClick={()=>void action('rsvp',{state:'declined'})}>Decline</button><Tag>{record.rsvp||'No response'}</Tag></div>}</Panel>;
 if(record.kind==='proposal')extras=<Panel title="Council vote"><p className="info-copy">Threshold {String(record.details.threshold||51)}% · Yes {record.votes?.yes||0} · No {record.votes?.no||0} · Abstain {record.votes?.abstain||0}</p>
   {record.state==='Open'&&<div className="actions">{['yes','no','abstain'].map(v=><button className="button" key={v} onClick={()=>void action('vote',{state:v})}>Vote {v}</button>)}</div>}</Panel>;
 const sourced=record.kind==='anomaly'&&typeof record.details.source==='string';
 return <>
  <PageHead label={kindTitles[record.kind]||'Record'} title={record.title} description={record.identifier||undefined} actions={<>
   <a className="button" href={path(record.kind)}>Back to {kindTitles[record.kind]?.toLowerCase()}</a>
   {editable&&<button className="button primary" onClick={()=>setMode('edit')}>Edit record</button>}
  </>}/>
  {error&&<Problem>{error}</Problem>}{notice&&<Success>{notice}</Success>}
  <div className="document-top"><Tag tone="warn">LEVEL {record.clearance} · {clearName(config,record.clearance)}</Tag><DutyTag state={record.state}/><span>Revision {record.version}</span><span><Time value={record.updated_at}/></span>
   {record.byline&&<span>{record.byline}</span>}{record.facility&&<span>{unitName(config,record.facility)}</span>}</div>
  <div className="actions record-actions"><button className="button" onClick={()=>setMode(mode==='reading'?'record':'reading')} aria-pressed={mode==='reading'}>Reading mode</button><button className="button" onClick={()=>window.print()}>Print</button>
   {editable&&<button className="button" onClick={()=>setPart('new')}>Add classified section</button>}
   {can('operations.manage')&&record.kind==='incident'&&record.state!=='Resolved'&&<button className="button" onClick={()=>void action('record_save',{version:record.version,state:'Resolved'})}>Resolve incident</button>}
   {can('operations.manage')&&record.kind==='operation'&&record.state==='Planned'&&<button className="button" onClick={()=>void action('record_save',{version:record.version,state:'Deployed'})}>Deploy task force</button>}
   {editable&&<button className="button" onClick={()=>{if(confirm('Archive this record?'))void mutate('record_archive',{id:record.id}).then(()=>navigate(path(record.kind).slice(1))).catch(e=>setError(errorText(e)));}}>Archive</button>}
  </div>
  <div className={'document paper '+(mode==='reading'?'reading':'')}>
   {sourced&&<p className="source-credit">Adapted from <a href={String(record.details.source)}>{record.identifier||'SCP Wiki'}</a> by {String(record.details.author_credit)} · <a href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA 3.0</a>.</p>}
   {(record.details.object_class||record.details.phase||record.details.severity)&&<p className="metadata">{[record.details.object_class,record.details.phase,record.details.severity].filter(Boolean).join(' · ')}</p>}
   <Markdown>{record.body||'This record has no description.'}</Markdown>
   {record.sections.map(section=><details key={section.id} className="classified-section" open>
     <summary><LockKeyhole size={15}/>{section.heading}<Tag tone="warn">LEVEL {section.clearance}</Tag></summary>
     <Markdown>{section.body}</Markdown>{editable&&<div className="actions"><button className="button" onClick={()=>setPart(section)}>Edit section</button>
      <button className="button" onClick={()=>void action('section_archive',{section:section.id})}>Archive section</button></div>}
   </details>)}
  </div>
  {part&&<Panel title={part==='new'?'Add classified section':'Edit classified section'} action={<button className="button" onClick={()=>setPart(null)}>Cancel</button>}><SectionForm key={part==='new'?'new':part.id} record={record} part={part==='new'?undefined:part} close={()=>setPart(null)}/></Panel>}
  {extras}
  {record.kind!=='application'&&<Attachments record={record} editable={editable}/>}
  {config.owner&&record.kind==='document'&&<Revisions record={record}/>}
  {can('record.access')&&<Panel title="Access management"><Exceptions record={record}/></Panel>}
  <details className="report"><summary><Flag size={15}/> Report record</summary><ActionForm submit="Submit report" notice="Report submitted to moderators." onSave={d=>mutate('report',{id:record.id,reason:value(d,'reason')})}><label>Reason<textarea name="reason" rows={2} required minLength={3} maxLength={500}/></label></ActionForm></details>
 </>;
}

interface Cursor {id:string;time:string}
export function Records({kind,id}:{kind:string;id?:string}){
 const {org,stamp,path,can}=useOps();
 const [phrase,setPhrase]=useState(''),[search,setSearch]=useState(''),[stateFilter,setStateFilter]=useState(''),[cursors,setCursors]=useState<Cursor[]>([]);
 const page=cursors.at(-1);
 const listing=useQuery(()=>id?Promise.resolve(null):query<RecordRow[]>(org,'records',{kind,q:search,state:stateFilter||null,after:page?.id,afterTime:page?.time,limit:26}),
  [org,id,kind,search,stateFilter,page?.id,stamp].join(':'));
 const selected=useQuery(()=>id&&id!=='new'?query<RecordDetail>(org,'detail',{id}):Promise.resolve(null),[org,id,stamp].join(':'));
 const create=can(kindPermissions[kind]||'record.create')||kind==='application';
 if(id==='new')return <><PageHead label={kindTitles[kind]} title={'Create '+titleFor(kind)} description={descriptor(kind)}/><RecordEditor kind={kind}/></>;
 if(id)return selected.data?<RecordPage record={selected.data}/>:selected.error?<Problem>{selected.error}</Problem>:<Loading/>;
 const visible=listing.data?.slice(0,25)||[];
 return <><PageHead label="FOUNDATION RECORDS" title={kindTitles[kind]||kind} description={descriptor(kind)}
  actions={create&&<GoLink primary href={path(kind+'/new')}><Plus size={16}/> {kind==='application'?'Submit application':'Create '+titleFor(kind)}</GoLink>}/>
  <Panel>
   <form className="filters" onSubmit={event=>{event.preventDefault();setSearch(phrase);setCursors([]);}}>
    <label>Find {kindTitles[kind]?.toLowerCase()}<input type="search" value={phrase} onChange={e=>setPhrase(e.target.value)} placeholder="Search title or identifier"/></label>
    <label>State<select value={stateFilter} onChange={e=>{setStateFilter(e.target.value);setCursors([]);}}><option value="">Any state</option>{stateMap[kind]?.map(v=><option key={v}>{v}</option>)}</select></label>
    <button className="button">Filter</button>
   </form>
   {listing.error&&<Problem>{listing.error}</Problem>}{listing.loading&&<Loading/>}{listing.data&&visible.length===0&&<Empty>No matching records are visible.</Empty>}
   {visible.length>0&&<div className="table-wrap"><table><thead><tr><th>Record</th><th>Clearance</th><th>State</th><th>Updated</th></tr></thead>
   <tbody>{visible.map(row=><tr key={row.id}><td><a href={path(kind+'/'+row.id)}><FileText size={15}/>{row.title}</a><small>{row.identifier||row.template}</small></td><td><Tag>LEVEL {row.clearance}</Tag></td><td><DutyTag state={row.state}/></td><td><Time value={row.updated_at}/></td></tr>)}</tbody></table></div>}
   <Pager count={visible.length} onPrevious={page?()=>setCursors(cursors.slice(0,-1)):undefined} onNext={listing.data&&listing.data.length>25?()=>{const last=visible.at(-1)!;setCursors([...cursors,{id:last.id,time:last.updated_at}]);}:undefined}/>
  </Panel>{kind==='anomaly'&&<div className="panel-foot"><BookOpen size={17}/><a href={archives}>Browse original public dossiers in SCiPNET Archives</a></div>}
 </>;
}

export function FacilityReference({unit}:{unit:Unit}){return <span>{unit.code||unit.name}</span>;}
