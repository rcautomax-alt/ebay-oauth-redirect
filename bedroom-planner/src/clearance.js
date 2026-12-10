/**
 * CLEARANCE & WALKWAY ANALYSIS
 *  - faceGap(): exact distance from a furniture face to the nearest wall or
 *    furniture directly in front of it (axis-aligned rectangle math).
 *  - analyzeWalkways(): grid-based "widest path" from the exterior door to
 *    each destination. Each cell stores the diameter of the largest circle
 *    that fits there (Euclidean distance transform); the widest path is the
 *    route whose narrowest point is as wide as possible. The bottleneck is
 *    then re-measured exactly with rectangle math.
 */
import { PLANNING, FURNITURE_TYPES } from './config.js';
import { worldParts, footprint, frontStrip, bedSideStrips, label, isWallMounted, localToWorldRect } from './furniture.js';

const EPS = 1e-6;
const INF = 1e9;

/** Plan obstacles: wall pieces + furniture parts that block walking. */
export function obstacles(geometry, items, { excludeIds = [], includeAll = false } = {}) {
  const out = geometry.wallPieces.map((w) => ({ ...w, kind: 'wall', name: w.label }));
  for (const it of items) {
    if (excludeIds.includes(it.id)) continue;
    for (const p of worldParts(it)) {
      if (!includeAll && p.z0 >= PLANNING.floorBlockHeight) continue;
      out.push({ x0: p.x0, x1: p.x1, y0: p.y0, y1: p.y1, kind: 'item', id: it.id, name: label(it) });
    }
  }
  return out;
}

const spanOverlap = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0) > EPS;

/**
 * Distance from rect face in direction dir ('left'|'right'|'up'|'down') to the
 * nearest obstacle overlapping that face's span. `up` = toward the window wall.
 */
export function faceGap(rect, dir, obs, selfId = null) {
  let best = { gap: INF, hit: null };
  for (const o of obs) {
    if (selfId && o.id === selfId) continue;
    let g = null;
    if (dir === 'right' && spanOverlap(rect.y0, rect.y1, o.y0, o.y1) && o.x1 > rect.x1 + EPS) g = Math.max(0, o.x0 - rect.x1);
    if (dir === 'left' && spanOverlap(rect.y0, rect.y1, o.y0, o.y1) && o.x0 < rect.x0 - EPS) g = Math.max(0, rect.x0 - o.x1);
    if (dir === 'down' && spanOverlap(rect.x0, rect.x1, o.x0, o.x1) && o.y1 > rect.y1 + EPS) g = Math.max(0, o.y0 - rect.y1);
    if (dir === 'up' && spanOverlap(rect.x0, rect.x1, o.x0, o.x1) && o.y0 < rect.y0 - EPS) g = Math.max(0, rect.y0 - o.y1);
    if (g !== null && g < best.gap) best = { gap: g, hit: o };
  }
  return best;
}

/** Gaps on all four sides of an item's footprint. */
export function itemGaps(item, geometry, items) {
  const obs = obstacles(geometry, items, { excludeIds: [item.id], includeAll: isWallMounted(item) });
  const f = footprint(item);
  const res = {};
  for (const dir of ['up', 'down', 'left', 'right']) res[dir] = faceGap(f, dir, obs);
  return res;
}

/** Direction (in plan) of a unit vector. */
export function dirName(vx, vy) {
  if (Math.abs(vx) > Math.abs(vy)) return vx > 0 ? 'right' : 'left';
  return vy > 0 ? 'down' : 'up';
}
export const sideName = { up: 'window side', down: 'entrance side', left: 'left-wall side', right: 'right-wall side' };

/**
 * Free depth in front of a strip base: how far you can go from the item's face
 * before hitting something (over the whole strip width).
 */
export function freeDepthFrom(baseRect, dir, obs) {
  const r = { ...baseRect };
  // collapse to the face line
  if (dir === 'down') r.y0 = r.y1 = baseRect.y0;
  if (dir === 'up') r.y0 = r.y1 = baseRect.y1;
  if (dir === 'right') r.x0 = r.x1 = baseRect.x0;
  if (dir === 'left') r.x0 = r.x1 = baseRect.x1;
  return faceGap(r, dir, obs);
}

/* ------------------------------------------------------------------ */
/* Grid / distance transform                                           */
/* ------------------------------------------------------------------ */

function edt1d(f, n, d, v, z) {
  let k = 0;
  v[0] = 0; z[0] = -INF; z[1] = INF;
  for (let q = 1; q < n; q++) {
    let s;
    do {
      const p = v[k];
      s = ((f[q] + q * q) - (f[p] + p * p)) / (2 * q - 2 * p);
      if (s <= z[k]) k--; else break;
    } while (k >= 0);
    k++; v[k] = q; z[k] = s; z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const dq = q - v[k];
    d[q] = dq * dq + f[v[k]];
  }
}

/** Squared Euclidean distance (in cells) from each cell to the nearest blocked cell. */
function distanceTransform(blocked, W, H) {
  const N = Math.max(W, H);
  const f = new Float64Array(N), d = new Float64Array(N), v = new Int32Array(N), z = new Float64Array(N + 1);
  const out = new Float64Array(W * H);
  for (let i = 0; i < W * H; i++) out[i] = blocked[i] ? 0 : INF;
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) f[y] = out[y * W + x];
    edt1d(f, H, d, v, z);
    for (let y = 0; y < H; y++) out[y * W + x] = d[y];
  }
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) f[x] = out[y * W + x];
    edt1d(f, W, d, v, z);
    for (let x = 0; x < W; x++) out[y * W + x] = d[x];
  }
  return out;
}

export function buildGrid(geometry, items, res = PLANNING.analysisResolution) {
  const t = geometry.settings.wallThickness;
  const F = geometry.rooms.footprint;
  const ext = [{ x0: F.x0 - t, x1: F.x1 + t, y0: F.y0 - t, y1: F.y1 + t }, ...geometry.landings];
  const bx0 = Math.min(...ext.map((r) => r.x0)), bx1 = Math.max(...ext.map((r) => r.x1));
  const by0 = Math.min(...ext.map((r) => r.y0)), by1 = Math.max(...ext.map((r) => r.y1));
  // grid aligned to whole inches so cell centers never sit exactly on a wall line
  const ox = Math.floor(bx0 / res) * res - res, oy = Math.floor(by0 / res) * res - res;
  const W = Math.ceil((bx1 - ox) / res) + 2;
  const H = Math.ceil((by1 - oy) / res) + 2;
  const blocked = new Uint8Array(W * H).fill(1);
  const obs = obstacles(geometry, items);
  const cell = (x, y) => [ox + (x + 0.5) * res, oy + (y + 0.5) * res];
  const inR = (px, py, r) => px >= r.x0 && px < r.x1 && py >= r.y0 && py < r.y1; // half-open
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const [px, py] = cell(x, y);
    let free = inR(px, py, F) || geometry.openingRects.some((r) => inR(px, py, r)) || geometry.landings.some((r) => inR(px, py, r));
    if (free) for (const o of obs) if (inR(px, py, o)) { free = false; break; }
    blocked[y * W + x] = free ? 0 : 1;
  }
  const d2 = distanceTransform(blocked, W, H);
  // width (diameter) available at each cell, in inches
  const width = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) width[i] = blocked[i] ? 0 : Math.max(0, 2 * (Math.sqrt(d2[i]) * res - res / 2));
  return { res, ox, oy, W, H, blocked, width, obs,
    toCell: (px, py) => [Math.floor((px - ox) / res), Math.floor((py - oy) / res)],
    center: cell };
}

/** Max-bottleneck ("widest path") Dijkstra from a set of source cells. */
function widestFrom(grid, sources) {
  const { W, H, width } = grid;
  const best = new Float32Array(W * H).fill(-1);
  const parent = new Int32Array(W * H).fill(-1);
  const heap = new MaxHeap();
  for (const i of sources) { best[i] = width[i]; heap.push(i, width[i]); }
  const nb = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  while (heap.size) {
    const [i, val] = heap.pop();
    if (val < best[i]) continue;
    const x = i % W, y = (i / W) | 0;
    for (const [dx, dy] of nb) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (grid.blocked[j]) continue;
      if (dx && dy && (grid.blocked[y * W + nx] || grid.blocked[ny * W + x])) continue;
      const v = Math.min(val, width[j]);
      if (v > best[j]) { best[j] = v; parent[j] = i; heap.push(j, v); }
    }
  }
  return { best, parent };
}

class MaxHeap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(k, v) {
    const K = this.k, V = this.v; let i = K.length; K.push(k); V.push(v);
    while (i > 0) { const p = (i - 1) >> 1; if (V[p] >= v) break; K[i] = K[p]; V[i] = V[p]; i = p; }
    K[i] = k; V[i] = v;
  }
  pop() {
    const K = this.k, V = this.v; const top = [K[0], V[0]];
    const lk = K.pop(), lv = V.pop();
    if (K.length) {
      let i = 0; const n = K.length;
      for (;;) {
        let c = 2 * i + 1; if (c >= n) break;
        if (c + 1 < n && V[c + 1] > V[c]) c++;
        if (V[c] <= lv) break;
        K[i] = K[c]; V[i] = V[c]; i = c;
      }
      K[i] = lk; V[i] = lv;
    }
    return top;
  }
}

/** Exact free span through a point along X and Y (min of the two). */
function exactSpanAt(px, py, obs) {
  const pt = { x0: px, x1: px, y0: py, y1: py };
  const L = faceGapPoint(pt, 'left', obs), R = faceGapPoint(pt, 'right', obs);
  const U = faceGapPoint(pt, 'up', obs), D = faceGapPoint(pt, 'down', obs);
  const h = L.gap + R.gap, v = U.gap + D.gap;
  return h <= v ? { span: h, a: L.hit, b: R.hit, axis: 'x' } : { span: v, a: U.hit, b: D.hit, axis: 'y' };
}
function faceGapPoint(pt, dir, obs) {
  // point version: obstacle span must strictly contain the coordinate
  let best = { gap: INF, hit: null };
  for (const o of obs) {
    let g = null;
    const inY = pt.y0 > o.y0 && pt.y0 < o.y1, inX = pt.x0 > o.x0 && pt.x0 < o.x1;
    if (dir === 'right' && inY && o.x0 >= pt.x0) g = o.x0 - pt.x0;
    if (dir === 'left' && inY && o.x1 <= pt.x0) g = pt.x0 - o.x1;
    if (dir === 'down' && inX && o.y0 >= pt.y0) g = o.y0 - pt.y0;
    if (dir === 'up' && inX && o.y1 <= pt.y0) g = pt.y0 - o.y1;
    if (g !== null && g < best.gap) best = { gap: g, hit: o };
  }
  return best;
}

/** Names of the two closest distinct obstacles to a point (what pinches a walkway). */
function nearestTwo(px, py, obs) {
  const d = obs.map((o) => ({ n: o.name, d: Math.hypot(Math.max(o.x0 - px, 0, px - o.x1), Math.max(o.y0 - py, 0, py - o.y1)) }))
    .sort((a, b) => a.d - b.d);
  const out = [];
  for (const x of d) { if (!out.includes(x.n)) out.push(x.n); if (out.length === 2) break; }
  return out;
}

/** Destinations people need to reach, as small target zones. */
export function walkTargets(geometry, items) {
  const T = [];
  const adj = geometry.openings.find((o) => o.id === 'adjoining');
  const bath = geometry.openings.find((o) => o.id === 'bath');
  const B = geometry.rooms.bedroom;
  T.push({ id: 'adjoining', label: 'Adjoining room doorway', zone: { x0: B.x1 - 3, x1: B.x1, y0: adj.from, y1: adj.to }, critical: true });
  T.push({ id: 'bath', label: 'Bathroom barn door', zone: { x0: bath.wall === 'bathEntry' ? 80 : 0, x1: 83, y0: bath.from, y1: bath.to }, critical: true });
  const get = (t) => items.find((i) => i.type === t);
  const bed = get('bed');
  if (bed) {
    for (const s of bedSideStrips(bed, 24, PLANNING.bedSideSkip)) {
      const f = footprint(bed);
      const dir = dirName((s.x0 + s.x1) / 2 - (f.x0 + f.x1) / 2, (s.y0 + s.y1) / 2 - (f.y0 + f.y1) / 2);
      T.push({ id: `bed${s.side}`, label: `Bed – ${sideName[dir]}`, zone: s, bedSide: true });
    }
  }
  const chair = get('chair');
  if (chair) {
    // where you stand to pull the chair out (behind its seat back)
    const d = chair.dims;
    T.push({ id: 'desk', label: 'Desk chair (pull-out spot)', zone: localToWorldRect(chair, { x0: -d.w / 2, x1: d.w / 2, y0: -d.d / 2 - 24, y1: -d.d / 2 }) });
  }
  for (const type of ['dresser', 'chest', 'nightstand', 'cabinet']) {
    const it = get(type);
    if (it) T.push({ id: type, label: `${FURNITURE_TYPES[type].label} front`, zone: frontStrip(it, 24) });
  }
  const w = geometry.window;
  T.push({ id: 'window', label: 'Window', zone: { x0: w.x0, x1: w.x1, y0: 0, y1: 24 } });
  return T;
}

/** Shortest 8-connected route through cells at least `minW` wide (A*), then string-pulled. */
function prettyPath(grid, sources, goal, minW) {
  const { W, H, width, blocked } = grid;
  const ok = (i) => !blocked[i] && width[i] >= minW - 1e-6;
  const gx = goal % W, gy = (goal / W) | 0;
  const hfn = (i) => { const dx = Math.abs((i % W) - gx), dy = Math.abs(((i / W) | 0) - gy); return Math.max(dx, dy) + 0.41421356 * Math.min(dx, dy); };
  const g = new Float64Array(W * H).fill(Infinity), par = new Int32Array(W * H).fill(-1);
  const open = new MaxHeap(); // store negative f for min-heap behaviour
  for (const i of sources) if (ok(i)) { g[i] = 0; open.push(i, -hfn(i)); }
  const nb = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
  let found = false, guard = 0;
  while (open.size && guard++ < W * H * 4) {
    const [i] = open.pop();
    if (i === goal) { found = true; break; }
    const x = i % W, y = (i / W) | 0;
    for (const [dx, dy, c] of nb) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const j = ny * W + nx;
      if (!ok(j)) continue;
      if (dx && dy && (blocked[y * W + nx] || blocked[ny * W + x])) continue;
      const ng = g[i] + c;
      if (ng < g[j]) { g[j] = ng; par[j] = i; open.push(j, -(ng + hfn(j))); }
    }
  }
  if (!found) return null;
  const cells = [];
  for (let k = goal; k >= 0; k = par[k]) cells.push(k);
  cells.reverse();
  // string pulling: keep only turning points with clear straight lines between them
  const clear = (a, b) => {
    const ax = a % W, ay = (a / W) | 0, bx = b % W, by = (b / W) | 0;
    const n = Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * 2;
    for (let t = 1; t < n; t++) {
      const x = Math.round(ax + (bx - ax) * t / n), y = Math.round(ay + (by - ay) * t / n);
      if (!ok(y * W + x)) return false;
    }
    return true;
  };
  const keep = [cells[0]];
  let i = 0;
  while (i < cells.length - 1) {
    let j = cells.length - 1;
    while (j > i + 1 && !clear(cells[i], cells[j])) j--;
    keep.push(cells[j]); i = j;
  }
  return keep.map((k) => grid.center(k % W, (k / W) | 0));
}

export function analyzeWalkways(geometry, items, res = PLANNING.analysisResolution, { paths = true } = {}) {
  const grid = buildGrid(geometry, items, res);
  const { W, H } = grid;
  // People arrive through the exterior door into the entry corridor, which is
  // always kept clear, so every corridor cell is a valid starting point.
  const srcZone = geometry.rooms.entry;
  const cellsIn = (z) => {
    const out = [];
    const [ax, ay] = grid.toCell(z.x0, z.y0), [bx, by] = grid.toCell(z.x1 - EPS, z.y1 - EPS);
    for (let y = Math.max(0, ay); y <= Math.min(H - 1, by); y++)
      for (let x = Math.max(0, ax); x <= Math.min(W - 1, bx); x++) {
        const i = y * W + x; if (!grid.blocked[i]) out.push(i);
      }
    return out;
  };
  const sources = cellsIn(srcZone);
  const { best, parent } = widestFrom(grid, sources);
  const results = [];
  for (const t of walkTargets(geometry, items)) {
    let bi = -1, bv = -1;
    for (const i of cellsIn(t.zone)) if (best[i] > bv) { bv = best[i]; bi = i; }
    if (bi < 0 || bv <= 0) { results.push({ ...t, width: 0, reachable: false, path: [] }); continue; }
    // trace path, find bottleneck cell
    const path = []; let k = bi, minI = bi, minW = INF, guard = 0;
    while (k >= 0 && guard++ < W * H) {
      path.push(grid.center(k % W, (k / W) | 0));
      if (grid.width[k] <= minW) { minW = grid.width[k]; minI = k; }
      k = parent[k];
    }
    const [px, py] = grid.center(minI % W, (minI / W) | 0);
    const exact = exactSpanAt(px, py, grid.obs);
    const width = Math.min(exact.span, minW + res);
    const pretty = paths ? prettyPath(grid, sources, bi, minW) : null;
    results.push({ ...t, width: round1(width), reachable: true, path: pretty || simplify(path),
      bottleneck: { x: px, y: py, between: nearestTwo(px, py, grid.obs) } });
  }
  return { grid, targets: results };
}

const round1 = (v) => Math.round(v * 10) / 10;

function simplify(pts) {
  if (pts.length < 3) return pts;
  const out = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = out[out.length - 1], b = pts[i], c = pts[i + 1];
    const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(cross) > 1e-9) out.push(b);
  }
  out.push(pts[pts.length - 1]);
  return out;
}

export function widthClass(w) {
  if (w < PLANNING.minWalkway) return 'bad';
  if (w < PLANNING.preferredWalkway) return 'warn';
  return 'good';
}

/** Required-vs-available front clearance for drawers, chair, cabinet door. */
export function frontClearances(geometry, items) {
  const out = [];
  for (const it of items) {
    const req = FURNITURE_TYPES[it.type].clearance;
    if (!req) continue;
    const excl = [it.id];
    if (it.type === 'desk') excl.push('chair'); // the chair lives in this zone
    const obs = obstacles(geometry, items, { excludeIds: excl });
    const base = frontStrip(it, 0);
    const [fx, fy] = facingOf(it);
    const dir = dirName(fx, fy);
    const g = freeDepthFrom(base, dir, obs);
    out.push({ id: it.id, label: label(it), required: req.front, available: round1(Math.min(g.gap, 999)), reason: req.reason,
      ok: g.gap >= req.front - EPS, blockedBy: g.hit?.name, zone: frontStrip(it, req.front) });
  }
  return out;
}
function facingOf(it) {
  const r = it.rot;
  return r === 0 ? [0, 1] : r === 90 ? [-1, 0] : r === 180 ? [0, -1] : [1, 0];
}

/** Clearance along each long side of the bed (excluding the headboard end). */
export function bedSideClearances(geometry, items) {
  const bed = items.find((i) => i.type === 'bed');
  if (!bed) return [];
  const obs = obstacles(geometry, items, { excludeIds: [bed.id] });
  const f = footprint(bed);
  return bedSideStrips(bed, 0, PLANNING.bedSideSkip).map((s) => {
    const dir = dirName((s.x0 + s.x1) / 2 - (f.x0 + f.x1) / 2, (s.y0 + s.y1) / 2 - (f.y0 + f.y1) / 2);
    const g = freeDepthFrom(s, dir, obs);
    return { side: s.side, label: `Bed ${sideName[dir]}`, available: round1(Math.min(g.gap, 999)), blockedBy: g.hit?.name, dir };
  });
}

/** TV viewing geometry from a person sitting up in bed. */
export function tvViewing(items) {
  const bed = items.find((i) => i.type === 'bed'), tv = items.find((i) => i.type === 'tv');
  if (!bed || !tv) return null;
  const [bx, by] = facingOf(bed);
  // viewer sits ~24" from the headboard, centered
  const back = bed.dims.d / 2 - 24;
  const vx = bed.cx - bx * back, vy = bed.cy - by * back;
  const tx = tv.cx, ty = tv.cy, tz = tv.dims.elevation + tv.dims.h / 2;
  const dx = tx - vx, dy = ty - vy;
  const dist = Math.hypot(dx, dy);
  const off = Math.acos(Math.max(-1, Math.min(1, (dx * bx + dy * by) / (dist || 1)))) * 180 / Math.PI;
  const [fx, fy] = facingOf(tv);
  const facesViewer = (fx * -dx + fy * -dy) / (dist || 1);
  const vert = Math.atan2(tz - PLANNING.eyeHeightInBed, dist) * 180 / Math.PI;
  const diag = Math.hypot(tv.dims.w, tv.dims.h);
  return { distance: round1(dist), offAxis: round1(off), vertical: round1(vert), facesViewer: facesViewer > 0.5, diagonal: round1(diag), viewer: [vx, vy] };
}
