/**
 * InkFortress entrypoint. Mounts all four modules once — they live for
 * the whole session; navigation only toggles visibility. One store,
 * zero reloads, zero context switching.
 */
import { store } from './state/store.js';
import { seedIfEmpty } from './state/seed.js';
import { initShell, switchModule } from './shell/shell.js';
import { initPlanModule } from './modules/plan.js';
import { initPlotModule } from './modules/plot.js';
import { initWriteModule } from './modules/write.js';
import { initEditModule } from './modules/edit.js';

seedIfEmpty();
initShell();

initPlanModule(document.getElementById('module-plan'));
initPlotModule(document.getElementById('module-plot'));
initWriteModule(document.getElementById('module-write'));
initEditModule(document.getElementById('module-edit'));

switchModule('write');

// Introspection handle for the closed-loop UX auditor (verify/ux_audit.mjs).
window.__IF_STORE = store;
