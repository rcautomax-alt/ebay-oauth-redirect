/**
 * CENTRAL MEASUREMENT CONFIGURATION
 * ---------------------------------
 * Every measurement in the app lives here. Unit: INCHES.
 *
 * Plan coordinate system (matches the floor plan you described):
 *   X = horizontal distance from the LEFT wall      (0 → 132)
 *   Y = distance from the WINDOW wall (top of plan)  (0 → 264)
 *   Z = height above the floor
 *
 * Every value is tagged CONFIRMED (you measured / specified it) or
 * ESTIMATED (provisional — editable in the Settings / Item panels).
 */

export const CONFIRMED = 'confirmed';
export const ESTIMATED = 'estimated';

/* ------------------------------------------------------------------ */
/* 1. Room structure (CONFIRMED — locked)                              */
/* ------------------------------------------------------------------ */
export const ROOMS = Object.freeze({
  footprint: Object.freeze({ x0: 0, x1: 132, y0: 0, y1: 264 }), // 11' x 22'
  bedroom: Object.freeze({ x0: 0, x1: 132, y0: 0, y1: 192 }),   // 11' x 16'
  bathroom: Object.freeze({ x0: 0, x1: 80, y0: 192, y1: 264 }), // 6'8" x 6'
  entry: Object.freeze({ x0: 80, x1: 132, y0: 192, y1: 264 }),  // 4'4" x 6'
});

/** The adjoining-room doorway is CONFIRMED and therefore not part of the editable settings. */
export const ADJOINING_DOORWAY = Object.freeze({
  wall: 'right',   // the RIGHT-hand 192" bedroom wall (X = 132)
  x: 132,
  start: 38,       // begins exactly 38" from the window-wall corner
  width: 33,       // exactly 33" wide  → Y = 38 … 71
});

/* ------------------------------------------------------------------ */
/* 2. Editable structural settings (mostly ESTIMATED)                  */
/* ------------------------------------------------------------------ */
export const DEFAULT_SETTINGS = Object.freeze({
  ceilingHeight: 96,          // 8 ft
  wallThickness: 4.5,         // 2x4 stud + drywall both sides
  window: { width: 60, height: 40, sillHeight: 44, centerX: 66 },
  adjoiningDoor: { height: 80, trimWidth: 3.5 },
  // Bathroom barn door: opening in the X = 80 wall, measured along Y
  bathDoor: { start: 200, width: 30, height: 80 },
  // Exterior door: in the bottom (Y = 264) wall of the entry corridor
  exteriorDoor: { centerX: 106, width: 36, height: 80, hinge: 'right' },
  floorTile: 18,              // light square ceramic tiles
  ceilingFans: [{ x: 66, y: 96, diameter: 52 }],
});

/** Status of each structural measurement, used to badge the Settings panel. */
export const MEASUREMENT_STATUS = Object.freeze({
  'rooms.bedroom': { status: CONFIRMED, note: '132" x 192" (11\' x 16\')' },
  'rooms.footprint': { status: CONFIRMED, note: '132" x 264" (11\' x 22\')' },
  'rooms.bathroom': { status: CONFIRMED, note: '80" x 72" (6\'8" x 6\')' },
  'rooms.entry': { status: CONFIRMED, note: '52" x 72" (4\'4" x 6\')' },
  'adjoiningDoor.start': { status: CONFIRMED, note: '38" from window-wall corner' },
  'adjoiningDoor.width': { status: CONFIRMED, note: '33" opening' },
  'window.sillHeight': { status: CONFIRMED, note: 'bottom of window 44" above floor' },
  'window.centerX': { status: CONFIRMED, note: 'approximately centered on window wall' },
  ceilingHeight: { status: ESTIMATED },
  wallThickness: { status: ESTIMATED },
  'window.width': { status: ESTIMATED },
  'window.height': { status: ESTIMATED },
  'adjoiningDoor.height': { status: ESTIMATED },
  'bathDoor.start': { status: ESTIMATED },
  'bathDoor.width': { status: ESTIMATED },
  'bathDoor.height': { status: ESTIMATED },
  'exteriorDoor.centerX': { status: ESTIMATED },
  'exteriorDoor.width': { status: ESTIMATED },
  'exteriorDoor.height': { status: ESTIMATED },
  floorTile: { status: ESTIMATED },
});

/* ------------------------------------------------------------------ */
/* 3. Furniture inventory — exactly ONE of each. No Peloton.           */
/* ------------------------------------------------------------------ */
/*
 * Local frame for every item: w = width (side to side, as you face it),
 * d = depth (back → front), h = height. rot = 0 means the item's BACK is
 * toward the window wall and its FRONT faces the entrance (+Y).
 * rot 90 → back on the RIGHT wall, rot 180 → back on the bottom wall,
 * rot 270 → back on the LEFT wall.
 */
export const FURNITURE_TYPES = Object.freeze({
  bed: {
    label: 'King bed',
    dims: { w: 76, d: 84, h: 25, headboardHeight: 56, footboardHeight: 22 },
    status: { w: CONFIRMED, d: CONFIRMED, h: ESTIMATED, headboardHeight: ESTIMATED, footboardHeight: ESTIMATED },
    dimLabels: { w: 'Width', d: 'Length', h: 'Mattress top height', headboardHeight: 'Headboard height', footboardHeight: 'Footboard height' },
  },
  chest: {
    label: 'Chest of drawers',
    dims: { w: 38, d: 18, h: 55 },
    status: { w: CONFIRMED, d: CONFIRMED, h: CONFIRMED },
    clearance: { front: 30, reason: 'drawer pull-out + standing room' },
  },
  dresser: {
    label: 'Large dresser + attached mirror',
    dims: { w: 65, d: 18, h: 32, mirrorWidth: 44, mirrorHeight: 36, mirrorThickness: 2 },
    status: { w: CONFIRMED, d: CONFIRMED, h: ESTIMATED, mirrorWidth: CONFIRMED, mirrorHeight: ESTIMATED, mirrorThickness: ESTIMATED },
    dimLabels: { mirrorWidth: 'Mirror width (reported)', mirrorHeight: 'Mirror height', mirrorThickness: 'Mirror thickness' },
    clearance: { front: 30, reason: 'drawer pull-out + standing room' },
    attachedMirror: true,
  },
  nightstand: {
    label: 'Nightstand',
    dims: { w: 26, d: 17, h: 26 },
    status: { w: CONFIRMED, d: CONFIRMED, h: ESTIMATED },
    clearance: { front: 20, reason: 'drawer pull-out' },
  },
  cabinet: {
    label: 'Mirror / jewelry cabinet',
    dims: { w: 18.5, d: 15, h: 60 },
    status: { w: CONFIRMED, d: ESTIMATED, h: ESTIMATED },
    clearance: { front: 30, reason: 'door swing (18.5") + standing room' },
  },
  desk: {
    label: 'L-shaped computer desk',
    // Walmart item 5324111696 could not be retrieved from this environment
    // (site blocked). Values below are typical for a 52" L-desk — VERIFY.
    dims: { w: 52, d: 40, h: 30, mainDepth: 20, returnWidth: 18 },
    status: { w: CONFIRMED, d: ESTIMATED, h: ESTIMATED, mainDepth: ESTIMATED, returnWidth: ESTIMATED },
    dimLabels: { w: 'Main desk length', d: 'Return length (overall depth)', mainDepth: 'Main desktop depth', returnWidth: 'Return desktop width' },
    options: { returnSide: 'right' },
    clearance: { front: 36, reason: 'computer chair movement' },
  },
  chair: {
    label: 'Computer chair',
    dims: { w: 26, d: 26, h: 40, tuck: 10 },
    status: { w: ESTIMATED, d: ESTIMATED, h: ESTIMATED, tuck: ESTIMATED },
    dimLabels: { tuck: 'Can tuck under desktop by' },
  },
  tv: {
    label: 'Wall-mounted TV',
    mount: 'wall',
    dims: { w: 48.5, d: 3, h: 28, elevation: 58 },
    status: { w: ESTIMATED, d: ESTIMATED, h: ESTIMATED, elevation: ESTIMATED },
    dimLabels: { w: 'Width (55" class)', d: 'Depth incl. mount', h: 'Height', elevation: 'Bottom edge above floor' },
  },
});

export const INVENTORY = Object.freeze(Object.keys(FURNITURE_TYPES));
export const FORBIDDEN_ITEMS = Object.freeze(['peloton']);

/* ------------------------------------------------------------------ */
/* 4. Space-planning rules                                             */
/* ------------------------------------------------------------------ */
export const PLANNING = Object.freeze({
  minWalkway: 24,        // narrower than this is highlighted red
  preferredWalkway: 30,  // amber below this
  idealWalkway: 36,
  bedSideClearance: 24,
  bedSideSkip: 20,       // ignore this much of each bed side next to the headboard (nightstand zone)
  doorwayApproach: 36,   // keep-clear depth in front of the adjoining doorway
  eyeHeightInBed: 44,    // eye height sitting up in bed
  floorBlockHeight: 30,  // parts whose bottom is below this block walking
  wallSnap: 6,           // snap to wall within this distance
  edgeSnap: 4,           // snap to furniture edges within this distance
  analysisResolution: 1, // grid size (in) for walkway analysis
});

export const COLORS = Object.freeze({
  wall: '#d9c8a9',
  trim: '#f3efe6',
  tile: '#e8e2d6',
  grout: '#cfc7b8',
  cherry: '#4a1c14',
  cherryLight: '#6b2a1c',
  bedding: '#e9e1d2',
  desk: '#2b2b2e',
});
