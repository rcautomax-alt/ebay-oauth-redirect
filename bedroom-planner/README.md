# Bedroom Planner (3D)

An interactive, browser-based 3D planner for **your actual bedroom**, built programmatically from exact measurements (inches) with Three.js. No AI images, no paid services, no internet needed once downloaded.

![2D plan](docs/plan-2d.png)

| 3D orbit | Isometric | Walkthrough |
|---|---|---|
| ![](docs/orbit-3d.png) | ![](docs/isometric.png) | ![](docs/walkthrough.png) |

---

## Quick start

1. Install **Node.js 18 or newer** (free, LTS version): https://nodejs.org
2. Start the planner:
   - **Mac:** double-click `start-mac.command`. The first time, macOS may ask you to allow it: right-click → Open.
   - **Windows:** double-click `start-windows.bat`
   - **Linux:** `./start-linux.sh`
   - **Any OS (terminal):** `cd bedroom-planner` then `npm start`
3. Your browser opens to **http://localhost:8080**. If it doesn't, open that address yourself.

No `npm install` needed. Three.js is bundled in `vendor/`, so the app has zero dependencies and works offline.

**On an iPhone or iPad:** start the server on your computer with `HOST=0.0.0.0 npm start` (Mac/Linux), then open `http://<your-computer's-IP>:8080` in Safari on the same Wi-Fi.

**Run the tests:** `npm test` (39 automated checks, Node's built-in test runner).

---

## What you can do

| Feature | How |
|---|---|
| Top-down 2D floor plan | **2D Plan** button (default view) |
| 3D orbit / pan / zoom | **3D**: left-drag to orbit, right-drag or two-finger drag to pan, wheel or pinch to zoom |
| Isometric view | **Iso** |
| Eye-level walkthrough | **Walk**: WASD or arrow keys to move, Q/E to turn, drag to look. On touch, use the arrow pad. You can't walk through walls or furniture. |
| Cutaway walls | **Walls** menu: *Cutaway* (hides walls facing the camera), *Full*, *Low* (dollhouse), *Hidden* |
| Select & drag furniture | Click/tap a piece, then drag it (works in 2D, 3D and Iso) |
| Rotate 90° | **R** key, ⟳ / ⟲ buttons, double-click in the plan, or the Item tab |
| Nudge | Arrow keys = 1″, Shift + arrow = 6″ |
| Exact position | Item tab → type the left/top edge in inches |
| Change dimensions | Item tab. Every dimension is editable and badged **confirmed** or **estimated** |
| Snap | 1″ grid, plus snap flush to walls (within 6″) and to neighboring furniture edges (within 4″). Toggle in Settings. |
| Undo / redo | ↶ ↷ buttons, Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z |
| Reset | Layouts tab → **Reset to original layout** |
| Save multiple arrangements | Layouts tab → name it → Save. Stored in your browser (localStorage) and auto-saved as you work. |
| Auto-optimize | Layouts tab → **Find best arrangements**. Generates and scores alternatives; click *Switch to this* to try one. |
| PNG export | **PNG** button exports the current view (high-res floor plan, or the current 3D/iso/walk render). Also in Settings → Files. |
| Photo-realistic render | **📷 Photo** button renders a 2400×1500 "photo" of the current 3D or Walk view, with ceiling, real mirror reflections, window daylight and soft shadows. It uses the same exact-measurement model, so nothing moves. Samples are in `docs/renders/`. |
| JSON export/import | Settings → Files. Backs up everything (measurements, current layout, saved layouts). |

**Walls, windows and doorways are locked by default.** To change estimated structural measurements, untick 🔒 in Settings. The confirmed room dimensions and the adjoining doorway can't be edited at all.

---

## The room (coordinate system)

* **X** = inches from the left wall, **Y** = inches from the window wall (top of plan), **Z** = height.
* Window wall at the top, exterior entrance at the bottom.

| Space | X | Y | Size | Status |
|---|---|---|---|---|
| Bedroom | 0–132 | 0–192 | 132″ × 192″ (11′ × 16′) | confirmed |
| Bathroom | 0–80 | 192–264 | 80″ × 72″ | confirmed |
| Entry corridor | 80–132 | 192–264 | 52″ × 72″ | confirmed |
| Overall footprint | 0–132 | 0–264 | 132″ × 264″ (11′ × 22′) | confirmed |

**Openings (exactly three doorways and one window, nothing invented):**

* **Adjoining room doorway:** right wall (X = 132), Y = 38–71 (starts 38″ from the window-wall corner, 33″ wide). Trimmed opening on the bedroom side; the barn door is drawn *inside the adjoining room*. ✅ confirmed
* **Bathroom barn door:** on the shared X = 80 wall, sliding on the *entry corridor* side. Bathroom access is from the entry only. Position and width are estimated (Y 200–230, 30″).
* **Exterior door:** bottom wall of the entry corridor (36″, centered at X = 106; estimated). Leads outside.
* **Window:** centered on the top wall, sill 44″ (confirmed). Width 60″ and height 40″ are estimated. Has blinds and curtains.

**Wall placement:** perimeter walls are drawn *outside* the room rectangles. The two bathroom partitions sit on the bathroom side. That keeps the bedroom (132 × 192) and the entry corridor (52″) clear dimensions exact; the bathroom's *net* interior is reduced by one wall thickness.

**Assumption to confirm:** the entry corridor opens directly into the bedroom along Y = 192 (X 80–132) with no wall or door. That's the only way to get from the exterior door into the bedroom without inventing a doorway. Tell me if there's actually a wall or door there.

---

## Furniture (exactly one of each)

| Item | Confirmed | Estimated (editable) |
|---|---|---|
| King bed | 76″ W × 84″ L | mattress top 25″, headboard 56″, footboard 22″ |
| Chest of drawers | 38 × 18 × 55″ | — |
| Large dresser | 65″ × 18″ | height 32″ |
| Attached dresser mirror | 44″ width (reported) | height 36″, thickness 2″. Always attached to and moves with the dresser. |
| Nightstand | 26″ × 17″ | height 26″ |
| Mirror / jewelry cabinet | 18.5″ wide | depth 15″, height 60″ |
| L-shaped desk | 52″ main length | return 40″ overall depth, 20″ main desktop depth, 18″ return width, 30″ high. Return side is switchable left/right. |
| Computer chair | — | 26 × 26 × 40″, can tuck 10″ under the desktop |
| Wall-mounted TV | — | 55″ class: 48.5 × 28″, bottom edge 58″ above floor |

**Desk specs:** the Walmart page (item 5324111696) couldn't be reached from the build environment, which blocks walmart.com. The desk numbers are typical for a 52″ L-desk and are **not** square (52 × 40). Measure the box or the listing and type the real numbers into the Item tab.

**No Peloton.** Importing a file containing one (or any duplicate item) is rejected.

---

## Your starting arrangement (with calculated clearances)

| Item | Placement | Key clearance |
|---|---|---|
| King bed | Headboard on left wall, X 0–84, Y 44–120 | Foot → right wall = **48″** |
| Nightstand | Left wall, between bed and window (Y 18–44) | Window side of bed: **44″** |
| Chest | Right wall Y 80–118, directly under the TV | Bed foot → chest = **30″** (48 − 18) |
| TV | Right wall above chest, bottom at 58″ (chest is 55″) | ~108″ from viewer, 9° off-center, 15° above eye level |
| Dresser + mirror | Right wall toward the entrance (Y 125–190) | Drawer clearance 62″ |
| L-desk | Bottom-left corner on the bathroom wall, return along left wall | Chair zone 52″ deep |
| Chair | Tucked 10″ under the desk | Entrance side of bed: **36″** |
| Mirror cabinet | Window wall, right of the window | Door swing clear (68″) |

Two adjustments to your plan, both forced by the math:

1. **The bed moved 14″ toward the window.** With the bed centered, the pulled-out desk chair left only **12″** on the entrance side of the bed.
2. **The TV sits about 17″ off the bed's centerline.** A centered TV would overlap the adjoining doorway trim (the doorway ends at Y 71, plus 3.5″ trim). That costs about 9° of viewing angle, which is comfortable.

**Tightest walkway: 30″,** between the bed foot and the chest. Every route from the entrance (adjoining doorway, both bed sides, desk, dresser, window) is at least 30″. The layout scores 87/100.

---

## How the space-planning math works

* **Collision detection:** exact axis-aligned rectangles with height ranges, so the wall-mounted TV can hang over the chest but not over the dresser mirror. Touching is allowed; any overlap is refused while dragging, and the piece slides along the obstacle instead. Furniture can't leave the bedroom, so the entry corridor stays clear.
* **Clearance dimensions:** the exact distance from each face of the selected piece to the nearest wall or furniture in front of it, shown on the plan with arrows.
* **Walkway widths:** the floor is rasterized at 1″. A Euclidean distance transform gives the widest circle that fits at each point, and a "widest path" search from the exterior door finds, for each destination, the route whose *narrowest point* is as wide as possible. The bottleneck is then re-measured exactly with rectangle math. Routes are drawn on the plan: green ≥ 30″, amber 24–30″, red < 24″.
* **Drawers / chair / cabinet door:** each has a required front zone (dresser and chest 30″, nightstand 20″, desk chair 36″, cabinet 30″). Zones turn red if blocked.
* **Doorways:** a 36″ approach zone in front of the adjoining doorway. Anything in it turns the doorway red and makes the layout "not viable."
* **Optimizer:** a seeded random search places the bed (left, bathroom or right wall), nightstand beside the headboard, desk (prefers corners), chair, TV facing the bed (chest underneath when possible), dresser and cabinet flush to walls. Every candidate is collision-checked and scored on walking space, doorway access, TV viewing, bed access, workstation usability, drawer access, natural light and overall practicality. The best distinct viable layouts are listed.

**Finding:** with a 60″ window, the bed can't go on the bathroom wall. The TV would have to go on the window wall, and a 55″ TV doesn't fit on either side of the window.

---

## Project structure

```
bedroom-planner/
  index.html, styles.css     UI shell (responsive: desktop, tablet, iPhone)
  server.js                  zero-dependency local web server
  src/config.js              ★ ALL measurements: confirmed vs estimated
  src/geometry.js            room walls, openings, zones (from config only)
  src/furniture.js           footprints, parts, rotation math
  src/collision.js           collision, bounds, snapping, move/rotate rules
  src/clearance.js           gaps, walkway analysis, TV viewing
  src/optimizer.js           scoring + automatic arrangement search
  src/layouts.js             your preferred starting layout
  src/state.js               undo/redo, save/load, JSON import/export
  src/render/plan2d.js       2D floor plan + PNG export
  src/render/scene3d.js      3D scene, cameras, cutaway, walkthrough
  src/render/models.js       procedural furniture models & materials
  src/ui/panels.js, main.js  side panels and app wiring
  tests/                     geometry, doorways, inventory, collision tests
  scripts/screenshots.mjs    optional visual check (needs Playwright)
  vendor/three/              Three.js r170 (MIT)
```

## Still to confirm

* Ceiling height (96″ assumed), wall thickness (4.5″)
* Window width/height (60 × 40″)
* TV size and mount height
* Dresser height, headboard/footboard heights
* Mirror cabinet depth/height, dresser mirror height
* Bathroom and exterior door widths and positions
* L-desk return length and depths (from the Walmart listing)
* Whether the entry is open to the bedroom (assumed yes)

Update them in the app (Settings / Item tabs) or in `src/config.js`. Reference photos weren't attached to the original request, so colors and finishes follow your written description: beige walls, light square ceramic tile, dark cherry/mahogany furniture, neutral bedding.
