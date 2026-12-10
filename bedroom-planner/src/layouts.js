/**
 * STARTING ARRANGEMENT — your preferred plan, placed with exact numbers.
 *
 *  Bed:        headboard on the LEFT 16' wall, rotated 90° from under the
 *              window. Footprint X 0–84, Y 44–120. Foot → right wall = 48".
 *              (Shifted toward the window so the desk chair doesn't pinch
 *              the entrance side of the bed: that side keeps 32"+.)
 *  Nightstand: on the left wall between the bed and the window, Y 18–44.
 *  Chest:      right wall, Y 80–118 (below the adjoining doorway, which
 *              ends at Y 71 + 3.5" trim). Bed foot → chest front = 30".
 *  TV:         right wall directly above the chest (bottom 58", chest is 55").
 *              TV can't be centered on the bed — it would overlap the doorway trim.
 *  Dresser:    right wall toward the entrance, Y 125–190 (clear of the bed foot).
 *  Desk:       bottom-left corner against the bathroom wall, return along the
 *              left wall. Chair tucked 10" under the main desktop.
 *  Cabinet:    window wall, right of the window (X 106–124.5).
 */
import { makeItem, footprint } from './furniture.js';
import { clone } from './geometry.js';

export function preferredLayout() {
  return [
    makeItem('bed', 42, 82, 270),
    makeItem('nightstand', 8.5, 31, 270),
    makeItem('chest', 123, 99, 90),
    makeItem('tv', 130.5, 99, 90),
    makeItem('dresser', 123, 157.5, 90),
    makeItem('desk', 26, 172, 180, {}, { returnSide: 'right' }),
    makeItem('chair', 35, 169, 0),
    makeItem('cabinet', 115.25, 7.5, 0),
  ];
}

/**
 * Place an item with its back flush against a bedroom wall.
 * wall: 'left' | 'right' | 'top' | 'bottom'; `along` = where its near edge starts
 * (Y for left/right walls, X for top/bottom walls).
 */
export function placeAgainst(item, wall, along, bounds, gap = 0) {
  const rot = { top: 0, right: 90, bottom: 180, left: 270 }[wall];
  const it = { ...clone(item), rot };
  const f = footprint({ ...it, cx: 0, cy: 0 });
  const sx = f.x1 - f.x0, sy = f.y1 - f.y0;
  if (wall === 'left') { it.cx = bounds.x0 + gap + sx / 2; it.cy = along + sy / 2; }
  if (wall === 'right') { it.cx = bounds.x1 - gap - sx / 2; it.cy = along + sy / 2; }
  if (wall === 'top') { it.cy = bounds.y0 + gap + sy / 2; it.cx = along + sx / 2; }
  if (wall === 'bottom') { it.cy = bounds.y1 - gap - sy / 2; it.cx = along + sx / 2; }
  return it;
}

/** Length of an item along the wall it's placed against. */
export const alongLength = (item) => item.dims.w;
