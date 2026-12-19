import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=dirname(fileURLToPath(import.meta.url));
test('demo HTTP: separate roles, print queue, progression, accusation and reload',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'forensic-test-'));const port=19767;
 const proc=spawn(process.execPath,[join(root,'server.mjs')],{env:{...process.env,CASE_CONFIG:join(root,'demo.json'),STATE_FILE:join(dir,'state.json'),ADMIN_KEY:'demo-admin-test-key',JOIN_KEY:'demo-join-key',PORT:String(port)},stdio:['ignore','pipe','pipe']});
 try{
 await new Promise((resolve,reject)=>{proc.stdout.once('data',resolve);proc.once('exit',c=>reject(Error('server exited '+c)));proc.once('error',reject)});
 function client(){let cookie='';return async(path,body)=>{const r=await fetch('http://127.0.0.1:'+port+'/api/'+path,{method:body?'POST':'GET',headers:{'content-type':'application/json',cookie},body:body?JSON.stringify(body):undefined});if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];return {status:r.status,data:await r.json()}}}
 const p=client(),q=client(),a=client();
 const created=await p('login',{role:'player',key:'demo-join-key',name:'A'});assert.equal(created.status,200);assert.ok(created.data.recovery);
 assert.equal((await q('login',{role:'player',key:'demo-join-key',name:'B'})).status,200);
 assert.equal((await a('login',{role:'admin',key:'demo-admin-test-key'})).status,200);
 assert.equal((await p('central')).status,403);assert.equal((await p('unlock',{code:'12'})).status,400);
 assert.equal((await p('view')).data.code,undefined);
 assert.equal((await p('unlock',{code:'0012'})).status,200);const re=client();assert.equal((await re('login',{role:'player',key:'demo-join-key',recovery:created.data.recovery})).status,200);assert.equal((await re('view')).data.stage,2);assert.equal((await re('view')).data.archive[0].id,'DEMO-A');
 assert.equal((await p('unlock',{code:'1234'})).status,409);
 assert.equal((await p('view')).data.documents[0].text,null);
 assert.equal((await p('request',{id:'DEMO-B'})).status,200);await p('request',{id:'DEMO-B'});
 const team=(await a('central')).data.teams.find(t=>t.name==='A');assert.equal(team.pending.length,1);
 assert.equal((await a('deliver',{teamId:team.id,id:'DEMO-B'})).status,200);
 assert.equal((await a('deliver',{teamId:team.id,id:'DEMO-B'})).status,409);
 assert.equal((await p('unlock',{code:'1234'})).status,200);
 assert.equal((await q('view')).data.stage,1);
 assert.equal((await p('accuse',{identity:'demo',author:'demo',motive:'demo',evidence:'demo'})).status,200);
 assert.ok((await a('central')).data.teams.find(t=>t.name==='A').accusation);assert.equal((await a('score',{teamId:team.id,score:9})).status,200);assert.equal((await p('view')).data.score,9);await p('logout',{});assert.equal((await p('view')).status,401);
 assert.equal((await fetch('http://127.0.0.1:'+port+'/demo.json')).status,401);
 }finally{proc.kill();await new Promise(r=>proc.once('exit',r));await rm(dir,{recursive:true,force:true})}
});
