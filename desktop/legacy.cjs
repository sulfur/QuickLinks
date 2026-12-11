const {app}=require('electron');
const {mkdtemp,cp,rm,realpath}=require('node:fs/promises');
const {execFile}=require('node:child_process');
const {promisify}=require('node:util');
const path=require('node:path');
const os=require('node:os');
async function snapshot(folder){
  const input=await realpath(folder);
  const live=path.join(app.getPath('appData'),'QuickLinks');
  const resolvedLive=await realpath(live).catch(()=>live);
  if(input.toLowerCase()===resolvedLive.toLowerCase() || input.toLowerCase().startsWith(resolvedLive.toLowerCase()+path.sep)) throw Error('Seleziona un backup. Il profilo originale è escluso.');
  const root=await mkdtemp(path.join(os.tmpdir(),'quicklinks-import-'));
  try{
    await cp(path.join(input,'IndexedDB'),path.join(root,'IndexedDB'),{recursive:true,filter:f=>path.basename(f)!=='LOCK'});
    try{
      const {stdout}=await promisify(execFile)(process.execPath,[path.join(__dirname,'legacy-worker.cjs'),root],{windowsHide:true,maxBuffer:32*1024*1024,timeout:30000});
      return JSON.parse(stdout);
    }catch{throw Error('Impossibile leggere NotesAppDB dal backup selezionato.');}
  }finally{await rm(root,{force:true,recursive:true,maxRetries:12,retryDelay:200});}
}
module.exports={snapshot};