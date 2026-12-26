export function shuffle(list,seed=123){let a=[...list],s=seed>>>0;for(let i=a.length-1;i>0;i--){s=(Math.imul(s,1664525)+1013904223)>>>0;let j=s%(i+1);[a[i],a[j]]=[a[j],a[i]]}return a}
export function hash(s){let h=2166136261;for(let c of s)h=Math.imul(h^c.charCodeAt(0),16777619);return h>>>0}
export function mergeEvents(...lists){let map=new Map();for(let e of lists.flat())if(e && typeof e.id==='string')map.set(e.id,e);return [...map.values()].sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id))}
export function chapterStatus(events,id){let a=events.filter(e=>e.type==='chapter'&&e.key===id);return a.length? a[a.length-1].value:null}
export function chapterQuestions(data,unit){let q=[], vocab=data.vocabulary.filter(v=>unit.vocabulary_set_ids.includes(v.id)).flatMap(v=>v.words);let fallback=data.vocabulary.filter(v=>v.level===unit.level).flatMap(v=>v.words);
 const add=(question,opts,correct,detail,skill='grammar',audio=null)=>{let options=[...new Set(opts.filter(Boolean))];if(options.length<2||!options.includes(correct))return;let id=unit.id+'-'+hash(question+correct);q.push({id,question,options:shuffle(options,hash(id)),correct,detail,skill,audio})};
 for(let slug of unit.grammar_points){let g=data.grammar.find(x=>x.slug===slug);if(!g)continue;for(let a of data.assessment.filter(x=>x.grammar_slug===slug&&x.difficulty===unit.level))add(a.question,a.options,a.correct,g.title,'grammar');
 for(let m of g.common_mistakes.slice(0,2))add('Qual frase está correta?',[m.wrong,m.correct],m.correct,m.note,'grammar');}
 for(let w of shuffle(vocab,hash(unit.id)).slice(0,12)){let distract=shuffle(fallback.filter(x=>x.word!==w.word&&x.pos===w.pos&&x.definition!==w.definition),hash(w.word)).slice(0,3);if(distract.length<2)distract=shuffle(fallback.filter(x=>x.word!==w.word&&x.definition!==w.definition),hash(w.word)).slice(0,3);add('Qual é a palavra francesa para esta definição? '+w.definition,[w.word,...distract.map(x=>x.word)],w.word,w.example,'vocabulary');}
 for(let w of shuffle(vocab,hash(unit.id+'listen')).slice(0,3)){let distract=shuffle(fallback.filter(x=>x.word!==w.word),hash(w.word)).slice(0,3);add('Escute e selecione a palavra ou expressão que ouviu.',[w.word,...distract.map(x=>x.word)],w.word,w.definition,'listening',w.audio);}
 return [...new Map(q.map(x=>[x.id,x])).values()];
}
export function quickQuestions(data,unit){let all=chapterQuestions(data,unit),g=all.filter(q=>q.skill==='grammar'),v=all.filter(q=>q.skill==='vocabulary'),l=all.filter(q=>q.skill==='listening');return shuffle([...g.slice(0,8),...v.slice(0,5),...l.slice(0,2)],hash(unit.id+'quick'))}
export function cardSchedule(events,key,now=Date.now()){let interval=0,ease=2.5,reps=0,due=0;for(let e of events.filter(e=>e.type==='review'&&e.key===key).sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id))){let quality=e.value; if(quality<3){reps=0;interval=1}else{reps++;interval=reps===1?1:reps===2?6:Math.round(interval*ease)}ease=Math.max(1.3,ease+0.1-(5-quality)*(0.08+(5-quality)*0.02));due=e.at+interval*86400000;}return{reps,interval,ease,due,isDue:due<=now}}

// A session seed changes order and answer positions without changing question IDs.
export function shuffleQuizQuestions(questions,seed){return shuffle(questions,seed).map(q=>({...q,options:shuffle(q.options,hash(q.id)^seed)}))}
