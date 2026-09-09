import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, cpSync, mkdirSync, chmodSync, chownSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { once } from 'node:events';
const root = fileURLToPath(new URL('..', import.meta.url));

test('packaged production entrypoint runs without development dependencies, serves assets, persists accounts and stops cleanly', async t => {
  const dir=mkdtempSync(join(tmpdir(),'inkfortress-runtime-')); chmodSync(dir,0o755);
  for(const path of ['server','src','ops','index.html','storefront.html','package.json']) cpSync(resolve(root,path),join(dir,path),{recursive:true});
  const dataDir=join(dir,'data');mkdirSync(dataDir,{mode:0o700});
  let unprivileged=process.getuid?.()===0?{uid:65534,gid:65534}:{};
  if(unprivileged.uid)try{chownSync(dataDir,unprivileged.uid,unprivileged.gid);}catch(error){if(!['EINVAL','EPERM'].includes(error.code))throw error;unprivileged={};t.diagnostic('User namespace does not map the non-root test UID; packaged-runtime checks use the current UID. Container non-root execution remains unverified.');}
  const reservation=createServer();await new Promise(r=>reservation.listen(0,'127.0.0.1',r));
  const port=reservation.address().port;await new Promise(r=>reservation.close(r));
  let child;
  t.after(async()=>{if(child&&child.exitCode===null){child.kill('SIGTERM');await once(child,'exit');}rmSync(dir,{recursive:true,force:true});});
  async function start(){
    child=spawn(process.execPath,['server/app.mjs'],{cwd:dir,...unprivileged,env:{PATH:process.env.PATH,NODE_ENV:'production',HOST:'127.0.0.1',PORT:String(port),DATA_DIR:dataDir,PUBLIC_BASE_URL:'https://books.example.test'}});
    let stderr='';child.stderr.on('data',chunk=>{stderr+=chunk;});
    await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Runtime did not start: '+stderr)),10000);child.stdout.on('data',chunk=>{if(String(chunk).includes('InkFortress listening')){clearTimeout(timer);resolve();}});child.once('error',reject);child.once('exit',code=>{clearTimeout(timer);reject(Error('Runtime exited '+code+': '+stderr));});});
  }
  const request=(path,options={})=>fetch(`http://127.0.0.1:${port}${path}`,{...options,signal:AbortSignal.timeout(5000)});
  await start();
  const health=await request('/api/health');assert.equal(health.status,200);assert.deepEqual(await health.json(),{status:'ok'});
  for(const path of ['/','/src/main.js','/src/workspace.css','/src/modules/experts.js','/src/modules/experts.css','/storefront.html'])assert.equal((await request(path)).status,200,path);
  for(const path of ['/ops/database.mjs','/verify/scenario-preview.mjs','/data/inkfortress.sqlite','/.env','/server/app.mjs'])assert.equal((await request(path)).status,404,path);
  const options={method:'POST',headers:{Origin:'https://books.example.test','Content-Type':'application/json'},body:JSON.stringify({email:'packaged-author@example.test',password:'Packaged-runtime-passphrase'})};
  const registered=await request('/api/auth/register',options);assert.equal(registered.status,200);assert.match(registered.headers.get('set-cookie'),/Secure/);
  const user=(await registered.json()).user;
  child.kill('SIGTERM');const [code]=await once(child,'exit');assert.equal(code,0,'Graceful shutdown exits successfully');
  await start();
  const login=await request('/api/auth/login',options);assert.equal(login.status,200);assert.equal((await login.json()).user.id,user.id,'Account survives real process restart');
});
