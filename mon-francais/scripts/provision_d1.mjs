// Provision only the named personal-use D1 database; never delete data or change the account plan.
import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const configFile=fileURLToPath(new URL('../wrangler.jsonc',import.meta.url));
const name='mon-francais-progress';
export async function ensureDatabase(api,name){
 const u=new URLSearchParams({name,per_page:'100',page:'1'});
 let current=await api('GET','/d1/database?'+u);
 if(!Array.isArray(current.result))throw Error('Resposta D1 inesperada.');
 let matches=current.result.filter(db=>db.name===name);
 if(matches.length>1)throw Error('Mais de um banco com este nome; interrompido para preservar dados.');
 if(matches.length===1)return matches[0].uuid;
 const created=await api('POST','/d1/database',{name});
 return created.result?.uuid;
}
async function main(){
 const account=process.env.CLOUDFLARE_ACCOUNT_ID,token=process.env.CLOUDFLARE_API_TOKEN;
 if(!/^[a-f0-9]{32}$/i.test(account||'')||!token)throw Error('Credenciais Cloudflare ausentes ou inválidas.');
 const api=async(method,path,body)=>{
  const r=await fetch('https://api.cloudflare.com/client/v4/accounts/'+account+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});
  const data=await r.json();
  if(!r.ok||!data.success)throw Error('Cloudflare D1: HTTP '+r.status+' (códigos: '+(data.errors||[]).map(e=>e.code).join(',')+'). Confira as permissões do token.');
  return data;
 };
 const uuid=await ensureDatabase(api,name);
 if(!/^[a-f0-9-]{36}$/i.test(uuid||''))throw Error('ID do banco D1 inválido.');
 const config=JSON.parse(await readFile(configFile,'utf8'));
 const binding=config.d1_databases.find(x=>x.binding==='DB'&&x.database_name===name);
 if(!binding)throw Error('Binding D1 esperado não encontrado.');
 binding.database_id=uuid;
 // Only the ephemeral CI checkout is modified. Nothing is committed, and credentials are not written.
 await writeFile(configFile,JSON.stringify(config,null,2)+'\n');
 console.log('Banco D1 existente ou provisionado; vinculação DB pronta.');
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1])main().catch(e=>{console.error(e.message);process.exitCode=1});
