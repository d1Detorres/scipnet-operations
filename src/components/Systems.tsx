import {useEffect,useRef,useState,type FormEvent,type ReactNode} from 'react';
import {Bell,FileText,Flag,MessageSquare,Search,Send,TerminalSquare,X} from 'lucide-react';
import {query,rpc} from '../lib/backend';
import type {AuditLine,Notice,Personnel,RecordDetail,SearchHit} from '../lib/types';
import {errorText,kindTitles,value,useQuery} from '../lib/ui';
import {ActionForm,DutyTag,Empty,GoLink,Loading,PageHead,Pager,Panel,Problem,Time} from './Common';
import {useOps} from './Context';
import {personCode,unitName} from './Dashboard';
import {Markdown} from './Records';

export function SearchDialog({open,close}:{open:boolean;close:()=>void}){
 const {org,path}=useOps();
 const dialog=useRef<HTMLDialogElement>(null),input=useRef<HTMLInputElement>(null);
 const [typed,setTyped]=useState(''),[q,setQ]=useState(''),[kind,setKind]=useState('');
 const found=useQuery(()=>open&&q.length>=2?query<SearchHit[]>(org,'search',{q,kind:kind||null,limit:12}):Promise.resolve([]),[org,open,q,kind].join(':'));
 useEffect(()=>{const timer=setTimeout(()=>setQ(typed.trim()),180);return()=>clearTimeout(timer);},[typed]);
 useEffect(()=>{const node=dialog.current;if(open&&node&&!node.open){node.showModal();input.current?.focus();}else if(!open&&node?.open)node.close();},[open]);
 return <dialog ref={dialog} onClose={close} aria-labelledby="search-title" onKeyDown={event=>{
  if(!['ArrowUp','ArrowDown'].includes(event.key)||event.target instanceof HTMLSelectElement)return;
  const links=[...dialog.current?.querySelectorAll('a')||[]];if(!links.length)return;
  event.preventDefault();const index=links.indexOf(document.activeElement as HTMLAnchorElement);
  (links[index+(event.key==='ArrowDown'?1:-1)]||input.current)?.focus();
 }}>
  <div className="dialog-title"><h2 id="search-title">Search authorized records</h2><button type="button" className="icon-button" aria-label="Close search" onClick={close}><X size={20}/></button></div>
  <div className="fields"><label>Search query<input ref={input} value={typed} type="search" onChange={e=>setTyped(e.target.value)} placeholder="A record, title, or character"/></label>
  <label>Record type<select value={kind} onChange={e=>setKind(e.target.value)}><option value="">All types</option>{Object.entries(kindTitles).map(([k,name])=><option value={k} key={k}>{name}</option>)}</select></label></div>
  {found.error&&<Problem>{found.error}</Problem>}{!found.error&&q.length>=2&&found.data?.length===0&&<Empty>No matching records are visible.</Empty>}
  {found.data?.length?<ul className="search-list">{found.data.map(row=><li key={row.id}><a onClick={close} href={path(row.kind==='message'?'message/'+row.id:row.kind+'/'+row.id)}><FileText size={17}/><span>{row.title}<small>{kindTitles[row.kind]} {row.code&&'· '+row.code}</small></span></a></li>)}</ul>:<p className="fine">Enter at least two characters.</p>}
 </dialog>;
}

export function Inbox(){
 const {org,stamp,mutate,path}=useOps();
 const [error,setError]=useState(''),[cursors,setCursors]=useState<{id:string;created_at:string}[]>([]);
 const last=cursors.at(-1);
 const state=useQuery(()=>query<Notice[]>(org,'inbox',{limit:26,after:last?.id,afterTime:last?.created_at}),[org,stamp,last?.id].join(':'));
 const rows=state.data?.slice(0,25)||[];
 async function read(id?:string){try{await mutate('inbox_read',{id});}catch(error){setError(errorText(error));}}
 return <><PageHead label="PERSONNEL SERVICES" title="Notifications" description="Updates for records and assignments available to your current profile." actions={<button className="button" onClick={()=>void read()}>Mark all read</button>}/>
  <Panel>{(state.error||error)&&<Problem>{state.error||error}</Problem>}{state.loading&&<Loading/>}
   {rows.length?<div className="notice-list">{rows.map(row=><article key={row.id} className={row.read_at?'read':'unread'}><Bell size={18}/><div><p>{row.message}</p><small>{row.category} · <Time value={row.created_at}/></small></div>
    {row.record&&<a className="button compact" href={path('open/'+row.record)}>Open record</a>}{!row.read_at&&<button className="button compact" onClick={()=>void read(row.id)}>Mark read</button>}</article>)}</div>:<Empty>No available notifications.</Empty>}
    <Pager count={rows.length} onPrevious={last?()=>setCursors(cursors.slice(0,-1)):undefined} onNext={state.data&&state.data.length>25?()=>setCursors([...cursors,rows.at(-1)!]):undefined}/>
  </Panel></>;
}
export function Audit(){
 const {org,stamp}=useOps();
 const [q,setQ]=useState(''),[cursors,setCursors]=useState<{id:string;created_at:string}[]>([]);
 const last=cursors.at(-1),state=useQuery(()=>query<AuditLine[]>(org,'audit',{q,limit:26,after:last?.id,afterTime:last?.created_at}),[org,stamp,q,last?.id].join(':'));
 const rows=state.data?.slice(0,25)||[];
 return <><PageHead label="ACCOUNTABILITY" title="Audit log" description="Server-recorded changes for records and actions you are authorized to inspect."/>
  <Panel><div className="filters"><label>Filter action<input type="search" value={q} onChange={e=>{setQ(e.target.value);setCursors([]);}} placeholder="personnel.update"/></label></div>
  {state.error&&<Problem>{state.error}</Problem>}{state.loading&&<Loading/>}
  {rows.length?<div className="table-wrap"><table><thead><tr><th>Action</th><th>Actor</th><th>Timestamp</th><th>Reason</th></tr></thead><tbody>{rows.map(row=><tr key={row.id}><td><b>{row.action}</b><small>{row.target?.slice(0,8)}</small></td><td>{row.byline||'System or former account'}</td><td><Time value={row.created_at}/></td><td>{row.reason||'—'}<details><summary>Details</summary><code>{JSON.stringify(row.change)}</code></details></td></tr>)}</tbody></table></div>:<Empty>No audit records are visible.</Empty>}
  <Pager count={rows.length} onPrevious={last?()=>setCursors(cursors.slice(0,-1)):undefined} onNext={state.data&&state.data.length>25?()=>setCursors([...cursors,rows.at(-1)!]):undefined}/>
 </Panel></>;
}
export function Moderation(){
 const {org,stamp,path,mutate}=useOps();
 const state=useQuery(()=>query<{id:string;reason:string;record:string;state:string;created_at:string}[]>(org,'reports'),org+':reports:'+stamp);
 const [error,setError]=useState('');
 return <><PageHead label="COMMUNITY SAFETY" title="Moderation queue" description="Review roleplay content reports and visible communications."/>
  <Panel>{(state.error||error)&&<Problem>{state.error||error}</Problem>}{state.data?.length?<ul className="listing">{state.data.map(row=><li key={row.id}><span>{row.reason}<small><Time value={row.created_at}/></small></span>
  <DutyTag state={row.state}/><a className="button compact" href={path('open/'+row.record)}>Open record</a>{row.state!=='Reviewed'&&<button className="button compact" onClick={()=>void mutate('report_resolve',{id:row.record,report_id:row.id}).catch(e=>setError(errorText(e)))}>Mark reviewed</button>}</li>)}</ul>:<Empty>No visible community reports.</Empty>}</Panel>
 </>;
}

export function OpenRecord({id}:{id:string}){
 const {org,path}=useOps();
 const state=useQuery(()=>query<RecordDetail>(org,'detail',{id}),org+':open:'+id);
 useEffect(()=>{if(state.data)location.hash=path(state.data.kind==='message'?'communications/'+state.data.channel:state.data.kind+'/'+id);},[state.data,id,path]);
 return state.error?<Problem>{state.error}</Problem>:<Loading/>;
}

export function Communications({id}:{id?:string}){
 const {config,org,stamp,path,can,mutate}=useOps();
 const channels=config.units.filter(u=>u.kind==='channel');
 const picked=channels.find(u=>u.id===id)||(!id?channels[0]:undefined);
 const [after,setAfter]=useState<{id:string;updated_at:string}[]>([]),[error,setError]=useState(''),[text,setText]=useState('');
 const cursor=after.at(-1);
 const [userSearch,setUserSearch]=useState('');
 const messages=useQuery(async()=>{
   if(!picked)return [];
   return rpc<RecordDetail[]>('ops_messages',{org,id:picked.id,after:cursor?.id,afterTime:cursor?.updated_at});
 },[org,picked?.id,stamp,cursor?.id].join(':'));
 const roster=useQuery(()=>can('channels.manage')?query<Personnel[]>(org,'roster',{q:userSearch}):Promise.resolve([]),[org,stamp,userSearch].join(':'));
 const visible=messages.data?.slice(0,15)||[];
 return <><PageHead label="COMMUNICATIONS NETWORK" title="Communications" description="Coordinate fictional activities in authorized organization channels."
 actions={can('channels.manage')&&<GoLink primary href={path('channel/new')}>Create channel</GoLink>}/>
 <div className="channel-grid"><Panel title="Channels"><nav className="channel-nav" aria-label="Communication channels">{channels.map(row=><a aria-current={picked?.id===row.id?'page':undefined} key={row.id} href={path('communications/'+row.id)}><MessageSquare size={16}/>{row.name}</a>)}</nav>
  {!channels.length&&<Empty>No channels available.</Empty>}</Panel>
  <Panel title={picked?.name||'Select a channel'} label={picked?.details.visibility==='private'?'NAMED MEMBERS':'ORGANIZATION CHANNEL'} action={picked&&can('channels.manage')&&<a className="text-link" href={path('channel/'+picked.id)}>Settings</a>}>
   {(error||messages.error)&&<Problem>{error||messages.error}</Problem>}
   {picked&&<><div className="messages">{visible.length?visible.slice().reverse().map(row=><article key={row.id}><header><b>{row.byline||'Personnel'}</b><Time value={row.created_at}/></header>
    <Markdown>{row.body}</Markdown><div className="actions">
     {(row.mine||can('moderation.manage'))&&<button className="button compact" onClick={()=>{if(confirm('Remove this message?'))void mutate('record_archive',{id:row.id}).catch(e=>setError(errorText(e)));}}>Remove</button>}
     <button className="button compact" onClick={()=>{const reason=prompt('Reason to report this message');if(reason)void mutate('report',{id:row.id,reason}).catch(e=>setError(errorText(e)));}}><Flag size={13}/> Report</button></div></article>)
     :<Empty>No messages in this channel.</Empty>}</div>
    <Pager count={visible.length} onPrevious={cursor?()=>setAfter(after.slice(0,-1)):undefined} onNext={messages.data&&messages.data.length>15?()=>setAfter([...after,visible.at(-1)!]):undefined}/>
    <ActionForm submit="Send message" onSave={async()=>{await mutate('record_save',{kind:'message',channel:picked.id,body:text,clearance:0});setText('');setAfter([]);}}><label>Message<textarea name="body" value={text} onChange={e=>setText(e.target.value)} rows={2} maxLength={3000} required/></label></ActionForm>
    {can('channels.manage')&&picked.details.visibility==='private'&&<details><summary>Manage named channel members</summary>
     <label>Find member<input type="search" value={userSearch} onChange={e=>setUserSearch(e.target.value)}/></label>
     <ActionForm submit="Update channel membership" notice="Channel membership updated." onSave={d=>mutate('channel_member',{id:picked.id,personnel:value(d,'personnel'),remove:d.has('remove')})}>
      <label>Member<select name="personnel" required><option value="">Select personnel</option>{roster.data?.map(p=><option key={p.id} value={p.id}>{p.character}</option>)}</select></label>
      <label className="check"><input type="checkbox" name="remove"/> Revoke channel access</label>
     </ActionForm>
    </details>}
   </>}
  </Panel>
 </div></>;
}

export function Terminal(){
 const {org,config,path,mutate}=useOps();
 const [line,setLine]=useState(''),[output,setOutput]=useState<ReactNode[]>(['SCiPNET operations terminal. Enter HELP.']);
 const [history,setHistory]=useState<string[]>([]),[point,setPoint]=useState(0),[busy,setBusy]=useState(false);
 const endpoint=useRef<HTMLDivElement>(null);
 const add=(v:ReactNode)=>setOutput(o=>[...o.slice(-80),v]);
 const anchor=(where:string,title:string)=><a href={path(where)}>{title}</a>;
 const route:Record<string,string>={PERSONNEL:'personnel',FACILITIES:'facility',DEPARTMENTS:'department',MTF:'task-force',INCIDENTS:'incident',ORDERS:'directive',NOTIFICATIONS:'inbox'};
 async function submit(event:FormEvent){
   event.preventDefault();if(!line.trim()||busy)return;
   const old=line.trim();setHistory([...history,old]);setPoint(history.length+1);setLine('');setBusy(true);add('> '+old);
   const [verb,...rest]=old.split(/\s+/),cmd=verb.toUpperCase(),args=rest.join(' ');
   try{
     if(cmd==='CLEAR')setOutput([]);
     else if(cmd==='HELP')add('HELP · WHOAMI · STATUS · CLEARANCE · PERSONNEL · SEARCH <term> · OPEN <record ID or title> · FACILITIES · DEPARTMENTS · MTF · INCIDENTS · ORDERS · NOTIFICATIONS · DUTY <status> · CLEAR');
     else if(cmd==='WHOAMI')add(config.me.character+' · '+personCode(config.me.id)+' · '+unitName(config,config.me.rank));
     else if(cmd==='CLEARANCE')add('Level '+(config.me.temporary_clearance??config.me.clearance));
     else if(cmd in route)add(anchor(route[cmd],cmd+' — Open directory'));
     else if(cmd==='STATUS'){const s=await query<{incidents:number;members:number}>(org,'dashboard');add(s.incidents+' active authorized incidents · '+s.members+' visible personnel.');}
     else if(cmd==='DUTY'){if(!args)add('Current duty status: '+config.me.duty);else {await mutate('self_update',{duty:args});add('Duty status updated.');}}
     else if(cmd==='SEARCH'||cmd==='OPEN'){
      if(!args){add('Enter a search term or a record identifier.');return;}
      if(cmd==='OPEN'&&/^[0-9a-f-]{36}$/i.test(args)){
        const record=await query<RecordDetail>(org,'detail',{id:args});add(anchor(record.kind+'/'+record.id,record.title));return;
      }
      const matches=await query<SearchHit[]>(org,'search',{q:args,limit:8});
      add(matches.length?<ul>{matches.map(hit=><li key={hit.id}>{anchor(hit.kind+'/'+hit.id,hit.title)}</li>)}</ul>:'No visible records match.');
     }else add('Unknown command. Enter HELP.');
   }catch(error){add(errorText(error));}finally{setBusy(false);}
 }
 useEffect(()=>{if(endpoint.current)endpoint.current.scrollTop=endpoint.current.scrollHeight;},[output]);
 return <><PageHead label="SYSTEMS / COMMAND INTERFACE" title="SCiPNET terminal" description="The terminal searches the same authorized organization data as the graphical workspace."/>
 <div className="terminal"><div className="terminal-head"><TerminalSquare size={18}/> {config.org.code} / OPERATIONS SHELL</div>
 <div ref={endpoint} className="terminal-log" role="log" aria-label="Command output">{output.map((entry,i)=><div key={i}>{entry}</div>)}</div>
 <form onSubmit={submit} className="actions"><label htmlFor="cmd">command$</label><input id="cmd" value={line} onChange={e=>setLine(e.target.value)} autoComplete="off" spellCheck={false}
 onKeyDown={e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();const next=Math.max(0,Math.min(history.length,point+(e.key==='ArrowUp'?-1:1)));setPoint(next);setLine(history[next]||'');}}}/>
 <button className="button" disabled={busy}><Send size={15}/> Run</button></form></div></>;
}

export const SearchIcon=Search;
