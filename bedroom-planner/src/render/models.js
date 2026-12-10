/**
 * PROCEDURAL 3D MODELS (Three.js). Built in each item's LOCAL frame:
 *   three.x = item width axis, three.z = depth axis (back = -d/2, front = +d/2),
 *   three.y = height. All in inches.
 */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/RoundedBoxGeometry.js';
import { localParts } from '../furniture.js';

/* ---------- procedural textures ---------- */
function canvasTexture(w, h, draw) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

let _mats = null;
export function materials() {
  if (_mats) return _mats;
  const grain = canvasTexture(256, 256, (c, w, h) => {
    c.fillStyle = '#5b2216'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 90; i++) {
      const y = Math.random() * h;
      c.strokeStyle = `rgba(${30 + Math.random() * 40},${8 + Math.random() * 10},${4},${0.15 + Math.random() * 0.25})`;
      c.lineWidth = 0.5 + Math.random() * 2.5;
      c.beginPath(); c.moveTo(0, y);
      for (let x = 0; x <= w; x += 16) c.lineTo(x, y + Math.sin(x / 40 + i) * 3);
      c.stroke();
    }
  });
  const tile = (size) => canvasTexture(256, 256, (c, w, h) => {
    c.fillStyle = '#cfc6b6'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#ece6da'; c.fillRect(3, 3, w - 6, h - 6);
    const g = c.createRadialGradient(w * 0.4, h * 0.35, 10, w / 2, h / 2, w * 0.7);
    g.addColorStop(0, 'rgba(255,255,255,0.25)'); g.addColorStop(1, 'rgba(180,170,150,0.15)');
    c.fillStyle = g; c.fillRect(3, 3, w - 6, h - 6);
  });
  const fabric = canvasTexture(64, 64, (c, w, h) => {
    c.fillStyle = '#e9e1d2'; c.fillRect(0, 0, w, h);
    for (let i = 0; i < 400; i++) { c.fillStyle = `rgba(0,0,0,${Math.random() * 0.04})`; c.fillRect(Math.random() * w, Math.random() * h, 1, 1); }
  });
  _mats = {
    wood: new THREE.MeshStandardMaterial({ map: grain, color: 0xb27a6a, roughness: 0.45, metalness: 0.05 }),
    woodDark: new THREE.MeshStandardMaterial({ map: grain, color: 0x8a5446, roughness: 0.5 }),
    barn: new THREE.MeshStandardMaterial({ map: grain, color: 0xd9a274, roughness: 0.7 }),
    knob: new THREE.MeshStandardMaterial({ color: 0xc9a45c, metalness: 0.8, roughness: 0.3 }),
    mirror: new THREE.MeshStandardMaterial({ color: 0xcfe0ea, metalness: 0.95, roughness: 0.06 }),
    throw: new THREE.MeshStandardMaterial({ map: fabric, color: 0xb9a68a, roughness: 1 }),
    glass: new THREE.MeshStandardMaterial({ color: 0xbfdcf0, transparent: true, opacity: 0.35, roughness: 0.05 }),
    bedding: new THREE.MeshStandardMaterial({ map: fabric, color: 0xffffff, roughness: 1 }),
    sheet: new THREE.MeshStandardMaterial({ color: 0xf4efe6, roughness: 1 }),
    pillow: new THREE.MeshStandardMaterial({ color: 0xfaf6ef, roughness: 1 }),
    mattress: new THREE.MeshStandardMaterial({ color: 0xf2f0ea, roughness: 1 }),
    wall: new THREE.MeshStandardMaterial({ color: 0xd9c8a9, roughness: 0.95 }),
    trim: new THREE.MeshStandardMaterial({ color: 0xf3efe6, roughness: 0.6 }),
    ceiling: new THREE.MeshStandardMaterial({ color: 0xf5f3ee, roughness: 1, side: THREE.DoubleSide }),
    tile,
    metal: new THREE.MeshStandardMaterial({ color: 0x222226, metalness: 0.6, roughness: 0.4 }),
    deskTop: new THREE.MeshStandardMaterial({ color: 0x3b3430, roughness: 0.6 }),
    chair: new THREE.MeshStandardMaterial({ color: 0x2a2a2e, roughness: 0.8 }),
    tv: new THREE.MeshStandardMaterial({ color: 0x0d0d0f, roughness: 0.3, metalness: 0.4 }),
    screen: new THREE.MeshStandardMaterial({ color: 0x10161f, roughness: 0.15, metalness: 0.2, emissive: 0x0a1a2a, emissiveIntensity: 0.4 }),
    blinds: new THREE.MeshStandardMaterial({ color: 0xf7f5ef, roughness: 0.7 }),
    curtain: new THREE.MeshStandardMaterial({ color: 0xcdbb9c, roughness: 1, side: THREE.DoubleSide }),
    door: new THREE.MeshStandardMaterial({ color: 0xf1ede4, roughness: 0.6 }),
    fan: new THREE.MeshStandardMaterial({ color: 0x4a3426, roughness: 0.6 }),
    lamp: new THREE.MeshStandardMaterial({ color: 0xfff6dc, emissive: 0xfff1c8, emissiveIntensity: 0.8 }),
  };
  return _mats;
}

/** Box helper: size + center position. */
export function box(w, h, d, mat, x = 0, y = 0, z = 0, shadows = true) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(Math.max(w, 0.01), Math.max(h, 0.01), Math.max(d, 0.01)), mat);
  m.position.set(x, y, z);
  m.castShadow = shadows; m.receiveShadow = shadows;
  return m;
}

/** Soft (rounded) box from min/max corners — bedding, pillows. */
function softMM(x0, x1, y0, y1, z0, z1, mat, radius) {
  const w = x1 - x0, h = y1 - y0, d = z1 - z0;
  const r = Math.min(radius, w / 2 - 0.01, h / 2 - 0.01, d / 2 - 0.01);
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 4, r), mat);
  m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** Box from min/max corners (local item coords). */
const boxMM = (x0, x1, y0, y1, z0, z1, mat) => box(x1 - x0, y1 - y0, z1 - z0, mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);

function drawerBank(g, x0, x1, y0, y1, zFront, rows, cols, M) {
  const W = (x1 - x0) / cols, H = (y1 - y0) / rows;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const cx = x0 + W * (c + 0.5), cy = y0 + H * (r + 0.5);
    g.add(box(W - 1.2, H - 1.2, 0.8, M.woodDark, cx, cy, zFront + 0.4));
    for (const s of W > 20 ? [-W / 4, W / 4] : [0]) g.add(box(2.2, 0.8, 1, M.knob, cx + s, cy, zFront + 1.1, false));
  }
}

export function buildItemMesh(item) {
  const M = materials();
  const g = new THREE.Group();
  const d = item.dims;
  const hw = d.w / 2, hd = d.d / 2;
  switch (item.type) {
    case 'bed': {
      const hbT = 3, fbT = 2;
      // frame rails
      g.add(boxMM(-hw, hw, 4, 14, -hd + hbT, hd - fbT, M.wood));
      // mattress + bedding
      g.add(softMM(-hw + 1.5, hw - 1.5, 14, d.h - 1, -hd + hbT + 0.5, hd - fbT - 1, M.mattress, 2));
      // duvet draped over the sides, folded back below the pillows
      g.add(softMM(-hw - 1, hw + 1, 11, d.h + 1.2, -hd + hbT + 24, hd - fbT - 0.3, M.bedding, 2.2));
      g.add(softMM(-hw - 0.8, hw + 0.8, d.h - 0.5, d.h + 2.2, -hd + hbT + 21, -hd + hbT + 29, M.bedding, 1.3));
      g.add(softMM(-hw + 1, hw - 1, d.h - 1, d.h + 0.4, -hd + hbT + 1, -hd + hbT + 24, M.sheet, 0.3));
      // throw blanket across the foot
      g.add(softMM(-hw - 1.3, hw + 1.3, 14, d.h + 1.8, hd - fbT - 22, hd - fbT - 6, M.throw, 1));
      for (const s of [-1, 1]) {
        g.add(softMM(s * (hw / 2) - (hw - 7) / 2, s * (hw / 2) + (hw - 7) / 2, d.h + 0.3, d.h + 6.5, -hd + hbT + 2, -hd + hbT + 9, M.pillow, 2.8));
        g.add(softMM(s * (hw / 2) - (hw - 9) / 2, s * (hw / 2) + (hw - 9) / 2, d.h + 0.3, d.h + 5.5, -hd + hbT + 8, -hd + hbT + 19, M.pillow, 2.5));
      }
      // headboard: posts + panel
      g.add(boxMM(-hw, -hw + 3.5, 0, d.headboardHeight, -hd, -hd + hbT, M.wood));
      g.add(boxMM(hw - 3.5, hw, 0, d.headboardHeight, -hd, -hd + hbT, M.wood));
      g.add(boxMM(-hw + 3.5, hw - 3.5, 12, d.headboardHeight - 4, -hd + 0.5, -hd + hbT - 0.5, M.woodDark));
      g.add(boxMM(-hw - 0.5, hw + 0.5, d.headboardHeight - 4, d.headboardHeight, -hd - 0.3, -hd + hbT + 0.3, M.wood));
      // footboard
      g.add(boxMM(-hw, -hw + 3, 0, d.footboardHeight, hd - fbT, hd, M.wood));
      g.add(boxMM(hw - 3, hw, 0, d.footboardHeight, hd - fbT, hd, M.wood));
      g.add(boxMM(-hw + 3, hw - 3, 6, d.footboardHeight - 2, hd - fbT + 0.3, hd - 0.3, M.woodDark));
      g.add(boxMM(-hw - 0.3, hw + 0.3, d.footboardHeight - 2, d.footboardHeight, hd - fbT - 0.2, hd + 0.2, M.wood));
      break;
    }
    case 'chest': case 'nightstand': {
      const rows = item.type === 'chest' ? 5 : 2;
      g.add(boxMM(-hw, hw, 3, d.h - 1.2, -hd, hd - 0.6, M.wood));
      g.add(boxMM(-hw - 0.5, hw + 0.5, d.h - 1.2, d.h, -hd, hd + 0.5, M.wood));
      g.add(boxMM(-hw, hw, 0, 3, -hd, hd - 0.2, M.woodDark));
      drawerBank(g, -hw + 1.5, hw - 1.5, 4, d.h - 2.5, hd - 0.6, rows, 1, M);
      break;
    }
    case 'dresser': {
      g.add(boxMM(-hw, hw, 3, d.h - 1.2, -hd, hd - 0.6, M.wood));
      g.add(boxMM(-hw - 0.5, hw + 0.5, d.h - 1.2, d.h, -hd, hd + 0.5, M.wood));
      g.add(boxMM(-hw, hw, 0, 3, -hd, hd - 0.2, M.woodDark));
      drawerBank(g, -hw + 1.5, hw - 1.5, 4, d.h - 2.5, hd - 0.6, 3, 2, M);
      // attached mirror (part of the dresser — moves with it)
      const mw = Math.min(d.mirrorWidth, d.w), mh = d.mirrorHeight, mt = d.mirrorThickness;
      const mirror = new THREE.Group(); mirror.name = 'attachedMirror';
      mirror.add(boxMM(-mw / 2, mw / 2, d.h, d.h + mh, -hd, -hd + mt, M.wood));
      mirror.add(boxMM(-mw / 2 + 3, mw / 2 - 3, d.h + 3, d.h + mh - 3, -hd + mt - 0.1, -hd + mt + 0.1, M.mirror));
      g.add(mirror);
      break;
    }
    case 'cabinet': {
      g.add(boxMM(-hw, hw, 2.5, d.h - 2, -hd, hd - 0.5, M.wood));
      g.add(boxMM(-hw - 0.75, hw + 0.75, d.h - 2, d.h, -hd, hd + 0.75, M.wood));
      g.add(boxMM(-hw - 0.5, hw + 0.5, 0, 2.5, -hd, hd + 0.5, M.woodDark));
      g.add(boxMM(-hw + 1, hw - 1, 4, d.h - 3.5, hd - 0.5, hd + 0.3, M.woodDark));
      g.add(boxMM(-hw + 2.5, hw - 2.5, 5.5, d.h - 5, hd + 0.3, hd + 0.5, M.mirror));
      g.add(box(0.8, 4, 1, M.knob, hw - 2, d.h / 2, hd + 0.9, false));
      break;
    }
    case 'desk': {
      const T = 1.2;
      for (const p of localParts(item)) {
        g.add(boxMM(p.x0, p.x1, d.h - T, d.h, p.y0, p.y1, M.deskTop));
        for (const [x, z] of [[p.x0 + 1, p.y0 + 1], [p.x1 - 1, p.y0 + 1], [p.x0 + 1, p.y1 - 1], [p.x1 - 1, p.y1 - 1]])
          g.add(box(1.5, d.h - T, 1.5, M.metal, x, (d.h - T) / 2, z));
      }
      // modesty panel / crossbar along the back
      g.add(boxMM(-hw + 2, hw - 2, d.h - 8, d.h - T, -hd + 0.5, -hd + 1.2, M.metal));
      break;
    }
    case 'chair': {
      const seatY = 18;
      for (let i = 0; i < 5; i++) {
        const leg = box(1.5, 1.2, Math.min(d.w, d.d) / 2 - 1, M.metal, 0, 2, 0);
        const piv = new THREE.Group(); piv.rotation.y = (i / 5) * Math.PI * 2;
        leg.position.z = (Math.min(d.w, d.d) / 2 - 1) / 2; piv.add(leg); g.add(piv);
      }
      const col = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, seatY - 3, 12), M.metal);
      col.position.y = (seatY - 3) / 2 + 2; col.castShadow = true; g.add(col);
      g.add(box(d.w - 5, 3, d.d - 6, M.chair, 0, seatY, 1));
      g.add(boxMM(-d.w / 2 + 4, d.w / 2 - 4, seatY + 2, d.h, -hd + 1, -hd + 3.5, M.chair));
      for (const s of [-1, 1]) g.add(boxMM(s * (d.w / 2 - 2.5) - 1, s * (d.w / 2 - 2.5) + 1, seatY + 6, seatY + 8, -hd + 4, hd - 6, M.chair));
      break;
    }
    case 'tv': {
      const e = d.elevation;
      g.add(boxMM(-hw + 6, hw - 6, e + 6, e + d.h - 6, -hd, -hd + 1.5, M.metal));
      g.add(boxMM(-hw, hw, e, e + d.h, hd - 1.5, hd, M.tv));
      g.add(boxMM(-hw + 0.6, hw - 0.6, e + 0.6, e + d.h - 0.6, hd - 0.05, hd + 0.02, M.screen));
      break;
    }
  }
  g.traverse((o) => { if (o.isMesh) o.userData.itemId = item.id; });
  g.userData.itemId = item.id;
  return g;
}
