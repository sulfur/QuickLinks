const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {Vault}=require('../desktop/vault.cjs');
test('create, save, reject invalid credentials, rekey, detect corruption',async()=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'ql-test-'));
  try{
    const file=path.join(dir,'vault.json'),v=new Vault(file);
    const p='test initial password',p2='012345',sentinel='fake test secret';
    assert.equal(await v.status(),'new');
    const data=await v.create(p);
    await assert.rejects(v.create(p));
    data.notes.push({id:'a',title:'Test',content:sentinel});
    await v.save(data); v.lock();
    assert.equal(await v.status(),'locked');
    assert(!(await fs.readFile(file,'utf8')).includes(sentinel));
    await assert.rejects(v.unlock('invalid password'));
    assert.deepEqual(await v.unlock(p),data);
    await v.verify(p);
    await assert.rejects(v.rekey('abcdef', data), /PIN di 6 cifre/);
    await v.rekey(p2,data); v.lock();
    await assert.rejects(v.unlock(p));
    assert.deepEqual(await v.unlock(p2),data); v.lock();
    const blob=JSON.parse(await fs.readFile(file,'utf8'));
    const bytes=Buffer.from(blob.payload,'base64');bytes[0]^=1;blob.payload=bytes.toString('base64');
    await fs.writeFile(file,JSON.stringify(blob));
    await assert.rejects(v.unlock(p2));
  }finally{await fs.rm(dir,{recursive:true,force:true});}
});