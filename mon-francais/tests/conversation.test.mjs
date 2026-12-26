import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {suggestedUnit,conversationContext,buildConversationPrompt,chatGPTPromptUrl} from '../public/conversation.js';
const data=JSON.parse(readFileSync(new URL('../public/catalog.json',import.meta.url)));
test('conversation: initial suggestion and current revision, not a certified level',()=>{
 assert.equal(suggestedUnit(data,[]).id,'a2-unit-6');
 assert.equal(suggestedUnit(data,[{type:'chapter',key:'a1-unit-2'}]).id,'a1-unit-2');
 const ctx=conversationContext(data,[{type:'chapter',key:'a2-unit-6',value:{score:.76}}],{level:'A2',unitId:'a2-unit-6'});
 let prompt=buildConversationPrompt(ctx,'exercises');
 assert.match(prompt,/A2/);assert.match(prompt,/76%/);assert.match(prompt,/exercícios orais/);assert.match(prompt,/não certificado/);
 assert.equal(new URL(chatGPTPromptUrl(prompt)).searchParams.get('prompt'),prompt);
});
test('conversation: errors are opt-in and scoped, no sync token or unrelated information',()=>{
 const events=[{type:'attempt',key:'a2-unit-6-valid',value:{correct:false,question:'Futur ?',chosen:'vais',solution:'irai',skill:'grammar'}},{type:'attempt',key:'a1-unit-2-invalid',value:{correct:false,question:'UNRELATED',chosen:'x',solution:'y'}},{type:'attempt',key:'a2-unit-6-fixed',value:{correct:false,question:'FIXED'}},{type:'attempt',key:'a2-unit-6-fixed',value:{correct:true}}];
 let cfg={level:'A2',unitId:'a2-unit-6'};
 const privateCtx=conversationContext(data,events,cfg);assert.equal(privateCtx.errorCount,1);assert.equal(privateCtx.errors.length,0);assert.doesNotMatch(buildConversationPrompt(privateCtx),/Futur \?/);
 const prompt=buildConversationPrompt(conversationContext(data,events,{...cfg,includeErrors:true}));
 assert.match(prompt,/Futur \?/);assert.doesNotMatch(prompt,/UNRELATED|FIXED|SYNC_TOKEN/);
});
