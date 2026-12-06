import {useState,type FormEvent,type ReactNode} from 'react';
import {ArrowRight,CheckCircle2,ChevronLeft,ChevronRight,FileSearch,Info,LoaderCircle} from 'lucide-react';
import {errorText, friendlyDate} from '../lib/ui';
export const base=import.meta.env.BASE_URL;
export function Brand({destination='#/'}:{destination?:string}){
 return <a className="brand" href={destination}><img src={base+'media/foundation-logo.png'} width="38" height="38" alt=""/><span><strong>SCiPNET <em>OPERATIONS</em></strong><small>FOUNDATION PERSONNEL NETWORK</small></span></a>;
}
export function Tag({children,tone=''}:{children:ReactNode;tone?:string}){return <span className={'tag '+tone}>{children}</span>;}
export function MonitorStatus({children}:{children:ReactNode}){return <span className="op-status"><i/>{children}</span>;}
export function PageHead({label,title,description,actions}:{label:string;title:string;description?:string;actions?:ReactNode}){
  return <header className="page-head"><div><p className="eyebrow">{label}</p><h1>{title}</h1>{description&&<p className="muted">{description}</p>}</div>{actions&&<div className="actions">{actions}</div>}</header>;
}
export function Panel({title,label,children,action,className=''}:{title?:string;label?:string;children:ReactNode;action?:ReactNode;className?:string}){
 return <section className={'panel '+className}>{title&&<div className="panel-head"><div>{label&&<p className="eyebrow">{label}</p>}<h2>{title}</h2></div>{action}</div>}{children}</section>;
}
export function Empty({children}:{children:ReactNode}){return <div className="empty"><FileSearch size={20}/><p>{children}</p></div>;}
export function Loading(){return <p className="feedback" role="status"><LoaderCircle size={16}/> Loading…</p>;}
export function Problem({children}:{children:ReactNode}){return <p className="feedback problem" role="alert"><Info size={16}/>{children}</p>;}
export function Success({children}:{children:ReactNode}){return <p className="feedback success" role="status"><CheckCircle2 size={16}/>{children}</p>;}
export function ActionForm({children,onSave,submit='Save',className='',notice,after}:{children:ReactNode;onSave:(data:FormData)=>Promise<unknown>;submit?:string;className?:string;notice?:string;after?:ReactNode}){
 const [busy,setBusy]=useState(false),[error,setError]=useState(''),[saved,setSaved]=useState(false);
 const handle=async(event:FormEvent<HTMLFormElement>)=>{
   event.preventDefault();setBusy(true);setError('');setSaved(false);
   const data=new FormData(event.currentTarget);
   try{await onSave(data);setSaved(true);}catch(error){setError(errorText(error));}finally{setBusy(false);}
 };
 return <form className={className} onSubmit={handle}><fieldset disabled={busy}>{children}
  <div className="actions form-actions"><button className="button primary" type="submit">{busy?'Working…':submit}</button>{after}</div>
 </fieldset>{error&&<Problem>{error}</Problem>}{saved&&notice&&<Success>{notice}</Success>}</form>;
}
export const DutyTag=({state}:{state:string})=><Tag tone={/active|breach|lockdown|uncontained|suspended|rejected|high/i.test(state)?'critical':/operational|ready|contained|published|approved|resolved|duty/i.test(state)?'good':'neutral'}>{state}</Tag>;
export function Time({value}:{value:string|null|undefined}){return value?<time dateTime={value} title={value}>{friendlyDate(value)}</time>:<span>—</span>;}
export function Pager({count,onNext,onPrevious}:{count:number;onNext?:()=>void;onPrevious?:()=>void}){
 return <div className="pager"><button className="button" type="button" disabled={!onPrevious} onClick={onPrevious}><ChevronLeft size={15}/>Previous</button>
 <span className="muted">{count} shown</span><button className="button" type="button" disabled={!onNext} onClick={onNext}>Next<ChevronRight size={15}/></button></div>;
}
export function GoLink({href,children,primary=false}:{href:string;children:ReactNode;primary?:boolean}){
  return <a className={'button '+(primary?'primary':'')} href={href}>{children}<ArrowRight size={16}/></a>;
}
