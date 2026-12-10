import type { DetectedTarget, ReplayMarker, Waypoint } from '../types/gcs';

export interface ArenaObstacle {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  heightM: number;
  kind: 'wall' | 'pillar' | 'debris' | 'equipment';
  colorRgb: [number, number, number];
}

export interface LowTextureZone {
  id: string;
  label: string;
  sublabel: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SurvivorRoom {
  id: string;
  code: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RoomLabel {
  id: string;
  name: string;
  code: string;
  x: number;
  y: number;
}

export interface PointCloudSample {
  x: number;
  y: number;
  z: number;
  kind: ArenaObstacle['kind'];
}

export interface GroundTruthVictim {
  id: string;
  label: string;
  posture: DetectedTarget['posture'];
  x: number;
  y: number;
  z: number;
  baseConfidence: number;
  roomLabel: string;
  heightM: number;
  widthM: number;
}

// Annexure 5: Reference Arena for PS 2 - NIDAR AirMouse (15m x 15m, 8ft = 2.44m height)
export const ARENA_WIDTH = 15;
export const ARENA_DEPTH = 15;
export const ARENA_CEILING = 2.44;
export const COSTMAP_INFLATION = 0.24;
export const DEDUP_RADIUS_M = 1.25;
export const CAMERA_HFOV_RAD = (72 * Math.PI) / 180; // Luxonis OAK-D Lite RGB/Stereo HFOV
export const CAMERA_MAX_RANGE_M = 6.5;

// 2ft x 2ft (0.61m x 0.61m) Launch Area just outside bottom-left entry/exit
export const HOME_POSITION = { x: 0.5, y: -0.7, z: 0 };

// 6 x (2m x 2m) Survivor Rooms (S1..S6) matching Annexure 5 Figure 2
export const SURVIVOR_ROOMS: SurvivorRoom[] = [
  { id: 'room-s1', code: 'S1', x: 2, y: 2, w: 2, h: 2 },
  { id: 'room-s2', code: 'S2', x: 6, y: 1, w: 2, h: 2 },
  { id: 'room-s3', code: 'S3', x: 11, y: 2, w: 2, h: 2 },
  { id: 'room-s4', code: 'S4', x: 1, y: 8, w: 2, h: 2 },
  { id: 'room-s5', code: 'S5', x: 7, y: 7, w: 2, h: 2 },
  { id: 'room-s6', code: 'S6', x: 12, y: 8, w: 2, h: 2 },
];

const WALL_T = 0.12;
const WALL_H = 2.44;
const WALL_RGB: [number, number, number] = [105, 114, 128];

function hWall(id: string, x1: number, x2: number, y: number): ArenaObstacle {
  return {
    id,
    x: x1,
    y: y - WALL_T / 2,
    w: x2 - x1,
    h: WALL_T,
    heightM: WALL_H,
    kind: 'wall',
    colorRgb: WALL_RGB,
  };
}

function vWall(id: string, x: number, y1: number, y2: number): ArenaObstacle {
  return {
    id,
    x: x - WALL_T / 2,
    y: y1,
    w: WALL_T,
    h: y2 - y1,
    heightM: WALL_H,
    kind: 'wall',
    colorRgb: WALL_RGB,
  };
}

// 15x15m Reference Maze Layout (1m corridors, 2x2m survivor rooms, bottom-left entry/exit)
export const ARENA_OBSTACLES: ArenaObstacle[] = [
  // Perimeter walls (south wall leaves x=0..1 open for Launch Area)
  hWall('perim-s', 1, 15, 0),
  hWall('perim-n', 0, 15, 15),
  vWall('perim-w', 0, 0, 15),
  vWall('perim-e', 15, 0, 15),

  // Horizontal maze walls (y = 1..14)
  hWall('h-1a', 1, 5, 1),
  hWall('h-1b', 8, 11, 1),
  hWall('h-1c', 12, 14, 1),

  hWall('h-2a', 0, 1, 2),
  hWall('h-2b', 2, 4, 2), // S1 south
  hWall('h-2c', 9, 10, 2),
  hWall('h-2d', 11, 12, 2), // S3 south

  hWall('h-3a', 1, 2, 3),
  hWall('h-3b', 5, 8, 3), // S2 north
  hWall('h-3c', 10, 11, 3),
  hWall('h-3d', 13, 14, 3),

  hWall('h-4a', 2, 3, 4), // S1 north
  hWall('h-4b', 4, 6, 4),
  hWall('h-4c', 8, 10, 4),
  hWall('h-4d', 11, 13, 4), // S3 north

  hWall('h-5a', 1, 5, 5),
  hWall('h-5b', 6, 9, 5),
  hWall('h-5c', 10, 14, 5),

  hWall('h-6a', 0, 2, 6),
  hWall('h-6b', 3, 6, 6),
  hWall('h-6c', 7, 11, 6),
  hWall('h-6d', 12, 14, 6),

  hWall('h-7a', 1, 4, 7),
  hWall('h-7b', 5, 6, 7),
  hWall('h-7c', 7, 8, 7), // S5 south
  hWall('h-7d', 9, 12, 7),
  hWall('h-7e', 13, 15, 7),

  hWall('h-8a', 1, 2, 8), // S4 south
  hWall('h-8b', 4, 5, 8),
  hWall('h-8c', 12, 13, 8), // S6 south

  hWall('h-9a', 3, 4, 9),
  hWall('h-9b', 7, 9, 9), // S5 north
  hWall('h-9c', 10, 12, 9),

  hWall('h-10a', 1, 3, 10), // S4 north
  hWall('h-10b', 4, 7, 10),
  hWall('h-10c', 8, 10, 10),
  hWall('h-10d', 12, 14, 10), // S6 north

  hWall('h-11a', 0, 2, 11),
  hWall('h-11b', 3, 5, 11),
  hWall('h-11c', 6, 9, 11),
  hWall('h-11d', 10, 13, 11),

  hWall('h-12a', 1, 4, 12),
  hWall('h-12b', 5, 8, 12),
  hWall('h-12c', 9, 11, 12),
  hWall('h-12d', 12, 14, 12),

  hWall('h-13a', 2, 6, 13),
  hWall('h-13b', 7, 10, 13),
  hWall('h-13c', 11, 14, 13),

  hWall('h-14a', 1, 3, 14),
  hWall('h-14b', 4, 7, 14),
  hWall('h-14c', 8, 12, 14),
  hWall('h-14d', 13, 14, 14),

  // Vertical maze walls (x = 1..14)
  vWall('v-1a', 1, 1, 2),
  vWall('v-1b', 1, 3, 5),
  vWall('v-1c', 1, 7, 10), // S4 west
  vWall('v-1d', 1, 12, 14),

  vWall('v-2a', 2, 2, 4), // S1 west
  vWall('v-2b', 2, 6, 7),
  vWall('v-2c', 2, 10, 11),
  vWall('v-2d', 2, 13, 14),

  vWall('v-3a', 3, 1, 2),
  vWall('v-3b', 3, 8, 10), // S4 east
  vWall('v-3c', 3, 11, 12),
  vWall('v-3d', 3, 14, 15),

  vWall('v-4a', 4, 2, 4), // S1 east
  vWall('v-4b', 4, 5, 6),
  vWall('v-4c', 4, 7, 9),
  vWall('v-4d', 4, 10, 11),
  vWall('v-4e', 4, 12, 13),

  vWall('v-5a', 5, 0, 3),
  vWall('v-5b', 5, 4, 5),
  vWall('v-5c', 5, 7, 8),
  vWall('v-5d', 5, 11, 13),

  vWall('v-6a', 6, 1, 3), // S2 west
  vWall('v-6b', 6, 4, 6),
  vWall('v-6c', 6, 8, 10),
  vWall('v-6d', 6, 13, 14),

  vWall('v-7a', 7, 3, 5),
  vWall('v-7b', 7, 7, 9), // S5 west
  vWall('v-7c', 7, 10, 11),
  vWall('v-7d', 7, 12, 14),

  vWall('v-8a', 8, 1, 3), // S2 east
  vWall('v-8b', 8, 4, 5),
  vWall('v-8c', 8, 6, 7),
  vWall('v-8d', 8, 9, 10),
  vWall('v-8e', 8, 11, 12),

  vWall('v-9a', 9, 0, 2),
  vWall('v-9b', 9, 3, 4),
  vWall('v-9c', 9, 7, 9), // S5 east
  vWall('v-9d', 9, 10, 11),
  vWall('v-9e', 9, 12, 13),

  vWall('v-10a', 10, 2, 5),
  vWall('v-10b', 10, 6, 8),
  vWall('v-10c', 10, 9, 11),
  vWall('v-10d', 10, 13, 14),

  vWall('v-11a', 11, 0, 1),
  vWall('v-11b', 11, 2, 4), // S3 west
  vWall('v-11c', 11, 5, 6),
  vWall('v-11d', 11, 8, 10),
  vWall('v-11e', 11, 11, 13),

  vWall('v-12a', 12, 1, 2),
  vWall('v-12b', 12, 4, 5),
  vWall('v-12c', 12, 6, 7),
  vWall('v-12d', 12, 8, 10), // S6 west
  vWall('v-12e', 12, 13, 15),

  vWall('v-13a', 13, 2, 4), // S3 east
  vWall('v-13b', 13, 5, 6),
  vWall('v-13c', 13, 7, 8),
  vWall('v-13d', 13, 10, 12),

  vWall('v-14a', 14, 1, 3),
  vWall('v-14b', 14, 4, 6),
  vWall('v-14c', 14, 8, 10), // S6 east
  vWall('v-14d', 14, 11, 14),
];

export const LOW_TEXTURE_ZONES: LowTextureZone[] = [
  {
    id: 'ltz-corridor',
    label: 'LOW-LUX CORRIDOR',
    sublabel: '< 8 lux · VIO dropout hazard',
    x: 9.0,
    y: 5.0,
    w: 3.0,
    h: 1.0,
  },
];

export const ROOM_LABELS: RoomLabel[] = SURVIVOR_ROOMS.map((r) => ({
  id: r.id,
  code: r.code,
  name: 'SURVIVOR',
  x: r.x + r.w / 2,
  y: r.y + r.h / 2,
}));

// Autonomous 1m-corridor sweep visiting S1 -> S2 -> S3 -> S6 -> S5 -> S4 -> Launch Area
export const DEFAULT_WAYPOINTS: Waypoint[] = [
  { id: 1, label: 'WP-1', x: 0.5, y: 0.5, z: 1.25, action: 'TAKEOFF', reached: true },
  { id: 2, label: 'WP-2', x: 4.5, y: 0.5, z: 1.25, action: 'CORRIDOR', reached: true },
  { id: 3, label: 'WP-3', x: 4.5, y: 1.5, z: 1.25, action: 'SCAN', reached: false },
  { id: 4, label: 'WP-4', x: 3.5, y: 2.5, z: 1.25, action: 'SCAN', reached: false },
  { id: 5, label: 'WP-5', x: 5.5, y: 1.5, z: 1.25, action: 'CORRIDOR', reached: false },
  { id: 6, label: 'WP-6', x: 7.5, y: 0.5, z: 1.25, action: 'SCAN', reached: false },
  { id: 7, label: 'WP-7', x: 10.5, y: 0.5, z: 1.25, action: 'CORRIDOR', reached: false },
  { id: 8, label: 'WP-8', x: 12.5, y: 2.5, z: 1.25, action: 'SCAN', reached: false },
  { id: 9, label: 'WP-9', x: 14.5, y: 3.5, z: 1.25, action: 'CORRIDOR', reached: false },
  { id: 10, label: 'WP-10', x: 14.5, y: 6.5, z: 1.25, action: 'CORRIDOR', reached: false },
  { id: 11, label: 'WP-11', x: 13.5, y: 8.5, z: 1.25, action: 'SCAN', reached: false },
  { id: 12, label: 'WP-12', x: 9.5, y: 5.5, z: 1.25, action: 'CORRIDOR', reached: false },
  { id: 13, label: 'WP-13', x: 8.5, y: 7.5, z: 1.25, action: 'SCAN', reached: false },
  { id: 14, label: 'WP-14', x: 2.5, y: 8.5, z: 1.25, action: 'SCAN', reached: false },
  { id: 15, label: 'WP-15', x: 0.5, y: 5.5, z: 1.25, action: 'RTL', reached: false },
];

// 6 Ground-Truth Survivors (S1..S6) placed at the red marker locations in Annexure 5
export const GROUND_TRUTH_VICTIMS: GroundTruthVictim[] = [
  {
    id: 'S1',
    label: 'PERSON',
    posture: 'SUPINE',
    x: 2.35,
    y: 3.05,
    z: 0.34,
    baseConfidence: 0.94,
    roomLabel: 'Room S1 (2×2m)',
    heightM: 0.62,
    widthM: 0.85,
  },
  {
    id: 'S2',
    label: 'PERSON',
    posture: 'SEATED',
    x: 7.45,
    y: 1.35,
    z: 0.58,
    baseConfidence: 0.91,
    roomLabel: 'Room S2 (2×2m)',
    heightM: 1.05,
    widthM: 0.62,
  },
  {
    id: 'S3',
    label: 'PERSON',
    posture: 'CROUCHED',
    x: 11.45,
    y: 2.45,
    z: 0.52,
    baseConfidence: 0.88,
    roomLabel: 'Room S3 (2×2m)',
    heightM: 1.02,
    widthM: 0.64,
  },
  {
    id: 'S4',
    label: 'PERSON',
    posture: 'SUPINE',
    x: 2.35,
    y: 9.25,
    z: 0.34,
    baseConfidence: 0.92,
    roomLabel: 'Room S4 (2×2m)',
    heightM: 0.62,
    widthM: 0.85,
  },
  {
    id: 'S5',
    label: 'PERSON',
    posture: 'PARTIAL_OCCLUDED',
    x: 7.35,
    y: 8.15,
    z: 0.44,
    baseConfidence: 0.86,
    roomLabel: 'Room S5 (2×2m)',
    heightM: 0.88,
    widthM: 0.66,
  },
  {
    id: 'S6',
    label: 'PERSON',
    posture: 'SEATED',
    x: 13.35,
    y: 9.25,
    z: 0.56,
    baseConfidence: 0.90,
    roomLabel: 'Room S6 (2×2m)',
    heightM: 1.04,
    widthM: 0.62,
  },
];

export const REPLAY_DURATION_SEC = 110;

export const REPLAY_MARKERS: ReplayMarker[] = [
  { sec: 4, label: 'Launch Entry', kind: 'NAV' },
  { sec: 16, label: 'S1 Detected', kind: 'DETECT' },
  { sec: 28, label: 'S2 Detected', kind: 'DETECT' },
  { sec: 40, label: 'S3 Detected', kind: 'DETECT' },
  { sec: 54, label: 'S6 Detected', kind: 'DETECT' },
  { sec: 64, label: 'VIO Dropout → Flow+ToF', kind: 'WARN' },
  { sec: 74, label: 'VIO Relocalized', kind: 'LOOP' },
  { sec: 82, label: 'S5 Detected', kind: 'DETECT' },
  { sec: 96, label: 'S4 Detected', kind: 'DETECT' },
];

// Deterministic PRNG for repeatable 3D stereo SLAM point cloud sampling
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildArenaPointCloud(): PointCloudSample[] {
  const rand = mulberry32(202627);
  const pts: PointCloudSample[] = [];
  for (const obs of ARENA_OBSTACLES) {
    const len = Math.max(obs.w, obs.h);
    const countAlong = Math.max(2, Math.floor(len / 0.65));
    const layers = 3;

    for (let i = 0; i < countAlong; i++) {
      const frac = (i + 0.5) / countAlong;
      const px = obs.w >= obs.h ? obs.x + frac * obs.w : obs.x + obs.w * 0.5;
      const py = obs.h > obs.w ? obs.y + frac * obs.h : obs.y + obs.h * 0.5;

      for (let l = 0; l < layers; l++) {
        const zFrac = (l + 0.3 + (rand() - 0.5) * 0.35) / layers;
        pts.push({
          x: px + (rand() - 0.5) * 0.05,
          y: py + (rand() - 0.5) * 0.05,
          z: Math.max(0.08, Math.min(obs.heightM, zFrac * obs.heightM)),
          kind: obs.kind,
        });
      }
    }
  }
  return pts;
}

export const STATIC_POINT_CLOUD: PointCloudSample[] = buildArenaPointCloud();

export function isInsideLowTextureZone(x: number, y: number): LowTextureZone | null {
  for (const zone of LOW_TEXTURE_ZONES) {
    if (x >= zone.x && x <= zone.x + zone.w && y >= zone.y && y <= zone.y + zone.h) {
      return zone;
    }
  }
  return null;
}

export function isPointBlocked(x: number, y: number, margin = 0.22): boolean {
  if (x < margin || x > ARENA_WIDTH - margin || y < margin || y > ARENA_DEPTH - margin) {
    return true;
  }
  for (const obs of ARENA_OBSTACLES) {
    if (
      x >= obs.x - margin &&
      x <= obs.x + obs.w + margin &&
      y >= obs.y - margin &&
      y <= obs.y + obs.h + margin
    ) {
      return true;
    }
  }
  return false;
}

export interface RayHit {
  dist: number;
  x: number;
  y: number;
  obstacle: ArenaObstacle | null;
  hitVertical: boolean;
}

export function castArenaRay(
  ox: number,
  oy: number,
  angleRad: number,
  maxDist = CAMERA_MAX_RANGE_M
): RayHit {
  const dx = Math.cos(angleRad);
  const dy = Math.sin(angleRad);
  const invDx = Math.abs(dx) > 1e-7 ? 1 / dx : 1e9;
  const invDy = Math.abs(dy) > 1e-7 ? 1 / dy : 1e9;

  let closest = maxDist;
  let hitObs: ArenaObstacle | null = null;
  let hitVertical = false;

  for (let i = 0; i < ARENA_OBSTACLES.length; i++) {
    const o = ARENA_OBSTACLES[i];
    const tx1 = (o.x - ox) * invDx;
    const tx2 = (o.x + o.w - ox) * invDx;
    const tminX = tx1 < tx2 ? tx1 : tx2;
    const tmaxX = tx1 > tx2 ? tx1 : tx2;

    const ty1 = (o.y - oy) * invDy;
    const ty2 = (o.y + o.h - oy) * invDy;
    const tminY = ty1 < ty2 ? ty1 : ty2;
    const tmaxY = ty1 > ty2 ? ty1 : ty2;

    const tEnter = tminX > tminY ? tminX : tminY;
    const tExit = tmaxX < tmaxY ? tmaxX : tmaxY;

    if (tExit >= 0 && tEnter <= tExit && tEnter >= 0.05 && tEnter < closest) {
      closest = tEnter;
      hitObs = o;
      hitVertical = tminX > tminY;
    }
  }

  return {
    dist: closest,
    x: ox + dx * closest,
    y: oy + dy * closest,
    obstacle: hitObs,
    hitVertical,
  };
}

export function hasLineOfSight(x1: number, y1: number, x2: number, y2: number): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dist = Math.hypot(dx, dy);
  if (dist < 0.05) return true;
  const hit = castArenaRay(x1, y1, Math.atan2(dy, dx), dist);
  return hit.dist >= dist - 0.12;
}

export function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function formatMissionTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mm = Math.floor(s / 60);
  const ss = s % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

export function formatWallTime(date = new Date()): string {
  return date.toTimeString().slice(0, 8);
}

export function headingDegFromYaw(yawRad: number): number {
  const deg = (90 - (yawRad * 180) / Math.PI) % 360;
  return (deg + 360) % 360;
}
