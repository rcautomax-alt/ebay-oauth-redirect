/**
 * SIDE PANEL RENDERERS — return HTML strings; main.js wires the events via
 * data-action attributes (event delegation).
 */
import { FURNITURE_TYPES, MEASUREMENT_STATUS, ROOMS, ADJOINING_DOORWAY, PLANNING, CONFIRMED } from '../config.js';
import { footprint, label, checkInventory } from '../furniture.js';
import { itemGaps, sideName, widthClass } from '../clearance.js';
import { WEIGHTS, CRITERIA_LABELS, describeArrangement } from '../optimizer.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n1 = (v) => (Math.round(v * 10) / 10).toString();
const inch = (v) => (v >= 999 ? 'open' : `${n1(v)}″`);
const cls = (w) => `v-${widthClass(w)}`;
const badge = (status) => `<span class="badge ${status}">${status === CONFIRMED ? 'confirmed' : 'estimated'}</span>`;

const DIM_DEFAULT_LABELS = { w: 'Width', d: 'Depth', h: 'Height' };

export function itemPanel(state, geometry, analysis) {
  const it = state.items.find((i) => i.id === state.selected);
  const inv = checkInventory(state.items);
  if (!it) {
    return `
      <h2>Furniture</h2>
      <p class="muted">Tap or click a piece in the plan or 3D view to select it, then drag to move. Double-click (plan) or press <b>R</b> to rotate 90°. Arrow keys nudge 1″ (Shift = 6″).</p>
      <div class="list">${state.items.map((i) => `
        <button class="itembtn" data-action="select" data-id="${i.id}"><span>${esc(label(i))}</span><span class="muted">${n1(i.dims.w)}″ × ${n1(i.dims.d)}″</span></button>`).join('')}
      </div>
      <h3>Inventory check</h3>
      ${inv.length ? inv.map((p) => `<div class="issue">${esc(p)}</div>`).join('') : `<div class="ok">✓ Exactly one of each item (${state.items.length} pieces). No Peloton. Dresser mirror attached.</div>`}`;
  }
  const def = FURNITURE_TYPES[it.type];
  const f = footprint(it);
  const gaps = itemGaps(it, geometry, state.items);
  const dimRows = Object.keys(it.dims).map((k) => {
    const lbl = def.dimLabels?.[k] || DIM_DEFAULT_LABELS[k] || k;
    const st = def.status?.[k] || 'estimated';
    return `<div class="row"><label>${esc(lbl)} ${badge(st)}</label><input type="number" step="0.5" min="0.5" data-action="dim" data-key="${k}" value="${n1(it.dims[k])}"></div>`;
  }).join('');
  const fr = analysis?.metrics?.fronts?.find((x) => x.id === it.id);
  return `
    <h2>${esc(label(it))}</h2>
    <div class="muted">Footprint X ${n1(f.x0)}–${n1(f.x1)}, Y ${n1(f.y0)}–${n1(f.y1)} · facing ${['entrance', 'left wall', 'window', 'right wall'][it.rot / 90]}</div>
    <div class="btns">
      <button data-action="rot" data-delta="-90">⟲ 90°</button>
      <button data-action="rot" data-delta="90">⟳ 90°</button>
      <button data-action="deselect">Done</button>
    </div>
    ${it.type === 'desk' ? `<div class="row"><label>Return side (when seated)</label>
      <button data-action="returnSide" data-side="left" ${it.options.returnSide === 'left' ? 'class="primary"' : ''}>Left</button>
      <button data-action="returnSide" data-side="right" ${it.options.returnSide === 'right' ? 'class="primary"' : ''}>Right</button></div>
      <div class="muted">Walmart item 5324111696 couldn't be retrieved here — desk depth/return values are typical estimates. Measure and update.</div>` : ''}
    ${it.type === 'dresser' ? `<div class="ok">Mirror is attached to the dresser and moves with it.</div>` : ''}
    <h3>Position (inches)</h3>
    <div class="row"><label>Left edge (X from left wall)</label><input type="number" step="0.5" data-action="pos" data-axis="x" value="${n1(f.x0)}"></div>
    <div class="row"><label>Top edge (Y from window wall)</label><input type="number" step="0.5" data-action="pos" data-axis="y" value="${n1(f.y0)}"></div>
    <h3>Dimensions</h3>
    ${dimRows}
    <h3>Clearances from this piece</h3>
    <div class="kv">${['up', 'down', 'left', 'right'].map((d) => {
      const g = gaps[d];
      if (!g.hit) return `<span>${sideName[d]}</span><span class="muted">open</span>`;
      return `<span>${sideName[d]} → ${esc(g.hit.name)}</span><span class="${g.gap === 0 ? 'muted' : cls(g.gap)}">${g.gap === 0 ? 'touching' : inch(g.gap)}</span>`;
    }).join('')}</div>
    ${fr ? `<div class="${fr.ok ? 'ok' : 'issue'}">${esc(fr.reason)}: needs ${fr.required}″, has ${inch(fr.available)}${fr.ok ? '' : ` (blocked by ${esc(fr.blockedBy)})`}</div>` : ''}
  `;
}

export function spacePanel(state, geometry, analysis, opts) {
  if (!analysis) return '<p class="muted">Analyzing…</p>';
  const m = analysis.metrics, v = analysis.validation;
  const issues = [];
  const L = (id) => FURNITURE_TYPES[id]?.label || id;
  for (const [a, b] of v.collisions) issues.push(`Collision: ${L(a)} overlaps ${L(b)}`);
  for (const id of v.outOfBounds) issues.push(`${L(id)} extends through a wall / outside the bedroom`);
  for (const b of v.blocked) issues.push(`${b.label} blocked by ${b.blockers.map(L).join(', ')}`);
  for (const w of v.windowConflicts) issues.push(`${L(w.item)} ${w.kind}`);
  for (const f of m.fronts) if (!f.ok) issues.push(`${f.label}: ${f.reason} needs ${f.required}″, only ${inch(f.available)}`);
  for (const w of m.walkways) if (w.width < PLANNING.minWalkway) issues.push(`Narrow walkway to ${w.label}: ${inch(w.width)}`);
  return `
    <div class="card"><div class="title"><span>Layout score</span><span class="score">${analysis.total}/100</span></div>
      ${scoreBars(analysis.breakdown)}
      <div class="muted" style="margin-top:6px">${analysis.viable ? '✓ Viable: no collisions, doorways open, key walkways ≥ 24″' : '✗ Not viable yet — see issues below'}</div>
    </div>
    <label class="switch"><input type="checkbox" data-action="overlay" ${opts.showClearances ? 'checked' : ''}> Show clearance overlays</label>
    <h3>Issues</h3>
    ${issues.length ? issues.map((s) => `<div class="issue">${esc(s)}</div>`).join('') : '<div class="ok">✓ No collisions, nothing through walls, all doorways clear.</div>'}
    <h3>Walkways from the entrance (narrowest point)</h3>
    <div class="kv">${m.walkways.map((w) => `<span title="${esc((w.bottleneck?.between || []).join(' ↔ '))}">${esc(w.label)}<br><span class="muted">${esc((w.bottleneck?.between || []).join(' ↔ '))}</span></span><span class="${cls(w.width)}">${w.reachable ? inch(w.width) : 'blocked'}</span>`).join('')}</div>
    <h3>Bed access</h3>
    <div class="kv">${m.bedSides.map((s) => `<span>${esc(s.label)}${s.blockedBy ? ` <span class="muted">(to ${esc(s.blockedBy)})</span>` : ''}</span><span class="${cls(s.available)}">${inch(s.available)}</span>`).join('')}</div>
    <h3>Drawers, chair & cabinet door</h3>
    <div class="kv">${m.fronts.map((f) => `<span>${esc(f.label)} <span class="muted">needs ${f.required}″</span></span><span class="${f.ok ? 'v-good' : 'v-bad'}">${inch(f.available)}</span>`).join('')}</div>
    ${m.tv ? `<h3>TV viewing (sitting up in bed)</h3>
    <div class="kv">
      <span>Distance to screen</span><span>${inch(m.tv.distance)} <span class="muted">(${n1(m.tv.distance / 12)} ft)</span></span>
      <span>Off-center angle</span><span class="${m.tv.offAxis <= 15 ? 'v-good' : m.tv.offAxis <= 30 ? 'v-warn' : 'v-bad'}">${n1(m.tv.offAxis)}°</span>
      <span>Screen center above eye level</span><span class="${Math.abs(m.tv.vertical) <= 15 ? 'v-good' : Math.abs(m.tv.vertical) <= 25 ? 'v-warn' : 'v-bad'}">${n1(m.tv.vertical)}°</span>
      <span>TV faces the bed</span><span>${m.tv.facesViewer ? '✓' : '✗'}</span>
    </div><div class="muted">Eye height in bed assumed ${PLANNING.eyeHeightInBed}″. Up to ~15° above eye level is comfortable.</div>` : ''}
    <h3>Floor</h3>
    <div class="kv"><span>Open bedroom floor</span><span>${m.openFloorPct}%</span></div>`;
}

export function scoreBars(b) {
  return `<div class="bars">${Object.keys(WEIGHTS).map((k) => `
    <span>${CRITERIA_LABELS[k]}</span><span class="bar"><i style="width:${b[k]}%;background:${b[k] >= 75 ? 'var(--good)' : b[k] >= 50 ? 'var(--warn)' : 'var(--bad)'}"></i></span><span>${b[k]}</span>`).join('')}</div>`;
}

export function layoutsPanel(state, saved, suggestions, optimizing, currentScore) {
  const savedNames = Object.keys(saved);
  return `
    <h2>Arrangements</h2>
    <div class="muted">Current: <b>${esc(state.layoutName || 'Unsaved')}</b>${currentScore ? ` · score ${currentScore.total}` : ''}</div>
    <h3>Suggested (auto-optimized)</h3>
    <div class="btns">
      <button class="primary" data-action="optimize" ${optimizing !== null ? 'disabled' : ''}>${optimizing !== null ? 'Optimizing…' : 'Find best arrangements'}</button>
      <button data-action="reset">Reset to original layout</button>
    </div>
    ${optimizing !== null ? `<div class="progress"><i style="width:${Math.round(optimizing * 100)}%"></i></div>` : ''}
    <div class="list">${suggestions.map((s, i) => `
      <div class="card ${s.name === state.layoutName ? 'active' : ''}">
        <div class="title"><span>${esc(s.name)}</span><span class="score">${s.score.total}</span></div>
        <div class="muted">${esc(describeArrangement(s.items))} · tightest walkway ${inch(s.score.metrics.minKeyWalkway)}</div>
        <details><summary class="muted">Score breakdown</summary>${scoreBars(s.score.breakdown)}</details>
        <div class="btns"><button data-action="applySuggestion" data-idx="${i}">${s.name === state.layoutName ? 'Re-apply' : 'Switch to this'}</button></div>
      </div>`).join('') || '<p class="muted">Run the optimizer to generate arrangements.</p>'}
    </div>
    <h3>Save current arrangement</h3>
    <div class="row"><input type="text" id="saveName" placeholder="Name (e.g. Desk by window)" value=""><button data-action="save">Save</button></div>
    <h3>Saved in this browser</h3>
    <div class="list">${savedNames.length ? savedNames.map((n) => `
      <div class="card ${n === state.layoutName ? 'active' : ''}"><div class="title"><span>${esc(n)}</span><span class="muted">${new Date(saved[n].savedAt).toLocaleDateString()}</span></div>
      <div class="btns"><button data-action="load" data-name="${esc(n)}">Load</button><button class="danger" data-action="delete" data-name="${esc(n)}">Delete</button></div></div>`).join('') : '<p class="muted">No saved arrangements yet.</p>'}
    </div>`;
}

const SETTINGS_FIELDS = [
  ['ceilingHeight', 'Ceiling height'],
  ['wallThickness', 'Wall thickness'],
  ['window.width', 'Window width'],
  ['window.height', 'Window height'],
  ['window.sillHeight', 'Window sill height'],
  ['window.centerX', 'Window center (X)'],
  ['adjoiningDoor.height', 'Adjoining doorway height'],
  ['bathDoor.start', 'Bath door start (Y)'],
  ['bathDoor.width', 'Bath door width'],
  ['bathDoor.height', 'Bath door height'],
  ['exteriorDoor.centerX', 'Exterior door center (X)'],
  ['exteriorDoor.width', 'Exterior door width'],
  ['exteriorDoor.height', 'Exterior door height'],
  ['floorTile', 'Floor tile size'],
];
export const getPath = (o, p) => p.split('.').reduce((a, k) => a?.[k], o);

export function settingsPanel(state, opts) {
  const s = state.settings, locked = opts.structureLocked;
  const fixed = (lbl, val, key) => `<div class="row"><label>${lbl} ${badge(MEASUREMENT_STATUS[key]?.status || CONFIRMED)}</label><input type="number" value="${val}" disabled></div>`;
  return `
    <h2>Measurements</h2>
    <label class="switch"><input type="checkbox" data-action="lock" ${locked ? 'checked' : ''}> 🔒 Structure locked (walls, window, doorways)</label>
    <p class="muted">Unlock to adjust estimated structural measurements. Confirmed room dimensions and the adjoining doorway are fixed.</p>
    <h3>Rooms (confirmed)</h3>
    ${fixed('Bedroom width', ROOMS.bedroom.x1 - ROOMS.bedroom.x0, 'rooms.bedroom')}
    ${fixed('Bedroom length', ROOMS.bedroom.y1 - ROOMS.bedroom.y0, 'rooms.bedroom')}
    ${fixed('Footprint length', ROOMS.footprint.y1 - ROOMS.footprint.y0, 'rooms.footprint')}
    ${fixed('Bathroom (W × L)', '80', 'rooms.bathroom')}
    ${fixed('Entry (W × L)', '52', 'rooms.entry')}
    ${fixed('Adjoining doorway start (Y)', ADJOINING_DOORWAY.start, 'adjoiningDoor.start')}
    ${fixed('Adjoining doorway width', ADJOINING_DOORWAY.width, 'adjoiningDoor.width')}
    <h3>Structure</h3>
    ${SETTINGS_FIELDS.map(([k, lbl]) => `<div class="row"><label>${lbl} ${badge(MEASUREMENT_STATUS[k]?.status || 'estimated')}</label>
      <input type="number" step="0.5" data-action="setting" data-key="${k}" value="${n1(getPath(s, k))}" ${locked ? 'disabled' : ''}></div>`).join('')}
    <div class="row"><label>Exterior door hinge side</label>
      <button data-action="hinge" data-side="left" ${s.exteriorDoor.hinge === 'left' ? 'class="primary"' : ''} ${locked ? 'disabled' : ''}>Left</button>
      <button data-action="hinge" data-side="right" ${s.exteriorDoor.hinge !== 'left' ? 'class="primary"' : ''} ${locked ? 'disabled' : ''}>Right</button></div>
    <div class="btns"><button data-action="resetMeasurements" ${locked ? 'disabled' : ''}>Reset measurements to defaults</button></div>
    <h3>Snapping</h3>
    <label class="switch"><input type="checkbox" data-action="snapGrid" ${opts.snapGrid ? 'checked' : ''}> Snap to 1″ grid</label>
    <label class="switch"><input type="checkbox" data-action="snapWalls" ${opts.snapWalls ? 'checked' : ''}> Snap to walls & furniture edges (${PLANNING.wallSnap}″)</label>
    <h3>Files</h3>
    <div class="btns">
      <button data-action="exportPlan">Floor plan PNG</button>
      <button data-action="export3d">3D render PNG</button>
      <button data-action="exportJson">Export JSON</button>
      <button data-action="importJson">Import JSON</button>
    </div>
    <p class="muted">Layouts autosave in this browser (localStorage). Export JSON to back up or move to another device.</p>
    <div class="btns"><button class="danger" data-action="clearStorage">Clear saved browser data</button></div>`;
}
