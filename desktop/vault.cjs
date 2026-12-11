const fs = require('node:fs/promises');
const {randomBytes, scrypt, createCipheriv, createDecipheriv} = require('node:crypto');
const {promisify} = require('node:util');
const derive = (password,salt) => promisify(scrypt)(password,salt,32,{N:131072,r:8,p:1,maxmem:160*1024*1024});
const fresh = () => ({notes:[],groups:[],settings:{theme:'dark',timeout:5}});
function seal(data,key,salt){
  const iv=randomBytes(12);
  const c=createCipheriv('aes-256-gcm',key,iv);
  c.setAAD(Buffer.from('QuickLinks vault v1'));
  const payload=Buffer.concat([c.update(JSON.stringify(data),'utf8'),c.final()]);
  return {version:1,salt:salt.toString('base64'),iv:iv.toString('base64'),tag:c.getAuthTag().toString('base64'),payload:payload.toString('base64')};
}
function open(blob,key){
  if(blob.version!==1) throw Error('Versione archivio sconosciuta.');
  const d=createDecipheriv('aes-256-gcm',key,Buffer.from(blob.iv,'base64'));
  d.setAAD(Buffer.from('QuickLinks vault v1'));
  d.setAuthTag(Buffer.from(blob.tag,'base64'));
  return JSON.parse(Buffer.concat([d.update(Buffer.from(blob.payload,'base64')),d.final()]).toString('utf8'));
}
function validateNewPassword(password) {
  if (typeof password === 'string' && (/^[0-9]{6}$/.test(password) || (password.length >= 12 && password.length <= 1024))) return;
  throw Error('Usa un PIN di 6 cifre o una password di almeno 12 caratteri.');
}

class Vault {
  constructor(file){this.file=file;}
  async status(){try{await fs.access(this.file);return 'locked';}catch(e){if(e.code==='ENOENT') return 'new'; throw e;}}
  async create(password, prepare = data => data){
    validateNewPassword(password);
    if(await this.status()!=='new') throw Error('Archivio già presente.');
    const data=await prepare(fresh());
    await this.rekey(password,data);
    return data;
  }
  async unlock(password){
    const blob=JSON.parse(await fs.readFile(this.file,'utf8'));
    const salt=Buffer.from(blob.salt,'base64');
    const key=await derive(password,salt);
    try {const data=open(blob,key);this.key=key;this.salt=salt;return data;}
    catch {key.fill(0);throw Error('Password errata o archivio danneggiato.');}
  }
  async rekey(password,data){
    validateNewPassword(password);
    const salt=randomBytes(16),key=await derive(password,salt);
    try{await this.write(seal(data,key,salt));}
    catch(e){key.fill(0);throw e;}
    this.lock(); this.key=key; this.salt=salt;
  }
  lock(){this.key?.fill(0);this.key=null;this.salt=null;}
  async save(data){if(!this.key)throw Error('Archivio bloccato.');await this.write(seal(data,this.key,this.salt));}
  async verify(password){
    const blob=JSON.parse(await fs.readFile(this.file,'utf8'));
    const key=await derive(password,Buffer.from(blob.salt,'base64'));
    try{open(blob,key);}catch{throw Error('Password attuale errata.');}finally{key.fill(0);}
  }
  async write(blob){
    const temp=this.file+'.'+randomBytes(8).toString('hex')+'.tmp';
    const f=await fs.open(temp,'wx',0o600);
    try{
      try{await f.writeFile(JSON.stringify(blob));await f.sync();}finally{await f.close();}
      await fs.rename(temp,this.file);
    }finally{await fs.rm(temp,{force:true});}
  }
}
module.exports={Vault,seal,open,derive};