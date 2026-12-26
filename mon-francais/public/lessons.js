import {shuffle,hash} from './engine.js';
export function normalizeAnswer(s){return String(s??'').normalize('NFC').toLocaleLowerCase('fr').replace(/[’‘]/g,"'").replace(/\s+/g,' ').replace(/\s+([?!;:])/g,'$1').trim().replace(/[.!?;:]+$/u,'').trim()}
export function matchesAnswer(answer,answers){return Array.isArray(answers)&&answers.some(a=>normalizeAnswer(a)===normalizeAnswer(answer))}
const q=(id,type,question,answers,detail,extra={})=>({id,type,question,answers,correct:answers[0],detail,options:[],...extra});
export function lessonQuestions(lesson){
 const qs=[],authoredTranslations=new Set(lesson.exercises.filter(e=>e.type==='translation').flatMap(e=>e.answers.map(normalizeAnswer)));
 for(const [i,e] of lesson.exercises.entries()){
  qs.push(q(lesson.id+'-authored-'+(i+1),e.type,e.prompt,e.answers,e.feedback,{options:e.options||[],skill:e.type==='translation'?'writing':'grammar'}))
 }
 for(const [i,r] of lesson.reading.questions.entries())qs.push(q(lesson.id+'-reading-'+(i+1),'choice',r.prompt,[r.answer],r.feedback,{options:r.options,skill:'reading',passage:lesson.reading.text}))
 for(const [i,r] of lesson.dialogue.questions.entries())qs.push(q(lesson.id+'-listening-'+(i+1),'choice',r.prompt,[r.answer],r.feedback,{options:r.options,skill:'listening',audio:lesson.dialogue.audio,transcript:lesson.dialogue.lines.map(l=>l.speaker+' : '+l.fr).join('\n')}))
 // Use authored bilingual models as recall, dictation and sentence reconstruction, not definition leaks.
 for(const [i,e] of lesson.examples.entries()){
  // Keep a curated translation (including acceptable variants) rather than
  // repeating the same written recall with a stricter generated answer.
  if(!authoredTranslations.has(normalizeAnswer(e.fr)))qs.push(q(lesson.id+'-translate-'+(i+1),'translation','Traduza usando o modelo estudado: '+e.pt,[e.fr],e.note||e.pt,{skill:'writing'}))
  if(i<2)qs.push(q(lesson.id+'-dictation-'+(i+1),'dictation','Ouça e escreva a frase em francês.',[e.fr],e.pt,{skill:'listening',audio:e.audio}))
  if(i>=2&&i<4){
   const words=e.fr.trim().split(/\s+/u);
   if(words.length>=3)qs.push(q(lesson.id+'-order-'+(i+1),'order','Organize as palavras para dizer: '+e.pt,[e.fr],e.note||e.pt,{skill:'grammar',tokens:shuffle(words,hash(lesson.id+i))}))
  }
  if(i===0){const options=[e.pt,...lesson.examples.filter((_,j)=>j!==i).map(x=>x.pt)].slice(0,4);if(new Set(options).size>=3)qs.push(q(lesson.id+'-meaning-'+(i+1),'choice','Qual é o sentido de « '+e.fr+' »?',[e.pt],e.fr,{skill:'vocabulary',options:[...new Set(options)]}))}
 }
 return qs.filter(x=>x.answers.every(a=>typeof a==='string'&&a.trim())&&(!x.options.length||x.options.includes(x.correct)));
}
export function skillSummary(answers){
 const counts={};for(const a of answers){if(!a||!a.skill||typeof a.correct!=='boolean')continue;const s=counts[a.skill]??={count:0,correct:0};s.count++;s.correct+=Number(a.correct)}
 return Object.fromEntries(Object.entries(counts).map(([k,s])=>[k,{...s,score:s.correct/s.count}]));
}
export function sampleBySkill(questions,max,seed,preferred=[]){
 const pool=[...new Map(questions.map(q=>[q.id,q])).values()];
 const order=['grammar','vocabulary','reading','listening','writing','speaking'];
 const skills=[...new Set([...order,...pool.map(q=>q.skill)])],unitIds=new Set(pool.map(q=>q.unitId).filter(Boolean));
 // Levels span 8 units; a chapter spans its microaulas. Guarantee scope
 // coverage before distributing remaining questions by skill.
 const scope=q=>unitIds.size>1?q.unitId:q.lessonId||q.unitId;
 const scopes=[...new Set(pool.map(scope).filter(Boolean))];
 const shuffled=shuffle(pool,seed),selected=[],seen=new Set(),byScope=new Map(),bySkill=new Map();
 const add=q=>{if(!q||seen.has(q.id)||selected.length>=max)return;selected.push(q);seen.add(q.id);byScope.set(scope(q),(byScope.get(scope(q))||0)+1);bySkill.set(q.skill,(bySkill.get(q.skill)||0)+1)};
 // A third of the requested sample may target recent unresolved errors,
 // but reserve enough places for at least one item per covered scope.
 const maxPreferred=Math.max(0,Math.min(Math.floor(max/3),max-scopes.length));
 for(const id of preferred){if(selected.length>=maxPreferred)break;add(pool.find(q=>q.id===id))}
 for(const group of shuffle(scopes,seed^hash('scope'))){
  if(byScope.has(group))continue;
  const q=shuffled.filter(q=>scope(q)===group&&!seen.has(q.id)).sort((a,b)=>(bySkill.get(a.skill)||0)-(bySkill.get(b.skill)||0))[0];add(q);
 }
 while(selected.length<max&&selected.length<pool.length){
  const remaining=shuffled.filter(q=>!seen.has(q.id)).sort((a,b)=>(bySkill.get(a.skill)||0)-(bySkill.get(b.skill)||0)||(byScope.get(scope(a))||0)-(byScope.get(scope(b))||0)||skills.indexOf(a.skill)-skills.indexOf(b.skill));
  if(!remaining.length)break;add(remaining[0]);
 }
 return shuffle(selected,seed)
}
export function resultFor(answers,skipped=0){const count=answers.length,score=count?answers.filter(a=>a.correct).length/count:0,skills=skillSummary(answers);return{count,score,skills,passed:!skipped&&count>0&&score>=.8&&Object.values(skills).every(s=>s.score>=.65)}}
export function restoreQuizState(q){
 if(!q||typeof q!=='object'||!Array.isArray(q.qs)||!q.qs.length||!Number.isInteger(q.i)||q.i<0||q.i>=q.qs.length||!Array.isArray(q.answers)||typeof q.heading!=='string')return null;
 if(!q.qs.every(x=>x&&typeof x.id==='string'&&typeof x.question==='string'&&typeof x.correct==='string'&&(!x.options||Array.isArray(x.options)&&x.options.every(v=>typeof v==='string'))&&(!x.answers||Array.isArray(x.answers)&&x.answers.every(v=>typeof v==='string'))&&(x.type!=='order'||Array.isArray(x.tokens)&&x.tokens.length&&x.tokens.every(v=>typeof v==='string'))))return null;
 if(!q.answers.every(x=>x&&typeof x.correct==='boolean'&&typeof x.skill==='string'))return null;
 const chosen=typeof q.chosen==='string'?q.chosen.slice(0,1200):null,active=q.qs[q.i],tokens=active.tokens||[];
 const order=Array.isArray(q.order)?[...new Set(q.order.filter(i=>Number.isInteger(i)&&i>=0&&i<tokens.length))]:[];
 return {...q,kind:['chapter','lesson','diagnostic','review'].includes(q.kind)?q.kind:'review',key:typeof q.key==='string'?q.key:null,session:typeof q.session==='string'?q.session:'restored-'+hash(active.id+q.heading),chosen,correct:chosen===null?null:(typeof q.correct==='boolean'?q.correct:matchesAnswer(chosen,active.answers||[active.correct])),order,skipped:Number.isInteger(q.skipped)&&q.skipped>=0?q.skipped:0};
}
