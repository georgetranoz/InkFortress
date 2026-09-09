import { store, countWords } from '../state/store.js';
import { api, getProjectId } from '../lib/api.js';
import { onModuleChange } from '../shell/shell.js';
const styleUrl = new URL('./experts.css', import.meta.url).href;
if (!document.querySelector('link[data-expert-styles]')) { const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = styleUrl; link.dataset.expertStyles = ''; document.head.append(link); }

export const EXPERT_ROLES = [
  ['coauthor', 'Coauthor', 'Draft the selected scene using the established voice, plot and Story Bible. Return proposed manuscript prose only.'],
  ['developmental-editor', 'Developmental editor', 'Assess narrative structure, character motivation, pacing and reader promise. Give prioritised, specific revision suggestions grounded in the supplied text.'],
  ['copy-editor', 'Copy editor', 'Suggest a careful copy edit of the selected scene, preserving voice and meaning and using Australian English. Return proposed prose, followed by clearly separated editorial notes if needed.'],
  ['continuity', 'Continuity expert', 'Compare the supplied manuscript with the Story Bible and outline. Identify supported contradictions with quoted evidence. Distinguish uncertainty from a confirmed inconsistency.'],
  ['publishing', 'Publishing expert', 'Build a practical publication checklist for this book, including manuscript, metadata, cover, formats and rights questions. Identify missing information and external decisions.'],
  ['publicity', 'Publicity / PR expert', 'Develop specific publicity angles, a press-kit brief and a targeted outreach plan grounded in this author and book. Draft assets without claiming contacts, coverage or messages sent.'],
  ['launch', 'Launch strategist', 'Create a sequenced launch plan grounded in this book and audience. Explain task dependencies, readiness gaps and measurable next actions. Do not claim that any action has been executed.'],
  ['marketing', 'Marketing and sales expert', 'Develop reader positioning, sales-page copy and a practical marketing experiment for this book. Do not invent endorsements, sales, research or guarantees.'],
];
const plain = html => { const el = document.createElement('div'); el.innerHTML = String(html || '').replace(/<\/(?:p|div|h[1-6]|li|blockquote)>/gi, '$&\n').replace(/<br\s*\/?>/gi, '\n'); el.querySelectorAll('.iref').forEach(n => { n.textContent = store.state.entities[n.dataset.eid]?.name || n.textContent; }); return el.textContent || ''; };
const escape = text => String(text).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const proposalHTML = text => text.split(/\n\s*\n/).filter(p => p.trim()).map(p => `<p>${escape(p).replace(/\n/g, '<br>')}</p>`).join('');

export function buildExpertContext(state, sceneId) {
  const selected = state.scenes.find(s => s.id === sceneId);
  const wiki = Object.values(state.entities).map(e => `${e.kind}: ${e.name}\n${e.summary}\n${e.bio}\n${(e.traits || []).map(t => `${t.k}: ${t.v}`).join('\n')}`).join('\n\n');
  const outline = state.acts.map(a => `${a.title}\n${Object.values(state.beats).filter(b => b.actId === a.id).sort((a,b) => a.order-b.order).map(b => `${b.title}: ${b.summary}`).join('\n')}`).join('\n\n');
  const manuscript = state.scenes.filter(s => s.id !== sceneId).map(s => `${s.title}\n${plain(s.contentHTML)}`).join('\n\n');
  const pieces = { wiki: [wiki, 7000], outline: [outline, 4000], selectedScene: [selected ? `${selected.title}\n${plain(selected.contentHTML)}` : '', 12000], manuscript: [manuscript, 7000] };
  const context = { book: { title: state.meta.title, author: state.meta.author, premise: state.meta.premise, genre: state.meta.genre, audience: state.meta.audience, synopsis: state.meta.synopsis }, selectedSceneId: selected?.id || null, chapters: state.chapters.map(c => c.title).slice(0,100) };
  const disclosures = [];
  Object.keys(context.book).forEach(key => { const raw=String(context.book[key] || ''); context.book[key]=raw.slice(0,1500); if(raw.length>1500) disclosures.push(`${key}: 1,500/${raw.length} characters (truncated)`); });
  Object.entries(pieces).forEach(([key,[value,limit]]) => { context[key] = value.slice(0,limit); disclosures.push(`${key}: ${Math.min(value.length,limit).toLocaleString('en-AU')}/${value.length.toLocaleString('en-AU')} characters${value.length > limit ? ' (truncated)' : ''}`); });
  context.disclosure = disclosures.join('; ');
  return context;
}

export function initExpertsModule(rootEl) {
  let selectedId = null, sceneId = '', busy = false, generation = 0;
  let contextDirty = true, scenesDirty = true, historyDirty = true, baseline = '', activeRole = 'coauthor';
  rootEl.innerHTML = `<div class="expert-workspace"><aside class="expert-history"><h2>Expert studio</h2><p>Bring your book to a specialist. Keep every proposal under your control.</p><button class="primary-btn" data-new>New brief</button><h3>Saved briefs and proposals</h3><div data-history></div></aside><section class="expert-editor"><div class="expert-fields"><label>Expert<select data-role></select></label><label>Target scene<select data-scene></select></label></div><label>Brief title<input data-title maxlength="200" placeholder="Name this brief" /></label><label>Your instructions<textarea data-prompt rows="5"></textarea></label><details class="expert-context"><summary>Context shared with the expert</summary><p data-context-summary></p><pre data-context></pre></details><p data-integration role="status">Checking expert connection…</p><div class="expert-actions"><button class="primary-btn" data-generate>Request expert proposal</button><button class="ghost-btn" data-save>Save brief / proposal</button></div><label>Editable proposal or your own deliverable<textarea data-output rows="16" placeholder="Write your own deliverable here, or request an expert proposal. Nothing is inserted into your manuscript automatically."></textarea></label><p data-message role="status" aria-live="polite"></p><div class="expert-actions"><button class="primary-btn" data-append>Accept and append to scene</button><button class="ghost-btn" data-replace>Accept and replace scene</button><button class="ghost-btn" data-reject>Reject proposal</button></div><p class="expert-footnote">Accepting saves a revision snapshot before changing the selected scene. Review the complete proposal first: editorial notes will also be inserted if you leave them in the text.</p></section></div>`;
  const q = selector => rootEl.querySelector(selector);
  const role = q('[data-role]'), scene = q('[data-scene]'), title = q('[data-title]'), prompt = q('[data-prompt]'), output = q('[data-output]');
  EXPERT_ROLES.forEach(([id,label]) => role.append(new Option(label,id)));
  const message = text => { q('[data-message]').textContent = text; };
  const context = () => buildExpertContext(store.state, sceneId);
  const signature = () => JSON.stringify([activeRole,title.value,prompt.value,output.value]);
  function markClean() { activeRole = role.value; baseline = signature(); }
  function refreshContext(force = false, supplied = null) { if (rootEl.hidden || (!contextDirty && !force)) return; const value = supplied || context(); contextDirty = false; q('[data-context-summary]').textContent = `The next request includes book metadata and these bounded excerpts. This is not a full-manuscript audit. ${value.disclosure}`; q('[data-context]').textContent = JSON.stringify(value,null,2); }
  function scenes() { if (rootEl.hidden) { scenesDirty = true; return; } scenesDirty = false; scene.replaceChildren(new Option('Whole book brief (no insertion target)', '')); store.state.scenes.forEach(s => scene.append(new Option(s.title,s.id))); if (!store.state.scenes.some(s => s.id === sceneId)) sceneId = ''; scene.value = sceneId; }
  function history() {
    if (rootEl.hidden) { historyDirty = true; return; } historyDirty = false;
    const list = q('[data-history]'); list.replaceChildren();
    [...store.state.experts].reverse().forEach(item => { const button = document.createElement('button'); button.className = `expert-history-item${item.id === selectedId ? ' active' : ''}`; button.textContent = `${item.title || 'Untitled brief'} · ${item.status}`; button.disabled = busy; button.onclick = () => { save(false); selectedId = item.id; role.value = EXPERT_ROLES.some(r => r[0] === item.role) ? item.role : 'coauthor'; title.value = item.title; prompt.value = item.prompt; output.value = item.content; markClean(); history(); message(`Opened saved ${item.status}. Choose a target scene before accepting.`); sceneId = ''; contextDirty = true; scenes(); refreshContext(); }; list.append(button); });
    if (!list.children.length) list.textContent = 'No saved briefs yet.';
  }
  function save(announce = true, status = null, force = false) {
    if (!announce && !force && !status && signature() === baseline) return selectedId;
    if (!announce && !force && status === 'draft' && signature() === baseline) return selectedId;
    if (!title.value.trim() && !prompt.value.trim() && !output.value.trim()) return null;
    const data = { role: role.value, title: title.value.trim() || `${role.selectedOptions[0].textContent} brief`, prompt: prompt.value, content: output.value, status: status || store.state.experts.find(e => e.id === selectedId)?.status || 'draft' };
    if (selectedId && store.state.experts.some(e => e.id === selectedId)) store.updateExpert(selectedId,data);
    else selectedId = store.createExpert(data).id;
    markClean(); history(); if (announce) message('Saved in this project.'); return selectedId;
  }
  function fresh(nextRole = 'coauthor') { selectedId = null; role.value = EXPERT_ROLES.some(r => r[0] === nextRole) ? nextRole : 'coauthor'; title.value = ''; prompt.value = EXPERT_ROLES.find(r => r[0] === role.value)[2]; output.value = ''; markClean(); contextDirty = true; history(); refreshContext(); message('Write a brief or your own deliverable.'); }
  function setBusy(value) { busy=value; ['[data-generate]','[data-new]','[data-append]','[data-replace]','[data-reject]'].forEach(s => { q(s).disabled=value; }); role.disabled=value; scene.disabled=value; prompt.disabled=value; title.disabled=value; output.disabled=value; q('[data-save]').disabled=value; q('[data-generate]').textContent=value ? 'Expert is working…' : 'Request expert proposal'; history(); }
  q('[data-new]').onclick = () => { save(false); fresh(); };
  role.onchange = () => { const nextRole=role.value; role.value=activeRole; save(false); fresh(nextRole); };
  scene.onchange = () => { sceneId=scene.value; contextDirty = true; refreshContext(); };
  q('[data-save]').onclick = () => save();
  [title,prompt,output].forEach(field => field.addEventListener('input',()=>save(false,'draft')));
  q('[data-generate]').onclick = async () => {
    if (!prompt.value.trim()) { message('Add instructions for your expert first.'); prompt.focus(); return; }
    save(false, null, true); const previousId=selectedId, project=store.state, projectId=getProjectId(), token=++generation;
    const requestedRole=role.value, requestedPrompt=prompt.value, requestedTitle=title.value || `${role.selectedOptions[0].textContent} proposal`;
    const requestContext=context(); contextDirty=true; refreshContext(true, requestContext); setBusy(true); message('Requesting a proposal using the context shown above…');
    try {
      const result=await api('/api/experts',{method:'POST',body:{role:requestedRole,prompt:requestedPrompt,context:requestContext}});
      if(token!==generation || project!==store.state || projectId!==getProjectId()) return;
      if(typeof result.content!=='string' || !result.content.trim()) throw new Error('The expert returned no proposal. Your existing draft is preserved.');
      selectedId=store.createExpert({role:requestedRole,title:requestedTitle,prompt:requestedPrompt,content:result.content,status:'proposal'}).id;
      output.value=result.content; markClean(); history(); message(`${result.truncated ? 'Partial proposal received — generation reached an output limit. This may end mid-sentence and is not a finished scene or chapter.' : 'Proposal received.'}${result.model ? ` (${result.model})` : ''} Your previous brief is preserved. Review and edit before accepting${result.truncated ? ', or request a continuation with the partial text included in your instructions' : ''}.`);
    } catch(error) { if(token===generation && project===store.state) { selectedId=previousId; message(`Expert request failed: ${error.message}. Your brief is preserved; you can continue writing manually.`); } }
    finally { if(token===generation) setBusy(false); }
  };
  function accept(replace) {
    const target=store.state.scenes.find(s => s.id===sceneId);
    if(!target) { message('Choose the scene that should receive this proposal.'); scene.focus(); return; }
    if(!output.value.trim()) { message('There is no proposal text to accept.'); return; }
    if(replace && !window.confirm(`Replace the text of “${target.title}” with the full proposal? A revision snapshot will preserve its current text.`)) return;
    store.snapshotScene(target.id, `Before expert ${replace ? 'replacement' : 'append'}`);
    const contentHTML=(replace ? '' : target.contentHTML)+proposalHTML(output.value);
    store.updateScene(target.id,{contentHTML,wordCount:countWords(plain(contentHTML)),status:'draft'});
    save(false,'accepted'); message(`Accepted into “${target.title}”. The previous scene is preserved in revision history.`);
  }
  q('[data-append]').onclick=()=>accept(false); q('[data-replace]').onclick=()=>accept(true);
  q('[data-reject]').onclick=()=>{save(false,'rejected'); message('Proposal marked rejected. The manuscript has not changed.');};
  window.addEventListener('inkfortress:expert',event=>{ if(busy) { message('Wait for the current expert request to finish before opening another brief.'); return; } save(false); fresh(event.detail?.role || 'coauthor'); sceneId=event.detail?.sceneId || ''; contextDirty=true; scenes(); refreshContext(); if(event.detail?.prompt) { prompt.value=event.detail.prompt; markClean(); } });
  store.on('project',()=>{generation++; setBusy(false); sceneId=''; fresh(); scenes();});
  ['scenes','chapters','entities','beats','meta'].forEach(topic=>store.on(topic,()=>{ contextDirty=true; if(topic==='scenes') scenesDirty=true; }));
  q('.expert-context').addEventListener('toggle',()=>{ if(q('.expert-context').open) { if(scenesDirty) scenes(); refreshContext(); } });
  onModuleChange(name=>{ if(name==='experts') { if(scenesDirty) scenes(); if(historyDirty) history(); refreshContext(); } });
  store.on('experts',history);
  fresh(); scenes();
  api('/api/integrations').then(result=>{ const enabled=(typeof result.ai === 'boolean' ? result.ai : undefined) ?? result.aiConfigured ?? result.ai?.enabled ?? result.ai?.configured ?? result.coauthor?.enabled ?? result.coauthor?.configured ?? result.aiEnabled ?? false; q('[data-integration]').textContent=enabled ? 'Expert provider is configured. Requests send the displayed context to the configured AI provider.' : 'Expert generation is not configured on this server. You can write and save briefs and deliverables manually.'; }).catch(()=>{q('[data-integration]').textContent='Could not check the expert connection. Manual briefs and deliverables remain available.';});
}
