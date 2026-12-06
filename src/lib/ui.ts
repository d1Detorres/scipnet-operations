import {useEffect,useState} from 'react';
import {currentHash} from './backend';
export const archives='https://d1detorres.github.io/scipnet-archives/';
export const archiveUrl='https://scp-wiki.wikidot.com/';
export const templates=[
  ['standard','Standard SCP Foundation'],['research','Research-focused Foundation'],['military','Security-focused Foundation'],
  ['single','Single-facility Foundation'],['global','Global Foundation'],['goc','Global Occult Coalition'],
  ['chaos','Chaos Insurgency'],['blank','Blank organization'],
];
export const duties=['On duty','Off duty','Available','Busy','Deployed','In training','On leave','Missing','Deceased in roleplay'];
export const facilityStates=['Operational','Restricted','Lockdown','Evacuated','Compromised','Under maintenance','Containment breach','Offline'];
export const permissions=['members.manage','hierarchy.manage','facilities.manage','record.create','record.edit','record.publish',
    'record.access','operations.manage','events.manage','announcements.send','taskforces.manage','applications.review',
    'training.manage','governance.manage','channels.manage','moderation.manage','invitations.manage','audit.read'];
export const docTemplates=['SCP containment file','Research report','Experiment log','Interview log','Incident report','Containment breach report','Personnel file',
'Medical report','Intelligence report','Security directive','O5 directive','Ethics Committee ruling','MTF operation order','Training manual','Facility report',
'Engineering report','Disciplinary report','Meeting minutes','Custom document'];
export const stateMap:Record<string,string[]>={
 document:['Draft','Under review','Approved','Published','Classified','Declassified','Archived','Superseded'],
 anomaly:['Contained','Under observation','Uncontained','Missing','Transferred','Neutralized','Pending classification','Containment breach','Unknown'],
 incident:['Active','Monitoring','Resolved'],event:['Scheduled','Live','Completed','Canceled'],operation:['Planned','Deployed','Complete','Canceled'],
 announcement:['Published'],directive:['Published'],application:['Submitted','Under review','Interview requested','Approved','Rejected','Withdrawn'],
 proposal:['Open','Adopted','Rejected','Withdrawn'],message:['Published'],
};
export const kindTitles:Record<string,string>={document:'Documents',anomaly:'Anomalies',incident:'Incidents',event:'Events',operation:'Operations',
 announcement:'Announcements',directive:'Directives',application:'Applications',proposal:'Proposals',message:'Messages',facility:'Facilities',department:'Departments',
 'task-force':'Task forces',division:'Divisions',rank:'Ranks',channel:'Channels',training:'Training',personnel:'Personnel'};
export const kindPermissions:Record<string,string>={document:'record.create',anomaly:'record.create',incident:'operations.manage',event:'events.manage',
 operation:'operations.manage',announcement:'announcements.send',directive:'governance.manage',proposal:'governance.manage',
 facility:'facilities.manage',department:'hierarchy.manage',division:'hierarchy.manage',rank:'hierarchy.manage','task-force':'taskforces.manage',
 channel:'channels.manage',training:'training.manage'};
export const link=(path:string)=>'#'+path;
export const navigate=(path:string)=>{location.hash=path;};
export const errorText=(error:unknown)=>error instanceof Error?error.message:'The request could not be completed.';
export const value=(data:FormData,key:string)=>String(data.get(key)||'').trim();
export const optional=(data:FormData,key:string)=>value(data,key)||null;
export const timeValue=(data:FormData,key:string)=>value(data,key)?new Date(value(data,key)).toISOString():null;
export const friendlyDate=(time:string|null|undefined)=>time?new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(new Date(time)):'—';
export function dateField(time?:string|null){
 if(!time)return '';
 const d=new Date(time);
 return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
}
export function usePath(){
  const [path,setPath]=useState(currentHash);
  useEffect(()=>{const update=()=>setPath(currentHash());window.addEventListener('hashchange',update);return()=>window.removeEventListener('hashchange',update);},[]);
  return path;
}
export function useQuery<T>(load:()=>Promise<T>,key:string){
  const [state,setState]=useState<{data:T|null;error:string;loading:boolean}>({data:null,error:'',loading:true});
  useEffect(()=>{
    let valid=true;
    load().then(data=>{if(valid)setState({data,error:'',loading:false});}).catch(error=>{if(valid)setState({data:null,error:errorText(error),loading:false});});
    return ()=>{valid=false;};
  // The caller's request key includes all query arguments and invalidation state.
  },[key]);
  return state;
}
