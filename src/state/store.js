/**
 * InkFortress central store — the single source of truth shared by every module.
 *
 * Design rules (see author_wow_experience_log.md):
 *  - Every entity, beat, and scene is a globally referenceable object keyed by id.
 *  - Mutations go through commit(topics, fn); subscribers of those topics re-render.
 *  - Persistence is debounced to localStorage; the UI never blocks on a save.
 */

const STORAGE_KEY = 'inkfortress.project.v1';
const SAVE_DEBOUNCE_MS = 400;

export const uid = (prefix = 'id') =>
  `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

export const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

export function blankProject(title = 'Untitled Project') {
  return {
    schemaVersion: 2,
    meta: { title, premise: '', genre: '', audience: '', author: '', language: 'en-AU', synopsis: '', dailyGoal: 1000, wordsToday: 0, wordsTodayDate: today() },
    entities: {}, acts: [], beats: {}, chapters: [], scenes: [], snapshots: [], experts: [], launchTasks: [],
    publication: { subtitle: '', description: '', author: '', language: 'en-AU', rights: '', isbn: '', launchDate: '' },
    commerce: { title: '', editionSavedAt: '', slug: '', price: 0, currency: 'AUD', description: '', status: 'draft' },
  };
}

/** Imported markup is rebuilt from a small prose allowlist. No executable attributes survive. */
export function sanitiseHTML(html) {
  if (typeof html !== 'string') throw new Error('Manuscript content must be text.');
  if (typeof document === 'undefined') {
    // Non-browser consumers get safe plain text; browser imports preserve supported prose.
    return escapeText(htmlText(html));
  }
  const source = document.createElement('template'); source.innerHTML = html;
  const target = document.createElement('div');
  const allowed = new Set(['P', 'BR', 'DIV', 'STRONG', 'B', 'EM', 'I', 'U', 'S', 'H1', 'H2', 'H3', 'H4', 'BLOCKQUOTE', 'UL', 'OL', 'LI', 'HR', 'SPAN']);
  const blocked = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG', 'MATH', 'FORM', 'INPUT', 'TEMPLATE']);
  function copy(node, parent) {
    if (node.nodeType === 3) { parent.appendChild(document.createTextNode(node.textContent)); return; }
    if (node.nodeType !== 1 || blocked.has(node.tagName)) return;
    let dest = parent;
    if (allowed.has(node.tagName)) {
      dest = document.createElement(node.tagName.toLowerCase());
      if (node.tagName === 'SPAN' && node.classList.contains('iref') && /^[a-zA-Z0-9_-]+$/.test(node.getAttribute('data-eid') || '')) {
        dest.className = 'iref'; dest.setAttribute('data-eid', node.getAttribute('data-eid')); dest.setAttribute('contenteditable', 'false');
      }
      parent.appendChild(dest);
    }
    for (const child of node.childNodes) copy(child, dest);
  }
  for (const node of source.content.childNodes) copy(node, target);
  return target.innerHTML;
}

export function htmlText(html) {
  // Mark block boundaries before textContent, which otherwise concatenates paragraphs.
  const separated = String(html).replace(/<\/?(?:p|div|h[1-6]|li|ul|ol|blockquote|br|hr)\b[^>]*>/gi, ' ');
  if (typeof document !== 'undefined') {
    const template = document.createElement('template'); template.innerHTML = separated;
    return template.content.textContent || '';
  }
  return separated.replace(/<[^>]*>/g, '').replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (match, entity) => {
    const known={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
    if (entity[0] !== '#') return known[entity.toLowerCase()] || match;
    const value=entity[1].toLowerCase()==='x'?parseInt(entity.slice(2),16):parseInt(entity.slice(1),10);
    return value > 0 && value <= 0x10ffff ? String.fromCodePoint(value) : '\uFFFD';
  });
}
const escapeText = value => String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
function referenceHTML(html, entityId, name, remove = false) {
  if (typeof document !== 'undefined') {
    const template=document.createElement('template'); template.innerHTML=html;
    template.content.querySelectorAll('span.iref').forEach(chip => {
      if (chip.getAttribute('data-eid') !== entityId) return;
      if (remove) chip.replaceWith(document.createTextNode(name)); else chip.textContent=name;
    });
    return template.innerHTML;
  }
  return html.replace(/<span\b([^>]*)>([\s\S]*?)<\/span>/gi, (whole, attrs) => {
    const eid=attrs.match(/\bdata-eid=["']([^"']*)["']/i)?.[1];
    const classes=attrs.match(/\bclass=["']([^"']*)["']/i)?.[1]?.split(/\s+/) || [];
    if (eid !== entityId || !classes.includes('iref')) return whole;
    return remove ? escapeText(name) : `<span class="iref" data-eid="${entityId}" contenteditable="false">${escapeText(name)}</span>`;
  });
}

function currentReferences(html, entities) {
  if (typeof document === 'undefined') return html;
  const template=document.createElement('template'); template.innerHTML=html;
  template.content.querySelectorAll('span.iref').forEach(chip => {
    const entity=entities[chip.getAttribute('data-eid')];
    if (entity) chip.textContent=entity.name;
    else chip.replaceWith(document.createTextNode(chip.textContent));
  });
  return template.innerHTML;
}

const object = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const text = (v, fallback = '') => typeof v === 'string' ? v : fallback;
const number = (v, fallback = 0) => Number.isFinite(v) ? Math.max(0, v) : fallback;
const safeId = (id) => typeof id === 'string' && /^[a-zA-Z0-9_-]+$/.test(id) && !['__proto__', 'constructor', 'prototype'].includes(id);
export function normaliseProject(input) {
  const raw = typeof input === 'string' ? JSON.parse(input) : input;
  if (!object(raw) || !object(raw.meta) || !object(raw.entities) || !object(raw.beats) || !Array.isArray(raw.acts) || !Array.isArray(raw.scenes)) throw new Error('Invalid InkFortress project: expected metadata, bible, acts, beats and scenes.');
  if (raw.schemaVersion && raw.schemaVersion > 2) throw new Error('This project uses a newer unsupported format.');
  const result = blankProject();
  for (const key of Object.keys(result.meta)) result.meta[key] = typeof result.meta[key] === 'number' ? number(raw.meta[key], result.meta[key]) : text(raw.meta[key], result.meta[key]);
  const ids = new Set();
  function id(v) { if (!safeId(v) || ids.has(v)) throw new Error('Project contains invalid or duplicate identifiers.'); ids.add(v); return v; }
  function rows(name) { if (raw[name] !== undefined && !Array.isArray(raw[name])) throw new Error(`Invalid ${name} collection.`); return raw[name] || []; }
  for (const [key, e] of Object.entries(raw.entities)) {
    if (!object(e) || key !== e.id) throw new Error('Invalid Story Bible entry.');
    const entityId = id(e.id);
    result.entities[entityId] = { id: entityId, kind: ['character','location','artifact','plot','research'].includes(e.kind) ? e.kind : 'research', name: text(e.name, 'Untitled entry'), summary: text(e.summary), bio: text(e.bio), traits: Array.isArray(e.traits) ? e.traits.filter(object).map(t => ({ k: text(t.k), v: text(t.v) })) : [], color: /^#[a-fA-F0-9]{6}$/.test(e.color) ? e.color : '#8a8f98', createdAt: number(e.createdAt, Date.now()) };
  }
  result.acts = raw.acts.map(a => ({ id: id(a.id), title: text(a.title, 'Untitled act') }));
  result.chapters = rows('chapters').map(c => ({ id: id(c.id), title: text(c.title, 'Untitled chapter') }));
  const chapterIds = new Set(result.chapters.map(c => c.id));
  result.scenes = raw.scenes.map(sc => {
    const contentHTML = currentReferences(sanitiseHTML(text(sc.contentHTML)), result.entities);
    return { id: id(sc.id), title: text(sc.title, 'Untitled scene'), chapterId: chapterIds.has(sc.chapterId) ? sc.chapterId : null, status: ['draft','revised','final'].includes(sc.status) ? sc.status : 'draft', contentHTML, wordCount: countWords(htmlText(contentHTML)), notes: Array.isArray(sc.notes) ? sc.notes.map(n => ({ id: id(n.id), text: text(n.text), resolved: n.resolved === true, createdAt: number(n.createdAt) })) : [] };
  });
  const sceneIds = new Set(result.scenes.map(sc => sc.id)); const actIds = new Set(result.acts.map(a => a.id));
  for (const [key,b] of Object.entries(raw.beats)) {
    if (!object(b) || key !== b.id || !actIds.has(b.actId)) throw new Error('A plot beat has no valid act.');
    result.beats[key] = { id: id(b.id), actId: b.actId, order: number(b.order), title: text(b.title), summary: text(b.summary), entityIds: Array.isArray(b.entityIds) ? b.entityIds.filter(e => Object.hasOwn(result.entities,e)) : [], sceneId: sceneIds.has(b.sceneId) ? b.sceneId : null };
  }
  for (const act of result.acts) Object.values(result.beats).filter(b => b.actId === act.id).sort((a,b) => a.order-b.order).forEach((b,i) => { b.order=i; });
  result.snapshots = rows('snapshots').map(s => ({ id: id(s.id), sceneId: text(s.sceneId), title: text(s.title), contentHTML: sanitiseHTML(text(s.contentHTML)), createdAt: number(s.createdAt), status: ['draft','revised','final'].includes(s.status) ? s.status : 'draft' }));
  result.experts = rows('experts').map(e => ({ id: id(e.id), role: text(e.role), title: text(e.title), prompt: text(e.prompt), content: text(e.content), createdAt: number(e.createdAt), status: text(e.status, 'draft') }));
  result.launchTasks = rows('launchTasks').map(t => ({ id: id(t.id), title: text(t.title), dueDate: text(t.dueDate), status: ['todo','doing','done'].includes(t.status) ? t.status : 'todo' }));
  for (const section of ['publication','commerce']) if (object(raw[section])) for (const key of Object.keys(result[section])) result[section][key] = typeof result[section][key] === 'number' ? number(raw[section][key]) : text(raw[section][key], result[section][key]);
  return result;
}

export class Store {
  constructor() {
    this.listeners = new Map(); this.saveTimer = null; this.onSaveState = null;
    this.localPersistence = false; this.persistenceAdapter = null; this.revision = 0; this.savedRevision = 0; this.projectGeneration = 0;
    this.saveQueue = Promise.resolve(); this.recovery = null;
    this.state = blankProject();
    globalThis.addEventListener?.('pagehide', () => {
      if (this.savedRevision === this.revision) return;
      if (this.localPersistence) { try { this.persistLocal(JSON.stringify(this.state)); } catch (error) { this.reportSaveError(error); } }
      void this.flush().catch(() => {});
    });
  }

  on(topic, fn) {
    if (!this.listeners.has(topic)) this.listeners.set(topic, new Set());
    this.listeners.get(topic).add(fn);
    return () => this.listeners.get(topic)?.delete(fn);
  }

  emit(topic, payload) {
    this.listeners.get(topic)?.forEach((fn) => fn(this.state, payload));
  }

  /** Mutate state, notify topic subscribers, schedule a persist. */
  commit(topics, fn, payload) {
    fn(this.state);
    (Array.isArray(topics) ? topics : [topics]).forEach((t) => this.emit(t, payload));
    this.scheduleSave();
  }

  // ── persistence ────────────────────────────────────────────────
  load() {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    try { return normaliseProject(raw); }
    catch (error) {
      this.recovery = { raw, error: error.message };
      const backup = localStorage.getItem(`${STORAGE_KEY}.backup`);
      if (backup) { try { const recovered = normaliseProject(backup); this.recovery.usedBackup = true; return recovered; } catch {} }
      throw new Error('The saved project is damaged. Its original data is preserved; import a valid backup to recover.');
    }
  }

  setLocalPersistence(enabled) { this.localPersistence = Boolean(enabled); }
  setPersistenceAdapter(adapter) { this.persistenceAdapter = adapter || null; }
  reportSaveError(error) { this.lastSaveError = error; this.onSaveState?.('error', error); this.emit('save-error', error); }
  persistLocal(serialised) {
    const previous = localStorage.getItem(STORAGE_KEY);
    if (previous) {
      try { normaliseProject(previous); localStorage.setItem(`${STORAGE_KEY}.backup`, previous); }
      catch (error) {
        if (error.name === 'QuotaExceededError') throw error;
        // Never overwrite the only copy of corrupt data during recovery.
        localStorage.setItem(`${STORAGE_KEY}.recovery.${Date.now()}`, previous);
      }
    }
    localStorage.setItem(STORAGE_KEY, serialised);
  }
  scheduleSave() {
    this.revision += 1; this.onSaveState?.('dirty'); clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => { void this.flush().catch(() => {}); }, SAVE_DEBOUNCE_MS);
  }
  flush() {
    clearTimeout(this.saveTimer); this.saveTimer = null;
    const revision = this.revision; const generation = this.projectGeneration; const state = JSON.parse(JSON.stringify(this.state));
    const adapter = this.persistenceAdapter; const local = this.localPersistence;
    const task = this.saveQueue.catch(() => {}).then(async () => {
      if (!adapter && !local) throw new Error('Choose a project storage mode before saving.');
      if (adapter) await adapter(state);
      if (local) this.persistLocal(JSON.stringify(state));
      if (generation === this.projectGeneration && revision === this.revision) { this.savedRevision = revision; this.lastSaveError = null; this.onSaveState?.('saved'); }
    }).catch(error => { if (generation === this.projectGeneration) this.reportSaveError(error); throw error; });
    this.saveQueue = task; return task;
  }
  replaceProject(raw) {
    const next = normaliseProject(raw);
    clearTimeout(this.saveTimer); this.projectGeneration += 1; this.state = next; this.savedRevision = this.revision; this.rollDailyCounter();
    for (const topic of ['project','entities','beats','chapters','scenes','meta','experts','launch','publication','commerce','snapshots']) this.emit(topic, { action: 'replace' });
    return next;
  }
  newProject(title = 'Untitled Project') { this.replaceProject(blankProject(title)); this.scheduleSave(); return this.state; }
  importProject(raw) { this.replaceProject(raw); this.scheduleSave(); return this.state; }
  exportProject() { return JSON.stringify(this.state, null, 2); }
  updateMeta(patch) { this.commit('meta', s => { Object.assign(s.meta, patch); }); }

  rollDailyCounter() {
    if (this.state.meta.wordsTodayDate !== today()) {
      this.state.meta.wordsTodayDate = today();
      this.state.meta.wordsToday = 0;
    }
  }

  // ── entities (Story Bible) ─────────────────────────────────────
  createEntity({ kind = 'character', name = 'New character', summary = '', bio = '' } = {}) {
    const id = uid('ent');
    kind = ['character','location','artifact','plot','research'].includes(kind) ? kind : 'research';
    name = text(name, 'Untitled entry'); summary = text(summary); bio = text(bio);
    const palette = { character: '#c9a227', location: '#4f9d8d', artifact: '#a4689f', plot: '#618bd4', research: '#b58250' };
    const entity = {
      id, kind, name, summary, bio,
      traits: [],
      color: palette[kind] ?? '#8a8f98',
      createdAt: Date.now(),
    };
    this.commit('entities', (s) => { s.entities[id] = entity; }, { id, action: 'create' });
    return entity;
  }

  updateEntity(id, patch) {
    if (!this.state.entities[id]) return;
    this.commit(['entities','scenes'], s => {
      const entity=s.entities[id];
      for (const key of ['name','summary','bio']) if (Object.hasOwn(patch,key)) entity[key]=text(patch[key],entity[key]);
      if (['character','location','artifact','plot','research'].includes(patch.kind)) entity.kind=patch.kind;
      if (/^#[a-fA-F0-9]{6}$/.test(patch.color)) entity.color=patch.color;
      if (Array.isArray(patch.traits)) entity.traits=patch.traits.filter(object).map(t=>({k:text(t.k),v:text(t.v)}));
      s.scenes.forEach(scene => {
        scene.contentHTML=referenceHTML(scene.contentHTML,id,entity.name);
        scene.wordCount=countWords(htmlText(scene.contentHTML));
      });
    }, { id, action: 'update' });
  }

  deleteEntity(id) {
    const entity=this.state.entities[id]; if (!entity) return;
    this.commit(['entities', 'beats', 'scenes'], (s) => {
      s.scenes.forEach(scene => {
        scene.contentHTML=referenceHTML(scene.contentHTML,id,entity.name,true);
        scene.wordCount=countWords(htmlText(scene.contentHTML));
      });
      delete s.entities[id];
      Object.values(s.beats).forEach((b) => { b.entityIds = b.entityIds.filter((e) => e !== id); });
    }, { id, action: 'delete' });
  }

  searchEntities(query) {
    const q = query.trim().toLowerCase();
    return Object.values(this.state.entities)
      .filter((e) => !q || e.name.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  // ── acts & beats (Plotting board) ──────────────────────────────
  createAct(title = 'New act') {
    const act = { id: uid('act'), title };
    this.commit('beats', (s) => { s.acts.push(act); });
    return act;
  }

  createBeat(actId, { title = 'New beat', summary = '' } = {}) {
    const id = uid('beat');
    const order = Object.values(this.state.beats).filter((b) => b.actId === actId).length;
    const beat = { id, actId, order, title, summary, entityIds: [], sceneId: null };
    this.commit('beats', (s) => { s.beats[id] = beat; });
    return beat;
  }

  updateBeat(id, patch) {
    if (!this.state.beats[id]) return;
    this.commit('beats', s => {
      const beat=s.beats[id];
      for (const key of ['title','summary']) if (typeof patch[key] === 'string') beat[key]=patch[key];
      if (Array.isArray(patch.entityIds)) beat.entityIds=[...new Set(patch.entityIds.filter(e=>Object.hasOwn(s.entities,e)))];
      if (Object.hasOwn(patch,'sceneId')) beat.sceneId=s.scenes.some(sc=>sc.id===patch.sceneId)?patch.sceneId:null;
      if (s.acts.some(a=>a.id===patch.actId)) beat.actId=patch.actId;
      if (Number.isFinite(patch.order)) beat.order=number(patch.order);
    });
  }

  deleteBeat(id) {
    this.commit('beats', (s) => { delete s.beats[id]; });
  }

  /** Move a beat into an act at a position; renumbers both lanes. */
  moveBeat(beatId, actId, index) {
    this.commit('beats', (s) => {
      const beat = s.beats[beatId];
      if (!beat || !s.acts.some(a => a.id === actId)) return;
      const previousActId = beat.actId;
      const lane = Object.values(s.beats)
        .filter((b) => b.actId === actId && b.id !== beatId)
        .sort((a, b) => a.order - b.order);
      beat.actId = actId;
      lane.splice(Math.max(0, Math.min(index, lane.length)), 0, beat);
      lane.forEach((b, i) => { b.order = i; });
      if (previousActId !== actId) Object.values(s.beats).filter(b => b.actId === previousActId).sort((a,b) => a.order-b.order).forEach((b,i) => { b.order=i; });
    });
  }

  moveBeatBefore(id, targetId) {
    const target = this.state.beats[targetId];
    if (!target || id === targetId) return;
    const lane = this.beatsForAct(target.actId).filter(b => b.id !== id);
    this.moveBeat(id, target.actId, lane.findIndex(b => b.id === targetId));
  }

  beatsForAct(actId) {
    return Object.values(this.state.beats)
      .filter((b) => b.actId === actId)
      .sort((a, b) => a.order - b.order);
  }

  // ── scenes (Manuscript) ────────────────────────────────────────
  createScene({ title = 'New scene', contentHTML = '', chapterId = null } = {}) {
    const scene = {
      id: uid('scn'), title, status: 'draft',
      chapterId: this.state.chapters.some(c => c.id === chapterId) ? chapterId : null, contentHTML: sanitiseHTML(contentHTML), wordCount: 0, notes: [],
    };
    scene.wordCount = countWords(htmlText(scene.contentHTML));
    this.commit('scenes', (s) => { s.scenes.push(scene); }, { id: scene.id, action: 'create' });
    return scene;
  }

  updateScene(id, patch, { silent = false } = {}) {
    const fn = (s) => {
      const scene = s.scenes.find((sc) => sc.id === id);
      if (scene) {
        const safePatch = { id };
        if (typeof patch.title === 'string') safePatch.title = patch.title;
        if (['draft','revised','final'].includes(patch.status)) safePatch.status = patch.status;
        if (Object.hasOwn(patch, 'chapterId')) safePatch.chapterId = patch.chapterId;
        if (Object.hasOwn(patch, 'contentHTML')) safePatch.contentHTML = patch.contentHTML;
        if (Object.hasOwn(safePatch, 'contentHTML')) safePatch.contentHTML = sanitiseHTML(safePatch.contentHTML);
        if (Object.hasOwn(safePatch, 'chapterId') && !s.chapters.some(c => c.id === safePatch.chapterId)) safePatch.chapterId = null;
        Object.assign(scene, safePatch);
        scene.wordCount = countWords(htmlText(scene.contentHTML));
      }
    };
    if (silent) { fn(this.state); this.scheduleSave(); }
    else this.commit('scenes', fn, { id, action: 'update' });
  }

  moveScene(fromIndex, toIndex) {
    this.commit('scenes', (s) => {
      if (fromIndex < 0 || fromIndex >= s.scenes.length || toIndex < 0 || toIndex >= s.scenes.length) return;
      const [scene] = s.scenes.splice(fromIndex, 1);
      s.scenes.splice(toIndex, 0, scene);
    }, { action: 'reorder' });
  }

  addSceneNote(sceneId, text) {
    const note = { id: uid('note'), text, resolved: false, createdAt: Date.now() };
    this.commit('scenes', (s) => {
      s.scenes.find((sc) => sc.id === sceneId)?.notes.push(note);
    }, { id: sceneId, action: 'note' });
    return note;
  }

  toggleSceneNote(sceneId, noteId) {
    this.commit('scenes', (s) => {
      const note = s.scenes.find((sc) => sc.id === sceneId)?.notes.find((n) => n.id === noteId);
      if (note) note.resolved = !note.resolved;
    }, { id: sceneId, action: 'note' });
  }

  createChapter(title = 'New chapter') {
    const chapter = { id: uid('ch'), title: typeof title === 'string' ? title : title.title || 'New chapter' };
    this.commit('chapters', s => s.chapters.push(chapter)); return chapter;
  }
  updateChapter(id, patch) { this.commit('chapters', s => { const c = s.chapters.find(c => c.id === id); if (c) c.title = text(patch.title, c.title); }); }
  deleteChapter(id, reassignTo = null) {
    this.commit(['chapters','scenes'], s => {
      const destination = s.chapters.some(c => c.id === reassignTo && c.id !== id) ? reassignTo : null;
      s.chapters = s.chapters.filter(c => c.id !== id);
      s.scenes.forEach(sc => { if (sc.chapterId === id) sc.chapterId = destination; });
    });
  }
  deleteScene(id) {
    this.commit(['scenes','beats'], s => { s.scenes = s.scenes.filter(sc => sc.id !== id); Object.values(s.beats).forEach(b => { if (b.sceneId === id) b.sceneId = null; }); }, { id, action: 'delete' });
  }
  createExpert(data = {}) {
    const expert = { role: '', title: 'Expert brief', prompt: '', content: '', status: 'draft', ...data, id: uid('expert'), createdAt: Date.now() };
    this.commit('experts', s => s.experts.push(expert)); return expert;
  }
  updateExpert(id, patch) { this.commit('experts', s => { const e=s.experts.find(e => e.id === id); if (e) Object.assign(e, patch, {id}); }); }
  createLaunchTask(data = {}) {
    const task = { title: 'New launch task', dueDate: '', status: 'todo', ...(typeof data === 'string' ? {title:data} : data), id: uid('task') };
    this.commit('launch', s => s.launchTasks.push(task)); return task;
  }
  updateLaunchTask(id, patch) { this.commit('launch', s => { const t=s.launchTasks.find(t => t.id === id); if (t) Object.assign(t, patch, {id}); }); }
  deleteLaunchTask(id) { this.commit('launch', s => { s.launchTasks=s.launchTasks.filter(t => t.id !== id); }); }
  snapshotScene(sceneId, title = 'Revision snapshot') {
    const scene=this.state.scenes.find(s => s.id === sceneId); if (!scene) throw new Error('Scene does not exist.');
    const snapshot={ id:uid('snap'), sceneId, title, contentHTML:scene.contentHTML, status:scene.status, createdAt:Date.now() };
    this.commit('snapshots', s => s.snapshots.push(snapshot)); return snapshot;
  }
  restoreSceneSnapshot(sceneIdOrSnapshotId, optionalSnapshotId) {
    const snapshotId = optionalSnapshotId || sceneIdOrSnapshotId;
    const snapshot=this.state.snapshots.find(s => s.id === snapshotId); if (!snapshot) throw new Error('Snapshot does not exist.');
    const scene=this.state.scenes.find(s => s.id === snapshot.sceneId); if (!scene) throw new Error('The original scene no longer exists.');
    this.snapshotScene(scene.id, 'Before restoration');
    this.updateScene(scene.id, { contentHTML:currentReferences(snapshot.contentHTML, this.state.entities), status:snapshot.status, wordCount:countWords(htmlText(snapshot.contentHTML)) });
  }

  manuscriptWordCount() {
    return this.state.scenes.reduce((sum, sc) => sum + (sc.wordCount || 0), 0);
  }

  addWordsToday(delta) {
    this.rollDailyCounter();
    this.commit('meta', (s) => {
      s.meta.wordsToday = Math.max(0, s.meta.wordsToday + delta);
    });
  }
}

export const store = new Store();
export const countWords = (text) => (text.trim().match(/\S+/g) || []).length;
