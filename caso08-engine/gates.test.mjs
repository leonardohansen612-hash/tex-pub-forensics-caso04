import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=dirname(fileURLToPath(import.meta.url));
const doc=(id,channel,text,app)=>({id,title:id,channel,text,app});
test('synthetic: device and lab gates prevent evidence leaks and chapter bypass',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'forensic-gates-'));const port=19768;
 const config={title:'Synthetic QA',briefing:'Demo',device:{label:'Demo device',owner:'Fiction',availableStage:2,pin:'0098',requiredPrint:'DEMO-P',prompt:'Synthetic prompt',hint:'Read the fixture'},lab:{availableStage:3,pin:'0780',requiredPrint:'DEMO-L',documentId:'DEMO-R',prompt:'Synthetic lab',hint:'Read the fixture'},stages:[
 {title:'One',code:'0012',challenge:'Demo',documents:[doc('DEMO-A','archive','Synthetic clue')],hints:[]},
 {title:'Two',code:'1234',challenge:'Demo',documents:[doc('DEMO-P','print','Synthetic custody'),doc('DEMO-F','phone','SECRET SYNTHETIC PHONE','Mensagens')],hints:[]},
 {title:'Three',code:'2345',challenge:'Demo',documents:[doc('DEMO-L','print','Synthetic lab document'),doc('DEMO-R','forensic','SECRET SYNTHETIC REPORT')],hints:[]},
 {title:'Final',code:null,challenge:'Demo',documents:[],hints:[]}]};
 const file=join(dir,'config.json');await writeFile(file,JSON.stringify(config));
 const proc=spawn(process.execPath,[join(root,'server.mjs')],{env:{...process.env,CASE_CONFIG:file,STATE_FILE:join(dir,'state.json'),ADMIN_KEY:'demo-admin-test-key',JOIN_KEY:'demo-join-key',PORT:String(port)},stdio:['ignore','pipe','pipe']});
 try {
 await new Promise((resolve,reject)=>{proc.stdout.once('data',resolve);proc.once('exit',c=>reject(Error('server exited '+c)));proc.once('error',reject)});
 function client(){let cookie='';return async(path,body)=>{const r=await fetch('http://127.0.0.1:'+port+'/api/'+path,{method:body?'POST':'GET',headers:{'content-type':'application/json',cookie},body:body?JSON.stringify(body):undefined});if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];return {status:r.status,data:await r.json()}}}
 const p=client(),q=client(),a=client();
 await p('login',{role:'player',key:'demo-join-key',name:'A'});await q('login',{role:'player',key:'demo-join-key',name:'B'});await a('login',{role:'admin',key:'demo-admin-test-key'});
 assert.equal((await p('device-unlock',{code:'0098'})).status,409);
 await p('unlock',{code:'0012'});let v=(await p('view')).data;
 assert.equal(v.device.state,'locked');assert.equal(v.device.pin,undefined);assert.ok(!JSON.stringify(v).includes('SECRET SYNTHETIC PHONE'));
 assert.equal((await p('device-unlock',{code:'0098'})).status,409);
 async function deliver(id){await p('request',{id});let t=(await a('central')).data.teams.find(t=>t.name==='A');assert.equal((await a('deliver',{teamId:t.id,id})).status,200)}
 await deliver('DEMO-P');assert.equal((await p('unlock',{code:'1234'})).status,409);assert.equal((await p('device-unlock',{code:'98'})).status,400);
 v=(await p('device-unlock',{code:'0098'})).data;assert.equal(v.device.state,'open');assert.ok(v.documents.some(d=>d.app==='Mensagens'));assert.equal((await q('view')).data.device.state,'unavailable');
 await p('unlock',{code:'1234'});v=(await p('view')).data;assert.equal(v.lab.state,'locked');assert.ok(!JSON.stringify(v).includes('SECRET SYNTHETIC REPORT'));assert.ok(v.archive.some(d=>d.id==='DEMO-F'));
 await deliver('DEMO-L');assert.equal((await p('unlock',{code:'2345'})).status,409);assert.equal((await p('lab-unlock',{code:'780'})).status,400);v=(await p('lab-unlock',{code:'0780'})).data;assert.ok(v.documents.some(d=>d.id==='DEMO-R'));assert.equal((await p('unlock',{code:'2345'})).status,200);
 }finally{proc.kill();await new Promise(r=>proc.once('exit',r));await rm(dir,{recursive:true,force:true})}
});
