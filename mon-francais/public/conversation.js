// Generate a tutoring brief locally; no API calls or credentials.
const LEVELS=['A1','A2','B1','B2','C1','C2'];
const SKILLS={grammar:'gramática',vocabulary:'vocabulário',listening:'compreensão oral',reading:'leitura',writing:'escrita',speaking:'expressão oral'};
const clean=(value,max=180)=>String(value??'').replace(/[\r\n\t]+/g,' ').trim().slice(0,max);
export function suggestedUnit(data,events){
 const units=data.units;
 const recent=[...events].reverse().find(e=>e.type==='chapter'&&units.some(u=>u.id===e.key));
 // A2 chapter 6 is an initial suggestion based on the learner's stated interests, not a placement result.
 return units.find(u=>u.id===recent?.key)||units.find(u=>u.id==='a2-unit-6')||units[0];
}
export function conversationContext(data,events,{level,unitId,includeErrors=false}={}){
 const chosen=LEVELS.includes(level)?level:suggestedUnit(data,events).level;
 const unit=data.units.find(u=>u.id===unitId&&u.level===chosen);
 const scope=unit?[unit]:data.units.filter(u=>u.level===chosen);
 const relevantGrammar=data.grammar.filter(g=>scope.some(u=>u.grammar_points.includes(g.slug)));
 const vocabulary=data.vocabulary.filter(v=>scope.some(u=>u.vocabulary_set_ids.includes(v.id)));
 const chapterResults=scope.map(u=>({unit:u,result:[...events].reverse().find(e=>e.type==='chapter'&&e.key===u.id)?.value})).filter(r=>Number.isFinite(r.result?.score));
 const latest=new Map();for(const e of events.filter(e=>e.type==='attempt'))latest.set(e.key,e);
 const errors=[...latest.values()].reverse().filter(e=>{
  if(e.value?.correct!==false)return false;
  if(scope.some(u=>e.key.startsWith(u.id+'-')||e.value?.unitId===u.id))return true;
  const bank=data.assessment.find(q=>q.id===e.key);
  return bank?.difficulty===chosen&&(!unit||unit.grammar_points.includes(bank.grammar_slug));
 });
 return {level:chosen,unit,grammar:relevantGrammar.map(g=>clean(g.title)).slice(0,unit?12:8),topics:vocabulary.map(v=>clean(v.topic)).slice(0,unit?8:6),objectives:unit?.competency_checklist.map(c=>clean(c,240)).slice(0,5)||[],results:chapterResults.map(r=>({title:clean(r.unit.title),score:Math.round(r.result.score*100)})),errors:includeErrors?errors.slice(0,4).map(e=>({skill:SKILLS[e.value.skill]||'revisão',question:clean(e.value.question,150),answer:clean(e.value.chosen,80),solution:clean(e.value.solution,80)})):[],errorCount:errors.length};
}
export function buildConversationPrompt(ctx,mode='conversation'){
 const formats={conversation:'Faça uma conversa natural, usando perguntas abertas e situações reais.',roleplay:'Simule uma situação cotidiana (viagem, café, trabalho ou outra adequada ao capítulo); assuma um papel e peça que eu responda.',exercises:'Proponha exercícios orais de completar frases, transformar tempos verbais e responder perguntas, um por vez. Ao final, sugira uma tarefa escrita breve e critérios de autoavaliação.'};
 const details=[
 'Você é meu tutor de francês no Mon Français. Sou falante de português do Brasil.',
 'Nível-alvo CEFR: '+ctx.level+' (nível de prática escolhido, não certificado).',
 ctx.unit?'Capítulo atual: '+clean(ctx.unit.title)+' ('+ctx.unit.unit_number+').':'Revisão geral deste nível.',
 ctx.lesson?'Microaula: '+clean(ctx.lesson)+' — objetivo: '+clean(ctx.lessonObjective,350):'',
 ctx.lessonExamples?.length?'Modelos estudados: '+ctx.lessonExamples.map(x=>clean(x,200)).join('; '):'',
 ctx.grammar.length?'Gramática: '+ctx.grammar.join('; '):'',
 ctx.topics.length?'Vocabulário: '+ctx.topics.join('; '):'',
 ctx.objectives.length?'Objetivos: '+ctx.objectives.join('; '):'',
 ctx.results.length?'Resultados das revisões (não equivalem a certificação): '+ctx.results.map(r=>r.title+' '+r.score+'%').join('; '):'Ainda não há nota registrada neste escopo; comece com uma pergunta diagnóstica.',
 ctx.errors.length?'Erros recentes a retomar: '+ctx.errors.map(e=>e.skill+': '+e.question+' | minha resposta: '+e.answer+' | esperada: '+e.solution).join('; '):'',
 formats[mode]||formats.conversation,
 'Fale prioritariamente em francês, ajustando velocidade, vocabulário e gramática ao meu nível. Uma pergunta de cada vez; aguarde minha resposta. Corrija gentilmente erros de gramática e vocabulário; explique brevemente em português quando necessário e peça que eu tente novamente. Se for possível avaliar a pronúncia pelo áudio, dê sugestões sem inventar avaliações. Adapte a dificuldade conforme minhas respostas, revisite meus erros sem repetir mecanicamente e finalize com um resumo e três pontos para revisar. Comece agora em francês.'
 ];
 return details.filter(Boolean).join('\n');
}
export const CHATGPT_URL='https://chatgpt.com/';
export function chatGPTPromptUrl(prompt){return CHATGPT_URL+'?prompt='+encodeURIComponent(prompt)}
