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
    btn.tabIndex = active ? 0 : -1;
  });
  moduleListeners.forEach((fn) => fn(name));
  setMobileNavigation(false);
}

function setMobileNavigation(open) {
  const nav=document.getElementById('shell-nav'), toggle=document.getElementById('mobile-menu');
  if (!nav || !toggle) return;
  const mobile=window.matchMedia('(max-width: 800px)').matches;
  const restore=mobile && !open && nav.contains(document.activeElement);
  nav.classList.toggle('mobile-open',open);
  nav.inert=mobile && !open;
  toggle.setAttribute('aria-expanded',String(mobile && open));
  toggle.setAttribute('aria-label',open?'Close navigation':'Open navigation');
  if(restore)toggle.focus();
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
    btn.id = `nav-${btn.dataset.module}`;
    btn.setAttribute('aria-controls', `module-${btn.dataset.module}`);
    const panel=document.getElementById(`module-${btn.dataset.module}`);
    panel?.setAttribute('role','tabpanel'); panel?.setAttribute('aria-labelledby',btn.id);
    btn.addEventListener('click', () => { switchModule(btn.dataset.module); setMobileNavigation(false); });
    btn.addEventListener('keydown',event=>{
      if(!['ArrowDown','ArrowUp','Home','End'].includes(event.key))return;
      event.preventDefault(); const buttons=[...document.querySelectorAll('.nav-btn')], index=buttons.indexOf(btn);
      const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:(index+(event.key==='ArrowDown'?1:-1)+buttons.length)%buttons.length;
      // Manual tab activation keeps the mobile menu open until Enter or Space.
      buttons.forEach((button,i)=>button.tabIndex=i===next?0:-1); buttons[next].focus();
    });
  });
  document.addEventListener('keydown', (e) => {
    const inField = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)
      || document.activeElement?.isContentEditable;
    if (!inField && ['1', '2', '3', '4'].includes(e.key)) {
      switchModule(MODULES[Number(e.key) - 1]);
    }
    if (e.key === 'F9') { e.preventDefault(); setFocusMode(!isFocusMode()); }
    if (e.key === 'Escape') {
      setMobileNavigation(false);
      if (isQuickRefOpen()) closeQuickRef();
      else if (isFocusMode()) setFocusMode(false);
    }
  });
  document.getElementById('focus-toggle').addEventListener('click', () => setFocusMode(!isFocusMode()));
  document.querySelector('.module-nav')?.setAttribute('aria-orientation','vertical');
  const mobileMenu=document.getElementById('mobile-menu');
  mobileMenu?.setAttribute('aria-controls','shell-nav');
  mobileMenu?.addEventListener('click',()=>{const open=!document.getElementById('shell-nav').classList.contains('mobile-open');setMobileNavigation(open);if(open)document.querySelector('.nav-btn.active')?.focus();});
  window.matchMedia('(max-width: 800px)').addEventListener('change',()=>setMobileNavigation(false));
  setMobileNavigation(false);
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
