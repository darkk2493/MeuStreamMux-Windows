const {applyCatalogScope}=require('./catalog-scope.cjs');
const {createPairing}=require('./tv-sync.cjs');
const tvPairing=createPairing();
const {app,BrowserWindow,ipcMain,dialog,shell,clipboard,screen:display}=require('electron');
const {join,dirname}=require('node:path');
const {existsSync}=require('node:fs');
const {readFile,writeFile,rename,mkdtemp,rm}=require('node:fs/promises');
const {tmpdir}=require('node:os');
const {spawn}=require('node:child_process');
const {pathToFileURL}=require('node:url');
const root=join(__dirname,'..');
const {createDesktopData}=require('./desktop-data.cjs');
let main, screen, overlay, api, handle;
let fullscreenRequested=false;
let restoringPlayer=false, restoreTimer;
let playerSound, soundWriteTimer;
let appliedAV, appliedShader;
const avValue=(value)=>Number.isFinite(Number(value))?Math.max(-100,Math.min(100,Number(value))):0;
function avOptions(settings={}){
 const framing=['original','fit','fill'].includes(settings.framing)?settings.framing:'fill';
 const output=['stereo','multichannel','passthrough'].includes(settings.audioOutput)?settings.audioOutput:'default';
 const pass=output==='passthrough';
 const filters=[];
 if(!pass&&settings.nightMode)filters.push('acompressor=threshold=0.125:ratio=3:attack=20:release=250:makeup=1.5');
 if(!pass&&settings.dialogueBoost)filters.push('equalizer=f=1800:t=q:w=1:g=2.5');
 if(filters.length)filters.push('alimiter=limit=0.95');
 return {brightness:avValue(settings.brightness),contrast:avValue(settings.contrast),saturation:avValue(settings.saturation),
  panscan:framing==='fill'?1:0,'video-unscaled':framing==='original'?'downscale-big':'no',
  'volume-max':!pass&&settings.amplification===true?150:100,
  'audio-channels':output==='stereo'?'stereo':output==='multichannel'?'7.1,5.1,stereo':'auto-safe',
  'audio-spdif':pass?'ac3,eac3,dts,dts-hd,truehd':'',
  af:filters.length?'lavfi=['+filters.join(',')+']':''};
}
function avStartupOptions(settings={}){
 const defaults=avOptions({}),selected=avOptions(settings);
 // Keep the proven startup path. Neutral controls are not injected into
 // gpu-next before its native video surface is initialized.
 return Object.fromEntries(Object.entries(selected).filter(([key,value])=>value!==defaults[key]));
}
function avShader(settings){
 return settings.shaderEnabled!==false&&typeof settings.shader==='string'&&/\.glsl$/i.test(settings.shader)&&existsSync(settings.shader)?settings.shader:'';
}
function applyAV(settings={}){
 if(!handle)return;
 const next=avOptions(settings),previous=appliedAV||{};
 const previousVolume=playerSound?.volume,previousMute=playerSound?.muted;
 // Disable processing before enabling passthrough; disable passthrough
 // before enabling PCM processing. Avoid reinitializing audio on image sliders.
 const ordered=['brightness','contrast','saturation','panscan','video-unscaled','volume-max','af','audio-spdif','audio-channels'];
 if(!next['audio-spdif']){ordered.splice(ordered.indexOf('audio-spdif'),1);ordered.splice(6,0,'audio-spdif');}
 for(const key of ordered)if(next[key]!==previous[key]){
  if(key==='volume-max'&&playerSound&&playerSound.volume>next[key]){
   command('set volume '+next[key]);playerSound={...playerSound,volume:next[key]};
  }
  command('set '+key+' '+quote(next[key]));
  (appliedAV??={})[key]=next[key];
 }
 const shader=avShader(settings);
 if(shader!==appliedShader){
  command('change-list glsl-shaders clr ""');
  if(shader)command('change-list glsl-shaders append '+quote(shader));
  appliedShader=shader;
 }
 appliedAV=next;
 if(playerSound){playerSound={...playerSound,maxVolume:next['volume-max'],passthrough:!!next['audio-spdif']};
  if(playerSound.passthrough&&playerSound.muted){command('set mute no');playerSound={...playerSound,muted:false};}
  if(previousVolume!==playerSound.volume||previousMute!==playerSound.muted){clearTimeout(soundWriteTimer);soundWriteTimer=setTimeout(savePlayerSound,180);}}
 return playerSound;
}
let subtitleSession,subtitleRevision=0;
const subtitleClamp=(value,min,max,fallback)=>Number.isFinite(Number(value))?Math.max(min,Math.min(max,Number(value))):fallback;
function subtitleStyle(settings={}){
 const background=settings.subBackground===true;
 return {'sub-font-size':subtitleClamp(settings.fontSize,12,100,42),
  'sub-font':['Arial','Verdana','Tahoma','Georgia','Segoe UI'].includes(settings.subFont)?settings.subFont:'Arial',
  'sub-filter-sdh':settings.subSdh?'yes':'no','sub-bold':settings.subBold?'yes':'no','sub-italic':settings.subItalic?'yes':'no','sub-shadow-offset':subtitleClamp(settings.subShadow,0,8,2),
  'sub-pos':subtitleClamp(settings.subPosition,0,100,100),'sub-border-size':subtitleClamp(settings.subOutline,0,8,2),
  'sub-back-color':background?'#B3000000':'#00000000','sub-border-style':background?'background-box':'outline-and-shadow',
  'sub-color':/^#[0-9a-f]{6}$/i.test(settings.subColor)?settings.subColor:'#FFFFFF',
  'sub-ass-override':settings.overrideAss?'force':'yes'};
}
function clearSubtitleSession(){
 const session=subtitleSession;subtitleSession=undefined;subtitleRevision++;
 if(session){session.controller.abort();if(session.directory)rm(session.directory,{recursive:true,force:true}).catch(()=>{});}
}
async function loadExternalSubtitle(value){
 const session=subtitleSession;if(!handle||!session)throw Error('Player indisponivel.');
 const automatic=value?.automatic===true;
 const revision=automatic?subtitleRevision:++subtitleRevision;
 const url=http(value?.url);
 const signal=AbortSignal.any([session.controller.signal,AbortSignal.timeout(15000)]);
 const response=await fetch(url,{signal,headers:{Accept:'text/plain, text/vtt, application/x-subrip, */*'}});
 if(!response.ok){await response.body?.cancel();throw Error('Legenda respondeu HTTP '+response.status);}
 const reader=response.body?.getReader();if(!reader)throw Error('Legenda sem conteudo.');
 const chunks=[];let bytes=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;if((bytes+=value.length)>8*1024*1024)throw Error('Legenda muito grande.');chunks.push(Buffer.from(value));}}
 finally{await reader.cancel().catch(()=>{});}
 const data=Buffer.concat(chunks);
 const sample=data.subarray(0,8192).toString('utf8').replace(/^\uFEFF/,'');
 const utf16=data[0]===255&&data[1]===254?data.subarray(2,8192).toString('utf16le'):sample;
 const ext=/^\s*WEBVTT/i.test(utf16)?'vtt':/\[Script Info\]|\[Events\]/i.test(utf16)?'ass':/\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}\s+-->/.test(utf16)?'srt':null;
 if(!ext)throw Error('Formato de legenda externa nao reconhecido.');
 if(subtitleSession!==session||session.controller.signal.aborted||revision!==subtitleRevision)return false;
 if(automatic&&String(value.aid)!==get('aid'))return false;
 if(!session.directory){
  session.directoryPromise??=mkdtemp(join(tmpdir(),'mux-subtitles-'));
  session.directory=await session.directoryPromise;
  if(subtitleSession!==session){await rm(session.directory,{recursive:true,force:true});return false;}
 }
 const file=join(session.directory,'subtitle-'+(++session.count)+'.'+ext);
 await writeFile(file,data,{flag:'wx'});
 if(subtitleSession!==session||revision!==subtitleRevision||(automatic&&String(value.aid)!==get('aid')))return false;
 const title=String(value.title||'Legenda externa').replace(/[\x00-\x1f]/g,' ').slice(0,120);
 const lang=/^[a-z]{2,3}(?:-[a-z]{2,4})?$/i.test(value.lang||'')?value.lang:'und';
 command('sub-add '+quote(file)+' select '+quote(title)+' '+quote(lang));
 return true;
}
let mpvEventTimer, playbackState;
let nativeStatus={},lastPublished='',lastPublishSound,observations=new Map(),missingObservations=new Set(),lastFallback=0;
const observedProperties=['pause','paused-for-cache','eof-reached','track-list','aid','sid','audio-delay','sub-delay','video-params','audio-params','video-codec','audio-codec-name','container-fps'];
const trackProperties=new Set(['track-list','aid','sid']);
const formatProperties=new Set(['video-params','audio-params','video-codec','audio-codec-name','container-fps']);
function syncNativeStatus(dirty){
 if(!handle)return;
 if([...dirty].some(key=>trackProperties.has(key))){
  const tracks=[];for(let i=0;i<Math.min(100,Number(get('track-list/count')));i++){
   const p='track-list/'+i+'/';tracks.push({type:get(p+'type'),id:get(p+'id'),title:get(p+'title'),lang:get(p+'lang'),selected:get(p+'selected')==='yes',codec:get(p+'codec')});
  }
  nativeStatus={...nativeStatus,tracks,aid:get('aid'),sid:get('sid')};
 }
 if([...dirty].some(key=>formatProperties.has(key))){
  nativeStatus={...nativeStatus,width:get('width'),height:get('height'),codec:get('video-codec'),fps:get('container-fps'),audio:get('audio-codec-name'),audioChannels:get('audio-params/hr-channels'),transfer:get('video-params/gamma'),videoBitrate:getNumber('video-bitrate')};
 }
 if(dirty.has('pause'))nativeStatus.pause=get('pause')==='yes';
 if(dirty.has('paused-for-cache'))nativeStatus.buffering=get('paused-for-cache')==='yes';
 if(dirty.has('eof-reached'))nativeStatus.eof=get('eof-reached')==='yes';
 if(dirty.has('audio-delay'))nativeStatus.delay=Number(get('audio-delay'));
 if(dirty.has('sub-delay'))nativeStatus.subDelay=Number(get('sub-delay'));
}
function publicPlayerStatus(){
 if(!handle)return null;
 const {lastPosition,lastDuration,...phase}=playbackState||{};
 const {buffering,eof,...state}=nativeStatus;
 return {...state,...playerSound,playbackState:phase};
}
function publishPlayerStatus(){
 const value=publicPlayerStatus(),encoded=JSON.stringify(value);
 if(encoded===lastPublished)return;
 lastPublished=encoded;
 if(alive(main)&&!main.webContents.isDestroyed())main.webContents.send('mux:playerState',value);
}
function stopEventMonitor(){
 clearInterval(mpvEventTimer);mpvEventTimer=undefined;playbackState=undefined;nativeStatus={};lastPublished='';lastPublishSound=undefined;observations.clear();missingObservations.clear();lastFallback=0;
}
function classifyMpvEvent(state,event,end,httpStatus){
 const next={...state};
 if(event===6)return {phase:'loading',started:false,httpStatus:null,errorCode:null};
 if(event===8){next.phase='loading';next.loaded=true;}
 if(event===21){next.phase='playing';next.started=true;next.httpStatus=null;}
 if(event===2&&httpStatus)next.httpStatus=httpStatus;
 if(event===7&&end){
  if(end.reason===4||end.error<0){next.phase='error';next.errorCode=end.error||null;next.reason='playback_error';}
  else if(end.reason===0){
   const premature=next.httpStatus&&Number.isFinite(next.lastDuration)&&Number.isFinite(next.lastPosition)&&next.lastDuration-next.lastPosition>5;
   next.phase=premature?'error':'ended';if(premature)next.reason='premature_http_end';
  }
  else if(end.reason===5){next.phase='loading';}
 }
 if(event===1&&next.phase!=='ended'){next.phase='error';next.reason='player_shutdown';}
 return next;
}
function drainMpvEvents(session){
 if(session!==handle||!playbackState)return;
 try{
  const dirty=new Set();let hadEvent=false;
  for(let i=0;i<128;i++){
   const ptr=api.waitEvent(session,0);
   if(!ptr)break;
   const event=api.decodeEvent(ptr);if(!event.event_id)break;hadEvent=true;
   const end=event.event_id===7&&event.data?api.decodeEnd(event.data):null;
   let httpStatus=null;
   if(event.event_id===2&&event.data){
    const log=api.decodeLog(event.data);
    const match=String(log.text||'').match(/(?:HTTP(?: error| status|\/\d(?:\.\d)?)?|Server returned)\s*[: ]*([45]\d\d)\b/i);
    if(match)httpStatus=Number(match[1]);
   }
   playbackState=classifyMpvEvent(playbackState,event.event_id,end,httpStatus);
   if(event.event_id===22){const key=observations.get(Number(event.reply_userdata));if(key)dirty.add(key);}
   if([6,8,24].includes(event.event_id))observedProperties.forEach(key=>dirty.add(key));
   if([17,18].includes(event.event_id))formatProperties.forEach(key=>dirty.add(key));
   if(event.event_id===21){dirty.add('paused-for-cache');dirty.add('eof-reached');}

  }
  if(Date.now()-lastFallback>=2000&&missingObservations.size){
   lastFallback=Date.now();missingObservations.forEach(key=>dirty.add(key));
  }
  syncNativeStatus(dirty);
  if(!['error','ended'].includes(playbackState.phase)){
   // keep-open=yes may expose EOF via the property without immediately
   // emitting END_FILE. A previously observed HTTP error is not ignored.
   if(nativeStatus.eof){
    const premature=playbackState.httpStatus&&Number.isFinite(playbackState.lastDuration)&&
      Number.isFinite(playbackState.lastPosition)&&playbackState.lastDuration-playbackState.lastPosition>5;
    playbackState.phase=premature?'error':'ended';
    if(premature)playbackState.reason='premature_http_end';
   }else if(nativeStatus.buffering)playbackState.phase='buffering';
   else if(playbackState.started)playbackState.phase='playing';
  }
  if(hadEvent||dirty.size||lastPublishSound!==playerSound||!lastPublished){lastPublishSound=playerSound;publishPlayerStatus();}
 }catch(error){
  playbackState={...playbackState,phase:'error',reason:'event_monitor_failed',errorCode:null};
  publishPlayerStatus();
  clearInterval(mpvEventTimer);mpvEventTimer=undefined;
 }
}
function startEventMonitor(session){
 stopEventMonitor();
 playbackState={phase:'loading',started:false,httpStatus:null,errorCode:null};
 api.requestLogs(session,'warn');
 observedProperties.forEach((key,index)=>{const id=index+1;if(api.observe(session,id,key,0)>=0)observations.set(id,key);else missingObservations.add(key);});
 syncNativeStatus(new Set(observedProperties));
 mpvEventTimer=setInterval(()=>drainMpvEvents(session),100);
 mpvEventTimer.unref?.();
}
const clampVolume=(value,max=150)=>Math.max(0,Math.min(max,value));
function savePlayerSound(){
 clearTimeout(soundWriteTimer);
 soundWriteTimer=undefined;
 if(playerSound)handlers.preferences(playerSound).catch(error=>console.warn(error.message));
}
function controlSound(action,value){
 if(!handle||!playerSound)return;
 if(playerSound.passthrough)return playerSound;
 if(action==='volume'&&Number.isFinite(value)){
  playerSound={...playerSound,volume:clampVolume(value,playerSound.maxVolume||100)};
  command('set volume '+playerSound.volume);
 }else if(action==='mute'){
  playerSound={...playerSound,muted:!playerSound.muted};
  command('set mute '+(playerSound.muted?'yes':'no'));
 }else return;
 clearTimeout(soundWriteTimer);
 soundWriteTimer=setTimeout(savePlayerSound,180);
 return playerSound;
}
const alive=win=>win&&!win.isDestroyed();
function finishPlayerRestore(){
 clearTimeout(restoreTimer);
 restoringPlayer=false;
 if(!handle||!alive(main)||main.isMinimized())return;
 layoutPlayer();
 const focused=BrowserWindow.getFocusedWindow();
 if(focused&&(focused===main||focused===overlay||focused===screen)){
  for(const win of [screen,overlay])if(alive(win)&&!win.isVisible())win.showInactive();
 }
}
function setPlayerFullscreen(enabled){
 if(!alive(main))return;
 clearTimeout(restoreTimer);
 fullscreenRequested=enabled;
 const focused=BrowserWindow.getFocusedWindow();
 const ownsFocus=focused&&(focused===main||focused===overlay||focused===screen);
 restoringPlayer=!enabled&&Boolean(handle);
 for(const win of [overlay,screen]){
  if(!alive(win))continue;
  if(!enabled)win.hide();
  win.setAlwaysOnTop(false);
  if(!enabled)win.setFullScreen(false);
 }
 main.setAlwaysOnTop(false);
 main.setFullScreen(enabled);
 if(restoringPlayer){
  if(ownsFocus&&!main.isMinimized())main.focus();
  // Windows can skip leave-full-screen when a restore overtakes an enter.
  restoreTimer=setTimeout(()=>{
   if(alive(main)&&!fullscreenRequested&&main.isFullScreen())main.setFullScreen(false);
   finishPlayerRestore();
  },250);
 }
}
function http(value){
 const u=new URL(value);
 if(!['http:','https:'].includes(u.protocol)||u.username||u.password)throw Error('Use uma URL HTTP(S) válida.');
 return u;
}
function candidates(){
 const roots=[process.env.ProgramFiles,process.env['ProgramFiles(x86)'],process.env.LOCALAPPDATA&&join(process.env.LOCALAPPDATA,'Programs')].filter(Boolean);
 return Object.fromEntries(Object.entries({VLC:['VideoLAN/VLC/vlc.exe'],MPV:['mpv/mpv.exe','mpv.net/mpvnet.exe'],PotPlayer:['DAUM/PotPlayer/PotPlayerMini64.exe','PotPlayer/PotPlayerMini64.exe'],'MPC-HC':['MPC-HC/mpc-hc64.exe','MPC-HC/mpc-hc.exe']})
 .map(([name,files])=>[name,roots.flatMap(base=>files.map(file=>join(base,file))).find(existsSync)]).filter(([,path])=>path));
}
function layoutPlayer(){
 if(!screen||screen.isDestroyed())return;
 const bounds=main.getContentBounds();
 screen.setBounds(bounds);
 if(overlay&&!overlay.isDestroyed())overlay.setBounds(bounds);
}
function stop(){
 const controls=overlay, video=screen, session=handle;
 if(!session&&!alive(controls)&&!alive(video))return;
 if(soundWriteTimer)savePlayerSound();
 handle=null;stopEventMonitor();clearSubtitleSession();appliedAV=undefined;appliedShader=undefined;
 for(const win of [controls,video])if(alive(win))win.hide();
 setPlayerFullscreen(false);
 overlay=null;
 screen=null;
 if(alive(controls))controls.destroy();
 try{if(session)api.destroy(session);}
 finally{if(alive(video))video.destroy();}
}
function engine(){
 if(api)return api;
 const library=[process.env.MUX_LIBMPV,join(process.resourcesPath,'libmpv-2.dll'),join(root,'bin','libmpv-2.dll'),...Object.values(candidates()).filter(p=>/mpv/i.test(p)).map(p=>join(dirname(p),'libmpv-2.dll'))].filter(Boolean).find(existsSync);
 if(!library)throw Error('libmpv-2.dll ausente. Informe MUX_LIBMPV ou copie para bin/.');
 const koffi=require('koffi'),lib=koffi.load(library);
 const eventType=koffi.struct('MuxMpvEvent',{event_id:'int',error:'int',reply_userdata:'uint64_t',data:'void *'});
 const endType=koffi.struct('MuxMpvEnd',{reason:'int',error:'int'});
 const logType=koffi.struct('MuxMpvLog',{prefix:'const char *',level:'const char *',text:'const char *',log_level:'int'});
 api={
 create:lib.func('void *mpv_create()'), init:lib.func('int mpv_initialize(void *)'),
 opt:lib.func('int mpv_set_option_string(void *, const char *, const char *)'),
 cmd:lib.func('int mpv_command_string(void *, const char *)'),
 property:lib.func('int mpv_get_property(void *, const char *, int, void *)'),
 get:lib.func('void *mpv_get_property_string(void *, const char *)'),
 free:lib.func('void mpv_free(void *)'),destroy:lib.func('void mpv_terminate_destroy(void *)'),
 observe:lib.func('int mpv_observe_property(void *, uint64_t, const char *, int)'),
 waitEvent:lib.func('void *mpv_wait_event(void *, double)'),requestLogs:lib.func('int mpv_request_log_messages(void *, const char *)'),
 decodeEvent:pointer=>koffi.decode(pointer,eventType),decodeEnd:pointer=>koffi.decode(pointer,endType),decodeLog:pointer=>koffi.decode(pointer,logType),
 decode:pointer=>require('koffi').decode(pointer,'char',-1)
 };return api;
}
const quote=s=>JSON.stringify(String(s));
function command(s){if(!handle||api.cmd(handle,s)<0)throw Error('Comando indisponível para esta fonte.');}
function get(key){if(!handle)return '';const p=api.get(handle,key);if(!p)return '';try{return api.decode(p);}finally{api.free(p);}}
function getNumber(key){
 if(!handle)return null;
 const result=Buffer.alloc(8);
 // MPV_FORMAT_DOUBLE. Read the property without formatting or rounding it as text.
 if(api.property(handle,key,5,result)<0)return null;
 const number=result.readDoubleLE();
 return Number.isFinite(number)?number:null;
}
const page=!app.isPackaged && process.env.MUX_DEV_URL==='http://127.0.0.1:5173/'
 ? process.env.MUX_DEV_URL : pathToFileURL(join(root,'dist','index.html')).href;
let preferenceWrites=Promise.resolve();
const preferenceFile=()=>join(app.getPath('userData'),'desktop-preferences.json');
async function readPreferences(){
  try { return JSON.parse(await readFile(preferenceFile(),'utf8')); }
  catch(error){ if(error.code==='ENOENT')return {}; throw error; }
}

const desktopData=createDesktopData({app,dialog,getWindow:()=>main,readLegacyPreferences:async()=>{await preferenceWrites;return readPreferences();}});
let closeReady=false,closing=false;
const previewRequests=new Map();
const handlers={
 async preview(id,kind,...args){
   if(typeof id!=='string'||!/^[-a-f0-9]{36}$/i.test(id)||previewRequests.has(id)||previewRequests.size>=24)throw Error('Preview unavailable');
   const controller=new AbortController();previewRequests.set(id,controller);
   try{
     if(kind==='addon')return await handlers.request(args[0],controller.signal);
     if(kind==='tmdb')return await handlers.integration('tmdbDetail',args[0],args[1],controller.signal);
     throw Error('Invalid preview kind');
   }finally{previewRequests.delete(id);}
 },
 cancelPreview(id){previewRequests.get(id)?.abort();},
 async desktopData(action,input){
   if(action==='tvSyncAddresses')return tvPairing.addresses();
   if(action==='tvSyncStart'){const snapshot=await desktopData.handle('load',{});return tvPairing.start(snapshot,typeof input?.profile==='string'?input.profile:null,typeof input?.ip==='string'?input.ip:undefined);}
   if(action==='tvSyncStop'){tvPairing.stop();return true;}
   if(action==='tvSyncCopy'){const packet=tvPairing.current();clipboard.writeText(JSON.stringify(packet,null,2));return true;}
   if(action==='tvSyncCopyUrls'){const packet=tvPairing.current();clipboard.writeText(packet.addons.map(a=>a.url).filter(url=>url!==packet.server).join('\n'));return true;}
   if(action==='tvSyncCopyLink'){if(typeof input?.url!=='string')throw Error('Link invalido');clipboard.writeText(input.url);return true;}
   return desktopData.handle(action,input);
 },
 async preferences(patch){
   if(patch===undefined){
     await preferenceWrites;
     const saved=await readPreferences();
     if(!saved.localAddon){
       await handlers.preferences({});
       return {...await readPreferences(),...desktopData.sound(),userData:app.getPath('userData'),version:app.getVersion()};
     }
     return {...saved,...desktopData.sound(),userData:app.getPath('userData'),version:app.getVersion()};
   }
   const update={};
   if(typeof patch.tmdb==='string'&&patch.tmdb.length<=4096)update.tmdb=patch.tmdb;
   if(Number.isFinite(patch.volume))update.volume=clampVolume(patch.volume);
   if(typeof patch.muted==='boolean')update.muted=patch.muted;
   if(Array.isArray(patch.profiles)&&patch.profiles.length<=100){
     update.profiles=patch.profiles.filter(p=>typeof p?.id==='string'&&typeof p.name==='string').map(p=>({
       id:p.id,name:p.name,avatar:typeof p.avatar==='string'&&p.avatar.length<=2000000&&
         /^data:image\/(?:png|jpeg|webp);base64,/i.test(p.avatar)?p.avatar:''
     }));
   }
   const write=preferenceWrites.then(async()=>{
     const target=preferenceFile(),temporary=target+'.tmp';
     await writeFile(temporary,JSON.stringify({localAddon:'http://127.0.0.1:7000/manifest.json',...await readPreferences(),...update}),{mode:0o600});
     await rename(temporary,target);
   });
   preferenceWrites=write.catch(()=>{});
   await write;
   if(Number.isFinite(patch.volume)||typeof patch.muted==='boolean')await desktopData.updateSound(patch);
 },
 async trailer(key){
   if(typeof key!=='string'||!/^[\w-]{11}$/.test(key))throw Error('Trailer indisponível.');
   await shell.openExternal('https://www.youtube.com/watch?v='+key);
 },
 async integration(kind, settings, item={},previewSignal){
   let url, headers={}, body;
   if(['tmdbTrending','tmdbDetail','tmdbDiscover','tmdbCollection','tmdbCompany','tmdbProviders','tmdbKeywordSearch','tmdbCompanySearch','tmdbSeason'].includes(kind)){
     const type=item.type==='series'?'tv':'movie';
     if(kind==='tmdbCollection'&&(!Number.isSafeInteger(item.collection)||item.collection<=0))throw Error('Coleção TMDB inválida.');
     if(kind==='tmdbCompany'&&(!Number.isSafeInteger(item.company)||item.company<=0))throw Error('Estúdio TMDB inválido.');
     if(kind==='tmdbSeason'&&(!Number.isSafeInteger(item.seriesId)||item.seriesId<=0||!Number.isSafeInteger(item.season)||item.season<0))throw Error('Temporada TMDB inválida.');
     const discover=kind==='tmdbDiscover'||kind==='tmdbTrending';
     const suffix=kind==='tmdbSeason'?'tv/'+item.seriesId+'/season/'+item.season:discover?'discover/'+type:kind==='tmdbCollection'?'collection/'+item.collection:
       kind==='tmdbCompanySearch'?'search/company':kind==='tmdbKeywordSearch'?'search/keyword':kind==='tmdbCompany'?'company/'+item.company:kind==='tmdbProviders'?'watch/providers/'+type:
       /^tmdb:\d+$/.test(item.id||'')?type+'/'+item.id.slice(5):'find/'+item.id;
     if(suffix.includes('find/')&&!/^tt\d+$/.test(item.id||''))return null;
     url=new URL('https://api.themoviedb.org/3/'+suffix);
     url.searchParams.set('language','pt-BR');
     if(kind==='tmdbKeywordSearch'||kind==='tmdbCompanySearch'){if(typeof item.query!=='string'||!item.query.trim()||item.query.length>80)throw Error('Invalid keyword');url.searchParams.set('query',item.query);}
     if(kind==='tmdbProviders')url.searchParams.set('watch_region',item.region==='US'?'US':'BR');
     if(discover){
       const filters={genre:'with_genres',company:'with_companies',provider:'with_watch_providers'};
       for(const [field,parameter] of Object.entries(filters)){
         if(Number.isSafeInteger(item[field])&&item[field]>0)url.searchParams.set(parameter,String(item[field]));
       }
       if(Number.isSafeInteger(item.secondaryGenre)&&item.secondaryGenre>0&&url.searchParams.has('with_genres'))url.searchParams.set('with_genres',url.searchParams.get('with_genres')+','+item.secondaryGenre);
       if(Number.isSafeInteger(item.keyword)&&item.keyword>0)url.searchParams.set('with_keywords',String(item.keyword));
       if(['IN','KR','JP'].includes(item.originCountry))url.searchParams.set('with_origin_country',item.originCountry);
       if(url.searchParams.has('with_watch_providers'))url.searchParams.set('watch_region',item.region==='US'?'US':'BR');
       applyCatalogScope(url.searchParams,item);
       const date=type==='tv'?'first_air_date':'primary_release_date';
       for(const [field,suffix] of [['from','gte'],['to','lte']]){
         const year=item[field];
         if(Number.isInteger(year)&&year>=1870&&year<=2100)url.searchParams.set(date+'.'+suffix,year+(suffix==='gte'?'-01-01':'-12-31'));
       }
       if(Number.isSafeInteger(item.network)&&item.network>0&&type==='tv')url.searchParams.set('with_networks',String(item.network));
       if(Array.isArray(item.productionCompanies)&&item.productionCompanies.length<=12&&item.productionCompanies.every(n=>Number.isSafeInteger(n)&&n>0))url.searchParams.set('with_companies',item.productionCompanies.join('|'));
       if(item.subscriptionOnly&&url.searchParams.has('with_watch_providers'))url.searchParams.set('with_watch_monetization_types','flatrate');
       const sorting=item.sort==='revenue'&&type==='movie'?'revenue.desc':item.sort==='rating'?'vote_average.desc':item.sort==='recent'?(type==='tv'?'first_air_date.desc':'primary_release_date.desc'):'popularity.desc';
       url.searchParams.set('sort_by',sorting);
       url.searchParams.set('vote_count.gte',Number.isInteger(item.minVotes)&&item.minVotes>=0&&item.minVotes<=1000?String(item.minVotes):type==='tv'?'50':'80');
       if(item.recent){const now=new Date(),before=new Date(now.getTime()-90*86400000),lower=before.toISOString().slice(0,10),upper=now.toISOString().slice(0,10);const originalLower=url.searchParams.get(date+'.gte'),originalUpper=url.searchParams.get(date+'.lte');url.searchParams.set(date+'.gte',originalLower&&originalLower>lower?originalLower:lower);url.searchParams.set(date+'.lte',originalUpper&&originalUpper<upper?originalUpper:upper);}
       else if(item.sort){const today=new Date().toISOString().slice(0,10),existing=url.searchParams.get(date+'.lte');if(!existing||existing>today)url.searchParams.set(date+'.lte',today);}
       if(type==='tv'&&(item.to<=2012||item.catalogScoped))url.searchParams.set('without_genres',item.excludeNonSeries?'10767,10763,10764,10766':'10767,10763');
       if(Number.isInteger(item.page)&&item.page>0&&item.page<=500)url.searchParams.set('page',item.page);
     }
     if(kind==='tmdbDetail')url.searchParams.set(url.pathname.includes('/find/')?'external_source':'append_to_response',
       url.pathname.includes('/find/')?'imdb_id':'external_ids,credits,images,videos');
     if(/^[a-f\d]{32}$/i.test(settings.TMDB))url.searchParams.set('api_key',settings.TMDB);
     else headers.Authorization='Bearer '+settings.TMDB;
   }else if(kind==='MDBList'){
     if(!/^tt\d+$/.test(item.id||''))throw Error('Informe um ID IMDb.');
     url=new URL('https://api.mdblist.com/imdb/'+(item.type==='series'?'show':'movie')+'/'+item.id);
     url.searchParams.set('apikey',settings.MDBList);
   }else if(kind==='Simkl'){
     url=new URL('https://api.simkl.com/users/settings');
     headers={'simkl-api-key':settings.simklClientId,Authorization:'Bearer '+settings.Simkl};
   }else if(kind==='simklScrobble'){
     if(!/^tt\d+$/.test(item.id||'')||!Number.isFinite(item.progress))throw Error('Reprodução sem progresso associado a um ID IMDb.');
     url=new URL('https://api.simkl.com/scrobble/stop');
     headers={'simkl-api-key':settings.simklClientId,Authorization:'Bearer '+settings.Simkl,'Content-Type':'application/json'};
     const key=item.type==='series'?'show':'movie';
     body=JSON.stringify({[key]:{ids:{imdb:item.id}},...(key==='show'?{episode:{season:Number(item.season),number:Number(item.episode)}}:{}),progress:Math.min(100,Math.max(0,item.progress))});
   }else if(kind==='RPDB'){
     url=http(String(settings.RPDB).replace('{imdb}','tt1375666'));
   }else throw Error('Integração desconhecida.');
   const response=await fetch(url,{headers,...(body?{method:'POST',body}:{}),redirect:'error',signal:previewSignal instanceof AbortSignal?AbortSignal.any([previewSignal,AbortSignal.timeout(10000)]):AbortSignal.timeout(10000)});
   if(!response.ok)throw Error('Integração respondeu HTTP '+response.status);
   if(kind==='RPDB'){
     await response.body?.cancel();
     if(!response.headers.get('content-type')?.startsWith('image/'))throw Error('A URL RPDB não retornou um pôster.');
     return true;
   }
   if(kind==='Simkl'||kind==='simklScrobble'){await response.body?.cancel();return true;}
   return response.json();
 },
 window(action){
   if(action==='minimize') main.minimize();
   if(action==='maximize'){
     if(main.isFullScreen()||fullscreenRequested)setPlayerFullscreen(false);
     else if(main.isMaximized())main.unmaximize();
     else main.maximize();
   }
   if(action==='close'){
     if(soundWriteTimer)savePlayerSound();
     return Promise.allSettled([preferenceWrites,desktopData.flush()]).then(()=>{if(alive(main))main.close();});
   }
 },
 async request(value,previewSignal){
   const response=await fetch(http(value),{signal:previewSignal instanceof AbortSignal?AbortSignal.any([previewSignal,AbortSignal.timeout(30000)]):AbortSignal.timeout(30000),headers:{Accept:'application/json'}});
   if(!response.ok)throw Error('Addon respondeu HTTP '+response.status);
   const reader=response.body.getReader();let size=0;const parts=[];
   try{for(;;){const {done,value}=await reader.read();if(done)break;if((size+=value.length)>4*1024*1024)throw Error('Resposta excedeu 4 MiB.');parts.push(Buffer.from(value));}}
   finally{await reader.cancel().catch(()=>{});}
   return JSON.parse(Buffer.concat(parts).toString('utf8'));
 },
 configureAddon(value){
   const url=http(value);
   if(!/\/manifest\.json$/i.test(url.pathname))throw Error('Manifesto inválido.');
   url.pathname=url.pathname.replace(/manifest\.json$/i,'configure');
   return shell.openExternal(url.href);
 },
 detect:candidates,
 async pick(){const r=await dialog.showOpenDialog(main,{properties:['openFile'],filters:[{name:'Executável',extensions:['exe']}]});return r.filePaths[0]||'';},
 async play({url,external,settings={},rect,startAt}){
   url=http(url).href;
   if(external){if(!/\.exe$/i.test(external)||!existsSync(external))throw Error('Selecione um player externo válido.');
    const child=spawn(external,[url],{shell:false,detached:true,stdio:'ignore'});await new Promise((ok,fail)=>{child.once('spawn',ok);child.once('error',fail);});child.unref();return;}
   stop();const m=engine();
   const preferences=await handlers.preferences();
   const av=avOptions(settings);
   playerSound={volume:Number.isFinite(preferences.volume)?clampVolume(preferences.volume,av['volume-max']):100,
    muted:!av['audio-spdif']&&preferences.muted===true,maxVolume:av['volume-max'],passthrough:!!av['audio-spdif']};
   screen=new BrowserWindow({...main.getContentBounds(),parent:main,frame:false,useContentSize:true,show:false,focusable:false,skipTaskbar:true,transparent:false,backgroundColor:'#000000'});
   try{
    handle=m.create();if(!handle)throw Error('Falha ao criar o player.');
    subtitleSession={controller:new AbortController(),count:0,directory:null};
    const nativeHandle=screen.getNativeWindowHandle();
    const wid=(nativeHandle.length>=8?nativeHandle.readBigUInt64LE(0):BigInt(nativeHandle.readUInt32LE(0))).toString();
    const opts={wid,volume:playerSound.volume,'volume-max':av['volume-max'],mute:playerSound.muted?'yes':'no',vo:'gpu-next',panscan:'1','keepaspect-window':'no',hwdec:'auto-safe','target-colorspace-hint':'yes','keep-open':'yes',sid:'no',cache:'yes','demuxer-max-bytes':settings.bufferAhead===2?'2GiB':'1GiB','demuxer-max-back-bytes':settings.bufferBack===500?'500MiB':'200MiB',alang:[settings.audioLanguage||'pt-BR',settings.secondaryAudio||'en'].flatMap(lang=>({ 'pt-BR':['pt-BR','por','pt'],en:['en','eng'],es:['es','spa'],ja:['ja','jpn'],ko:['ko','kor']}[lang]||[])).join(','),...subtitleStyle(settings),...avStartupOptions(settings)};
    if(Number.isFinite(startAt)&&startAt>0)opts.start='+'+startAt;
    for(const [k,v] of Object.entries(opts)){const result=m.opt(handle,k,String(v));if(result<0&&Object.hasOwn(av,k))throw Error('Opcao de imagem/som indisponivel: '+k);}
    await handlers.control('bounds',rect);
    screen.showInactive();
    if(m.init(handle)<0)throw Error('Erro ao inicializar libmpv.');
    startEventMonitor(handle);
    appliedAV=av;appliedShader=avShader(settings);
    if(appliedShader)command('change-list glsl-shaders append '+quote(appliedShader));
    command('loadfile '+quote(url));
   }catch(e){stop();throw e;}
 },
 async control(action,v){
   if(action==='bounds')return layoutPlayer();
   if(action==='hud'){
    if(!alive(overlay))return;
    const {width,height}=overlay.getContentBounds();
    const top=Number.isFinite(v?.top)?Math.min(height,Math.max(0,Math.ceil(v.top))):0;
    const bottom=Number.isFinite(v?.bottom)?Math.min(height-top,Math.max(0,Math.ceil(v.bottom))):0;
    const shape=[];
    if(top)shape.push({x:0,y:0,width,height:top});
    if(bottom)shape.push({x:0,y:height-bottom,width,height:bottom});
    try{overlay.setShape(shape.length?shape:[{x:0,y:0,width:1,height:1}]);}catch{/* The alpha-transparent HUD does not obscure video if shaping is unavailable. */}
    overlay.setIgnoreMouseEvents(!shape.length,{forward:true});
    return;
   }
   if(action==='volume'||action==='mute')return controlSound(action,Number(v));
   if(action==='avSettings')return applyAV(v);
   if(action==='fullscreen'){if(handle)setPlayerFullscreen(!fullscreenRequested);return;}
   if(action==='exitFullscreen'){if(handle)setPlayerFullscreen(false);return;}
   if(action==='loadSubtitle')return loadExternalSubtitle(v);
   if(action==='pickSubtitle'){
    if(!handle)return;
    const session=subtitleSession;const revision=++subtitleRevision;
    const result=await dialog.showOpenDialog(main,{properties:['openFile'],filters:[{name:'Legendas',extensions:['srt','ass','vtt']}]});
    if(result.canceled||!result.filePaths[0]||subtitleSession!==session||revision!==subtitleRevision)return false;
    const file=result.filePaths[0];if(!/\.(?:srt|ass|vtt)$/i.test(file))throw Error('Formato de legenda invalido.');
    command('sub-add '+quote(file)+' select');return true;
   }
   if(action==='subtitleStyle'){
    if(!handle)return;
    for(const [key,value] of Object.entries(subtitleStyle(v)))command('set '+key+' '+quote(value));
    return true;
   }
   if(action==='autoSubtitle'){
    if(!handle||String(v?.aid)!==get('aid'))return false;
    const id=Number(v.id);if(!Number.isSafeInteger(id)||id<0)return false;
    command('set sid '+(id===0?'no':id));return true;
   }
   if(action==='chooseShader')return dialog.showOpenDialog(main,{properties:['openFile'],filters:[{name:'GLSL',extensions:['glsl'] }]}).then(r=>r.filePaths[0]||'');
   if(!handle)return;
   const n=Number(v);
   if(action==='pause')return command('cycle pause');
   if(action==='frameBack')return command('frame-back-step');
   if(action==='frameNext')return command('frame-step');
   if(action==='speedDown'||action==='speedUp')return command('add speed '+(action==='speedUp'?0.1:-0.1));
   if(action==='resetDelay')return command('set audio-delay 0');
   if(action==='cycleAudio')return command('cycle aid');
   if(action==='cycleSubtitle'){subtitleRevision++;return command('cycle sid');}
   if(action==='resetSubDelay')return command('set sub-delay 0');
   if(action==='subDelay'&&Number.isFinite(n))return command('add sub-delay '+Math.max(-.5,Math.min(.5,n)));
   if(['seek','position','speed','audio','subtitle','delay'].includes(action)&&Number.isFinite(n)){
    if(action==='seek'||action==='position'){
     command('seek '+(action==='position'?Math.max(0,n):n)+' '+(action==='position'?'absolute+exact':'relative+exact'));
     return handlers.clock();
    }
    if(action==='subtitle')subtitleRevision++;
    const prop={position:'time-pos',speed:'speed',audio:'aid',subtitle:'sid',delay:'audio-delay'}[action];
    return command((action==='delay'?'add ':'set ')+prop+' '+(action==='subtitle'&&n===0?'no':n));
   }
 },
 clock(){
   if(!handle)return null;
   const cursor=display.getCursorScreenPoint(),bounds=main.getContentBounds();
   const cursorInPlayer=!main.isMinimized()&&screen?.isVisible()&&cursor.x>=bounds.x&&cursor.y>=bounds.y&&
     cursor.x<bounds.x+bounds.width&&cursor.y<bounds.y+bounds.height;
   const position=getNumber('time-pos'),duration=getNumber('duration');
   if(playbackState&&!['error','ended'].includes(playbackState.phase)){
    if(Number.isFinite(position))playbackState.lastPosition=position;
    if(Number.isFinite(duration))playbackState.lastDuration=duration;
   }
   return {position,duration,fullscreen:main.isFullScreen(),cursor:cursorInPlayer?cursor:null};
 },
 status(){return publicPlayerStatus();},
 technical(){
   if(!handle)return null;
   return {videoBitrate:getNumber('video-bitrate'),audioBitrate:getNumber('audio-bitrate'),primaries:get('video-params/primaries'),transfer:get('video-params/gamma'),hwdec:get('hwdec-current'),droppedFrames:getNumber('frame-drop-count'),bufferSeconds:getNumber('demuxer-cache-duration')};
 },stop
};
app.whenReady().then(()=>{
 main=new BrowserWindow({width:1320,height:850,minWidth:850,minHeight:560,frame:false,transparent:false,backgroundColor:'#080d14',show:false,title:'MeuStreamMux',icon:join(root,'public','meustreammux.ico'),webPreferences:{preload:join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}});
 main.webContents.setWindowOpenHandler(({url,frameName})=>{
   if(url!=='about:blank'||frameName!=='mux-player-overlay'||!handle||!screen||overlay)return {action:'deny'};
   return {action:'allow',overrideBrowserWindowOptions:{
     ...main.getContentBounds(),parent:screen,frame:false,transparent:true,show:false,
     skipTaskbar:true,hasShadow:false,backgroundColor:'#00000000',
     webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}
   }};
 });
 main.webContents.on('did-create-window',child=>{
   overlay=child;
   child.setAlwaysOnTop(false);
   child.webContents.setWindowOpenHandler(()=>({action:'deny'}));
   child.webContents.on('will-navigate',event=>event.preventDefault());
   child.on('closed',()=>{if(overlay===child)overlay=null;});
   layoutPlayer();
   try{child.setShape([{x:0,y:0,width:1,height:1}]);}catch{}
   child.setIgnoreMouseEvents(true,{forward:true});
   child.show();
 });
 function showFocusedPlayer(){
   if(!handle||restoringPlayer||main.isMinimized())return;
   layoutPlayer();
   for(const win of [screen,overlay])if(alive(win)&&!win.isVisible())win.showInactive();
 }
 main.on('focus',showFocusedPlayer);
 main.webContents.on('will-navigate',(e,url)=>{if(url!==page)e.preventDefault();});
 for(const [name,fn] of Object.entries(handlers))ipcMain.handle('mux:'+name,(e,...args)=>{if(e.sender!==main.webContents||e.senderFrame?.url!==page)throw Error('Origem inválida.');return fn(...args);});
 for(const event of ['resize','move','enter-full-screen','leave-full-screen'])main.on(event,layoutPlayer);
 main.on('leave-full-screen',()=>{if(!fullscreenRequested)finishPlayerRestore();});
 main.on('enter-full-screen',()=>{if(!fullscreenRequested)main.setFullScreen(false);});
 main.on('close',event=>{
  if(closeReady){stop();return;}
  event.preventDefault();if(closing)return;closing=true;stop();
  Promise.allSettled([preferenceWrites,desktopData.flush()]).then(()=>desktopData.flush()).finally(()=>{closeReady=true;if(alive(main))main.close();});
 });main.on('minimize',()=>{overlay?.hide();screen?.hide();});
 main.on('restore',showFocusedPlayer);
 function checkPcUpdate(){
  setTimeout(async()=>{
    try{
      const {dialog,shell}=require('electron');
      const r=await fetch('https://raw.githubusercontent.com/darkk2493/MeuStreamMux-Windows/main/version.json',{cache:'no-store'});
      if(!r.ok)return;
      const d=await r.json();
      const cur=app.getVersion();
      const rem=String(d.version||'').trim();
      const cmp=(a,b)=>{const pa=a.split('.').map(Number),pb=b.split('.').map(Number);for(let i=0;i<3;i++){if((pa[i]||0)>(pb[i]||0))return 1;if((pa[i]||0)<(pb[i]||0))return -1;}return 0;};
      if(rem&&cmp(rem,cur)>0){
        const res=await dialog.showMessageBox(main,{
          type:'info',
          buttons:['Baixar Agora','Depois'],
          defaultId:0,
          cancelId:1,
          title:'Atualizacao Disponivel',
          message:'Nova versao do MeuStreamMux disponivel (v'+rem+')',
          detail:d.notes||'Uma nova versao com melhorias e correcoes esta disponivel.'
        });
        if(res.response===0)shell.openExternal(d.exeUrl||'https://raw.github.com/darkk2493/MeuStreamMux-Windows/releases/latest');
      }
    }catch{}
  },3500);
}
main.once('ready-to-show',()=>{if(alive(main))main.show();checkPcUpdate();});
 main.loadURL(page);
});app.on('before-quit',()=>tvPairing.stop());app.on('window-all-closed',()=>app.quit());
