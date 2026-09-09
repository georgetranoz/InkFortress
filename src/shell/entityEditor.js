/**
 * Shared entity editor — rendered inside the Plan detail pane AND the
 * Quick-Ref side panel. Both bind to the same store objects, so an edit
 * made mid-manuscript is instantly reflected in the Story Bible and in
 * every smart-reference chip.
 */
import { store } from '../state/store.js';

const KIND_COLORS = { character: 'var(--gold)', location: 'var(--teal)', artifact: 'var(--plum)', plot: 'var(--gold)', research: 'var(--teal)' };

export function renderEntityEditor(container, entityId, { compact = false, onDelete } = {}) {
  const entity = store.state.entities[entityId];
  container.innerHTML = '';
  if (!entity) {
    container.innerHTML = '<div class="plan-empty">Entity not found.</div>';
    return;
  }

  const root = document.createElement('div');
  root.className = 'entity-editor';
  root.dataset.entityId = entityId;

  const head = document.createElement('div');
  head.className = 'ee-head';
  const badge = document.createElement('span');
  badge.className = 'ee-kind-badge';
  badge.textContent = entity.kind === 'artifact' ? 'artefact' : entity.kind;
  badge.style.color = KIND_COLORS[entity.kind] ?? 'var(--ink-dim)';
  head.appendChild(badge);
  root.appendChild(head);

  const name = document.createElement('input');
  name.className = 'ee-name';
  name.value = entity.name;
  name.placeholder = 'Name';
  name.setAttribute('aria-label', 'Entity name');
  name.addEventListener('input', () => store.updateEntity(entityId, { name: name.value }));
  root.appendChild(name);

  const addField = (labelText, key, rows) => {
    const label = document.createElement('label');
    label.className = 'ee-label';
    label.textContent = labelText;
    root.appendChild(label);
    const area = document.createElement('textarea');
    area.className = key === 'summary' ? 'ee-summary' : 'ee-bio';
    area.rows = rows;
    area.value = entity[key] ?? '';
    area.setAttribute('aria-label', labelText);
    area.addEventListener('input', () => store.updateEntity(entityId, { [key]: area.value }));
    root.appendChild(area);
  };
  addField('One-line summary', 'summary', 2);
  addField('Bio / notes', 'bio', compact ? 6 : 10);

  const traitsLabel = document.createElement('label');
  traitsLabel.className = 'ee-label';
  traitsLabel.textContent = 'Traits';
  root.appendChild(traitsLabel);

  const traitsBox = document.createElement('div');
  traitsBox.className = 'ee-traits';
  root.appendChild(traitsBox);

  const renderTraits = () => {
    traitsBox.innerHTML = '';
    entity.traits.forEach((trait, i) => {
      const row = document.createElement('div');
      row.className = 'ee-trait';
      const k = document.createElement('input');
      k.value = trait.k; k.placeholder = 'Trait';
      const v = document.createElement('input');
      v.value = trait.v; v.placeholder = 'Value';
      k.addEventListener('input', () => {
        entity.traits[i].k = k.value;
        store.updateEntity(entityId, { traits: entity.traits });
      });
      v.addEventListener('input', () => {
        entity.traits[i].v = v.value;
        store.updateEntity(entityId, { traits: entity.traits });
      });
      k.setAttribute('aria-label', 'Trait name');
      v.setAttribute('aria-label', 'Trait value');
      const remove = document.createElement('button');
      remove.className = 'ghost-btn'; remove.textContent = 'Remove';
      remove.addEventListener('click', () => { entity.traits.splice(i, 1); store.updateEntity(entityId, { traits: entity.traits }); renderTraits(); });
      row.append(k, v, remove);
      traitsBox.appendChild(row);
    });
  };
  renderTraits();

  const actions = document.createElement('div');
  actions.className = 'ee-actions';
  const addTrait = document.createElement('button');
  addTrait.className = 'ghost-btn';
  addTrait.textContent = '+ Trait';
  addTrait.addEventListener('click', () => {
    entity.traits.push({ k: '', v: '' });
    store.updateEntity(entityId, { traits: entity.traits });
    renderTraits();
    traitsBox.querySelector('.ee-trait:last-child input')?.focus();
  });
  actions.appendChild(addTrait);

  if (!compact) {
    const del = document.createElement('button');
    del.className = 'danger-btn';
    del.textContent = 'Delete entity';
    del.addEventListener('click', () => {
      if (!window.confirm(`Delete “${entity.name}” from the wiki? Existing manuscript prose will be retained.`)) return;
      store.deleteEntity(entityId);
      onDelete?.();
    });
    actions.appendChild(del);
  }
  root.appendChild(actions);

  container.appendChild(root);
}

/**
 * Live-refresh an already-rendered editor when the entity changes elsewhere,
 * without clobbering the field the user is currently typing in.
 */
export function patchEntityEditor(container, entityId) {
  const root = container.querySelector(`.entity-editor[data-entity-id="${entityId}"]`);
  const entity = store.state.entities[entityId];
  if (!root || !entity) return;
  const sync = (el, value) => {
    if (el && document.activeElement !== el && el.value !== value) el.value = value;
  };
  sync(root.querySelector('.ee-name'), entity.name);
  sync(root.querySelector('.ee-summary'), entity.summary ?? '');
  sync(root.querySelector('.ee-bio'), entity.bio ?? '');
}
