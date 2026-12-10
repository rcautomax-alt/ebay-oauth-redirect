/**
 * APP ENTRY — wires state, analysis, 2D plan, 3D scene and panels.
 */
import { Store } from './state.js';
import { buildGeometry, clone } from './geometry.js';
import { scoreLayout, optimize } from './optimizer.js';
import { tryMove, tryRotate, snapPosition, fits, clampToBounds } from './collision.js';
import { footprint, label } from './furniture.js';
import { preferredLayout } from './layouts.js';
import { Plan2D, exportPlanPNG } from './render/plan2d.js';
import { Scene3D } from './render/scene3d.js';
import { itemPanel, spacePanel, layoutsPanel, settingsPanel } from './ui/panels.js';

const $ = (id) => document.getElementById(id);
const store = new Store();
const opts = { showClearances: true, snapGrid: true, snapWalls: true, structureLocked: true };
let geometry = buildGeometry(store.state.settings);
let analysis = null;
let view = 'plan';
let tab = 'item';
let suggestions = [];
let optimizing = null;
let dragSnap = null;

window.__planner = { store, get geometry() { return geometry; }, get analysis() { return analysis; }, get suggestions() { return suggestions; } };

/* ---------------- analysis ---------------- */
let analysisTimer = null, lastAnalysis = 0;
function analyze(now = false) {
  clearTimeout(analysisTimer);
  const run = () => {
    analysis = scoreLayout(geometry, store.state.items);
    lastAnalysis = performance.now();
    plan.invalidate();
    scene.syncOverlay(geometry, analysis, opts.showClearances);
    renderHud(); renderPanels();
  };
  if (now) run();
  else analysisTimer = setTimeout(run, Math.max(0, 140 - (performance.now() - lastAnalysis)));
}

/* ---------------- views ---------------- */
const app = {
  store, opts,
  getGeometry: () => geometry,
  getAnalysis: () => analysis,
  onSelect: (id) => { store.select(id); if (id) showTab('item'); },
  onDragStart: () => { dragSnap = store.snapshot(); },
  onDragMove: (id, nx, ny) => {
    const it = store.item(id);
    const snapped = snapPosition(it, nx, ny, store.state.items, geometry, { grid: opts.snapGrid, walls: opts.snapWalls });
    const r = tryMove(store.state.items, id, snapped.cx, snapped.cy, geometry);
    if (r.moved) store.transient((s) => { const t = s.items.find((i) => i.id === id); t.cx = r.cx; t.cy = r.cy; s.layoutName = 'Custom (unsaved)'; });
  },
  onDragEnd: (id, moved) => { if (moved && dragSnap) store.pushHistory(dragSnap); dragSnap = null; analyze(true); },
  onRotate: (id, delta) => rotate(id, delta),
};
const plan = new Plan2D($('plan'), app);
const scene = new Scene3D($('three'), app);
scene.buildStructure(geometry);
scene.syncFurniture(store.state.items, store.state.selected);
window.__planner.scene = scene; window.__planner.plan = plan;

store.subscribe((state, reason) => {
  if (['settings', 'undo', 'redo', 'import'].includes(reason)) {
    const g = buildGeometry(state.settings);
    if (JSON.stringify(g.settings) !== JSON.stringify(geometry.settings)) { geometry = g; scene.buildStructure(geometry); }
  }
  scene.syncFurniture(state.items, state.selected);
  plan.invalidate();
  if (reason === 'select') { renderPanels(); return; }
  analyze(reason !== 'drag');
  updateButtons();
});

function setView(v) {
  view = v;
  for (const b of $('viewSeg').children) b.classList.toggle('on', b.dataset.view === v);
  $('plan').hidden = v !== 'plan';
  $('three').hidden = v === 'plan';
  $('walkHelp').hidden = $('joystick').hidden = v !== 'walk';
  if (v !== 'plan') scene.setMode(v);
  else plan.resize();
  scene.resize();
}

/* ---------------- actions ---------------- */
function toast(msg, ms = 2600) {
  const t = $('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.timer); toast.timer = setTimeout(() => { t.hidden = true; }, ms);
}
function rotate(id, delta) {
  const r = tryRotate(store.state.items, id, delta, geometry);
  if (!r) return toast(`Not enough room to rotate the ${label(store.item(id))} here.`);
  store.commit((s) => { const i = s.items.findIndex((x) => x.id === id); s.items[i] = r; s.layoutName = 'Custom (unsaved)'; }, 'rotate');
}
function nudge(id, dx, dy) {
  const it = store.item(id);
  const r = tryMove(store.state.items, id, it.cx + dx, it.cy + dy, geometry);
  if (!r.moved) return toast('Blocked — that would overlap another piece or a wall.');
  store.commit((s) => { const t = s.items.find((i) => i.id === id); t.cx = r.cx; t.cy = r.cy; s.layoutName = 'Custom (unsaved)'; }, 'move');
}
function setDim(id, key, value) {
  if (!(value > 0)) return;
  const it = store.item(id);
  let cand = clampToBounds({ ...clone(it), dims: { ...it.dims, [key]: value } }, geometry);
  if (!fits(cand, store.state.items, geometry)) {
    renderPanels();
    return toast(`A ${key} of ${value}″ would overlap another piece or a wall — move it first.`);
  }
  store.commit((s) => { const i = s.items.findIndex((x) => x.id === id); s.items[i] = cand; }, 'dims');
}
function setPos(id, axis, edge) {
  const it = store.item(id), f = footprint(it);
  const nx = axis === 'x' ? edge + (f.x1 - f.x0) / 2 : it.cx;
  const ny = axis === 'y' ? edge + (f.y1 - f.y0) / 2 : it.cy;
  const cand = clampToBounds({ ...it, cx: nx, cy: ny }, geometry);
  if (!fits(cand, store.state.items, geometry)) { renderPanels(); return toast('That position overlaps another piece.'); }
  store.commit((s) => { const t = s.items.find((i) => i.id === id); t.cx = cand.cx; t.cy = cand.cy; s.layoutName = 'Custom (unsaved)'; }, 'move');
}
function setSetting(path, value) {
  if (opts.structureLocked) return;
  if (!Number.isFinite(value)) return;
  store.commit((s) => {
    const keys = path.split('.'); let o = s.settings;
    while (keys.length > 1) o = o[keys.shift()];
    o[keys[0]] = value;
  }, 'settings');
}
function download(name, href) {
  const a = document.createElement('a'); a.href = href; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
}
const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');

async function runOptimizer() {
  optimizing = 0; renderPanels();
  const res = await optimize(geometry, store.state.items, {
    iterations: 1200, count: 4, seed: (Date.now() & 0xffff) || 7,
    onProgress: (p) => { optimizing = p; if (tab === 'layouts') renderPanels(); },
  });
  const plan0 = { name: 'Your plan (tuned)', items: preferredLayout().map((i) => ({ ...i, dims: store.item(i.id).dims, options: i.type === 'desk' ? i.options : store.item(i.id).options })) };
  plan0.score = scoreLayout(geometry, plan0.items);
  suggestions = [plan0, ...res.map((r, i) => ({ name: `Option ${String.fromCharCode(66 + i)}`, items: r.items, score: r.score }))];
  if (!plan0.score.viable) suggestions.shift();
  optimizing = null; renderPanels();
  toast(`Found ${res.length} alternative arrangements.`);
}

/* ---------------- panels ---------------- */
function showTab(t) {
  tab = t;
  for (const b of $('tabs').children) b.classList.toggle('on', b.dataset.tab === t);
  for (const id of ['item', 'space', 'layouts', 'settings']) $(`tab-${id}`).hidden = id !== t;
  renderPanels();
}
function renderPanels() {
  const el = $(`tab-${tab}`);
  if (el.contains(document.activeElement) && document.activeElement.tagName === 'INPUT' && document.activeElement.type !== 'checkbox') return;
  const st = store.state;
  if (tab === 'item') el.innerHTML = itemPanel(st, geometry, analysis);
  if (tab === 'space') el.innerHTML = spacePanel(st, geometry, analysis, opts);
  if (tab === 'layouts') el.innerHTML = layoutsPanel(st, store.saved, suggestions, optimizing, analysis);
  if (tab === 'settings') el.innerHTML = settingsPanel(st, opts);
}
function renderHud() {
  if (!analysis) return;
  const m = analysis.metrics, v = analysis.validation;
  const tight = Math.min(...m.walkways.filter((w) => w.reachable).map((w) => w.width));
  const problems = v.collisions.length + v.outOfBounds.length + v.blocked.length;
  const c = (w) => (w < 24 ? 'v-bad' : w < 30 ? 'v-warn' : 'v-good');
  const name = String(store.state.layoutName || '').replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
  $('hud').innerHTML = `<b>${name}</b> · score <b>${analysis.total}</b>/100<br>
    Tightest walkway <span class="${c(tight)}">${tight}″</span> · bed sides ${m.bedSides.map((s) => `<span class="${c(s.available)}">${s.available >= 999 ? 'open' : s.available + '″'}</span>`).join(' / ')}<br>
    ${problems ? `<span class="v-bad">⚠ ${problems} problem(s) — see Space tab</span>` : '<span class="v-good">✓ No collisions · doorways clear</span>'}`;
}
function updateButtons() {
  $('btnUndo').disabled = !store.canUndo;
  $('btnRedo').disabled = !store.canRedo;
}

/* ---------------- events ---------------- */
$('viewSeg').addEventListener('click', (e) => { const v = e.target.closest('button')?.dataset.view; if (v) setView(v); });
$('tabs').addEventListener('click', (e) => { const t = e.target.closest('button')?.dataset.tab; if (t) showTab(t); });
$('wallMode').addEventListener('change', (e) => scene.setWallMode(e.target.value));
$('btnUndo').onclick = () => store.undo();
$('btnRedo').onclick = () => store.redo();
$('btnRotL').onclick = () => store.state.selected ? rotate(store.state.selected, -90) : toast('Select a piece first.');
$('btnRotR').onclick = () => store.state.selected ? rotate(store.state.selected, 90) : toast('Select a piece first.');
$('btnFit').onclick = () => (view === 'plan' ? plan.fit() : scene.resetView());
$('btnPng').onclick = () => {
  if (view === 'plan') download(`floor-plan-${stamp()}.png`, exportPlanPNG(geometry, store.state, analysis, { title: `Bedroom floor plan — ${store.state.layoutName}` }));
  else download(`bedroom-3d-${view}-${stamp()}.png`, scene.toPNG());
};
$('btnPhoto').onclick = () => {
  if (view === 'plan') setView('walk');
  toast('Rendering photo…');
  setTimeout(() => download(`bedroom-photo-${stamp()}.png`, scene.renderPhoto({ interior: view === 'walk', width: 2400, height: 1500 })), 60);
};
$('btnPanel').onclick = () => { $('panel').classList.toggle('collapsed'); setTimeout(() => { plan.resize(); scene.resize(); }, 50); };

const panel = $('panel');
panel.addEventListener('click', (e) => {
  const b = e.target.closest('[data-action]'); if (!b) return;
  const a = b.dataset.action, sel = store.state.selected;
  if (a === 'select') store.select(b.dataset.id);
  if (a === 'deselect') store.select(null);
  if (a === 'rot') rotate(sel, +b.dataset.delta);
  if (a === 'returnSide') {
    const it = store.item(sel);
    const cand = { ...clone(it), options: { ...it.options, returnSide: b.dataset.side } };
    if (!fits(cand, store.state.items, geometry)) return toast('No room for the return on that side here.');
    store.commit((s) => { s.items[s.items.findIndex((x) => x.id === sel)] = cand; }, 'dims');
  }
  if (a === 'optimize') runOptimizer();
  if (a === 'reset') { store.resetFurniture(); toast('Furniture reset to your original preferred layout.'); }
  if (a === 'applySuggestion') { const s = suggestions[+b.dataset.idx]; store.loadLayout(s.name, s.items); }
  if (a === 'save') {
    const name = $('saveName').value.trim() || `Layout ${new Date().toLocaleString()}`;
    store.saveLayout(name); renderPanels(); toast(`Saved “${name}”.`);
  }
  if (a === 'load') store.loadLayout(b.dataset.name);
  if (a === 'delete' && confirm(`Delete “${b.dataset.name}”?`)) { store.deleteLayout(b.dataset.name); renderPanels(); }
  if (a === 'hinge') setSettingStr('exteriorDoor.hinge', b.dataset.side);
  if (a === 'resetMeasurements' && confirm('Reset all estimated measurements to defaults?')) store.resetMeasurements();
  if (a === 'exportPlan') download(`floor-plan-${stamp()}.png`, exportPlanPNG(geometry, store.state, analysis, { title: `Bedroom floor plan — ${store.state.layoutName}` }));
  if (a === 'export3d') {
    if (view === 'plan') { setView('orbit'); requestAnimationFrame(() => requestAnimationFrame(() => download(`bedroom-3d-${stamp()}.png`, scene.toPNG()))); }
    else download(`bedroom-3d-${view}-${stamp()}.png`, scene.toPNG());
  }
  if (a === 'exportJson') download(`bedroom-config-${stamp()}.json`, URL.createObjectURL(new Blob([store.exportJSON()], { type: 'application/json' })));
  if (a === 'importJson') $('fileImport').click();
  if (a === 'clearStorage' && confirm('Clear the autosave and all saved layouts in this browser?')) {
    localStorage.removeItem('bedroomPlanner.v1'); store.saved = {}; renderPanels(); toast('Browser data cleared.');
  }
});
function setSettingStr(path, value) {
  if (opts.structureLocked) return;
  store.commit((s) => { const [a, b] = path.split('.'); s.settings[a][b] = value; }, 'settings');
}
panel.addEventListener('change', (e) => {
  const t = e.target, a = t.dataset.action, sel = store.state.selected;
  if (a === 'dim') setDim(sel, t.dataset.key, parseFloat(t.value));
  if (a === 'pos') setPos(sel, t.dataset.axis, parseFloat(t.value));
  if (a === 'setting') setSetting(t.dataset.key, parseFloat(t.value));
  if (a === 'overlay') { opts.showClearances = t.checked; scene.syncOverlay(geometry, analysis, opts.showClearances); plan.invalidate(); }
  if (a === 'lock') { opts.structureLocked = t.checked; renderPanels(); toast(t.checked ? 'Structure locked.' : 'Structure unlocked — edit carefully.'); }
  if (a === 'snapGrid') opts.snapGrid = t.checked;
  if (a === 'snapWalls') opts.snapWalls = t.checked;
  // re-render after the input loses focus
  setTimeout(renderPanels, 0);
});
panel.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.target.blur(); });

$('fileImport').addEventListener('change', async (e) => {
  const f = e.target.files[0]; if (!f) return;
  try { store.importJSON(await f.text()); toast('Configuration imported.'); }
  catch (err) { alert(`Import failed:\n${err.message}`); }
  e.target.value = '';
});

window.addEventListener('keydown', (e) => {
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? store.redo() : store.undo(); return; }
  if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); store.redo(); return; }
  if (view === 'walk') return;
  const sel = store.state.selected;
  if (e.key === 'Escape') store.select(null);
  if (!sel) return;
  if (e.key === 'r' || e.key === 'R') rotate(sel, e.shiftKey ? -90 : 90);
  const step = e.shiftKey ? 6 : 1;
  const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
  if (d) { e.preventDefault(); nudge(sel, ...d); }
});

// Touch walk pad
for (const b of $('joystick').querySelectorAll('button')) {
  const v = { f: [1, 0], b: [-1, 0], l: [0, 0, 1], r: [0, 0, -1] }[b.dataset.move];
  const start = (e) => {
    e.preventDefault();
    if (v[2]) { scene.walkTurn = v[2]; } else scene.setWalkInput(v[0], v[1]);
  };
  const stop = () => { scene.setWalkInput(0, 0); scene.walkTurn = 0; };
  b.addEventListener('pointerdown', start);
  b.addEventListener('pointerup', stop); b.addEventListener('pointerleave', stop); b.addEventListener('pointercancel', stop);
}
const _step = scene.stepWalk.bind(scene);
scene.stepWalk = (dt) => { if (scene.walkTurn) scene.walk.yaw += scene.walkTurn * dt * 1.6; _step(dt); };

window.addEventListener('resize', () => plan.resize());
new ResizeObserver(() => plan.resize()).observe($('viewport'));

/* ---------------- boot ---------------- */
plan.resize();
setView('plan');
analyze(true);
updateButtons();
// Pre-compute suggested arrangements in the background
setTimeout(runOptimizer, 800);
