import {ArrowRight,BookOpen,Building2,FileLock2,Fingerprint,LockKeyhole,Network,Radio,Shield,UsersRound} from 'lucide-react';
import {useState} from 'react';
import {base,Brand,GoLink,MonitorStatus,Tag} from './Common';
import {archives,link} from '../lib/ui';

const features=[
 {icon:UsersRound,title:'Build your organization',copy:'Create a Foundation, define its chain of command, and invite your community using a group access code.'},
 {icon:FileLock2,title:'Control classified access',copy:'Give personnel independent ranks, administrative roles, and clearances. Limit an entire dossier or just one section.'},
 {icon:Radio,title:'Coordinate live roleplay',copy:'Track facility status, schedule exercises, manage deployments, and update a containment incident as it unfolds.'},
];
export function PublicHeader(){return <header className="public-header"><div className="public-wrap top-line"><Brand/><nav aria-label="Public navigation"><a href={archives}>Archives</a><a href="#/directory">Organizations</a><a href="#/demo">Live demo</a><a href="#/signin">Sign in</a><a className="button outline" href="#/join">Join with a code</a></nav></div></header>;}
export function PublicFooter(){return <footer className="public-footer"><div className="public-wrap footer-line"><div><b>SCiPNET Operations</b><p>Unofficial SCP Foundation fan project · Fictional roleplay</p></div><nav aria-label="Project information"><a href="#/legal/privacy">Privacy</a><a href="#/legal/terms">Terms</a><a href="#/legal/licensing">Licensing</a><a href={archives}>SCiPNET Archives</a></nav></div></footer>;}

export function Landing(){
 const [view,setView]=useState<'personnel'|'documents'|'live'>('live');
 const options={personnel:{icon:Fingerprint,code:'PERS · 1042',title:'Dr. Avery Vale',description:'Scientific Department · Senior Researcher',tag:'Level 3 · Secret',items:['Assignment: Site-19','Duty status: On duty','Qualification: Containment orientation']},
   documents:{icon:LockKeyhole,code:'DOC · RAISA-028',title:'Wing C review',description:'Records and Information Security',tag:'Level 4 · Top Secret',items:['Review state: Approved','Revision: 04','Access: Named personnel only']},
   live:{icon:Radio,code:'INC · 019-27',title:'Containment drill',description:'Site-19 · Containment Wing C',tag:'Monitoring',items:['Research wing: Operational','Containment wing: Restricted','After-action review: Scheduled']}};
 const selected=options[view],SelectedIcon=selected.icon;
 return <><PublicHeader/><main id="main" className="public-main">
 <section className="landing-hero">
  <img className="hero-photo" src={base+'media/command.webp'} srcSet={base+'media/command-small.webp 760w, '+base+'media/command.webp 1480w'} sizes="100vw" width="1480" height="833" fetchPriority="high" alt=""/>
  <div className="public-wrap hero-inner">
   <div><p className="eyebrow signal-label"><i/> FOUNDATION ORGANIZATION PLATFORM</p>
   <h1>SCiPNET<br/> <span>Operations</span></h1>
   <p className="hero-copy">Run your own Foundation. Assign personnel, manage classified records, and coordinate live roleplay from one shared command center.</p>
   <div className="actions hero-actions"><GoLink primary href="#/create">Create organization</GoLink><a className="button dark-button" href="#/join">Join organization</a></div>
   <a className="demo-link" href="#/demo">Explore the Site-19 demo <ArrowRight size={16}/></a></div>
   <div className="hero-motto"><Shield size={19}/> <span>SECURE. CONTAIN. PROTECT.<small>UNOFFICIAL SCP ROLEPLAY PROJECT</small></span></div>
  </div>
 </section>
 <div className="platform-band"><div className="public-wrap"><span><Network size={18}/> Persistent organizations</span><span><Shield size={18}/> Backend-enforced access</span><span><Radio size={18}/> Multiplayer operations</span><a href={archives}><BookOpen size={18}/> SCiPNET Archives</a></div></div>
 <section className="public-wrap capabilities">
  <div className="section-intro"><p className="eyebrow">PLATFORM CAPABILITIES</p><h2>Your Foundation, under your command.</h2></div>
  <div className="feature-grid">{features.map(({icon:Icon,title,copy})=><section key={title} className="feature"><span className="feature-icon"><Icon size={20}/></span><h3>{title}</h3><p>{copy}</p></section>)}</div>
 </section>
 <section className="public-wrap clearance-section">
   <div className="clearance-copy"><p className="eyebrow">ACCESS CONTROL</p><h2>Clearance and authority are separate.</h2><p>Define what a character can read and which actions a player can take. Each operation uses your organization’s configured access rules.</p>
   <ul className="levels">{['Official Use Only','Confidential','Restricted','Secret','Top Secret','Thaumiel'].map((label,i)=><li key={label}><b>LEVEL {i}</b>{label}</li>)}</ul></div>
   <div className="preview-panel panel"><div className="panel-head"><div><p className="eyebrow">INTERFACE PREVIEW</p><h2>Site-19 Operations</h2></div><MonitorStatus>FICTIONAL DATA</MonitorStatus></div>
    <div className="tabs" aria-label="Preview mode">{(['live','personnel','documents'] as const).map(id=><button type="button" aria-pressed={view===id} key={id} onClick={()=>setView(id)}>{id==='live'?'Live operations':id==='personnel'?'Personnel':'Documents'}</button>)}</div>
    <div className="preview-display"><div className="preview-title"><span className="feature-icon"><SelectedIcon size={24}/></span><div><p className="eyebrow">{selected.code}</p><h3>{selected.title}</h3><p>{selected.description}</p></div></div><Tag tone="good">{selected.tag}</Tag>
    <ul>{selected.items.map(item=><li key={item}>{item}</li>)}</ul></div>
   </div>
 </section>
 <section className="public-wrap faq"><div className="section-intro"><p className="eyebrow">MEMBER SERVICES</p><h2>Frequently asked questions</h2></div>
 {[
  ['Do we need to follow a specific SCP canon?','No. Organization templates are editable and communities choose their own characters, lore, and procedures.'],
  ['How do people join my organization?','An administrator generates a group access code or invitation link. The organization can require approval or accept valid codes immediately.'],
  ['What does a security clearance do?','It controls access to fictional records. Administrative roles separately determine who can approve applications or change settings.'],
  ['Do I need an account to try it?','The read-only Site-19 demo is public. An account is required for a persistent organization.'],
  ['Can I reuse SCP material in private records?','Use compatible sources and preserve author credits, source links, and licensing. See the licensing page for details.'],
 ].map(([label,answer])=><details key={label}><summary>{label}</summary><p>{answer}</p></details>)}
 </section>
 <div className="public-wrap landing-end"><div><Building2 size={28}/><div><h2>Establish your organization.</h2><p>Start from an editable template or a blank workspace.</p></div></div><div className="actions"><GoLink primary href="#/create">Create organization</GoLink><a className="button" href="#/register">Register</a></div></div>
 </main><PublicFooter/></>;
}

const legal:Record<string,{title:string;groups:[string,string][]}>={privacy:{title:'Privacy policy',groups:[
 ['Account information','Operations uses your email address for account authentication and account messages. The platform keeps global account information separate from fictional personnel profiles. Other players see roleplay names and authorized organization records.'],
 ['Organization data','Organizations store the fictional records, roles, and preferences you enter. The platform records administrative changes and limits access through PostgreSQL authorization. Information already viewed or copied can remain with its recipient after access is revoked.'],
 ['Storage and deletion','Your browser stores your session and display preferences. Use Account settings to request account deletion. Transfer any owned organization first. Associated membership and credential data are deleted while organization-owned records may remain, with account references removed.'],
 ['Data requests','Use the repository’s support channels for technical questions. Do not include real personal information or private organization material in a public issue.'],
 ]},terms:{title:'Terms of service',groups:[
 ['Fictional use','Operations is an unofficial fan project for collaborative fiction and roleplay. Characters, emergencies, facilities, credentials, and security markings are fictional. SCP stories may include horror and disturbing themes.'],
 ['Community conduct','Do not harass people, deliberately expose private information, impersonate real authorities, or attempt to enter another organization without permission. Organization moderators can review reports and remove access. Fictional character discipline is separate from account moderation.'],
 ['Your contributions','Only upload material you are authorized to use. You are responsible for the permissions and licensing that apply to your contributions. Keep personal, sensitive, and real-world operational material out of the platform.'],
 ]},licensing:{title:'Licensing and attribution',groups:[
 ['SCP Foundation material','SCP concepts, Foundation branding, and adaptations follow the SCP Wiki’s Creative Commons Attribution-ShareAlike 3.0 guidance. Dossier imports preserve the original author, source, and license.'],
 ['Project assets','The SCP Foundation logo is by far2 and Aelanna and is used under CC BY-SA 3.0 with resizing and dark-mode treatment. The command-center illustration was created for this fan project. The original SCP-173 photograph is excluded.'],
 ['Software and organization content','Original platform code uses the MIT License. Original user contributions retain their applicable rights. SCP-derived material carries its source and ShareAlike obligations. Bundled fonts and third-party software retain their separate licenses.'],
 ]}};
export function Legal({page}:{page:string}){
 const data=legal[page]||legal.privacy;
 return <><PublicHeader/><main id="main" className="public-wrap legal"><p className="eyebrow">PROJECT INFORMATION</p><h1>{data.title}</h1>{data.groups.map(([title,copy])=><section key={title}><h2>{title}</h2><p>{copy}</p></section>)}
 {page==='licensing'&&<p className="legal-links"><a href="https://scp-wiki.wikidot.com/licensing-guide">SCP Wiki licensing guide</a> · <a href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA 3.0</a> · <a href="https://github.com/d1Detorres/scipnet-operations/blob/main/docs/assets.json">Asset manifest</a></p>}
 <GoLink href={link('/')}>Back to Operations</GoLink></main><PublicFooter/></>;
}
