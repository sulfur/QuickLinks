const {app,BrowserWindow,session}=require('electron');
const path=require('node:path');
const fs=require('node:fs');
const profile=process.argv[2];
if(!profile||!path.isAbsolute(profile)||!path.basename(profile).startsWith('quicklinks-import-'))process.exit(1);
app.setPath('userData',profile);
app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
  session.defaultSession.webRequest.onBeforeRequest((d,cb)=>cb({cancel:!d.url.startsWith('file:')}));
  const win=new BrowserWindow({show:false,webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}});
  await win.loadFile(path.join(__dirname,'legacy.html'));
  const result=await win.webContents.executeJavaScript(`(async()=>{
    if (!(await indexedDB.databases()).some(x=>x.name==='NotesAppDB')) throw Error('NotesAppDB non trovato.');
    const db=await new Promise((ok,no)=>{const r=indexedDB.open('NotesAppDB');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
    try{
      const read=(tx,name)=>new Promise((ok,no)=>{const r=tx.objectStore(name).getAll();r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});
      const tx=db.transaction(['notes','groups'],'readonly');
      const [notes,groups]=await Promise.all([read(tx,'notes'),read(tx,'groups')]);
      return {notes,groups};
    }finally{db.close();}
  })()`);
  // The parent receives records via its private stdout pipe.
  process.stdout.write(JSON.stringify(result),()=>app.exit(0));
}).catch(()=>app.exit(1));