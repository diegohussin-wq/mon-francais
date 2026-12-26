// Versioned credential encoding. A digest is a bearer credential too: never log it.
export const normalizeSyncKey = value => typeof value === 'string' ? value.normalize('NFC').trim() : '';
export const validSyncKey = value => {
 const key = normalizeSyncKey(value);
 return Array.from(key).length >= 24 && Array.from(key).length <= 512 && !/[\u0000-\u001f\u007f]/u.test(key);
};
const hash = async text => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2,'0')).join('');
export async function syncAuthorization(value) {
 const key = normalizeSyncKey(value);
 if (!validSyncKey(key)) throw new Error('Chave de sincronização inválida.');
 return 'Bearer mf1.' + hex(await hash('mon-francais-sync-v1\0' + key));
}
async function fixedCompare(a,b) {
 const [x,y]=await Promise.all([hash(a),hash(b)]);
 let mismatch=0;
 for(let i=0;i<x.length;i++) mismatch |= x[i]^y[i];
 return mismatch===0;
}
export async function verifySyncAuthorization(header,value) {
 const key=normalizeSyncKey(value);
 if(!validSyncKey(key)||typeof header!=='string') return false;
 // Keep the original printable ASCII bearer scheme for older installed clients.
 if(await fixedCompare(header,await syncAuthorization(key))) return true;
 return /^[\x20-\x7e]+$/.test(key) && await fixedCompare(header,'Bearer '+key);
}
