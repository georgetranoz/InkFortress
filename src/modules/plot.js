/**
 * PLOT — drag-and-drop corkboard of story beats grouped into act lanes,
 * plus a timeline visualizer over the same data. Beats reference Story
 * Bible entities by id, so renames propagate instantly.
 */
import { store } from '../state/store.js';
import { openQuickRef, onModuleChange } from '../shell/shell.js';

export function initPlotModule(rootEl) {
  let view = 'corkboard'; // | 'timeline'
  let dragBeatId = null;

  rootEl.innerHTML = `
    <div class="plot-layout">
      <div class="plot-toolbar">
        <div class="view-switch" role="tablist">
          <button data-view="corkboard" class="active" role="tab">Corkboard</button>
          <button data-view="timeline" role="tab">Timeline</button>
        </div>
        <span class="write-stat" id="plot-count"></span>
      </div>
      <div class="corkboard" id="corkboard"></div>
      <div class="timeline" id="timeline" hidden></div>
    </div>`;

  const boardEl = rootEl.querySelector('#corkboard');
  const timelineEl = rootEl.querySelector('#timeline');

  rootEl.querySelectorAll('.view-switch button').forEach((btn) => {
    btn.addEventListener('click', () => {
      view = btn.dataset.view;
      rootEl.querySelectorAll('.view-switch button')
        .forEach((b) => b.classList.toggle('active', b === btn));
      boardEl.hidden = view !== 'corkboard';
      timelineEl.hidden = view !== 'timeline';
      render();
    });
  });

  const renderCount = () => {
    const beats = Object.keys(store.state.beats).length;
    rootEl.querySelector('#plot-count').textContent =
      `${beats} beat${beats === 1 ? '' : 's'} · ${store.state.acts.length} acts`;
  };

  // ── Corkboard ────────────────────────────────────────────
  const buildCard = (beat) => {
    const card = document.createElement('div');
    card.className = 'beat-card';
    card.draggable = true;
    card.dataset.beatId = beat.id;

    const title = document.createElement('input');
    title.className = 'beat-title-input';
    title.value = beat.title;
    title.placeholder = 'Beat title';
    title.addEventListener('input', () => store.updateBeat(beat.id, { title: title.value }));

    const summary = document.createElement('textarea');
    summary.className = 'beat-summary-input';
    summary.rows = 2;
    summary.value = beat.summary;
    summary.placeholder = 'What happens?';
    summary.addEventListener('input', () => store.updateBeat(beat.id, { summary: summary.value }));

    const foot = document.createElement('div');
    foot.className = 'beat-foot';
    beat.entityIds.forEach((eid) => {
      const entity = store.state.entities[eid];
      if (!entity) return;
      const chip = document.createElement('button');
      chip.className = 'beat-entity-chip';
      chip.style.borderColor = entity.color;
      chip.textContent = entity.name;
      chip.title = 'Open in Quick-Ref';
      chip.addEventListener('click', () => openQuickRef(eid));
      foot.appendChild(chip);
    });
    const del = document.createElement('button');
    del.className = 'beat-del';
    del.textContent = '✕';
    del.title = 'Delete beat';
    del.addEventListener('click', () => store.deleteBeat(beat.id));
    foot.appendChild(del);

    title.setAttribute('aria-label', 'Beat title');
    summary.setAttribute('aria-label', 'Beat summary');
    const links = document.createElement('div'); links.className = 'beat-links';
    const wikiLabel = document.createElement('label'); wikiLabel.textContent = 'Story connections';
    const wiki = document.createElement('select'); wiki.multiple = true; wiki.size = 3;
    wiki.setAttribute('aria-label', 'Linked wiki entries');
    Object.values(store.state.entities).forEach(entity => {
      const option = new Option(entity.name, entity.id); option.selected = beat.entityIds.includes(entity.id); wiki.append(option);
    });
    wiki.addEventListener('change', () => store.updateBeat(beat.id, { entityIds: [...wiki.selectedOptions].map(o => o.value) }));
    wikiLabel.append(wiki);
    const sceneLabel = document.createElement('label'); sceneLabel.textContent = 'Manuscript scene';
    const scenes = document.createElement('select'); scenes.setAttribute('aria-label', 'Linked manuscript scene');
    scenes.append(new Option('No linked scene', ''));
    store.state.scenes.forEach(scene => scenes.append(new Option(scene.title, scene.id)));
    scenes.value = beat.sceneId || '';
    scenes.addEventListener('change', () => store.updateBeat(beat.id, { sceneId: scenes.value || null }));
    sceneLabel.append(scenes);
    const draft = document.createElement('button'); draft.className = 'ghost-btn';
    draft.textContent = beat.sceneId ? 'Open draft' : 'Create draft';
    draft.addEventListener('click', () => {
      let id = beat.sceneId;
      if (!store.state.scenes.some(sc => sc.id === id)) {
        id = store.createScene({ title: beat.title }).id;
        store.updateBeat(beat.id, { sceneId: id });
        if (beat.summary) store.addSceneNote(id, beat.summary);
      }
      window.dispatchEvent(new CustomEvent('inkfortress:open-scene', { detail: { id } }));
    });
    const move = (offset) => {
      const lane = store.beatsForAct(beat.actId); const index = lane.findIndex(b => b.id === beat.id);
      store.moveBeat(beat.id, beat.actId, Math.max(0, Math.min(lane.length - 1, index + offset)));
    };
    const up = document.createElement('button'); up.className = 'ghost-btn'; up.textContent = '↑'; up.setAttribute('aria-label', 'Move beat earlier'); up.addEventListener('click', () => move(-1));
    const down = document.createElement('button'); down.className = 'ghost-btn'; down.textContent = '↓'; down.setAttribute('aria-label', 'Move beat later'); down.addEventListener('click', () => move(1));
    const actSelect = document.createElement('select'); actSelect.setAttribute('aria-label', 'Move beat to act');
    store.state.acts.forEach(act => actSelect.append(new Option(act.title, act.id))); actSelect.value = beat.actId;
    actSelect.addEventListener('change', () => store.moveBeat(beat.id, actSelect.value, Number.MAX_SAFE_INTEGER));
    links.append(wikiLabel, sceneLabel, draft, up, down, actSelect);
    card.append(title, summary, links, foot);

    card.addEventListener('dragstart', (e) => {
      dragBeatId = beat.id;
      card.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', beat.id);
    });
    card.addEventListener('dragend', () => {
      dragBeatId = null;
      card.classList.remove('dragging');
      boardEl.querySelectorAll('.drop-before').forEach((el) => el.classList.remove('drop-before'));
    });
    card.addEventListener('dragover', (e) => {
      if (!dragBeatId || dragBeatId === beat.id) return;
      e.preventDefault();
      card.classList.add('drop-before');
    });
    card.addEventListener('dragleave', () => card.classList.remove('drop-before'));
    card.addEventListener('drop', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!dragBeatId || dragBeatId === beat.id) return;
      const target = store.state.beats[beat.id];
      const lane = store.beatsForAct(target.actId).filter(b => b.id !== dragBeatId);
      store.moveBeat(dragBeatId, target.actId, lane.findIndex(b => b.id === target.id));
    });

    return card;
  };

  const renderCorkboard = () => {
    boardEl.innerHTML = '';
    store.state.acts.forEach((act) => {
      const lane = document.createElement('div');
      lane.className = 'act-lane';
      lane.dataset.actId = act.id;

      const title = document.createElement('input');
      title.className = 'act-title';
      title.value = act.title;
      title.addEventListener('input', () => {
        store.commit('beats', (s) => {
          const a = s.acts.find((x) => x.id === act.id);
          if (a) a.title = title.value;
        });
      });
      title.setAttribute('aria-label', 'Act title');
      lane.appendChild(title);
      [-1, 1].forEach(offset => {
        const button = document.createElement('button'); button.className = 'ghost-btn'; button.textContent = offset < 0 ? '← Act' : 'Act →';
        button.setAttribute('aria-label', offset < 0 ? 'Move act earlier' : 'Move act later');
        button.addEventListener('click', () => store.commit('beats', state => {
          const from = state.acts.findIndex(a => a.id === act.id); const to = Math.max(0, Math.min(state.acts.length - 1, from + offset));
          state.acts.splice(to, 0, state.acts.splice(from, 1)[0]);
        })); lane.append(button);
      });

      const cards = document.createElement('div');
      cards.className = 'lane-cards';
      store.beatsForAct(act.id).forEach((beat) => cards.appendChild(buildCard(beat)));
      lane.appendChild(cards);

      // Drop at end of lane
      lane.addEventListener('dragover', (e) => { if (dragBeatId) e.preventDefault(); });
      lane.addEventListener('drop', (e) => {
        e.preventDefault();
        if (dragBeatId) store.moveBeat(dragBeatId, act.id, Number.MAX_SAFE_INTEGER);
      });

      const add = document.createElement('button');
      add.className = 'lane-add';
      add.textContent = '+ Beat';
      add.addEventListener('click', () => {
        const beat = store.createBeat(act.id);
        requestAnimationFrame(() => boardEl.querySelector(`[data-beat-id="${beat.id}"] .beat-title-input`)?.select());
      });
      lane.appendChild(add);

      boardEl.appendChild(lane);
    });

    const addAct = document.createElement('button');
    addAct.className = 'act-add';
    addAct.textContent = '+ Act';
    addAct.addEventListener('click', () => store.createAct(`Act ${store.state.acts.length + 1}`));
    boardEl.appendChild(addAct);
  };

  // ── Timeline ─────────────────────────────────────────────
  const renderTimeline = () => {
    timelineEl.innerHTML = '';
    const track = document.createElement('div');
    track.className = 'timeline-track';
    store.state.acts.forEach((act) => {
      const actEl = document.createElement('div');
      actEl.className = 'timeline-act';
      const name = document.createElement('div');
      name.className = 'timeline-act-name';
      name.textContent = act.title;
      actEl.appendChild(name);

      const row = document.createElement('div');
      row.className = 'timeline-row';
      store.beatsForAct(act.id).forEach((beat) => {
        const node = document.createElement('div');
        node.className = 'timeline-node';
        const card = document.createElement('div');
        card.className = 'timeline-node-card';
        const t = document.createElement('div');
        t.className = 'timeline-node-title';
        t.textContent = beat.title;
        const s = document.createElement('div');
        s.className = 'timeline-node-summary';
        s.textContent = beat.summary;
        card.append(t, s);
        node.appendChild(card);
        row.appendChild(node);
      });
      actEl.appendChild(row);
      track.appendChild(actEl);
    });
    timelineEl.appendChild(track);
  };

  const render = () => {
    renderCount();
    if (view === 'corkboard') renderCorkboard();
    else renderTimeline();
  };

  // Debounced re-render. Deferred while the module is hidden, and skipped
  // when the change originated from typing in one of our own inputs
  // (they're already up to date — re-rendering would steal the caret).
  let renderQueued = false;
  let dirty = false;
  const scheduleRender = () => {
    if (rootEl.hidden) { dirty = true; return; }
    if (renderQueued) return;
    renderQueued = true;
    requestAnimationFrame(() => {
      renderQueued = false;
      if (rootEl.contains(document.activeElement)
          && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) {
        renderCount();
        return;
      }
      render();
    });
  };
  store.on('beats', scheduleRender);
  store.on('entities', scheduleRender);
  store.on('scenes', scheduleRender);
  onModuleChange((name) => {
    if (name === 'plot' && dirty) { dirty = false; render(); }
  });

  render();
}
