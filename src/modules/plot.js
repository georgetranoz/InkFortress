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

    card.append(title, summary, foot);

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
      store.moveBeat(dragBeatId, target.actId, target.order);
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
      lane.appendChild(title);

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
        store.createBeat(act.id);
        lane.querySelector('.lane-cards .beat-card:last-child .beat-title-input')?.select();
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
  onModuleChange((name) => {
    if (name === 'plot' && dirty) { dirty = false; render(); }
  });

  render();
}
