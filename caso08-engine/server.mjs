import {createServer} from 'node:http';
import {readFile,writeFile,rename} from 'node:fs/promises';
import {randomUUID,timingSafeEqual,randomBytes,createHash} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const root=dirname(fileURLToPath(import.meta.url));
const config=JSON.parse(await readFile(process.env.CASE_CONFIG||resolve(root,'demo.json'),'utf8'));
const adminKey=process.env.ADMIN_KEY;
const joinKey=process.env.JOIN_KEY;
if(!adminKey||!joinKey||adminKey.length<12||joinKey.length<8)throw Error('Set independent ADMIN_KEY (12+ chars) and JOIN_KEY (8+ chars)');
if(!Array.isArray(config.stages)||config.stages.length<2||config.stages.slice(0,-1).some(s=>!/^\d{4}$/.test(s.code)))throw Error('Invalid case configuration');
const dbFile=resolve(process.env.STATE_FILE||'case-state.json');
let db={teams:{},sessions:{}};
try{db=JSON.parse(await readFile(dbFile,'utf8'))}catch(e){if(e.code!=='ENOENT')throw e}
const save=async()=>{await writeFile(dbFile+'.tmp',JSON.stringify(db),{mode:0o600});await rename(dbFile+'.tmp',dbFile)};
const same=(a,b)=>typeof a==='string'&&Buffer.byteLength(a)===Buffer.byteLength(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const stages=config.stages;
const mediaRoot=process.env.MEDIA_DIR?resolve(process.env.MEDIA_DIR):null;
const safeAsset=(v)=>typeof v==='string'&&/^[A-Za-z0-9_-]+\.(pdf|png|jpg|jpeg)$/.test(v);
const assetURL=(d,kind)=>mediaRoot&&safeAsset(d[kind])?'/api/asset/'+encodeURIComponent(d.id)+'/'+kind:null;

const device=config.device||null;
if(device&&(!Number.isInteger(device.availableStage)||device.availableStage<1||device.availableStage>=stages.length||!/^\d{4}$/.test(device.pin)||!stages[device.availableStage-1].documents.some(d=>d.id===device.requiredPrint&&d.channel==='print')))throw Error('Invalid device configuration');
const lab=config.lab||null;
if(lab&&(!Number.isInteger(lab.availableStage)||lab.availableStage<1||lab.availableStage>=stages.length||!/^\d{4}$/.test(lab.pin)||!stages[lab.availableStage-1].documents.some(d=>d.id===lab.requiredPrint&&d.channel==='print')||!stages[lab.availableStage-1].documents.some(d=>d.id===lab.documentId&&d.channel==='forensic')))throw Error('Invalid lab configuration');
const labReady=t=>Boolean(lab&&t.stage+1>=lab.availableStage);
const labOpen=t=>!lab||Boolean(t.labOpen);
const deviceOpen=t=>!device||Boolean(t.deviceOpen);
const deviceReady=t=>Boolean(device&&t.stage+1>=device.availableStage);
const hash=s=>createHash('sha256').update(s).digest('hex');
const token=()=>randomBytes(8).toString('hex').toUpperCase();
const loginAttempts=new Map();
const log=(t,event,details={})=>{(t.log??=[]).push({at:new Date().toISOString(),event,...details})};
const cookieId=req=>(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('caseSession='))?.slice(12);
const cookie=(id,maxAge=86400)=>'caseSession='+id+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+maxAge+(process.env.COOKIE_SECURE==='1'?'; Secure':'');
function session(req){const sid=cookieId(req);const v=sid&&db.sessions[sid];return v&&(!v.expires||v.expires>Date.now())?v:null}
const json=(res,n,obj,headers={})=>{res.writeHead(n,{'content-type':'application/json; charset=utf-8','cache-control':'no-store',...headers});res.end(JSON.stringify(obj))};
const fail=(res,n,error)=>json(res,n,{error});
const body=async(req)=>{let s='';for await(const c of req){s+=c;if(s.length>16000)throw Error('Request too large')}return JSON.parse(s||'{}')};
const closedAt=()=>db.closedAt||null;
const finishedAt=t=>t.accusation?.at||closedAt();
const elapsedMs=t=>Math.max(0,Date.parse(finishedAt(t)||new Date().toISOString())-Date.parse(t.startedAt));
function ranking(){
 const list=Object.values(db.teams).filter(t=>t.accusation&&Number.isInteger(t.score)).sort((a,b)=>b.score-a.score||(a.totalHints||0)-(b.totalHints||0)||elapsedMs(a)-elapsedMs(b)||a.name.localeCompare(b.name,'pt-BR'));
 let rank=0;return list.map((t,i)=>{if(i===0||t.score!==list[i-1].score||(t.totalHints||0)!==(list[i-1].totalHints||0)||elapsedMs(t)!==elapsedMs(list[i-1]))rank=i+1;return {rank,name:t.name,score:t.score,hints:t.totalHints||0,elapsedMs:elapsedMs(t)}});
}
const publicView=t=>{const s=stages[t.stage];const docs=(stage,index)=>stage.documents.filter(d=>(d.channel!=='phone'||deviceOpen(t))&&(!lab||d.id!==lab.documentId||labOpen(t))).map(d=>({id:d.id,title:d.title,channel:d.channel,app:d.app||null,media:d.channel!=='print'||t.delivered.includes(d.id)?assetURL(d,'media'):null,text:d.channel!=='print'||t.delivered.includes(d.id)?d.text:null,status:t.delivered.includes(d.id)?'entregue':t.pending.includes(d.id)?'solicitado':'disponível',chapter:index+1}));return {title:config.title,closedAt:closedAt(),finishedAt:finishedAt(t),elapsedMs:elapsedMs(t),device:device?{state:deviceOpen(t)?'open':deviceReady(t)?'locked':'unavailable',label:deviceReady(t)?device.label:null,owner:deviceReady(t)?device.owner:null,prompt:deviceReady(t)&&!deviceOpen(t)?device.prompt:null,hint:t.deviceHint&&!deviceOpen(t)?device.hint:null}:null,lab:lab?{state:labOpen(t)?'open':labReady(t)?'locked':'unavailable',prompt:labReady(t)&&!labOpen(t)?lab.prompt:null,hint:t.labHint&&!labOpen(t)?lab.hint:null}:null,team:t.name,stage:t.stage+1,total:stages.length,briefing:t.stage===0?config.briefing:null,chapter:s.title,challenge:s.challenge,documents:docs(s,t.stage),archive:stages.slice(0,t.stage).flatMap(docs),startedAt:t.startedAt,score:t.score??null,notes:t.notes||'',accusation:t.accusation,hint:t.hints? s.hints?.[Math.min(t.hints-1,(s.hints?.length||1)-1)]:null,complete:t.stage===stages.length-1}};
let queue=Promise.resolve();
async function handle(req,res){
 const url=new URL(req.url,'http://localhost');
 if(req.method==='GET'&&url.pathname==='/brand.png'&&process.env.BRAND_FILE){res.writeHead(200,{'content-type':'image/png','cache-control':'no-store'});return res.end(await readFile(resolve(process.env.BRAND_FILE)))}
 if(req.method==='GET'&&['/','/central','/app.js','/style.css'].includes(url.pathname)){
  const f=url.pathname==='/'||url.pathname==='/central'?'index.html':url.pathname.slice(1);const type=f.endsWith('.js')?'text/javascript':f.endsWith('.css')?'text/css':'text/html';
  res.writeHead(200,{'content-type':type+'; charset=utf-8','cache-control':'no-store'});return res.end(await readFile(resolve(root,f)));
 }
 if(req.method==='POST'&&url.pathname==='/api/login'){
  const b=await body(req);const isAdmin=b.role==='admin';const ip=req.socket.remoteAddress||'local';const recent=(loginAttempts.get(ip)||[]).filter(x=>Date.now()-x<60000);loginAttempts.set(ip,recent);if(recent.length>=30)return fail(res,429,'Muitas tentativas. Aguarde um minuto.');if(!same(b.key,isAdmin?adminKey:joinKey)){recent.push(Date.now());return fail(res,403,'Chave inválida')}
  const id=randomUUID();let teamId=null,recovery=null;
  if(!isAdmin){
   if(b.recovery){const h=hash(String(b.recovery).trim().toUpperCase());const found=Object.entries(db.teams).find(([_,t])=>t.recoveryHash===h);if(!found){recent.push(Date.now());return fail(res,403,'Código de retomada inválido')}teamId=found[0];log(found[1],'resume');}
   else {if(closedAt())return fail(res,409,'Investigação encerrada');const name=String(b.name||'').trim().slice(0,60);if(!name)return fail(res,400,'Informe a equipe');if(Object.values(db.teams).some(t=>t.name.toLocaleLowerCase()===name.toLocaleLowerCase()))return fail(res,409,'Equipe já existe. Use seu código de retomada.');teamId=randomUUID();recovery=token();db.teams[teamId]={name,stage:0,pending:[],delivered:[],notes:'',hints:0,totalHints:0,accusation:null,recoveryHash:hash(recovery),startedAt:new Date().toISOString(),log:[]};log(db.teams[teamId],'join');}
  }
  db.sessions[id]={role:isAdmin?'admin':'player',teamId,expires:Date.now()+86400000};await save();return json(res,200,{ok:true,recovery},{'set-cookie':cookie(id)});
 }
 const sess=session(req);if(!sess)return fail(res,401,'Faça login');
 if(req.method==='GET'&&url.pathname.startsWith('/api/asset/')){
  const m=/^\/api\/asset\/([A-Za-z0-9_-]+)\/(printFile|media)$/.exec(url.pathname);
  if(!m||!mediaRoot)return fail(res,404,'Arquivo indisponível');
  const [,id,kind]=m;
  let d;
  if(sess.role==='admin'){d=stages.flatMap(s=>s.documents).find(x=>x.id===id)}
  else if(kind==='media'){
    const t=db.teams[sess.teamId];
    d=stages.slice(0,t.stage+1).flatMap(s=>s.documents).find(x=>x.id===id&&(x.channel!=='print'||t.delivered.includes(x.id))&&(x.channel!=='phone'||deviceOpen(t))&&(!lab||x.id!==lab.documentId||labOpen(t)));
  }
  if(!d||!safeAsset(d[kind]))return fail(res,404,'Arquivo indisponível');
  let bytes;try{bytes=await readFile(resolve(mediaRoot,d[kind]))}catch{return fail(res,404,'Arquivo indisponível')}
  const type=d[kind].endsWith('.pdf')?'application/pdf':d[kind].endsWith('.png')?'image/png':'image/jpeg';
  res.writeHead(200,{'content-type':type,'cache-control':'no-store','x-content-type-options':'nosniff','content-disposition':'inline'});return res.end(bytes);
 }
 if(url.pathname==='/api/logout'&&req.method==='POST'){delete db.sessions[cookieId(req)];await save();return json(res,200,{ok:true},{'set-cookie':cookie('',0)})}
 if(sess.role==='player'){
  if(['/api/central','/api/deliver','/api/score','/api/reissue','/api/close','/api/finalize'].includes(url.pathname))return fail(res,403,'Acesso não permitido');
  const t=db.teams[sess.teamId];const s=stages[t.stage];
  if(req.method==='GET'&&url.pathname==='/api/view')return json(res,200,publicView(t));
  if(req.method!=='POST')return fail(res,404,'Não encontrado');
  if(closedAt())return fail(res,409,'Investigação encerrada pela organização');
  const b=await body(req);
  if(url.pathname==='/api/request'){const d=s.documents.find(d=>d.id===b.id&&d.channel==='print');if(!d)return fail(res,400,'Documento indisponível');if(!t.pending.includes(d.id)&&!t.delivered.includes(d.id)){t.pending.push(d.id);log(t,'print_requested',{id:d.id})}}
  else if(url.pathname==='/api/device-hint'){if(!deviceReady(t)||deviceOpen(t))return fail(res,409,'Extração indisponível');if(!t.deviceHint){t.deviceHint=true;t.totalHints=(t.totalHints||0)+1;log(t,'device_hint')}}
  else if(url.pathname==='/api/device-unlock'){
   if(!deviceReady(t))return fail(res,409,'Extração indisponível nesta fase');
   if(deviceOpen(t))return json(res,200,publicView(t));
   if(!t.delivered.includes(device.requiredPrint))return fail(res,409,'Solicite e receba o termo de custódia');
   if(t.deviceRetryAt&&Date.now()<t.deviceRetryAt)return fail(res,429,'Aguarde antes de tentar novamente');
   if(!same(b.code,device.pin)){t.deviceWrong=(t.deviceWrong||0)+1;if(t.deviceWrong%5===0)t.deviceRetryAt=Date.now()+15000;await save();return fail(res,400,'Código de recuperação incorreto')}
   t.deviceOpen=true;log(t,'device_unlocked');
  }
  else if(url.pathname==='/api/lab-hint'){if(!labReady(t)||labOpen(t))return fail(res,409,'Análise indisponível');if(!t.labHint){t.labHint=true;t.totalHints=(t.totalHints||0)+1;log(t,'lab_hint')}}
  else if(url.pathname==='/api/lab-unlock'){
   if(!labReady(t))return fail(res,409,'Análise indisponível nesta fase');
   if(labOpen(t))return json(res,200,publicView(t));
   if(!t.delivered.includes(lab.requiredPrint))return fail(res,409,'Aguarde o termo de posse impresso');
   if(t.labRetryAt&&Date.now()<t.labRetryAt)return fail(res,429,'Aguarde antes de tentar novamente');
   if(!same(b.code,lab.pin)){t.labWrong=(t.labWrong||0)+1;if(t.labWrong%5===0)t.labRetryAt=Date.now()+15000;await save();return fail(res,400,'Protocolo pericial incorreto')}
   t.labOpen=true;log(t,'lab_unlocked');
  }
  else if(url.pathname==='/api/unlock'){if(labReady(t)&&!labOpen(t))return fail(res,409,'Solicite o laudo na Central Forense');if(deviceReady(t)&&!deviceOpen(t))return fail(res,409,'Conclua a recuperação do dispositivo no GrayKey');if(t.stage===stages.length-1)return fail(res,400,'Código incorreto');if(t.retryAt&&Date.now()<t.retryAt)return fail(res,429,'Aguarde antes de tentar novamente');if(!same(b.code,s.code)){t.wrong=(t.wrong||0)+1;if(t.wrong%5===0)t.retryAt=Date.now()+15000;await save();return fail(res,400,'Código incorreto')};if(s.documents.some(d=>d.channel==='print'&&!t.delivered.includes(d.id)))return fail(res,409,'Aguarde a entrega das evidências');log(t,'chapter_completed',{chapter:t.stage+1});t.stage++;t.hints=0;t.wrong=0}
  else if(url.pathname==='/api/hint'){const prev=t.hints;t.hints=Math.min(t.hints+1,s.hints?.length||0);if(t.hints>prev){t.totalHints=(t.totalHints||0)+1;log(t,'hint',{chapter:t.stage+1,number:t.hints})}}
  else if(url.pathname==='/api/notes'){t.notes=String(b.notes||'').slice(0,12000)}
  else if(url.pathname==='/api/accuse'){if(t.stage!==stages.length-1||t.accusation)return fail(res,400,'Acusação indisponível');if(['identity','author','motive','evidence'].some(k=>typeof b[k]!=='string'||!b[k].trim()))return fail(res,400,'Preencha todas as conclusões');t.accusation={identity:b.identity,author:b.author,motive:b.motive,evidence:b.evidence,at:new Date().toISOString()};log(t,'accusation')}
  else return fail(res,404,'Não encontrado');
  await save();return json(res,200,publicView(t));
 }
 if(sess.role==='admin'){
  if(req.method==='GET'&&url.pathname==='/api/central')return json(res,200,{title:config.title,closedAt:closedAt(),finalizedAt:db.finalizedAt||null,ranking:closedAt()?ranking():[],unscored:Object.values(db.teams).filter(t=>t.accusation&&t.score==null).length,teams:Object.entries(db.teams).map(([id,t])=>({id,name:t.name,stage:t.stage+1,total:stages.length,hints:t.hints,device:device?deviceOpen(t)?'open':deviceReady(t)?'locked':'unavailable':null,lab:lab?labOpen(t)?'open':labReady(t)?'locked':'unavailable':null,totalHints:t.totalHints||0,startedAt:t.startedAt,finishedAt:finishedAt(t),elapsedMs:elapsedMs(t),score:t.score??null,accusation:t.accusation,pending:t.pending.map(docId=>{const d=stages[t.stage].documents.find(d=>d.id===docId);return {id:docId,title:d?.title,text:d?.text,printFile:d?assetURL(d,'printFile'):null}}),delivered:t.delivered,available:stages[t.stage].documents.filter(d=>d.channel==='print'&&!t.delivered.includes(d.id)).map(d=>({id:d.id,title:d.title,text:d.text,printFile:assetURL(d,'printFile')})),log:t.log||[]}))});
  if(req.method==='POST'&&url.pathname==='/api/close'){const b=await body(req);if(b.confirm!==true)return fail(res,400,'Confirme o encerramento');if(!closedAt()){db.closedAt=new Date().toISOString();await save()}return json(res,200,{ok:true,closedAt:closedAt()})}
  if(req.method==='POST'&&url.pathname==='/api/deliver'){if(closedAt())return fail(res,409,'Investigação encerrada');const b=await body(req),t=db.teams[b.teamId];if(!t)return fail(res,404,'Equipe não encontrada');const d=stages[t.stage].documents.find(d=>d.id===b.id&&d.channel==='print');if(!d||t.delivered.includes(d.id)||(!t.pending.includes(d.id)&&b.manual!==true))return fail(res,409,'Pedido inexistente ou entregue');t.pending=t.pending.filter(id=>id!==d.id);if(!t.delivered.includes(d.id))t.delivered.push(d.id);log(t,b.manual?'manual_delivery':'print_delivered',{id:d.id});await save();return json(res,200,{ok:true})}
  if(req.method==='POST'&&url.pathname==='/api/finalize'){const b=await body(req);if(b.confirm!==true)return fail(res,400,'Confirme a classificação');if(!closedAt())return fail(res,409,'Encerre a investigação primeiro');if(Object.values(db.teams).some(t=>t.accusation&&t.score==null))return fail(res,409,'Pontue todas as acusações antes de finalizar');if(!db.finalizedAt){db.finalizedAt=new Date().toISOString();await save()}return json(res,200,{ok:true,finalizedAt:db.finalizedAt})}
  if(req.method==='POST'&&url.pathname==='/api/score'){if(db.finalizedAt)return fail(res,409,'Classificação finalizada');const b=await body(req),t=db.teams[b.teamId];if(!t?.accusation||!Number.isInteger(b.score)||b.score<0||b.score>10)return fail(res,400,'Pontuação inválida');t.score=b.score;log(t,'scored',{score:b.score});await save();return json(res,200,{ok:true})}
  if(req.method==='POST'&&url.pathname==='/api/reissue'){const b=await body(req),t=db.teams[b.teamId];if(!t)return fail(res,404,'Equipe não encontrada');const recovery=token();t.recoveryHash=hash(recovery);log(t,'recovery_reissued');await save();return json(res,200,{recovery})}
 }
 return fail(res,403,'Acesso não permitido');
}
const server=createServer((req,res)=>{const work=()=>handle(req,res).catch(e=>{console.error('Request failed',e.message);if(!res.headersSent)fail(res,400,'Não foi possível processar');else res.end()});queue=queue.then(work,work)});
server.listen(Number(process.env.PORT||8787),process.env.HOST||'127.0.0.1',()=>console.log('Game server ready'));
