const {join,resolve,dirname}=require('node:path');
const {readFile,writeFile,open,rename,mkdir,readdir,stat,copyFile,rm}=require('node:fs/promises');
const {randomBytes}=require('node:crypto');
const KEYS=['pcProfiles','profileAddons','addons','profileCollections','library','settings','subtitleProfiles','avProfiles','searchHistory'];
const MAX_BYTES=32*1024*1024, MARK='SUA_CHAVE_AQUI', URL_MARK='SUA_URL_PRIVADA_AQUI_';
const isObject=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const plain=(value,depth=0)=>{
 if(depth>45)throw Error('Backup muito profundo.');
 if(value===null||typeof value==='string'||typeof value==='boolean'||(typeof value==='number'&&Number.isFinite(value)))return;
 if(Array.isArray(value)){for(const item of value)plain(item,depth+1);return;}
 if(!isObject(value))throw Error('Dados invalidos.');
 for(const [key,item] of Object.entries(value)){if(['__proto__','constructor','prototype'].includes(key))throw Error('Chave invalida no backup.');plain(item,depth+1);}
};
const validURL=value=>{try{const u=new URL(value);return ['http:','https:'].includes(u.protocol)&&!u.username&&!u.password;}catch{return false;}};
function validateData(data,redacted=false){
 if(!isObject(data))throw Error('Dados de backup invalidos.');
 plain(data);
 const out={};
 for(const k of KEYS)if(Object.hasOwn(data,k)){
  const v=data[k];if(['pcProfiles','addons'].includes(k)?!Array.isArray(v):!isObject(v))throw Error('Campo invalido: '+k);
  out[k]=v;
 }
 const profiles=out.pcProfiles;
 if(profiles&&(!profiles.length||profiles.length>100||profiles.some(p=>!isObject(p)||typeof p.id!=='string'||!p.id||typeof p.name!=='string'||(p.avatar!==undefined&&typeof p.avatar!=='string'))||new Set(profiles.map(p=>p.id)).size!==profiles.length))throw Error('Perfis invalidos.');
 const lists=[out.addons||[],...Object.values(out.profileAddons||{})];
 for(const list of lists){if(!Array.isArray(list)||list.length>1000||list.some(a=>!isObject(a)||!isObject(a.manifest)||['resources','catalogs','types'].some(k=>a.manifest[k]!==undefined&&!Array.isArray(a.manifest[k]))||typeof a.url!=='string'||(!validURL(a.url)&&!(redacted&&a.url.startsWith(URL_MARK)))))throw Error('Lista de addons invalida.');}
 for(const row of Object.values(out.library||{}))if(!isObject(row)||!Array.isArray(row.favorites||[])||!Array.isArray(row.history||[])||[...(row.favorites||[]),...(row.history||[])].some(item=>!isObject(item)||typeof item.id!=='string'||typeof item.type!=='string'||(item.episode!=null&&!isObject(item.episode))))throw Error('Biblioteca invalida.');
 for(const folders of Object.values(out.profileCollections||{}))if(!isObject(folders)||Object.values(folders).some(v=>!Array.isArray(v)))throw Error('Colecoes invalidas.');
 return out;
}
function validateDocument(doc){
 if(!isObject(doc)||doc.schemaVersion!==1)throw Error('Formato de backup nao reconhecido.');
 const data=validateData(doc.data,doc.redacted===true);
 const sound={};
 if(Number.isFinite(doc.sound?.volume))sound.volume=Math.max(0,Math.min(150,doc.sound.volume));
 if(typeof doc.sound?.muted==='boolean')sound.muted=doc.sound.muted;
 return {schemaVersion:1,updatedAt:typeof doc.updatedAt==='string'?doc.updatedAt:new Date().toISOString(),redacted:doc.redacted===true,data,sound};
}
function summary(doc){
 const data=doc.data;
 return {profiles:data.pcProfiles?.length||0,addons:Object.values(data.profileAddons||{}).reduce((n,a)=>n+a.length,0)+(Object.hasOwn(data.profileAddons||{},'Principal')?0:(data.addons?.length||0)),
  favorites:Object.values(data.library||{}).reduce((n,x)=>n+(x.favorites?.length||0),0),
  history:Object.values(data.library||{}).reduce((n,x)=>n+(x.history?.length||0),0),
  episodes:Object.values(data.library||{}).reduce((n,x)=>n+(x.history||[]).filter(r=>r?.episode).length,0),
  collections:Object.values(data.profileCollections||{}).reduce((n,x)=>n+Object.keys(x).length,0),
  redacted:doc.redacted===true};
}
const privateSetting=/^(?:TMDB|MDBList|Simkl|simklClientId|RPDB|api[_-]?key|access[_-]?token|refresh[_-]?token|token|password|authorization|cookie|secret)$/i;
function sensitiveURL(value,addon=false){
 try{const u=new URL(value);return !!(u.username||u.password||u.search||u.hash||(addon&&u.pathname!=='/manifest.json')||u.pathname.split('/').some(p=>/^[A-Za-z0-9_=-]{32,}$/.test(p)));}
 catch{return false;}
}
function redactDocument(doc){
 const copy=structuredClone(doc),map=new Map();let seq=0;
 for(const list of [copy.data.addons||[],...Object.values(copy.data.profileAddons||{})])
  for(const addon of list)if(sensitiveURL(addon.url,true)&&!map.has(addon.url))map.set(addon.url,URL_MARK+(++seq));
 const replaceText=value=>{
  for(const [url,mark] of map)value=value.split(url).join(mark);
  return value.replace(/https?:\/\/[^\s"'<>|]+/gi,url=>sensitiveURL(url)?URL_MARK+(++seq):url)
   .replace(/\b(api[_-]?key|access[_-]?token|refresh[_-]?token|token|password|authorization|secret)\s*[=:]\s*[^\s,;|]+/gi,(_m,k)=>k+'='+MARK);
 };
 const walk=value=>{
  if(typeof value==='string')return replaceText(value);
  if(Array.isArray(value))return value.map(walk);
  if(!isObject(value))return value;
  return Object.fromEntries(Object.entries(value).map(([k,v])=>[replaceText(k),privateSetting.test(k)&&typeof v==='string'&&v?MARK:walk(v)]));
 };
 copy.data=walk(copy.data);copy.redacted=true;
 for(const list of [copy.data.addons||[],...Object.values(copy.data.profileAddons||{})])
  for(const addon of list)if(addon.url.startsWith(URL_MARK))addon.enabled=false;
 return copy;
}
function restoreRedacted(doc,current){
 if(!doc.redacted)return {doc,missingPrivateAddons:0};
 const copy=structuredClone(doc),mapping=new Map();let missing=0;
 const restoreList=(list,old)=>{
  const result=[];
  for(const addon of list||[]){
   if(!addon.url.startsWith(URL_MARK)){result.push(addon);continue;}
   const matches=(old||[]).filter(x=>validURL(x.url)&&x.manifest?.id===addon.manifest?.id&&x.manifest?.name===addon.manifest?.name);
   if(matches.length===1){mapping.set(addon.url,matches[0].url);result.push({...matches[0]});}
   else missing++;
  }
  return result;
 };
 if(copy.data.addons)copy.data.addons=restoreList(copy.data.addons,current.data.addons);
 for(const [profile,list] of Object.entries(copy.data.profileAddons||{}))copy.data.profileAddons[profile]=restoreList(list,current.data.profileAddons?.[profile]);
 const restore=(value,old)=>{
  if(typeof value==='string'){
   if(value===MARK)return typeof old==='string'?old:'';
   for(const [marker,url] of mapping)value=value.replace(new RegExp(marker+'(?![0-9])','g'),()=>url);
   return value.startsWith(URL_MARK)?'':value;
  }
  if(Array.isArray(value))return value.map((x,i)=>restore(x,old?.[i]));
  if(isObject(value))return Object.fromEntries(Object.entries(value).map(([k,v])=>[restore(k),restore(v,old?.[k])]));
  return value;
 };
 copy.data=restore(copy.data,current.data);copy.redacted=false;
 return {doc:validateDocument(copy),missingPrivateAddons:missing};
}
async function readDoc(file){
 if((await stat(file)).size>MAX_BYTES)throw Error('Backup excede 32 MiB.');
 return validateDocument(JSON.parse((await readFile(file,'utf8')).replace(/^\uFEFF/,'')));
}
async function atomicWrite(file,doc){
 const body=JSON.stringify(doc);if(Buffer.byteLength(body)>MAX_BYTES)throw Error('Dados excedem 32 MiB.');
 const tmp=file+'.'+process.pid+'.'+randomBytes(6).toString('hex')+'.tmp';
 try{const fd=await open(tmp,'wx',0o600);try{await fd.writeFile(body,'utf8');await fd.sync();}finally{await fd.close();}
  for(let n=0;;n++){try{await rename(tmp,file);break;}catch(error){if(n>=3||!['EPERM','EACCES','EBUSY'].includes(error.code))throw error;await new Promise(r=>setTimeout(r,50*(n+1)));}}
 }finally{await rm(tmp,{force:true}).catch(()=>{});}
}
function createDesktopData({app,dialog,getWindow,readLegacyPreferences}){
 let state,epoch=0,queue=Promise.resolve(),pendingImport,lastAuto=0;
 const root=()=>app.getPath('userData'),file=()=>join(root(),'desktop-data.json'),backupDir=()=>join(root(),'desktop-backups');
 const enqueue=fn=>{const task=queue.then(fn);queue=task.catch(()=>{});return task;};
 const snapshot=()=>({data:structuredClone(state.data),sound:{...state.sound},epoch});
 async function backup(kind,doc=state){
  await mkdir(backupDir(),{recursive:true});
  const name=kind+'-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomBytes(3).toString('hex')+'.json';
  await atomicWrite(join(backupDir(),name),doc);
  if(kind==='auto'){
   lastAuto=Date.now();
   const names=(await readdir(backupDir())).filter(n=>/^auto-[\w-]+\.json$/.test(n)).sort().reverse();
   for(const old of names.slice(10))await rm(join(backupDir(),old),{force:true}).catch(()=>{});
  }
 }
 async function persist(next,automatic=true){
  next.updatedAt=new Date().toISOString();await atomicWrite(file(),next);state=next;
  if(automatic&&Date.now()-lastAuto>=15*60*1000)await backup('auto').catch(error=>console.warn('[desktop backup]',error.code||error.name));
 }
 async function ensure(legacy={}){
  if(state)return;
  await mkdir(root(),{recursive:true});
  try{state=await readDoc(file());if(state.redacted)throw Error('Estado local mascarado.');return;}
  catch(error){
   if(error.code!=='ENOENT'){
    await copyFile(file(),file()+'.corrupt-'+Date.now()+'.bak');
    const names=await readdir(backupDir()).catch(()=>[]);
    for(const name of names.filter(n=>/^(?:auto|before-restore)-[\w-]+\.json$/.test(n)).sort().reverse()){
     try{const recovered=await readDoc(join(backupDir(),name));if(!recovered.redacted){await persist(recovered,false);return;}}catch{}
    }
   }
  }
  const prior=await readLegacyPreferences().catch(()=>({}));
  const data=validateData(legacy);
  if(Array.isArray(prior.profiles)&&prior.profiles.length)data.pcProfiles=prior.profiles;
  if(typeof prior.tmdb==='string')data.settings={...data.settings,TMDB:prior.tmdb};
  await persist(validateDocument({schemaVersion:1,data,sound:{volume:prior.volume,muted:prior.muted}}));
 }
 return {
  flush:()=>queue,
  sound:()=>state?.sound,
  updateSound:patch=>enqueue(async()=>{if(!state)return;const sound={...state.sound};if(Number.isFinite(patch.volume))sound.volume=Math.max(0,Math.min(150,patch.volume));if(typeof patch.muted==='boolean')sound.muted=patch.muted;if(JSON.stringify(sound)!==JSON.stringify(state.sound))await persist({...state,sound});}),
  handle:(action,input)=>enqueue(async()=>{
   if(action==='load'){await ensure(input||{});return snapshot();}
   if(!state)throw Error('Armazenamento ainda nao iniciado.');
   if(action==='update'){
    if(input?.epoch!==epoch)return false;
    if(!KEYS.includes(input.key))throw Error('Campo desconhecido.');
    const encoded=JSON.stringify(input.value);if(encoded===undefined||Buffer.byteLength(encoded)>MAX_BYTES)throw Error('Dados invalidos ou muito grandes.');
    const data=validateData({...state.data,[input.key]:JSON.parse(encoded)});
    if(JSON.stringify(data[input.key])!==JSON.stringify(state.data[input.key]))await persist({...state,data});
    return true;
   }
   if(action==='export'){
    const result=await dialog.showSaveDialog(getWindow(),{title:'Exportar backup',defaultPath:'MeuStreamMux-PC-backup-'+new Date().toISOString().slice(0,10)+'.json',filters:[{name:'Backup JSON',extensions:['json']}]});
    if(result.canceled||!result.filePath)return null;
    await atomicWrite(result.filePath,input?.redact?redactDocument(state):state);return {saved:true};
   }
   if(action==='preview'){
    const result=await dialog.showOpenDialog(getWindow(),{title:'Selecionar backup',properties:['openFile'],filters:[{name:'Backup JSON',extensions:['json']}]});
    if(result.canceled||!result.filePaths[0])return null;
    const original=await readDoc(result.filePaths[0]);const restored=restoreRedacted(original,state);
    const token=randomBytes(16).toString('hex');pendingImport={token,original,expires:Date.now()+10*60*1000};
    return {token,...summary(original),missingPrivateAddons:restored.missingPrivateAddons};
   }
   if(action==='restore'){
    if(!pendingImport||pendingImport.token!==input?.token||pendingImport.expires<Date.now())throw Error('Previa expirada; selecione o backup novamente.');
    const {doc,missingPrivateAddons}=restoreRedacted(pendingImport.original,state);
    await backup('before-restore');await persist(doc,false);pendingImport=undefined;epoch++;
    return {...snapshot(),missingPrivateAddons};
   }
   throw Error('Acao desconhecida.');
  })
 };
}
module.exports={createDesktopData,validateDocument,redactDocument,restoreRedacted,summary,KEYS};
