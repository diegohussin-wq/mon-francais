import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {lessonQuestions,matchesAnswer,sampleBySkill,resultFor} from '../public/lessons.js';
import {shuffleQuizQuestions} from '../public/engine.js';
const data=JSON.parse(readFileSync(new URL('../public/catalog.json',import.meta.url)));
test('all 32 A1–B2 chapters have six expanded micro-lessons and C1–C2 remain unchanged',()=>{
 assert.equal(data.lessons.length,192);
 assert.equal(new Set(data.lessons.map(l=>l.id)).size,192);
 for(const u of data.units){
  const ls=data.lessons.filter(l=>l.unitId===u.id);
  assert.equal(ls.length,['A1','A2','B1','B2'].includes(u.level)?6:0,u.id);
 }
});
test('each lesson contains bilingual models, reading, dialogue, active production and valid exercises',()=>{
 const all=[];
 for(const l of data.lessons){
  assert.ok(l.title&&l.objective&&l.explanation&&l.explanation.length>50,l.id);
  assert.ok(l.examples.length>=4,l.id+' examples');
  assert.equal(new Set(l.examples.map(e=>e.fr)).size,l.examples.length,l.id);
  for(const e of l.examples){assert.ok(e.fr&&e.pt&&data.audio[e.audio],l.id+' bilingual audio')}
  for(const t of [l.reading,l.dialogue])assert.ok(t.questions.length&&data.audio[t.audio],l.id);
  assert.ok(l.reading.text&&l.reading.translation,l.id);
  assert.ok(l.dialogue.lines.length>=2&&l.dialogue.lines.every(e=>e.fr&&e.pt&&e.speaker&&data.audio[e.audio]),l.id);
  for(const t of [l.writing,l.speaking])assert.ok(t.prompt&&t.model&&t.checklist.length,l.id);
  const qs=lessonQuestions(l);
  assert.ok(qs.length>=10,l.id+' only '+qs.length+' questions');
  for(const q of qs){
   assert.ok(q.id&&q.question&&q.correct&&q.answers?.length,q.id);
   if(q.options.length){assert.equal(new Set(q.options).size,q.options.length,q.id);assert.ok(q.options.includes(q.correct),q.id)}
   if(q.audio)assert.ok(data.audio[q.audio],q.id);
   if(q.type==='order')assert.ok(q.tokens.length>=3,q.id);
  }
  assert.ok(qs.some(q=>q.skill==='reading')&&qs.some(q=>q.skill==='listening')&&qs.some(q=>q.skill==='writing'),l.id);
  all.push(...qs);
 }
 assert.equal(new Set(all.map(q=>q.id)).size,all.length);
 console.log('Expanded lessons:',data.lessons.length,'exercises:',all.length,'audio:',Object.keys(data.audio).length);
});
test('typed answers preserve accent differences but tolerate casing and terminal punctuation',()=>{
 assert.ok(matchesAnswer("  J’AIME   LE CAFÉ ! ",["J'aime le café."]));
 assert.equal(matchesAnswer('cote',['côté']),false);
 assert.equal(matchesAnswer("il vont",["ils vont"]),false);
});
test('balanced diagnostic and mastery by skill do not reward one skill alone',()=>{
 const pool=data.lessons.slice(0,6).flatMap(lessonQuestions);
 const sampled=sampleBySkill(pool,18,12345);assert.equal(sampled.length,18);
 assert.ok(new Set(sampled.map(q=>q.skill)).size>=4);
 assert.equal(new Set(sampled.map(q=>q.id)).size,sampled.length);
 const a=Array.from({length:9},()=>({skill:'grammar',correct:true}));a.push({skill:'listening',correct:false});
 assert.equal(resultFor(a).score,.9);assert.equal(resultFor(a).passed,false);
 const s=shuffleQuizQuestions(sampled,98765);assert.equal(s.length,sampled.length);
});

test('all A1–B2 grammar examples offer Portuguese translation and stable audio',()=>{
 let count=0;
 for(const topic of data.grammar.filter(t=>['A1','A2','B1','B2'].includes(t.level)))for(const e of topic.examples){
  assert.ok(e.translation?.trim(),topic.slug+' '+e.text);assert.equal(data.audio[e.audio],e.text);count++;
 }
 assert.equal(count,346);
});
