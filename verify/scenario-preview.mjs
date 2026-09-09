/** Disposable browser QA only. Never started by the application or shipped in its image.
 * Real HTTP/SQLite application, synthetic author and injected AI transport.
 * /qa/layout wraps the application in a narrow iframe to check responsive CSS.
 * Framing protection is relaxed ONLY by this test proxy for that purpose.
 */
import http from 'node:http';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes, scryptSync } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../server/app.mjs';
import { blankProject } from '../src/state/store.js';
const dataDir = mkdtempSync(join(tmpdir(), 'inkfortress-scenarios-'));
const port = Number(process.env.PORT || 4173);
const publicOrigin = `http://terminal.local:${port}`;
const app = createApp({dataDir, env: {PUBLIC_BASE_URL:publicOrigin, COAUTHOR_API_KEY:'qa-injected-provider', COAUTHOR_MODEL:'qa-simulation'}, fetch:async (url, options) => {
  if (!url.endsWith('/chat/completions')) throw new Error('QA refuses external provider requests');
  const text = JSON.parse(options.body).messages.at(-1).content;
  if (text.includes('[qa:failure]')) return new Response(JSON.stringify({error:{message:'Simulated provider rejection'}}), {status:429});
  if (text.includes('[qa:network]')) throw new Error('Simulated connection failure');
  return new Response(JSON.stringify({model:'qa-simulation', choices:[{message:{content:'The lighthouse answered in three slow pulses. Elodie opened the ledger and found tomorrow’s date.'}, finish_reason:text.includes('[qa:partial]')?'length':'stop'}]}));
}});
const db = new DatabaseSync(join(dataDir,'inkfortress.sqlite'));
const id=randomBytes(24).toString('hex'), token=randomBytes(24).toString('hex'), salt=randomBytes(24).toString('hex');
db.prepare('INSERT INTO users VALUES(?,?,?,?,?)').run(id,'scenario-author@example.invalid',`${salt}:${scryptSync(randomBytes(32),salt,64).toString('hex')}`,'unavailable',new Date().toISOString());
db.prepare('INSERT INTO sessions VALUES(?,?,?,?)').run(token,id,randomBytes(24).toString('hex'),Date.now()+86400000);
const state=blankProject('The Lighthouse Ledger');
state.meta.author='Alex Vale'; state.meta.premise='An archivist discovers a lighthouse that predicts lost memories.';
state.chapters=[{id:'ch_qa',title:'The vanished coast'}];
state.scenes=[{id:'sc_qa',title:'The missing light',chapterId:'ch_qa',contentHTML:'<p>Elodie waited by the observatory window.</p>',status:'draft',notes:[]}];
db.prepare('INSERT INTO projects VALUES(?,?,?,?,?,?)').run(randomBytes(24).toString('hex'),id,state.meta.title,JSON.stringify(state),1,new Date().toISOString());
db.close();
await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
const proxy=http.createServer((req,res)=>{
  if(req.url.startsWith('/qa/layout')){
    res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'});
    return res.end('<!doctype html><html lang="en-AU"><title>Responsive QA fixture</title><body style="margin:0;background:#ddd"><p>Test-only 390 px author workspace. Simulated provider; no live actions.</p><iframe title="390 px author workspace" src="/" style="display:block;width:390px;height:844px;border:0"></iframe></body></html>');
  }
  const upstream=http.request({host:'127.0.0.1',port:app.address().port,path:req.url,method:req.method,headers:{...req.headers,cookie:`inkfortress_session=${token}`}},answer=>{
    const headers={...answer.headers}; delete headers['x-frame-options'];
    if(headers['content-security-policy'])headers['content-security-policy']=headers['content-security-policy'].replace("frame-ancestors 'none'","frame-ancestors 'self'");
    res.writeHead(answer.statusCode,headers);answer.pipe(res);
  });
  upstream.on('error',()=>{if(!res.headersSent)res.writeHead(502);res.end('QA upstream unavailable');});req.pipe(upstream);
});
proxy.listen(port,'0.0.0.0',()=>console.log(`Isolated scenario fixture on port ${port}; AI is simulated; Stripe is absent.`));
async function stop(){proxy.closeAllConnections();await new Promise(r=>proxy.close(r));app.closeAllConnections();await new Promise(r=>app.close(r));rmSync(dataDir,{recursive:true,force:true});process.exit(0);}
process.on('SIGTERM',stop);process.on('SIGINT',stop);
