// Every tuning number, colour and track control point for Velocity Circuit in one place.
// The world is a fixed 1280x720 logical area; the renderer scales it to the window, so no
// rule below depends on the screen size. The whole circuit is always visible, which keeps the
// track recognisable from a single screenshot and lets the camera add a subtle speed follow.
export const VIEW = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display rate. */
export const STEP = 1 / 60;

/** A 3-lap race on one circuit. */
export const RACE = { laps: 3, cars: 4 };

/** Closed-loop centreline control points (clockwise). Varied corners: a long bottom
 *  straight, a tight right hairpin, a fast top sweeper, an S-chicane and a left kink. */
export const TRACK_POINTS = [
  { x: 300, y: 600 },
  { x: 700, y: 645 },
  { x: 1020, y: 620 },
  { x: 1165, y: 520 },
  { x: 1140, y: 360 },
  { x: 1000, y: 240 },
  { x: 820, y: 195 },
  { x: 700, y: 300 },
  { x: 560, y: 235 },
  { x: 380, y: 175 },
  { x: 200, y: 220 },
  { x: 140, y: 360 },
  { x: 180, y: 500 },
];

export const TRACK = {
  width: 116,
  samples: 420,
  checkpoints: 8,
  /** Start/finish sits on the bottom straight, spline fraction along the loop. */
  startFraction: 0,
};

export const CAR = {
  length: 34,
  width: 18,
  /** Top speed in world units per second; shown to the player as km/h (x0.55). */
  topSpeed: 470,
  accel: 340,
  brake: 620,
  reverseTop: 140,
  grip: 7.5,
  offTrackGrip: 3.2,
  offTrackDrag: 0.55,
  /** Steering rate at low speed, falling as speed rises so the car stays drivable flat out. */
  steerLow: 3.4,
  steerHigh: 1.7,
};

export const AI = {
  /** Look-ahead distance along the centreline, in world units. */
  lookAhead: 110,
  /** Corner speed factor: AI brakes for tight corners, flat out on straights. */
  cornerSlow: 0.62,
  rubberBand: 26,
};

export const PALETTE = {
  grassLight: '#4c9a3f',
  grassDark: '#438a38',
  runoff: '#c9b458',
  asphalt: '#3a3d44',
  asphaltEdge: '#e8e8e8',
  kerbRed: '#d43a2f',
  kerbWhite: '#f5f2e8',
  tree: '#2c6e2a',
  treeDark: '#245c23',
  grandstand: '#8a5a2b',
  grandstandRoof: '#b8452f',
  water: '#3f7fb8',
  panel: 'rgba(12, 16, 24, 0.82)',
  panelEdge: '#2b3442',
  text: '#f2f5f7',
  muted: '#9aa7b5',
  gold: '#f2c94c',
  player: '#ffcf2e',
  rivals: ['#e5484d', '#3f8cff', '#2fbf71'],
  rivalNames: ['ROSA', 'KAI', 'MILO'],
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best lap is kept between visits (this browser only). */
export const BEST_KEY = 'velocity-circuit.best-lap-ms';
