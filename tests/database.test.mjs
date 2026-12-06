import assert from 'node:assert/strict';
import {after,before,test} from 'node:test';
import {openDatabase,rpc} from '../server/db.mjs';

let db,owner,guest,other,org,elsewhere,guestId,invitation;
const query=(actor,org,action,rest={})=>rpc(db,actor,'ops_query',{org,action,...rest});
const command=(actor,org,action,rest={})=>rpc(db,actor,'ops_command',{...rest,org,action});
const denied=(promise)=>assert.rejects(promise,error=>error.code==='42501');
before(async()=>{
  db=await openDatabase();
  const result=await db.query("insert into auth.users(email) values('owner@example.test'),('guest@example.test'),('outside@example.test') returning id");
  [owner,guest,other]=result.rows.map(x=>x.id);
  org=(await rpc(db,owner,'ops_create',{name:'Synthetic Foundation',code:'SYN',character:'Director North',facility:'Site-19',template:'standard',approval:true})).id;
  elsewhere=(await rpc(db,other,'ops_create',{name:'Independent Facility',code:'IND',character:'Director East',template:'blank'})).id;
});
after(async()=>{await db?.close();});

test('invites are hashed, single-use, and cannot bypass approval',async()=>{
  invitation=await command(owner,org,'invite_create',{label:'Research intake',max_uses:1});
  assert.match(invitation.code,/^[A-F0-9]{6}-[A-F0-9]{6}$/);
  const invites=await query(owner,org,'invites');
  assert.equal(invites[0].label,'Research intake');
  assert.equal('digest' in invites[0],false);
  assert.equal(JSON.stringify(invites).includes(invitation.code),false);
  const pending=await rpc(db,guest,'ops_join',{code:invitation.code,character:'R. Rivers'});
  assert.equal(pending.status,'pending');
  await denied(query(guest,org,'config'));
  const reused=await rpc(db,other,'ops_join',{code:invitation.code,character:'Outside'});
  assert.match(reused.error,/unavailable/i);
  guestId=(await query(owner,org,'roster')).find(x=>x.character==='R. Rivers').id;
  await command(owner,org,'member_update',{id:guestId,status:'active',reason:'Approved intake'});
  assert.equal((await query(guest,org,'config')).owner,false);
});

test('another organization cannot read data or mutate administrative state',async()=>{
 await denied(query(other,org,'roster'));
 await denied(query(owner,elsewhere,'dashboard'));
 await denied(query(other,org,'search',{q:'Rivers'}));
 await denied(command(other,org,'org_update',{name:'Outside alteration'}));
 await denied(command(guest,org,'member_update',{id:guestId,clearance:5}));
 await denied(command(guest,org,'role_save',{name:'Unauthorized',permissions:['record.publish']}));
 await denied(command(guest,org,'transfer',{id:guestId,confirm:'SYN'}));
 await assert.rejects(db.transaction(async tx=>{
   await tx.exec('set local role authenticated');
   await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[guest]);
   await tx.exec('update ops.audit set reason = null');
 }),error=>error.code==='42501');
 await assert.rejects(rpc(db,null,'ops_query',{org,action:'dashboard'}),error=>error.code==='42501');
});

test('classified records, sections, retries, attachments and revocation stay private',async()=>{
 const exposed=await command(owner,org,'record_save',{kind:'document',title:'Shared review',body:'Rosters and safe supplies',state:'Published',clearance:0});
 const hidden=await command(owner,org,'record_save',{kind:'document',title:'Nightfile Omega',body:'Confidential appendix',state:'Published',clearance:4});
 const section=await command(owner,org,'section_save',{id:exposed.id,title:'Amber compartment',body:'Protected section text',clearance:4});
 await command(owner,org,'attachment_save',{id:exposed.id,section:section.section,file_name:'brief.txt',mime:'text/plain',data:Buffer.from('protected file').toString('base64')});
 const ownerDoc=await query(owner,org,'detail',{id:exposed.id});
 const file=ownerDoc.attachments[0].id;
 assert.equal(ownerDoc.sections.length,1);
 assert.equal((await query(guest,org,'detail',{id:exposed.id})).sections.length,0);
 assert.equal((await query(guest,org,'detail',{id:exposed.id})).attachments.length,0);
 await denied(query(guest,org,'attachment',{id:file}));
 await denied(query(guest,org,'detail',{id:hidden.id}));
 assert.deepEqual(await query(guest,org,'search',{q:'Nightfile'}),[]);
 assert.equal((await query(guest,org,'search',{q:'safe supplies'}))[0].id,exposed.id);
 await command(owner,org,'member_update',{id:guestId,clearance:4});
 assert.equal((await query(guest,org,'detail',{id:hidden.id})).body,'Confidential appendix');
 assert.equal((await query(guest,org,'attachment',{id:file})).file_name,'brief.txt');
 await command(owner,org,'record_access',{id:hidden.id,personnel:guestId,state:'allow'});
 await command(owner,org,'record_access',{id:hidden.id,personnel:guestId,state:'deny'});
 await denied(query(guest,org,'detail',{id:hidden.id}));
 await command(owner,org,'member_update',{id:guestId,clearance:0});
 await denied(query(guest,org,'attachment',{id:file}));
 const revision=await command(owner,org,'record_save',{id:exposed.id,version:1,title:'Shared review revised',state:'Published',body:'New text'});
 assert.equal(revision.version,2);
 await denied(command(owner,org,'record_save',{id:exposed.id,version:1,title:'Stale text'}));
 assert.equal((await query(owner,org,'version',{id:exposed.id,version:1})).body,'Rosters and safe supplies');
});

test('role scope, incident notifications, and terminal-backed search only see authorized data',async()=>{
 const ownerCfg=await query(owner,org,'config');
 const site=ownerCfg.units.find(x=>x.kind==='facility');
 const role=await command(owner,org,'role_save',{name:'Facility operations',permissions:['operations.manage','facilities.manage']});
 await command(owner,org,'role_assign',{id:guestId,role:role.id,scope:site.id});
 assert.ok((await query(guest,org,'config')).permissions.includes('operations.manage'));
 await denied(command(guest,org,'record_save',{kind:'incident',title:'Unscoped order',state:'Active'}));
 const old=await query(owner,org,'signal');
 const incident=await command(guest,org,'record_save',{kind:'incident',title:'Containment drill',clearance:0,facility:site.id,state:'Active',facility_state:'Lockdown'});
 assert.ok(await query(owner,org,'signal')>old);
 assert.equal((await query(owner,org,'dashboard')).incidents,1);
 assert.equal((await query(owner,org,'config')).units.find(x=>x.id===site.id).state,'Lockdown');
 assert.equal((await query(owner,org,'inbox')).some(x=>x.record===incident.id),true);
 await denied(query(other,org,'detail',{id:incident.id}));
 await command(guest,org,'record_save',{id:incident.id,version:1,state:'Resolved',facility_state:'Operational'});
 assert.equal((await query(owner,org,'dashboard')).incidents,0);
});

test('realtime policy exposes only the caller’s signal and private channels do not leak',async()=>{
 const privateChannel=await command(owner,org,'unit_save',{kind:'channel',name:'Private liaison',details:{visibility:'private',slow:5}});
 await command(owner,org,'record_save',{kind:'message',channel:privateChannel.id,body:'Private discussion'});
 assert.equal((await query(guest,org,'config')).units.some(x=>x.id===privateChannel.id),false);
 assert.deepEqual(await query(guest,org,'search',{q:'Private discussion'}),[]);
 await denied(command(guest,org,'record_save',{kind:'message',channel:privateChannel.id,body:'Unauthorized message'}));
 const rows=await db.transaction(async tx=>{
   await tx.exec('set local role authenticated');await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[guest]);
   return (await tx.query('select org,user_id from public.ops_signals')).rows;
 });
 assert.deepEqual(rows,[{org,user_id:guest}]);
});

test('events, governance, audit, unit metadata, invitations and ownership transitions',async()=>{
 const event=await command(owner,org,'record_save',{kind:'event',title:'Evacuation drill',state:'Scheduled'});
 await command(guest,org,'rsvp',{id:event.id,state:'going'});
 assert.equal((await query(owner,org,'detail',{id:event.id})).rsvpCount,1);
 const proposal=await command(owner,org,'record_save',{kind:'proposal',title:'Adopt new schedule',details:{threshold:60}});
 await command(owner,org,'vote',{id:proposal.id,state:'yes'});
 await command(owner,org,'record_save',{id:proposal.id,version:1,state:'Adopted'});
 const training=await command(owner,org,'unit_save',{kind:'training',name:'Orientation'});
 await command(owner,org,'qualify',{id:guestId,training:training.id});
 assert.equal((await query(guest,org,'profile_history',{id:guestId})).length,1);
 const token=await command(owner,org,'invite_create',{label:'Revocable'});
 await command(owner,org,'invite_revoke',{id:token.id});
 assert.match((await rpc(db,other,'ops_join',{code:token.code,character:'Outside'})).error,/unavailable/i);
 assert.ok((await query(owner,org,'audit')).length);
 await command(owner,org,'transfer',{id:guestId,confirm:'SYN'});
 assert.equal((await query(guest,org,'config')).owner,true);
 assert.equal((await query(owner,org,'config')).owner,false);
 assert.equal(await rpc(db,owner,'ops_can_delete'),true);
 assert.equal(await rpc(db,guest,'ops_can_delete'),false);
});
