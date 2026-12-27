import {VOICES,GEMINI_CACHE,voicePreference,neuralVoice,cachePath,geminiCached,geminiAudio,geminiAsk} from './gemini.js';
import {shuffle,hash,mergeEvents,chapterStatus,chapterQuestions,quickQuestions,cardSchedule,shuffleQuizQuestions} from './engine.js';
import {suggestedUnit,conversationContext,buildConversationPrompt,CHATGPT_URL,chatGPTPromptUrl} from './conversation.js';
import {normalizeSyncKey,validSyncKey,syncAuthorization} from './sync-auth.js';
import {validEvent,sanitizeEvents} from './progress.js';
import {ProgressStore} from './storage.js';
import {lessonQuestions, matchesAnswer,sampleBySkill,resultFor,restoreQuizState} from './lessons.js';
const $=s=>document.querySelector(s), app=$('#app');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=v=>esc(v).replace(/\*\*(.*?)\*\*/g,'<b>$1</b>');
const store=new ProgressStore();
const prefs=(key,fallback='')=>{try{return localStorage.getItem(key)??fallback}catch{return fallback}};
const setPref=(key,value)=>{try{localStorage.setItem(key,value)}catch{}};
let events=[],writeQueue=Promise.resolve(),writeError=false,syncTimer=null,lastSync=0,audioPlayer=null,audioGeneration=0,audioBlobUrl=null,cardReverse=false,forceCards=false,startingQuiz=false;
const seed=()=>crypto.getRandomValues(new Uint32Array(1))[0];
const skillNames={grammar:'Gramática',vocabulary:'Vocabulário',reading:'Leitura',listening:'Escuta',writing:'Escrita',speaking:'Fala'};
function persistQuiz(){try{if(quiz&&quiz.i<quiz.qs.length)localStorage.setItem('mf-quiz-v2',JSON.stringify(quiz));else{localStorage.removeItem('mf-quiz-v2');localStorage.removeItem('mf-quiz-draft-v2')}}catch{}}
function restoredQuiz(){try{return restoreQuizState(JSON.parse(prefs('mf-quiz-v2','null')))}catch{return null}}
function quizDraft(){try{const draft=JSON.parse(prefs('mf-quiz-draft-v2','null'));return draft&&draft.session===quiz.session&&draft.question===quiz.qs[quiz.i].id?String(draft.text).slice(0,1200):''}catch{return ''}}
function clearDraft(){try{localStorage.removeItem('mf-quiz-draft-v2')}catch{}}

let conversationLevel='',conversationUnit='',conversationLesson='',conversationMode='conversation',shareErrors=false,conversationPrompt='';
let data,audioIndex=new Set(),audioSizes={},level=prefs('mf-level','A2'),lib='grammar',search='',quiz=restoredQuiz(),cardFace=false,cardCurrent=null,token=normalizeSyncKey(prefs('mf-sync-token')),syncing=false,syncBlocked=false,syncQueued=false,syncStatus='';
const ptTitles={
A1:['Apresentações e saudações','Nacionalidades e profissões','Família e descrições','Rotina e verbos no presente','Gostos e preferências','Lugares e direções','Planos e futuro próximo','Consolidação do A1'],
A2:['Passado composto (passé composé)','Imparfait e relatos no passado','Pronomes complemento','Comparações e superlativos','Imperativo e conselhos','Futuro simples e condicional','Relatos e narração','Consolidação do A2'],
B1:['Subjuntivo presente','Subjuntivo em contexto','Passado composto avançado e mais-que-perfeito','Voz passiva e construções impessoais','Pronomes relativos avançados','Condicional e hipóteses','Discurso indireto e conectores','Consolidação do B1'],
B2:['Subjuntivo avançado','Gerúndio e particípios','Conectores e coerência textual','Expressões idiomáticas','Argumentação e debate','Literatura e textos narrativos','Mídia e atualidades','Consolidação do B2'],
C1:['Nuances do subjuntivo','Registro formal e acadêmico','Léxico especializado e precisão','Ironia, humor e duplo sentido','Discurso persuasivo e retórica','Variedades do francês','Análise crítica e síntese','Consolidação do C1'],
C2:['Domínio da gramática avançada','Estilística e registro literário','Tradução e mediação linguística','Cultura e história do francês','Criação avançada de conteúdo','Consolidação e domínio C2','Francofonia e temas contemporâneos','Consolidação e avaliação final']};
const ptTitle=u=>ptTitles[u.level]?.[u.unit_number-1]||u.title;
const levels=['A1','A2','B1','B2','C1','C2'], labels={A1:'Iniciante',A2:'Básico',B1:'Intermediário',B2:'Intermediário superior',C1:'Avançado',C2:'Proficiente'};
function queueWrite(operation){const next=writeQueue.catch(()=>{}).then(operation).then(value=>{if(!store.hasUncommitted())writeError=false;return value});writeQueue=next.catch(()=>{writeError=true;syncMessage('Não foi possível gravar no armazenamento. Exporte um backup antes de fechar.','Atenção')});return next}
function save(newEvents=[]){const valid=store.stage(newEvents);events=mergeEvents(events,valid);return queueWrite(()=>store.commit({newEvents:valid}))}
function scheduleSync(){if(!token||!navigator.onLine||syncBlocked)return;if(syncing){syncQueued=true;return}clearTimeout(syncTimer);syncTimer=setTimeout(()=>sync(false),1500)}
function event(type,key,value){const e={id:crypto.randomUUID(),type,key,value,at:Date.now()};if(!validEvent(e)){console.warn('Evento não gravado: estrutura inválida.');syncMessage('Uma resposta não pôde ser registrada.','Atenção');return null}save([e]).catch(()=>{});scheduleSync();return e}
function link(route,txt,cls='secondary'){return '<a class="button '+cls+'" href="#'+esc(route)+'">'+esc(txt)+'</a>'}
function btn(action,label,value='',cls=''){return '<button data-action="'+esc(action)+'" data-value="'+esc(value)+'" class="'+esc(cls)+'">'+esc(label)+'</button>'}
function audio(k,label='Ouvir'){return k?btn('audio',label,k,'audio'):''}
const title=(s,p='')=>'<h1>'+esc(s)+'</h1>'+(p?'<p>'+esc(p)+'</p>':'');
function tabs(current=level){return '<div class="row">'+levels.map(l=>btn('level',l,l,'pill '+(l===current?'active':''))).join('')+'</div>'}
function navigate(r){location.hash=r;}
function getUnit(id){return data.units.find(u=>u.id===id)}
function getStatus(id){return chapterStatus(events,id)}
function getLesson(id){return (data.lessons||[]).find(l=>l.id===id)}
function lessonList(id){return (data.lessons||[]).filter(l=>l.unitId===id)}
function latest(type,key){return [...events].reverse().find(e=>e.type===type&&e.key===key)?.value}
function lessonStatus(id){return latest('lesson',id)}
function lessonPool(u){let lessons=lessonList(u.id);return lessons.length?lessons.flatMap(l=>lessonQuestions(l).map(q=>({...q,lessonId:l.id,unitId:u.id}))):chapterQuestions(data,u,seed()).map(q=>({...q,unitId:u.id}))}
function skillText(s){return Object.entries(s||{}).map(([k,v])=>'<div><b>'+esc(skillNames[k]||k)+'</b> '+percent(typeof v==='number'?v:v.score)+'%'+(v.count?' ('+v.correct+'/'+v.count+')':'')+'</div>').join('')}
function chapterCompletion(id){let ls=lessonList(id);return ls.filter(l=>lessonStatus(l.id)?.passed).length+'/'+ls.length}

function percent(x){return Math.round((x??0)*100)}
function progress(){return data.units.filter(u=>getStatus(u.id)?.passed).length}
function recentErrors(){let by=new Map();for(let e of events.filter(e=>e.type==='attempt'))by.set(e.key,e);return [...by.values()].filter(e=>e.value?.correct===false).reverse()}
function home(){
 let preferred=levels.includes(level)?level:'A2';
 const inLevel=data.units.filter(u=>u.level===preferred);
 let next=inLevel.find(u=>u.id===prefs('mf-last-unit')&&!getStatus(u.id)?.passed)||inLevel.find(u=>!getStatus(u.id)?.passed)||inLevel[0]||data.units[0];
 const recommended=data.units.find(u=>u.id==='a2-unit-6');
 const done=(data.lessons||[]).filter(l=>lessonStatus(l.id)?.passed).length;
 const unresolved=recentErrors(),ranked=inLevel.map(u=>({u,n:unresolved.filter(e=>e.value?.unitId===u.id||e.key.startsWith(u.id+'-')).length})).sort((a,b)=>b.n-a.n),focus=ranked[0]?.n?ranked[0]:null;
 app.innerHTML='<section class="hero"><h1>Bonjour !<br>Estude no seu ritmo.</h1><p>Revise desde o A1 ou continue a trilha que acompanha seus estudos de francês.</p><div class="row">'+(quiz&&quiz.i<quiz.qs.length?btn('resume','Retomar exercício interrompido'):(getLesson(prefs('mf-last-lesson'))?.unitId?.startsWith(preferred.toLowerCase()+'-')?btn('open-lesson','Continuar última aula',prefs('mf-last-lesson')):btn('open-unit','Continuar '+preferred,next.id)))+btn('open-unit','Futuro e condicional',recommended.id,'secondary')+'</div></section>'+
 '<h2>Meu nível de estudo</h2>'+tabs()+'<div class="grid"><div class="card"><div class="metric">'+done+'/'+(data.lessons||[]).length+'</div><p>Microaulas praticadas com bom resultado</p></div><div class="card"><div class="metric">'+progress()+'/48</div><p>Capítulos com revisão aprovada</p></div><div class="card"><div class="metric">'+recentErrors().length+'</div><p>Questões para rever</p>'+btn('route','Revisar erros','mistakes','secondary')+'</div><div class="card"><h3>Revisão inicial</h3><p>Teste os conhecimentos do A1 sem bloquear seu estudo no A2.</p>'+btn('level-quiz','Diagnóstico A1','A1','secondary')+'</div></div>'+
 (focus?'<div class="card"><h3>Revisão recomendada</h3><p>'+esc(ptTitle(focus.u))+' · '+focus.n+' questões para rever.</p>'+btn('quick','Treinar este capítulo',focus.u.id,'secondary')+'</div>':'')+
 '<h2>Estude do seu jeito</h2><div class="grid stack">'+[['course','Curso completo','A1–B2 ampliados; C1 e C2 preservados'],['review','Revisão rápida','Diagnóstico por capítulo e nível'],['library','Biblioteca','Gramática, vocabulário e frases'],['cards','Flashcards','Repetição espaçada'],['conversation','Conversar com ChatGPT','Prática oral personalizada, sem API']].map(([r,t,d])=>'<div class="card"><h3>'+t+'</h3><p>'+d+'</p>'+btn('route','Abrir',r,'secondary')+'</div>').join('')+'</div>'
}
function course(review=false){
 let diag=latest('diagnostic',level);
 app.innerHTML=title(review?'Revisão rápida':'Curso A1–C2',review?'Diagnóstico variável por habilidades; retome somente os pontos necessários.':'Todas as unidades são livres para revisão. As microaulas dos níveis A1 a B2 foram ampliadas.')+tabs()+'<h2>'+level+' · '+labels[level]+'</h2>'+
 (review?'<div class="card"><h3>Diagnóstico do nível '+level+'</h3><p>Resultado de prática, não certificação. '+(diag?'Última nota: '+percent(diag.score)+'%':'Ainda não realizado.')+'</p>'+skillText(diag?.skills)+btn('level-quiz','Iniciar diagnóstico',level)+'</div>':'')+
 data.units.filter(u=>u.level===level).map(u=>{let status=getStatus(u.id),ls=lessonList(u.id);return '<article class="card unit"><div class="num">'+u.unit_number+'</div><div><h3>'+esc(ptTitle(u))+'</h3><div class="muted" lang="fr">'+esc(u.title)+'</div><p>'+ (ls.length?chapterCompletion(u.id)+' microaulas aprovadas · ':'')+(status?'Revisão: '+percent(status.score)+'%':'Ainda não revisado')+'</p><div class="row">'+btn('open-unit','Ver capítulo',u.id,'secondary')+btn('quick','Revisão rápida',u.id)+'</div></div></article>'}).join('')
}
function unit(id){let u=getUnit(id);if(!u)return navigate('course');level=u.level;setPref('mf-level',level);setPref('mf-last-unit',id);let status=getStatus(id);let g=data.grammar.filter(g=>u.grammar_points.includes(g.slug)),vs=data.vocabulary.filter(v=>u.vocabulary_set_ids.includes(v.id)),ps=data.phrasebook.flatMap(c=>c.phrases).filter(p=>p.unit_ref===id);
app.innerHTML=btn('route','← Curso','course','secondary back')+title(ptTitle(u),u.title+' · '+u.level+' · Capítulo '+u.unit_number)+'<div class="card"><h3>Revisar antes de estudar</h3><p>Faça o diagnóstico, ou aprofunde os exercícios. Uma nota de 80% com resultado equilibrado nas habilidades avaliadas indica bom desempenho, não certificação CEFR.</p><div class="row">'+btn('quick','Revisão rápida',id)+btn('full','Prática do capítulo',id,'secondary')+btn('conversation-unit','Conversar com ChatGPT',id,'secondary')+'</div>'+(status?'<p>Última nota: '+percent(status.score)+'%</p>':'')+'</div>'+microList(u)+'<h2>Objetivos</h2><div class="card"><ul>'+u.competency_checklist.map(c=>'<li lang="fr">'+esc(c)+'</li>').join('')+'</ul></div><h2>Gramática</h2><div class="list">'+g.map(x=>'<div class="card row spread"><div><h3 lang="fr">'+esc(x.title)+'</h3><p>'+esc(x.summary)+'</p></div>'+btn('grammar','Estudar',x.slug,'secondary')+'</div>').join('')+'</div><h2>Vocabulário</h2><div class="list">'+vs.map(v=>'<div class="card row spread"><div><h3>'+esc(v.topic)+'</h3><p>'+v.words.length+' entradas</p></div>'+btn('vocab','Abrir lista',v.id,'secondary')+'</div>').join('')+'</div><h2>Frases do capítulo</h2>'+ps.map(phraseHtml).join('');}
function microList(u){
 const ls=lessonList(u.id);
 if(!ls.length)return '<div class="notice">Conteúdo de referência original preservado. A ampliação de C1 e C2 ficará para uma próxima versão.</div>';
 return '<h2>Microaulas</h2><div class="list">'+ls.map((l,i)=>{let status=lessonStatus(l.id);return '<article class="card unit"><div class="num">'+(i+1)+'</div><div><h3>'+esc(l.title)+'</h3><p>'+esc(l.objective)+'</p><div class="muted">'+(status?'Última prática: '+percent(status.score)+'%':'Não praticada')+' · '+lessonQuestions(l).length+' exercícios</div><div class="row">'+btn('open-lesson','Estudar aula',l.id)+btn('lesson-quiz','Exercícios',l.id,'secondary')+'</div></div></article>'}).join('')+'</div>'
}
function lesson(id){
 let l=getLesson(id);if(!l)return navigate('course');const u=getUnit(l.unitId);level=u.level;setPref('mf-level',level);setPref('mf-last-unit',u.id);setPref('mf-last-lesson',id);
 const ls=lessonList(u.id),n=ls.findIndex(x=>x.id===id),status=lessonStatus(id);
 const task=(t,k,caption)=>'<section class="card"><h3>'+caption+'</h3><p>'+esc(t.prompt)+'</p>'+(k==='writing'?'<label for="practice-writing">Sua resposta (opcional, apenas neste aparelho)</label><textarea id="practice-writing" class="input" rows="4" maxlength="4000" lang="fr" placeholder="Écrivez votre réponse ici…">'+esc(prefs('mf-writing-draft:'+id))+'</textarea>':'<p>Fale em voz alta e compare sua resposta com o modelo.</p>'+recordingControls())+'<details><summary>Modelo e critérios de autoavaliação</summary><p class="detail" lang="fr">'+esc(t.model)+'</p><ul>'+t.checklist.map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul></details>'+btn('self-practice','Registrar prática '+(k==='writing'?'escrita':'oral'),id+'|'+k,'secondary')+'<p id="practice-'+k+'-status" role="status">'+(latest('attempt',id+'-self-'+k)?'Prática registrada anteriormente.':'')+'</p></section>';
 app.innerHTML=btn('open-unit','← Capítulo',u.id,'secondary back')+title(l.title,u.level+' · '+ptTitle(u)+' · Aula '+(n+1)+' de '+ls.length)+'<p>'+esc(l.objective)+'</p><div class="card detail">'+fmt(l.explanation)+'</div>'+
 '<h2>Exemplos</h2><div class="list">'+l.examples.map((e,i)=>'<article class="card"><div class="word" lang="fr">'+esc(e.fr)+'</div><p>'+esc(e.pt)+'</p>'+(e.note?'<p>'+esc(e.note)+'</p>':'')+'<div class="row">'+audio(e.audio,'Ouvir exemplo '+(i+1))+btn('save-card','Guardar cartão','lesson:'+l.id+':'+i,'secondary')+'</div></article>').join('')+'</div>'+
 '<h2>Leitura</h2><div class="card"><h3>'+esc(l.reading.title)+'</h3><p class="detail" lang="fr">'+esc(l.reading.text)+'</p>'+audio(l.reading.audio,'Ouvir texto')+'<details><summary>Ver tradução</summary><p class="detail">'+esc(l.reading.translation)+'</p></details></div>'+
 '<h2>Diálogo</h2><div class="card">'+audio(l.dialogue.audio,'Ouvir diálogo completo')+'<details><summary>Ver transcrição e tradução</summary>'+l.dialogue.lines.map((line,i)=>'<div class="dialogue-line"><b>'+esc(line.speaker)+'</b><p lang="fr">'+esc(line.fr)+'</p><p>'+esc(line.pt)+'</p>'+audio(line.audio,'Ouvir fala '+(i+1))+'</div>').join('')+'</details></div>'+
 '<h2>Prática</h2><div class="card"><p>'+lessonQuestions(l).length+' exercícios: lacunas, tradução, leitura, escuta, ditado e organização de frases. '+(status?'Última nota: '+percent(status.score)+'%':'')+'</p>'+btn('lesson-quiz','Começar exercícios',id)+'</div>'+
 '<h2>Produção ativa</h2><div class="list">'+task(l.writing,'writing','Escrita')+task(l.speaking,'speaking','Expressão oral')+'</div><div class="row lesson-footer">'+btn('prepare-lesson-audio','Preparar áudios desta aula',id,'secondary')+btn('conversation-lesson','Treinar esta aula no ChatGPT',id,'secondary')+(ls[n+1]?btn('open-lesson','Próxima aula',ls[n+1].id):btn('open-unit','Voltar ao capítulo',u.id))+'</div>';
 $('#practice-writing')?.addEventListener('input',e=>setPref('mf-writing-draft:'+id,e.target.value.slice(0,4000)));
}
function grammar(slug){let g=data.grammar.find(x=>x.slug===slug);if(!g)return navigate('library');app.innerHTML=btn('route','← Biblioteca','library','secondary back')+title(g.title,g.level+' · '+g.category)+'<article class="card detail" lang="fr">'+fmt(g.explanation)+'</article><h2>Regras</h2><div class="card"><ul>'+g.rules.map(r=>'<li>'+esc(r)+'</li>').join('')+'</ul></div><h2>Exemplos</h2><div class="list">'+g.examples.map(e=>'<div class="card"><div class="word" lang="fr">'+esc(e.text)+'</div>'+(e.translation?'<p>'+esc(e.translation)+'</p>':'')+audio(e.audio)+'</div>').join('')+'</div><h2>Erros comuns</h2><div class="list">'+g.common_mistakes.map(m=>'<div class="card"><div class="error">✕ '+esc(m.wrong)+'</div><div>✓ '+esc(m.correct)+'</div><p>'+esc(m.note)+'</p></div>').join('')+'</div>'}
function phraseHtml(p){return '<article class="card"><div class="word" lang="fr">'+esc(p.text)+'</div><p>'+esc(p.context)+' · '+esc(p.register)+'</p>'+audio(p.audio)+'</article>'}
function vocab(id){let v=data.vocabulary.find(x=>x.id===id);if(!v)return navigate('library');app.innerHTML=btn('route','← Biblioteca','library','secondary back')+title(v.topic,v.level+' · '+v.words.length+' entradas')+btn('save-set','Adicionar lista aos flashcards',id)+'<h2>Palavras e expressões</h2><div class="list">'+v.words.map((w,i)=>'<div class="card"><div class="row spread"><div class="word" lang="fr">'+esc(w.word)+'</div>'+audio(w.audio)+'</div><p>'+esc(w.ipa||'')+' '+esc(w.definition)+'</p><div lang="fr">'+esc(w.example)+'</div><div class="row">'+audio(w.exampleAudio,'Ouvir exemplo')+btn('save-card','Guardar cartão',vocabKey(id,w),'secondary small')+'</div></div>').join('')+'</div>'}
function library(){let q=search.toLowerCase(),items=(lib==='grammar'?data.grammar:lib==='vocab'?data.vocabulary:data.phrasebook).filter(x=>x.level===level&&JSON.stringify(x).toLowerCase().includes(q));app.innerHTML=title('Biblioteca','Material estático do FreeLingo. Referência original em francês; as microaulas ampliadas têm explicações e traduções em português.')+tabs()+'<h2>Conteúdo</h2><div class="row">'+[['grammar','Gramática'],['vocab','Vocabulário'],['phrases','Frases']].map(([k,n])=>btn('lib',n,k,'pill '+(lib===k?'active':''))).join('')+'</div><label for="search">Pesquisar</label><input id="search" class="input" value="'+esc(search)+'" placeholder="Ex.: futur, conditionnel, passé composé"><h2>'+items.length+' resultados</h2><div class="list">'+items.map(x=>lib==='phrases'?'<details class="card"><summary>'+esc(x.situation)+' · '+x.phrases.length+' frases</summary>'+x.phrases.map(phraseHtml).join('')+'</details>':'<div class="card row spread"><div><h3 lang="fr">'+esc(x.title||x.topic)+'</h3><p>'+esc(x.summary||x.words.length+' palavras')+'</p></div>'+btn(lib, 'Abrir',x.slug||x.id,'secondary')+'</div>').join('')+'</div>';$('#search').addEventListener('input',e=>{let pos=e.target.selectionStart;search=e.target.value;library();$('#search').focus();$('#search').setSelectionRange(pos,pos)})}
async function audioAvailable(key){
 if(!key)return true;
 const voice=voicePreference();
 if(neuralVoice(voice))return (navigator.onLine&&validSyncKey(token))||await geminiCached(key,voice);
 if(voice==='device')return hasLocalVoice();
 if(hasLocalVoice())return true;
 if(!audioIndex.has(key))return false;
 if(navigator.onLine)return true;
 try{return !!(await (await caches.open('mf-audio-v1')).match('/audio/'+key+'.mp3'))}catch{return false}
}
async function startQuiz(qs,heading,key=null,kind='chapter'){
 if(startingQuiz)return;startingQuiz=true;
 try{
  if(quiz&&quiz.i<quiz.qs.length&&!confirm('Há um exercício interrompido. Iniciar outro e substituir essa sessão? As respostas já dadas serão preservadas.'))return;
  const route=location.hash,original=qs.length,available=await Promise.all(qs.map(q=>q.skill==='listening'&&!q.audio?false:audioAvailable(q.audio)));
  if(route!==location.hash)return;qs=qs.filter((_,i)=>available[i]);
  if(!qs.length){app.innerHTML=title('Sem questões disponíveis','Baixe os áudios ou conecte-se à internet.')+btn('route','Voltar','course');return}
  const id=seed();quiz={qs:shuffleQuizQuestions(qs,id),heading,key,kind,session:crypto.randomUUID(),i:0,answers:[],chosen:null,correct:null,skipped:original-qs.length,order:[]};clearDraft();persistQuiz();navigate('quiz');renderQuiz()
 }finally{startingQuiz=false}
}
function renderQuiz(){
 if(!quiz){navigate('review');return}
 let {qs,heading,i,chosen,answers,key,kind,correct,skipped}=quiz;
 if(i>=qs.length){const r=resultFor(answers,skipped);app.innerHTML=title('Prática concluída',heading)+'<div class="card"><div class="score">'+percent(r.score)+'%</div><p>'+answers.filter(x=>x.correct).length+' de '+r.count+' respostas corretas.</p>'+skillText(r.skills)+'<p>'+(r.passed?'Bom desempenho nas habilidades avaliadas.':skipped?'Prática parcial — falta avaliar a escuta.':'Revise as habilidades com menor pontuação.')+'</p>'+(skipped?'<p>'+skipped+' questões de áudio não avaliadas. Baixe as pronúncias e pratique novamente.</p>':'')+'<div class="row">'+(kind==='lesson'?btn('open-lesson','Voltar à microaula',key):kind==='chapter'&&key?btn('open-unit','Voltar ao capítulo',key):btn('route','Voltar à revisão','review'))+btn('retry-errors','Repetir erros','','secondary')+'</div></div>';return}
 const q=qs[i],answered=chosen!==null,options=q.options||[],type=q.type||'choice';
 let controls='';
 if(options.length){controls=options.map((o,j)=>btn('answer',o,String(j),'choice '+(answered?(matchesAnswer(o,q.answers||[q.correct])?'correct':o===chosen?'wrong':''):'')).replace('<button ','<button '+(answered?'disabled ':''))).join('')}
 else if(type==='order'){
  const used=quiz.order||[],tokens=q.tokens||[];
  controls='<div class="card order-area" aria-label="Sua frase">'+used.map((j,k)=>btn('unorder',tokens[j],k,'pill')).join('')+'</div><div class="row">'+tokens.map((w,j)=>btn('order',w,j,'pill').replace('<button ','<button '+(answered||used.includes(j)?'disabled ':''))).join('')+'</div>'+(answered?'':btn('submit-order','Conferir frase'))
 }else controls='<label for="quiz-response">Sua resposta</label><textarea id="quiz-response" lang="fr" class="input" rows="3" maxlength="1200" '+(answered?'readonly':'')+' autocapitalize="off" spellcheck="false">'+esc(answered?chosen:quizDraft())+'</textarea>'+(answered?'':btn('submit-text','Conferir resposta'));
 app.innerHTML=title(heading,'Questão '+(i+1)+' de '+qs.length)+'<div class="bar"><span style="width:'+percent(i/qs.length)+'%"></span></div><div class="card"><span class="tag">'+esc(skillNames[q.skill]||'Revisão')+'</span><h2>'+esc(q.question)+'</h2>'+
 (q.passage?'<div class="reading-passage detail" lang="fr">'+esc(q.passage)+'</div>':'')+(q.audio?'<div class="row">'+audio(q.audio,'Ouvir questão')+(!answered?btn('skip-audio','Áudio indisponível — pular',q.id,'secondary small'):'')+'</div>':'')+
 controls+(answered?'<div class="feedback" role="status"><b>'+(correct?'Correto!':'Resposta-modelo: '+esc(q.correct))+'</b><p>'+esc(q.detail||'')+'</p>'+(q.transcript?'<details><summary>Transcrição</summary><p class="detail" lang="fr">'+esc(q.transcript)+'</p></details>':'')+btn('next',i===qs.length-1?'Ver resultado':'Próxima questão')+'</div>':'')+btn('gemini-question','✦ Tirar dúvida com Gemini','','secondary')+'</div>'+btn('route','Pausar e voltar à revisão','review','secondary back');
 if(!answered)$('#quiz-response')?.addEventListener('input',e=>setPref('mf-quiz-draft-v2',JSON.stringify({session:quiz.session,question:q.id,text:e.target.value.slice(0,1200)})));
}
function answer(value){
 if(!quiz||quiz.chosen!==null)return;const q=quiz.qs[quiz.i],chosen=String(value??'').trim().slice(0,1200);if(!chosen)return;
 const correct=matchesAnswer(chosen,q.answers||[q.correct]);
 quiz.chosen=chosen;quiz.correct=correct;
 const v={unitId:q.unitId||(quiz.kind==='chapter'?quiz.key:null),lessonId:q.lessonId||(quiz.kind==='lesson'?quiz.key:null),correct,chosen:chosen.slice(0,1200),question:q.question,options:q.options||[],solution:q.correct,detail:q.detail||'',skill:q.skill||'grammar',audio:q.audio||null,exerciseType:q.type||'choice',passage:q.passage||null,transcript:q.transcript||null,tokens:q.tokens||[],answers:q.answers||[q.correct]};
 const recorded=event('attempt',q.id,v);if(!recorded){quiz.chosen=null;quiz.correct=null;alert('Não foi possível registrar a resposta. Reduza o tamanho e tente novamente.');return}quiz.answers.push(v);clearDraft();
 if(!correct&&!events.some(e=>e.type==='card'&&e.key==='error:'+q.id))event('card','error:'+q.id,true);
 persistQuiz();renderQuiz();
}
function advance(skip=false){
 if(!quiz||(!skip&&quiz.chosen===null))return;
 if(skip)quiz.skipped=(quiz.skipped||0)+1;
 quiz.i++;quiz.chosen=null;quiz.correct=null;quiz.order=[];clearDraft();
 if(quiz.i===quiz.qs.length&&quiz.key&&quiz.answers.length){
  const result=resultFor(quiz.answers,quiz.skipped);
  if(['chapter','lesson','diagnostic'].includes(quiz.kind))event(quiz.kind,quiz.key,result);
 }
 persistQuiz();renderQuiz();
}
function mistakes(){let err=recentErrors();app.innerHTML=title('Meus erros','Revise as questões que ainda não acertou.')+(err.length?btn('retry-errors','Treinar todos os erros')+'<h2>'+err.length+' pendentes</h2>'+err.map(e=>'<article class="card"><h3>'+esc(e.value.question)+'</h3><p>Sua resposta: '+esc(e.value.chosen)+'</p><div>Correto: '+esc(e.value.solution)+'</div></article>').join(''):'<div class="empty">Nenhum erro pendente. Faça uma revisão para começar.</div>')}
function vocabKey(id,w){return 'vocab:'+id+':'+hash(w.word+'|'+w.pos)}
function availableCards(){
 const all=new Map();
 for(const v of data.vocabulary)for(const [i,w] of v.words.entries()){const key=vocabKey(v.id,w);all.set(key,{key,aliases:[v.id+':'+i],word:w.word,definition:w.definition,example:w.example,audio:w.audio})}
 for(const l of (data.lessons||[]))for(const [i,e] of l.examples.entries()){const key='lesson:'+l.id+':'+i;all.set(key,{key,aliases:[],word:e.fr,definition:e.pt,example:l.title,audio:e.audio,bilingual:true})}
 for(const e of events.filter(e=>e.type==='attempt')){const key='error:'+e.key,v=e.value;if(v?.question&&v.solution)all.set(key,{key,aliases:[],word:v.question,definition:v.solution,example:v.detail,audio:v.audio,error:true})}
 return all
}
function savedCards(){
 const all=availableCards(),stored=new Set(events.filter(e=>e.type==='card'&&e.value).map(e=>e.key));
 return [...all.values()].filter(c=>stored.has(c.key)||c.aliases.some(a=>stored.has(a))).map(c=>{
  const history=events.filter(e=>e.type==='review'&&(e.key===c.key||c.aliases.includes(e.key))).map(e=>({...e,key:c.key}));
  return {...c,...cardSchedule(history,c.key),lastReview:history.at(-1)?.value}
 })
}
function cards(){
 const all=savedCards(),due=all.filter(c=>c.isDue||(forceCards&&c.lastReview<3));
 if(!cardCurrent||!due.some(c=>c.key===cardCurrent.key)){cardCurrent=due[0]||null;cardFace=false;cardReverse=!!cardCurrent?.bilingual&&Math.random()<.5}
 const c=cardCurrent;
 app.innerHTML=title('Flashcards','Repetição espaçada e cartões criados a partir dos seus erros.')+'<div class="grid"><div class="card"><div class="metric">'+all.length+'</div>Cartões guardados</div><div class="card"><div class="metric">'+due.length+'</div>Para revisar agora</div></div><h2>Revisão</h2>'+
 (c?'<article class="card"><div class="word" '+(cardReverse?'':'lang="fr"')+'>'+esc(cardReverse?c.definition:c.word)+'</div>'+(!cardReverse?audio(c.audio,'Ouvir cartão'):'')+
 (cardFace?'<p>'+esc(cardReverse?c.word:c.definition)+'</p><p>'+esc(c.example||'')+'</p><div class="row">'+[0,3,4,5].map((v,i)=>btn('rate',['Errei','Difícil','Bom','Fácil'][i],v,'secondary')).join('')+'</div>':btn('flip','Mostrar resposta'))+'</article>':'<div class="empty">Nenhum cartão pendente. Erros voltam em dois minutos; continue estudando ou revise os esquecidos agora.</div>')+
 '<div class="row lesson-footer">'+btn('force-cards','Rever esquecidos agora','','secondary')+btn('go-vocab','Abrir vocabulário','','secondary')+'</div>';
 addGeminiButtons('cards');
}
function conversation(id){
 let currentLesson=getLesson(id||conversationLesson),provided=getUnit(currentLesson?.unitId||id),initial=suggestedUnit(data,events);
 if(provided){conversationLevel=provided.level;conversationUnit=provided.id;conversationLesson=currentLesson?.id||''}
 else if(!conversationLevel){conversationLevel=initial.level;conversationUnit=initial.id}
 let ctx=conversationContext(data,events,{level:conversationLevel,unitId:conversationUnit,includeErrors:shareErrors});
 if(currentLesson){ctx.lesson=currentLesson.title;ctx.lessonObjective=currentLesson.objective;ctx.lessonExamples=currentLesson.examples.map(x=>x.fr).slice(0,4)}
 conversationPrompt=buildConversationPrompt(ctx,conversationMode);
 let options=data.units.filter(u=>u.level===conversationLevel);
 app.innerHTML=title('Conversação com ChatGPT','Treine francês com sua assinatura, sem cobranças de API.')+'<section class="card conversation-card"><h3>Prepare sua conversa</h3><div class="grid"><div><label for="conv-level">Nível de prática</label><select class="input" id="conv-level">'+levels.map(l=>'<option value="'+l+'" '+(l===conversationLevel?'selected':'')+'>'+l+' · '+labels[l]+'</option>').join('')+'</select></div><div><label for="conv-unit">Capítulo</label><select class="input" id="conv-unit"><option value="">Revisar todo o nível</option>'+options.map(u=>'<option value="'+esc(u.id)+'" '+(u.id===conversationUnit?'selected':'')+'>'+u.unit_number+' · '+esc(ptTitle(u))+'</option>').join('')+'</select></div></div><label for="conv-mode">Estilo de prática</label><select class="input" id="conv-mode">'+[['conversation','Conversa livre guiada'],['roleplay','Simulação de situação real'],['exercises','Exercícios orais']].map(([v,t])=>'<option value="'+v+'" '+(v===conversationMode?'selected':'')+'>'+t+'</option>').join('')+'</select><label class="checkline"><input id="conv-errors" type="checkbox" '+(shareErrors?'checked':'')+'> Incluir até quatro erros recentes deste conteúdo ('+ctx.errorCount+' identificados)</label><p>O roteiro inclui apenas informações de estudo. Nenhuma chave de sincronização é compartilhada. Confira o texto antes de enviar.</p><label for="conv-prompt">Roteiro para o tutor</label><textarea id="conv-prompt" rows="8" class="input prompt-preview" readonly>'+esc(conversationPrompt)+'</textarea><div class="row">'+btn('chat-open','Copiar roteiro e abrir ChatGPT')+btn('chat-copy','Só copiar roteiro','','secondary')+'</div><p id="conv-status" role="status"></p><p>Abra o chat, cole e envie o roteiro. Depois toque no ícone de voz. No Android, o link pode abrir o aplicativo ou o navegador, conforme suas configurações.</p><details><summary>Alternativa experimental</summary><p>Abrir com o roteiro no endereço pode preencher a mensagem automaticamente, mas não é garantido. O texto será enviado no endereço do link; prefira copiar se quiser evitar isso.</p><a class="button secondary" id="chat-prefilled" target="_blank" rel="noopener noreferrer" href="'+esc(chatGPTPromptUrl(conversationPrompt))+'">Abrir ChatGPT com roteiro</a></details></section><div class="notice">A conversa exige internet e segue os limites do seu plano ChatGPT. O progresso do curso não registra automaticamente as respostas desse chat.</div>';
 $('#conv-level').addEventListener('change',e=>{conversationLevel=e.target.value;conversationUnit='';conversationLesson='';conversation()});
 $('#conv-unit').addEventListener('change',e=>{conversationUnit=e.target.value;conversationLesson='';conversation()});
 $('#conv-mode').addEventListener('change',e=>{conversationMode=e.target.value;conversation()});
 $('#conv-errors').addEventListener('change',e=>{shareErrors=e.target.checked;conversation()});
}
function copyConversation(open=false){
 const status=$('#conv-status'),field=$('#conv-prompt');
 // Start clipboard write and external navigation in the same click gesture, avoiding popup blocking.
 let copying;try{copying=navigator.clipboard?.writeText(conversationPrompt)}catch{}
 if(!copying){field.focus();field.select();try{copying=document.execCommand('copy')?Promise.resolve():Promise.reject()}catch{copying=Promise.reject()}}
 if(open)window.open(CHATGPT_URL,'_blank','noopener,noreferrer');
 Promise.resolve(copying).then(()=>{status.textContent='Roteiro copiado. Cole-o no chat e ative o modo de voz.'}).catch(()=>{field.focus();field.select();status.textContent='Não foi possível copiar automaticamente. Selecione e copie o roteiro; depois abra o ChatGPT.'});
}
function settings(){app.innerHTML=title('Configurações','Seu progresso fica neste dispositivo e pode sincronizar com o servidor. Versão 0.3.0.')+'<div class="card"><h3>Sincronização privada</h3><p>Cole a mesma chave cadastrada no GitHub. Ela deve ter de 24 a 512 caracteres. Sem chave, seu progresso fica neste dispositivo.</p><label for="token">Chave de sincronização</label><input type="password" id="token" class="input" value="'+esc(token)+'" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false"><div class="row">'+btn('show-token','Mostrar chave','','secondary')+btn('save-token','Salvar e sincronizar')+btn('clear-token','Desconectar','','secondary')+'</div><p id="syncMsg" role="status">'+esc(syncStatus)+'</p></div><h2>Modo offline</h2><div class="card"><h3>Conteúdo de estudo</h3><p>O curso é armazenado no dispositivo após a primeira visita. Instale o aplicativo pelo menu do navegador. Use vozes neurais Gemini. Cada áudio gerado é salvo neste aparelho para escuta offline. A primeira geração exige internet e está sujeita à franquia gratuita.</p>'+tabs()+'<label for="gemini-voice">Voz francesa</label><select id="gemini-voice" class="input">'+VOICES.map(([v,label])=>'<option value="'+v+'">'+v+' — '+label+'</option>').join('')+'<option value="device">Voz local do aparelho</option><option value="legacy">Voz antiga (eSpeak)</option></select><div class="row">'+btn('voice-preview','Ouvir amostra','','secondary')+'</div><p id="voice-status" role="status"></p><label for="audio-speed">Velocidade de reprodução</label><select id="audio-speed" class="input"><option value="0.75">Lenta · 0,75×</option><option value="1">Normal · 1×</option><option value="1.15">Rápida · 1,15×</option></select><div class="row">'+btn('download-audio','Baixar áudio de '+level,level)+btn('remove-audio','Remover áudio de '+level,level,'secondary')+btn('audio-stop','Parar áudio','','secondary')+'</div><p id="offlineMsg" role="status">Verificando áudios...</p></div><h2>Backup</h2><div class="card">'+btn('export','Exportar progresso')+'<label for="import">Importar backup JSON</label><input type="file" id="import" accept=".json,application/json"></div><h2>IA opcional</h2><div class="card"><p>O treino com ChatGPT abre um chat externo usando sua assinatura, sem API. O curso e as revisões continuam independentes de IA. O professor Gemini é opcional e acessível somente com a chave privada de sincronização. Limite de 20 dúvidas e 40 gerações de voz por dia, sujeito à franquia do Google. Sem chamadas automáticas ou faturamento habilitado pelo aplicativo.</p></div>';
 $('#gemini-voice').value=voicePreference();$('#gemini-voice').addEventListener('change',e=>{stopAudio();setPref('mf-gemini-voice',e.target.value);audioStatus(level)});
 $('#audio-speed').value=prefs('mf-audio-speed','1');$('#audio-speed').addEventListener('change',e=>setPref('mf-audio-speed',e.target.value));audioStatus(level);
 $('#import').addEventListener('change',async e=>{try{const b=JSON.parse(await e.target.files[0].text());if(!Array.isArray(b.events))throw Error();const valid=sanitizeEvents(b.events);if(b.events.length&& !valid.length)throw Error();await save(valid);scheduleSync();alert('Importados '+valid.length+' eventos válidos. '+(b.events.length-valid.length)+' inválidos ignorados.');render()}catch{alert('Backup inválido.')}})
}
function syncMessage(message,top='Sincronizar'){syncStatus=message;$('#syncTop').textContent=top;$('#syncTop').setAttribute('title',message);if($('#syncMsg'))$('#syncMsg').textContent=message}
async function sync(show=true){
 if(syncing){if(show)syncQueued=true;return}
 if(!token||!validSyncKey(token)){if(show)syncMessage('Informe uma chave válida, com pelo menos 24 caracteres.','Configurar chave');return}
 if(!navigator.onLine){if(show)syncMessage('Sem internet. Seu progresso permanece neste dispositivo.','Offline');return}
 if(syncBlocked&&!show)return;
 if(!show&&Date.now()-lastSync<10000&&!store.pending(1).length&&!store.hasUncommitted()&&!writeError)return;
 const activeKey=token;syncBlocked=false;syncing=true;syncMessage('Sincronizando…','Sincronizando…');
 try{
  await writeQueue;
  if(store.hasUncommitted()||writeError)await queueWrite(()=>store.commit());
  events=mergeEvents(events,await store.refresh());
  const authorization=await syncAuthorization(activeKey);
  let more=true,iterations=0;
  while(more&&iterations++<100){
   if(token!==activeKey)return;
   const pending=store.pending(100),cursor=store.cursor;
   // The API limits request bytes, which need not equal JS string length.
   while(pending.length>1&&new TextEncoder().encode(JSON.stringify({events:pending,cursor})).length>1900000)pending.pop();
   const r=await fetch('/api/sync?mode=delta',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json',Authorization:authorization},body:JSON.stringify({events:pending,cursor})});
   if(!r.ok){const error=new Error('Falha de sincronização');error.status=r.status;throw error}
   const body=await r.json();
   if(!Array.isArray(body.events)||!body.events.every(validEvent)||!Array.isArray(body.ack)||!Number.isSafeInteger(body.cursor)||body.cursor<cursor||typeof body.hasMore!=='boolean')throw Error('Resposta incremental inválida');
   const allowed=new Set(pending.map(e=>e.id)),ack=[...new Set(body.ack.filter(id=>allowed.has(id)))];
   if(pending.length&&ack.length!==pending.length)throw Error('Confirmação incompleta');
   if(body.hasMore&&body.cursor===cursor)throw Error('Cursor sem avanço');
   if(token!==activeKey)return;
   await queueWrite(()=>store.commit({remoteEvents:body.events,ack,cursor:body.cursor}));
   events=mergeEvents(events,store.all());more=body.hasMore||store.pending(1).length>0||store.hasUncommitted();
  }
  if(token!==activeKey)return;
  if(writeError||store.hasUncommitted())throw Error('Gravação local pendente');
  setPref('mf-sync-token',activeKey);lastSync=Date.now();
  syncMessage(more?'Mais alterações pendentes. A sincronização continuará.':'Progresso sincronizado.',more?'Sincronizar':'Sincronizado');
  if(more)scheduleSync();
  if(!$('#syncMsg')&&!location.hash.startsWith('#quiz')&&!location.hash.startsWith('#lesson')&&!location.hash.startsWith('#conversation'))render();
 }catch(e){
  if(token!==activeKey)return;
  if(e.status===401){syncBlocked=true;syncMessage('Chave não reconhecida (401). Confira a chave. Seu progresso local está preservado.','Conferir chave')}
  else if(writeError||store.hasUncommitted())syncMessage('Há respostas ainda não gravadas. Exporte um backup antes de fechar e tente novamente.','Atenção');
  else syncMessage('Não foi possível sincronizar'+(e.status?' (HTTP '+e.status+')':'')+'. Seu progresso local está preservado.','Tentar sincronizar');
 }finally{syncing=false;if(syncQueued){syncQueued=false;queueMicrotask(()=>sync(true))}}
}
// Optional self-listening: the microphone and recording stay in this tab.
// No file, server, or sync event receives the captured audio. Limit duration.
let recordingGeneration=0,recording=null,recordingUrl='',recordingTimer=null;
const supportsRecording=()=>typeof MediaRecorder==='function'&&!!navigator.mediaDevices?.getUserMedia;
function recordingControls(){return supportsRecording()?'<p>Escute sua própria pronúncia (opcional). A gravação é temporária, não é enviada nem avaliada.</p><div class="row">'+btn('record-start','Gravar voz','','secondary')+btn('record-stop','Parar gravação','','secondary').replace('<button ','<button disabled ')+btn('record-clear','Apagar gravação','','secondary').replace('<button ','<button disabled ')+'</div><p id="record-status" role="status"></p><audio id="record-play" controls hidden></audio>':''}
function recordingState(status='',busy=false,listenable=false){
 const el=$('#record-status');if(!el)return;el.textContent=status;
 const start=$('[data-action="record-start"]'),stop=$('[data-action="record-stop"]'),clear=$('[data-action="record-clear"]');
 if(start)start.disabled=busy;if(stop)stop.disabled=!busy||!recording||recording.recorder.state==='inactive';if(clear)clear.disabled=!busy&&!listenable;
}
function clearRecording(){
 recordingGeneration++;clearTimeout(recordingTimer);recordingTimer=null;
 const old=recording;recording=null;
 if(old){try{if(old.recorder.state!=='inactive')old.recorder.stop()}catch{}old.stream.getTracks().forEach(t=>t.stop())}
 const player=$('#record-play');if(player){player.pause();player.removeAttribute('src');player.hidden=true}
 if(recordingUrl){URL.revokeObjectURL(recordingUrl);recordingUrl=''}
 recordingState();
}
function stopRecording(){
 clearTimeout(recordingTimer);recordingTimer=null;
 if(recording?.recorder.state==='recording'||recording?.recorder.state==='paused'){
  try{recording.recorder.stop();recordingState('Processando a gravação…',true)}catch{clearRecording();recordingState('Não foi possível finalizar a gravação.')}
 }
}
async function startRecording(){
 if(!supportsRecording()||recording)return;
 clearRecording();stopAudio();
 const generation=recordingGeneration,route=location.hash,chunks=[];
 recordingState('Solicitando acesso ao microfone…',true);
 let stream;
 try{
  stream=await navigator.mediaDevices.getUserMedia({audio:true});
  if(generation!==recordingGeneration||location.hash!==route||!$('#record-status')){stream.getTracks().forEach(t=>t.stop());return}
  const recorder=new MediaRecorder(stream);recording={recorder,stream};
  recorder.ondataavailable=e=>{if(e.data?.size)chunks.push(e.data)};
  recorder.onerror=()=>{if(generation===recordingGeneration){clearRecording();recordingState('Não foi possível gravar neste dispositivo.')}};
  recorder.onstop=()=>{
   stream.getTracks().forEach(t=>t.stop());
   if(generation!==recordingGeneration)return;clearTimeout(recordingTimer);recordingTimer=null;recording=null;
   const player=$('#record-play');
   if(!player||!chunks.length){recordingState('Nenhum áudio capturado. Tente novamente.');return}
   const type=recorder.mimeType||chunks[0].type;
   recordingUrl=URL.createObjectURL(new Blob(chunks,{type}));player.src=recordingUrl;player.hidden=false;recordingState('Gravação pronta para ouvir.',false,true);
  };
  recorder.start();recordingState('Gravando… limite de 2 minutos.',true);recordingTimer=setTimeout(stopRecording,120000);
 }catch(e){
  stream?.getTracks().forEach(t=>t.stop());
  if(generation===recordingGeneration){clearRecording();recordingState('Microfone indisponível ou acesso não autorizado.')}
 }
}
function hasLocalVoice(){return 'speechSynthesis' in window&&speechSynthesis.getVoices().some(v=>v.lang.toLowerCase().startsWith('fr')&&v.localService)}
function stopAudio(){audioGeneration++;audioPlayer?.pause();audioPlayer=null;if(audioBlobUrl){URL.revokeObjectURL(audioBlobUrl);audioBlobUrl=null}if('speechSynthesis' in window)speechSynthesis.cancel()}
async function speakNeural(key,text,lines,voice,generation){
 const blob=await geminiAudio({key,text,lines,voice,token});if(generation!==audioGeneration)return;
 audioBlobUrl=URL.createObjectURL(blob);audioPlayer=new Audio(audioBlobUrl);audioPlayer.playbackRate=Number(prefs('mf-audio-speed','1'))||1;await audioPlayer.play();
}
async function playGeminiPreview(b){
 const voice=voicePreference(),text="Bonjour ! Je m'appelle Camille. Si j'avais plus de temps, je voyagerais en France. Et vous, qu'est-ce que vous aimeriez faire ?";
 if(!neuralVoice(voice)){if(voice==='device'){const v=speechSynthesis.getVoices().find(v=>v.lang.startsWith('fr')&&v.localService);if(v){stopAudio();const u=new SpeechSynthesisUtterance(text);u.voice=v;speechSynthesis.speak(u);return}}alert('Selecione uma voz Gemini para testar a amostra.');return}
 stopAudio();const generation=audioGeneration,st=$('#voice-status');b.disabled=true;st.textContent='Preparando amostra…';
 try{await speakNeural('preview-v1',text,undefined,voice,generation);st.textContent='Amostra da voz '+voice+'.'}catch(e){st.textContent=e.message}finally{b.disabled=false}
}
async function playAudio(key){
 const text=data.audio[key];if(!text)return;stopAudio();const generation=audioGeneration,speed=Number(prefs('mf-audio-speed','1'))||1,voice=voicePreference();
 if(neuralVoice(voice)){
  try{await speakNeural(key,text,data.audioSegments?.[key],voice,generation)}catch(e){if(generation===audioGeneration)alert(e.message+' Se necessário, escolha outra voz nas configurações ou pule a questão.')}return;
 }
 if(voice==='legacy'&&audioIndex.has(key)){let a=new Audio('/audio/'+key+'.mp3');audioPlayer=a;a.playbackRate=speed;try{await a.play();return}catch{if(generation!==audioGeneration)return}}
 if(generation!==audioGeneration)return;
 if('speechSynthesis' in window){const v=speechSynthesis.getVoices().find(v=>v.lang.toLowerCase().startsWith('fr')&&v.localService);if(v){let u=new SpeechSynthesisUtterance(text);u.voice=v;u.lang='fr-FR';u.rate=.9*speed;speechSynthesis.speak(u);return}}
 alert('Áudio indisponível. Escolha uma voz Gemini ou instale uma voz francesa local.')
}
function audioKeys(l){
 const ids=new Set();data.vocabulary.filter(v=>v.level===l).forEach(v=>v.words.forEach(w=>{ids.add(w.audio);ids.add(w.exampleAudio)}));data.phrasebook.filter(v=>v.level===l).forEach(v=>v.phrases.forEach(w=>ids.add(w.audio)));data.grammar.filter(v=>v.level===l).forEach(v=>v.examples.forEach(w=>ids.add(w.audio)));
 (data.lessons||[]).filter(x=>x.unitId.startsWith(l.toLowerCase()+'-')).forEach(x=>{x.examples.forEach(e=>ids.add(e.audio));ids.add(x.dialogue.audio);ids.add(x.reading.audio);x.dialogue.lines.forEach(e=>ids.add(e.audio))});
 return [...ids].filter(k=>k&&data.audio[k])
}
async function audioStatus(l){const msg=$('#offlineMsg');if(!msg)return;const voice=voicePreference();if(neuralVoice(voice)){try{const c=await caches.open(GEMINI_CACHE),keys=audioKeys(l),cached=new Set((await c.keys()).map(r=>new URL(r.url).pathname));let n=keys.filter(k=>cached.has(cachePath(k,voice))).length;msg.textContent=n+' de '+keys.length+' áudios '+voice+' salvos. Gere mais enquanto estiver online.'}catch{msg.textContent='Cache indisponível.'}return}try{const c=await caches.open('mf-audio-v1'),keys=audioKeys(l),cached=new Set((await c.keys()).map(r=>new URL(r.url).pathname));let n=keys.filter(k=>cached.has('/audio/'+k+'.mp3')).length;const bytes=keys.filter(k=>cached.has('/audio/'+k+'.mp3')).reduce((a,k)=>a+(audioSizes[k]||0),0);msg.textContent=n+' de '+keys.length+' áudios armazenados neste nível.'+(bytes?' · '+(bytes/1048576).toFixed(1)+' MB.':'');if(n===keys.length&&n)msg.textContent+=' Pronto para escuta offline.'}catch{msg.textContent='Armazenamento de áudio indisponível.'}}
async function downloadAudio(l){
 const avail=audioKeys(l),msg=$('#offlineMsg');if(!msg)return;
 const voice=voicePreference();
 if(neuralVoice(voice)){
  if(!navigator.onLine){msg.textContent='Conecte à internet para gerar novos áudios.';return}
  if(!confirm('Gerar até 10 áudios ainda não salvos para '+voice+'? Serão usados créditos gratuitos da API.'))return;
  let n=0;try{for(const key of avail){if(await geminiCached(key,voice))continue;if(n>=10)break;msg.textContent='Gerando áudio '+(n+1)+' de até 10…';await geminiAudio({key,text:data.audio[key],lines:data.audioSegments?.[key],voice,token});n++}msg.textContent=n+' áudios preparados. Repita depois para continuar.'}catch(e){msg.textContent=n+' áudios preparados. '+e.message}return;
 }
 if(voice==='device'){msg.textContent='Baixe os dados de voz francesa nas configurações do Android.';return}

 if(!navigator.onLine){msg.textContent='Conecte-se para baixar os áudios.';return}
 if(!avail.length){msg.textContent='O servidor não possui áudios pré-gerados para este nível.';return}
 try{let c=await caches.open('mf-audio-v1'),done=0;for(let i=0;i<avail.length;i+=6){await Promise.all(avail.slice(i,i+6).map(async k=>{let url='/audio/'+k+'.mp3';if(!(await c.match(url)))await c.add(url);done++}));msg.textContent=done+' de '+avail.length+' áudios baixados';}msg.textContent='Áudios armazenados: '+done+'.';navigator.storage?.persist?.().catch(()=>{})}catch{msg.textContent='Download interrompido; tente novamente. Os arquivos baixados foram mantidos.'}
}
async function removeAudio(l){
 if(!confirm('Remover o pacote de áudio deste nível? O progresso será preservado.'))return;
 const voice=voicePreference();if(neuralVoice(voice)){try{const c=await caches.open(GEMINI_CACHE);for(const k of audioKeys(l))await c.delete(cachePath(k,voice));audioStatus(l)}catch{if($('#offlineMsg'))$('#offlineMsg').textContent='Não foi possível remover o áudio.'}return}
 try{const c=await caches.open('mf-audio-v1'),usedElsewhere=new Set(levels.filter(x=>x!==l).flatMap(audioKeys));for(const k of audioKeys(l))if(!usedElsewhere.has(k))await c.delete('/audio/'+k+'.mp3');audioStatus(l)}catch{if($('#offlineMsg'))$('#offlineMsg').textContent='Não foi possível remover o pacote.'}
}
function addGeminiButtons(route){
 if(!['lesson','grammar','vocab','unit','cards','mistakes'].includes(route))return;
 for(const card of app.querySelectorAll('.card')){
  if(card.querySelector('[data-action="gemini-question"]')||card.querySelector('.card')||(route==='cards'&&card.tagName!=='ARTICLE'))continue;
  const b=document.createElement('button');b.className='secondary small gemini-help';b.dataset.action='gemini-question';b.textContent='✦ Tirar dúvida com Gemini';card.append(b);
 }
}
let geminiDialog=null;
function showGemini(b){
 geminiDialog?.remove();
 const [route,id]=(location.hash.slice(1)||'home').split('/');
 let context='Nível de estudo: '+level+'\n';
 if(route==='quiz'&&quiz?.qs[quiz.i]){
  const q=quiz.qs[quiz.i],answered=quiz.chosen!==null;
  context+='Capítulo: '+quiz.heading+'\nExercício: '+q.question+'\n'+(q.passage||'')+'\n'+(answered?'Respondido: '+quiz.chosen+'\nResposta-modelo: '+q.correct+'\n'+(q.detail||''):'Exercício em andamento: dê pistas, não revele a solução. Opções: '+(q.options||[]).join(' | '));
 }else{
  const l=getLesson(id),u=getUnit(id)||getUnit(l?.unitId);if(u)context+='Capítulo: '+ptTitle(u)+'\n';if(l)context+='Microaula: '+l.title+' — '+l.objective+'\n';
  const card=b.closest('.card');context+=(card?.innerText||app.querySelector('h1')?.innerText||'').replace(/✦ Tirar dúvida com Gemini/g,'').slice(0,5700);
  const draft=card?.querySelector('textarea');if(draft?.value)context+='\nMinha produção: '+draft.value.slice(0,900);
 }
 context=context.slice(0,6900);
 const dlg=document.createElement('dialog');dlg.className='gemini-dialog';geminiDialog=dlg;
 dlg.innerHTML='<form method="dialog"><div class="row spread"><h2>✦ Professor Gemini</h2><button class="secondary" aria-label="Fechar">Fechar</button></div></form><p>Contexto desta atividade. A pergunta e o conteúdo selecionado serão enviados ao Google; não coloque informações pessoais.</p><details><summary>Ver contexto enviado</summary><pre id="gemini-context"></pre></details><label for="gemini-query">Sua dúvida</label><textarea id="gemini-query" class="input" rows="3" maxlength="1000" placeholder="Por que esta resposta está correta?"></textarea><div class="row"><button id="gemini-send">Perguntar</button><button id="gemini-explain" class="secondary">Explique este conteúdo</button></div><p id="gemini-status" role="status"></p><div id="gemini-reply"></div>';
 document.body.append(dlg);dlg.querySelector('#gemini-context').textContent=context;dlg.showModal();
 let busy=false,last='';
 async function ask(q){
  if(busy||!q.trim())return;busy=true;
  const st=dlg.querySelector('#gemini-status'),res=dlg.querySelector('#gemini-reply');st.textContent='Consultando Gemini…';
  try{const x=await geminiAsk((context+(last?'\nExplicação anterior: '+last.slice(-1600):'')).slice(0,7000),q,token);last=x.answer;res.textContent=x.answer;st.textContent=x.cached?'Explicação salva neste aparelho.':'Explicação do Gemini. Confira o conteúdo; a IA pode errar.'}
  catch(e){st.textContent=e.message}finally{busy=false}
 }
 dlg.querySelector('#gemini-send').onclick=()=>ask(dlg.querySelector('#gemini-query').value);
 dlg.querySelector('#gemini-explain').onclick=()=>ask('Explique este conteúdo em português, com exemplos em francês.');
 dlg.addEventListener('close',()=>{dlg.remove();if(geminiDialog===dlg)geminiDialog=null});
}
function render(){if(!data)return;clearRecording();let [route,id]=(location.hash.slice(1)||'home').split('/');document.querySelectorAll('#nav a').forEach(a=>{const active=a.hash==='#'+route;a.classList.toggle('active',active);if(active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')});if(route==='home')home();else if(route==='course'||route==='review')course(route==='review');else if(route==='unit')unit(id);else if(route==='lesson')lesson(id);else if(route==='grammar')grammar(id);else if(route==='vocab')vocab(id);else if(route==='library')library();else if(route==='quiz')renderQuiz();else if(route==='mistakes')mistakes();else if(route==='cards')cards();else if(route==='settings')settings();else if(route==='conversation')conversation(id);else home();addGeminiButtons(route);window.scrollTo(0,0)}
app.addEventListener('click',async e=>{
 const b=e.target.closest('button[data-action]');if(!b)return;const a=b.dataset.action,v=b.dataset.value;
 if(a==='gemini-question')showGemini(b);
 else if(a==='voice-preview')playGeminiPreview(b);
 else if(a==='route')navigate(v);
 else if(a==='conversation-unit'||a==='conversation-lesson'){conversationLevel='';conversationUnit='';conversationLesson='';navigate(v?'conversation/'+v:'conversation')}
 else if(a==='chat-open')copyConversation(true);else if(a==='chat-copy')copyConversation();
 else if(a==='level'){level=v;setPref('mf-level',v);render()}
 else if(a==='lib'){lib=v;search='';library()}
 else if(a==='open-unit')navigate('unit/'+v);else if(a==='open-lesson')navigate('lesson/'+v);
 else if(a==='grammar'||a==='vocab')navigate(a+'/'+v);
 else if(a==='resume'){navigate('quiz');renderQuiz()}
 else if(a==='lesson-quiz'){const l=getLesson(v);if(l)await startQuiz(lessonQuestions(l).map(q=>({...q,lessonId:l.id,unitId:l.unitId})),l.title,l.id,'lesson')}
 else if(a==='quick'||a==='full'){const u=getUnit(v);if(!u)return;const pool=lessonPool(u),wrong=recentErrors().map(e=>e.key);await startQuiz(a==='quick'?sampleBySkill(pool,18,seed(),wrong):sampleBySkill(pool,36,seed(),wrong),ptTitle(u),v,'chapter')}
 else if(a==='level-quiz'){
  level=v;setPref('mf-level',v);
  const units=data.units.filter(u=>u.level===v),pool=units.flatMap(lessonPool),base=data.assessment.filter(q=>q.difficulty===v).map(q=>({...q,detail:'Banco de nivelamento FreeLingo'}));
  let selected=v==='C1'||v==='C2'?base:sampleBySkill(pool,40,seed(),recentErrors().map(e=>e.key));
  await startQuiz(selected,'Diagnóstico '+v,v,'diagnostic')
 }
 else if(a==='answer')answer(quiz?.qs[quiz.i]?.options?.[Number(v)]);
 else if(a==='submit-text')answer($('#quiz-response')?.value);
 else if(a==='order'){if(quiz.chosen===null&&!quiz.order.includes(Number(v))){quiz.order.push(Number(v));persistQuiz();renderQuiz()}}
 else if(a==='unorder'){if(quiz.chosen===null){quiz.order.splice(Number(v),1);persistQuiz();renderQuiz()}}
 else if(a==='submit-order'){const q=quiz.qs[quiz.i];if(quiz.order.length===q.tokens.length)answer(quiz.order.map(i=>q.tokens[i]).join(' '));else alert('Use todas as palavras.')}
 else if(a==='next')advance();else if(a==='skip-audio'&&quiz?.chosen===null)advance(true);
 else if(a==='retry-errors'){const qs=recentErrors().map(e=>({id:e.key,question:e.value.question,options:e.value.options,answers:e.value.answers||[e.value.solution],correct:e.value.solution,detail:e.value.detail,skill:e.value.skill,audio:e.value.audio,type:e.value.exerciseType||'choice',passage:e.value.passage,transcript:e.value.transcript,tokens:e.value.tokens,unitId:e.value.unitId,lessonId:e.value.lessonId}));await startQuiz(qs,'Revisão de erros',null,'review')}
 else if(a==='self-practice'){const [id,k]=v.split('|'),l=getLesson(id),t=l?.[k];if(!t)return;event('attempt',id+'-self-'+k,{correct:true,chosen:'Prática autorregistrada, sem avaliação automática',question:t.prompt,options:[],solution:t.model,detail:'Autoavaliação, não nota de domínio.',skill:k,lessonId:id,unitId:l.unitId});$('#practice-'+k+'-status').textContent='Prática registrada. Compare com o modelo; não foi avaliada automaticamente.'}
 else if(a==='record-start')startRecording();else if(a==='record-stop')stopRecording();else if(a==='record-clear')clearRecording();
 else if(a==='audio'){const label=b.textContent;b.disabled=true;b.textContent='Preparando…';try{await playAudio(v)}finally{b.textContent=label;b.disabled=false}}else if(a==='audio-stop')stopAudio();
 else if(a==='prepare-lesson-audio'){const l=getLesson(v),voice=voicePreference();if(!l||!neuralVoice(voice)){alert('Selecione uma voz Gemini nas configurações.');return}if(!navigator.onLine){alert('Conecte à internet para preparar os áudios.');return}const keys=[...new Set([...l.examples.map(x=>x.audio),l.reading.audio,l.dialogue.audio,...l.dialogue.lines.map(x=>x.audio)])].filter(Boolean);b.disabled=true;let n=0;try{for(const key of keys){b.textContent='Preparando '+(n+1)+'/'+keys.length;await geminiAudio({key,text:data.audio[key],lines:data.audioSegments?.[key],voice,token});n++}b.textContent='Áudios preparados ✓'}catch(e){alert(n+' de '+keys.length+' preparados. '+e.message);b.textContent='Continuar preparação'}finally{b.disabled=false}}

 else if(a==='save-card'){if(!events.some(e=>e.type==='card'&&e.key===v))event('card',v,true);b.textContent='Guardado ✓';b.disabled=true}
 else if(a==='save-set'){const group=data.vocabulary.find(x=>x.id===v);for(const w of group.words){const k=vocabKey(v,w);if(!events.some(e=>e.type==='card'&&e.key===k))event('card',k,true)}b.textContent='Lista guardada ✓';b.disabled=true}
 else if(a==='flip'){cardFace=true;cards()}
 else if(a==='rate'&&cardCurrent){event('review',cardCurrent.key,Number(v));cardFace=false;cardCurrent=null;forceCards=false;cards()}
 else if(a==='force-cards'){forceCards=true;cardCurrent=null;cards()}
 else if(a==='go-vocab'){lib='vocab';navigate('library')}
 else if(a==='show-token'){let field=$('#token');field.type=field.type==='password'?'text':'password';b.textContent=field.type==='password'?'Mostrar chave':'Ocultar chave'}
 else if(a==='save-token'){let candidate=normalizeSyncKey($('#token').value);if(!validSyncKey(candidate)){syncMessage('Informe uma chave válida de 24 a 512 caracteres.','Configurar chave');return}token=candidate;syncBlocked=false;sync(true)}
 else if(a==='clear-token'){token='';syncQueued=false;syncBlocked=false;try{localStorage.removeItem('mf-sync-token')}catch{}syncMessage('Desconectado. Progresso local preservado.');settings()}
 else if(a==='download-audio')downloadAudio(v);else if(a==='remove-audio')removeAudio(v);
 else if(a==='export'){let url=URL.createObjectURL(new Blob([JSON.stringify({version:2,events},null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='mon-francais-backup.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),5000)}
});
function network(){$('#network').textContent=navigator.onLine?'Online':'Offline';if(navigator.onLine&&token)scheduleSync()}
window.addEventListener('pagehide',clearRecording);
window.addEventListener('beforeunload',e=>{if(store.hasUncommitted()){e.preventDefault();e.returnValue=''}});
window.addEventListener('online',network);window.addEventListener('offline',network);window.addEventListener('hashchange',()=>{stopAudio();render()});window.addEventListener('focus',()=>{if(token&&navigator.onLine)scheduleSync()});setInterval(()=>{if(token&&navigator.onLine&&!document.hidden)sync(false)},120000);
$('#syncTop').addEventListener('click',()=>token?sync(true):navigate('settings'));
try{
 events=await store.init();
 data=await (await fetch('/catalog.json')).json();try{audioIndex=new Set(await(await fetch('/audio-index.json')).json());audioSizes=await(await fetch('/audio-sizes.json')).json()}catch{}
 if(!levels.includes(level))level='A2';render();network();
 if(store.degraded)syncMessage('Armazenamento alternativo em uso. Exporte backups regulares.','Backup');
 if('serviceWorker' in navigator){
  let hadController=!!navigator.serviceWorker.controller;const registration=await navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'});registration.update().catch(()=>{});
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(hadController){persistQuiz();if(confirm('Nova versão disponível. Atualizar agora?'))writeQueue.finally(()=>location.reload())}hadController=true});
 }
}catch(e){app.textContent='Não foi possível carregar o curso. Abra online na primeira visita.';console.error(e)}
