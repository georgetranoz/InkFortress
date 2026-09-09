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
          <button class="ghost-btn" id="edit-add-scene">+ Scene</button><button class="ghost-btn" id="edit-add-chapter">+ Chapter</button>
        </div>
        <p class="binder-help">Chapter order below is the publication order. Unassigned scenes follow the chapters.</p><div class="scene-list" id="edit-scene-list"></div>
      </div>
      <div class="edit-detail" id="edit-detail"></div>
    </div>`;

  const listEl = rootEl.querySelector('#edit-scene-list');
  const detailEl = rootEl.querySelector('#edit-detail');

  const sceneIndex = (id) => store.state.scenes.findIndex((s) => s.id === id);
  const selected = () => store.state.scenes.find((s) => s.id === selectedId);

  let listDirty = false;

  // ── Structure list (drag to reorder) ─────────────────────
  const renderList = () => {
    // Store notifications can arrive on every keystroke or from another control.
    // Keep the live binder input mounted until its author leaves the field.
    if (listEl.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') { listDirty = true; return; }
    listDirty = false;
    listEl.innerHTML = '';
    const chapters = store.state.chapters || [];
    const groups = [...chapters.map(chapter => ({ chapter, scenes: store.state.scenes.filter(scene => scene.chapterId === chapter.id) })), { chapter: null, scenes: store.state.scenes.filter(scene => !chapters.some(chapter => chapter.id === scene.chapterId)) }];
    groups.forEach(({ chapter, scenes }, chapterIndex) => {
      if (!chapter && !scenes.length && chapters.length) return;
      const group = document.createElement('section'); group.className = 'chapter-binder-group';
      const heading = document.createElement('div'); heading.className = 'chapter-binder-heading';
      if (chapter) {
        const title = document.createElement('input'); title.className = 'chapter-binder-title'; title.value = chapter.title; title.setAttribute('aria-label', 'Rename chapter');
        title.addEventListener('input', () => store.updateChapter(chapter.id, { title: title.value || 'Untitled chapter' })); heading.append(title);
        [-1, 1].forEach(offset => {
          const button = document.createElement('button'); button.className = 'ghost-btn'; button.textContent = offset < 0 ? '↑' : '↓';
          button.setAttribute('aria-label', offset < 0 ? 'Move chapter earlier' : 'Move chapter later'); button.disabled = chapterIndex + offset < 0 || chapterIndex + offset >= chapters.length;
          button.addEventListener('click', () => { store.commit('chapters', state => { const from = state.chapters.findIndex(ch => ch.id === chapter.id); const to = from + offset; state.chapters.splice(to, 0, state.chapters.splice(from, 1)[0]); }); listEl.querySelector(`[data-chapter-id="${chapter.id}"] input`)?.focus(); }); heading.append(button);
        });
        const reassign = document.createElement('select'); reassign.setAttribute('aria-label', 'Move scenes when deleting chapter'); reassign.append(new Option('Keep scenes unassigned', ''));
        chapters.filter(ch => ch.id !== chapter.id).forEach(ch => reassign.append(new Option(`Move scenes to ${ch.title}`, ch.id))); heading.append(reassign);
        const remove = document.createElement('button'); remove.className = 'danger-btn'; remove.textContent = 'Delete chapter';
        remove.addEventListener('click', () => { if (window.confirm(`Delete chapter “${chapter.title}”? Its scenes will be kept and reassigned as selected.`)) store.deleteChapter(chapter.id, reassign.value || null); }); heading.append(remove);
        group.dataset.chapterId = chapter.id;
      } else { const title = document.createElement('h4'); title.textContent = 'Unassigned scenes'; heading.append(title); }
      group.append(heading); listEl.append(group);
      if (!scenes.length) { const empty = document.createElement('p'); empty.className = 'binder-help'; empty.textContent = 'No scenes yet. Create a scene, then assign it to this chapter.'; group.append(empty); }
      scenes.forEach((scene) => {
      const item = document.createElement('div');
      item.className = `scene-item${scene.id === selectedId ? ' active' : ''}`;
      item.draggable = true;
      item.dataset.sceneId = scene.id;
      const openNotes = scene.notes.filter((n) => !n.resolved).length;
      item.innerHTML = `
        <button type="button" class="scene-item-title scene-select-button" aria-pressed="${scene.id === selectedId}"></button>
        <div class="scene-item-meta">
          <span class="status-pill" data-status="${scene.status}">${scene.status}</span>
          <span>${(scene.wordCount || 0).toLocaleString()} w</span>
          ${openNotes ? `<span class="note-badge">✎ ${openNotes} note${openNotes === 1 ? '' : 's'}</span>` : ''}
        </div>`;
      const chapter = (store.state.chapters || []).find(c => c.id === scene.chapterId);
      item.querySelector('.scene-item-title').textContent = `${chapter ? chapter.title + ' · ' : ''}${scene.title}`;
      [-1, 1].forEach(offset => {
        const button = document.createElement('button'); button.className = 'ghost-btn'; button.textContent = offset < 0 ? '↑' : '↓';
        button.setAttribute('aria-label', offset < 0 ? 'Move scene earlier' : 'Move scene later');
        button.addEventListener('click', event => { event.stopPropagation(); const laneIndex = scenes.findIndex(sc => sc.id === scene.id); const target = scenes[laneIndex + offset]; if (target) { store.moveScene(sceneIndex(scene.id), sceneIndex(target.id)); listEl.querySelector(`[data-scene-id="${scene.id}"] .scene-select-button`)?.focus(); } }); item.append(button);
      });
      const selectScene = () => { selectedId = scene.id; renderList(); renderDetail(); listEl.querySelector(`[data-scene-id="${scene.id}"] .scene-select-button`)?.focus(); };
      item.querySelector('.scene-select-button').addEventListener('click', selectScene);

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
        store.updateScene(dragSceneId, { chapterId: scene.chapterId || null });
        const from = sceneIndex(dragSceneId);
        let to = sceneIndex(scene.id);
        if (from < to) to -= 1; // account for removal shift
        store.moveScene(from, to);
      });

      group.appendChild(item);
      });
    });
  };

  listEl.addEventListener('focusout', event => {
    // Preserve a clicked binder button until its click handler has run.
    if (listEl.contains(event.relatedTarget)) return;
    requestAnimationFrame(() => { if (listDirty) renderList(); });
  });
  listEl.addEventListener('click', () => {
    requestAnimationFrame(() => { if (listDirty) renderList(); });
  });

  rootEl.querySelector('#edit-add-scene').addEventListener('click', () => {
    const scene = store.createScene({ title: `Scene ${store.state.scenes.length + 1}` });
    selectedId = scene.id;
    renderList(); renderDetail();
  });

  rootEl.querySelector('#edit-add-chapter').addEventListener('click', () => {
    const chapter = store.createChapter(`Chapter ${(store.state.chapters || []).length + 1}`);
    if (selected()) store.updateScene(selectedId, { chapterId: chapter.id });
    renderList(); renderDetail();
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
        <select class="status-select" id="edit-chapter" aria-label="Scene chapter"></select><input id="edit-chapter-title" aria-label="Chapter title" placeholder="Chapter title" /><button class="ghost-btn" id="edit-open-draft">Open draft</button><button class="danger-btn" id="edit-delete-scene">Delete scene</button><select class="status-select" id="edit-status" aria-label="Scene status">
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

    const chapterSelect = detailEl.querySelector('#edit-chapter');
    chapterSelect.append(new Option('Unassigned chapter', ''));
    (store.state.chapters || []).forEach(chapter => chapterSelect.append(new Option(chapter.title, chapter.id)));
    chapterSelect.value = scene.chapterId || '';
    chapterSelect.addEventListener('change', () => { store.updateScene(scene.id, { chapterId: chapterSelect.value || null }); renderDetail(); });
    const chapterTitle = detailEl.querySelector('#edit-chapter-title');
    const chapter = (store.state.chapters || []).find(ch => ch.id === scene.chapterId);
    chapterTitle.value = chapter?.title || ''; chapterTitle.hidden = !chapter;
    chapterTitle.addEventListener('input', () => { if (chapter) store.updateChapter(chapter.id, { title: chapterTitle.value || 'Untitled chapter' }); });
    detailEl.querySelector('#edit-open-draft').addEventListener('click', () => window.dispatchEvent(new CustomEvent('inkfortress:open-scene', { detail: { id: scene.id } })));
    detailEl.querySelector('#edit-delete-scene').addEventListener('click', () => {
      if (!window.confirm(`Delete scene “${scene.title}” and remove its storyboard links?`)) return;
      store.snapshotScene(scene.id, 'Before deleting scene'); store.deleteScene(scene.id);
      selectedId = store.state.scenes[0]?.id || null; renderList(); renderDetail();
    });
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
  store.on('chapters', onDataChange);
  onModuleChange((name) => {
    if (name === 'edit' && dirty) { dirty = false; refresh(); }
  });

  renderList();
  renderDetail();
}
