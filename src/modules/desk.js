import { store } from '../state/store.js';
import { switchModule, onModuleChange } from '../shell/shell.js';
import { escapeHTML } from '../lib/ui.js';

export function initDeskModule(root) {
  root.innerHTML = `<div class="workspace-page">
    <div class="page-heading"><div><p class="eyebrow">YOUR BOOK, FROM FIRST IDEA TO READERS</p><h1>Book desk</h1></div><button class="primary-btn" id="desk-next">Continue writing</button></div>
    <div class="journey-strip" id="journey-strip"></div>
    <div class="desk-grid"><section class="panel"><h2>The creative brief</h2><p class="muted">Keep the promise of your book in view. These details travel with your expert briefs.</p>
      <div class="form-grid">
        <label class="field full">Premise<textarea id="brief-premise" rows="4" placeholder="Who wants what, what stands in their way, and why does it matter?"></textarea></label>
        <label class="field">Author / pen name<input id="brief-author" autocomplete="name" /></label>
        <label class="field">Genre<input id="brief-genre" placeholder="e.g. Supernatural thriller" /></label>
        <label class="field full">Intended readers<input id="brief-audience" placeholder="Who is this book for?" /></label>
        <label class="field">Daily word goal<input id="brief-dailyGoal" type="number" min="1" max="100000" /></label>
        <label class="field">Book language<input id="brief-language" placeholder="en-AU" /></label>
        <label class="field full">Synopsis / working outline<textarea id="brief-synopsis" rows="7" placeholder="Describe the story as you understand it today. It can change as you write."></textarea></label>
      </div></section>
      <div class="desk-aside"><section class="panel"><h2>On your desk</h2><div id="desk-status"></div></section><section class="panel"><h2>Keep the story connected</h2><p>Build a character in Plan, attach them to a beat in Plot, and use <kbd>@</kbd> to bring them into Write. Their details remain one click away.</p><div class="action-row"><button class="ghost-btn" data-go="plan">Open Story Bible</button><button class="ghost-btn" data-go="plot">Open storyboard</button></div></section><section class="panel"><h2>Your work stays yours</h2><p class="muted">Expert suggestions are proposals. Review them before changing your manuscript. Save a project backup from Books at any time.</p><button class="ghost-btn" data-go="experts">Prepare an expert brief</button></section></div>
    </div></div>`;
  for (const key of ['premise','author','genre','audience','dailyGoal','language','synopsis']) {
    const input = root.querySelector(`#brief-${key}`);
    input.addEventListener('input', () => {
      const value = key === 'dailyGoal' ? Math.max(1, Math.min(100000, Number(input.value) || 1)) : input.value;
      store.updateMeta({ [key]: value });
    });
  }
  root.querySelectorAll('[data-go]').forEach(button => button.addEventListener('click', () => switchModule(button.dataset.go)));
  root.querySelector('#desk-next').addEventListener('click', () => switchModule(store.state.scenes.length ? 'write' : 'plot'));
  function render() {
    const s = store.state;
    for (const key of ['premise','author','genre','audience','dailyGoal','language','synopsis']) {
      const input = root.querySelector(`#brief-${key}`);
      if (document.activeElement !== input) input.value = s.meta[key] ?? (key === 'language' ? 'en-AU' : '');
    }
    const notes = s.scenes.flatMap(sc => sc.notes || []).filter(n => !n.resolved).length;
    const words = store.manuscriptWordCount();
    const steps = [
      ['desk','Conceive', s.meta.premise ? 'Premise saved' : 'Capture the idea'],
      ['plan','Plan',`${Object.keys(s.entities).length} wiki entries`],
      ['plot','Plot',`${Object.keys(s.beats).length} story beats`],
      ['write','Write',`${words.toLocaleString()} words`],
      ['edit','Edit',`${notes} open notes`],
      ['publish','Publish','Prepare your files'],
      ['launch','Launch',`${(s.launchTasks || []).filter(t=>t.status !== 'done').length} tasks`],
      ['sell','Sell','Book and orders'],
    ];
    const strip = root.querySelector('#journey-strip');
    strip.innerHTML = steps.map(([id,label,detail],i) => `<button class="journey-step" data-step="${id}"><span class="step-number">${String(i+1).padStart(2,'0')}</span><strong>${label}</strong><span>${escapeHTML(detail)}</span></button>`).join('');
    strip.querySelectorAll('button').forEach(b=>b.addEventListener('click',()=>switchModule(b.dataset.step)));
    root.querySelector('#desk-status').innerHTML = `<dl class="metric-list"><div><dt>Chapters</dt><dd>${(s.chapters || []).length}</dd></div><div><dt>Scenes</dt><dd>${s.scenes.length}</dd></div><div><dt>Final scenes</dt><dd>${s.scenes.filter(sc=>sc.status==='final').length}</dd></div><div><dt>Expert documents</dt><dd>${(s.experts || []).length}</dd></div></dl><p class="muted">${notes ? `${notes} revision note${notes===1?'':'s'} still open.` : 'No open revision notes.'}</p>`;
  }
  ['meta','entities','scenes','chapters','beats','experts','launchTasks','launch'].forEach(t=>store.on(t,()=>{if(!root.hidden)render();}));
  onModuleChange(name=>{if(name==='desk')render();}); render();
}
