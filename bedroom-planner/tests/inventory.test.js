/** Acceptance tests: furniture inventory, attached mirror, no Peloton. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { preferredLayout } from '../src/layouts.js';
import { inventoryCounts, checkInventory, localParts, worldParts, footprint } from '../src/furniture.js';
import { FURNITURE_TYPES, INVENTORY } from '../src/config.js';
import { buildGeometry } from '../src/geometry.js';
import { optimize } from '../src/optimizer.js';
import { validateImport } from '../src/state.js';

const EXPECTED = ['bed', 'chest', 'dresser', 'nightstand', 'cabinet', 'desk', 'chair', 'tv'];

test('inventory definition has exactly the 8 required item types', () => {
  assert.deepEqual([...INVENTORY].sort(), [...EXPECTED].sort());
});

test('preferred layout has exactly one of each item', () => {
  const c = inventoryCounts(preferredLayout());
  for (const t of EXPECTED) assert.equal(c[t], 1, `${t}`);
  assert.equal(preferredLayout().length, 8);
  assert.deepEqual(checkInventory(preferredLayout()), []);
});

test('there is no Peloton anywhere', () => {
  assert.ok(!('peloton' in FURNITURE_TYPES));
  assert.ok(preferredLayout().every((i) => !/peloton/i.test(i.type + i.id)));
  assert.equal(validateImport({ items: [...preferredLayout(), { type: 'peloton', cx: 10, cy: 10, rot: 0 }] }).ok, false);
});

test('duplicate furniture is rejected on import', () => {
  const items = [...preferredLayout(), { ...preferredLayout()[1] }];
  const v = validateImport({ items });
  assert.equal(v.ok, false);
  assert.ok(v.errors.some((e) => /Nightstand/.test(e)));
});

test('dresser has its attached mirror, which moves and rotates with it', () => {
  const dresser = preferredLayout().find((i) => i.type === 'dresser');
  assert.equal(FURNITURE_TYPES.dresser.attachedMirror, true);
  const mirror = localParts(dresser).find((p) => p.name === 'mirror');
  assert.ok(mirror && mirror.attached);
  assert.equal(mirror.x1 - mirror.x0, 44, 'reported 44" mirror width');
  const moved = { ...dresser, cx: dresser.cx - 30, cy: dresser.cy - 10, rot: 0 };
  const wm = worldParts(moved).find((p) => p.name === 'mirror');
  const f = footprint(moved);
  assert.ok(wm.x0 >= f.x0 && wm.x1 <= f.x1 && wm.y0 >= f.y0 && wm.y1 <= f.y1, 'mirror stays on the dresser');
  assert.equal(wm.z0, dresser.dims.h, 'mirror sits on top of the dresser');
});

test('confirmed furniture dimensions', () => {
  const d = (t) => FURNITURE_TYPES[t].dims;
  assert.deepEqual([d('bed').w, d('bed').d], [76, 84]);
  assert.deepEqual([d('chest').w, d('chest').d, d('chest').h], [38, 18, 55]);
  assert.deepEqual([d('dresser').w, d('dresser').d], [65, 18]);
  assert.deepEqual([d('nightstand').w, d('nightstand').d], [26, 17]);
  assert.equal(d('cabinet').w, 18.5);
  assert.equal(d('desk').w, 52);
});

test('L-desk is not square and its return can be on either side', () => {
  const desk = preferredLayout().find((i) => i.type === 'desk');
  assert.notEqual(desk.dims.w, desk.dims.d);
  for (const side of ['left', 'right']) {
    const parts = localParts({ ...desk, options: { returnSide: side } });
    const ret = parts.find((p) => p.name === 'return');
    assert.ok(side === 'right' ? ret.x1 === desk.dims.w / 2 : ret.x0 === -desk.dims.w / 2);
  }
});

test('optimizer arrangements also contain exactly one of each item', async () => {
  const res = await optimize(buildGeometry(), preferredLayout(), { iterations: 250, count: 3, seed: 3 });
  assert.ok(res.length >= 1);
  for (const r of res) assert.deepEqual(checkInventory(r.items), []);
});
