/**
 * Global Author Shell — module switching, focus mode, save indicator,
 * daily-goal rail widget, Quick-Ref side panel, toasts.
 *
 * Zero context switching: all four modules are mounted once and stay
 * mounted; switching toggles [hidden]. Nothing is torn down, so the
 * manuscript caret, scroll positions, and undo history all survive.
 */
import { store } from '../state/store.js';
import { renderEntityEditor, patchEntityEditor } from './entityEditor.js';

const MODULES = ['plan', 'plot', 'write', 'edit', 'desk', 'experts', 'publish', 'launch', 'sell'];
let activeModule = null;
const moduleListeners = new Set(); // fn(moduleName)

export function onModuleChange(fn) { moduleListeners.add(fn); }

export function switchModule(name) {
  if (!MODULES.includes(name) || name === activeModule) return;
  activeModule = name;
  try { sessionStorage.setItem('inkfortress.module', name); } catch {}
  document.querySelectorAll('.module').forEach((el) => {
    el.hidden = el.dataset.module !== name;
  });
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    const active = btn.dataset.module === name;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  moduleListeners.forEach((fn) => fn(name));
  document.getElementById('shell-nav')?.classList.remove('mobile-open');
}

export function currentModule() { return activeModule; }

// ── Focus mode ───────────────────────────────────────────────
export function setFocusMode(on) {
  document.body.classList.toggle('focus-mode', on);
  document.getElementById('focus-toggle')?.classList.toggle('active', on);
}
export const isFocusMode = () => document.body.classList.contains('focus-mode');

// ── Toasts ───────────────────────────────────────────────────
export function toast(message, { gold = false, ms = 2600 } = {}) {
  const dock = document.getElementById('toast-dock');
  const el = document.createElement('div');
  el.className = `toast${gold ? ' gold' : ''}`;
  el.textContent = message;
  dock.appendChild(el);
  setTimeout(() => el.remove(), ms);
}

// ── Quick-Ref panel ──────────────────────────────────────────
let quickRefEntityId = null;
let restoreFocus = null; // set by write module: restores manuscript caret

export function setQuickRefFocusRestorer(fn) { restoreFocus = fn; }

export function openQuickRef(entityId) {
  quickRefEntityId = entityId;
  const panel = document.getElementById('quickref');
  panel.hidden = false;
  panel.innerHTML = `
    <div class="quickref-head">
      <h3>Story Bible · Quick Ref</h3>
      <button class="icon-btn" id="quickref-close" title="Close (Esc)">✕</button>
    </div>
    <div class="quickref-body" id="quickref-body"></div>`;
  renderEntityEditor(panel.querySelector('#quickref-body'), entityId, { compact: true });
  panel.querySelector('#quickref-close').addEventListener('click', closeQuickRef);
  requestAnimationFrame(() => panel.classList.add('open'));
}

export function closeQuickRef() {
  const panel = document.getElementById('quickref');
  if (panel.hidden) return;
  panel.classList.remove('open');
  quickRefEntityId = null;
  setTimeout(() => { if (!quickRefEntityId) panel.hidden = true; }, 340);
  // Hand the caret straight back to the manuscript — flow preserved.
  if (currentModule() === 'write') restoreFocus?.();
}

export const isQuickRefOpen = () => quickRefEntityId !== null;

// ── Shell init ───────────────────────────────────────────────
export function initShell() {
  // Nav buttons + keyboard shortcuts
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchModule(btn.dataset.module));
  });
  document.addEventListener('keydown', (e) => {
    const inField = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)
      || document.activeElement?.isContentEditable;
    if (!inField && ['1', '2', '3', '4'].includes(e.key)) {
      switchModule(MODULES[Number(e.key) - 1]);
    }
    if (e.key === 'F9') { e.preventDefault(); setFocusMode(!isFocusMode()); }
    if (e.key === 'Escape') {
      if (isQuickRefOpen()) closeQuickRef();
      else if (isFocusMode()) setFocusMode(false);
    }
  });
  document.getElementById('focus-toggle').addEventListener('click', () => setFocusMode(!isFocusMode()));
  document.getElementById('mobile-menu')?.addEventListener('click', () => document.getElementById('shell-nav').classList.toggle('mobile-open'));
  window.addEventListener('inkfortress:open-scene', () => switchModule('write'));
  window.addEventListener('inkfortress:expert', () => switchModule('experts'));

  // Project title
  const title = document.getElementById('project-title');
  title.value = store.state.meta.title;
  title.addEventListener('input', () => {
    store.commit('meta', (s) => { s.meta.title = title.value; });
  });

  // Save indicator
  const saveEl = document.getElementById('save-indicator');
  store.onSaveState = (state) => {
    saveEl.dataset.state = state;
    saveEl.textContent = { dirty: 'saving…', saved: 'saved', error: 'save failed' }[state];
  };

  // Global word count + daily goal rail widget
  const renderStats = () => {
    const total = store.manuscriptWordCount();
    document.getElementById('topbar-wordcount').textContent =
      `${total.toLocaleString()} words`;
    const { wordsToday, dailyGoal } = store.state.meta;
    const pct = Math.min(100, Math.round((wordsToday / Math.max(1, dailyGoal)) * 100));
    document.getElementById('global-progress').innerHTML = `
      <span>Today · ${wordsToday.toLocaleString()} / ${dailyGoal.toLocaleString()}</span>
      <div class="bar"><i style="width:${pct}%"></i></div>`;
  };
  store.on('scenes', renderStats);
  store.on('meta', renderStats);
  renderStats();

  store.on('project', closeQuickRef);

  // Keep an open Quick-Ref in sync when the same entity changes elsewhere
  store.on('entities', (_, payload) => {
    if (quickRefEntityId && payload?.id === quickRefEntityId) {
      if (payload.action === 'delete') closeQuickRef();
      else patchEntityEditor(document.getElementById('quickref'), quickRefEntityId);
    }
  });

  // Reload sentinel used by the UX audit to prove the SPA never reloads.
  window.__INKFORTRESS_SPA = { bootedAt: performance.now(), switchModule, openQuickRef };
}
