/**
 * WRITE — the flow-state drafting engine.
 *
 *  - Native contenteditable manuscript (no heavy editor dependency).
 *  - Smart-Referencing: type `@` to summon any Story Bible entity as a
 *    live chip. Chips re-label themselves the instant an entity is
 *    renamed, hover for a tooltip, click to open the Quick-Ref panel.
 *  - Sprint timer + daily word-goal meter live in the toolbar.
 *  - Caret position survives Quick-Ref round-trips and module switches.
 */
import { store, countWords } from '../state/store.js';
import { openQuickRef, setQuickRefFocusRestorer, toast, setFocusMode, switchModule } from '../shell/shell.js';

export function initWriteModule(rootEl) {
  let activeSceneId = store.state.scenes[0]?.id ?? null;
  let savedRange = null;          // caret snapshot for Quick-Ref round-trips
  let mention = null;             // { query, items, selected } while popup open
  let suppressSceneEvent = false; // our own writes shouldn't re-render us

  rootEl.innerHTML = `
    <div class="write-layout">
      <div class="write-toolbar">
        <select class="scene-select" id="scene-select" aria-label="Active scene"></select><button class="primary-btn" id="write-add-scene">+ Scene</button>
        <span class="write-stat" id="scene-words"></span><button class="ghost-btn" id="format-bold" aria-label="Bold selection"><b>B</b></button><button class="ghost-btn" id="format-italic" aria-label="Italic selection"><i>I</i></button><button class="ghost-btn" id="draft-expert">Draft with expert</button><button class="ghost-btn" id="save-version">Save version</button><select id="scene-versions" aria-label="Saved scene versions"></select><button class="ghost-btn" id="restore-version">Restore version</button>
        <div class="goal-meter" title="Daily goal">
          <span class="write-stat" id="goal-label"></span>
          <div class="bar"><i id="goal-bar"></i></div>
        </div>
        <div class="sprint-box">
          <select id="sprint-length" aria-label="Sprint length">
            <option value="5">5 min</option>
            <option value="15" selected>15 min</option>
            <option value="25">25 min</option>
          </select>
          <button class="ghost-btn" id="sprint-btn">Sprint</button>
          <span class="sprint-time" id="sprint-time"></span>
        </div>
      </div>
      <div class="write-scroll" id="write-scroll">
        <div id="write-empty" class="authoring-empty" hidden><h2>Your first page starts here</h2><p>Create a scene to begin writing. You can organise scenes into chapters in Edit.</p><button class="primary-btn" id="write-first-scene">Create first scene</button></div><div class="scene-heading" id="scene-heading"></div>
        <div class="manuscript" id="manuscript" contenteditable="true" spellcheck="true"
             data-placeholder="Begin. The fortress holds everything else."
             aria-label="Manuscript editor"></div>
      </div>
    </div>`;

  const editor = rootEl.querySelector('#manuscript');
  const sceneSelect = rootEl.querySelector('#scene-select');
  const popup = document.getElementById('mention-popup');
  const tooltip = document.getElementById('entity-tooltip');

  // ── Scene binding ────────────────────────────────────────
  const activeScene = () => store.state.scenes.find((s) => s.id === activeSceneId);

  const renderSceneSelect = () => {
    sceneSelect.innerHTML = '';
    store.state.scenes.forEach((scene) => {
      const opt = document.createElement('option');
      opt.value = scene.id;
      const chapter = (store.state.chapters || []).find(ch => ch.id === scene.chapterId);
      opt.textContent = `${chapter ? chapter.title + ' · ' : ''}${scene.title}`;
      sceneSelect.appendChild(opt);
    });
    const extra = document.createElement('option');
    extra.value = '__new__';
    extra.textContent = '+ New scene…';
    sceneSelect.appendChild(extra);
    if (activeSceneId) sceneSelect.value = activeSceneId;
  };

  const loadScene = (sceneId) => {
    activeSceneId = sceneId;
    const scene = activeScene();
    editor.innerHTML = scene?.contentHTML ?? '';
    editor.contentEditable = scene ? 'true' : 'false';
    editor.hidden = !scene;
    editor.setAttribute('aria-disabled', String(!scene));
    rootEl.querySelector('#write-empty').hidden = !!scene;
    ['format-bold', 'format-italic', 'draft-expert', 'save-version', 'sprint-btn'].forEach(id => { rootEl.querySelector(`#${id}`).disabled = !scene; });
    hydrateChips(editor);
    rootEl.querySelector('#scene-heading').textContent = scene?.title ?? '';
    sceneSelect.value = sceneId ?? '';
    savedRange = null;
    rootEl.querySelector('#scene-versions').value = '';
    renderVersions();
    renderStats();
  };

  const addScene = () => {
    const scene = store.createScene({ title: `Scene ${store.state.scenes.length + 1}` });
    renderSceneSelect(); loadScene(scene.id); editor.focus();
  };
  rootEl.querySelector('#write-add-scene').addEventListener('click', addScene);
  rootEl.querySelector('#write-first-scene').addEventListener('click', addScene);

  sceneSelect.addEventListener('change', () => {
    if (sceneSelect.value === '__new__') {
      const scene = store.createScene({ title: `Scene ${store.state.scenes.length + 1}` });
      renderSceneSelect();
      loadScene(scene.id);
    } else {
      loadScene(sceneSelect.value);
    }
    editor.focus();
  });

  const versions = rootEl.querySelector('#scene-versions');
  const renderVersions = () => {
    const previous = versions.value;
    versions.replaceChildren(new Option('Saved versions…', ''));
    (store.state.snapshots || []).filter(version => version.sceneId === activeSceneId).slice().reverse().forEach(version => {
      versions.append(new Option(version.title || new Date(version.createdAt).toLocaleString('en-AU'), version.id));
    });
    if ([...versions.options].some(option => option.value === previous)) versions.value = previous;
    rootEl.querySelector('#restore-version').disabled = !versions.value;
  };
  versions.addEventListener('change', () => { rootEl.querySelector('#restore-version').disabled = !versions.value; });

  // ── Word counting & persistence ──────────────────────────
  const renderStats = () => {
    const scene = activeScene();
    rootEl.querySelector('#scene-words').textContent =
      scene ? `${(scene.wordCount || 0).toLocaleString()} words in scene` : '';
    const { wordsToday, dailyGoal } = store.state.meta;
    const pct = Math.min(100, Math.round((wordsToday / Math.max(1, dailyGoal)) * 100));
    rootEl.querySelector('#goal-label').textContent = `${wordsToday}/${dailyGoal}`;
    const bar = rootEl.querySelector('#goal-bar');
    bar.style.width = `${pct}%`;
    bar.classList.toggle('done', pct >= 100);
  };
  store.on('meta', renderStats);

  let goalCelebrated = store.state.meta.wordsToday >= store.state.meta.dailyGoal;

  const persistScene = () => {
    const scene = activeScene();
    if (!scene) return;
    const prevWords = scene.wordCount || 0;
    const words = countWords(editor.textContent);
    suppressSceneEvent = true;
    store.updateScene(scene.id, { contentHTML: editor.innerHTML, wordCount: words });
    suppressSceneEvent = false;
    const delta = words - prevWords;
    if (delta > 0) {
      store.addWordsToday(delta);
      if (sprint.running) sprint.words += delta;
      if (!goalCelebrated && store.state.meta.wordsToday >= store.state.meta.dailyGoal) {
        goalCelebrated = true;
        toast('Daily goal reached — the fortress salutes you. ⚑', { gold: true });
      }
    }
    renderStats();
  };

  editor.addEventListener('input', () => {
    persistScene();
    updateMentionFromCaret();
  });

  // ── Caret save / restore (Quick-Ref & module switches) ───
  const snapshotCaret = () => {
    const sel = window.getSelection();
    if (!sel.rangeCount) return;
    const node = sel.anchorNode;
    if (!node || !editor.contains(node)) return;
    // Never anchor inside an atomic chip — typing there would be swallowed.
    const el = node.nodeType === Node.ELEMENT_NODE ? node : node.parentElement;
    if (el?.closest('.iref')) return;
    savedRange = sel.getRangeAt(0).cloneRange();
  };
  editor.addEventListener('blur', snapshotCaret);
  editor.addEventListener('keyup', snapshotCaret);
  editor.addEventListener('mouseup', snapshotCaret);

  const restoreCaret = () => {
    editor.focus();
    const sel = window.getSelection();
    sel.removeAllRanges();
    if (savedRange && editor.contains(savedRange.startContainer)) {
      try { sel.addRange(savedRange); return; } catch { /* fall through */ }
    }
    // Fallback: caret at the end of the manuscript.
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
    sel.addRange(range);
  };
  setQuickRefFocusRestorer(restoreCaret);

  // ── Smart-Referencing: chips ─────────────────────────────
  function makeChip(entity) {
    const chip = document.createElement('span');
    chip.className = 'iref';
    chip.dataset.eid = entity.id;
    chip.dataset.kind = entity.kind;
    chip.contentEditable = 'false';
    chip.textContent = entity.name;
    return chip;
  }

  function hydrateChips(container) {
    container.querySelectorAll('.iref').forEach((chip) => {
      const entity = store.state.entities[chip.dataset.eid];
      if (entity) {
        chip.textContent = entity.name;
        chip.dataset.kind = entity.kind;
      } else {
        chip.replaceWith(document.createTextNode(chip.textContent));
      }
    });
  }

  // Entity renamed / deleted anywhere → every chip updates in place, live.
  store.on('entities', (_, payload) => {
    if (!payload) return;
    hydrateChips(editor);
    if (payload.action === 'update') {
      suppressSceneEvent = true;
      const scene = activeScene();
      if (scene) store.updateScene(scene.id, { contentHTML: editor.innerHTML, wordCount: countWords(editor.textContent) }, { silent: true });
      suppressSceneEvent = false;
    }
  });

  // Chip interactions: hover tooltip, click → Quick-Ref
  editor.addEventListener('mouseover', (e) => {
    const chip = e.target.closest('.iref');
    if (!chip) return;
    const entity = store.state.entities[chip.dataset.eid];
    if (!entity) return;
    tooltip.innerHTML = `
      <span class="tt-kind">${entity.kind}</span>
      <h4></h4>
      <p class="tt-summary"></p>`;
    tooltip.querySelector('h4').textContent = entity.name;
    tooltip.querySelector('.tt-summary').textContent =
      entity.summary || entity.bio?.slice(0, 140) || 'No summary yet — click to add one.';
    tooltip.hidden = false;
    const rect = chip.getBoundingClientRect();
    const ttw = tooltip.offsetWidth;
    tooltip.style.left = `${Math.min(rect.left, window.innerWidth - ttw - 16)}px`;
    tooltip.style.top = `${rect.bottom + 8}px`;
  });
  editor.addEventListener('mouseout', (e) => {
    if (e.target.closest?.('.iref')) tooltip.hidden = true;
  });
  editor.addEventListener('click', (e) => {
    const chip = e.target.closest('.iref');
    if (chip) {
      tooltip.hidden = true;
      snapshotCaret();
      openQuickRef(chip.dataset.eid);
    }
  });

  // ── Smart-Referencing: @-mention popup ───────────────────
  function caretContext() {
    const sel = window.getSelection();
    if (!sel.rangeCount || !editor.contains(sel.anchorNode)) return null;
    const node = sel.anchorNode;
    if (node.nodeType !== Node.TEXT_NODE) return null;
    const upto = node.textContent.slice(0, sel.anchorOffset);
    const match = upto.match(/(?:^|[\s ])@([\p{L}\p{N}_ '’-]{0,60})$/u);
    if (!match) return null;
    return { node, end: sel.anchorOffset, start: sel.anchorOffset - match[1].length - 1, query: match[1] };
  }

  function updateMentionFromCaret() {
    const ctx = caretContext();
    if (!ctx) { closeMention(); return; }
    const items = store.searchEntities(ctx.query).slice(0, 7);
    mention = { ...ctx, items, selected: 0 };
    renderMention();
  }

  function renderMention() {
    if (!mention) return;
    popup.innerHTML = '';
    mention.items.forEach((entity, i) => {
      const item = document.createElement('button');
      item.className = `mention-item${i === mention.selected ? ' selected' : ''}`;
      item.innerHTML = `
        <span class="entity-dot" style="background:${entity.color}"></span>
        <span class="mention-name"></span>
        <span class="mention-kind">${entity.kind}</span>`;
      item.querySelector('.mention-name').textContent = entity.name;
      item.addEventListener('mousedown', (e) => { e.preventDefault(); pickMention(i); });
      popup.appendChild(item);
    });
    if (mention.query.trim()) {
      const createIdx = mention.items.length;
      const create = document.createElement('button');
      create.className = `mention-item mention-create${mention.selected === createIdx ? ' selected' : ''}`;
      create.innerHTML = `<span>＋ Create character “<b class="mc-name"></b>”</span>`;
      create.querySelector('.mc-name').textContent = mention.query.trim();
      create.addEventListener('mousedown', (e) => { e.preventDefault(); pickMention(createIdx); });
      popup.appendChild(create);
    }
    if (!popup.children.length) { closeMention(); return; }

    popup.hidden = false;
    const sel = window.getSelection();
    if (sel.rangeCount) {
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      popup.style.left = `${Math.min(rect.left, window.innerWidth - popup.offsetWidth - 16)}px`;
      popup.style.top = `${rect.bottom + 6}px`;
    }
  }

  function pickMention(index) {
    if (!mention) return;
    let entity;
    if (index < mention.items.length) {
      entity = mention.items[index];
    } else {
      entity = store.createEntity({ kind: 'character', name: mention.query.trim() });
      toast(`“${entity.name}” added to the Story Bible`, { gold: true });
    }
    const { node, start, end } = mention;
    const range = document.createRange();
    // keep the leading whitespace; replace only "@query"
    const atOffset = node.textContent[start] === '@' ? start : start + 1;
    range.setStart(node, atOffset);
    range.setEnd(node, end);
    range.deleteContents();
    const chip = makeChip(entity);
    range.insertNode(chip);
    const space = document.createTextNode(' ');
    chip.after(space);
    const sel = window.getSelection();
    const after = document.createRange();
    after.setStartAfter(space);
    after.collapse(true);
    sel.removeAllRanges();
    sel.addRange(after);
    closeMention();
    persistScene();
    snapshotCaret();
  }

  function closeMention() {
    mention = null;
    popup.hidden = true;
  }

  editor.addEventListener('keydown', (e) => {
    if (!mention) return;
    const total = mention.items.length + (mention.query.trim() ? 1 : 0);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      mention.selected = (mention.selected + 1) % total;
      renderMention();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      mention.selected = (mention.selected - 1 + total) % total;
      renderMention();
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      pickMention(mention.selected);
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      closeMention();
    }
  });
  editor.addEventListener('blur', () => setTimeout(closeMention, 150));

  // Plain-text paste — keep the manuscript clean.
  editor.addEventListener('paste', (e) => {
    e.preventDefault();
    const text = e.clipboardData.getData('text/plain');
    document.execCommand('insertText', false, text);
  });

  // ── Sprint timer ─────────────────────────────────────────
  const sprint = { running: false, endsAt: 0, words: 0, timer: null };
  const sprintBtn = rootEl.querySelector('#sprint-btn');
  const sprintTime = rootEl.querySelector('#sprint-time');

  const tickSprint = () => {
    const remaining = Math.max(0, sprint.endsAt - Date.now());
    const m = Math.floor(remaining / 60000);
    const s = Math.floor((remaining % 60000) / 1000);
    sprintTime.textContent = `${m}:${String(s).padStart(2, '0')}`;
    if (remaining <= 0) endSprint(true);
  };

  const startSprint = () => {
    const minutes = Number(rootEl.querySelector('#sprint-length').value);
    Object.assign(sprint, { running: true, endsAt: Date.now() + minutes * 60000, words: 0 });
    sprint.timer = setInterval(tickSprint, 1000);
    sprintBtn.textContent = 'End';
    sprintBtn.classList.add('active');
    setFocusMode(true);
    toast(`Sprint started — ${minutes} minutes. Focus mode on.`, { gold: true });
    editor.focus();
    tickSprint();
  };

  const endSprint = (completed) => {
    clearInterval(sprint.timer);
    sprint.running = false;
    sprintBtn.textContent = 'Sprint';
    sprintBtn.classList.remove('active');
    sprintTime.textContent = '';
    toast(
      completed
        ? `Sprint complete: ${sprint.words} words. ⚑`
        : `Sprint ended early: ${sprint.words} words.`,
      { gold: completed },
    );
  };

  sprintBtn.addEventListener('click', () => (sprint.running ? endSprint(false) : startSprint()));

  // ── React to structural changes from the Edit module ─────
  store.on('scenes', (_, payload) => {
    if (suppressSceneEvent) return;
    renderSceneSelect();
    if (!activeScene()) {
      loadScene(store.state.scenes[0]?.id ?? null);
      return;
    }
    const scene = activeScene();
    renderVersions();
    rootEl.querySelector('#scene-heading').textContent = scene?.title ?? '';
    // Content edited elsewhere (rare) — only reload if we're not typing here.
    if (payload?.id === activeSceneId && payload.action === 'update'
        && document.activeElement !== editor
        && scene && scene.contentHTML !== editor.innerHTML) {
      editor.innerHTML = scene.contentHTML;
      hydrateChips(editor);
    }
    renderStats();
  });

  ['bold', 'italic'].forEach(command => {
    const button = rootEl.querySelector(`#format-${command}`);
    button.addEventListener('mousedown', event => event.preventDefault());
    button.addEventListener('click', () => { restoreCaret(); document.execCommand(command); persistScene(); snapshotCaret(); });
  });
  rootEl.querySelector('#save-version').addEventListener('click', () => {
    if (!activeScene()) return;
    persistScene();
    store.snapshotScene(activeSceneId, `Saved ${new Date().toLocaleString('en-AU')}`);
    renderVersions(); toast('Scene version saved');
  });
  rootEl.querySelector('#restore-version').addEventListener('click', () => {
    const versionId = versions.value;
    if (!activeScene() || !versionId) return;
    if (!window.confirm('Restore this saved scene version? Your current draft will be saved as a version first.')) return;
    persistScene();
    store.snapshotScene(activeSceneId, 'Before restoring a saved version');
    store.restoreSceneSnapshot(versionId);
    loadScene(activeSceneId); toast('Scene version restored');
  });
  rootEl.querySelector('#draft-expert').addEventListener('click', () => {
    persistScene();
    window.dispatchEvent(new CustomEvent('inkfortress:expert', { detail: { role: 'coauthor', sceneId: activeSceneId } }));
  });
  window.addEventListener('inkfortress:open-scene', event => {
    if (!store.state.scenes.some(sc => sc.id === event.detail?.id)) return;
    persistScene(); renderSceneSelect(); loadScene(event.detail.id); switchModule('write'); editor.focus();
  });
  store.on('chapters', renderSceneSelect);
  store.on('snapshots', renderVersions);
  store.on('project', () => { closeMention(); savedRange = null; renderSceneSelect(); loadScene(store.state.scenes[0]?.id ?? null); });
  renderSceneSelect();
  loadScene(activeSceneId);

  return {
    focusEditor: restoreCaret,
  };
}
