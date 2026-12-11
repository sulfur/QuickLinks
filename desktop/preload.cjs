const {contextBridge,ipcRenderer}=require('electron');
const bridge={};
for(const name of ['status','windowTheme','setupImport','create','unlock','lock','activity','save','change-password','import-legacy','import-json','export-vault','restore-vault','copy','open-link','favicon']){
  bridge[name.replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=(...args)=>ipcRenderer.invoke(name,...args);
}
bridge.onLock=(fn)=>ipcRenderer.on('vault-locked',()=>fn());
contextBridge.exposeInMainWorld('quicklinks',bridge);
