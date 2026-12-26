import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeSyncKey,validSyncKey,syncAuthorization,verifySyncAuthorization} from '../public/sync-auth.js';
import worker from '../worker.mjs';
const ascii='test-credential-only-1234567890';
const unicode='Clé-de-test-é-ç-🔑-123456789012345';
test('normalises whitespace and equivalent Unicode, never sends Unicode in headers',async()=>{
 const original='  '+unicode.normalize('NFD')+'  ';
 assert.equal(normalizeSyncKey(original),unicode);
 assert.ok(validSyncKey(original));
 assert.equal(await syncAuthorization(original),await syncAuthorization(unicode));
 assert.match(await syncAuthorization(original),/^Bearer mf1\.[a-f0-9]{64}$/);
 assert.ok(await verifySyncAuthorization(await syncAuthorization(original),unicode));
 assert.ok(await verifySyncAuthorization(await syncAuthorization(unicode),original));
 assert.equal(await verifySyncAuthorization(await syncAuthorization(ascii),unicode),false);
});
test('retains ASCII legacy auth but rejects wrong, short, control and empty keys',async()=>{
 assert.ok(await verifySyncAuthorization('Bearer '+ascii,' '+ascii+' '));
 assert.equal(await verifySyncAuthorization('Bearer '+ascii+'x',ascii),false);
 assert.equal(await verifySyncAuthorization('',ascii),false);
 assert.equal(await verifySyncAuthorization('Bearer '+ascii,'short'),false);
 assert.equal(validSyncKey(ascii+'\nx'),false);
 await assert.rejects(syncAuthorization('short'));
});
test('worker distinguishes wrong credentials and missing server config',async()=>{
 const request=auth=>new Request('https://example.test/api/sync',auth?{headers:{Authorization:auth}}:{});
 assert.equal((await worker.fetch(request(),{SYNC_TOKEN:ascii})).status,401);
 assert.equal((await worker.fetch(request(),{})).status,503);
 // No database is intentionally injected: a correctly authenticated call reaches 503, not 401.
 assert.equal((await worker.fetch(request(await syncAuthorization(unicode)),{SYNC_TOKEN:unicode})).status,503);
});
