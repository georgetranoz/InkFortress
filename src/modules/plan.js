/**
 * PLAN — the Story Bible. Character / location / artifact wiki.
 * Every entity created here is instantly available to the Plot board
 * and to @-mentions in the manuscript.
 */
import { store } from '../state/store.js';
import { onModuleChange } from '../shell/shell.js';
import { renderEntityEditor, patchEntityEditor } from '../shell/entityEditor.js';

const KINDS = ['all', 'character', 'location', 'artifact', 'plot', 'research'];

export function initPlanModule(rootEl) {
  let selectedId = null;
  let kindFilter = 'all';
  let query = '';

  rootEl.innerHTML = `
    <div class="plan-layout">
      <div class="plan-list">
        <div class="plan-toolbar">
          <input class="plan-search" id="plan-search" placeholder="Search the Story Bible…" aria-label="Search entities" />
        </div>
        <div class="kind-filter" id="plan-kinds"></div>
        <div class="entity-list" id="plan-entity-list" role="list"></div>
        <div class="plan-list-footer">
          <button class="primary-btn" id="plan-new-character">+ Character</button>
          <button class="ghost-btn" id="plan-new-location">+ Location</button>
          <button class="ghost-btn" id="plan-new-artifact">+ Artefact</button><button class="ghost-btn" id="plan-new-plot">+ Plot thread</button><button class="ghost-btn" id="plan-new-research">+ Research</button>
        </div>
      </div>
      <div class="plan-detail" id="plan-detail"></div>
    </div>`;

  const listEl = rootEl.querySelector('#plan-entity-list');
  const detailEl = rootEl.querySelector('#plan-detail');
  const kindsEl = rootEl.querySelector('#plan-kinds');

  const renderKinds = () => {
    kindsEl.innerHTML = '';
    KINDS.forEach((kind) => {
      const chip = document.createElement('button');
      chip.className = `kind-chip${kind === kindFilter ? ' active' : ''}`;
      chip.textContent = ({all: 'All', character: 'Characters', location: 'Locations', artifact: 'Artefacts', plot: 'Plot threads', research: 'Research'})[kind];
      chip.addEventListener('click', () => { kindFilter = kind; renderKinds(); renderList(); });
      kindsEl.appendChild(chip);
    });
  };

  const renderList = () => {
    const entities = store.searchEntities(query)
      .filter((e) => kindFilter === 'all' || e.kind === kindFilter);
    listEl.innerHTML = '';
    if (!entities.length) {
      listEl.innerHTML = '<div class="plan-empty">Nothing here yet.<br>Create your first entity below.</div>';
      return;
    }
    entities.forEach((entity) => {
      const row = document.createElement('button');
      row.className = `entity-row${entity.id === selectedId ? ' active' : ''}`;
      row.dataset.entityId = entity.id;
      row.setAttribute('role', 'listitem');
      row.innerHTML = `
        <span class="entity-dot" style="background:${entity.color}"></span>
        <span class="entity-row-name"></span>
        <span class="entity-row-kind">${entity.kind}</span>`;
      row.querySelector('.entity-row-name').textContent = entity.name;
      row.addEventListener('click', () => select(entity.id));
      listEl.appendChild(row);
    });
  };

  const renderDetail = () => {
    if (!selectedId || !store.state.entities[selectedId]) {
      selectedId = null;
      detailEl.innerHTML = `
        <div class="plan-empty">
          <p style="font-size:15px">Select an entity, or create one.</p>
          <p>Everything in the Story Bible can be dropped into your manuscript with <b>@</b>.</p>
        </div>`;
      return;
    }
    renderEntityEditor(detailEl, selectedId, {
      onDelete: () => { selectedId = null; renderList(); renderDetail(); },
    });
  };

  const select = (id) => {
    selectedId = id;
    renderList();
    renderDetail();
  };

  const create = (kind) => {
    const entity = store.createEntity({ kind, name: `New ${kind}` });
    select(entity.id);
    detailEl.querySelector('.ee-name')?.select();
  };
  rootEl.querySelector('#plan-new-character').addEventListener('click', () => create('character'));
  rootEl.querySelector('#plan-new-location').addEventListener('click', () => create('location'));
  ['artifact', 'plot', 'research'].forEach(kind => rootEl.querySelector(`#plan-new-${kind}`).addEventListener('click', () => create(kind)));

  rootEl.querySelector('#plan-search').addEventListener('input', (e) => {
    query = e.target.value;
    renderList();
  });

  // React to entity changes from anywhere (Quick-Ref panel, @-mention
  // create…). Deferred while the module is hidden.
  let dirty = false;
  store.on('entities', (_, payload) => {
    if (rootEl.hidden) { dirty = true; return; }
    renderList();
    if (payload?.id === selectedId && payload.action === 'update') {
      patchEntityEditor(detailEl, selectedId); // don't clobber a field being typed in
    } else if (payload?.id === selectedId && payload.action === 'delete') {
      selectedId = null; renderDetail();
    }
  });
  onModuleChange((name) => {
    if (name === 'plan' && dirty) {
      dirty = false;
      renderList();
      if (selectedId && store.state.entities[selectedId]) patchEntityEditor(detailEl, selectedId);
      else { selectedId = null; renderDetail(); }
    }
  });

  renderKinds();
  renderList();
  renderDetail();
}
