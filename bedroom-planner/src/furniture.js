/**
 * FURNITURE DEFINITIONS & FOOTPRINT MATH
 * Items: { id, type, cx, cy, rot, dims, options }
 *   cx, cy = center of the item's bounding box in plan (inches)
 *   rot    = 0 | 90 | 180 | 270 (see config.js for orientation meaning)
 */
import { FURNITURE_TYPES, INVENTORY } from './config.js';
import { clone } from './geometry.js';

export function makeItem(type, cx, cy, rot = 0, dimOverrides = {}, optionOverrides = {}) {
  const def = FURNITURE_TYPES[type];
  if (!def) throw new Error(`Unknown furniture type: ${type}`);
  return {
    id: type,
    type,
    cx, cy,
    rot: normRot(rot),
    dims: { ...clone(def.dims), ...dimOverrides },
    options: { ...clone(def.options || {}), ...optionOverrides },
  };
}

export const normRot = (r) => ((Math.round(r / 90) * 90) % 360 + 360) % 360;
export const label = (item) => FURNITURE_TYPES[item.type]?.label || item.type;
export const isWallMounted = (item) => FURNITURE_TYPES[item.type]?.mount === 'wall';

/** Rotate a local point into plan offsets. */
export function rotPoint(lx, ly, rot) {
  switch (normRot(rot)) {
    case 0: return [lx, ly];
    case 90: return [-ly, lx];
    case 180: return [-lx, -ly];
    default: return [ly, -lx];
  }
}
/** Unit vector the item's FRONT faces. */
export const facing = (rot) => rotPoint(0, 1, rot);

/** Local-frame parts: rectangles (x across, y back→front) with a z range. */
export function localParts(item) {
  const d = item.dims;
  const hw = d.w / 2, hd = d.d / 2;
  switch (item.type) {
    case 'bed': {
      const hb = 3, fb = 2;
      return [
        { name: 'headboard', x0: -hw, x1: hw, y0: -hd, y1: -hd + hb, z0: 0, z1: d.headboardHeight },
        { name: 'bed', x0: -hw, x1: hw, y0: -hd + hb, y1: hd - fb, z0: 0, z1: d.h + 6 },
        { name: 'footboard', x0: -hw, x1: hw, y0: hd - fb, y1: hd, z0: 0, z1: d.footboardHeight },
      ];
    }
    case 'dresser': {
      const mw = Math.min(d.mirrorWidth, d.w);
      return [
        { name: 'dresser', x0: -hw, x1: hw, y0: -hd, y1: hd, z0: 0, z1: d.h },
        { name: 'mirror', x0: -mw / 2, x1: mw / 2, y0: -hd, y1: -hd + d.mirrorThickness, z0: d.h, z1: d.h + d.mirrorHeight, attached: true },
      ];
    }
    case 'desk': {
      const right = (item.options?.returnSide || 'right') === 'right';
      const rw = Math.min(d.returnWidth, d.w);
      return [
        { name: 'main', x0: -hw, x1: hw, y0: -hd, y1: -hd + Math.min(d.mainDepth, d.d), z0: 0, z1: d.h },
        right
          ? { name: 'return', x0: hw - rw, x1: hw, y0: -hd, y1: hd, z0: 0, z1: d.h }
          : { name: 'return', x0: -hw, x1: -hw + rw, y0: -hd, y1: hd, z0: 0, z1: d.h },
      ];
    }
    case 'tv':
      return [{ name: 'tv', x0: -hw, x1: hw, y0: -hd, y1: hd, z0: d.elevation, z1: d.elevation + d.h }];
    default:
      return [{ name: item.type, x0: -hw, x1: hw, y0: -hd, y1: hd, z0: 0, z1: d.h }];
  }
}

export function localToWorldRect(item, r) {
  const a = rotPoint(r.x0, r.y0, item.rot);
  const b = rotPoint(r.x1, r.y1, item.rot);
  return {
    x0: item.cx + Math.min(a[0], b[0]), x1: item.cx + Math.max(a[0], b[0]),
    y0: item.cy + Math.min(a[1], b[1]), y1: item.cy + Math.max(a[1], b[1]),
  };
}

/** World-space parts (plan rects + z range). */
export function worldParts(item) {
  return localParts(item).map((p) => ({ ...p, ...localToWorldRect(item, p), id: item.id }));
}

/** Plan bounding box. */
export function footprint(item) {
  const sideways = item.rot === 90 || item.rot === 270;
  const sx = sideways ? item.dims.d : item.dims.w;
  const sy = sideways ? item.dims.w : item.dims.d;
  return { x0: item.cx - sx / 2, x1: item.cx + sx / 2, y0: item.cy - sy / 2, y1: item.cy + sy / 2 };
}

/** The plan rectangle of the strip directly in front of a local face. */
export function frontStrip(item, depth, localSpan = null) {
  const d = item.dims;
  let x0 = -d.w / 2, x1 = d.w / 2;
  let yFront = d.d / 2;
  if (item.type === 'desk') {
    // chair goes in front of the main desktop, beside the return
    const right = (item.options?.returnSide || 'right') === 'right';
    const rw = Math.min(d.returnWidth, d.w);
    if (right) x1 = d.w / 2 - rw; else x0 = -d.w / 2 + rw;
    yFront = -d.d / 2 + Math.min(d.mainDepth, d.d);
  }
  if (localSpan) { x0 = Math.max(x0, localSpan[0]); x1 = Math.min(x1, localSpan[1]); }
  return localToWorldRect(item, { x0, x1, y0: yFront, y1: yFront + depth });
}

/** Strips along the two long sides of the bed (skip the headboard end). */
export function bedSideStrips(bed, depth, skip) {
  const d = bed.dims;
  const yA = -d.d / 2 + skip, yB = d.d / 2;
  return [
    { side: 'A', ...localToWorldRect(bed, { x0: -d.w / 2 - depth, x1: -d.w / 2, y0: yA, y1: yB }) },
    { side: 'B', ...localToWorldRect(bed, { x0: d.w / 2, x1: d.w / 2 + depth, y0: yA, y1: yB }) },
  ];
}

export function inventoryCounts(items) {
  const c = {};
  for (const it of items) c[it.type] = (c[it.type] || 0) + 1;
  return c;
}

export function checkInventory(items) {
  const counts = inventoryCounts(items);
  const problems = [];
  for (const t of INVENTORY) if (counts[t] !== 1) problems.push(`${FURNITURE_TYPES[t].label}: expected 1, found ${counts[t] || 0}`);
  for (const t of Object.keys(counts)) if (!INVENTORY.includes(t)) problems.push(`Unexpected item: ${t}`);
  return problems;
}
