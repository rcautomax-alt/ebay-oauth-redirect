/**
 * TOP-DOWN 2D FLOOR PLAN (Canvas 2D). Also used for PNG export.
 */
import { worldParts, footprint, label, facing } from '../furniture.js';
import { itemGaps, widthClass } from '../clearance.js';
import { PLANNING, FURNITURE_TYPES } from '../config.js';

const FILL = {
  bed: '#5a2418', chest: '#5a2418', dresser: '#5a2418', nightstand: '#5a2418', cabinet: '#5a2418',
  desk: '#3a3a3f', chair: '#6b6b70', tv: '#111',
};
const CLS = { good: '#2e9e5b', warn: '#e0a019', bad: '#d93a3a' };
const fmt = (v) => `${Math.round(v * 10) / 10}″`;

export class Plan2D {
  constructor(canvas, ctx) {
    this.canvas = canvas;
    this.app = ctx; // { store, getGeometry, getAnalysis, onDragMove, onDragEnd, onSelect, opts }
    this.scale = 3; this.ox = 0; this.oy = 0;
    this.pointers = new Map();
    this.drag = null;
    this.dirty = true;
    this.bindEvents();
    const loop = () => { if (this.dirty && this.visible) { this.render(); this.dirty = false; } requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  get visible() { return this.canvas.offsetParent !== null; }
  invalidate() { this.dirty = true; }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.max(1, Math.round(r.width * dpr));
    this.canvas.height = Math.max(1, Math.round(r.height * dpr));
    this.dpr = dpr;
    if (!this.fitted) this.fit();
    this.dirty = true;
  }

  fit() {
    const g = this.app.getGeometry();
    const b = planBounds(g);
    const W = this.canvas.width / (this.dpr || 1), H = this.canvas.height / (this.dpr || 1);
    this.scale = Math.min(W / (b.x1 - b.x0), H / (b.y1 - b.y0));
    this.ox = (W - (b.x1 - b.x0) * this.scale) / 2 - b.x0 * this.scale;
    this.oy = (H - (b.y1 - b.y0) * this.scale) / 2 - b.y0 * this.scale;
    this.fitted = true; this.dirty = true;
  }

  toPlan(clientX, clientY) {
    const r = this.canvas.getBoundingClientRect();
    return [(clientX - r.left - this.ox) / this.scale, (clientY - r.top - this.oy) / this.scale];
  }

  render() {
    const c = this.canvas.getContext('2d');
    c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    c.clearRect(0, 0, this.canvas.width, this.canvas.height);
    c.fillStyle = '#f7f5f0';
    c.fillRect(0, 0, this.canvas.width, this.canvas.height);
    c.translate(this.ox, this.oy);
    c.scale(this.scale, this.scale);
    drawPlan(c, this.app.getGeometry(), this.app.store.state, this.app.getAnalysis(), { ...this.app.opts, scale: this.scale });
  }

  hit(px, py) {
    const items = this.app.store.state.items;
    const hits = items.filter((it) => worldParts(it).some((p) => px >= p.x0 && px <= p.x1 && py >= p.y0 && py <= p.y1));
    hits.sort((a, b) => area(footprint(a)) - area(footprint(b)));
    return hits[0] || null;
  }

  bindEvents() {
    const cv = this.canvas;
    cv.addEventListener('pointerdown', (e) => {
      cv.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 2) { this.drag = null; this.pinch = this.pinchState(); return; }
      const [px, py] = this.toPlan(e.clientX, e.clientY);
      const it = this.hit(px, py);
      if (it) {
        this.app.onSelect(it.id);
        this.drag = { id: it.id, dx: px - it.cx, dy: py - it.cy, moved: false };
        this.app.onDragStart?.(it.id);
      } else {
        this.app.onSelect(null);
        this.drag = { pan: true, sx: e.clientX, sy: e.clientY, ox: this.ox, oy: this.oy };
      }
    });
    cv.addEventListener('pointermove', (e) => {
      if (!this.pointers.has(e.pointerId)) {
        const [px, py] = this.toPlan(e.clientX, e.clientY);
        cv.style.cursor = this.hit(px, py) ? 'grab' : 'default';
        return;
      }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pinch && this.pointers.size === 2) { this.applyPinch(); return; }
      if (!this.drag) return;
      if (this.drag.pan) {
        this.ox = this.drag.ox + (e.clientX - this.drag.sx);
        this.oy = this.drag.oy + (e.clientY - this.drag.sy);
        this.dirty = true;
      } else {
        const [px, py] = this.toPlan(e.clientX, e.clientY);
        this.drag.moved = true;
        cv.style.cursor = 'grabbing';
        this.app.onDragMove(this.drag.id, px - this.drag.dx, py - this.drag.dy);
      }
    });
    const end = (e) => {
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinch = null;
      if (this.drag && !this.drag.pan) this.app.onDragEnd(this.drag.id, this.drag.moved);
      this.drag = null;
    };
    cv.addEventListener('pointerup', end);
    cv.addEventListener('pointercancel', end);
    cv.addEventListener('wheel', (e) => {
      e.preventDefault();
      const r = cv.getBoundingClientRect();
      this.zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0015));
    }, { passive: false });
    cv.addEventListener('dblclick', (e) => {
      const [px, py] = this.toPlan(e.clientX, e.clientY);
      const it = this.hit(px, py);
      if (it) this.app.onRotate?.(it.id, 90); else this.fit();
    });
  }
  zoomAt(sx, sy, f) {
    const ns = Math.max(0.5, Math.min(40, this.scale * f));
    const k = ns / this.scale;
    this.ox = sx - (sx - this.ox) * k; this.oy = sy - (sy - this.oy) * k;
    this.scale = ns; this.dirty = true;
  }
  pinchState() {
    const [a, b] = [...this.pointers.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, scale: this.scale, ox: this.ox, oy: this.oy };
  }
  applyPinch() {
    const [a, b] = [...this.pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
    const p = this.pinch, r = this.canvas.getBoundingClientRect();
    const ns = Math.max(0.5, Math.min(40, p.scale * d / p.d));
    const k = ns / p.scale;
    const sx = p.cx - r.left, sy = p.cy - r.top;
    this.scale = ns;
    this.ox = sx - (sx - p.ox) * k + (cx - p.cx);
    this.oy = sy - (sy - p.oy) * k + (cy - p.cy);
    this.dirty = true;
  }
}

const area = (r) => (r.x1 - r.x0) * (r.y1 - r.y0);

export function planBounds(g) {
  const t = g.settings.wallThickness, F = g.rooms.footprint;
  return { x0: F.x0 - t - 30, x1: F.x1 + t + 46, y0: F.y0 - t - 30, y1: F.y1 + t + 30 };
}

/* ------------------------------------------------------------------ */
/* Drawing (plan coordinates, 1 unit = 1 inch)                          */
/* ------------------------------------------------------------------ */

export function drawPlan(c, g, state, analysis, opts = {}) {
  const px = 1 / (opts.scale || 3); // one screen pixel in inches
  const F = g.rooms.footprint;
  const t = g.settings.wallThickness;

  // Floor tiles
  const tile = g.settings.floorTile;
  c.fillStyle = '#ece6da';
  for (const r of [g.rooms.bedroom, g.rooms.entry, g.netBathroom]) c.fillRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
  for (const o of g.openingRects) c.fillRect(o.x0, o.y0, o.x1 - o.x0, o.y1 - o.y0);
  c.strokeStyle = 'rgba(160,150,130,0.35)'; c.lineWidth = px;
  c.beginPath();
  for (let x = F.x0; x <= F.x1; x += tile) { c.moveTo(x, F.y0); c.lineTo(x, F.y1); }
  for (let y = F.y0; y <= F.y1; y += tile) { c.moveTo(F.x0, y); c.lineTo(F.x1, y); }
  c.stroke();

  // Room labels
  c.fillStyle = 'rgba(80,70,60,0.45)';
  text(c, 'BATHROOM', 40, 226, 5, 'center', 'bold');
  text(c, '80″ × 72″', 40, 233, 4.5, 'center');
  text(c, 'ENTRY', 106, 246, 5, 'center', 'bold');
  text(c, '52″ × 72″', 106, 253, 4.5, 'center');

  // Ceiling fans (dashed)
  c.setLineDash([3, 2]); c.strokeStyle = 'rgba(90,90,90,0.5)'; c.lineWidth = px * 1.2;
  for (const f of g.settings.ceilingFans) {
    c.beginPath(); c.arc(f.x, f.y, f.diameter / 2, 0, Math.PI * 2); c.stroke();
    c.beginPath(); c.moveTo(f.x - 5, f.y - 5); c.lineTo(f.x + 5, f.y + 5); c.moveTo(f.x + 5, f.y - 5); c.lineTo(f.x - 5, f.y + 5); c.stroke();
  }
  c.setLineDash([]);

  // Keep-clear zones
  if (opts.showClearances !== false) {
    const blocked = new Set((analysis?.validation?.blocked || []).map((b) => b.zone));
    for (const z of g.keepClear) {
      if (z.id === 'entry') continue;
      c.fillStyle = blocked.has(z.id) ? 'rgba(217,58,58,0.28)' : 'rgba(46,158,91,0.08)';
      c.fillRect(z.x0, z.y0, z.x1 - z.x0, z.y1 - z.y0);
      c.setLineDash([2, 2]); c.strokeStyle = blocked.has(z.id) ? CLS.bad : 'rgba(46,158,91,0.6)'; c.lineWidth = px;
      c.strokeRect(z.x0, z.y0, z.x1 - z.x0, z.y1 - z.y0); c.setLineDash([]);
    }
    // front clearance zones (drawers, chair, cabinet door)
    for (const f of analysis?.metrics?.fronts || []) {
      const z = f.zone;
      c.fillStyle = f.ok ? 'rgba(46,158,91,0.07)' : 'rgba(217,58,58,0.18)';
      c.fillRect(z.x0, z.y0, z.x1 - z.x0, z.y1 - z.y0);
      c.setLineDash([1.5, 1.5]); c.strokeStyle = f.ok ? 'rgba(46,158,91,0.45)' : CLS.bad; c.lineWidth = px;
      c.strokeRect(z.x0, z.y0, z.x1 - z.x0, z.y1 - z.y0); c.setLineDash([]);
    }
  }

  // Walls
  c.fillStyle = '#3d3630';
  for (const w of g.wallPieces) c.fillRect(w.x0, w.y0, w.x1 - w.x0, w.y1 - w.y0);

  // Window
  const win = g.window;
  c.fillStyle = '#cfe6f5'; c.fillRect(win.x0, -t, win.x1 - win.x0, t);
  c.strokeStyle = '#4a7fa5'; c.lineWidth = px * 1.5;
  c.strokeRect(win.x0, -t, win.x1 - win.x0, t);
  c.beginPath(); c.moveTo(win.x0, -t / 2); c.lineTo(win.x1, -t / 2); c.stroke();
  c.fillStyle = '#4a7fa5';
  text(c, `WINDOW ${fmt(win.x1 - win.x0)} wide · sill ${fmt(win.sill)}`, (win.x0 + win.x1) / 2, -t - 3, 4.2, 'center');

  // Adjoining doorway (trimmed opening; barn door is on the far side)
  const adj = g.openings.find((o) => o.id === 'adjoining');
  const tw = g.settings.adjoiningDoor.trimWidth;
  c.fillStyle = '#f3efe6'; c.strokeStyle = '#8a8070'; c.lineWidth = px;
  for (const y of [adj.from - tw, adj.to]) { c.fillRect(F.x1 - 0.75, y, 0.75 + t, tw); c.strokeRect(F.x1 - 0.75, y, 0.75 + t, tw); }
  // barn door slab inside the adjoining room, plus track
  c.fillStyle = '#7a4a2a'; c.fillRect(F.x1 + t + 1, adj.to - 6, 1.75, adj.to - adj.from + 4);
  c.setLineDash([2, 1.5]); c.strokeStyle = '#555';
  c.beginPath(); c.moveTo(F.x1 + t + 0.5, adj.from - 4); c.lineTo(F.x1 + t + 0.5, adj.to + adj.to - adj.from); c.stroke(); c.setLineDash([]);
  c.fillStyle = '#333';
  text(c, 'ADJOINING', F.x1 + t + 18, adj.from + 6, 3.8, 'center', 'bold');
  text(c, 'ROOM →', F.x1 + t + 18, adj.from + 11, 3.8, 'center', 'bold');
  text(c, `${fmt(adj.to - adj.from)} opening`, F.x1 + t + 18, adj.from + 18, 3.3, 'center');
  text(c, `starts ${fmt(adj.from)}`, F.x1 + t + 18, adj.from + 23, 3.3, 'center');
  text(c, '(barn door is', F.x1 + t + 18, adj.from - 9, 3.1, 'center');
  text(c, 'in that room)', F.x1 + t + 18, adj.from - 5, 3.1, 'center');

  // Bathroom barn door (on the entry side of the X=80 wall)
  const bath = g.openings.find((o) => o.id === 'bath');
  const bw = bath.to - bath.from;
  const slabY0 = Math.min(bath.to - 2, F.y1 - bw - 4);
  c.fillStyle = '#7a4a2a'; c.fillRect(80 + 0.5, slabY0, 1.75, bw + 4);
  c.setLineDash([2, 1.5]); c.strokeStyle = '#555';
  c.beginPath(); c.moveTo(80 + 0.25, bath.from - 2); c.lineTo(80 + 0.25, F.y1 - 1); c.stroke(); c.setLineDash([]);
  c.fillStyle = '#333';
  text(c, 'barn door', 84, slabY0 + bw / 2, 3.2, 'left');
  text(c, `${fmt(bw)}`, 84, slabY0 + bw / 2 + 4.5, 3.2, 'left');

  // Exterior door with swing
  const ext = g.openings.find((o) => o.id === 'exterior');
  const dw = ext.to - ext.from;
  const hingeRight = g.settings.exteriorDoor.hinge !== 'left';
  const hx = hingeRight ? ext.to : ext.from;
  c.strokeStyle = '#555'; c.lineWidth = px;
  c.beginPath();
  if (hingeRight) c.arc(hx, F.y1, dw, Math.PI, Math.PI * 1.5); else c.arc(hx, F.y1, dw, Math.PI * 1.5, Math.PI * 2);
  c.stroke();
  c.fillStyle = '#f3efe6'; c.fillRect(hx - 0.9, F.y1 - dw, 1.8, dw); c.strokeRect(hx - 0.9, F.y1 - dw, 1.8, dw);
  c.fillStyle = '#333';
  text(c, `EXTERIOR DOOR ${fmt(dw)} → OUTSIDE`, (ext.from + ext.to) / 2, F.y1 + t + 6, 3.8, 'center', 'bold');

  // Walkway paths
  if (opts.showClearances !== false && analysis?.metrics?.walkways) {
    for (const w of analysis.metrics.walkways) {
      if (!w.path?.length) continue;
      const cls = widthClass(w.width);
      c.strokeStyle = CLS[cls]; c.globalAlpha = cls === 'good' ? 0.35 : 0.8;
      c.lineWidth = Math.max(px * 2, 1.2); c.lineJoin = 'round';
      c.beginPath(); c.moveTo(w.path[0][0], w.path[0][1]);
      for (const p of w.path) c.lineTo(p[0], p[1]);
      c.stroke(); c.globalAlpha = 1;
    }
    // label distinct bottlenecks
    const seen = new Set();
    for (const w of analysis.metrics.walkways) {
      const b = w.bottleneck; if (!b) continue;
      const key = `${Math.round(b.x / 6)},${Math.round(b.y / 6)}`;
      if (seen.has(key)) continue; seen.add(key);
      badge(c, fmt(w.width), b.x, b.y, CLS[widthClass(w.width)]);
    }
  }

  // Furniture
  const v = analysis?.validation;
  const colliding = new Set((v?.collisions || []).flat().concat(v?.outOfBounds || []));
  const order = [...state.items].sort((a, b) => (a.type === 'tv') - (b.type === 'tv'));
  for (const it of order) drawItem(c, it, { px, selected: state.selected === it.id, bad: colliding.has(it.id), g });

  // TV sight line from the viewer's spot in bed
  const tvm = analysis?.metrics?.tv, tvItem = state.items.find((i) => i.type === 'tv');
  if (opts.showClearances !== false && tvm && tvItem) {
    const [vx, vy] = tvm.viewer;
    c.strokeStyle = 'rgba(77,163,255,0.8)'; c.lineWidth = Math.max(px * 1.5, 0.5); c.setLineDash([3, 2]);
    c.beginPath(); c.moveTo(vx, vy); c.lineTo(tvItem.cx, tvItem.cy); c.stroke(); c.setLineDash([]);
    c.fillStyle = '#4da3ff'; c.beginPath(); c.arc(vx, vy, 2, 0, Math.PI * 2); c.fill();
  }

  // Dimension lines for selected item (or the bed)
  if (opts.showClearances !== false) {
    const focus = state.items.find((i) => i.id === state.selected) || state.items.find((i) => i.type === 'bed');
    if (focus) drawGaps(c, focus, g, state.items, px);
  }

  // Overall dimensions
  c.strokeStyle = '#666'; c.fillStyle = '#444'; c.lineWidth = px;
  dimLine(c, F.x0, F.y0 - t - 14, F.x1, F.y0 - t - 14, '132″ (11′)', px);
  dimLine(c, F.x0 - t - 14, F.y0, F.x0 - t - 14, 192, '192″ bedroom', px, true);
  dimLine(c, F.x0 - t - 14, 192, F.x0 - t - 14, F.y1, '72″', px, true);
  dimLine(c, F.x1 + t + 40, F.y0, F.x1 + t + 40, F.y1, '264″ (22′) overall', px, true);
  dimLine(c, F.x0, F.y1 + t + 14, 80, F.y1 + t + 14, '80″', px);
  dimLine(c, 80, F.y1 + t + 14, F.x1, F.y1 + t + 14, '52″', px);
}

function drawTV(c, it, { px, selected, bad, g }) {
  const f = footprint(it);
  const [fx, fy] = facing(it.rot);
  // screen bar, drawn a little thicker than its 3" depth so it reads at any zoom
  const grow = Math.max(0, 4 - (fx ? f.x1 - f.x0 : f.y1 - f.y0));
  const r = { ...f };
  if (fx > 0) r.x1 += grow; else if (fx < 0) r.x0 -= grow; else if (fy > 0) r.y1 += grow; else r.y0 -= grow;
  c.fillStyle = bad ? '#d93a3a' : '#16202b';
  c.fillRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
  c.strokeStyle = selected ? '#2b7de9' : '#4da3ff'; c.lineWidth = Math.max(px * (selected ? 3 : 2), 0.7);
  c.strokeRect(r.x0, r.y0, r.x1 - r.x0, r.y1 - r.y0);
  // callout outside the wall it hangs on
  const t = g.settings.wallThickness;
  const diag = Math.round(Math.hypot(it.dims.w, it.dims.h));
  const lines = [`TV ${diag}″`, `${it.dims.w}″ wide`, `bottom ${it.dims.elevation}″ up`];
  const cx = (f.x0 + f.x1) / 2, cy = (f.y0 + f.y1) / 2;
  let lx, ly, align;
  if (fx < 0) { lx = g.rooms.footprint.x1 + t + 4; ly = cy + 6; align = 'left'; }        // on right wall
  else if (fx > 0) { lx = g.rooms.footprint.x0 - t - 4; ly = cy + 6; align = 'right'; } // on left wall
  else { lx = cx; ly = fy > 0 ? g.rooms.footprint.y0 - t - 12 : f.y1 + 10; align = 'center'; }
  c.strokeStyle = '#4da3ff'; c.lineWidth = Math.max(px, 0.4); c.setLineDash([1.5, 1]);
  c.beginPath(); c.moveTo(cx, cy); c.lineTo(lx, ly - 4); c.stroke(); c.setLineDash([]);
  c.fillStyle = '#1d5fa8';
  lines.forEach((ln, i) => text(c, ln, lx, ly + i * 4.6, i ? 3.3 : 4.2, align, i ? '500' : '800'));
}

function drawItem(c, it, opts) {
  if (it.type === 'tv') return drawTV(c, it, opts);
  const { px, selected, bad } = opts;
  const parts = worldParts(it);
  const isWood = ['bed', 'chest', 'dresser', 'nightstand', 'cabinet'].includes(it.type);
  for (const p of parts) {
    let fill = FILL[it.type];
    if (it.type === 'bed' && p.name === 'bed') fill = '#e6dccb';
    if (p.name === 'mirror') fill = '#a9c4d4';
    c.fillStyle = fill;
    if (it.type === 'tv') c.globalAlpha = 0.9;
    c.fillRect(p.x0, p.y0, p.x1 - p.x0, p.y1 - p.y0);
    c.globalAlpha = 1;
    c.strokeStyle = isWood ? '#2a0f09' : '#111'; c.lineWidth = px;
    c.strokeRect(p.x0, p.y0, p.x1 - p.x0, p.y1 - p.y0);
    if (bad) { c.fillStyle = 'rgba(217,58,58,0.45)'; c.fillRect(p.x0, p.y0, p.x1 - p.x0, p.y1 - p.y0); }
  }
  const f = footprint(it);
  if (it.type === 'bed') {
    // pillows at the headboard end
    const [fx, fy] = facing(it.rot);
    const hbx = it.cx - fx * (it.dims.d / 2 - 10), hby = it.cy - fy * (it.dims.d / 2 - 10);
    c.fillStyle = '#f6f1e7'; c.strokeStyle = '#bdb3a0';
    for (const s of [-1, 1]) {
      const ox = fy !== 0 ? s * it.dims.w / 4 : 0, oy = fx !== 0 ? s * it.dims.w / 4 : 0;
      const w = fx !== 0 ? 12 : 30, h = fx !== 0 ? 30 : 12;
      c.fillRect(hbx + ox - w / 2, hby + oy - h / 2, w, h); c.strokeRect(hbx + ox - w / 2, hby + oy - h / 2, w, h);
    }
  }
  if (it.type === 'chair') {
    c.fillStyle = '#8a8a90';
    c.beginPath(); c.arc(it.cx, it.cy, Math.min(it.dims.w, it.dims.d) / 2 - 3, 0, Math.PI * 2); c.fill();
  }
  // front marker
  const [fx, fy] = facing(it.rot);
  if (it.type !== 'tv') {
    c.strokeStyle = '#e8c48a'; c.lineWidth = Math.max(px * 2, 0.8);
    c.beginPath();
    if (fx) { const x = fx > 0 ? f.x1 - 1 : f.x0 + 1; c.moveTo(x, f.y0 + 2); c.lineTo(x, f.y1 - 2); }
    else { const y = fy > 0 ? f.y1 - 1 : f.y0 + 1; c.moveTo(f.x0 + 2, y); c.lineTo(f.x1 - 2, y); }
    c.stroke();
  }
  if (selected) {
    c.strokeStyle = '#2b7de9'; c.lineWidth = Math.max(px * 2.5, 1);
    c.strokeRect(f.x0 - 1, f.y0 - 1, f.x1 - f.x0 + 2, f.y1 - f.y0 + 2);
  }
  // label
  const short = { bed: 'KING BED', chest: 'CHEST', dresser: 'DRESSER', nightstand: 'NIGHT-\nSTAND', cabinet: 'MIRROR\nCAB.', desk: 'L-DESK', chair: 'CHAIR', tv: 'TV' }[it.type];
  const lx = it.type === 'tv' ? f.x0 - 5 : (f.x0 + f.x1) / 2, ly = (f.y0 + f.y1) / 2;
  c.fillStyle = it.type === 'bed' ? '#5a2418' : it.type === 'tv' ? '#111' : '#fff';
  if (it.type === 'desk') {
    const main = worldParts(it).find((p) => p.name === 'main');
    c.fillStyle = '#fff';
    text(c, 'L-DESK', (main.x0 + main.x1) / 2, (main.y0 + main.y1) / 2 + 1.5, 4, 'center', 'bold');
    return;
  }
  const lines = short.split('\n');
  const fs = Math.min(5, (f.x1 - f.x0) / 5.5, (f.y1 - f.y0) / 3);
  lines.forEach((ln, i) => text(c, ln, lx, ly + (i - (lines.length - 1) / 2) * fs * 1.1 + fs * 0.35, Math.max(2.4, fs), it.type === 'tv' ? 'right' : 'center', 'bold'));
  if (it.type === 'bed') text(c, `${it.dims.w}″ × ${it.dims.d}″`, lx, ly + 6.5, 3.6, 'center');
}

function drawGaps(c, item, g, items, px) {
  const gaps = itemGaps(item, g, items);
  const f = footprint(item);
  for (const [dir, r] of Object.entries(gaps)) {
    if (!r.hit || r.gap <= 0.05 || r.gap > 300) continue;
    const cls = r.gap < PLANNING.minWalkway ? 'bad' : r.gap < PLANNING.preferredWalkway ? 'warn' : 'good';
    c.strokeStyle = CLS[cls]; c.fillStyle = CLS[cls]; c.lineWidth = Math.max(px * 1.5, 0.6);
    let x0, y0, x1, y1;
    const ov = (a0, a1, b0, b1) => (Math.max(a0, b0) + Math.min(a1, b1)) / 2;
    if (dir === 'right' || dir === 'left') {
      const y = ov(f.y0, f.y1, r.hit.y0, r.hit.y1);
      x0 = dir === 'right' ? f.x1 : f.x0 - r.gap; x1 = x0 + r.gap; y0 = y1 = y;
    } else {
      const x = ov(f.x0, f.x1, r.hit.x0, r.hit.x1);
      y0 = dir === 'down' ? f.y1 : f.y0 - r.gap; y1 = y0 + r.gap; x0 = x1 = x;
    }
    arrowLine(c, x0, y0, x1, y1, px);
    badge(c, fmt(r.gap), (x0 + x1) / 2, (y0 + y1) / 2, CLS[cls]);
  }
}

function arrowLine(c, x0, y0, x1, y1, px) {
  c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
  const a = 2.2;
  for (const [x, y, sx, sy] of [[x0, y0, 1, 1], [x1, y1, -1, -1]]) {
    const dx = Math.sign(x1 - x0) * sx, dy = Math.sign(y1 - y0) * sy;
    c.beginPath(); c.moveTo(x, y);
    c.lineTo(x + dx * a - dy * a * 0.6, y + dy * a - dx * a * 0.6);
    c.lineTo(x + dx * a + dy * a * 0.6, y + dy * a + dx * a * 0.6);
    c.closePath(); c.fill();
  }
}

function dimLine(c, x0, y0, x1, y1, label, px, vertical = false) {
  c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1);
  const tk = 2.5;
  if (vertical) { c.moveTo(x0 - tk, y0); c.lineTo(x0 + tk, y0); c.moveTo(x1 - tk, y1); c.lineTo(x1 + tk, y1); }
  else { c.moveTo(x0, y0 - tk); c.lineTo(x0, y0 + tk); c.moveTo(x1, y1 - tk); c.lineTo(x1, y1 + tk); }
  c.stroke();
  c.save();
  c.translate((x0 + x1) / 2, (y0 + y1) / 2);
  if (vertical) c.rotate(-Math.PI / 2);
  c.fillStyle = '#f7f5f0';
  c.font = '600 4px system-ui, sans-serif';
  const w = c.measureText(label).width + 3;
  c.fillRect(-w / 2, -3, w, 6);
  c.fillStyle = '#444'; text(c, label, 0, 1.4, 4, 'center', '600');
  c.restore();
}

function badge(c, label, x, y, color) {
  c.font = '700 3.8px system-ui, sans-serif';
  const w = c.measureText(label).width + 3;
  c.fillStyle = color; roundRect(c, x - w / 2, y - 2.8, w, 5.6, 1.2); c.fill();
  c.fillStyle = '#fff'; text(c, label, x, y + 1.3, 3.8, 'center', '700');
}

function roundRect(c, x, y, w, h, r) {
  c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}

function text(c, s, x, y, size, align = 'left', weight = '400') {
  c.font = `${weight} ${size}px system-ui, -apple-system, Segoe UI, sans-serif`;
  c.textAlign = align; c.textBaseline = 'alphabetic';
  c.fillText(s, x, y);
}

/** Render the plan to a high-resolution PNG data URL. */
export function exportPlanPNG(g, state, analysis, { pxPerInch = 8, title = 'Bedroom floor plan' } = {}) {
  const b = planBounds(g);
  const header = 22;
  const cv = document.createElement('canvas');
  cv.width = Math.round((b.x1 - b.x0) * pxPerInch);
  cv.height = Math.round((b.y1 - b.y0 + header) * pxPerInch);
  const c = cv.getContext('2d');
  c.fillStyle = '#ffffff'; c.fillRect(0, 0, cv.width, cv.height);
  c.scale(pxPerInch, pxPerInch);
  c.fillStyle = '#222'; text(c, title, 6, 9, 6, 'left', '700');
  c.fillStyle = '#666';
  text(c, `Units: inches · score ${analysis?.total ?? '–'}/100 · ${new Date().toLocaleString()}`, 6, 16, 3.6, 'left');
  c.translate(-b.x0, -b.y0 + header);
  drawPlan(c, g, { ...state, selected: null }, analysis, { scale: pxPerInch, showClearances: true });
  return cv.toDataURL('image/png');
}

export { FURNITURE_TYPES, label };
