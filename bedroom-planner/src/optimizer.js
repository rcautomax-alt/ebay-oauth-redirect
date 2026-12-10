/**
 * LAYOUT SCORING & AUTOMATIC OPTIMIZATION
 * Scores an arrangement 0–100 on eight criteria using the clearance math,
 * and searches for alternatives with a seeded randomized wall-placement search.
 */
import { PLANNING, FURNITURE_TYPES, ADJOINING_DOORWAY } from './config.js';
import { footprint, frontStrip, worldParts, facing } from './furniture.js';
import { validateLayout, fits, blockedZones, wallOpeningConflicts, rectsOverlap } from './collision.js';
import { analyzeWalkways, frontClearances, bedSideClearances, tvViewing, obstacles } from './clearance.js';
import { placeAgainst } from './layouts.js';
import { clone } from './geometry.js';

export const WEIGHTS = Object.freeze({
  walking: 0.20, doorways: 0.15, tv: 0.10, bedAccess: 0.15,
  desk: 0.10, drawers: 0.10, light: 0.05, practical: 0.15,
});
export const CRITERIA_LABELS = Object.freeze({
  walking: 'Walking space', doorways: 'Doorway access', tv: 'TV viewing', bedAccess: 'Bed access (both sides)',
  desk: 'Workstation usability', drawers: 'Drawer access', light: 'Natural light', practical: 'Overall practicality',
});

const clamp01 = (v) => Math.max(0, Math.min(1, v));
const ramp = (v, lo, hi) => clamp01((v - lo) / (hi - lo));
const mean = (a) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
const wallOf = (rot) => ({ 0: 'top', 90: 'right', 180: 'bottom', 270: 'left' }[rot]);

export function scoreLayout(geometry, items, { res = PLANNING.analysisResolution, paths = true } = {}) {
  const v = validateLayout(items, geometry);
  const walk = analyzeWalkways(geometry, items, res, { paths });
  const T = Object.fromEntries(walk.targets.map((t) => [t.id, t]));
  const fronts = frontClearances(geometry, items);
  const F = Object.fromEntries(fronts.map((f) => [f.id, f]));
  const sides = bedSideClearances(geometry, items);
  const tv = tvViewing(items);
  const bedRect = geometry.rooms.bedroom;

  // --- walking space
  const bedTargets = walk.targets.filter((t) => t.bedSide);
  const keyWidths = [T.adjoining?.width ?? 0, T.bath?.width ?? 0, ...bedTargets.map((t) => t.width)];
  const minKey = Math.min(...keyWidths);
  const floorArea = (bedRect.x1 - bedRect.x0) * (bedRect.y1 - bedRect.y0);
  const usedArea = obstacles(geometry, items).filter((o) => o.kind === 'item')
    .reduce((s, o) => s + (o.x1 - o.x0) * (o.y1 - o.y0), 0);
  const openFrac = 1 - usedArea / floorArea;
  const walking = 100 * (0.5 * ramp(minKey, 18, 36) + 0.3 * mean(walk.targets.map((t) => ramp(t.width, 18, 36))) + 0.2 * ramp(openFrac, 0.4, 0.7));

  // --- doorways
  const doorBlocked = v.blocked.length > 0;
  const doorways = doorBlocked ? 0 : 100 * ramp(Math.min(T.adjoining?.width ?? 0, T.bath?.width ?? 0), 24, 33);

  // --- TV
  let tvScore = 0;
  if (tv) {
    if (!tv.facesViewer) tvScore = 5;
    else {
      const s1 = 1 - ramp(tv.offAxis, 10, 45);
      const s2 = 1 - ramp(Math.abs(tv.vertical), 12, 35);
      const ratio = tv.distance / (tv.diagonal || 55);
      const s3 = ratio < 1.2 ? ramp(ratio, 0.6, 1.2) : 1 - ramp(ratio, 2.5, 4);
      tvScore = 100 * (0.45 * s1 + 0.3 * s2 + 0.25 * s3);
    }
    const tvItem = items.find((i) => i.type === 'tv');
    if (!items.some((o) => o.id !== tvItem.id && rectsOverlap(footprint(o), footprint(tvItem))) && tvItem.dims.elevation < 30) tvScore *= 0.8;
  }

  // --- bed access
  const sideW = sides.map((s, i) => Math.min(s.available, bedTargets[i]?.width ?? s.available));
  const bedAccess = sideW.length ? 100 * (0.7 * ramp(Math.min(...sideW), 18, 30) + 0.3 * ramp(Math.max(...sideW), 24, 36)) : 0;

  // --- desk
  const deskF = F.desk;
  const desk = deskF ? 100 * (0.7 * ramp(deskF.available, 24, 36) + 0.3 * ramp(T.desk?.width ?? 0, 18, 30)) : 0;

  // --- drawers
  const drawerItems = ['dresser', 'chest', 'nightstand'].map((k) => F[k]).filter(Boolean);
  const drawers = 100 * mean(drawerItems.map((f) => 0.75 * ramp(f.available, f.required * 0.6, f.required) + 0.25 * ramp(T[f.id]?.width ?? 0, 16, 26)));

  // --- natural light
  const win = geometry.window;
  const tallBlockers = v.windowConflicts.length;
  const nearWin = { x0: win.x0, x1: win.x1, y0: 0, y1: 24 };
  const blockedNear = obstacles(geometry, items).filter((o) => o.kind === 'item')
    .reduce((s, o) => s + Math.max(0, Math.min(o.x1, nearWin.x1) - Math.max(o.x0, nearWin.x0)) * Math.max(0, Math.min(o.y1, nearWin.y1) - Math.max(o.y0, nearWin.y0)), 0);
  const nearFree = 1 - blockedNear / ((nearWin.x1 - nearWin.x0) * 24);
  const light = 100 * (0.6 * (tallBlockers ? Math.max(0, 1 - 0.5 * tallBlockers) : 1) + 0.4 * clamp01(nearFree));

  // --- practicality
  const get = (t) => items.find((i) => i.type === t);
  let practical = 0;
  const bed = get('bed'), ns = get('nightstand');
  if (bed && ns) {
    const nsWall = wallOf(ns.rot), bedWall = wallOf(bed.rot);
    const fb = footprint(bed), fn = footprint(ns);
    const gapX = Math.max(fb.x0 - fn.x1, fn.x0 - fb.x1, 0), gapY = Math.max(fb.y0 - fn.y1, fn.y0 - fb.y1, 0);
    if (nsWall === bedWall && Math.max(gapX, gapY) <= 4) practical += 35;
  }
  if (F.dresser?.ok) practical += 15;
  if (F.cabinet?.ok) practical += 15;
  const dk = get('desk');
  if (dk) {
    const f = footprint(dk), B = bedRect;
    const touches = [f.x0 <= B.x0 + 0.5, f.x1 >= B.x1 - 0.5, f.y0 <= B.y0 + 0.5, f.y1 >= B.y1 - 0.5].filter(Boolean).length;
    if (touches >= 2) practical += 15; // tucked in a corner
  }
  if (tv?.facesViewer) practical += 10;
  if (v.windowConflicts.length === 0) practical += 10;

  const breakdown = { walking, doorways, tv: tvScore, bedAccess, desk, drawers, light, practical };
  for (const k in breakdown) breakdown[k] = Math.round(breakdown[k]);
  let total = Object.entries(WEIGHTS).reduce((s, [k, w]) => s + w * breakdown[k], 0);
  const minBedSide = sideW.length ? Math.min(...sideW) : 0;
  const viable = v.ok && minKey >= PLANNING.minWalkway && (T.adjoining?.width ?? 0) >= PLANNING.minWalkway && minBedSide >= 18;
  if (!v.ok) total *= 0.4;
  return {
    total: Math.round(total * 10) / 10, breakdown, viable, validation: v,
    metrics: { walkways: walk.targets, fronts, bedSides: sides, tv, openFloorPct: Math.round(openFrac * 100), minKeyWalkway: minKey },
    walk,
  };
}

/* ------------------------------------------------------------------ */
/* Search                                                              */
/* ------------------------------------------------------------------ */

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Wall stretches inside the bedroom where furniture can sit with its back flush. */
export function wallSlots(geometry) {
  const B = geometry.rooms.bedroom;
  const trim = geometry.settings.adjoiningDoor.trimWidth;
  const a0 = ADJOINING_DOORWAY.start, a1 = a0 + ADJOINING_DOORWAY.width;
  const E = geometry.rooms.entry;
  return [
    { wall: 'left', from: B.y0, to: B.y1 },
    { wall: 'right', from: B.y0, to: a0 - trim },
    { wall: 'right', from: a1 + trim, to: B.y1 },
    { wall: 'top', from: B.x0, to: B.x1 },
    { wall: 'bottom', from: B.x0, to: E.x0 }, // only the bathroom wall — the entry side is open
  ];
}

function okPlacement(item, placed, geometry) {
  if (!fits(item, placed, geometry)) return false;
  if (blockedZones([item], geometry).length) return false;
  if (wallOpeningConflicts([item], geometry).length) return false;
  return true;
}

function randomOnWall(base, slots, placed, geometry, rnd, { tries = 40, corner = 0 } = {}) {
  for (let k = 0; k < tries; k++) {
    const s = slots[Math.floor(rnd() * slots.length)];
    const len = base.dims.w;
    if (s.to - s.from < len) continue;
    let along = s.from + rnd() * (s.to - s.from - len);
    if (rnd() < corner) along = rnd() < 0.5 ? s.from : s.to - len;
    along = Math.round(along);
    const it = placeAgainst(base, s.wall, along, geometry.rooms.bedroom);
    if (okPlacement(it, placed, geometry)) return it;
  }
  return null;
}

function slotsOnWall(slots, wall) { return slots.filter((s) => s.wall === wall); }

function generateOne(geometry, template, rnd) {
  const slots = wallSlots(geometry);
  const T = Object.fromEntries(template.map((i) => [i.type, i]));
  const placed = [];

  // Bed: headboard on the left wall, the bathroom wall, or the right wall
  // (not under the window — that's the arrangement being moved away from).
  const bedSlots = slots.filter((s) => s.wall !== 'top');
  const bed = randomOnWall(T.bed, bedSlots, placed, geometry, rnd, { tries: 60 });
  if (!bed) return null;
  placed.push(bed);
  const bedWall = wallOf(bed.rot);
  const bedAlong = bedWall === 'left' || bedWall === 'right' ? footprint(bed).y0 : footprint(bed).x0;

  // Nightstand flush beside the headboard
  const nsBase = T.nightstand;
  const opts = rnd() < 0.5 ? [-1, 1] : [1, -1];
  let ns = null;
  for (const side of opts) {
    const along = side < 0 ? bedAlong - nsBase.dims.w : bedAlong + T.bed.dims.w;
    const c = placeAgainst(nsBase, bedWall, along, geometry.rooms.bedroom);
    if (okPlacement(c, placed, geometry)) { ns = c; break; }
  }
  if (!ns) return null;
  placed.push(ns);

  // Desk (prefer corners) + chair in front of it
  const deskBase = { ...clone(T.desk), options: { ...T.desk.options, returnSide: rnd() < 0.5 ? 'left' : 'right' } };
  const desk = randomOnWall(deskBase, slots, placed, geometry, rnd, { tries: 60, corner: 0.7 });
  if (!desk) return null;
  placed.push(desk);
  const strip = frontStrip(desk, T.chair.dims.d);
  const chair = { ...clone(T.chair), rot: (desk.rot + 180) % 360, cx: (strip.x0 + strip.x1) / 2, cy: (strip.y0 + strip.y1) / 2 };
  if (!fits(chair, placed, geometry)) return null;
  placed.push(chair);

  // TV on the wall the foot of the bed faces
  const [fx, fy] = facing(bed.rot);
  const tvWall = fx > 0.5 ? 'right' : fx < -0.5 ? 'left' : fy > 0.5 ? 'bottom' : 'top';
  const tvSlots = slotsOnWall(slots, tvWall);
  const center = tvWall === 'left' || tvWall === 'right' ? bed.cy : bed.cx;
  const tvBase = clone(T.tv);
  const chestFirst = rnd() < 0.6;
  let tv = null, chest = null;
  const tryTvAt = (c, elevation, maxShift = 60) => {
    for (let k = 0; k <= maxShift; k += 3) {
      for (const sign of k ? [1, -1] : [1]) {
        for (const s of tvSlots) {
          const lo = s.from, hi = s.to - tvBase.dims.w;
          if (hi < lo) continue;
          const along = c - tvBase.dims.w / 2 + sign * k;
          if (along < lo || along > hi) continue;
          const cand = placeAgainst({ ...tvBase, dims: { ...tvBase.dims, elevation } }, tvWall, along, geometry.rooms.bedroom);
          if (okPlacement(cand, placed, geometry)) return cand;
        }
      }
    }
    return null;
  };
  if (chestFirst) {
    // tall chest beneath the TV
    for (const off of [0, 6, -6, 12, -12, 20, -20]) {
      for (const s of tvSlots) {
        const along = Math.round(center + off - T.chest.dims.w / 2);
        if (along < s.from || along + T.chest.dims.w > s.to) continue;
        const c = placeAgainst(T.chest, tvWall, along, geometry.rooms.bedroom);
        if (!okPlacement(c, placed, geometry)) continue;
        placed.push(c);
        const t = tryTvAt(along + T.chest.dims.w / 2, T.chest.dims.h + 3, 6);
        if (t) { chest = c; tv = t; placed.push(t); break; }
        placed.pop();
      }
      if (tv) break;
    }
  }
  if (!tv) {
    tv = tryTvAt(center, 40);
    if (!tv) return null;
    placed.push(tv);
  }
  if (!chest) {
    chest = randomOnWall(T.chest, slots, placed, geometry, rnd);
    if (!chest) return null;
    placed.push(chest);
  }

  const dresser = randomOnWall(T.dresser, slots, placed, geometry, rnd, { tries: 80 });
  if (!dresser) return null;
  placed.push(dresser);
  const cabinet = randomOnWall(T.cabinet, slots, placed, geometry, rnd, { tries: 80 });
  if (!cabinet) return null;
  placed.push(cabinet);
  return placed;
}

function signature(items) {
  const g = (t) => items.find((i) => i.type === t);
  const f = (t) => { const it = g(t), r = footprint(it); return `${wallOf(it.rot) || 'free'}${Math.round((r.x0 + r.y0) / 30)}`; };
  return ['bed', 'desk', 'dresser', 'chest', 'cabinet'].map(f).join('|');
}

/**
 * Run the optimizer. Returns the top `count` distinct viable arrangements.
 * `template` supplies the current furniture dimensions.
 */
export async function optimize(geometry, template, { iterations = 500, count = 4, seed = 1, onProgress, yieldEvery = 25 } = {}) {
  const rnd = mulberry32(seed);
  const pool = [];
  for (let i = 0; i < iterations; i++) {
    const items = generateOne(geometry, template, rnd);
    if (items) {
      const sc = scoreLayout(geometry, items, { res: 2, paths: false });
      if (sc.viable) pool.push({ items, quick: sc.total, sig: signature(items) });
    }
    if (onProgress && i % yieldEvery === 0) { onProgress(i / iterations); await new Promise((r) => setTimeout(r, 0)); }
  }
  pool.sort((a, b) => b.quick - a.quick);
  // Variety first: the best arrangement for each bed wall, then fill by score.
  const seen = new Set(), out = [];
  const take = (p) => {
    if (seen.has(p.sig) || out.length >= count) return;
    const full = scoreLayout(geometry, p.items);
    if (!full.viable) return;
    seen.add(p.sig);
    out.push({ items: p.items.map((it) => ({ ...it, id: it.type })), score: full });
  };
  const bedWall = (p) => wallOf(p.items.find((i) => i.type === 'bed').rot);
  for (const w of ['left', 'bottom', 'right']) { const p = pool.find((q) => bedWall(q) === w); if (p) take(p); }
  for (const p of pool) take(p);
  out.sort((a, b) => b.score.total - a.score.total);
  return out;
}

export function describeArrangement(items) {
  const g = (t) => items.find((i) => i.type === t);
  const wallName = { left: 'left wall', right: 'right wall', top: 'window wall', bottom: 'bathroom wall' };
  const bed = g('bed'), desk = g('desk'), dresser = g('dresser'), chest = g('chest');
  return `Bed on ${wallName[wallOf(bed.rot)]}, desk on ${wallName[wallOf(desk.rot)]}, dresser on ${wallName[wallOf(dresser.rot)]}, chest on ${wallName[wallOf(chest.rot)]}`;
}

export { FURNITURE_TYPES, worldParts };
