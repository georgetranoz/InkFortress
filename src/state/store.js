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

export const today = () => new Date().toISOString().slice(0, 10);

function blankProject() {
  return {
    meta: {
      title: 'Untitled Project',
      dailyGoal: 1000,
      wordsToday: 0,
      wordsTodayDate: today(),
    },
    // Story Bible: globally referenceable objects
    entities: {},          // id -> { id, kind, name, summary, bio, traits[], color }
    acts: [],              // [{ id, title }]
    beats: {},             // id -> { id, actId, order, title, summary, entityIds[], sceneId }
    scenes: [],            // ordered  [{ id, title, status, contentHTML, wordCount, notes[] }]
  };
}

class Store {
  constructor() {
    this.state = this.load() ?? blankProject();
    this.listeners = new Map(); // topic -> Set<fn>
    this.saveTimer = null;
    this.onSaveState = null;    // hook for the shell save indicator
    this.rollDailyCounter();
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
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  scheduleSave() {
    this.onSaveState?.('dirty');
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
        this.onSaveState?.('saved');
      } catch {
        this.onSaveState?.('error');
      }
    }, SAVE_DEBOUNCE_MS);
  }

  rollDailyCounter() {
    if (this.state.meta.wordsTodayDate !== today()) {
      this.state.meta.wordsTodayDate = today();
      this.state.meta.wordsToday = 0;
    }
  }

  // ── entities (Story Bible) ─────────────────────────────────────
  createEntity({ kind = 'character', name = 'New character', summary = '', bio = '' } = {}) {
    const id = uid('ent');
    const palette = { character: '#c9a227', location: '#4f9d8d', artifact: '#a4689f' };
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
    this.commit('entities', (s) => { Object.assign(s.entities[id], patch); }, { id, action: 'update' });
  }

  deleteEntity(id) {
    this.commit(['entities', 'beats'], (s) => {
      delete s.entities[id];
      Object.values(s.beats).forEach((b) => {
        b.entityIds = b.entityIds.filter((e) => e !== id);
      });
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
    this.commit('beats', (s) => { Object.assign(s.beats[id], patch); });
  }

  deleteBeat(id) {
    this.commit('beats', (s) => { delete s.beats[id]; });
  }

  /** Move a beat into an act at a position; renumbers both lanes. */
  moveBeat(beatId, actId, index) {
    this.commit('beats', (s) => {
      const beat = s.beats[beatId];
      const lane = Object.values(s.beats)
        .filter((b) => b.actId === actId && b.id !== beatId)
        .sort((a, b) => a.order - b.order);
      beat.actId = actId;
      lane.splice(Math.max(0, Math.min(index, lane.length)), 0, beat);
      lane.forEach((b, i) => { b.order = i; });
    });
  }

  beatsForAct(actId) {
    return Object.values(this.state.beats)
      .filter((b) => b.actId === actId)
      .sort((a, b) => a.order - b.order);
  }

  // ── scenes (Manuscript) ────────────────────────────────────────
  createScene({ title = 'New scene', contentHTML = '' } = {}) {
    const scene = {
      id: uid('scn'), title, status: 'draft',
      contentHTML, wordCount: 0, notes: [],
    };
    this.commit('scenes', (s) => { s.scenes.push(scene); }, { id: scene.id, action: 'create' });
    return scene;
  }

  updateScene(id, patch, { silent = false } = {}) {
    const fn = (s) => {
      const scene = s.scenes.find((sc) => sc.id === id);
      if (scene) Object.assign(scene, patch);
    };
    if (silent) { fn(this.state); this.scheduleSave(); }
    else this.commit('scenes', fn, { id, action: 'update' });
  }

  moveScene(fromIndex, toIndex) {
    this.commit('scenes', (s) => {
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
