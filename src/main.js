/** Mount the original authoring backbone once. New lifecycle modules share its store. */
import { store, blankProject, normaliseProject } from './state/store.js';
import { initShell, switchModule } from './shell/shell.js';
import { initPlanModule } from './modules/plan.js';
import { initPlotModule } from './modules/plot.js';
import { initWriteModule } from './modules/write.js';
import { initEditModule } from './modules/edit.js';
import { initDeskModule } from './modules/desk.js';
import { initExpertsModule } from './modules/experts.js';
import { initLaunchModule } from './modules/launch.js';
import { initPublishModule } from './modules/publish.js';
import { initSellModule } from './modules/sell.js';
import { api, selectProject, getProjectId, getRevision, saveProject } from './lib/api.js';
import { escapeHTML, downloadFile, setMessage } from './lib/ui.js';

let user;
let pendingChanges = false;
let recoveryStorageFailed = false;
let recovered = false;
let protectedRecoveryKey = null;
const boot = document.getElementById('boot-screen');
const dialog = document.getElementById('workspace-dialog');
const recoveryKey = () => `inkfortress.recovery.${user.id}.${getProjectId()}`;
const backup = () => downloadFile(`${store.state.meta.title || 'book'}-inkfortress.json`, store.exportProject(), 'application/json');

function showDialog(title, content) {
  dialog.innerHTML = `<header class="dialog-head"><h2>${escapeHTML(title)}</h2><button class="ghost-btn" id="dialog-close" aria-label="Close dialog">Close</button></header>${content}`;
  dialog.querySelector('h2').id = 'workspace-dialog-title';
  dialog.setAttribute('aria-labelledby', 'workspace-dialog-title');
  dialog.querySelector('#dialog-close').onclick = () => dialog.close();
  if (!dialog.open) dialog.showModal();
}

function showAuth(mode = 'login') {
  const registering = mode === 'register'; const recovering = mode === 'recover';
  boot.hidden = false;
  boot.innerHTML = `<div class="auth-card"><p class="eyebrow">INKFORTRESS</p><h1>${registering ? 'Make room for your next book.' : recovering ? 'Recover your workspace' : 'Welcome to your writing desk.'}</h1><p class="muted">${registering ? 'Create your author account. Your books and working drafts stay together.' : recovering ? 'Use the recovery code saved when you created your account.' : 'Sign in to continue your story.'}</p>
    <form id="auth-form"><label class="field">Email<input name="email" type="email" required autocomplete="username" /></label>
    ${recovering ? '<label class="field">Recovery code<input name="recoveryCode" required autocomplete="off" /></label>' : ''}
    <label class="field">${recovering ? 'New password' : 'Password'}<input name="password" type="password" required minlength="10" autocomplete="${registering||recovering?'new-password':'current-password'}" /><span class="muted">At least 10 characters.</span></label>
    <p class="status-banner error" id="auth-error" role="alert" hidden></p><button class="primary-btn" type="submit">${registering?'Create account':recovering?'Recover account':'Sign in'}</button></form>
    <div class="action-row"><button class="text-button" id="auth-toggle">${registering||recovering?'Already have access? Sign in':'New here? Create account'}</button>${!registering&&!recovering?'<button class="text-button" id="auth-recover">Forgot password?</button>':''}</div></div>`;
  document.getElementById('auth-toggle').onclick = () => showAuth(registering||recovering?'login':'register');
  document.getElementById('auth-recover')?.addEventListener('click',()=>showAuth('recover'));
  document.getElementById('auth-form').onsubmit = async event => {
    event.preventDefault(); const form = event.currentTarget; const button = form.querySelector('button'); button.disabled = true;
    try {
      const data = await api(`/api/auth/${registering?'register':recovering?'recover':'login'}`, { method:'POST', body:Object.fromEntries(new FormData(form)) });
      if (data.recoveryCode) {
        showDialog('Keep your recovery code', `<p>This code restores access if you forget your password. Save it somewhere private.</p><pre class="recovery-code">${escapeHTML(data.recoveryCode)}</pre><button id="save-recovery-code" class="ghost-btn">Download recovery code</button><button id="continue-recovery" class="primary-btn">I have saved it</button>`);
        dialog.querySelector('#save-recovery-code').onclick=()=>downloadFile('inkfortress-recovery.txt',`InkFortress account: ${form.elements.email.value}\nRecovery code: ${data.recoveryCode}\nKeep this private.\n`);
        await new Promise(resolve=>{dialog.querySelector('#continue-recovery').onclick=()=>dialog.close(); dialog.addEventListener('close',resolve,{once:true});});
      }
      await start();
    } catch(error) { setMessage(document.getElementById('auth-error'),error.message,true); button.disabled=false; }
  };
}

async function start() {
  const session = await api('/api/session');
  if (!session.user) { showAuth(); return; }
  user = session.user;
  const {projects} = await api('/api/projects');
  let chosen;
  let preferred; try { preferred = sessionStorage.getItem(`inkfortress.active.${user.id}`); } catch {}
  if (projects.length) chosen = await api(`/api/projects/${encodeURIComponent(projects.find(p=>p.id===preferred)?.id || projects[0].id)}`);
  else chosen = await api('/api/projects',{method:'POST',body:{title:'Untitled book',state:blankProject('Untitled book')}});
  selectProject(chosen.id,chosen.revision);
  store.replaceProject(chosen.state);
  store.setPersistenceAdapter(saveProject);
  try { sessionStorage.setItem(`inkfortress.active.${user.id}`,chosen.id); } catch {}
  boot.hidden=true; document.getElementById('app').hidden=false;
  initShell();
  initDeskModule(document.getElementById('module-desk'));
  initPlanModule(document.getElementById('module-plan'));
  initPlotModule(document.getElementById('module-plot'));
  initWriteModule(document.getElementById('module-write'));
  initEditModule(document.getElementById('module-edit'));
  initExpertsModule(document.getElementById('module-experts'));
  initPublishModule(document.getElementById('module-publish'));
  initLaunchModule(document.getElementById('module-launch'));
  initSellModule(document.getElementById('module-sell'));
  const saveIndicator = document.getElementById('save-indicator');
  const warning = document.getElementById('save-warning');
  const reauthenticate = document.createElement('button');
  reauthenticate.className='ghost-btn'; reauthenticate.textContent='Sign in again'; reauthenticate.hidden=true;
  reauthenticate.onclick=reauthenticateDialog; warning.append(reauthenticate);
  store.onSaveState = (state,error) => {
    saveIndicator.dataset.state=state;
    saveIndicator.textContent={dirty:'Saving…',saved:'Saved',error:'Save failed'}[state];
    if (state==='dirty') {
      pendingChanges=true;
      try { if(protectedRecoveryKey===recoveryKey()) throw new Error('Prior recovery copy retained'); localStorage.setItem(recoveryKey(),JSON.stringify({revision:getRevision(),state:store.state,updatedAt:Date.now()})); recoveryStorageFailed=false; }
      catch { recoveryStorageFailed=true; }
    }
    if (state==='saved') {
      pendingChanges=false; warning.hidden=true; reauthenticate.hidden=true;
      try { if(protectedRecoveryKey!==recoveryKey()) localStorage.removeItem(recoveryKey()); } catch {}
    }
    if (state==='error') {
      warning.hidden=false; reauthenticate.hidden=![401,403].includes(error?.status);
      warning.querySelector('span').textContent = error?.status===409 ? 'This book was updated in another session. Download this draft before reloading to compare the versions.' : `${error?.message || 'Could not save to your account.'} ${recoveryStorageFailed?'Download a backup before closing.':'A recovery copy is retained on this device.'}`;
    }
  };
  document.getElementById('retry-save').onclick = () => store.flush().catch(()=>{});
  document.getElementById('rescue-backup').onclick = backup;
  document.getElementById('books-button').onclick = () => booksDialog().catch(error=>showDialog('Books unavailable',`<p>${escapeHTML(error.message)}</p>`));
  document.getElementById('connections-button').onclick = connectionsDialog;
  document.getElementById('signout-button').onclick = async () => {
    try { if(pendingChanges)await store.flush(); await api('/api/auth/logout',{method:'POST'}); location.reload(); }
    catch(error) { showDialog('Save before signing out',`<p>${escapeHTML(error.message)}</p><p>Download a backup and retry your save before signing out.</p>`); }
  };
  let initialModule; try { initialModule=sessionStorage.getItem('inkfortress.module'); } catch {}
  switchModule(['plan','plot','write','edit','experts','publish','launch','sell'].includes(initialModule)?initialModule:'desk');
  window.__IF_STORE=store;
  window.addEventListener('beforeunload',event=>{if(pendingChanges){event.preventDefault();event.returnValue='';}});
  await offerRecovery(chosen);
}


function reauthenticateDialog() {
  showDialog('Reconnect your account', `<p>Your open draft stays here while you sign in again.</p><form id="reconnect-form"><label class="field">Email<input name="email" type="email" value="${escapeHTML(user.email)}" readonly autocomplete="username"></label><label class="field">Password<input name="password" type="password" required autocomplete="current-password"></label><button class="primary-btn" type="submit">Sign in and retry save</button><p id="reconnect-error" role="alert"></p></form>`);
  const form=dialog.querySelector('form'), status=dialog.querySelector('#reconnect-error');
  form.onsubmit=async event=>{event.preventDefault(); const button=form.querySelector('button'); button.disabled=true;
    try { const session=await api('/api/auth/login',{method:'POST',body:{email:user.email,password:form.elements.password.value}}); if(session.user?.id!==user.id)throw new Error('This session does not match the author of the open draft.'); await store.flush(); dialog.close(); }
    catch(error){status.textContent=error.message;button.disabled=false;}
  };
}

async function offerRecovery(chosen) {
  let raw;
  try { raw=localStorage.getItem(recoveryKey()); } catch { return; }
  if (!raw || recovered) return;
  recovered=true;
  // Retain the original independently: closing the prompt must not allow an edit to destroy it.
  try { localStorage.setItem(`${recoveryKey()}.archive.${Date.now()}`,raw); } catch {
    protectedRecoveryKey=recoveryKey();
  }
  let draft;
  try { draft=JSON.parse(raw); normaliseProject(draft.state); }
  catch { showDialog('A recovery copy needs attention','<p>A previous device recovery copy could not be read. It has been preserved.</p><button class="ghost-btn" id="raw-recovery">Download original recovery data</button>'); dialog.querySelector('#raw-recovery').onclick=()=>downloadFile('inkfortress-unread-recovery.json',raw,'application/json'); return; }
  const conflict=draft.revision!==chosen.revision;
  showDialog('An unsaved draft is on this device',`<p>${conflict?'The server version has also changed. Recover the device draft as a separate book to keep both versions.':'Your last session ended before its changes reached the server.'}</p><div class="action-row"><button id="recover-draft" class="primary-btn">${conflict?'Recover as separate book':'Restore device draft'}</button><button id="download-draft" class="ghost-btn">Download draft</button><button id="discard-recovery" class="danger-btn">Keep server version</button></div><p id="recovery-error" role="alert"></p>`);
  dialog.querySelector('#download-draft').onclick=()=>downloadFile('inkfortress-device-draft.json',JSON.stringify(draft.state,null,2),'application/json');
  dialog.querySelector('#discard-recovery').onclick=()=>{if(confirm('Discard the unsaved device recovery copy?')){protectedRecoveryKey=null;localStorage.removeItem(recoveryKey());dialog.close();}};
  dialog.querySelector('#recover-draft').onclick=async()=>{
    try {
      if (conflict) {
        const created=await api('/api/projects',{method:'POST',body:{title:`${draft.state.meta.title} — recovered`,state:{...draft.state,meta:{...draft.state.meta,title:`${draft.state.meta.title} — recovered`}}}});
        localStorage.removeItem(recoveryKey()); sessionStorage.setItem(`inkfortress.active.${user.id}`,created.id); location.reload();
      } else { protectedRecoveryKey=null; store.importProject(draft.state); await store.flush(); dialog.close(); location.reload(); }
    } catch(error){dialog.querySelector('#recovery-error').textContent=error.message;}
  };
}

async function booksDialog() {
  const {projects}=await api('/api/projects');
  showDialog('Your books',`<div class="book-list">${projects.map(p=>`<button class="book-row" data-book="${escapeHTML(p.id)}"><strong>${escapeHTML(p.title)}</strong><span>${p.id===getProjectId()?'Open now':'Open book'}</span></button>`).join('')}</div><form id="new-book-form" class="action-row"><label class="field">New book title<input name="title" required placeholder="Untitled book" maxlength="200" /></label><button class="primary-btn">Create book</button></form><hr/><div class="action-row"><button id="export-backup" class="ghost-btn">Download project backup</button><label class="ghost-btn file-button">Import project backup<input id="import-backup" type="file" accept=".json,application/json" /></label><label class="ghost-btn file-button">Import manuscript<input id="import-manuscript" type="file" accept=".txt,.md,text/plain,text/markdown" /></label></div><p class="muted">Backups include the wiki, storyboard, drafts, versions and launch work. Imported files create a separate book. Manuscript import accepts plain text or Markdown with # chapter headings.</p><p id="books-error" class="error" role="alert"></p><div id="legacy-import"></div>`);
  const safely=handler=>async event=>{try{await handler(event);}catch(error){dialog.querySelector('#books-error').textContent=error.message;}};
  async function openBook(id) { if(pendingChanges)await store.flush(); sessionStorage.setItem(`inkfortress.active.${user.id}`,id); location.reload(); }
  dialog.querySelectorAll('[data-book]').forEach(b=>b.onclick=safely(()=>openBook(b.dataset.book)));
  dialog.querySelector('#new-book-form').onsubmit=safely(async event=>{event.preventDefault();if(pendingChanges)await store.flush(); const title=new FormData(event.currentTarget).get('title').trim();if(!title)return;const created=await api('/api/projects',{method:'POST',body:{title,state:blankProject(title)}});await openBook(created.id);});
  dialog.querySelector('#export-backup').onclick=backup;
  async function importState(state) { const clean=normaliseProject(state); if(pendingChanges)await store.flush(); const created=await api('/api/projects',{method:'POST',body:{title:clean.meta.title,state:clean}});await openBook(created.id); }
  dialog.querySelector('#import-backup').onchange=safely(async event=>{const file=event.target.files[0];if(!file)return;if(file.size>10000000)throw new Error('Choose a project backup smaller than 10 MB.');await importState(await file.text());});
  dialog.querySelector('#import-manuscript').onchange=safely(async event=>{
    const file=event.target.files[0];if(!file)return;if(file.size>5000000)throw new Error('Choose a manuscript smaller than 5 MB.');
    const text=await file.text();const state=blankProject(file.name.replace(/\.[^.]+$/,''));
    const parts=text.split(/^#\s+(.+)$/m); let blocks=[];
    if(parts.length===1)blocks=[{title:'Chapter 1',body:text}];else{if(parts[0].trim())blocks.push({title:'Opening',body:parts[0]});for(let i=1;i<parts.length;i+=2)blocks.push({title:parts[i],body:parts[i+1]||''});}
    blocks.forEach((block,i)=>{const chapterId=`import_chapter_${i}`;state.chapters.push({id:chapterId,title:block.title});state.scenes.push({id:`import_scene_${i}`,chapterId,title:block.title,status:'draft',contentHTML:block.body.split(/\n\s*\n/).map(p=>`<p>${escapeHTML(p).replace(/\n/g,'<br>')}</p>`).join(''),notes:[],wordCount:0});});
    await importState(state);
  });
  try {
    const archived=Object.keys(localStorage).filter(key=>key.startsWith(`inkfortress.recovery.${user.id}.`) && key.includes('.archive.'));
    if(archived.length){const section=document.createElement('section'); section.innerHTML='<hr/><h3>Previous device recovery copies</h3><p class="muted">Original copies are retained here even after you close a recovery prompt.</p>';
      for(const key of archived){const button=document.createElement('button');button.className='ghost-btn';button.textContent=`Download recovery from ${new Date(Number(key.split('.archive.')[1])).toLocaleString('en-AU')}`;button.onclick=()=>downloadFile('inkfortress-recovery-archive.json',localStorage.getItem(key),'application/json');section.append(button);}
      dialog.append(section);}
  } catch {}
  let old;try{old=localStorage.getItem('inkfortress.project.v1');}catch{}
  if(old){const target=dialog.querySelector('#legacy-import');target.innerHTML='<hr/><p>A project from the original InkFortress was found on this device.</p><button class="ghost-btn" id="import-legacy">Import original project</button>';target.querySelector('button').onclick=safely(()=>importState(old));}
}

async function connectionsDialog() {
  showDialog('Connections','<p>Checking your author services…</p>');
  try {
    const data=await api('/api/integrations');
    const ai=typeof data.ai==='object'?data.ai:{}; const stripe=typeof data.stripe==='object'?data.stripe:{};
    const aiEnabled=ai.enabled ?? data.aiEnabled ?? data.ai ?? false; const stripeEnabled=stripe.enabled ?? data.stripeEnabled ?? data.stripe ?? false;
    showDialog('Connections',`<div class="panel"><h3>Expert assistance</h3><p>${aiEnabled?'Configured':'Not configured on this server'}</p><p class="muted">${escapeHTML(ai.provider || data.provider || '')} ${escapeHTML(ai.model || data.model || '')}</p></div><div class="panel"><h3>Book payments</h3><p>${stripeEnabled?'Configured':'Not configured on this server'}</p><p class="muted">${escapeHTML(stripe.mode || data.stripeMode || '')}</p></div><p>Keys are managed on the server. They are never stored in your manuscript or sent to your browser. Manual authoring, saved expert briefs, publication exports and launch planning work without an AI connection.</p>`);
  }catch(error){showDialog('Connections',`<p>${escapeHTML(error.message)}</p>`);}
}

start().catch(error=>{boot.hidden=false;boot.innerHTML=`<div class="auth-card"><p class="eyebrow">INKFORTRESS</p><h1>Your desk could not open.</h1><p role="alert">${escapeHTML(error.message)}</p><p class="muted">Your saved books have not been changed.</p><button class="primary-btn" id="retry-boot">Try again</button></div>`;document.getElementById('retry-boot').onclick=()=>location.reload();});
