/** Acceptance tests: room structure, doorways, no invented walls. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildGeometry, rectW, rectL, doorways } from '../src/geometry.js';
import { ROOMS, ADJOINING_DOORWAY } from '../src/config.js';

const g = buildGeometry();

test('bedroom measures exactly 132" x 192"', () => {
  assert.equal(rectW(g.rooms.bedroom), 132);
  assert.equal(rectL(g.rooms.bedroom), 192);
  assert.deepEqual(g.rooms.bedroom, { x0: 0, x1: 132, y0: 0, y1: 192 });
});

test('entire footprint measures 132" x 264"', () => {
  assert.equal(rectW(g.rooms.footprint), 132);
  assert.equal(rectL(g.rooms.footprint), 264);
});

test('bathroom measures 80" x 72" at X 0–80, Y 192–264', () => {
  assert.deepEqual(g.rooms.bathroom, { x0: 0, x1: 80, y0: 192, y1: 264 });
  assert.equal(rectW(g.rooms.bathroom), 80);
  assert.equal(rectL(g.rooms.bathroom), 72);
});

test('entry corridor measures 52" x 72" at X 80–132, Y 192–264', () => {
  assert.deepEqual(g.rooms.entry, { x0: 80, x1: 132, y0: 192, y1: 264 });
  assert.equal(rectW(g.rooms.entry), 52);
  assert.equal(rectL(g.rooms.entry), 72);
});

test('bathroom + entry occupy the full width below the bedroom', () => {
  assert.equal(rectW(g.rooms.bathroom) + rectW(g.rooms.entry), rectW(g.rooms.bedroom));
  assert.equal(rectL(g.rooms.bedroom) + rectL(g.rooms.bathroom), rectL(g.rooms.footprint));
});

test('adjoining doorway is on the RIGHT wall, starts 38" from the window-wall corner, 33" wide', () => {
  const d = g.openings.find((o) => o.id === 'adjoining');
  assert.equal(d.wall, 'right');
  const wall = g.walls.find((w) => w.id === 'right');
  assert.equal(wall.pos, 132, 'right wall is at X = 132');
  assert.equal(wall.axis, 'y', 'right wall runs along Y (the 192" side)');
  assert.equal(d.from, 38);
  assert.equal(d.to - d.from, 33);
  assert.equal(d.to, 71);
  assert.equal(d.style, 'trimmed-opening', 'bedroom side is a trimmed opening, no swinging door');
  assert.equal(d.barnDoorSide, 'adjoining-room');
  assert.equal(ADJOINING_DOORWAY.start, 38);
  assert.equal(ADJOINING_DOORWAY.width, 33);
});

test('adjoining doorway is NOT on the window wall', () => {
  const top = g.walls.find((w) => w.id === 'top');
  assert.ok(top.openings.every((o) => o.type !== 'doorway'));
});

test('bathroom barn door is on the shared X = 80 wall and accessed from the entry corridor', () => {
  const b = g.openings.find((o) => o.id === 'bath');
  assert.equal(b.style, 'barn-door');
  assert.equal(b.accessFrom, 'entry');
  const wall = g.walls.find((w) => w.id === b.wall);
  assert.equal(wall.pos, 80);
  assert.equal(wall.axis, 'y');
  assert.ok(b.from >= 192 && b.to <= 264, 'opening lies between Y 192 and 264');
  // the wall between bedroom and bathroom has no doorway
  const bb = g.walls.find((w) => w.id === 'bathBedroom');
  assert.equal(bb.openings.length, 0, 'no direct bathroom access from the bedroom');
});

test('exterior door is at the bottom of the entry corridor and leads outside', () => {
  const e = g.openings.find((o) => o.id === 'exterior');
  assert.equal(e.wall, 'bottom');
  assert.equal(e.leadsTo, 'outside');
  assert.ok(e.from >= ROOMS.entry.x0 && e.to <= ROOMS.entry.x1, 'door lies within the entry corridor width');
});

test('window is centered on the top wall with the sill at 44"', () => {
  const w = g.openings.find((o) => o.id === 'window');
  assert.equal(w.wall, 'top');
  assert.equal(w.z0, 44);
  assert.equal((w.from + w.to) / 2, 66);
});

test('no invented walls or doorways', () => {
  assert.deepEqual(g.walls.map((w) => w.id).sort(), ['bathBedroom', 'bathEntry', 'bottom', 'left', 'right', 'top']);
  assert.deepEqual(doorways(g).map((d) => d.id).sort(), ['adjoining', 'bath', 'exterior']);
  assert.equal(g.openings.length, 4, '3 doorways + 1 window');
  // the only interior partitions are the two bathroom walls
  const bb = g.walls.find((w) => w.id === 'bathBedroom');
  assert.deepEqual([bb.from, bb.to, bb.pos], [0, 80, 192], 'bedroom/bath wall spans only the bathroom width');
  const be = g.walls.find((w) => w.id === 'bathEntry');
  assert.ok(be.from >= 192 && be.to === 264, 'bath/entry wall stays within Y 192–264');
});

test('wall pieces never intrude into the bedroom or entry corridor', () => {
  const inside = (r, R) => r.x0 < R.x1 && r.x1 > R.x0 && r.y0 < R.y1 && r.y1 > R.y0;
  for (const p of g.wallPieces) {
    assert.ok(!inside(p, g.rooms.bedroom), `${p.wall} intrudes into the bedroom`);
    assert.ok(!inside(p, g.rooms.entry), `${p.wall} intrudes into the entry`);
  }
});

test('changing estimated settings never changes the confirmed room geometry', () => {
  const g2 = buildGeometry({ wallThickness: 6, ceilingHeight: 108, window: { width: 72 } });
  assert.deepEqual(g2.rooms, g.rooms);
  assert.deepEqual(g2.openings.find((o) => o.id === 'adjoining').from, 38);
});
