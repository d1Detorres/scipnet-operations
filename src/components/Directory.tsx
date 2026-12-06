import {useState} from 'react';
import {provider,rpc} from '../lib/backend';
import type {Organization} from '../lib/types';
import {useQuery} from '../lib/ui';
import {Empty,GoLink,Loading,PageHead,Pager,Panel,Problem} from './Common';
import {PublicFooter,PublicHeader} from './Public';
type Listing=Pick<Organization,'id'|'name'|'code'|'description'>;
export default function Directory(){
 const [q,setQ]=useState(''),[typed,setTyped]=useState(''),[cursors,setCursors]=useState<string[]>([]);
 const after=cursors.at(-1);
 const state=useQuery(()=>provider==='unconfigured'?Promise.resolve([]):rpc<Listing[]>('ops_directory',{q,after}),q+':'+after);
 const rows=state.data?.slice(0,25)||[];
 return <><PublicHeader/><main id="main" className="public-wrap legal">
  <PageHead label="ORGANIZATION DIRECTORY" title="Public organizations" description="Explore organizations that have enabled a public listing. Request a group access code from the organizer to join." actions={<GoLink href="#/join">Join with a code</GoLink>}/>
  <form className="filters" onSubmit={e=>{e.preventDefault();setQ(typed);setCursors([]);}}><label>Find an organization<input type="search" value={typed} onChange={e=>setTyped(e.target.value)}/></label><button className="button">Search directory</button></form>
  {state.loading&&<Loading/>}{state.error&&<Problem>{state.error}</Problem>}{state.data&&!rows.length&&<Empty>No public organizations match.</Empty>}
  <div className="org-grid">{rows.map(row=><Panel key={row.id} title={row.name} label={row.code}><p>{row.description||'Foundation roleplay organization'}</p></Panel>)}</div>
  <Pager count={rows.length} onPrevious={after?()=>setCursors(cursors.slice(0,-1)):undefined} onNext={state.data&&state.data.length>25?()=>setCursors([...cursors,rows.at(-1)!.id]):undefined}/>
 </main><PublicFooter/></>;
}
