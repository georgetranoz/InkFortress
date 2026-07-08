/**
 * EDIT — structure & revision suite.
 *
 *  - Left pane: draggable scene/chapter list. Dropping reorders the
 *    manuscript instantly (same scenes array the Write module reads).
 *  - Right pane: read-through preview of the selected scene plus a
 *    revision mode for developmental notes (add / resolve inline).
 */
import { store } from '../state/store.js';
import { onModuleChange } from '../shell/shell.js';

export function initEditModule(rootEl) {
  let selectedId = store.state.scenes[0]?.id ?? null;
  let revisionMode = true;
  let dragSceneId = null;

  rootEl.innerHTML = `
    <div class="edit-layout">
      <div class="edit-structure">
        <div class="edit-structure-head">
          <h3>Structure</h3>
          <button class="ghost-btn" id="edit-add-scene">+ Scene</button>
        </div>
        <div class="scene-list" id="edit-scene-list"></div>
      </div>
      <div class="edit-detail" id="edit-detail"></div>
    </div>`;

  const listEl = rootEl.querySelector('#edit-scene-list');
  const detailEl = rootEl.querySelector('#edit-detail');

  const sceneIndex = (id) => store.state.scenes.findIndex((s) => s.id === id);
  const selected = () => store.state.scenes.find((s) => s.id === selectedId);

  // ── Structure list (drag to reorder) ─────────────────────
  const renderList = () => {
    listEl.innerHTML = '';
    store.state.scenes.forEach((scene) => {
      const item = document.createElement('div');
      item.className = `scene-item${scene.id === selectedId ? ' active' : ''}`;
      item.draggable = true;
      item.dataset.sceneId = scene.id;
      const openNotes = scene.notes.filter((n) => !n.resolved).length;
      item.innerHTML = `
        <div class="scene-item-title"></div>
        <div class="scene-item-meta">
          <span class="status-pill" data-status="${scene.status}">${scene.status}</span>
          <span>${(scene.wordCount || 0).toLocaleString()} w</span>
          ${openNotes ? `<span class="note-badge">✎ ${openNotes} note${openNotes === 1 ? '' : 's'}</span>` : ''}
        </div>`;
      item.querySelector('.scene-item-title').textContent = scene.title;
      item.addEventListener('click', () => { selectedId = scene.id; renderList(); renderDetail(); });

      item.addEventListener('dragstart', (e) => {
        dragSceneId = scene.id;
        item.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', scene.id);
      });
      item.addEventListener('dragend', () => {
        dragSceneId = null;
        listEl.querySelectorAll('.dragging, .drop-before')
          .forEach((el) => el.classList.remove('dragging', 'drop-before'));
      });
      item.addEventListener('dragover', (e) => {
        if (!dragSceneId || dragSceneId === scene.id) return;
        e.preventDefault();
        item.classList.add('drop-before');
      });
      item.addEventListener('dragleave', () => item.classList.remove('drop-before'));
      item.addEventListener('drop', (e) => {
        e.preventDefault();
        if (!dragSceneId || dragSceneId === scene.id) return;
        const from = sceneIndex(dragSceneId);
        let to = sceneIndex(scene.id);
        if (from < to) to -= 1; // account for removal shift
        store.moveScene(from, to);
      });

      listEl.appendChild(item);
    });
  };

  rootEl.querySelector('#edit-add-scene').addEventListener('click', () => {
    const scene = store.createScene({ title: `Chapter ${store.state.scenes.length + 1}` });
    selectedId = scene.id;
  });

  // ── Detail: preview + revision notes ─────────────────────
  const renderDetail = () => {
    const scene = selected();
    if (!scene) {
      detailEl.innerHTML = '<div class="plan-empty">Select a scene to review it.</div>';
      return;
    }
    detailEl.innerHTML = `
      <div class="edit-detail-head">
        <input class="edit-scene-title" id="edit-title" aria-label="Scene title" />
        <select class="status-select" id="edit-status" aria-label="Scene status">
          <option value="draft">Draft</option>
          <option value="revised">Revised</option>
          <option value="final">Final</option>
        </select>
        <button class="ghost-btn ${revisionMode ? 'active' : ''}" id="revision-toggle">Revision mode</button>
      </div>
      <div class="edit-preview" id="edit-preview"></div>
      <div class="revision-panel" id="revision-panel" ${revisionMode ? '' : 'hidden'}>
        <div class="revision-head"><h4>Developmental notes</h4></div>
        <div class="note-list" id="note-list"></div>
        <div class="note-add-row">
          <input class="note-add-input" id="note-input" placeholder="Add a developmental note… (Enter)" />
          <button class="primary-btn" id="note-add">Add</button>
        </div>
      </div>`;

    const titleEl = detailEl.querySelector('#edit-title');
    titleEl.value = scene.title;
    titleEl.addEventListener('input', () => store.updateScene(scene.id, { title: titleEl.value }));

    const statusEl = detailEl.querySelector('#edit-status');
    statusEl.value = scene.status;
    statusEl.addEventListener('change', () => store.updateScene(scene.id, { status: statusEl.value }));

    detailEl.querySelector('#revision-toggle').addEventListener('click', () => {
      revisionMode = !revisionMode;
      renderDetail();
    });

    const preview = detailEl.querySelector('#edit-preview');
    if (scene.contentHTML?.trim()) {
      preview.innerHTML = scene.contentHTML;
      // Re-label chips with current entity names; strip interactivity.
      preview.querySelectorAll('.iref').forEach((chip) => {
        const entity = store.state.entities[chip.dataset.eid];
        if (entity) chip.textContent = entity.name;
        chip.contentEditable = 'false';
      });
    } else {
      preview.innerHTML = '<span class="edit-preview-empty">Nothing drafted yet — switch to Write to begin this scene.</span>';
    }

    const renderNotes = () => {
      const notesEl = detailEl.querySelector('#note-list');
      notesEl.innerHTML = '';
      if (!scene.notes.length) {
        notesEl.innerHTML = '<div class="plan-empty" style="padding:14px">No notes on this scene.</div>';
        return;
      }
      scene.notes.forEach((note) => {
        const row = document.createElement('div');
        row.className = `note-item${note.resolved ? ' resolved' : ''}`;
        row.innerHTML = `
          <span class="note-text"></span>
          <button class="note-resolve">${note.resolved ? 'Reopen' : 'Resolve'}</button>`;
        row.querySelector('.note-text').textContent = note.text;
        row.querySelector('.note-resolve').addEventListener('click', () => {
          store.toggleSceneNote(scene.id, note.id);
        });
        notesEl.appendChild(row);
      });
    };
    renderNotes();

    const noteInput = detailEl.querySelector('#note-input');
    const addNote = () => {
      const text = noteInput.value.trim();
      if (!text) return;
      store.addSceneNote(scene.id, text);
      renderDetail(); // subscriber skips re-render while an input is focused
      detailEl.querySelector('#note-input')?.focus();
    };
    detailEl.querySelector('#note-add').addEventListener('click', addNote);
    noteInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') addNote(); });
  };

  // Re-render on any scene change — unless the module is hidden (defer
  // until shown: no wasted work per manuscript keystroke) or the user is
  // typing in one of our own fields (their input already reflects the store).
  let dirty = false;
  const refresh = () => {
    if (!selected()) selectedId = store.state.scenes[0]?.id ?? null;
    renderList();
    renderDetail();
  };
  const onDataChange = () => {
    if (rootEl.hidden) { dirty = true; return; }
    const typingHere = rootEl.contains(document.activeElement)
      && /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
    if (!selected()) selectedId = store.state.scenes[0]?.id ?? null;
    renderList();
    if (!typingHere) renderDetail();
  };
  store.on('scenes', onDataChange);
  store.on('entities', onDataChange);
  onModuleChange((name) => {
    if (name === 'edit' && dirty) { dirty = false; refresh(); }
  });

  renderList();
  renderDetail();
}
