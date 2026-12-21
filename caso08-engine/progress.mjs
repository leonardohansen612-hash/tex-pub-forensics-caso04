// Offline state-machine prototype. Not the production game.
// Real answers must be validated on a private server, not shipped to clients.
export function createGame({codes, stages}) {
 if(codes.length!==stages.length-1||codes.some(c=>typeof c!=='string'||!/^\d{4}$/.test(c))) throw Error('Invalid configuration');
 const state=new Map();
 const ensure=id=>{if(!state.has(id))state.set(id,{stage:0,delivered:new Set(),pending:new Set(),accusation:null});return state.get(id)};
 return {
   view(id){const s=ensure(id);return {stage:s.stage,stageInfo:stages[s.stage],pending:[...s.pending],delivered:[...s.delivered],accusation:s.accusation}},
   unlock(id,code){const s=ensure(id);if(s.stage>=codes.length||typeof code!=='string'||codes[s.stage]!==code)return false;const documents=stages[s.stage].documents||[];if(documents.some(d=>!s.delivered.has(d)))return false;s.stage++;return true},
   request(id,document){const s=ensure(id);if(!(stages[s.stage].documents||[]).includes(document)||s.delivered.has(document)||s.pending.has(document))return false;s.pending.add(document);return true},
   deliver(id,document){const s=ensure(id);if(!s.pending.has(document)&&!(stages[s.stage].documents||[]).includes(document))return false;if(s.delivered.has(document))return false;s.pending.delete(document);s.delivered.add(document);return true},
   accuse(id,form){const s=ensure(id);if(s.stage!==codes.length||s.accusation||!form||[form.identity,form.author,form.motive,form.evidence].some(x=>typeof x!=='string'||!x.trim()))return false;s.accusation={...form};return true}
 };
}
