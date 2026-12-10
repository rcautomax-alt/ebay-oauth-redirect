/** Collision detection, clearances, optimizer and structure-invariance tests. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGeometry } from '../src/geometry.js';
import { preferredLayout } from '../src/layouts.js';
import { makeItem, footprint } from '../src/furniture.js';
import { rectsOverlap, itemsCollide, findCollisions, validateLayout, tryMove, tryRotate, outOfBounds, blockedZones, snapPosition } from '../src/collision.js';
import { itemGaps, analyzeWalkways, frontClearances, bedSideClearances, tvViewing } from '../src/clearance.js';
import { scoreLayout, optimize } from '../src/optimizer.js';
import { Store } from '../src/state.js';

const g = buildGeometry();

test('rectangle overlap: touching is not a collision, overlapping is', () => {
  const a = { x0: 0, x1: 10, y0: 0, y1: 10 };
  assert.equal(rectsOverlap(a, { x0: 10, x1: 20, y0: 0, y1: 10 }), false);
  assert.equal(rectsOverlap(a, { x0: 9.5, x1: 20, y0: 0, y1: 10 }), true);
});

test('wall-mounted TV above the 55" chest does not collide; lowered into it does', () => {
  const chest = makeItem('chest', 123, 100, 90);
  const tv = makeItem('tv', 130.5, 100, 90);
  assert.equal(itemsCollide(chest, tv), false);
  const low = makeItem('tv', 130.5, 100, 90, { elevation: 40 });
  assert.equal(itemsCollide(chest, low), true);
});

test('preferred layout: no collisions, nothing through walls, doorways clear', () => {
  const v = validateLayout(preferredLayout(), g);
  assert.deepEqual(v.collisions, []);
  assert.deepEqual(v.outOfBounds, []);
  assert.deepEqual(v.blocked, []);
  assert.equal(v.ok, true);
});

test('furniture cannot extend through a wall or into the entry corridor', () => {
  assert.equal(outOfBounds(makeItem('chest', 5, 100, 270), g), true);       // through left wall
  assert.equal(outOfBounds(makeItem('chest', 106, 200, 0), g), true);       // in the entry corridor
  assert.equal(outOfBounds(makeItem('chest', 9, 100, 270), g), false);
});

test('tryMove never allows overlap', () => {
  const items = preferredLayout();
  const chest = items.find((i) => i.type === 'chest');
  const dresser = items.find((i) => i.type === 'dresser');
  const r = tryMove(items, 'chest', dresser.cx, dresser.cy, g);
  const moved = items.map((i) => (i.id === 'chest' ? { ...i, cx: r.cx, cy: r.cy } : i));
  assert.deepEqual(findCollisions(moved), []);
  assert.ok(r.blocked);
  // free move works
  const free = tryMove(items, 'chest', chest.cx, chest.cy + 1, g);
  assert.equal(free.moved, true);
});

test('tryMove clamps furniture inside the bedroom', () => {
  const items = preferredLayout();
  const r = tryMove(items, 'cabinet', -50, 7.5, g);
  const cab = { ...items.find((i) => i.id === 'cabinet'), cx: r.cx, cy: r.cy };
  assert.equal(outOfBounds(cab, g), false);
});

test('rotation in 90° steps keeps the item inside the room and collision-free', () => {
  const items = preferredLayout();
  for (const id of ['cabinet', 'nightstand', 'chair']) {
    const r = tryRotate(items, id, 90, g);
    if (!r) continue;
    assert.equal(r.rot % 90, 0);
    const next = items.map((i) => (i.id === id ? r : i));
    assert.deepEqual(findCollisions(next), []);
    assert.equal(outOfBounds(r, g), false);
  }
});

test('blocked adjoining doorway is detected', () => {
  const items = preferredLayout().map((i) => (i.id === 'cabinet' ? { ...i, cx: 120, cy: 55, rot: 90 } : i));
  const b = blockedZones(items, g);
  assert.ok(b.some((z) => z.zone === 'adjoining' && z.blockers.includes('cabinet')));
  assert.equal(validateLayout(items, g).ok, false);
});

test('bed rotated against the left wall leaves exactly 48" to the opposite wall', () => {
  const bed = makeItem('bed', 42, 96, 270);
  const f = footprint(bed);
  assert.deepEqual([f.x0, f.x1], [0, 84]);
  const gaps = itemGaps(bed, g, [bed]);
  assert.equal(gaps.right.gap, 48);
});

test('an 18"-deep piece opposite the bed foot reduces that clearance to 30"', () => {
  const items = preferredLayout();
  const bed = items.find((i) => i.type === 'bed');
  assert.equal(itemGaps(bed, g, items).right.gap, 30);
  assert.equal(itemGaps(bed, g, items).right.hit.name, 'Chest of drawers');
});

test('walkway analysis: preferred layout keeps every key route at least 30"', () => {
  const w = analyzeWalkways(g, preferredLayout());
  const get = (id) => w.targets.find((t) => t.id === id);
  assert.equal(get('adjoining').width, 30, 'bed foot ↔ chest is the 30" pinch');
  assert.ok(get('bath').width >= 30);
  for (const t of w.targets) assert.ok(t.reachable && t.width >= 24, `${t.label} ${t.width}`);
});

test('walkway analysis flags a pinch below 24"', () => {
  // slide the chest 8" toward the bed: 30" walkway becomes 22"
  const items = preferredLayout().map((i) => (i.id === 'chest' ? { ...i, cx: i.cx - 8 } : i.id === 'tv' ? { ...i, cy: 150 } : i));
  const w = analyzeWalkways(g, items);
  assert.equal(w.targets.find((t) => t.id === 'adjoining').width, 22);
});

test('drawer, chair and cabinet-door clearances are measured', () => {
  const f = Object.fromEntries(frontClearances(g, preferredLayout()).map((x) => [x.id, x]));
  assert.equal(f.dresser.ok, true);
  assert.equal(f.chest.available, 30);
  assert.ok(f.desk.available >= 36, 'chair zone');
  assert.ok(f.cabinet.available >= 30, 'cabinet door swing');
  const sides = bedSideClearances(g, preferredLayout());
  assert.equal(sides.length, 2);
  for (const s of sides) assert.ok(s.available >= 30, `${s.label} ${s.available}`);
});

test('TV faces the bed with a comfortable viewing angle', () => {
  const tv = tvViewing(preferredLayout());
  assert.equal(tv.facesViewer, true);
  assert.ok(tv.offAxis < 15);
  assert.ok(tv.vertical < 20);
});

test('snap to walls pulls an item flush when within 6"', () => {
  const items = preferredLayout();
  const cab = items.find((i) => i.id === 'cabinet');
  const s = snapPosition(cab, cab.cx, cab.cy + 4, items, g, { grid: true, walls: true });
  assert.equal(footprint({ ...cab, ...s }).y0, 0);
});

test('optimizer returns ≥3 viable, collision-free arrangements', async () => {
  const res = await optimize(g, preferredLayout(), { iterations: 600, count: 4, seed: 11 });
  assert.ok(res.length >= 3, `got ${res.length}`);
  for (const r of res) {
    const v = validateLayout(r.items, g);
    assert.equal(v.ok, true);
    assert.equal(r.score.viable, true);
    assert.ok(r.score.metrics.minKeyWalkway >= 24);
  }
});

test('preferred layout scores as viable', () => {
  const s = scoreLayout(g, preferredLayout());
  assert.equal(s.viable, true);
  assert.ok(s.total > 70);
});

test('room structure is unchanged when furniture is rearranged (store)', () => {
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };
  const store = new Store(storage);
  const before = JSON.stringify(buildGeometry(store.state.settings));
  const settingsBefore = JSON.stringify(store.state.settings);
  store.commit((s) => { const c = s.items.find((i) => i.id === 'chest'); c.cy += 2; });
  const r = tryRotate(store.state.items, 'cabinet', 90, buildGeometry(store.state.settings));
  store.commit((s) => { s.items[s.items.findIndex((i) => i.id === 'cabinet')] = r; });
  store.loadLayout('x', preferredLayout());
  assert.equal(JSON.stringify(store.state.settings), settingsBefore);
  assert.equal(JSON.stringify(buildGeometry(store.state.settings)), before);
  // undo / redo
  assert.ok(store.undo());
  assert.ok(store.redo());
  // persistence + JSON round-trip
  store.saveLayout('Test');
  const store2 = new Store(storage);
  assert.ok(store2.saved.Test);
  const json = store.exportJSON();
  store2.importJSON(json);
  assert.deepEqual(store2.state.items.map((i) => i.type).sort(), store.state.items.map((i) => i.type).sort());
});
