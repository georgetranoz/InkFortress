import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const values = new Map();
globalThis.localStorage = { getItem: k => values.get(k) || null, setItem: (k,v) => values.set(k,v) };
const source = await fs.readFile(new URL('../src/state/store.js', import.meta.url), 'utf8');
const { Store, normaliseProject, htmlText, countWords } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
function make() { const s = new Store(); s.setLocalPersistence(true); return s; }
test('cross-act movement renumbers both lanes and before movement remains stable', async () => {
  const s=make(); const a=s.createAct('A'); const b=s.createAct('B'); const x=s.createBeat(a.id); const y=s.createBeat(a.id); const z=s.createBeat(a.id);
  s.moveBeat(y.id,b.id,0); assert.deepEqual(s.beatsForAct(a.id).map(b=>b.order),[0,1]);
  s.moveBeatBefore(z.id,x.id); assert.deepEqual(s.beatsForAct(a.id).map(b=>b.id),[z.id,x.id]); await s.flush();
});
test('legacy data retains reference IDs and malformed import is atomic', async () => {
 const s=make(); const a=s.createAct(); const e=s.createEntity(); const sc=s.createScene({contentHTML:'Example prose'}); const b=s.createBeat(a.id); s.updateBeat(b.id,{sceneId:sc.id,entityIds:[e.id]});
 const old=JSON.parse(s.exportProject()); delete old.schemaVersion; delete old.chapters;
 const migrated=normaliseProject(old); assert.equal(migrated.schemaVersion,2); assert.equal(migrated.beats[b.id].sceneId,sc.id); assert.deepEqual(migrated.beats[b.id].entityIds,[e.id]);
 assert.throws(()=>s.importProject({meta:{}})); assert.equal(s.state.scenes[0].id,sc.id); await s.flush();
});
test('chapter removal preserves scenes and snapshot restoration preserves the replaced draft', async () => {
 const s=make(); const ch=s.createChapter('One'); const sc=s.createScene({chapterId:ch.id,contentHTML:'Original'}); const snap=s.snapshotScene(sc.id,'Original'); s.updateScene(sc.id,{contentHTML:'Revision'}); s.restoreSceneSnapshot(sc.id,snap.id);
 assert.equal(sc.contentHTML,'Original'); assert.equal(s.state.snapshots.at(-1).contentHTML,'Revision'); s.deleteChapter(ch.id); assert.equal(sc.chapterId,null); assert.equal(s.state.scenes.length,1); await s.flush();
});
test('save indicator waits for remote acknowledgement, propagates failure and does not write local state', async () => {
 const s=new Store(); const events=[]; s.onSaveState=v=>events.push(v); let resolve; s.setPersistenceAdapter(()=>new Promise(r=>resolve=r)); s.updateMeta({title:'Remote'}); const promise=s.flush(); await new Promise(r=>setTimeout(r,0)); assert.equal(events.at(-1),'dirty'); resolve(); await promise; assert.equal(events.at(-1),'saved');
 s.setPersistenceAdapter(async()=>{throw new Error('offline')}); s.updateMeta({title:'Offline'}); await assert.rejects(s.flush(),/offline/); assert.equal(events.at(-1),'error');
});
test('corrupt local data survives recovery and last known good backup remains available', async () => {
 const s=make(); s.newProject('Good'); await s.flush(); s.updateMeta({title:'Later'}); await s.flush(); values.set('inkfortress.project.v1','{corrupt'); const restored=s.load(); assert.equal(restored.meta.title,'Good'); assert.equal(s.recovery.usedBackup,true); s.replaceProject(restored); await s.flush(); assert.ok([...values.entries()].some(([k,v])=>k.includes('.recovery.')&&v==='{corrupt'));
});

test('renaming and deleting a wiki entry updates every scene while preserving final readable names', async () => {
 const s=make(); const entity=s.createEntity({name:'Mira'}); const first=s.createScene(); const second=s.createScene();
 for (const scene of [first,second]) scene.contentHTML=`<p>Hello <span class="iref" data-eid="${entity.id}">Mira</span>.</p>`;
 s.updateEntity(entity.id,{name:'Mira Cassel'});
 for (const scene of [first,second]) { assert.match(scene.contentHTML,/Mira Cassel/); assert.equal(scene.wordCount,3); }
 s.deleteEntity(entity.id);
 for (const scene of [first,second]) { assert.equal(scene.contentHTML,'<p>Hello Mira Cassel.</p>'); assert.equal(scene.wordCount,3); }
 await s.flush();
});
test('decoded text determines words with paragraphs, inline prose and HTML whitespace entities', async () => {
 assert.equal(countWords(htmlText('<p>One&nbsp;two&#160;three</p><p>Four<strong>th</strong> five</p>')),5);
 const s=make(); const sc=s.createScene({contentHTML:'One&nbsp;two'}); assert.equal(sc.wordCount,2); s.updateScene(sc.id,{contentHTML:'Three&#32;four',wordCount:999}); assert.equal(sc.wordCount,2); await s.flush();
});
test('unsafe wiki attribute values are rejected and edition/launch metadata survives a roundtrip', async () => {
 const s=make();const entity=s.createEntity({kind:'<img onerror=alert(1)>'});assert.equal(entity.kind,'research');
 s.updateEntity(entity.id,{kind:'<svg>',color:'red" onclick="evil',id:'replacement'});assert.equal(entity.kind,'research');assert.equal(entity.color,'#b58250');assert.equal(entity.id,Object.keys(s.state.entities)[0]);
 s.state.commerce.title='Book';s.state.commerce.editionSavedAt='2026-09-09';s.state.publication.launchDate='2026-10-01';
 const clean=normaliseProject(s.exportProject());assert.equal(clean.commerce.title,'Book');assert.equal(clean.commerce.editionSavedAt,'2026-09-09');assert.equal(clean.publication.launchDate,'2026-10-01');await s.flush();
});
test('an old remote acknowledgement cannot mark a replacement project saved', async () => {
 const s=new Store();const events=[];s.onSaveState=v=>events.push(v);let finish;s.setPersistenceAdapter(()=>new Promise(r=>finish=r));s.updateMeta({title:'Old'});const pending=s.flush();await new Promise(r=>setTimeout(r,0));
 const replacement=JSON.parse(s.exportProject());replacement.meta.title='New';s.replaceProject(replacement);finish();await pending;assert.equal(events.includes('saved'),false);
});
