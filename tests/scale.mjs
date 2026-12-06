import {openDatabase,rpc} from '../server/db.mjs';
const db=await openDatabase();
try{
 const [{id:user}]=(await db.query("insert into auth.users(email) values('scale-owner@example.test') returning id")).rows;
 const {id:org}=await rpc(db,user,'ops_create',{name:'Scale fixture',code:'SCALE',template:'blank',character:'Synthetic Owner'});
 await db.query("insert into auth.users(email) select 'scale-'||x||'@example.test' from generate_series(1,5000) x");
 await db.query("insert into ops.members(org,user_id,character,status) select $1,id,'Analyst '||row_number()over(order by email),'active' from auth.users where id<>$2",[org,user]);
 await db.query("insert into ops.records(org,kind,title,body,state,author,clearance) select $1,'document','Dossier '||n,case when n%100=0 then 'Synthetic calibration result' else 'Routine review' end,'Published',$2,n%6 from generate_series(1,10000) n",[org,user]);
 await db.exec('analyze ops.records; analyze ops.members;');
 const pages={roster:{limit:26},records:{kind:'document',limit:26},search:{q:'calibration',limit:20},dashboard:{}};
 const output={members:5001,records:10000,engine:'local PGlite PostgreSQL',operations:{}};
 for(const [action,params] of Object.entries(pages)){
  const results=[];
  await rpc(db,user,'ops_query',{action,org,...params});
  for(let iteration=0;iteration<15;iteration++){
   const start=performance.now();
   await rpc(db,user,'ops_query',{action,org,...params});
   results.push(performance.now()-start);
  }
  results.sort((a,b)=>a-b);output.operations[action]={medianMs:Number(results[7].toFixed(2)),p95Ms:Number(results[14].toFixed(2))};
 }
 console.log(JSON.stringify(output,null,2));
}finally{await db.close();}
