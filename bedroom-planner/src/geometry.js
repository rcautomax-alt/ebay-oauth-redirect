/**
 * ROOM GEOMETRY — derived only from config + structural settings.
 * Furniture never feeds into this module, so rearranging furniture can
 * never change the room structure.
 */
import { ROOMS, ADJOINING_DOORWAY, DEFAULT_SETTINGS, PLANNING } from './config.js';

export const clone = (o) => JSON.parse(JSON.stringify(o));

export function mergeSettings(partial = {}) {
  const base = clone(DEFAULT_SETTINGS);
  const out = { ...base, ...partial };
  for (const k of ['window', 'adjoiningDoor', 'bathDoor', 'exteriorDoor']) {
    out[k] = { ...base[k], ...(partial[k] || {}) };
  }
  out.ceilingFans = clone(partial.ceilingFans || base.ceilingFans);
  return out;
}

export const rectW = (r) => r.x1 - r.x0;
export const rectL = (r) => r.y1 - r.y0;

/**
 * Build the full structural model.
 * Walls are drawn OUTSIDE the confirmed room rectangles (perimeter) and on the
 * bathroom side of the two bathroom partitions, so the bedroom (132x192) and
 * entry corridor (52 wide) clear dimensions are exact.
 */
export function buildGeometry(settingsIn) {
  const s = mergeSettings(settingsIn);
  const t = s.wallThickness;
  const H = s.ceilingHeight;
  const { footprint: F, bedroom, bathroom, entry } = ROOMS;

  const win = s.window;
  const winX0 = win.centerX - win.width / 2;
  const winX1 = win.centerX + win.width / 2;
  const adj = { y0: ADJOINING_DOORWAY.start, y1: ADJOINING_DOORWAY.start + ADJOINING_DOORWAY.width };
  const bath = { y0: s.bathDoor.start, y1: s.bathDoor.start + s.bathDoor.width };
  const ext = { x0: s.exteriorDoor.centerX - s.exteriorDoor.width / 2, x1: s.exteriorDoor.centerX + s.exteriorDoor.width / 2 };

  const openings = [
    { id: 'window', type: 'window', wall: 'top', axis: 'x', from: winX0, to: winX1, z0: win.sillHeight, z1: win.sillHeight + win.height, label: 'Window' },
    { id: 'adjoining', type: 'doorway', style: 'trimmed-opening', wall: 'right', axis: 'y', from: adj.y0, to: adj.y1, z0: 0, z1: s.adjoiningDoor.height, label: 'Adjoining room doorway', barnDoorSide: 'adjoining-room' },
    { id: 'bath', type: 'doorway', style: 'barn-door', wall: 'bathEntry', axis: 'y', from: bath.y0, to: bath.y1, z0: 0, z1: s.bathDoor.height, label: 'Bathroom barn door', barnDoorSide: 'entry', accessFrom: 'entry' },
    { id: 'exterior', type: 'doorway', style: 'swing-door', wall: 'bottom', axis: 'x', from: ext.x0, to: ext.x1, z0: 0, z1: s.exteriorDoor.height, label: 'Exterior door', leadsTo: 'outside' },
  ];
  const byWall = (w) => openings.filter((o) => o.wall === w);

  // axis: direction the wall runs. pos: coordinate of the INTERIOR face line.
  // dir: which side (+1/-1) of that line the wall thickness occupies.
  const walls = [
    { id: 'top', label: 'Window wall', axis: 'x', pos: F.y0, dir: -1, from: F.x0 - t, to: F.x1 + t, exterior: true },
    { id: 'left', label: 'Left wall', axis: 'y', pos: F.x0, dir: -1, from: F.y0, to: F.y1, exterior: true },
    { id: 'right', label: 'Right wall', axis: 'y', pos: F.x1, dir: +1, from: F.y0, to: F.y1, exterior: true },
    { id: 'bottom', label: 'Entrance wall', axis: 'x', pos: F.y1, dir: +1, from: F.x0 - t, to: F.x1 + t, exterior: true },
    { id: 'bathBedroom', label: 'Bedroom / bathroom wall', axis: 'x', pos: bathroom.y0, dir: +1, from: bathroom.x0, to: bathroom.x1, exterior: false },
    { id: 'bathEntry', label: 'Bathroom / entry wall', axis: 'y', pos: entry.x0, dir: -1, from: bathroom.y0 + t, to: bathroom.y1, exterior: false },
  ].map((w) => ({ ...w, thickness: t, height: H, openings: byWall(w.id) }));

  for (const w of walls) w.rect = wallRect(w);

  // Plan obstacles: wall pieces with full-height door openings removed.
  const wallPieces = [];
  for (const w of walls) {
    const cuts = w.openings.filter((o) => o.z0 === 0).sort((a, b) => a.from - b.from);
    let cur = w.from;
    for (const c of cuts) {
      if (c.from > cur) wallPieces.push(pieceRect(w, cur, c.from));
      cur = Math.max(cur, c.to);
    }
    if (w.to > cur) wallPieces.push(pieceRect(w, cur, w.to));
  }

  // Door openings as walkable rectangles through the wall thickness.
  const openingRects = openings.filter((o) => o.type === 'doorway').map((o) => {
    const w = walls.find((x) => x.id === o.wall);
    return { id: o.id, ...pieceRect(w, o.from, o.to) };
  });

  // Floor beyond each exterior/adjoining opening (the adjoining room and the
  // outside landing) so walkway analysis doesn't treat them as dead ends.
  const landings = [
    { id: 'adjoining', x0: F.x1 + t, x1: F.x1 + t + 36, y0: adj.y0 - 18, y1: adj.y1 + 18 },
    { id: 'exterior', x0: ext.x0 - 18, x1: ext.x1 + 18, y0: F.y1 + t, y1: F.y1 + t + 36 },
  ];

  const keepClear = [
    { id: 'adjoining', label: 'Adjoining doorway approach', x0: bedroom.x1 - PLANNING.doorwayApproach, x1: bedroom.x1, y0: adj.y0, y1: adj.y1, zMax: s.adjoiningDoor.height },
    { id: 'bath', label: 'Bathroom barn door approach', x0: entry.x0, x1: entry.x0 + 30, y0: bath.y0, y1: bath.y1, zMax: s.bathDoor.height },
    { id: 'exterior', label: 'Exterior door swing', x0: ext.x0, x1: ext.x1, y0: F.y1 - s.exteriorDoor.width, y1: F.y1, zMax: s.exteriorDoor.height },
    { id: 'entry', label: 'Entry corridor (keep clear)', ...entry, zMax: H },
  ];

  return {
    settings: s,
    rooms: { footprint: { ...F }, bedroom: { ...bedroom }, bathroom: { ...bathroom }, entry: { ...entry } },
    // Bedroom ↔ entry: open connection along Y = 192 for X = 80…132 (no wall, no door).
    entryConnection: { x0: entry.x0, x1: entry.x1, y: bedroom.y1 },
    netBathroom: { x0: bathroom.x0, x1: bathroom.x1 - t, y0: bathroom.y0 + t, y1: bathroom.y1 },
    walls,
    wallPieces,
    openings,
    openingRects,
    landings,
    keepClear,
    furnitureBounds: { ...bedroom },
    window: { x0: winX0, x1: winX1, sill: win.sillHeight, top: win.sillHeight + win.height },
  };
}

function wallRect(w) {
  return pieceRect(w, w.from, w.to);
}
function pieceRect(w, a, b) {
  const t = w.thickness;
  if (w.axis === 'x') {
    const y0 = w.dir > 0 ? w.pos : w.pos - t;
    return { x0: a, x1: b, y0, y1: y0 + t, wall: w.id, label: w.label };
  }
  const x0 = w.dir > 0 ? w.pos : w.pos - t;
  return { x0, x1: x0 + t, y0: a, y1: b, wall: w.id, label: w.label };
}

export const doorways = (g) => g.openings.filter((o) => o.type === 'doorway');
