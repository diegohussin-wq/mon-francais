import test from 'node:test';
import assert from 'node:assert/strict';
import {validEvent,sanitizeEvents,parseStoredEvent,parseCursor,deltaPage} from '../public/progress.js';
const event=(type,value)=>({id:'valid-test-event-'+type,type,key:'a1-unit-1',at:Date.now(),value});
test('shared validator understands legacy and expanded exercise/assessment events',()=>{
 const attempt={unitId:'a1-unit-1',lessonId:'a1-unit-1-l1',correct:true,chosen:'Je suis',question:'Traduza: Eu sou',options:[],solution:'Je suis',detail:'Verbo être',skill:'writing',audio:null};
 const good=[event('attempt',attempt),event('attempt',{...attempt,detail:undefined,lessonId:null}),event('chapter',{score:0.8,passed:true}),event('lesson',{score:0.9,passed:true,count:10,skills:{grammar:1,listening:{score:0.8,count:5,correct:4}}}),event('diagnostic',{score:0,passed:false,count:3}),event('review',0),event('review',5),event('card',true)];
 for(const e of good)assert.equal(validEvent(e),true,e.type);
 const bad=[null,{},event('attempt',null),event('attempt',{...attempt,options:null}),event('attempt',{...attempt,chosen:3}),event('chapter',{score:2,passed:true}),event('lesson',{score:0.8,passed:'true'}),event('diagnostic',{score:0.5,passed:false,count:-1}),event('lesson',{score:1,passed:true,skills:{grammar:{score:2}}}),event('review',-1),event('review',6),event('card',1),event('unknown',true),{...good[0],id:'bad'},{...good[0],at:Infinity},{...good[0],key:''},event('attempt',{...attempt,chosen:'x'.repeat(11000)})];
 for(const e of bad)assert.equal(validEvent(e),false,JSON.stringify(e).slice(0,100));
 assert.deepEqual(sanitizeEvents([...good,...bad]),good);
 assert.deepEqual(sanitizeEvents(null),[]);
 assert.equal(parseStoredEvent('{invalid'),null);
 assert.equal(parseStoredEvent(JSON.stringify(event('attempt',null))),null);
 assert.deepEqual(parseStoredEvent(JSON.stringify(good[2])),good[2]);
});
test('cursor validation and corrupted rows do not stall pagination',()=>{
 assert.equal(parseCursor(undefined),0);assert.equal(parseCursor(null),0);assert.equal(parseCursor('24'),24);
 for(const value of ['',-1,1.5,{},[],false,NaN,Number.MAX_SAFE_INTEGER+1,'4f','-2','1.1'])assert.equal(parseCursor(value),null);
 const valid=event('card',true);
 assert.deepEqual(deltaPage([{seq:5,payload:'bad'},{seq:6,payload:JSON.stringify(valid)}],4,[valid,valid]),{events:[valid],cursor:6,hasMore:false,ack:[valid.id]});
 assert.deepEqual(deltaPage([{seq:7,payload:'bad'}],6),{events:[],cursor:7,hasMore:false,ack:[]});
 assert.deepEqual(deltaPage([],7),{events:[],cursor:7,hasMore:false,ack:[]});
});
