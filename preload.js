'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('api',{
listSources:()=>ipcRenderer.invoke('sources:list'),setSource:(id,a)=>ipcRenderer.invoke('source:set',id,a),
getSettings:()=>ipcRenderer.invoke('settings:get'),saveSettings:v=>ipcRenderer.invoke('settings:save',v),chooseFolder:()=>ipcRenderer.invoke('settings:choose-folder'),listEncoders:()=>ipcRenderer.invoke('encoder:list'),
recStart:()=>ipcRenderer.invoke('rec:start'),recChunk:b=>ipcRenderer.send('rec:chunk',b),recFinish:i=>ipcRenderer.invoke('rec:finish',i),
showInFolder:p=>ipcRenderer.invoke('shell:show',p),minimize:()=>ipcRenderer.invoke('win:minimize'),restore:()=>ipcRenderer.invoke('win:restore'),onHotkey:cb=>ipcRenderer.on('hotkey:toggle',()=>cb())
});