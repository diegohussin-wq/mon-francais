import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {chapterQuestions,quickQuestions,chapterStatus,mergeEvents,cardSchedule,shuffleQuizQuestions} from '../public/engine.js';const data=JSON.parse(readFileSync(new URL('../public/catalog.json',import.meta.url)));
test('48 chapters and all references present',()=>{assert.equal(data.units.length,48);assert.equal(data.grammar.length,130);assert.equal(data.assessment.length,134);for(let u of data.units){for(let slug of u.grammar_points)assert.ok(data.grammar.some(x=>x.slug===slug),slug);for(let id of u.vocabulary_set_ids)assert.ok(data.vocabulary.some(x=>x.id===id),id)}});
test('each chapter has review, correct options, no duplicated IDs',()=>{for(let u of data.units){let qs=quickQuestions(data,u);assert.ok(qs.length>=5,u.id);assert.ok(chapterQuestions(data,u).length>=qs.length);assert.equal(qs.length,new Set(qs.map(q=>q.id)).size);for(let q of qs){assert.ok(q.options.includes(q.correct));assert.equal(q.options.length,new Set(q.options).size)}}});
test('merge deduplicates events and preserves newest chapter result',()=>{let e=(id,at,score)=>({id,at,type:'chapter',key:'a1',value:{score,passed:score>=.8}});let one=e('a',1,.4),two=e('b',2,.9);assert.deepEqual(chapterStatus(mergeEvents([two,one],[one]),'a1'),two.value);assert.equal(mergeEvents([one],[one,two]).length,2)});
test('spaced review increases intervals',()=>{let a={id:'a',at:0,type:'review',key:'k',value:5};assert.equal(cardSchedule([a],'k',0).interval,1);assert.equal(cardSchedule([a,{...a,id:'b',at:86400000}],'k',86400000).interval,6)});

test('quiz randomises predictable answer positions while retaining IDs and correct answers',()=>{
 const all=data.units.flatMap(u=>chapterQuestions(data,u));
 for(const group of [all.filter(q=>q.question==='Qual frase está correta?'),all.filter(q=>q.skill==='listening')]){
  assert.ok(group.length>100);
  assert.ok(new Set(group.map(q=>q.options.indexOf(q.correct))).size>=2);
  const a=shuffleQuizQuestions(group,1234),b=shuffleQuizQuestions(group,8675);
  const pos=qs=>new Map(qs.map(q=>[q.id,q.options.indexOf(q.correct)]));
  const original=pos(a),other=pos(b);
  assert.ok(a.some(q=>original.get(q.id)!==other.get(q.id)));
  assert.deepEqual(a.map(q=>q.id).sort(),b.map(q=>q.id).sort());
  assert.ok(b.every(q=>q.options.includes(q.correct)));
 }
});
