import {createServer} from 'node:http';
import {readFile,writeFile,rename} from 'node:fs/promises';
import {randomUUID,timingSafeEqual} from 'node:crypto';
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
function session(req){const sid=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('caseSession='))?.slice(12);return sid&&db.sessions[sid]}
const json=(res,n,obj,headers={})=>{res.writeHead(n,{'content-type':'application/json; charset=utf-8','cache-control':'no-store',...headers});res.end(JSON.stringify(obj))};
const fail=(res,n,error)=>json(res,n,{error});
const body=async(req)=>{let s='';for await(const c of req){s+=c;if(s.length>16000)throw Error('Request too large')}return JSON.parse(s||'{}')};
const publicView=t=>{const s=stages[t.stage];return {title:config.title,team:t.name,stage:t.stage+1,total:stages.length,briefing:t.stage===0?config.briefing:null,chapter:s.title,challenge:s.challenge,documents:s.documents.map(d=>({id:d.id,title:d.title,channel:d.channel,text:d.channel!=='print'||t.delivered.includes(d.id)?d.text:null,status:t.delivered.includes(d.id)?'entregue':t.pending.includes(d.id)?'solicitado':'disponível'})),notes:t.notes||'',accusation:t.accusation,hint:t.hints? s.hints?.[Math.min(t.hints-1,(s.hints?.length||1)-1)]:null,complete:t.stage===stages.length-1}};
let queue=Promise.resolve();
async function handle(req,res){
 const url=new URL(req.url,'http://localhost');
 if(req.method==='GET'&&['/','/central','/app.js','/style.css'].includes(url.pathname)){
  const f=url.pathname==='/'||url.pathname==='/central'?'index.html':url.pathname.slice(1);const type=f.endsWith('.js')?'text/javascript':f.endsWith('.css')?'text/css':'text/html';
  res.writeHead(200,{'content-type':type+'; charset=utf-8','cache-control':'no-store'});return res.end(await readFile(resolve(root,f)));
 }
 if(req.method==='POST'&&url.pathname==='/api/login'){
  const b=await body(req);const isAdmin=b.role==='admin';if(!same(b.key,isAdmin?adminKey:joinKey))return fail(res,403,'Chave inválida');
  const id=randomUUID();let teamId=null;
  if(!isAdmin){const name=String(b.name||'').trim().slice(0,60);if(!name)return fail(res,400,'Informe a equipe');teamId=randomUUID();db.teams[teamId]={name,stage:0,pending:[],delivered:[],notes:'',hints:0,accusation:null};}
  db.sessions[id]={role:isAdmin?'admin':'player',teamId};await save();return json(res,200,{ok:true},{'set-cookie':'caseSession='+id+'; HttpOnly; SameSite=Strict; Path=/; Max-Age=86400'});
 }
 const sess=session(req);if(!sess)return fail(res,401,'Faça login');
 if(url.pathname==='/api/logout'&&req.method==='POST'){return json(res,200,{ok:true},{'set-cookie':'caseSession=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0'})}
 if(sess.role==='player'){
  if(['/api/central','/api/deliver'].includes(url.pathname))return fail(res,403,'Acesso não permitido');
  const t=db.teams[sess.teamId];const s=stages[t.stage];
  if(req.method==='GET'&&url.pathname==='/api/view')return json(res,200,publicView(t));
  if(req.method!=='POST')return fail(res,404,'Não encontrado');
  const b=await body(req);
  if(url.pathname==='/api/request'){const d=s.documents.find(d=>d.id===b.id&&d.channel==='print');if(!d)return fail(res,400,'Documento indisponível');if(!t.pending.includes(d.id)&&!t.delivered.includes(d.id))t.pending.push(d.id)}
  else if(url.pathname==='/api/unlock'){if(t.stage===stages.length-1||!same(b.code,s.code))return fail(res,400,'Código incorreto');if(s.documents.some(d=>d.channel==='print'&&!t.delivered.includes(d.id)))return fail(res,409,'Aguarde a entrega das evidências');t.stage++;t.hints=0}
  else if(url.pathname==='/api/hint'){t.hints=Math.min(t.hints+1,s.hints?.length||0)}
  else if(url.pathname==='/api/notes'){t.notes=String(b.notes||'').slice(0,12000)}
  else if(url.pathname==='/api/accuse'){if(t.stage!==stages.length-1||t.accusation)return fail(res,400,'Acusação indisponível');if(['identity','author','motive','evidence'].some(k=>typeof b[k]!=='string'||!b[k].trim()))return fail(res,400,'Preencha todas as conclusões');t.accusation={identity:b.identity,author:b.author,motive:b.motive,evidence:b.evidence,at:new Date().toISOString()}}
  else return fail(res,404,'Não encontrado');
  await save();return json(res,200,publicView(t));
 }
 if(sess.role==='admin'){
  if(req.method==='GET'&&url.pathname==='/api/central')return json(res,200,{title:config.title,teams:Object.entries(db.teams).map(([id,t])=>({id,name:t.name,stage:t.stage+1,total:stages.length,hints:t.hints,accusation:t.accusation,pending:t.pending.map(docId=>{const d=stages[t.stage].documents.find(d=>d.id===docId);return {id:docId,title:d?.title,text:d?.text}}),delivered:t.delivered}))});
  if(req.method==='POST'&&url.pathname==='/api/deliver'){const b=await body(req),t=db.teams[b.teamId];if(!t)return fail(res,404,'Equipe não encontrada');const d=stages[t.stage].documents.find(d=>d.id===b.id&&d.channel==='print');if(!d||!t.pending.includes(d.id))return fail(res,409,'Pedido inexistente');t.pending=t.pending.filter(id=>id!==d.id);if(!t.delivered.includes(d.id))t.delivered.push(d.id);await save();return json(res,200,{ok:true})}
 }
 return fail(res,403,'Acesso não permitido');
}
const server=createServer((req,res)=>{const work=()=>handle(req,res).catch(e=>{console.error('Request failed',e.message);if(!res.headersSent)fail(res,400,'Não foi possível processar');else res.end()});queue=queue.then(work,work)});
server.listen(Number(process.env.PORT||8787),process.env.HOST||'127.0.0.1',()=>console.log('Game server ready'));
