/**
 * APP STATE — furniture items + structural settings, with undo/redo,
 * named saved layouts (localStorage) and JSON import/export.
 * Structural settings and furniture are separate: moving furniture never
 * touches `settings`.
 */
import { mergeSettings, clone } from './geometry.js';
import { preferredLayout } from './layouts.js';
import { checkInventory } from './furniture.js';
import { FURNITURE_TYPES, INVENTORY, FORBIDDEN_ITEMS } from './config.js';

const STORAGE_KEY = 'bedroomPlanner.v1';
const HISTORY_LIMIT = 150;

export class Store {
  constructor(storage = globalThis.localStorage) {
    this.storage = storage;
    this.listeners = new Set();
    this.undoStack = [];
    this.redoStack = [];
    this.state = { settings: mergeSettings(), items: preferredLayout(), selected: null, layoutName: 'Your plan (tuned)' };
    this.saved = {};
    this.load();
  }

  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(reason) { for (const fn of this.listeners) fn(this.state, reason); }

  snapshot() { return JSON.stringify({ settings: this.state.settings, items: this.state.items }); }
  restore(snap) { const s = JSON.parse(snap); this.state.settings = s.settings; this.state.items = s.items; }

  /** Record history then apply a change. */
  commit(mutator, reason = 'edit') {
    const before = this.snapshot();
    mutator(this.state);
    if (this.snapshot() === before) { this.emit(reason); return false; }
    this.undoStack.push(before);
    if (this.undoStack.length > HISTORY_LIMIT) this.undoStack.shift();
    this.redoStack = [];
    this.persist();
    this.emit(reason);
    return true;
  }
  /** Record a snapshot taken earlier (e.g. at drag start). */
  pushHistory(before) {
    if (before === this.snapshot()) return;
    this.undoStack.push(before);
    this.redoStack = [];
    this.persist();
  }
  /** Apply without history (live drag). */
  transient(mutator, reason = 'drag') { mutator(this.state); this.emit(reason); }

  undo() {
    if (!this.undoStack.length) return false;
    this.redoStack.push(this.snapshot());
    this.restore(this.undoStack.pop());
    this.persist(); this.emit('undo'); return true;
  }
  redo() {
    if (!this.redoStack.length) return false;
    this.undoStack.push(this.snapshot());
    this.restore(this.redoStack.pop());
    this.persist(); this.emit('redo'); return true;
  }
  get canUndo() { return this.undoStack.length > 0; }
  get canRedo() { return this.redoStack.length > 0; }

  select(id) { this.state.selected = id; this.emit('select'); }
  item(id) { return this.state.items.find((i) => i.id === id); }

  resetFurniture() {
    this.commit((s) => { s.items = preferredLayout(); s.layoutName = 'Your plan (tuned)'; }, 'reset');
  }
  resetMeasurements() {
    this.commit((s) => { s.settings = mergeSettings(); }, 'settings');
  }

  /* ---------- saved layouts ---------- */
  saveLayout(name) {
    this.saved[name] = { items: clone(this.state.items), savedAt: new Date().toISOString() };
    this.state.layoutName = name;
    this.persist(); this.emit('saved');
  }
  loadLayout(name, items = null) {
    const src = items || this.saved[name]?.items;
    if (!src) return false;
    this.commit((s) => { s.items = mergeItemsWithTemplate(clone(src)); s.layoutName = name; }, 'load');
    return true;
  }
  deleteLayout(name) { delete this.saved[name]; this.persist(); this.emit('saved'); }

  /* ---------- persistence ---------- */
  persist() {
    if (!this.storage) return;
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify({ settings: this.state.settings, items: this.state.items, saved: this.saved, layoutName: this.state.layoutName }));
    } catch { /* storage full or unavailable */ }
  }
  load() {
    if (!this.storage) return;
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) return;
      const d = JSON.parse(raw);
      const v = validateImport(d);
      if (!v.ok) return;
      this.state.settings = mergeSettings(d.settings);
      this.state.items = mergeItemsWithTemplate(d.items);
      this.saved = d.saved || {};
      this.state.layoutName = d.layoutName || 'Restored';
    } catch { /* ignore corrupt storage */ }
  }

  exportJSON() {
    return JSON.stringify({
      app: 'bedroom-planner', version: 1, units: 'inches', exportedAt: new Date().toISOString(),
      settings: this.state.settings, items: this.state.items, savedLayouts: this.saved,
    }, null, 2);
  }
  importJSON(text) {
    const d = JSON.parse(text);
    const v = validateImport(d);
    if (!v.ok) throw new Error(v.errors.join('\n'));
    this.commit((s) => {
      s.settings = mergeSettings(d.settings);
      s.items = mergeItemsWithTemplate(d.items);
      s.layoutName = 'Imported';
    }, 'import');
    if (d.savedLayouts) { Object.assign(this.saved, d.savedLayouts); this.persist(); }
  }
}

/** Fill in any missing dims/options from the furniture definitions. */
export function mergeItemsWithTemplate(items) {
  return items.map((it) => {
    const def = FURNITURE_TYPES[it.type];
    return { ...it, id: it.type, dims: { ...clone(def.dims), ...(it.dims || {}) }, options: { ...clone(def.options || {}), ...(it.options || {}) } };
  });
}

export function validateImport(d) {
  const errors = [];
  if (!d || typeof d !== 'object') return { ok: false, errors: ['Not a JSON object'] };
  if (!Array.isArray(d.items)) errors.push('Missing "items" array');
  else {
    for (const it of d.items) {
      if (FORBIDDEN_ITEMS.includes(it.type)) errors.push(`"${it.type}" is not allowed in this room`);
      else if (!INVENTORY.includes(it.type)) errors.push(`Unknown furniture type "${it.type}"`);
      for (const k of ['cx', 'cy', 'rot']) if (typeof it[k] !== 'number' || !Number.isFinite(it[k])) errors.push(`${it.type}: bad ${k}`);
    }
    if (!errors.length) errors.push(...checkInventory(d.items));
  }
  return { ok: errors.length === 0, errors };
}
