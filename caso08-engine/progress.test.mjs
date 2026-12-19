import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createGame} from './progress.mjs';
const codes=['0012','1234','2345','0034','3456','4567','5678'];
const stages=[{documents:[]},{documents:['DEMO-B']},{documents:['DEMO-C']},{documents:['DEMO-D']},{documents:['DEMO-E']},{documents:['DEMO-F']},{documents:['DEMO-G']},{documents:[]}];
const setup=()=>createGame({codes,stages});
test('first code available, leading zeros required and wrong-stage code rejected',()=>{const g=setup();assert.equal(g.unlock('A',12),false);assert.equal(g.unlock('A','12'),false);assert.equal(g.unlock('A','1234'),false);assert.equal(g.unlock('A','0012'),true)});
test('print queue is stage-bound, deduplicated and supports manual fallback',()=>{const g=setup();assert.equal(g.request('A','DEMO-B'),false);g.unlock('A','0012');assert.ok(g.request('A','DEMO-B'));assert.equal(g.request('A','DEMO-B'),false);assert.equal(g.unlock('A','1234'),false);assert.ok(g.deliver('A','DEMO-B'));assert.equal(g.deliver('A','DEMO-B'),false);assert.deepEqual(g.view('A').pending,[]);assert.ok(g.unlock('A','1234'))});
test('full walkthrough, team isolation and accusation',()=>{const g=setup();assert.equal(g.accuse('A',{}),false);for(let i=0;i<codes.length;i++){for(const doc of stages[i].documents){assert.ok(g.deliver('A',doc))}assert.ok(g.unlock('A',codes[i]))}assert.equal(g.view('A').stage,7);assert.equal(g.view('B').stage,0);assert.equal(g.unlock('A','5678'),false);assert.equal(g.accuse('A',{identity:'',author:'x',motive:'x',evidence:'x'}),false);assert.ok(g.accuse('A',{identity:'x',author:'x',motive:'x',evidence:'x'}));assert.equal(g.accuse('A',{identity:'x',author:'x',motive:'x',evidence:'x'}),false)});
