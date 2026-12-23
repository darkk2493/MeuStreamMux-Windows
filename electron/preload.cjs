const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('mux',{...Object.fromEntries(
 ['technical','preview','cancelPreview','request','pick','detect','play','control','clock','status','stop','window','integration','configureAddon','preferences','trailer','desktopData'].map(name=>[name,(...args)=>ipcRenderer.invoke('mux:'+name,...args)])),onPlayerState:callback=>{const listener=(_event,state)=>callback(state);ipcRenderer.on('mux:playerState',listener);return ()=>ipcRenderer.removeListener('mux:playerState',listener);}});
