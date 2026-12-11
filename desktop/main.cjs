const {app,BrowserWindow,dialog,ipcMain,clipboard,shell,powerMonitor}=require('electron');
const path=require('node:path');
const {mkdir,readFile,copyFile}=require('node:fs/promises');
const {Vault}=require('./vault.cjs');
const {snapshot}=require('./legacy.cjs');
const {FaviconService}=require('./favicons.cjs');
app.setName('QuickLinks Encrypted');
const appId = 'QuickLinks.Desktop';
const iconPath = path.join(__dirname, '../assets/QuickLinks.ico');
const launcherPath = path.join(__dirname, '../QuickLinks.exe');
if (process.platform === 'win32') app.setAppUserModelId(appId);
const testProfile=process.env.QL_TEST_PROFILE;
const importFlag=process.argv.indexOf('--import-on-setup');
const setupBackup=importFlag===-1?null:process.argv[importFlag+1];

const profile=testProfile?path.resolve(testProfile):path.join(app.getPath('appData'),'QuickLinks-Encrypted');
app.setPath('userData',profile);
const vault=new Vault(path.join(profile,'vault.json'));
const favicons=new FaviconService();
let win, data, queue=Promise.resolve(), idle, copied, copyTimer, nextAttempt=0;
function clearCopy(){
  clearTimeout(copyTimer);
  if(copied!==undefined&&clipboard.readText()===copied)clipboard.clear();
  copied=undefined;
}
function lock(){
  clearCopy();
  favicons.clear();
  data=null;vault.lock();clearTimeout(idle);
  if(win&&!win.isDestroyed())win.webContents.send('vault-locked');
}
function activity(){
  if(!data)return;
  clearTimeout(idle);
  idle=setTimeout(()=>enqueue(lock),data.settings.timeout*60000);
}
function enqueue(fn){
  const pending=queue.then(fn);queue=pending.catch(()=>{});return pending;
}
function route(name,fn,requiresVault=true){
  ipcMain.handle(name,(event,...args)=>{
    if(!win || event.sender!==win.webContents || event.senderFrame!==win.webContents.mainFrame) throw Error('Richiesta non valida.');
    return enqueue(async()=>{if(requiresVault&&!data)throw Error('Archivio bloccato.');if(requiresVault&&name!=='activity')activity();return fn(...args);});
  });
}
function validate(next){
  if(!next||!Array.isArray(next.notes)||!Array.isArray(next.groups)||!['dark','light','system'].includes(next.settings?.theme)||![1,5,15,30].includes(next.settings.timeout)) throw Error('Dati non validi.');
  return next;
}
function merge(incoming, current=data){
  if(!Array.isArray(incoming?.notes)||!Array.isArray(incoming?.groups))throw Error('Formato archivio non supportato.');
  for(const n of incoming.notes)if(typeof n.id!=='string'||typeof n.title!=='string'||typeof n.content!=='string')throw Error('Formato note non supportato.');
  for(const g of incoming.groups)if(typeof g.id!=='string'||typeof g.name!=='string')throw Error('Formato gruppi non supportato.');
  const combine=(here,there)=>[...new Map([...there,...here].map(item=>[item.id,item])).values()];
  return {notes:combine(current.notes,incoming.notes),groups:combine(current.groups,incoming.groups),settings:current.settings};
}
async function ingest(incoming){
  const next=merge(incoming);
  const count=next.notes.length-data.notes.length;
  await vault.save(next);data=next;
  return {data,count};
}
route('status',()=>vault.status(),false);
route('windowTheme', isLight => {
  if (process.platform === 'win32') {
    win.setTitleBarOverlay({symbolColor: isLight === true ? '#302b39' : '#d8d3e2'});
  }
}, false);
route('setupImport',()=>Boolean(setupBackup),false);
route('create',async(password)=>{
  const prepare=setupBackup?async current=>merge(await snapshot(setupBackup),current):undefined;
  data=await vault.create(password,prepare);
  activity();
  return data;
},false);
route('unlock',async(p)=>{
  if(data)return data;
  if(typeof p!=='string'||p.length>1024)throw Error('Password non valida.');
  if(Date.now()<nextAttempt)throw Error('Riprova tra qualche secondo.');
  try{const state=await vault.unlock(p);data=validate(state);activity();return data;}
  catch(e){vault.lock();nextAttempt=Date.now()+1500;throw e;}
},false);
route('lock',lock,false);
route('activity',activity,false);
route('save',async(next)=>{validate(next);await vault.save(next);data=next;activity();});
route('change-password',async(old,next)=>{await vault.verify(old);await vault.rekey(next,data);});
route('import-legacy',async()=>{
  const selected=await dialog.showOpenDialog(win,{title:'Seleziona il profilo QuickLinks dentro il backup',properties:['openDirectory']});
  if(selected.canceled)return null;
  return ingest(await snapshot(selected.filePaths[0]));
});
route('import-json',async()=>{
  const selected=await dialog.showOpenDialog(win,{title:'Importa un’esportazione QuickLinks',properties:['openFile'],filters:[{name:'JSON',extensions:['json']}]});
  if(selected.canceled)return null;
  const raw=JSON.parse(await readFile(selected.filePaths[0],'utf8'));
  if(raw.formatName==='dexie'){
    if(raw.data?.databaseName!=='NotesAppDB')throw Error('Database Dexie non riconosciuto.');
    const rows=name=>raw.data.data?.filter(t=>t.tableName===name).flatMap(t=>t.rows)??[];
    return ingest({notes:rows('notes'),groups:rows('groups')});
  }
  return ingest(raw);
});
route('export-vault',async()=>{
  const target=await dialog.showSaveDialog(win,{defaultPath:'QuickLinks-vault.json',filters:[{name:'Archivio cifrato',extensions:['json']}]});
  if(target.canceled)return false;
  await copyFile(vault.file,target.filePath);return true;
});
route('restore-vault',async()=>{
  if(await vault.status()!=='new')throw Error('Ripristino consentito solo su un profilo vuoto.');
  const selected=await dialog.showOpenDialog(win,{properties:['openFile'],filters:[{name:'Archivio cifrato',extensions:['json']}]});
  if(selected.canceled)return false;
  const blob=JSON.parse(await readFile(selected.filePaths[0],'utf8'));
  if(blob.version!==1||!['salt','iv','tag','payload'].every(k=>typeof blob[k]==='string'))throw Error('Archivio non riconosciuto.');
  await vault.write(blob);return true;
},false);
route('copy',value=>{
  if(typeof value!=='string')return;
  clipboard.writeText(value);copied=value;clearTimeout(copyTimer);
  copyTimer=setTimeout(clearCopy,30000);
});
route('open-link',async value=>{
  const url=new URL(value);
  if(!['https:','http:'].includes(url.protocol))throw Error('Protocollo non consentito.');
  await shell.openExternal(url.href);
});
// Icon lookups run outside the vault queue and never refresh the inactivity timer.
ipcMain.handle('favicon', (event, origin) => {
  if (!data || !win || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) {
    return null;
  }
  return favicons.get(origin);
});
if(!testProfile&&!app.requestSingleInstanceLock())app.exit();
app.whenReady().then(async()=>{
  await mkdir(profile,{recursive:true});
  win = new BrowserWindow({
    width: 1250,
    height: 840,
    minWidth: 770,
    minHeight: 580,
    title: 'QuickLinks 2',
    show: false,
    ...(process.platform === 'win32' ? {
      titleBarStyle: 'hidden',
      titleBarOverlay: {color: '#00000000', symbolColor: '#d8d3e2', height: 54}
    } : {}),
    backgroundColor: '#101013',
    icon: iconPath,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  if (process.platform === 'win32') {
    win.setAppDetails({
      appId,
      appIconPath: iconPath,
      appIconIndex: 0,
      relaunchCommand: '"' + launcherPath + '"',
      relaunchDisplayName: 'QuickLinks 2'
    });
  }
  win.removeMenu();
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  win.webContents.on('will-navigate',e=>e.preventDefault());
  win.webContents.session.setPermissionRequestHandler((_w,_p,cb)=>cb(false));
  win.webContents.session.webRequest.onBeforeRequest((d,cb)=>cb({cancel:!d.url.startsWith('file:')}));
  powerMonitor.on('lock-screen',()=>enqueue(lock));
  powerMonitor.on('suspend',()=>enqueue(lock));
  // Register the taskbar identity and icon before Windows sees the window.
  win.once('ready-to-show', () => win.show());
  await win.loadFile(path.join(__dirname,'../ui/index.html'));
});
app.on('second-instance',()=>{if(win){if(win.isMinimized())win.restore();win.focus();}});
app.on('window-all-closed',()=>{lock();app.quit();});
