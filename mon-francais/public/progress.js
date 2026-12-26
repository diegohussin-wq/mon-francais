// Shared offline/back-end event validation. Event identifiers are immutable;
// malformed archived records are ignored, never silently deleted.
export const MAX_EVENT_LENGTH=10000;
export const MAX_BATCH=500;
export const PAGE_SIZE=300;
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const string=v=>typeof v==='string';
const text=(v,n=250)=>string(v)&&v.length>0&&v.length<=n;
const nullableString=v=>v===undefined||v===null||string(v);
const optionalStrings=v=>v===undefined||Array.isArray(v)&&v.every(string);
const score=v=>Number.isFinite(v)&&v>=0&&v<=1;
const count=v=>Number.isSafeInteger(v)&&v>=0;
const skills=v=>v===undefined||(object(v)&&Object.values(v).every(x=>score(x)||
 (object(x)&&Object.entries(x).every(([k,y])=>k==='score'?score(y):k==='passed'?typeof y==='boolean':count(y)))));
function assessment(v){
 // 0.1.0 backups may omit count; all new assessments contain it.
 return object(v)&&score(v.score)&&typeof v.passed==='boolean'&&(v.count===undefined||count(v.count))&&skills(v.skills);
}
function attempt(v){
 return object(v)&&typeof v.correct==='boolean'&&string(v.chosen)&&
 text(v.question,MAX_EVENT_LENGTH)&&text(v.solution,MAX_EVENT_LENGTH)&&
 Array.isArray(v.options)&&v.options.every(string)&&text(v.skill,80)&&
 nullableString(v.detail)&&nullableString(v.audio)&&nullableString(v.unitId)&&nullableString(v.lessonId)&&
 nullableString(v.passage)&&nullableString(v.transcript)&&optionalStrings(v.answers)&&optionalStrings(v.tokens)&&
 (v.exerciseType===undefined||['choice','translation','dictation','fill','order'].includes(v.exerciseType))&&
 (v.exerciseType!=='order'||Array.isArray(v.tokens)&&v.tokens.length>=3);
}
export function validEvent(e){
 if(!object(e)||!string(e.id)||!/^[a-zA-Z0-9-]{8,90}$/.test(e.id)||!text(e.key)||!Number.isFinite(e.at)||!Object.hasOwn(e,'value'))return false;
 try{if(JSON.stringify(e).length>MAX_EVENT_LENGTH)return false}catch{return false}
 switch(e.type){
  case 'attempt':return attempt(e.value);
  case 'chapter':case 'lesson':case 'diagnostic':return assessment(e.value);
  case 'review':return Number.isInteger(e.value)&&e.value>=0&&e.value<=5;
  case 'card':return typeof e.value==='boolean';
  default:return false;
 }
}
export const sanitizeEvents=events=>Array.isArray(events)?events.filter(validEvent):[];
export function parseStoredEvent(payload){
 try{const e=JSON.parse(payload);return validEvent(e)?e:null}catch{return null}
}
export function parseCursor(value){
 if(value===undefined||value===null)return 0;
 if(typeof value==='string'){if(!/^\d+$/.test(value))return null;value=Number(value)}
 return Number.isSafeInteger(value)&&value>=0?value:null;
}
export function deltaPage(rows,cursor,accepted=[]){
 // A look-ahead row determines hasMore; the cursor advances over invalid
 // records too, so legacy corruption cannot stall pagination.
 const page=rows.slice(0,PAGE_SIZE);
 return {
  events:page.map(row=>parseStoredEvent(row.payload)).filter(Boolean),
  cursor:page.length?Number(page[page.length-1].seq):cursor,
  hasMore:rows.length>PAGE_SIZE,
  ack:[...new Set(accepted.map(e=>e.id))]
 };
}
