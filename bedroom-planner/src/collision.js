/**
 * COLLISION DETECTION — exact axis-aligned rectangle math (plan + height).
 */
import { worldParts, localParts, localToWorldRect, footprint, label, normRot } from './furniture.js';
import { PLANNING } from './config.js';

const EPS = 1e-6;

/** Strict overlap: rectangles that merely touch do NOT collide. */
export const rectsOverlap = (a, b) =>
  a.x0 < b.x1 - EPS && b.x0 < a.x1 - EPS && a.y0 < b.y1 - EPS && b.y0 < a.y1 - EPS;
export const zOverlap = (a, b) => a.z0 < b.z1 - EPS && b.z0 < a.z1 - EPS;
export const rectInside = (r, box) =>
  r.x0 >= box.x0 - EPS && r.x1 <= box.x1 + EPS && r.y0 >= box.y0 - EPS && r.y1 <= box.y1 + EPS;
export const overlapArea = (a, b) =>
  Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

export function itemsCollide(a, b) {
  const pa = collisionParts(a, b), pb = collisionParts(b, a);
  for (const p of pa) for (const q of pb) if (rectsOverlap(p, q) && zOverlap(p, q)) return true;
  return false;
}

/**
 * Parts used for collision against `other`. The computer chair is allowed to
 * tuck under the main desktop (knee space) by `chair.dims.tuck` inches.
 */
function collisionParts(item, other) {
  if (item.type === 'desk' && other?.type === 'chair') {
    const tuck = Math.max(0, other.dims.tuck || 0);
    return localParts(item).map((p) => {
      const q = p.name === 'main' ? { ...p, y1: Math.max(p.y0, p.y1 - tuck) } : p;
      return { ...q, ...localToWorldRect(item, q) };
    });
  }
  return worldParts(item);
}

export function findCollisions(items) {
  const out = [];
  for (let i = 0; i < items.length; i++)
    for (let j = i + 1; j < items.length; j++)
      if (itemsCollide(items[i], items[j])) out.push([items[i].id, items[j].id]);
  return out;
}

export function outOfBounds(item, geometry) {
  return worldParts(item).some((p) => !rectInside(p, geometry.furnitureBounds));
}

/** Keep-clear zones (doorways, entry corridor) that an item intrudes on. */
export function blockedZones(items, geometry) {
  const out = [];
  for (const z of geometry.keepClear) {
    const blockers = items.filter((it) => worldParts(it).some((p) => p.z0 < z.zMax && rectsOverlap(p, z))).map((it) => it.id);
    if (blockers.length) out.push({ zone: z.id, label: z.label, blockers });
  }
  return out;
}

/** Items mounted on a wall must not cover a door or window opening. */
export function wallOpeningConflicts(items, geometry) {
  const out = [];
  for (const it of items) {
    for (const p of worldParts(it)) {
      for (const o of geometry.openings) {
        const w = geometry.walls.find((x) => x.id === o.wall);
        if (o.type === 'window') {
          // Anything taller than the sill standing within 6" of the window covers it.
          const r = { x0: o.from, x1: o.to, y0: 0, y1: 6 };
          if (w.id === 'top' && p.z1 > o.z0 && rectsOverlap(p, r)) out.push({ item: it.id, opening: o.id, kind: 'covers window' });
        }
      }
    }
  }
  return dedupe(out);
}
const dedupe = (arr) => arr.filter((v, i) => arr.findIndex((u) => u.item === v.item && u.opening === v.opening) === i);

export function validateLayout(items, geometry) {
  const collisions = findCollisions(items);
  const oob = items.filter((it) => outOfBounds(it, geometry)).map((it) => it.id);
  const blocked = blockedZones(items, geometry);
  const windowConflicts = wallOpeningConflicts(items, geometry);
  return {
    ok: collisions.length === 0 && oob.length === 0 && blocked.length === 0,
    collisions, outOfBounds: oob, blocked, windowConflicts,
  };
}

/** Does `item` (in its current pose) fit without hard conflicts? */
export function fits(item, others, geometry) {
  if (outOfBounds(item, geometry)) return false;
  for (const o of others) if (o.id !== item.id && itemsCollide(item, o)) return false;
  return true;
}

/** Clamp an item's center so its bounding box stays inside the bedroom. */
export function clampToBounds(item, geometry) {
  const b = geometry.furnitureBounds, f = footprint(item);
  let dx = 0, dy = 0;
  if (f.x0 < b.x0) dx = b.x0 - f.x0; else if (f.x1 > b.x1) dx = b.x1 - f.x1;
  if (f.y0 < b.y0) dy = b.y0 - f.y0; else if (f.y1 > b.y1) dy = b.y1 - f.y1;
  return { ...item, cx: item.cx + dx, cy: item.cy + dy };
}

/**
 * Attempt to move an item. Overlaps are never allowed: if the target
 * collides we slide along one axis, otherwise stay put.
 */
export function tryMove(items, id, nx, ny, geometry) {
  const it = items.find((i) => i.id === id);
  const others = items.filter((i) => i.id !== id);
  const cand = [
    clampToBounds({ ...it, cx: nx, cy: ny }, geometry),
    clampToBounds({ ...it, cx: nx, cy: it.cy }, geometry),
    clampToBounds({ ...it, cx: it.cx, cy: ny }, geometry),
  ];
  for (const c of cand) if (fits(c, others, geometry)) return { cx: c.cx, cy: c.cy, moved: c.cx !== it.cx || c.cy !== it.cy, blocked: c !== cand[0] };
  return { cx: it.cx, cy: it.cy, moved: false, blocked: true };
}

/** Rotate by ±90°, keeping the item inside the room; null if it can't fit. */
export function tryRotate(items, id, delta, geometry) {
  const it = items.find((i) => i.id === id);
  const others = items.filter((i) => i.id !== id);
  const rotated = clampToBounds({ ...it, rot: normRot(it.rot + delta) }, geometry);
  if (fits(rotated, others, geometry)) return rotated;
  // try nudging up to 24" in each direction
  for (let r = 1; r <= 24; r++) {
    for (const [dx, dy] of [[r, 0], [-r, 0], [0, r], [0, -r]]) {
      const c = clampToBounds({ ...rotated, cx: rotated.cx + dx, cy: rotated.cy + dy }, geometry);
      if (fits(c, others, geometry)) return c;
    }
  }
  return null;
}

/** Snap a proposed center to the 1" grid, walls and neighbouring furniture edges. */
export function snapPosition(item, nx, ny, items, geometry, opts = { grid: true, walls: true }) {
  const f0 = footprint(item);
  const hx = (f0.x1 - f0.x0) / 2, hy = (f0.y1 - f0.y0) / 2;
  let x0 = nx - hx, y0 = ny - hy;
  if (opts.grid) { x0 = Math.round(x0); y0 = Math.round(y0); }
  if (opts.walls) {
    const b = geometry.furnitureBounds;
    const near = (a0, a1, c0, c1, gap) => a0 < c1 + gap && c0 < a1 + gap;
    const snap1 = (lo, size, lines, tol) => {
      let best = null;
      for (const L of lines) for (const cand of [L, L - size]) {
        const d = Math.abs(cand - lo);
        if (d <= tol && (!best || d < best.d)) best = { d, v: cand };
      }
      return best;
    };
    // walls first, then edges of neighbouring furniture (within 12" across)
    const xsF = [], ysF = [];
    for (const o of items) if (o.id !== item.id && o.type !== 'tv' && item.type !== 'tv') {
      const f = footprint(o);
      if (near(y0, y0 + 2 * hy, f.y0, f.y1, 12)) xsF.push(f.x0, f.x1);
      if (near(x0, x0 + 2 * hx, f.x0, f.x1, 12)) ysF.push(f.y0, f.y1);
    }
    const sx = snap1(x0, 2 * hx, [b.x0, b.x1], PLANNING.wallSnap) || snap1(x0, 2 * hx, xsF, PLANNING.edgeSnap);
    const sy = snap1(y0, 2 * hy, [b.y0, b.y1], PLANNING.wallSnap) || snap1(y0, 2 * hy, ysF, PLANNING.edgeSnap);
    if (sx) x0 = sx.v;
    if (sy) y0 = sy.v;
  }
  return { cx: x0 + hx, cy: y0 + hy };
}

export const describeCollision = (items, [a, b]) => {
  const A = items.find((i) => i.id === a), B = items.find((i) => i.id === b);
  return `${label(A)} overlaps ${label(B)}`;
};
