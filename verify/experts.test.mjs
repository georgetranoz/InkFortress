import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../src/modules/experts.js', import.meta.url), 'utf8')
  .replace(/^import .*$/mg, '').replace(/^const styleUrl.*$/m, '')
  .replace(/^if \(!document.querySelector.*$/m, '').replace(/export /g, '');

// Execute the real module with a small DOM boundary; no reimplementation of its handlers.
function harness(response = { content: 'Proposal', model: 'test-provider' }) {
  let proseReads = 0, moduleListener, uid = 0;
  class Element {
    constructor() { this.children = []; this.events = {}; this.value = ''; this.textContent = ''; this.open = false; }
    append(...children) { this.children.push(...children); if (!this.value && children[0]?.value) this.value = children[0].value; }
    replaceChildren(...children) { this.children = children; }
    addEventListener(name, fn) { this.events[name] = fn; }
    get selectedOptions() { return this.children.filter(child => child.value === this.value); }
    set innerHTML(value) { this.textContent = value.replace(/<[^>]*>/g, ''); }
    querySelectorAll() { return []; }
    focus() {}
  }
  const nodes = new Map(), listeners = {}, windowListeners = {};
  const root = { hidden: true, set innerHTML(value) {}, querySelector(selector) { if (!nodes.has(selector)) nodes.set(selector, new Element()); return nodes.get(selector); } };
  const state = { meta: { title: 'Book' }, scenes: [{ id: 'scene-1', title: 'Scene', contentHTML: '<p>Original scene</p>' }], chapters: [], entities: {}, acts: [], beats: {}, experts: [] };
  const store = {
    state,
    on(name, fn) { (listeners[name] ||= []).push(fn); },
    createExpert(data) { const expert = { ...data, id: String(++uid) }; state.experts.push(expert); listeners.experts?.forEach(fn => fn()); return expert; },
    updateExpert(id, data) { Object.assign(state.experts.find(expert => expert.id === id), data); listeners.experts?.forEach(fn => fn()); },
  };
  const context = {
    store,
    document: { createElement(tag) { if (tag === 'div') proseReads++; return new Element(); } },
    Option: class { constructor(textContent, value) { Object.assign(this, { textContent, value }); } },
    window: { addEventListener(name, fn) { windowListeners[name] = fn; } },
    onModuleChange(fn) { moduleListener = fn; },
    api: async path => path === '/api/integrations' ? { ai: true } : response,
    getProjectId: () => null,
  };
  vm.createContext(context); vm.runInContext(source + '\nthis.initialise = initExpertsModule;', context); context.initialise(root);
  return {
    root, state, nodes, reads: () => proseReads,
    show() { root.hidden = false; moduleListener('experts'); },
    emit(name) { listeners[name]?.forEach(fn => fn()); },
    open(role) { windowListeners['inkfortress:expert']({ detail: { role } }); },
  };
}

test('hidden manuscript edits defer expert context work until the studio is shown', () => {
  const h = harness(); assert.equal(h.reads(), 0);
  for (let i = 0; i < 100; i++) { h.emit('meta'); h.emit('scenes'); }
  assert.equal(h.reads(), 0, 'Writing in another module must not traverse the manuscript');
  h.show(); assert.equal(h.reads(), 1); h.show(); assert.equal(h.reads(), 1, 'Clean context should stay cached');
  h.root.hidden = true; h.emit('scenes'); h.emit('entities'); assert.equal(h.reads(), 1);
  h.show(); assert.equal(h.reads(), 2, 'Return to the studio refreshes dirty context once');
});

test('untouched default briefs are not saved by navigation or changing expert roles', () => {
  const h = harness(); h.open('publicity'); h.open('launch'); h.show();
  h.nodes.get('[data-role]').value = 'marketing'; h.nodes.get('[data-role]').onchange();
  assert.equal(h.state.experts.length, 0);
});

test('manual input saves without blur and changing roles retains the previous brief role', () => {
  const h = harness(); h.open('publicity'); h.show();
  const output = h.nodes.get('[data-output]'); output.value = 'My press-kit draft'; output.events.input();
  assert.equal(h.state.experts.length, 1); assert.equal(h.state.experts[0].content, 'My press-kit draft');
  h.nodes.get('[data-role]').value = 'launch'; h.nodes.get('[data-role]').onchange();
  assert.equal(h.state.experts[0].role, 'publicity'); assert.equal(h.state.experts[0].content, 'My press-kit draft');
  assert.equal(h.state.experts.length, 1, 'The untouched new role is not an extra saved draft');
});

test('truncated provider output remains available and is clearly labelled partial', async () => {
  const h = harness({ content: 'The door opened and', model: 'test-provider', truncated: true }); h.show();
  await h.nodes.get('[data-generate]').onclick();
  assert.equal(h.nodes.get('[data-output]').value, 'The door opened and');
  assert.equal(h.state.experts.at(-1).content, 'The door opened and');
  assert.match(h.nodes.get('[data-message]').textContent, /Partial proposal.*not a finished scene or chapter/);
  assert.equal(h.state.scenes[0].contentHTML, '<p>Original scene</p>');
});
