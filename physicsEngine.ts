import {
  getBcBlockSpec,
  getBcEngineSpec,
  getBcOtherSpec,
  getBcWheelRadiusWorld,
  getBcWheelSpec,
  getPartOccupancyMask,
  isBuilderPartType,
} from './builderChallengesData';
import {
  areBuilderPartsConnected,
  createBuilderSimState,
  stepBuilderPhysicsWorld,
} from './builderPhysics';
import {getConfig, MAJOR_CELL_PX, THEME} from './constants';
import {
  BlueprintPart,
  DebrisPiece,
  EnemyArchetype,
  EnemyComponentKind,
  EnemyDriveCommand,
  LevelAchievements,
  LevelDefinition,
  MissingRequirement,
  Particle,
  PartType,
  PartVariant,
  PhysicsWorldState,
  RotationDeg,
  SimBarrier,
  SimBeastBoss,
  SimBossGate,
  SimBouncePad,
  SimCargoState,
  SimEnemy,
  SimEnemyComponent,
  SimGear,
  SimMovingPlatform,
  SimPart,
  SimSeesaw,
  SimSweeper,
  SimTargetCore,
  SimTargetCrate,
  SimToyProjectile,
  SimVehicle,
  SimWheelState,
  ValidationResult,
} from './gameTypes';
import {
  getBlueprintPartFootprint,
  getLevelGridSize,
  getPartFootprint,
  isSandboxOnlyPart,
  PART_ORDER,
  PART_SPECS,
} from './levels';
import {approach, shapeAxis, TouchState} from './TouchControls';
import {clamp, gameAudio} from './utils/helper';

export const ENERGY_CELL_MASS = 1.6;
export const ENERGY_CELL_TRAY_OFFSET_Y = -14;
export const WHEEL_REST_OFFSET = 7;
export const WHEEL_MAX_DROOP = 14;
export const WHEEL_MAX_COMPRESS = -9;
const MAX_PARTICLES = 130;
const MAX_DEBRIS = 64;
const MAX_PROJECTILES = 16;

export interface TerrainSample {
  groundY: number;
  nx: number;
  ny: number;
  tx: number;
  ty: number;
  onGround: boolean;
  carryVx?: number;
  carryVy?: number;
  seesawId?: string;
}

export interface GoalZoneBounds {
  xStart: number;
  xEnd: number;
  surfaceY: number;
  yTop: number;
  yBottom: number;
}

export interface CompositeMassProperties {
  totalMass: number;
  comGridX: number;
  comGridY: number;
  comCol: number;
  comRow: number;
  inertia: number;
  cargoMassIncluded: boolean;
  partOffsets: {
    id: string;
    localX: number;
    localY: number;
    w: number;
    h: number;
    halfW: number;
    halfH: number;
    mass: number;
  }[];
  cargoTrayLocal: {localX: number; localY: number} | null;
}

export interface ResolvedPlacement {
  ok: boolean;
  col: number;
  row: number;
  w: number;
  h: number;
  rotation: RotationDeg;
  reason: string | null;
  reasonMessage: string | null;
  touchingIds: string[];
  axleMounted: boolean;
  mountPoint: {col: number; row: number} | null;
}

interface GridRect {
  col: number;
  row: number;
  w: number;
  h: number;
}

function getRect(
  part: Pick<
    BlueprintPart,
    'col' | 'row' | 'type' | 'variant' | 'rotation' | 'w' | 'h'
  >,
): GridRect {
  const fp = getBlueprintPartFootprint(part);
  return {col: part.col, row: part.row, w: fp.w, h: fp.h};
}

function rectsOverlap(a: GridRect, b: GridRect): boolean {
  return (
    a.col < b.col + b.w &&
    a.col + a.w > b.col &&
    a.row < b.row + b.h &&
    a.row + a.h > b.row
  );
}

function rectsTouchOrthogonally(a: GridRect, b: GridRect): boolean {
  const horizTouch =
    (a.col + a.w === b.col || b.col + b.w === a.col) &&
    Math.min(a.row + a.h, b.row + b.h) - Math.max(a.row, b.row) >= 1;
  if (horizTouch) return true;
  const vertTouch =
    (a.row + a.h === b.row || b.row + b.h === a.row) &&
    Math.min(a.col + a.w, b.col + b.w) - Math.max(a.col, b.col) >= 1;
  return vertTouch;
}

function isAnyWheelType(type: PartType): boolean {
  return type === 'wheel' || type === 'bc_wheel';
}

/**
 * True-radius wheel-to-wheel clearance check (r1 + r2 - 0.25 fine cells).
 */
export function wheelsConflict(a: GridRect, b: GridRect): boolean {
  const acx = a.col + a.w * 0.5;
  const acy = a.row + a.h * 0.5;
  const bcx = b.col + b.w * 0.5;
  const bcy = b.row + b.h * 0.5;
  const r1 = Math.min(a.w, a.h) * 0.5;
  const r2 = Math.min(b.w, b.h) * 0.5;
  const dist = Math.hypot(acx - bcx, acy - bcy);
  return dist < r1 + r2 - 0.2;
}

function maskedPartsOverlap(
  a: Pick<
    BlueprintPart,
    'type' | 'variant' | 'col' | 'row' | 'rotation' | 'w' | 'h'
  >,
  b: Pick<
    BlueprintPart,
    'type' | 'variant' | 'col' | 'row' | 'rotation' | 'w' | 'h'
  >,
): boolean {
  if (isBuilderPartType(a.type) || isBuilderPartType(b.type)) {
    const ra = getRect(a);
    const rb = getRect(b);
    if (!rectsOverlap(ra, rb)) return false;
    const ma = getPartOccupancyMask(a.type, a.variant, a.rotation, ra.w, ra.h);
    const mb = getPartOccupancyMask(b.type, b.variant, b.rotation, rb.w, rb.h);
    for (let r = 0; r < ma.h; r++) {
      for (let c = 0; c < ma.w; c++) {
        if (!ma.cells[r][c]) continue;
        const gx = a.col + c;
        const gy = a.row + r;
        const bc = gx - b.col;
        const br = gy - b.row;
        if (
          Number.isInteger(bc) &&
          Number.isInteger(br) &&
          bc >= 0 &&
          bc < mb.w &&
          br >= 0 &&
          br < mb.h &&
          mb.cells[br][bc]
        ) {
          return true;
        }
      }
    }
    return false;
  }
  return rectsOverlap(getRect(a), getRect(b));
}

export function arePartsConnected(
  a: Pick<
    BlueprintPart,
    'type' | 'variant' | 'col' | 'row' | 'rotation' | 'w' | 'h'
  >,
  b: Pick<
    BlueprintPart,
    'type' | 'variant' | 'col' | 'row' | 'rotation' | 'w' | 'h'
  >,
): boolean {
  // Wheels mount onto non-wheel structural parts, never floating wheel-to-wheel
  const aWheel = isAnyWheelType(a.type);
  const bWheel = isAnyWheelType(b.type);
  if (aWheel && bWheel) return false;

  if (isBuilderPartType(a.type) && isBuilderPartType(b.type)) {
    return areBuilderPartsConnected(
      {...a, id: '_a'},
      {...b, id: '_b'},
    );
  }

  // Cross-compatibility when mixing Builder Challenges parts and Free Play parts!
  if (aWheel || bWheel) {
    const wheel = aWheel ? a : b;
    const other = aWheel ? b : a;
    const rw = getRect(wheel);
    const ro = getRect(other);
    if (isBuilderPartType(other.type)) {
      const wcx = rw.col + rw.w * 0.5;
      const wcy = rw.row + rw.h * 0.5;
      const wr = Math.min(rw.w, rw.h) * 0.5;
      const m = getPartOccupancyMask(other.type, other.variant, other.rotation, ro.w, ro.h);
      for (let r = 0; r < m.h; r++) {
        for (let c = 0; c < m.w; c++) {
          if (!m.cells[r][c]) continue;
          const qx = clamp(wcx, other.col + c, other.col + c + 1);
          const qy = clamp(wcy, other.row + r, other.row + r + 1);
          if (Math.hypot(wcx - qx, wcy - qy) <= wr + 0.35) return true;
        }
      }
      return false;
    }
    if (rectsTouchOrthogonally(rw, ro) || rectsOverlap(rw, ro)) return true;
    const wcx = rw.col + rw.w * 0.5;
    const wcy = rw.row + rw.h * 0.5;
    const qx = clamp(wcx, ro.col, ro.col + ro.w);
    const qy = clamp(wcy, ro.row, ro.row + ro.h);
    return Math.hypot(wcx - qx, wcy - qy) <= Math.min(rw.w, rw.h) * 0.5 + 0.32;
  }

  if (isBuilderPartType(a.type) || isBuilderPartType(b.type)) {
    const ra = getRect(a);
    const rb = getRect(b);
    const ma = getPartOccupancyMask(a.type, a.variant, a.rotation, ra.w, ra.h);
    const mb = getPartOccupancyMask(b.type, b.variant, b.rotation, rb.w, rb.h);
    for (let r1 = 0; r1 < ma.h; r1++) {
      for (let c1 = 0; c1 < ma.w; c1++) {
        if (!ma.cells[r1][c1]) continue;
        const ax = a.col + c1;
        const ay = a.row + r1;
        for (let r2 = 0; r2 < mb.h; r2++) {
          for (let c2 = 0; c2 < mb.w; c2++) {
            if (!mb.cells[r2][c2]) continue;
            if (Math.abs(ax - (b.col + c2)) + Math.abs(ay - (b.row + r2)) === 1) {
              return true;
            }
          }
        }
      }
    }
    return false;
  }

  const ra = getRect(a);
  const rb = getRect(b);
  if (rectsTouchOrthogonally(ra, rb)) return true;
  return false;
}

export function isWheelAxleMounted(
  wheel: Pick<
    BlueprintPart,
    'id' | 'type' | 'variant' | 'col' | 'row' | 'rotation' | 'w' | 'h'
  >,
  parts: BlueprintPart[],
): boolean {
  if (!isAnyWheelType(wheel.type)) return false;
  if (wheel.type === 'bc_wheel') return true;
  const rw = getRect(wheel);
  for (const other of parts) {
    if (other.id === wheel.id || isAnyWheelType(other.type)) continue;
    if (rectsOverlap(rw, getRect(other))) return true;
  }
  return false;
}

export function computeWheelMountPoint(
  wheelRect: GridRect,
  parts: BlueprintPart[],
  ignorePartId?: string,
): {col: number; row: number; axleMounted: boolean} | null {
  const cx = wheelRect.col + wheelRect.w * 0.5;
  const cy = wheelRect.row + wheelRect.h * 0.5;

  // Prefer axle-overlaid mount point clamped onto the nearest overlapping non-wheel part
  let bestAxleDist = Infinity;
  let bestAxlePt: {col: number; row: number} | null = null;
  for (const other of parts) {
    if (other.id === ignorePartId || isAnyWheelType(other.type)) continue;
    const ro = getRect(other);
    if (rectsOverlap(wheelRect, ro)) {
      const px = clamp(cx, ro.col, ro.col + ro.w);
      const py = clamp(cy, ro.row, ro.row + ro.h);
      const d = Math.hypot(px - cx, py - cy);
      if (d < bestAxleDist) {
        bestAxleDist = d;
        bestAxlePt = {col: px, row: py};
      }
    }
  }
  if (bestAxlePt) {
    return {col: bestAxlePt.col, row: bestAxlePt.row, axleMounted: true};
  }

  // Otherwise edge-attached mount point on the shared boundary
  for (const other of parts) {
    if (other.id === ignorePartId || isAnyWheelType(other.type)) continue;
    const ro = getRect(other);
    const px = clamp(cx, ro.col, ro.col + ro.w);
    const py = clamp(cy, ro.row, ro.row + ro.h);
    if (Math.hypot(px - cx, py - cy) <= Math.min(wheelRect.w, wheelRect.h) * 0.5 + 0.38) {
      return {col: px, row: py, axleMounted: false};
    }
  }

  return null;
}

export function computePartMass(
  type: PartType,
  w: number,
  h: number,
  variant?: PartVariant,
): number {
  const area = Math.max(1, w * h);
  const areaRatio = area / 16; // 4×4 legacy cell = 16 fine cells
  switch (type) {
    case 'cockpit':
      return 2.6;
    case 'heavy_ram':
      return 3.4;
    case 'cargo_tray':
      return 1.2;
    case 'motor':
      return 1.35;
    case 'booster':
      return 1.5;
    case 'hover_fan':
      return 1.25;
    case 'hopper':
      return 1.3;
    case 'elastic_strut':
      return 0.75;
    case 'ballast':
      return 3.2; // ~3.5× beam density counterweight
    case 'launcher':
      return 1.3;
    case 'spike':
      return 1.35;
    case 'wheel': {
      const dim = Math.min(w, h);
      if (dim >= 6 || variant === 'offroad') return 2.65;
      return dim <= 2 ? 1.05 : 1.8;
    }
    case 'beam': {
      if (variant === 'light_long') return 0.32;
      if (variant === 'heavy_chassis') return 1.65;
      return Number((0.22 + 0.68 * Math.min(1.2, areaRatio)).toFixed(2));
    }
    case 'bc_block':
      return getBcBlockSpec(variant).mass;
    case 'bc_wheel':
      return getBcWheelSpec(variant).mass;
    case 'bc_engine':
      return getBcEngineSpec(variant).mass;
    case 'bc_booster':
    case 'bc_hook':
    case 'bc_steed':
    case 'bc_guard':
    case 'bc_hinge':
      return getBcOtherSpec(type)?.mass ?? 1.2;
  }
}

function reasonToMessage(reason: string | null, type: PartType): string | null {
  switch (reason) {
    case 'OUT OF BOUNDS':
      return 'Outside grid';
    case '0 LEFT':
      return `Out of stock (${PART_SPECS[type].name})`;
    case 'WHEEL AXLE':
      return 'Too close to wheel';
    case 'OVERLAP':
      return 'Overlaps another part';
    case 'CONNECT':
      return isAnyWheelType(type)
        ? 'Mount wheel on or beside a frame block'
        : 'Attach next to another part';
    default:
      return null;
  }
}

/**
 * Checks whether placing a part of (type, variant, rotation) at (col, row) is legal on the level grid.
 */
export function canPlacePartAt(
  blueprint: BlueprintPart[],
  level: LevelDefinition,
  type: PartType,
  variant: PartVariant | undefined,
  col: number,
  row: number,
  rotation: RotationDeg,
  options?: {
    ignorePartId?: string;
    explicitW?: number;
    explicitH?: number;
    skipStockCheck?: boolean;
  },
): {ok: boolean; reason: string | null; touchingIds: string[]} {
  const {cols: gridCols, rows: gridRows} = getLevelGridSize(level);
  const fp = getPartFootprint(
    type,
    variant,
    rotation,
    options?.explicitW,
    options?.explicitH,
  );

  const isExpandable = Boolean(level.isSandbox || level.expandableWorkbench);
  if (!isExpandable) {
    const epsBounds = type === 'bc_wheel' ? 0.05 : 0;
    if (
      col < -epsBounds ||
      row < -epsBounds ||
      col + fp.w > gridCols + epsBounds ||
      row + fp.h > gridRows + epsBounds
    ) {
      return {ok: false, reason: 'OUT OF BOUNDS', touchingIds: []};
    }
  }

  if (!options?.skipStockCheck && level.campaignId === 'builder') {
    const cap = level.inventory[type] ?? 0;
    if (cap <= 0) {
      return {ok: false, reason: '0 LEFT', touchingIds: []};
    }
  } else if (!options?.skipStockCheck && !level.unlimitedInventory) {
    const cap = level.inventory[type] ?? 0;
    const used = blueprint.filter(
      (p) => p.type === type && p.id !== options?.ignorePartId,
    ).length;
    if (used >= cap) {
      return {ok: false, reason: '0 LEFT', touchingIds: []};
    }
  } else if (
    !options?.skipStockCheck &&
    level.unlimitedInventory &&
    type === 'cockpit'
  ) {
    // Even in Free Play, keep 1 Cockpit
    const usedCockpits = blueprint.filter(
      (p) => p.type === 'cockpit' && p.id !== options?.ignorePartId,
    ).length;
    if (usedCockpits >= 1) {
      return {ok: false, reason: '0 LEFT', touchingIds: []};
    }
  }

  const cand: Pick<
    BlueprintPart,
    'type' | 'variant' | 'col' | 'row' | 'rotation' | 'w' | 'h'
  > = {
    type,
    variant,
    col,
    row,
    rotation,
    w: options?.explicitW,
    h: options?.explicitH,
  };
  const rCand = getRect(cand);
  const touchingIds: string[] = [];
  const candIsWheel = isAnyWheelType(type);

  for (const other of blueprint) {
    if (other.id === options?.ignorePartId) continue;
    const rOther = getRect(other);
    const otherIsWheel = isAnyWheelType(other.type);

    if (!candIsWheel && !otherIsWheel) {
      if (maskedPartsOverlap(cand, other)) {
        return {ok: false, reason: 'OVERLAP', touchingIds: []};
      }
    } else if (candIsWheel && otherIsWheel) {
      if (wheelsConflict(rCand, rOther)) {
        return {ok: false, reason: 'WHEEL AXLE', touchingIds: []};
      }
    }

    if (arePartsConnected(cand, other)) {
      touchingIds.push(other.id);
    }
  }

  const otherCount = blueprint.filter(
    (p) => p.id !== options?.ignorePartId,
  ).length;
  if (otherCount > 0 && touchingIds.length === 0) {
    return {ok: false, reason: 'CONNECT', touchingIds: []};
  }

  return {ok: true, reason: null, touchingIds};
}

/**
 * UNIFIED PLACEMENT & SMART WHEEL AXLE SNAPPING RESOLVER.
 * Shared identically by hover ghost, click placement, palette drag-and-drop,
 * moving an existing placed part, validation, and physics wheel mounts.
 */
export function resolvePartPlacement(
  blueprint: BlueprintPart[],
  level: LevelDefinition,
  type: PartType,
  variant: PartVariant | undefined,
  exactCol: number,
  exactRow: number,
  rotation: RotationDeg,
  options?: {
    ignorePartId?: string;
    explicitW?: number;
    explicitH?: number;
    skipStockCheck?: boolean;
  },
): ResolvedPlacement {
  const {cols: gridCols, rows: gridRows} = getLevelGridSize(level);
  const fp = getPartFootprint(
    type,
    variant,
    rotation,
    options?.explicitW,
    options?.explicitH,
  );

  // Half-cell snapping (0.5 increments) for bc_wheel, integer cell snapping for all other parts
  const isBcWheel = type === 'bc_wheel';
  const snapStep = isBcWheel ? 0.5 : 1;
  const snapVal = (v: number) => Math.round(v / snapStep) * snapStep;

  const rawCol = isBcWheel
    ? snapVal(exactCol - fp.w * 0.5)
    : Math.floor(exactCol - fp.w * 0.5 + 0.5);
  const rawRow = isBcWheel
    ? snapVal(exactRow - fp.h * 0.5)
    : Math.floor(exactRow - fp.h * 0.5 + 0.5);

  // Pointer outside fixed campaign grid bounds (Free Play & expandable workbenches expand dynamically!)
  const isExpandable = Boolean(level.isSandbox || level.expandableWorkbench);
  if (
    !isExpandable &&
    (exactCol < -0.5 ||
      exactRow < -0.5 ||
      exactCol > gridCols + 0.5 ||
      exactRow > gridRows + 0.5)
  ) {
    return {
      ok: false,
      col: clamp(rawCol, 0, Math.max(0, gridCols - fp.w)),
      row: clamp(rawRow, 0, Math.max(0, gridRows - fp.h)),
      w: fp.w,
      h: fp.h,
      rotation,
      reason: 'OUT OF BOUNDS',
      reasonMessage: 'Outside grid',
      touchingIds: [],
      axleMounted: false,
      mountPoint: null,
    };
  }

  const maxCol = Math.max(0, Math.floor((gridCols - fp.w) / snapStep) * snapStep);
  const maxRow = Math.max(0, Math.floor((gridRows - fp.h) / snapStep) * snapStep);
  const baseCol = isExpandable ? rawCol : clamp(rawCol, 0, maxCol);
  const baseRow = isExpandable ? rawRow : clamp(rawRow, 0, maxRow);

  // Direct placement check first
  const direct = canPlacePartAt(
    blueprint,
    level,
    type,
    variant,
    baseCol,
    baseRow,
    rotation,
    options,
  );

  if (direct.ok) {
    const mount = isAnyWheelType(type)
      ? computeWheelMountPoint(
          {col: baseCol, row: baseRow, w: fp.w, h: fp.h},
          blueprint,
          options?.ignorePartId,
        )
      : null;
    return {
      ok: true,
      col: baseCol,
      row: baseRow,
      w: fp.w,
      h: fp.h,
      rotation,
      reason: null,
      reasonMessage: null,
      touchingIds: direct.touchingIds,
      axleMounted: Boolean(mount?.axleMounted),
      mountPoint: mount ? {col: mount.col, row: mount.row} : null,
    };
  }

  // If out of stock, don't bother searching nearby cells
  if (direct.reason === '0 LEFT') {
    return {
      ok: false,
      col: baseCol,
      row: baseRow,
      w: fp.w,
      h: fp.h,
      rotation,
      reason: direct.reason,
      reasonMessage: reasonToMessage(direct.reason, type),
      touchingIds: [],
      axleMounted: false,
      mountPoint: null,
    };
  }

  // Smart Wheel Axle Snapping: search nearby cells within ±2 cells (0.5 step for bc_wheel!)
  if (isAnyWheelType(type)) {
    const candidates: {col: number; row: number; dist: number}[] = [];
    const maxSteps = isBcWheel ? 4 : 2;
    for (let dc = -maxSteps; dc <= maxSteps; dc++) {
      for (let dr = -maxSteps; dr <= maxSteps; dr++) {
        if (dc === 0 && dr === 0) continue;
        const c = baseCol + dc * snapStep;
        const r = baseRow + dr * snapStep;
        if (
          !isExpandable &&
          (c < 0 || r < 0 || c + fp.w > gridCols + 0.05 || r + fp.h > gridRows + 0.05)
        ) {
          continue;
        }
        const dist = Math.hypot(
          c + fp.w * 0.5 - exactCol,
          r + fp.h * 0.5 - exactRow,
        );
        candidates.push({col: c, row: r, dist});
      }
    }
    candidates.sort((a, b) => a.dist - b.dist);

    for (const cand of candidates) {
      const chk = canPlacePartAt(
        blueprint,
        level,
        type,
        variant,
        cand.col,
        cand.row,
        rotation,
        options,
      );
      if (chk.ok) {
        const mount = computeWheelMountPoint(
          {col: cand.col, row: cand.row, w: fp.w, h: fp.h},
          blueprint,
          options?.ignorePartId,
        );
        return {
          ok: true,
          col: cand.col,
          row: cand.row,
          w: fp.w,
          h: fp.h,
          rotation,
          reason: null,
          reasonMessage: null,
          touchingIds: chk.touchingIds,
          axleMounted: Boolean(mount?.axleMounted),
          mountPoint: mount ? {col: mount.col, row: mount.row} : null,
        };
      }
    }
  }

  return {
    ok: false,
    col: baseCol,
    row: baseRow,
    w: fp.w,
    h: fp.h,
    rotation,
    reason: direct.reason,
    reasonMessage: reasonToMessage(direct.reason, type),
    touchingIds: [],
    axleMounted: false,
    mountPoint: null,
  };
}

/**
 * Exact 2D goal/delivery pad bounds shared 1:1 between physics checks and canvas rendering.
 */
export function getGoalZoneBounds(level: LevelDefinition): GoalZoneBounds | null {
  const gz = level.goalZone;
  if (!gz) return null;
  const midX = (gz.xStart + gz.xEnd) * 0.5;
  const sampled = sampleTerrain(level, midX);
  const surfaceY =
    typeof gz.surfaceY === 'number'
      ? gz.surfaceY
      : (sampled?.groundY ?? level.spawnGroundY);
  const padH = gz.padHeight ?? 175;
  return {
    xStart: gz.xStart,
    xEnd: gz.xEnd,
    surfaceY,
    yTop: surfaceY - padH,
    yBottom: surfaceY + 24,
  };
}

/**
 * Validates that a blueprint has 1 Cockpit, no illegal overlaps (while allowing
 * axle-mounted wheels over non-wheel structural parts), all parts connected to the Cockpit,
 * inventory caps respected (bypassed when unlimitedInventory is true), and buildRequirements met.
 */
export function validateBlueprint(
  parts: BlueprintPart[],
  level: LevelDefinition,
): ValidationResult {
  const {cols: gridCols, rows: gridRows} = getLevelGridSize(level);
  const overlappingIds = new Set<string>();
  const byType = new Map<PartType, BlueprintPart[]>();
  const rects = parts.map((p) => getRect(p));

  const isBuilderMode = level.campaignId === 'builder' && Boolean(level.builderData);
  const isExpandable = Boolean(level.isSandbox || level.expandableWorkbench);

  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const r = rects[i];
    const eps = p.type === 'bc_wheel' ? 0.05 : 0;

    if (
      !isExpandable &&
      (r.col < -eps ||
        r.row < -eps ||
        r.col + r.w > gridCols + eps ||
        r.row + r.h > gridRows + eps)
    ) {
      overlappingIds.add(p.id);
    }

    const list = byType.get(p.type);
    if (list) list.push(p);
    else byType.set(p.type, [p]);

    for (let j = i + 1; j < parts.length; j++) {
      const q = parts[j];
      const rq = rects[j];
      const pW = isAnyWheelType(p.type);
      const qW = isAnyWheelType(q.type);
      if (!pW && !qW) {
        if (maskedPartsOverlap(p, q)) {
          overlappingIds.add(p.id);
          overlappingIds.add(q.id);
        }
      } else if (pW && qW) {
        if (wheelsConflict(r, rq)) {
          overlappingIds.add(p.id);
          overlappingIds.add(q.id);
        }
      }
    }
  }

  const cockpits = parts.filter((p) => p.type === 'cockpit');
  // Builder Challenges courses do NOT require a Cockpit!
  const hasCockpit = isBuilderMode ? parts.length > 0 : cockpits.length === 1;
  const hasRequiredCargoTray =
    !level.requiresCargoTray || parts.some((p) => p.type === 'cargo_tray');

  const overLimitIds = new Set<string>();
  const overLimitTypes: PartType[] = [];
  const overLimitWarnings: string[] = [];

  if (isBuilderMode && level.builderData) {
    const req = level.builderData.requirements;
    const courseNum = level.builderData.courseNumber;
    for (const p of parts) {
      if (!isBuilderPartType(p.type)) {
        overLimitIds.add(p.id);
        if (!overLimitTypes.includes(p.type)) overLimitTypes.push(p.type);
        continue;
      }
      if (p.type === 'bc_engine' && req.engines === 0) {
        overLimitIds.add(p.id);
        if (!overLimitTypes.includes('bc_engine')) {
          overLimitTypes.push('bc_engine');
          overLimitWarnings.push('Engines are prohibited on this course (must be 0).');
        }
      }
      const otherSpec = getBcOtherSpec(p.type);
      if (otherSpec && (req.other === 0 || otherSpec.skipInLevel.includes(courseNum))) {
        overLimitIds.add(p.id);
        if (!overLimitTypes.includes(p.type)) {
          overLimitTypes.push(p.type);
          overLimitWarnings.push(`${otherSpec.name} is unavailable on this course.`);
        }
      }
    }
  } else if (!level.unlimitedInventory) {
    // Also reject sandbox-only variants on non-sandbox courses
    for (const p of parts) {
      if (isSandboxOnlyPart(p.type, p.variant)) {
        overLimitIds.add(p.id);
        if (!overLimitTypes.includes(p.type)) overLimitTypes.push(p.type);
      }
    }
    for (const type of PART_ORDER) {
      const list = byType.get(type) ?? [];
      const cap = level.inventory[type] ?? 0;
      if (list.length > cap) {
        if (!overLimitTypes.includes(type)) overLimitTypes.push(type);
        for (let i = cap; i < list.length; i++) {
          overLimitIds.add(list[i].id);
        }
        const excess = list.length - cap;
        if (cap === 0) {
          overLimitWarnings.push(
            `${PART_SPECS[type].name} is unavailable in this course (remove ${excess}).`,
          );
        } else {
          overLimitWarnings.push(
            `Over inventory limit: ${PART_SPECS[type].name} (${list.length}/${cap}) — remove ${excess}.`,
          );
        }
      }
    }
  }

  // BFS graph connectivity from Cockpit (or first non-wheel part in Builder Challenges)
  const connectedIds = new Set<string>();
  const rootIdx = isBuilderMode
    ? parts.length > 0
      ? Math.max(0, parts.findIndex((p) => !isAnyWheelType(p.type)))
      : -1
    : cockpits.length > 0
      ? parts.findIndex((p) => p.id === cockpits[0].id)
      : -1;

  if (rootIdx >= 0) {
    const queue: number[] = [rootIdx];
    connectedIds.add(parts[rootIdx].id);
    while (queue.length > 0) {
      const currIdx = queue.shift()!;
      const curr = parts[currIdx];
      for (let j = 0; j < parts.length; j++) {
        const other = parts[j];
        if (connectedIds.has(other.id)) continue;
        if (arePartsConnected(curr, other)) {
          connectedIds.add(other.id);
          queue.push(j);
        }
      }
    }
  }

  const disconnectedIds = new Set<string>();
  for (const p of parts) {
    if (!connectedIds.has(p.id)) {
      disconnectedIds.add(p.id);
    }
  }

  const missingRequirements: MissingRequirement[] = [];
  if (isBuilderMode && level.builderData) {
    const req = level.builderData.requirements;
    const blockCount = parts.filter((p) => p.type === 'bc_block').length;
    const wheelCount = parts.filter((p) => p.type === 'bc_wheel').length;
    const engineCount = parts.filter((p) => p.type === 'bc_engine').length;
    const otherCount = parts.filter((p) => Boolean(getBcOtherSpec(p.type))).length;

    if (req.blocks > 0 && blockCount < req.blocks) {
      missingRequirements.push({
        partType: 'bc_block',
        label: 'Blocks',
        have: blockCount,
        need: req.blocks,
      });
    }
    if (req.wheels > 0 && wheelCount < req.wheels) {
      missingRequirements.push({
        partType: 'bc_wheel',
        label: 'Wheels',
        have: wheelCount,
        need: req.wheels,
      });
    }
    if (req.engines > 0 && engineCount < req.engines) {
      missingRequirements.push({
        partType: 'bc_engine',
        label: 'Engines',
        have: engineCount,
        need: req.engines,
      });
    }
    if (req.other > 0 && otherCount < req.other) {
      missingRequirements.push({
        partType: 'bc_booster',
        label: 'Other',
        have: otherCount,
        need: req.other,
      });
    }
  } else {
    for (const req of level.buildRequirements) {
      let have = (byType.get(req.partType) ?? []).length;
      if (level.fullPartKit) {
        if (req.partType === 'wheel') {
          have += (byType.get('bc_wheel') ?? []).length;
        } else if (req.partType === 'beam') {
          have +=
            (byType.get('bc_block') ?? []).length +
            (byType.get('heavy_ram') ?? []).length +
            (byType.get('elastic_strut') ?? []).length +
            (byType.get('ballast') ?? []).length +
            (byType.get('bc_steed') ?? []).length +
            (byType.get('bc_guard') ?? []).length;
        }
      }
      if (have < req.minCount) {
        missingRequirements.push({
          partType: req.partType,
          label: req.label,
          have,
          need: req.minCount,
        });
      }
    }
  }

  const warnings: string[] = [];
  if (!hasCockpit) {
    warnings.push(
      isBuilderMode
        ? 'Place parts to start building'
        : cockpits.length === 0
          ? 'Place 1 Cockpit'
          : 'Keep only 1 Cockpit',
    );
  }
  for (const w of overLimitWarnings) {
    warnings.push(w);
  }
  if (overlappingIds.size > 0) {
    warnings.push('Separate overlapping parts');
  }
  if (disconnectedIds.size > 0) {
    warnings.push('Connect all parts to Cockpit');
  }

  const unmetItems: {partType: PartType; diff: number; fallbackLabel: string}[] =
    [];
  for (const miss of missingRequirements) {
    if (miss.partType === 'cockpit' && !hasCockpit) continue;
    unmetItems.push({
      partType: miss.partType,
      diff: miss.need - miss.have,
      fallbackLabel: miss.label,
    });
  }
  if (
    !hasRequiredCargoTray &&
    !unmetItems.some((item) => item.partType === 'cargo_tray')
  ) {
    unmetItems.push({
      partType: 'cargo_tray',
      diff: 1,
      fallbackLabel: 'Cargo Tray',
    });
  }

  if (unmetItems.length > 0) {
    const compact = unmetItems.length >= 4;
    const phrases = unmetItems.map(({partType, diff, fallbackLabel}) => {
      let singular = fallbackLabel;
      let plural = `${fallbackLabel}s`;
      switch (partType) {
        case 'beam':
          singular = 'Block';
          plural = 'Blocks';
          break;
        case 'wheel':
          singular = 'Wheel';
          plural = 'Wheels';
          break;
        case 'cargo_tray':
          singular = compact ? 'Tray' : 'Cargo Tray';
          plural = compact ? 'Trays' : 'Cargo Trays';
          break;
        case 'motor':
          singular = 'Motor';
          plural = 'Motors';
          break;
        case 'booster':
          singular = 'Engine';
          plural = 'Engines';
          break;
        case 'heavy_ram':
          singular = compact ? 'Ram' : 'Heavy Ram';
          plural = compact ? 'Rams' : 'Heavy Rams';
          break;
        case 'spike':
          singular = 'Spike';
          plural = 'Spikes';
          break;
        case 'cockpit':
          singular = 'Cockpit';
          plural = 'Cockpits';
          break;
        case 'bc_block':
          singular = 'Block';
          plural = 'Blocks';
          break;
        case 'bc_wheel':
          singular = 'Wheel';
          plural = 'Wheels';
          break;
        case 'bc_engine':
          singular = 'Engine';
          plural = 'Engines';
          break;
        case 'bc_booster':
        case 'bc_hook':
        case 'bc_steed':
        case 'bc_guard':
        case 'bc_hinge':
          singular = 'Other Part';
          plural = 'Other Parts';
          break;
      }
      return `${diff} ${diff === 1 ? singular : plural}`;
    });
    warnings.push(`Need ${phrases.join(', ')}`);
  }

  const advisoryWarning =
    parts.length > 120
      ? `Large contraption (${parts.length} parts) — physics may feel heavier.`
      : null;

  return {
    valid:
      hasCockpit &&
      hasRequiredCargoTray &&
      overlappingIds.size === 0 &&
      disconnectedIds.size === 0 &&
      overLimitIds.size === 0 &&
      overLimitTypes.length === 0 &&
      missingRequirements.length === 0,
    hasCockpit,
    hasRequiredCargoTray,
    disconnectedIds,
    overlappingIds,
    overLimitIds,
    overLimitTypes,
    missingRequirements,
    warnings,
    advisoryWarning,
  };
}

/**
 * Shared mass, Center of Mass, and moment of inertia solver using true fine-grid footprints.
 */
export function computeMassProperties(
  parts: BlueprintPart[],
  includeLoadedCargo: boolean,
  fineCellPx: number,
): CompositeMassProperties | null {
  if (parts.length === 0) return null;

  let totalMass = 0;
  let sumX = 0;
  let sumY = 0;
  let trayPart: {p: BlueprintPart; w: number; h: number} | null = null;

  const partGeom = parts.map((p) => {
    const fp = getBlueprintPartFootprint(p);
    const m = computePartMass(p.type, fp.w, fp.h, p.variant);
    const gx = (p.col + fp.w * 0.5) * fineCellPx;
    const gy = (p.row + fp.h * 0.5) * fineCellPx;
    return {p, w: fp.w, h: fp.h, m, gx, gy};
  });

  for (const item of partGeom) {
    totalMass += item.m;
    sumX += item.gx * item.m;
    sumY += item.gy * item.m;
    if (item.p.type === 'cargo_tray' && !trayPart) {
      trayPart = {p: item.p, w: item.w, h: item.h};
    }
  }

  const cargoMassIncluded = includeLoadedCargo && trayPart !== null;
  let cellGridX = 0;
  let cellGridY = 0;
  if (cargoMassIncluded && trayPart) {
    cellGridX = (trayPart.p.col + trayPart.w * 0.5) * fineCellPx;
    cellGridY =
      (trayPart.p.row + trayPart.h * 0.5) * fineCellPx +
      ENERGY_CELL_TRAY_OFFSET_Y;
    totalMass += ENERGY_CELL_MASS;
    sumX += cellGridX * ENERGY_CELL_MASS;
    sumY += cellGridY * ENERGY_CELL_MASS;
  }

  totalMass = Math.max(1, totalMass);
  const comGridX = sumX / totalMass;
  const comGridY = sumY / totalMass;

  let inertia = 0;
  const partOffsets: CompositeMassProperties['partOffsets'] = [];
  let cargoTrayLocal: {localX: number; localY: number} | null = null;

  for (const item of partGeom) {
    const localX = item.gx - comGridX;
    const localY = item.gy - comGridY;
    const wPx = item.w * fineCellPx;
    const hPx = item.h * fineCellPx;
    const distSq = localX * localX + localY * localY;
    inertia += item.m * (distSq + (wPx * wPx + hPx * hPx) / 8.5);
    partOffsets.push({
      id: item.p.id,
      localX,
      localY,
      w: item.w,
      h: item.h,
      halfW: wPx * 0.5,
      halfH: hPx * 0.5,
      mass: item.m,
    });
    if (trayPart && item.p.id === trayPart.p.id) {
      cargoTrayLocal = {localX, localY};
    }
  }

  if (cargoMassIncluded) {
    const cdx = cellGridX - comGridX;
    const cdy = cellGridY - comGridY;
    inertia +=
      ENERGY_CELL_MASS *
      (cdx * cdx + cdy * cdy + (MAJOR_CELL_PX * MAJOR_CELL_PX) / 8);
  }

  inertia = Math.max(inertia, totalMass * MAJOR_CELL_PX * MAJOR_CELL_PX * 0.65);

  return {
    totalMass,
    comGridX,
    comGridY,
    comCol: comGridX / fineCellPx,
    comRow: comGridY / fineCellPx,
    inertia,
    cargoMassIncluded,
    partOffsets,
    cargoTrayLocal,
  };
}

export function computeBlueprintCoM(
  parts: BlueprintPart[],
  includeLoadedCargo = false,
): {col: number; row: number; totalMass: number; includesCargo: boolean} | null {
  const fineCellPx = getConfig('cellSize') as number;
  const props = computeMassProperties(parts, includeLoadedCargo, fineCellPx);
  if (!props) return null;
  return {
    col: props.comCol,
    row: props.comRow,
    totalMass: props.totalMass,
    includesCargo: props.cargoMassIncluded,
  };
}

/**
 * Samples piecewise linear terrain spans at world X (plus optional dynamic seesaws/platforms/bridges).
 */
export function sampleTerrain(
  level: LevelDefinition,
  x: number,
  refY?: number,
  dynamicWorld?: {
    seesaws: SimSeesaw[];
    movingPlatforms: SimMovingPlatform[];
  },
): TerrainSample | null {
  let best: TerrainSample | null = null;
  let bestScore = Infinity;

  const consider = (candidate: TerrainSample) => {
    if (refY === undefined) {
      if (!best || candidate.groundY < best.groundY) {
        best = candidate;
      }
      return;
    }
    const delta = candidate.groundY - refY;
    const score = delta >= -60 ? Math.abs(delta) : 5000 + Math.abs(delta);
    if (score < bestScore) {
      bestScore = score;
      best = candidate;
    }
  };

  for (const span of level.terrainSpans) {
    const pts = span.points;
    if (pts.length < 2) continue;
    if (x < pts[0].x || x > pts[pts.length - 1].x) continue;

    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      if (x >= a.x && x <= b.x) {
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const t = dx > 0.0001 ? (x - a.x) / dx : 0;
        const groundY = a.y + dy * t;
        const len = Math.hypot(dx, dy) || 1;
        const tx = dx / len;
        const ty = dy / len;
        const nx = ty;
        const ny = -tx;
        consider({groundY, nx, ny, tx, ty, onGround: true});
        break;
      }
    }
  }

  // Elevated plank bridges (wall.kind === 'bridge') act as top rideable surfaces
  for (const wall of level.walls) {
    if (wall.kind !== 'bridge') continue;
    if (x >= wall.x && x <= wall.x + wall.width) {
      consider({
        groundY: wall.y,
        nx: 0,
        ny: -1,
        tx: 1,
        ty: 0,
        onGround: true,
      });
    }
  }

  if (dynamicWorld) {
    // Pivoting Seesaws
    for (const ss of dynamicWorld.seesaws) {
      const cosA = Math.cos(ss.angle);
      const sinA = Math.sin(ss.angle);
      const halfSpanX = (ss.length * 0.5) * Math.max(0.5, Math.abs(cosA));
      if (x >= ss.pivotX - halfSpanX && x <= ss.pivotX + halfSpanX) {
        const dx = x - ss.pivotX;
        const slope = Math.tan(ss.angle);
        const topY = ss.pivotY + dx * slope - (ss.thickness * 0.5) / Math.max(0.6, cosA);
        const tx = cosA;
        const ty = sinA;
        const nx = ty;
        const ny = -tx;
        consider({
          groundY: topY,
          nx,
          ny,
          tx,
          ty,
          onGround: true,
          carryVy: ss.omega * dx,
          seesawId: ss.id,
        });
      }
    }

    // Moving Vertical Elevators & Horizontal Platforms
    for (const plat of dynamicWorld.movingPlatforms) {
      const halfW = plat.width * 0.5;
      if (x >= plat.x - halfW && x <= plat.x + halfW) {
        consider({
          groundY: plat.y - plat.height * 0.5,
          nx: 0,
          ny: -1,
          tx: 1,
          ty: 0,
          onGround: true,
          carryVx: plat.vx,
          carryVy: plat.vy,
        });
      }
    }
  }

  return best;
}

export function localToWorld(
  v: {x: number; y: number; angle: number},
  lx: number,
  ly: number,
): {x: number; y: number} {
  const c = Math.cos(v.angle);
  const s = Math.sin(v.angle);
  return {
    x: v.x + lx * c - ly * s,
    y: v.y + lx * s + ly * c,
  };
}

// ============================================================================
// EXACT 2D ORIENTED BOUNDING BOX (OBB) SAT COLLISION
// ============================================================================

interface OBB {
  cx: number;
  cy: number;
  halfW: number;
  halfH: number;
  ux: number;
  uy: number;
  vx: number;
  vy: number;
}

function makeOBB(
  cx: number,
  cy: number,
  halfW: number,
  halfH: number,
  angle: number,
): OBB {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return {cx, cy, halfW, halfH, ux: c, uy: s, vx: -s, vy: c};
}

function testOBBvsOBB(
  a: OBB,
  b: OBB,
): {nx: number; ny: number; pen: number; contactX: number; contactY: number} | null {
  const dx = a.cx - b.cx;
  const dy = a.cy - b.cy;

  const axes: [number, number][] = [
    [a.ux, a.uy],
    [a.vx, a.vy],
    [b.ux, b.uy],
    [b.vx, b.vy],
  ];

  let minPen = Infinity;
  let bestNx = 1;
  let bestNy = 0;

  for (let i = 0; i < 4; i++) {
    const [ax, ay] = axes[i];
    const projA =
      a.halfW * Math.abs(a.ux * ax + a.uy * ay) +
      a.halfH * Math.abs(a.vx * ax + a.vy * ay);
    const projB =
      b.halfW * Math.abs(b.ux * ax + b.uy * ay) +
      b.halfH * Math.abs(b.vx * ax + b.vy * ay);
    const centerDist = dx * ax + dy * ay;
    const overlap = projA + projB - Math.abs(centerDist);
    if (overlap <= 0) return null;

    if (overlap < minPen) {
      minPen = overlap;
      const sign = centerDist >= 0 ? 1 : -1;
      bestNx = ax * sign;
      bestNy = ay * sign;
    }
  }

  const contactX = (a.cx + b.cx) * 0.5;
  const contactY = (a.cy + b.cy) * 0.5;
  return {nx: bestNx, ny: bestNy, pen: minPen, contactX, contactY};
}

// ============================================================================
// EXACT PER-COMPONENT ENEMY CONTRAPTION LAYOUTS & SCRIPTED COMMANDS (CAMPAIGN 2)
// Scale = 0.6 (50-unit component spacing -> 30px world cells)
// ============================================================================

const ENEMY_SCALE = 0.6;
const ENEMY_CELL_PX = 50 * ENEMY_SCALE; // 30px

interface RawEnemyComponent {
  kind: EnemyComponentKind;
  x: number;
  y: number;
  flippedX?: boolean;
}

interface EnemyBlueprintSpec {
  mass: number;
  moveSpeed: number;
  spikeDamage: number;
  isBoss: boolean;
  commands: EnemyDriveCommand[];
  raw: RawEnemyComponent[];
}

const W = (x: number, y: number): RawEnemyComponent => ({kind: 'wood', x, y});
const B = (x: number, y: number): RawEnemyComponent => ({kind: 'block', x, y});
const T = (x: number, y: number): RawEnemyComponent => ({kind: 'wheel', x, y});
const S = (x: number, y: number, flippedX = true): RawEnemyComponent => ({
  kind: 'seat',
  x,
  y,
  flippedX,
});
const P = (x: number, y: number, flippedX = true): RawEnemyComponent => ({
  kind: 'spike',
  x,
  y,
  flippedX,
});

const ENEMY_BLUEPRINTS: Record<EnemyArchetype, EnemyBlueprintSpec> = {
  // 1. car (0 spikes, 2 wheels, passive — no commands)
  car: {
    mass: 4.5,
    moveSpeed: 0,
    spikeDamage: 0,
    isBoss: false,
    commands: [],
    raw: [
      W(75, 375),
      W(125, 375),
      W(175, 375),
      T(175, 425),
      T(75, 425),
      S(125, 325, true),
    ],
  },

  // 2. spikeCar (1 spike, 2 wheels, drive left 2.5s..60s)
  spikeCar: {
    mass: 5.2,
    moveSpeed: 158,
    spikeDamage: 22,
    isBoss: false,
    commands: [{dir: -1, startSec: 2.5, endSec: 60}],
    raw: [
      W(225, 375),
      W(275, 375),
      W(325, 375),
      P(175, 375, true),
      T(225, 425),
      T(325, 425),
      S(275, 325, true),
    ],
  },

  // 3. largeSpikeCar (3 front stacked spikes, 4 wheels, drive left 1s..60s)
  largeSpikeCar: {
    mass: 9.2,
    moveSpeed: 144,
    spikeDamage: 25,
    isBoss: false,
    commands: [{dir: -1, startSec: 1.0, endSec: 60}],
    raw: [
      W(225, 375),
      W(275, 375),
      T(225, 425),
      W(175, 375),
      W(125, 375),
      T(125, 425),
      S(275, 325, true),
      W(125, 325),
      T(275, 425),
      T(175, 425),
      W(125, 275),
      P(75, 375, true),
      P(75, 325, true),
      P(75, 275, true),
    ],
  },

  // 4. box (0 spikes, 0 wheels, passive — no commands)
  box: {
    mass: 3.4,
    moveSpeed: 0,
    spikeDamage: 0,
    isBoss: false,
    commands: [],
    raw: [B(225, 425), B(275, 425), B(275, 375), S(225, 375, true)],
  },

  // 5. movingSpikeWall (4 stacked front spikes, 4 wheels, drive left 3s..99999s)
  movingSpikeWall: {
    mass: 16.5,
    moveSpeed: 118,
    spikeDamage: 30,
    isBoss: false,
    commands: [{dir: -1, startSec: 3.0, endSec: 99999}],
    raw: [
      W(1375, 475),
      W(1425, 475),
      W(1475, 475),
      W(1525, 475),
      W(1325, 525),
      W(1325, 475),
      W(1325, 425),
      W(1325, 375),
      P(1275, 525, true),
      P(1275, 475, true),
      P(1275, 425, true),
      P(1275, 375, true),
      T(1375, 525),
      T(1425, 525),
      T(1475, 525),
      T(1525, 525),
      S(1525, 425, true),
      W(1475, 425),
      W(1475, 375),
      W(1525, 375),
    ],
  },

  // 6. barge (2 front spikes, 4 wheels, exact scripted patrol commands)
  barge: {
    mass: 11.4,
    moveSpeed: 126,
    spikeDamage: 24,
    isBoss: false,
    commands: [
      {dir: 1, startSec: 6, endSec: 15},
      {dir: -1, startSec: 17, endSec: 26},
      {dir: 1, startSec: 33, endSec: 42},
      {dir: -1, startSec: 45, endSec: 54},
      {dir: 1, startSec: 60, endSec: 69},
      {dir: -1, startSec: 72, endSec: 9999},
    ],
    raw: [
      W(125, 775),
      W(175, 775),
      W(225, 775),
      W(275, 775),
      W(325, 775),
      W(325, 725),
      W(325, 675),
      W(275, 675),
      W(225, 675),
      W(175, 675),
      W(125, 675),
      W(75, 675),
      W(125, 725),
      P(75, 775, true),
      P(75, 725, true),
      S(225, 725, false),
      T(275, 825),
      T(175, 825),
      W(125, 825),
      T(325, 825),
      T(225, 825),
    ],
  },

  // 7. world1Boss (EXACTLY 6 spikes, 7 wheels, drive left 0..99999s)
  world1Boss: {
    mass: 18.0,
    moveSpeed: 128,
    spikeDamage: 28,
    isBoss: true,
    commands: [{dir: -1, startSec: 0, endSec: 99999}],
    raw: [
      W(825, 775),
      W(875, 775),
      W(925, 775),
      W(975, 775),
      W(1025, 775),
      W(1075, 775),
      W(1125, 775),
      W(1175, 775),
      T(1175, 825),
      T(1125, 825),
      T(1075, 825),
      T(1025, 825),
      T(975, 825),
      T(925, 825),
      T(875, 825),
      P(775, 775, true),
      P(775, 825, true),
      W(825, 825),
      W(875, 725),
      P(825, 725, true),
      W(925, 725),
      W(925, 675),
      P(875, 675, true),
      W(1025, 725),
      W(1075, 725),
      W(1075, 675),
      P(1025, 675, true),
      P(975, 725, true),
      W(925, 625),
      W(975, 625),
      W(1025, 625),
      W(1075, 625),
      W(1125, 725),
      S(1125, 675, true),
    ],
  },

  // 8. smallScout (Level 6 Wave — compact nimble 2-wheel front-spiked patrol car)
  smallScout: {
    mass: 4.8,
    moveSpeed: 185,
    spikeDamage: 18,
    isBoss: false,
    commands: [],
    raw: [
      W(225, 375),
      W(275, 375),
      P(175, 375, true),
      T(225, 425),
      T(275, 425),
      S(275, 325, true),
    ],
  },

  // 9. lowRammer (Level 6 Wave — low-slung armored 3-wheel car with double front spikes)
  lowRammer: {
    mass: 8.2,
    moveSpeed: 162,
    spikeDamage: 22,
    isBoss: false,
    commands: [],
    raw: [
      B(175, 375),
      B(225, 375),
      B(275, 375),
      W(325, 375),
      B(175, 325),
      P(125, 375, true),
      P(125, 325, true),
      S(275, 325, true),
      T(175, 425),
      T(250, 425),
      T(325, 425),
    ],
  },

  // 10. fastSpikedBuggy (Level 6 Wave — quick long-wheelbase spiked interceptor)
  fastSpikedBuggy: {
    mass: 6.4,
    moveSpeed: 215,
    spikeDamage: 22,
    isBoss: false,
    commands: [],
    raw: [
      W(150, 375),
      B(200, 375),
      B(250, 375),
      W(300, 375),
      W(300, 325),
      S(225, 325, true),
      P(100, 375, true),
      P(150, 325, true),
      T(150, 425),
      T(300, 425),
    ],
  },
};

function getEnemyComponentHp(
  kind: EnemyComponentKind,
  isBoss: boolean,
): number {
  switch (kind) {
    case 'seat':
      return isBoss ? 120 : 52;
    case 'block':
      return 38;
    case 'wood':
      return isBoss ? 48 : 34;
    case 'spike':
      return isBoss ? 52 : 36;
    case 'wheel':
      return isBoss ? 46 : 30;
  }
}

function createSimEnemies(level: LevelDefinition): SimEnemy[] {
  if (!level.enemies || level.enemies.length === 0) return [];
  return level.enemies.map((sp) => {
    const bp = ENEMY_BLUEPRINTS[sp.archetype];
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const r of bp.raw) {
      if (r.x < minX) minX = r.x;
      if (r.x > maxX) maxX = r.x;
      if (r.y < minY) minY = r.y;
      if (r.y > maxY) maxY = r.y;
    }
    const midX = (minX + maxX) * 0.5;
    const midY = (minY + maxY) * 0.5;
    const width = (maxX - minX + 50) * ENEMY_SCALE;
    const height = (maxY - minY + 50) * ENEMY_SCALE;
    const halfCell = ENEMY_CELL_PX * 0.5;

    let maxLocalBottom = 0;
    let totalHp = 0;
    const components: SimEnemyComponent[] = bp.raw.map((r, idx) => {
      const localX = (r.x - midX) * ENEMY_SCALE;
      const localY = (r.y - midY) * ENEMY_SCALE;
      if (localY + halfCell > maxLocalBottom) {
        maxLocalBottom = localY + halfCell;
      }
      const hp = getEnemyComponentHp(r.kind, bp.isBoss);
      totalHp += hp;
      return {
        id: `${sp.id}_c${idx}`,
        kind: r.kind,
        localX,
        localY,
        halfW: halfCell,
        halfH: halfCell,
        flippedX: Boolean(r.flippedX),
        hp,
        maxHp: hp,
        destroyed: false,
        hitFlash: 0,
      };
    });

    const hasWheels = components.some((c) => c.kind === 'wheel');
    const sample = sampleTerrain(level, sp.x, sp.y);
    const groundY = sample ? sample.groundY : sp.y + maxLocalBottom;
    const spawnY = Math.min(sp.y, groundY - maxLocalBottom);

    return {
      id: sp.id,
      archetype: sp.archetype,
      x: sp.x,
      y: spawnY,
      vx: 0,
      vy: 0,
      angle: 0,
      omega: 0,
      width,
      height,
      bottomOffset: maxLocalBottom,
      mass: bp.mass,
      hp: totalHp,
      maxHp: totalHp,
      facing: sp.facing ?? -1,
      wheelSpin: 0,
      wheelRadius: hasWheels ? halfCell : 0,
      moveSpeed: bp.moveSpeed,
      canDrive: bp.commands.length > 0 && hasWheels,
      spikeDamage: bp.spikeDamage,
      isBoss: bp.isBoss,
      required: sp.required !== false,
      commands: bp.commands.map((c) => ({...c})),
      components,
      grounded: false,
      hitFlash: 0,
      hitCooldown: 0,
      attackCooldown: 0.45,
      destroyed: false,
      activationRange: sp.activationRange,
      activated: sp.activationRange === undefined,
      telegraphTimer: 0,
      patrolMinX: sp.patrolMinX,
      patrolMaxX: sp.patrolMaxX,
    };
  });
}

function createSimBeastBoss(level: LevelDefinition): SimBeastBoss | null {
  const sp = level.beastBoss;
  if (!sp) return null;
  const width = 340;
  const height = 204;
  const bottomOffset = 108;
  return {
    x: sp.x,
    y: sp.groundY - bottomOffset,
    vx: 0,
    vy: 0,
    angle: 0,
    width,
    height,
    bottomOffset,
    mass: 42,
    hp: sp.maxHp,
    maxHp: sp.maxHp,
    phase: 1,
    facing: -1,
    arenaMinX: sp.arenaMinX,
    arenaMaxX: sp.arenaMaxX,
    triggerX: sp.triggerX,
    activated: false,
    state: 'idle',
    stateTimer: 0.8,
    pendingAttack: 'charge',
    surgeSubStep: 0,
    jawOpen: 0.12,
    wheelSpin: 0,
    hitFlash: 0,
    coreFlash: 0,
    hitCooldown: 0,
    attackCooldown: 0.5,
    defeated: false,
  };
}

function createSimBossGate(level: LevelDefinition): SimBossGate | null {
  const sp = level.bossGate;
  if (!sp) return null;
  return {
    x: sp.x,
    groundY: sp.groundY,
    width: sp.width,
    height: sp.height,
    openProgress: 0,
    opened: false,
  };
}

function getSandboxZoneName(level: LevelDefinition, x: number): string | null {
  if (!level.sandboxZones || level.sandboxZones.length === 0) return null;
  for (const z of level.sandboxZones) {
    if (x >= z.xStart && x < z.xEnd) return z.name;
  }
  return x < level.sandboxZones[0].xStart
    ? level.sandboxZones[0].name
    : level.sandboxZones[level.sandboxZones.length - 1].name;
}

/**
 * Creates a fresh deterministic physics world state from a validated blueprint.
 */
export function createPhysicsWorld(
  level: LevelDefinition,
  blueprint: BlueprintPart[],
): PhysicsWorldState {
  const fineCellPx = getConfig('cellSize') as number;
  const maxFuel =
    level.fuelCapacityOverride ?? (getConfig('fuelCapacity') as number);

  const props = computeMassProperties(
    blueprint,
    level.requiresCargoTray,
    fineCellPx,
  );

  const {cols: gridCols, rows: gridRows} = getLevelGridSize(level);
  const totalMass = props?.totalMass ?? 2.6;
  const comGridX = props?.comGridX ?? fineCellPx * (gridCols * 0.5);
  const comGridY = props?.comGridY ?? fineCellPx * (gridRows * 0.5);
  const inertia = props?.inertia ?? totalMass * MAJOR_CELL_PX * MAJOR_CELL_PX;
  const cargoMassIncluded = props?.cargoMassIncluded ?? false;
  const cargoTrayPart = props?.cargoTrayLocal ?? null;

  let lowestPartBottomLocal = 0;
  let cockpitLocalX = 0;
  let cockpitLocalY = 0;
  let motorCount = 0;
  let boosterCount = 0;
  let hoverFanCount = 0;
  let hopperCount = 0;
  let launcherCount = 0;

  const simParts: SimPart[] = [];
  const wheels: SimWheelState[] = [];

  for (let i = 0; i < blueprint.length; i++) {
    const p = blueprint[i];
    const off = props?.partOffsets[i];
    const fp = getBlueprintPartFootprint(p);
    const w = off?.w ?? fp.w;
    const h = off?.h ?? fp.h;
    const halfW = off?.halfW ?? w * fineCellPx * 0.5;
    const halfH = off?.halfH ?? h * fineCellPx * 0.5;
    const m = off?.mass ?? computePartMass(p.type, w, h, p.variant);
    const localX = off?.localX ?? (p.col + w * 0.5) * fineCellPx - comGridX;
    const localY = off?.localY ?? (p.row + h * 0.5) * fineCellPx - comGridY;

    simParts.push({
      ...p,
      w,
      h,
      halfW,
      halfH,
      localX,
      localY,
      mass: m,
    });

    if (p.type === 'cockpit') {
      cockpitLocalX = localX;
      cockpitLocalY = localY;
    } else if (p.type === 'motor' || p.type === 'bc_engine') {
      motorCount += p.variant === 'bc_engine_big' ? 2 : 1;
    } else if (p.type === 'booster' || p.type === 'bc_booster') {
      boosterCount += 1;
    } else if (p.type === 'hover_fan') {
      hoverFanCount += 1;
    } else if (p.type === 'hopper') {
      hopperCount += 1;
    } else if (p.type === 'launcher') {
      launcherCount += 1;
    }
  }

  // Gather elastic strut positions so nearby wheels get plush shock absorption
  const elasticStruts = simParts.filter((p) => p.type === 'elastic_strut');

  for (const sp of simParts) {
    if (sp.type === 'wheel' || sp.type === 'bc_wheel') {
      const radius =
        sp.type === 'bc_wheel'
          ? getBcWheelRadiusWorld(sp.variant)
          : Math.min(sp.halfW, sp.halfH);
      const isOffroad = sp.variant === 'offroad' || Math.min(sp.w, sp.h) >= 6;
      const isSmall = Math.min(sp.w, sp.h) <= 2;
      const axleMounted = isWheelAxleMounted(sp, blueprint);

      // Count nearby elastic_strut parts within 6 fine cells (84px)
      let elasticBoost = 0;
      for (const es of elasticStruts) {
        const d = Math.hypot(es.localX - sp.localX, es.localY - sp.localY);
        if (d <= fineCellPx * 6.5) {
          elasticBoost = Math.min(1, elasticBoost + 0.55);
        }
      }

      // Healthy below-hull ground clearance for both edge-attached AND axle-overlaid mounts
      const baseRest = isOffroad
        ? axleMounted
          ? 6
          : 9
        : isSmall
          ? axleMounted
            ? 3
            : 5
          : axleMounted
            ? 5
            : WHEEL_REST_OFFSET;
      const baseDroop = isOffroad
        ? axleMounted
          ? 12
          : 17
        : isSmall
          ? axleMounted
            ? 7
            : 9
          : axleMounted
            ? 10
            : WHEEL_MAX_DROOP;
      const baseCompress = isOffroad
        ? -11
        : isSmall
          ? -5
          : WHEEL_MAX_COMPRESS;

      const restOffset = baseRest + Math.round(elasticBoost * 3);
      const maxDroop = baseDroop + Math.round(elasticBoost * 5);
      const maxCompress = baseCompress - Math.round(elasticBoost * 2);

      const bottomExtent = radius + restOffset;
      if (sp.localY + bottomExtent > lowestPartBottomLocal) {
        lowestPartBottomLocal = sp.localY + bottomExtent;
      }

      wheels.push({
        partId: sp.id,
        localX: sp.localX,
        localY: sp.localY,
        radius,
        restOffset,
        maxDroop,
        maxCompress,
        axleMounted,
        torqueMult: isOffroad ? 1.28 : isSmall ? 0.94 : 1.0,
        elasticBoost,
        compression: 0.3,
        suspensionOffset: restOffset,
        suspensionVel: 0,
        spinAngle: 0,
        spinVel: 0,
        grounded: false,
        wasGrounded: false,
        contactX: 0,
        contactY: 0,
      });
    } else {
      const bottomExtent = sp.halfH;
      if (sp.localY + bottomExtent > lowestPartBottomLocal) {
        lowestPartBottomLocal = sp.localY + bottomExtent;
      }
    }
  }

  const spawnY = level.spawnGroundY - lowestPartBottomLocal - 5;
  const infiniteFuel = Boolean(level.isSandbox);

  const vehicle: SimVehicle = {
    x: level.spawnX,
    y: spawnY,
    vx: 0,
    vy: 0,
    angle: 0,
    omega: 0,
    mass: totalMass,
    inertia,
    comGridX,
    comGridY,
    parts: simParts,
    wheels,
    cockpitLocalX,
    cockpitLocalY,
    cockpitHp: 100,
    maxCockpitHp: 100,
    cockpitHitFlash: 0,
    cargoMassIncluded,
    motorCount,
    boosterCount,
    hoverFanCount,
    hopperCount,
    launcherCount,
    hopperCooldown: 0,
    hopperAnim: 0,
    launcherCooldown: 0,
    fuel: maxFuel,
    maxFuel,
    infiniteFuel,
    boosting: false,
    driveInput: 0,
    airTime: 0,
    upsideDownTimer: 0,
    groundedWheels: 0,
    hullGrounded: false,
    prevVy: 0,
    eyeBlinkTimer: 2.2,
    eyeWobble: 0,
  };

  const cargoActive = level.requiresCargoTray && cargoTrayPart !== null;
  const trayWorld = cargoTrayPart
    ? localToWorld(
        vehicle,
        cargoTrayPart.localX,
        cargoTrayPart.localY + ENERGY_CELL_TRAY_OFFSET_Y,
      )
    : {x: vehicle.x, y: vehicle.y - 40};

  const cargo: SimCargoState = {
    active: cargoActive,
    x: trayWorld.x,
    y: trayWorld.y,
    vx: 0,
    vy: 0,
    angle: 0,
    omega: 0,
    integrity: 100,
    detached: false,
    shattered: false,
    joltFlash: 0,
    trayLocalX: cargoTrayPart?.localX ?? 0,
    trayLocalY: cargoTrayPart?.localY ?? 0,
  };

  const gears: SimGear[] = level.gears.map((g, i) => ({
    id: g.id,
    x: g.x,
    y: g.y,
    collected: false,
    spin: i * 1.1,
    bobOffset: i * 1.7,
  }));

  const barrierW = getConfig('assetBarrierWidth') as number;
  const barrierH = getConfig('assetBarrierHeight') as number;
  const barriers: SimBarrier[] = level.barriers.map((b) => ({
    id: b.id,
    x: b.x,
    y: b.y,
    width: barrierW,
    height: barrierH,
    hp: b.hp,
    maxHp: b.hp,
    required: b.required !== false,
    destroyed: false,
    hitFlash: 0,
  }));

  const totalRequiredBarriers = barriers.filter((b) => b.required).length;
  const enemies = createSimEnemies(level);
  const boss = enemies.find((e) => e.isBoss) ?? null;
  const beastBoss = createSimBeastBoss(level);
  const bossGate = createSimBossGate(level);

  const seesaws: SimSeesaw[] = (level.seesaws ?? []).map((ss) => ({
    ...ss,
    angle: 0,
    omega: 0,
  }));

  const movingPlatforms: SimMovingPlatform[] = (level.movingPlatforms ?? []).map(
    (mp) => ({
      ...mp,
      phaseOffset: mp.phaseOffset ?? 0,
      x: mp.x1,
      y: mp.y1,
      vx: 0,
      vy: 0,
    }),
  );

  const bouncePads: SimBouncePad[] = (level.bouncePads ?? []).map((bp) => ({
    ...bp,
    springAnim: 0,
    cooldown: 0,
  }));

  const targetCrates: SimTargetCrate[] = (level.targetCrates ?? []).map(
    (tc) => ({
      ...tc,
      vx: 0,
      vy: 0,
      angle: 0,
      omega: 0,
      hp: tc.kind === 'tin' ? 40 : 28,
      destroyed: false,
    }),
  );

  const coreW = getConfig('assetTargetCoreWidth') as number;
  const coreH = getConfig('assetTargetCoreHeight') as number;
  const targetCore: SimTargetCore | null = level.targetCore
    ? {
        id: level.targetCore.id,
        x: level.targetCore.x,
        y: level.targetCore.y,
        width: coreW,
        height: coreH,
        hp: level.targetCore.hp,
        maxHp: level.targetCore.hp,
        destroyed: false,
        hitFlash: 0,
      }
    : null;

  const initSweeperAngle = level.sweeper
    ? Math.sin(0.4) * level.sweeper.maxAngle
    : 0;
  const initHeadX = level.sweeper
    ? level.sweeper.pivotX + Math.sin(initSweeperAngle) * level.sweeper.armLength
    : 0;
  const initHeadY = level.sweeper
    ? level.sweeper.pivotY + Math.cos(initSweeperAngle) * level.sweeper.armLength
    : 0;

  const sweeper: SimSweeper | null = level.sweeper
    ? {
        pivotX: level.sweeper.pivotX,
        pivotY: level.sweeper.pivotY,
        armLength: level.sweeper.armLength,
        maxAngle: level.sweeper.maxAngle,
        periodSec: level.sweeper.periodSec,
        phase: 0.4,
        angle: initSweeperAngle,
        angularVel: 0,
        headX: initHeadX,
        headY: initHeadY,
        prevHeadX: initHeadX,
        prevHeadY: initHeadY,
        telegraph: 0,
        hitCooldown: 0,
      }
    : null;

  const canvasW = getConfig('baseCanvasWidth') as number;
  const canvasH = getConfig('baseCanvasHeight') as number;
  const builderSim = level.builderData
    ? createBuilderSimState(level, blueprint)
    : undefined;

  if (builderSim && builderSim.bodies[0]) {
    vehicle.x = builderSim.bodies[0].x;
    vehicle.y = builderSim.bodies[0].y;
    vehicle.mass = builderSim.bodies[0].mass;
    vehicle.inertia = builderSim.bodies[0].inertia;
  }

  const camLead =
    level.routeDirection === 'left' ? -canvasW * 0.62 : -canvasW * 0.38;

  return {
    level,
    vehicle,
    cargo,
    gears,
    barriers,
    enemies,
    targetCore,
    sweeper,
    beastBoss,
    bossGate,
    seesaws,
    movingPlatforms,
    bouncePads,
    targetCrates,
    projectiles: [],
    builderSim,
    debris: [],
    particles: [],
    telemetry: {
      elapsedSec: 0,
      gearsCollected: 0,
      totalGears: level.objectives?.collect ?? gears.length,
      enemiesDestroyed: 0,
      enemiesTarget: level.objectives?.destroy ?? 0,
      surviveRequiredSec: level.objectives?.surviveSec ?? 0,
      hasBoss: boss !== null,
      bossHpPercent: boss ? 100 : 0,
      routeCrossed: false,
      beastActive: false,
      beastDefeated: beastBoss === null,
      beastHpPercent: beastBoss ? 100 : 0,
      beastPhase: 1,
      beastStateLabel: null,
      bossGateOpen: bossGate === null,
      princessRescued: false,
      requiredBarriersDestroyed: 0,
      totalRequiredBarriers,
      targetDestroyed: targetCore === null,
      barriersSmashed: 0,
      sweeperHitsOnCockpit: 0,
      cockpitHpPercent: 100,
      fuelPercent: 100,
      infiniteFuel,
      cargoIntegrity: 100,
      zoneHoldTimer: 0,
      zoneHoldRequired: level.goalZone?.holdSeconds ?? 0,
      zoneHoldProgress: 0,
      inGoalZone: false,
      goalStatusHint: null,
      currentSandboxZone: getSandboxZoneName(level, level.spawnX),
      upsideDownStuck: false,
      partCount: blueprint.length,
      failureReason: null,
      succeeded: false,
      scoreEarnedThisRun: 0,
    },
    cameraX: (builderSim?.bodies[0]?.x ?? level.spawnX) + camLead,
    cameraY: (builderSim?.bodies[0]?.y ?? level.spawnGroundY) - canvasH * 0.56,
    cameraZoom: 1,
    shakeTimer: 0,
    shakeMagnitude: 0,
    hitFlash: 0,
    boosterSfxCooldown: 0,
    bumpSfxCooldown: 0,
    sweeperWarnPlayed: false,
  };
}

/**
 * Sandbox relaxed helper: flips the vehicle gently upright & clears wobble.
 */
export function flipAndRepairVehicle(world: PhysicsWorldState): void {
  const v = world.vehicle;
  v.angle = 0;
  v.omega = 0;
  v.vx *= 0.25;
  v.vy = -170;
  v.y -= 28;
  v.cockpitHp = v.maxCockpitHp;
  v.upsideDownTimer = 0;
  world.telemetry.upsideDownStuck = false;
  spawnSparks(world, v.x, v.y, THEME.tealLight, 10, false);
  gameAudio.playConfirmSelect();
}

function detachCargoFromVehicle(
  v: SimVehicle,
  cargo: SimCargoState,
  fineCellPx: number,
): void {
  if (cargo.detached) return;

  const cellLocalX = cargo.trayLocalX;
  const cellLocalY = cargo.trayLocalY + ENERGY_CELL_TRAY_OFFSET_Y;
  const cellWorld = localToWorld(v, cellLocalX, cellLocalY);
  const rWorld = localToWorld(
    {x: 0, y: 0, angle: v.angle},
    cellLocalX,
    cellLocalY,
  );
  const cellVx = v.vx - v.omega * rWorld.y;
  const cellVy = v.vy + v.omega * rWorld.x;

  if (v.cargoMassIncluded) {
    const newProps = computeMassProperties(v.parts, false, fineCellPx);
    if (newProps) {
      const dLocalX = newProps.comGridX - v.comGridX;
      const dLocalY = newProps.comGridY - v.comGridY;
      const cosA = Math.cos(v.angle);
      const sinA = Math.sin(v.angle);
      const dWorldX = dLocalX * cosA - dLocalY * sinA;
      const dWorldY = dLocalX * sinA + dLocalY * cosA;

      v.x += dWorldX;
      v.y += dWorldY;
      v.vx = v.vx - v.omega * dWorldY;
      v.vy = v.vy + v.omega * dWorldX;

      v.mass = newProps.totalMass;
      v.inertia = newProps.inertia;
      v.comGridX = newProps.comGridX;
      v.comGridY = newProps.comGridY;
      v.cargoMassIncluded = false;

      const offsetMap = new Map(newProps.partOffsets.map((o) => [o.id, o]));
      for (const part of v.parts) {
        const o = offsetMap.get(part.id);
        if (o) {
          part.localX = o.localX;
          part.localY = o.localY;
        }
        if (part.type === 'cockpit') {
          v.cockpitLocalX = part.localX;
          v.cockpitLocalY = part.localY;
        }
      }
      for (const w of v.wheels) {
        const o = offsetMap.get(w.partId);
        if (o) {
          w.localX = o.localX;
          w.localY = o.localY;
        }
      }
      if (newProps.cargoTrayLocal) {
        cargo.trayLocalX = newProps.cargoTrayLocal.localX;
        cargo.trayLocalY = newProps.cargoTrayLocal.localY;
      }
    }
  }

  cargo.detached = true;
  cargo.x = cellWorld.x;
  cargo.y = cellWorld.y;
  cargo.vx = cellVx;
  cargo.vy = cellVy;
  cargo.angle = v.angle;
  cargo.omega = v.omega;
}

function pushParticle(world: PhysicsWorldState, p: Particle) {
  if (world.particles.length >= MAX_PARTICLES) {
    world.particles.shift();
  }
  world.particles.push(p);
}

function pushDebris(world: PhysicsWorldState, d: DebrisPiece) {
  if (world.debris.length >= MAX_DEBRIS) {
    world.debris.shift();
  }
  world.debris.push(d);
}

function spawnDebrisBurst(
  world: PhysicsWorldState,
  cx: number,
  cy: number,
  colors: string[],
  count: number,
  speedBase: number,
  reducedMotion: boolean,
) {
  const actualCount = reducedMotion ? Math.ceil(count * 0.4) : count;
  const shapes: DebrisPiece['shape'][] = ['rect', 'tri', 'hex'];
  for (let i = 0; i < actualCount; i++) {
    const ang = -Math.PI * 0.1 - Math.random() * Math.PI * 0.8;
    const spd = speedBase * (0.45 + Math.random() * 0.9);
    pushDebris(world, {
      x: cx + (Math.random() - 0.5) * 34,
      y: cy + (Math.random() - 0.5) * 34,
      vx: Math.cos(ang) * spd + (Math.random() - 0.5) * 140,
      vy: Math.sin(ang) * spd - 60,
      angle: Math.random() * Math.PI * 2,
      omega: (Math.random() - 0.5) * 11,
      size: 9 + Math.random() * 12,
      color: colors[i % colors.length],
      shape: shapes[i % shapes.length],
      ttl: 1.4 + Math.random() * 0.8,
      maxTtl: 2.2,
    });
  }
}

function spawnSparks(
  world: PhysicsWorldState,
  x: number,
  y: number,
  color: string,
  count: number,
  reducedMotion: boolean,
) {
  const n = reducedMotion ? Math.min(3, count) : count;
  for (let i = 0; i < n; i++) {
    const ang = Math.random() * Math.PI * 2;
    const spd = 70 + Math.random() * 180;
    pushParticle(world, {
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 40,
      size: 4 + Math.random() * 5,
      color,
      ttl: 0.28 + Math.random() * 0.22,
      maxTtl: 0.5,
      kind: 'spark',
    });
  }
}

function spawnConfettiBurst(
  world: PhysicsWorldState,
  x: number,
  y: number,
  count: number,
  reducedMotion: boolean,
) {
  const colors = [THEME.coral, THEME.yellow, THEME.teal, THEME.cobalt, THEME.sage];
  const n = reducedMotion ? Math.min(6, count) : count;
  for (let i = 0; i < n; i++) {
    const ang = Math.random() * Math.PI * 2;
    const spd = 80 + Math.random() * 210;
    pushParticle(world, {
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 90,
      size: 5 + Math.random() * 5,
      color: colors[i % colors.length],
      ttl: 0.6 + Math.random() * 0.5,
      maxTtl: 1.1,
      kind: 'confetti',
    });
  }
}

function triggerShake(
  world: PhysicsWorldState,
  magnitude: number,
  duration: number,
  reducedMotion: boolean,
) {
  if (reducedMotion) return;
  if (magnitude > world.shakeMagnitude || world.shakeTimer <= 0) {
    world.shakeMagnitude = magnitude;
    world.shakeTimer = duration;
  }
}

function applyVehicleImpulse(
  v: SimVehicle,
  rx: number,
  ry: number,
  jx: number,
  jy: number,
) {
  v.vx += jx / v.mass;
  v.vy += jy / v.mass;
  v.omega += (rx * jy - ry * jx) / v.inertia;
}

export interface StepInput {
  keyLeft: boolean;
  keyRight: boolean;
  keyBoost: boolean;
  keyUp?: boolean;
  keySpace?: boolean;
  keySpaceJustPressed?: boolean;
  keyHop?: boolean;
  keyFire?: boolean;
  touch: TouchState;
  assistOn: boolean;
  reducedMotion: boolean;
}

export function evaluateAchievements(
  world: PhysicsWorldState,
): LevelAchievements {
  const {level, telemetry} = world;
  const completion = telemetry.succeeded;
  const efficiency =
    completion && telemetry.partCount <= level.achievements.efficiencyMaxParts;

  let mastery = false;
  if (completion) {
    switch (level.id) {
      case 1:
        mastery = telemetry.elapsedSec < 18.0;
        break;
      case 2:
        mastery = telemetry.cargoIntegrity >= 85;
        break;
      case 3:
        mastery = telemetry.fuelPercent >= 25;
        break;
      case 4:
        mastery = telemetry.sweeperHitsOnCockpit === 0;
        break;
      case 5:
        mastery =
          telemetry.cargoIntegrity >= 80 && telemetry.elapsedSec < 38.0;
        break;
      case 6:
        mastery = telemetry.cockpitHpPercent >= 60;
        break;
      case 101:
        mastery = telemetry.elapsedSec < 10.0;
        break;
      case 102:
        mastery = telemetry.cockpitHpPercent >= 100;
        break;
      case 103:
      case 104:
      case 107:
        mastery = telemetry.cockpitHpPercent >= 80;
        break;
      case 105:
        mastery = telemetry.elapsedSec < 28.0;
        break;
      case 106:
        mastery = telemetry.cockpitHpPercent >= 70;
        break;
      case 108:
        mastery = telemetry.cockpitHpPercent >= 60;
        break;
      case 301:
        mastery = telemetry.elapsedSec < 15.0;
        break;
      case 302:
        mastery = telemetry.elapsedSec < 16.0;
        break;
      case 303:
        mastery = telemetry.elapsedSec < 14.0;
        break;
      case 304:
        mastery = telemetry.elapsedSec < 18.0;
        break;
      case 305:
        mastery = telemetry.elapsedSec < 12.0;
        break;
      case 306:
        mastery = telemetry.elapsedSec < 20.0;
        break;
      case 307:
        mastery = telemetry.elapsedSec < 12.0;
        break;
      case 308:
        mastery = telemetry.elapsedSec < 45.0;
        break;
      default:
        mastery = telemetry.cockpitHpPercent >= 80;
        break;
    }
  }

  return {completion, efficiency, mastery};
}

function syncTelemetryVitals(world: PhysicsWorldState): void {
  const {vehicle: v, cargo, telemetry} = world;
  v.cockpitHp = clamp(v.cockpitHp, 0, v.maxCockpitHp);
  v.fuel = v.infiniteFuel ? v.maxFuel : clamp(v.fuel, 0, v.maxFuel);
  cargo.integrity = cargo.shattered ? 0 : clamp(cargo.integrity, 0, 100);

  telemetry.cockpitHpPercent =
    v.cockpitHp <= 0
      ? 0
      : Math.round((v.cockpitHp / Math.max(1, v.maxCockpitHp)) * 100);
  telemetry.fuelPercent = v.infiniteFuel
    ? 100
    : v.fuel <= 0
      ? 0
      : Math.round((v.fuel / Math.max(1, v.maxFuel)) * 100);
  telemetry.infiniteFuel = v.infiniteFuel;
  telemetry.cargoIntegrity =
    cargo.shattered || cargo.integrity <= 0
      ? 0
      : Math.round(cargo.integrity);
  telemetry.currentSandboxZone = getSandboxZoneName(world.level, v.x);

  const boss = world.enemies.find((e) => e.isBoss);
  if (boss) {
    telemetry.hasBoss = true;
    telemetry.bossHpPercent = boss.destroyed
      ? 0
      : Math.round((Math.max(0, boss.hp) / Math.max(1, boss.maxHp)) * 100);
  }
  if (world.beastBoss) {
    const bb = world.beastBoss;
    telemetry.beastActive = bb.activated;
    telemetry.beastDefeated = bb.defeated;
    telemetry.beastHpPercent = bb.defeated
      ? 0
      : Math.round((Math.max(0, bb.hp) / Math.max(1, bb.maxHp)) * 100);
    telemetry.beastPhase = bb.phase;
    telemetry.beastStateLabel = bb.defeated
      ? 'DEFEATED'
      : bb.state === 'telegraph'
        ? bb.pendingAttack === 'jaw_slam'
          ? 'JAW SLAM INCOMING!'
          : bb.pendingAttack === 'frenzy_surge'
            ? 'FRENZY SURGE!'
            : 'CHARGING!'
        : bb.state === 'recovery'
          ? 'CORE OPEN!'
          : null;
  }
  if (world.bossGate) {
    telemetry.bossGateOpen = world.bossGate.opened;
  }
}

function getPartTerrainSamplePoints(part: SimPart): [number, number][] {
  const hw = part.halfW * 0.92;
  const hh = part.halfH * 0.92;
  const pts: [number, number][] = [
    [-hw, hh],
    [hw, hh],
    [-hw, -hh],
    [hw, -hh],
  ];
  if (part.halfW > 22) {
    pts.push([0, hh], [0, -hh]);
  }
  if (part.halfH > 22) {
    pts.push([-hw, 0], [hw, 0]);
  }
  return pts;
}

let projIdCounter = 1;

/**
 * Deterministic fixed-timestep (60 Hz) physics update for Campaigns 1 & 2 and Free Play Sandbox.
 */
export function stepPhysicsWorld(
  world: PhysicsWorldState,
  dt: number,
  input: StepInput,
): void {
  if (world.builderSim) {
    stepBuilderPhysicsWorld(world, dt, {
      keyLeft: input.keyLeft,
      keyRight: input.keyRight,
      keyUp: Boolean(input.keyUp),
      keySpace: Boolean(input.keySpace),
      keySpaceJustPressed: Boolean(input.keySpaceJustPressed),
      touch: input.touch,
      assistOn: input.assistOn,
      reducedMotion: input.reducedMotion,
    });
    return;
  }

  const {level, vehicle: v, cargo, telemetry} = world;
  if (telemetry.failureReason || telemetry.succeeded) {
    updateVfx(world, dt);
    return;
  }

  telemetry.elapsedSec += dt;

  const gravity = getConfig('gravity') as number;
  const wheelTorque = getConfig('wheelTorque') as number;
  const maxWheelSpeed = getConfig('maxWheelSpeed') as number;
  const boosterThrust = getConfig('boosterThrust') as number;
  const fuelBurnRate = getConfig('fuelBurnRate') as number;
  const kSpring = getConfig('suspensionStiffness') as number;
  const cDamper = getConfig('suspensionDamping') as number;
  const fineCellPx = getConfig('cellSize') as number;
  const airPitchControl = getConfig('airPitchControl') as number;
  const cargoDurabilityScale =
    (getConfig('cargoDurabilityScale') as number) * (input.assistOn ? 1.35 : 1);
  const ramDamageMult =
    (getConfig('ramDamageMultiplier') as number) * (input.assistOn ? 1.25 : 1);

  // Connected Motor torque & top-speed multiplier (+35% for 1 motor, diminishing cleanly)
  const motorTorqueMult =
    v.motorCount > 0 ? 1 + (1 - Math.pow(0.65, v.motorCount)) : 1.0;
  const motorSpeedMult =
    v.motorCount > 0 ? 1 + 0.12 * (1 - Math.pow(0.62, v.motorCount)) / 0.38 : 1.0;

  // --- 0. Update Sandbox Interactive Moving Scenery (Platforms, Seesaws, Bounce Pads) ---
  for (const plat of world.movingPlatforms) {
    const prevX = plat.x;
    const prevY = plat.y;
    const phase =
      (telemetry.elapsedSec * Math.PI * 2) / Math.max(1, plat.periodSec) +
      plat.phaseOffset;
    const s = 0.5 - 0.5 * Math.cos(phase);
    plat.x = plat.x1 + (plat.x2 - plat.x1) * s;
    plat.y = plat.y1 + (plat.y2 - plat.y1) * s;
    plat.vx = (plat.x - prevX) / Math.max(0.001, dt);
    plat.vy = (plat.y - prevY) / Math.max(0.001, dt);
  }

  for (const bp of world.bouncePads) {
    if (bp.cooldown > 0) bp.cooldown = Math.max(0, bp.cooldown - dt);
    if (bp.springAnim > 0) bp.springAnim = Math.max(0, bp.springAnim - dt * 3.4);
  }

  const seesawTorques = new Map<string, number>();
  for (const ss of world.seesaws) {
    seesawTorques.set(ss.id, 0);
  }

  const dynWorld =
    world.seesaws.length > 0 || world.movingPlatforms.length > 0
      ? {seesaws: world.seesaws, movingPlatforms: world.movingPlatforms}
      : undefined;

  // --- 1. Combine Keyboard & Analog Touch Input ---
  const keyDrive = (input.keyRight ? 1 : 0) - (input.keyLeft ? 1 : 0);
  const rawTargetDrive = input.touch.stickActive
    ? shapeAxis(
        input.touch.stickX,
        getConfig('touchDeadZone') as number,
        getConfig('touchSteerExpo') as number,
      )
    : keyDrive;

  const rate =
    Math.abs(rawTargetDrive) < 0.02
      ? (getConfig('steerReturnRate') as number)
      : (getConfig('steerRate') as number);
  v.driveInput = approach(v.driveInput, rawTargetDrive, rate, dt);

  const wantsBoost = input.keyBoost || Boolean(input.touch.held.boost);
  const hasThrustOrHover = v.boosterCount > 0 || v.hoverFanCount > 0;
  const canBoost = hasThrustOrHover && (v.infiniteFuel || v.fuel > 0.1);
  v.boosting = wantsBoost && canBoost;

  // Consume one-shot taps for Spring Hopper & Toy Rocket Launcher
  const hopTapped = Boolean(input.keyHop) || (input.touch.taps.hop ?? 0) > 0;
  if ((input.touch.taps.hop ?? 0) > 0) input.touch.taps.hop = 0;

  const fireTapped = Boolean(input.keyFire) || (input.touch.taps.fire ?? 0) > 0;
  if ((input.touch.taps.fire ?? 0) > 0) input.touch.taps.fire = 0;

  if (v.hopperCooldown > 0) v.hopperCooldown = Math.max(0, v.hopperCooldown - dt);
  if (v.hopperAnim > 0) v.hopperAnim = Math.max(0, v.hopperAnim - dt * 3.2);
  if (v.launcherCooldown > 0) {
    v.launcherCooldown = Math.max(0, v.launcherCooldown - dt);
  }

  // --- 2. Gravity & Aerodynamic Drag ---
  let fx = 0;
  let fy = v.mass * gravity;
  let torque = 0;

  fx += -v.vx * 0.14 * v.mass;
  fy += -v.vy * 0.08 * v.mass;
  torque += -v.omega * 0.56 * v.inertia;

  // Upward Wind / Fan Lift Columns (Free Play Bounce & Wind Park)
  if (level.windZones && level.windZones.length > 0) {
    for (const wz of level.windZones) {
      if (
        v.x >= wz.x &&
        v.x <= wz.x + wz.width &&
        v.y >= wz.yTop &&
        v.y <= wz.yBottom
      ) {
        const heightFrac = clamp(
          1 - (v.y - wz.yTop) / Math.max(80, wz.yBottom - wz.yTop),
          0.15,
          1,
        );
        fy -= v.mass * wz.liftAccel * (0.65 + 0.55 * (1 - heightFrac));
        // Gentle upright aerodynamic stabilization inside wind updraft
        torque += (-normalizeAngle(v.angle) * 2.2 - v.omega * 0.8) * v.inertia;
      }
    }
  }

  // --- 3. Directional Boosters & Hover Fans ---
  if (world.boosterSfxCooldown > 0) world.boosterSfxCooldown -= dt;
  if (world.bumpSfxCooldown > 0) world.bumpSfxCooldown -= dt;
  if (v.cockpitHitFlash > 0) {
    v.cockpitHitFlash = Math.max(0, v.cockpitHitFlash - dt * 3.0);
  }

  const prevVy = v.vy;
  const goalBounds = getGoalZoneBounds(level);
  let groundedOnGoalPad = false;

  if (v.boosting) {
    if (!v.infiniteFuel) {
      const assistFuelFactor = input.assistOn ? 0.78 : 1.0;
      v.fuel = Math.max(
        0,
        v.fuel -
          fuelBurnRate *
            assistFuelFactor *
            dt *
            Math.sqrt(Math.max(1, v.boosterCount + v.hoverFanCount)),
      );
    }
    if (world.boosterSfxCooldown <= 0) {
      gameAudio.playArcadeLaser();
      world.boosterSfxCooldown = 0.24;
    }

    for (const part of v.parts) {
      if (part.type === 'booster' || part.type === 'bc_booster') {
        const localAng = (part.rotation * Math.PI) / 180;
        const worldAng = v.angle + localAng;
        const dirX = Math.cos(worldAng);
        const dirY = Math.sin(worldAng);

        const forceMag = boosterThrust * (input.assistOn ? 1.12 : 1.0);
        const bfx = dirX * forceMag;
        const bfy = dirY * forceMag;
        fx += bfx;
        fy += bfy;

        const worldOffset = localToWorld(
          {x: 0, y: 0, angle: v.angle},
          part.localX,
          part.localY,
        );
        const torqueScale = input.assistOn ? 0.48 : 0.86;
        torque += (worldOffset.x * bfy - worldOffset.y * bfx) * torqueScale;

        if (!input.reducedMotion || Math.random() < 0.35) {
          const cosL = Math.cos(localAng);
          const sinL = Math.sin(localAng);
          const nozzle = localToWorld(
            v,
            part.localX - cosL * 30,
            part.localY - sinL * 30,
          );
          pushParticle(world, {
            x: nozzle.x + (Math.random() - 0.5) * 6,
            y: nozzle.y + (Math.random() - 0.5) * 6,
            vx:
              v.vx -
              dirX * (220 + Math.random() * 140) +
              (Math.random() - 0.5) * 45,
            vy:
              v.vy -
              dirY * (220 + Math.random() * 140) +
              (Math.random() - 0.5) * 45,
            size: 6 + Math.random() * 6,
            color:
              part.variant === 'fan'
                ? THEME.tealLight
                : Math.random() < 0.55
                  ? THEME.yellow
                  : THEME.coral,
            ttl: 0.18 + Math.random() * 0.14,
            maxTtl: 0.32,
            kind: 'flame',
          });
        }
      } else if (part.type === 'hover_fan') {
        // Steady downward-pointing lift turbine: vertical lift + active pitch stabilization
        const liftMag = 3400;
        const upX = Math.sin(v.angle);
        const upY = -Math.cos(v.angle);
        const hfx = upX * liftMag * 0.45 + v.driveInput * 900;
        const hfy = Math.min(-liftMag * 0.72, upY * liftMag);
        fx += hfx;
        fy += hfy;

        const worldOffset = localToWorld(
          {x: 0, y: 0, angle: v.angle},
          part.localX,
          part.localY,
        );
        torque += (worldOffset.x * hfy - worldOffset.y * hfx) * 0.28;
        torque += (-normalizeAngle(v.angle) * 2.5 - v.omega * 0.95) * v.inertia * 0.5;

        if (!input.reducedMotion || Math.random() < 0.35) {
          const vent = localToWorld(v, part.localX, part.localY + part.halfH + 4);
          pushParticle(world, {
            x: vent.x + (Math.random() - 0.5) * 22,
            y: vent.y,
            vx: v.vx * 0.3 + (Math.random() - 0.5) * 50,
            vy: v.vy + 160 + Math.random() * 90,
            size: 5 + Math.random() * 4,
            color: THEME.tealLight,
            ttl: 0.18 + Math.random() * 0.1,
            maxTtl: 0.28,
            kind: 'dust',
          });
        }
      }
    }
  }

  // --- 3B. Spring Hopper Activation (H / Touch Hop) ---
  if (hopTapped && v.hopperCount > 0 && v.hopperCooldown <= 0) {
    const canStrongHop = v.groundedWheels > 0 || v.hullGrounded || v.airTime < 0.24;
    const hopStrength = canStrongHop
      ? 350 + 85 * Math.min(3, v.hopperCount - 1)
      : 165;
    v.vy = Math.min(v.vy - hopStrength * 0.7, -hopStrength);
    v.omega *= 0.45;
    v.hopperCooldown = 0.65;
    v.hopperAnim = 1.0;
    gameAudio.playJumpLandingThud();
    for (const part of v.parts) {
      if (part.type !== 'hopper') continue;
      const foot = localToWorld(v, part.localX, part.localY + part.halfH + 4);
      spawnSparks(world, foot.x, foot.y, THEME.yellow, 6, input.reducedMotion);
    }
  }

  // --- 3C. Toy Rocket Launcher Activation (F / Touch Fire) ---
  if (fireTapped && v.launcherCount > 0 && v.launcherCooldown <= 0) {
    v.launcherCooldown = level.isSandbox ? 0.55 : 0.78;
    gameAudio.playArcadeLaser();
    for (const part of v.parts) {
      if (part.type !== 'launcher') continue;
      const worldAng = v.angle + (part.rotation * Math.PI) / 180;
      const dirX = Math.cos(worldAng);
      const dirY = Math.sin(worldAng);
      const muzzle = localToWorld(
        v,
        part.localX + Math.cos((part.rotation * Math.PI) / 180) * (part.halfW + 8),
        part.localY + Math.sin((part.rotation * Math.PI) / 180) * (part.halfW + 8),
      );
      if (world.projectiles.length >= MAX_PROJECTILES) {
        world.projectiles.shift();
      }
      const speed = 560;
      const proj: SimToyProjectile = {
        id: `toy_${projIdCounter++}`,
        x: muzzle.x,
        y: muzzle.y,
        vx: v.vx * 0.45 + dirX * speed,
        vy: v.vy * 0.45 + dirY * speed - 35,
        angle: worldAng,
        ttl: 3.0,
      };
      world.projectiles.push(proj);
      spawnSparks(world, muzzle.x, muzzle.y, THEME.yellow, 5, input.reducedMotion);
    }
  }

  // --- 4. Physical Per-Wheel Suspension (2×2 Small, 4×4 Large, 6×6 Offroad) ---
  const downX = -Math.sin(v.angle);
  const downY = Math.cos(v.angle);
  const normBodyAngle = normalizeAngle(v.angle);
  let groundedWheels = 0;

  for (const w of v.wheels) {
    const prevGrounded = w.grounded;
    const wheelRadius = w.radius;
    const rayMaxDist = wheelRadius + w.maxDroop;
    const travelSpan = Math.max(4, w.maxDroop - w.maxCompress);
    const mountWorld = localToWorld(v, w.localX, w.localY);
    const sampleX =
      mountWorld.x + downX * clamp(w.suspensionOffset, 0, w.maxDroop) * 0.5;
    const sample = sampleTerrain(level, sampleX, mountWorld.y, dynWorld);
    w.grounded = false;

    if (sample && downY > 0.2) {
      const distToGround = sample.groundY - mountWorld.y;

      if (distToGround <= rayMaxDist && distToGround > -wheelRadius * 1.4) {
        w.grounded = true;
        groundedWheels += 1;

        const targetOffset = clamp(
          (distToGround - wheelRadius) / Math.max(0.6, downY),
          w.maxCompress,
          w.maxDroop,
        );
        if (targetOffset < w.suspensionOffset) {
          const prevOff = w.suspensionOffset;
          w.suspensionOffset = targetOffset;
          w.suspensionVel = clamp((w.suspensionOffset - prevOff) / dt, -260, 260);
        } else {
          const reboundAcc =
            (targetOffset - w.suspensionOffset) * 280 - w.suspensionVel * 19;
          w.suspensionVel += reboundAcc * dt;
          w.suspensionOffset = clamp(
            w.suspensionOffset + w.suspensionVel * dt,
            w.maxCompress,
            targetOffset,
          );
        }

        const pen = Math.max(0, rayMaxDist - distToGround);
        w.compression = clamp(
          (w.maxDroop - w.suspensionOffset) / travelSpan,
          0,
          1,
        );
        w.contactX = mountWorld.x + downX * (w.suspensionOffset + wheelRadius);
        w.contactY = sample.groundY;

        if (
          goalBounds &&
          w.contactX >= goalBounds.xStart - 24 &&
          w.contactX <= goalBounds.xEnd + 24 &&
          Math.abs(w.contactY - goalBounds.surfaceY) <= 24
        ) {
          groundedOnGoalPad = true;
        }

        const rx = w.contactX - v.x;
        const ry = w.contactY - v.y;
        const pvx = v.vx - v.omega * ry - (sample.carryVx ?? 0);
        const pvy = v.vy + v.omega * rx - (sample.carryVy ?? 0);

        if (!prevGrounded && pvy > 80 && !input.reducedMotion) {
          const puffCount = pvy > 210 ? 3 : 2;
          for (let di = 0; di < puffCount; di++) {
            pushParticle(world, {
              x: w.contactX + (Math.random() - 0.5) * 14,
              y: w.contactY - 2,
              vx: pvx * 0.16 + (Math.random() - 0.5) * 70,
              vy: -22 - Math.random() * 40,
              size: 5 + Math.random() * 4,
              color: THEME.paperDark,
              ttl: 0.26 + Math.random() * 0.1,
              maxTtl: 0.36,
              kind: 'dust',
            });
          }
        }

        // Elastic Strut softens suspension stiffness and improves shock damping
        const elasticSpringFactor = 1 - w.elasticBoost * 0.22;
        const elasticDamperFactor = 1 + w.elasticBoost * 0.28;
        const travelGain = Math.max(1.0, 23 / travelSpan);
        const vn = pvx * sample.nx + pvy * sample.ny;
        const springF = Math.max(
          0,
          pen * kSpring * elasticSpringFactor * travelGain * v.mass -
            vn * cDamper * elasticDamperFactor * v.mass,
        );

        const fnx = sample.nx * springF;
        const fny = sample.ny * springF;
        fx += fnx;
        fy += fny;
        torque += rx * fny - ry * fnx;

        // Transfer wheel weight torque onto pivoting seesaw plank
        if (sample.seesawId) {
          const ss = world.seesaws.find((s) => s.id === sample.seesawId);
          if (ss) {
            const leverArm = w.contactX - ss.pivotX;
            const prevT = seesawTorques.get(ss.id) ?? 0;
            seesawTorques.set(ss.id, prevT + leverArm * springF * 0.00055);
          }
        }

        // Carry vehicle smoothly along moving horizontal platforms
        if (sample.carryVx) {
          v.x += (sample.carryVx * dt) / Math.max(1, v.wheels.length);
        }

        const vt = pvx * sample.tx + pvy * sample.ty;
        const effMaxSpeed = maxWheelSpeed * motorSpeedMult;
        const effTorque = wheelTorque * motorTorqueMult * w.torqueMult;
        const targetSpeed = v.driveInput * effMaxSpeed;

        let driveF = 0;
        if (Math.abs(v.driveInput) > 0.04) {
          const speedDiff = targetSpeed - vt;
          driveF = clamp(
            speedDiff * 4.4 * motorTorqueMult * v.mass,
            -effTorque * v.mass,
            effTorque * v.mass,
          );
          if (
            (sample.ty < -0.05 && v.driveInput > 0) ||
            (sample.ty > 0.05 && v.driveInput < 0)
          ) {
            driveF *= 1.2 + (v.motorCount > 0 ? 0.14 : 0);
          }
        } else {
          driveF = -vt * 1.45 * v.mass;
        }

        const maxTraction = Math.max(
          springF * 1.42,
          v.mass * 400 * motorTorqueMult,
        );
        driveF = clamp(driveF, -maxTraction, maxTraction);

        const ftx = sample.tx * driveF;
        const fty = sample.ty * driveF;
        fx += ftx;
        fy += fty;

        // Cap pitch-back drive reaction so Motor torque climbs punchily without flipping uncontrollably
        let driveTorque = (rx * fty - ry * ftx) * (v.motorCount > 0 ? 0.36 : 0.45);
        if (
          Math.abs(normBodyAngle) > 0.28 &&
          Math.sign(driveTorque) === Math.sign(normBodyAngle)
        ) {
          driveTorque *= 0.25;
        }
        torque += driveTorque;

        const targetSpinVel = vt / Math.max(12, wheelRadius);
        w.spinVel = approach(w.spinVel, targetSpinVel, 34, dt);
        w.spinAngle += w.spinVel * dt;

        if (
          Math.abs(driveF) > v.mass * 200 &&
          Math.abs(vt) > 70 &&
          Math.random() < 0.14 &&
          !input.reducedMotion
        ) {
          pushParticle(world, {
            x: w.contactX,
            y: w.contactY - 2,
            vx: -sample.tx * vt * 0.25 + (Math.random() - 0.5) * 35,
            vy: -22 - Math.random() * 32,
            size: 4.5 + Math.random() * 4,
            color: THEME.paperDark,
            ttl: 0.24,
            maxTtl: 0.24,
            kind: 'dust',
          });
        }
      } else {
        const droopAcc =
          (w.maxDroop - w.suspensionOffset) * 195 - w.suspensionVel * 12;
        w.suspensionVel += droopAcc * dt;
        w.suspensionOffset += w.suspensionVel * dt;
        if (w.suspensionOffset > w.maxDroop) {
          w.suspensionOffset = w.maxDroop;
          w.suspensionVel *= -0.24;
        } else if (w.suspensionOffset < w.maxCompress) {
          w.suspensionOffset = w.maxCompress;
          w.suspensionVel = 0;
        }
        w.compression = clamp(
          (w.maxDroop - w.suspensionOffset) / travelSpan,
          0,
          1,
        );
        if (Math.abs(v.driveInput) > 0.04) {
          const airTargetSpin =
            (v.driveInput * maxWheelSpeed * 0.85) / Math.max(12, wheelRadius);
          w.spinVel = approach(w.spinVel, airTargetSpin, 5.2, dt);
        } else {
          w.spinVel = approach(w.spinVel, 0, 1.8, dt);
        }
        w.spinAngle += w.spinVel * dt;
      }
    } else {
      const droopAcc =
        (w.maxDroop - w.suspensionOffset) * 195 - w.suspensionVel * 12;
      w.suspensionVel += droopAcc * dt;
      w.suspensionOffset += w.suspensionVel * dt;
      if (w.suspensionOffset > w.maxDroop) {
        w.suspensionOffset = w.maxDroop;
        w.suspensionVel *= -0.24;
      } else if (w.suspensionOffset < w.maxCompress) {
        w.suspensionOffset = w.maxCompress;
        w.suspensionVel = 0;
      }
      w.compression = clamp(
        (w.maxDroop - w.suspensionOffset) / travelSpan,
        0,
        1,
      );
      if (Math.abs(v.driveInput) > 0.04) {
        const airTargetSpin =
          (v.driveInput * maxWheelSpeed * 0.85) / Math.max(12, wheelRadius);
        w.spinVel = approach(w.spinVel, airTargetSpin, 5.2, dt);
      } else {
        w.spinVel = approach(w.spinVel, 0, 1.8, dt);
      }
      w.spinAngle += w.spinVel * dt;
    }

    w.wasGrounded = w.grounded;
  }

  // Integrate Seesaw plank tilts
  for (const ss of world.seesaws) {
    const extT = seesawTorques.get(ss.id) ?? 0;
    const restoring = -ss.angle * 3.8 - ss.omega * 2.4;
    ss.omega += (extT + restoring) * dt;
    ss.omega = clamp(ss.omega, -2.5, 2.5);
    ss.angle += ss.omega * dt;
    if (ss.angle > ss.maxAngle) {
      ss.angle = ss.maxAngle;
      if (ss.omega > 0) ss.omega = 0;
    } else if (ss.angle < -ss.maxAngle) {
      ss.angle = -ss.maxAngle;
      if (ss.omega < 0) ss.omega = 0;
    }
  }

  v.groundedWheels = groundedWheels;
  if (groundedWheels === 0) {
    v.airTime += dt;
    torque += v.driveInput * airPitchControl * v.inertia;
    if (input.touch.usingTouch) {
      const blend = getConfig('steerAssistBlend') as number;
      const angleErr = normalizeAngle(v.angle);
      torque += (-angleErr * 3.2 - v.omega * 0.9) * blend * v.inertia;
    }
  } else {
    if (v.airTime > 0.36 && Math.abs(v.vy) > 145 && world.bumpSfxCooldown <= 0) {
      gameAudio.playJumpLandingThud();
      world.bumpSfxCooldown = 0.25;
      v.eyeWobble = 1.0;
      if (Math.abs(v.vy) > 220) {
        triggerShake(world, 3.5, 0.12, input.reducedMotion);
      }
    }
    v.airTime = 0;
  }

  // --- 5. Integrate Rigid Body Motion ---
  v.vx += (fx / v.mass) * dt;
  v.vy += (fy / v.mass) * dt;
  v.omega += (torque / v.inertia) * dt;

  v.vx = clamp(v.vx, -920, 980);
  v.vy = clamp(v.vy, -860, 920);
  v.omega = clamp(v.omega, -5.5, 5.5);

  v.x += v.vx * dt;
  v.y += v.vy * dt;
  v.angle += v.omega * dt;

  // --- 5B. Spring Bounce Pads (Free Play) ---
  for (const bp of world.bouncePads) {
    if (bp.cooldown > 0) continue;
    const halfW = bp.width * 0.5;
    if (
      v.x >= bp.x - halfW - 18 &&
      v.x <= bp.x + halfW + 18 &&
      v.y >= bp.y - 95 &&
      v.y <= bp.y + 16 &&
      v.vy > -120
    ) {
      v.vy = bp.launchVy;
      v.omega *= 0.35;
      bp.springAnim = 1.0;
      bp.cooldown = 0.35;
      gameAudio.playPowerupChime();
      spawnSparks(world, bp.x, bp.y - 8, THEME.yellow, 10, input.reducedMotion);
    }
  }

  // --- 6. Hull Collisions with Terrain & Static Walls / Overhangs ---
  let maxImpactJolt = 0;
  let hullGrounded = false;
  const wheelLookup = new Map(v.wheels.map((w) => [w.partId, w]));

  for (const part of v.parts) {
    const pw = localToWorld(v, part.localX, part.localY);

    if (part.type === 'wheel' || part.type === 'bc_wheel') {
      const ws = wheelLookup.get(part.id);
      const rCol = (ws?.radius ?? Math.min(part.halfW, part.halfH)) * 0.94;
      const sample = sampleTerrain(level, pw.x, pw.y, dynWorld);
      if (sample) {
        const pen = pw.y + rCol - sample.groundY;
        if (pen > 0 && pen < 95) {
          hullGrounded = true;
          if (
            goalBounds &&
            pw.x >= goalBounds.xStart - 24 &&
            pw.x <= goalBounds.xEnd + 24 &&
            Math.abs(sample.groundY - goalBounds.surfaceY) <= 24
          ) {
            groundedOnGoalPad = true;
          }
          v.x += sample.nx * pen * 0.72;
          v.y += sample.ny * pen * 0.72;

          const rx = pw.x - v.x;
          const ry = pw.y - v.y;
          const pvx = v.vx - v.omega * ry - (sample.carryVx ?? 0);
          const pvy = v.vy + v.omega * rx - (sample.carryVy ?? 0);
          const vn = pvx * sample.nx + pvy * sample.ny;
          if (vn < 0) {
            const rCrossN = rx * sample.ny - ry * sample.nx;
            const denom = 1 / v.mass + (rCrossN * rCrossN) / v.inertia;
            const jn = (-(1 + 0.08) * vn) / denom;
            applyVehicleImpulse(v, rx, ry, sample.nx * jn, sample.ny * jn);
            const impactSpeed = Math.abs(vn);
            if (impactSpeed > maxImpactJolt) maxImpactJolt = impactSpeed;
          }
        }
      }
    } else {
      const samplePts = getPartTerrainSamplePoints(part);
      let deepestPen = 0;
      let deepestPt = pw;
      let deepestSample: TerrainSample | null = null;

      for (const [sx, sy] of samplePts) {
        const wp = localToWorld(v, part.localX + sx, part.localY + sy);
        const sample = sampleTerrain(level, wp.x, wp.y, dynWorld);
        if (!sample) continue;
        const pen = wp.y - sample.groundY;
        if (pen > deepestPen && pen < 88) {
          deepestPen = pen;
          deepestPt = wp;
          deepestSample = sample;
        }
      }

      if (deepestSample && deepestPen > 0) {
        hullGrounded = true;
        if (
          goalBounds &&
          deepestPt.x >= goalBounds.xStart - 24 &&
          deepestPt.x <= goalBounds.xEnd + 24 &&
          Math.abs(deepestSample.groundY - goalBounds.surfaceY) <= 24
        ) {
          groundedOnGoalPad = true;
        }

        v.x += deepestSample.nx * deepestPen * 0.75;
        v.y += deepestSample.ny * deepestPen * 0.75;

        const rx = deepestPt.x - v.x;
        const ry = deepestPt.y - v.y;
        const pvx = v.vx - v.omega * ry - (deepestSample.carryVx ?? 0);
        const pvy = v.vy + v.omega * rx - (deepestSample.carryVy ?? 0);
        const vn = pvx * deepestSample.nx + pvy * deepestSample.ny;

        if (vn < 0) {
          const rCrossN = rx * deepestSample.ny - ry * deepestSample.nx;
          const denom = 1 / v.mass + (rCrossN * rCrossN) / v.inertia;
          const jn = (-(1 + 0.14) * vn) / denom;
          applyVehicleImpulse(
            v,
            rx,
            ry,
            deepestSample.nx * jn,
            deepestSample.ny * jn,
          );

          const vt = pvx * deepestSample.tx + pvy * deepestSample.ty;
          const rCrossT = rx * deepestSample.ty - ry * deepestSample.tx;
          const denomT = 1 / v.mass + (rCrossT * rCrossT) / v.inertia;
          const jt = clamp((-vt * 0.45) / denomT, -jn * 0.45, jn * 0.45);
          applyVehicleImpulse(
            v,
            rx,
            ry,
            deepestSample.tx * jt,
            deepestSample.ty * jt,
          );

          const impactSpeed = Math.abs(vn);
          if (impactSpeed > maxImpactJolt) maxImpactJolt = impactSpeed;

          if (!level.isSandbox && part.type === 'cockpit' && impactSpeed > 340) {
            const dmg = (impactSpeed - 320) * 0.12;
            v.cockpitHp = Math.max(0, v.cockpitHp - dmg);
            v.cockpitHitFlash = 1.0;
            v.eyeWobble = 1.0;
            if (world.bumpSfxCooldown <= 0) {
              gameAudio.playShieldBlock();
              world.bumpSfxCooldown = 0.25;
            }
          }
        }
      }
    }

    // Static Walls & Tunnel Overhangs (skip 'bridge' which is rideable surface above)
    const partObb = makeOBB(
      pw.x,
      pw.y,
      part.halfW * 0.94,
      part.halfH * 0.94,
      v.angle,
    );
    for (const wall of level.walls) {
      if (wall.kind === 'bridge') continue;
      const wallObb = makeOBB(
        wall.x + wall.width * 0.5,
        wall.y + wall.height * 0.5,
        wall.width * 0.5,
        wall.height * 0.5,
        0,
      );
      const hit = testOBBvsOBB(partObb, wallObb);
      if (hit) {
        v.x += hit.nx * hit.pen * 0.85;
        v.y += hit.ny * hit.pen * 0.85;

        const rx = hit.contactX - v.x;
        const ry = hit.contactY - v.y;
        const pvx = v.vx - v.omega * ry;
        const pvy = v.vy + v.omega * rx;
        const vn = pvx * hit.nx + pvy * hit.ny;
        if (vn < 0) {
          const rCrossN = rx * hit.ny - ry * hit.nx;
          const denom = 1 / v.mass + (rCrossN * rCrossN) / v.inertia;
          const jn = (-(1 + 0.18) * vn) / denom;
          applyVehicleImpulse(v, rx, ry, hit.nx * jn, hit.ny * jn);
          const spd = Math.abs(vn);
          if (spd > maxImpactJolt) maxImpactJolt = spd;
          if (spd > 130 && world.bumpSfxCooldown <= 0) {
            gameAudio.playJumpLandingThud();
            world.bumpSfxCooldown = 0.22;
          }
        }
      }
    }

    // Solid Vertical Boss Gate Collision (physically blocks passage until The Beast is defeated!)
    if (world.bossGate && world.bossGate.openProgress < 0.88) {
      const gate = world.bossGate;
      const liftY = gate.openProgress * 290;
      const gateObb = makeOBB(
        gate.x + gate.width * 0.5,
        gate.groundY - gate.height * 0.5 - liftY,
        gate.width * 0.5,
        gate.height * 0.5,
        0,
      );
      const gHit = testOBBvsOBB(partObb, gateObb);
      if (gHit) {
        v.x += gHit.nx * gHit.pen * 0.92;
        v.y += gHit.ny * gHit.pen * 0.92;
        const rx = gHit.contactX - v.x;
        const ry = gHit.contactY - v.y;
        const pvx = v.vx - v.omega * ry;
        const pvy = v.vy + v.omega * rx;
        const vn = pvx * gHit.nx + pvy * gHit.ny;
        if (vn < 0) {
          const rCrossN = rx * gHit.ny - ry * gHit.nx;
          const denom = 1 / v.mass + (rCrossN * rCrossN) / v.inertia;
          const jn = (-(1 + 0.22) * vn) / denom;
          applyVehicleImpulse(v, rx, ry, gHit.nx * jn, gHit.ny * jn);
          if (Math.abs(vn) > 100 && world.bumpSfxCooldown <= 0) {
            gameAudio.playShieldBlock();
            world.bumpSfxCooldown = 0.25;
            spawnSparks(
              world,
              gHit.contactX,
              gHit.contactY,
              THEME.yellow,
              5,
              input.reducedMotion,
            );
          }
        }
      }
    }
  }

  // --- 6B. Sandbox Uninhabited Target Crates & Toy Rockets ---
  for (const crate of world.targetCrates) {
    if (crate.destroyed) continue;
    crate.vy += gravity * dt;
    crate.x += crate.vx * dt;
    crate.y += crate.vy * dt;
    crate.angle += crate.omega * dt;
    crate.vx *= 0.992;
    crate.omega *= 0.985;

    const halfS = crate.size * 0.5;
    const sample = sampleTerrain(level, crate.x, crate.y, dynWorld);
    if (sample && crate.y + halfS >= sample.groundY) {
      crate.y = sample.groundY - halfS;
      if (crate.vy > 0) crate.vy *= -0.18;
      crate.vx *= 0.72;
      crate.omega *= 0.72;
    }

    // Simple crate-vs-crate stacking
    for (const other of world.targetCrates) {
      if (other === crate || other.destroyed) continue;
      const dx = crate.x - other.x;
      const dy = crate.y - other.y;
      const minD = (crate.size + other.size) * 0.48;
      if (Math.abs(dx) < minD && Math.abs(dy) < minD) {
        if (Math.abs(dy) >= Math.abs(dx)) {
          const sign = dy >= 0 ? 1 : -1;
          const pen = minD - Math.abs(dy);
          crate.y += sign * pen * 0.5;
          other.y -= sign * pen * 0.5;
          if (sign < 0 && crate.vy > 0) crate.vy = 0;
        } else {
          const sign = dx >= 0 ? 1 : -1;
          const pen = minD - Math.abs(dx);
          crate.x += sign * pen * 0.5;
          other.x -= sign * pen * 0.5;
        }
      }
    }

    // Vehicle vs Target Crate
    if (Math.hypot(crate.x - v.x, crate.y - v.y) < 320) {
      const crateObb = makeOBB(crate.x, crate.y, halfS, halfS, crate.angle);
      for (const part of v.parts) {
        const pw = localToWorld(v, part.localX, part.localY);
        const pObb = makeOBB(pw.x, pw.y, part.halfW, part.halfH, v.angle);
        const hit = testOBBvsOBB(pObb, crateObb);
        if (!hit) continue;
        crate.x -= hit.nx * hit.pen * 0.9;
        crate.y -= hit.ny * hit.pen * 0.9;
        const speed = Math.hypot(v.vx, v.vy);
        crate.vx += -hit.nx * Math.max(90, speed * 0.9);
        crate.vy += -hit.ny * Math.max(60, speed * 0.6) - 65;
        crate.omega += (Math.random() - 0.5) * 6;
        if (speed > 260 || part.type === 'heavy_ram' || part.type === 'spike') {
          crate.hp -= 24;
          if (crate.hp <= 0) {
            crate.destroyed = true;
            gameAudio.playCoinPickup();
            spawnConfettiBurst(world, crate.x, crate.y, 12, input.reducedMotion);
            spawnDebrisBurst(
              world,
              crate.x,
              crate.y,
              crate.kind === 'tin'
                ? [THEME.cobalt, THEME.yellow, THEME.warmCream]
                : ['#D9B166', THEME.coral, THEME.warmCream],
              8,
              210,
              input.reducedMotion,
            );
            break;
          }
        }
      }
    }
  }

  // Toy Rocket Projectiles update
  for (let i = world.projectiles.length - 1; i >= 0; i--) {
    const proj = world.projectiles[i];
    proj.ttl -= dt;
    if (proj.ttl <= 0) {
      world.projectiles.splice(i, 1);
      continue;
    }
    proj.vy += gravity * 0.25 * dt;
    proj.x += proj.vx * dt;
    proj.y += proj.vy * dt;
    proj.angle = Math.atan2(proj.vy, proj.vx);

    if (!input.reducedMotion && Math.random() < 0.6) {
      pushParticle(world, {
        x: proj.x,
        y: proj.y,
        vx: -proj.vx * 0.1 + (Math.random() - 0.5) * 35,
        vy: -proj.vy * 0.1 + (Math.random() - 0.5) * 35,
        size: 4 + Math.random() * 3,
        color: Math.random() < 0.5 ? THEME.yellow : THEME.coral,
        ttl: 0.22,
        maxTtl: 0.22,
        kind: 'confetti',
      });
    }

    let exploded = false;
    // Check vs target crates
    for (const crate of world.targetCrates) {
      if (crate.destroyed) continue;
      if (Math.hypot(proj.x - crate.x, proj.y - crate.y) < crate.size * 0.72 + 12) {
        crate.destroyed = true;
        exploded = true;
        // Blast nearby crates playfully
        for (const near of world.targetCrates) {
          if (near.destroyed) continue;
          const d = Math.hypot(near.x - proj.x, near.y - proj.y);
          if (d < 120) {
            const nx = (near.x - proj.x) / Math.max(10, d);
            const ny = (near.y - proj.y) / Math.max(10, d);
            near.vx += nx * 240;
            near.vy += ny * 200 - 140;
            near.omega += (Math.random() - 0.5) * 10;
          }
        }
        break;
      }
    }

    // Check vs destructible barriers (Level 6 & classic barriers)
    if (!exploded) {
      for (const barrier of world.barriers) {
        if (barrier.destroyed) continue;
        if (
          Math.abs(proj.x - barrier.x) <= barrier.width * 0.5 + 12 &&
          proj.y >= barrier.y - barrier.height - 10 &&
          proj.y <= barrier.y + 8
        ) {
          exploded = true;
          barrier.hp -= 38 * ramDamageMult;
          barrier.hitFlash = 1;
          spawnSparks(
            world,
            proj.x,
            proj.y,
            THEME.yellow,
            8,
            input.reducedMotion,
          );
          if (barrier.hp <= 0) {
            barrier.destroyed = true;
            telemetry.barriersSmashed += 1;
            if (barrier.required) {
              telemetry.requiredBarriersDestroyed += 1;
            }
            telemetry.scoreEarnedThisRun +=
              getConfig('scoreBarrierSmash') as number;
            gameAudio.playChiptuneExplosion();
            triggerShake(world, 9, 0.2, input.reducedMotion);
            spawnDebrisBurst(
              world,
              barrier.x,
              barrier.y - barrier.height * 0.5,
              ['#D99B38', '#4A5563', THEME.coral, THEME.yellow],
              14,
              240,
              input.reducedMotion,
            );
          } else {
            gameAudio.playMeleePunch();
          }
          break;
        }
      }
    }

    // Check vs autonomous hostile wave cars & enemies
    if (!exploded) {
      for (const enemy of world.enemies) {
        if (enemy.destroyed) continue;
        if (
          Math.hypot(proj.x - enemy.x, proj.y - enemy.y) >
          Math.hypot(enemy.width, enemy.height) * 0.65 + 24
        ) {
          continue;
        }
        for (const comp of enemy.components) {
          if (comp.destroyed) continue;
          const cw = localToWorld(
            {x: enemy.x, y: enemy.y, angle: enemy.angle},
            comp.localX,
            comp.localY,
          );
          if (
            Math.hypot(proj.x - cw.x, proj.y - cw.y) <=
            Math.max(comp.halfW, comp.halfH) + 14
          ) {
            exploded = true;
            const dmg =
              (comp.kind === 'seat' ? 58 : 42) * ramDamageMult;
            comp.hp -= dmg;
            comp.hitFlash = 1.0;
            enemy.hitFlash = 1.0;
            enemy.activated = true;
            enemy.vx += Math.sign(proj.vx || 1) * 95;
            spawnSparks(
              world,
              proj.x,
              proj.y,
              THEME.yellow,
              9,
              input.reducedMotion,
            );
            gameAudio.playMeleePunch();

            if (comp.hp <= 0) {
              comp.hp = 0;
              comp.destroyed = true;
              spawnDebrisBurst(
                world,
                cw.x,
                cw.y,
                [THEME.coral, THEME.yellow, '#495360'],
                6,
                190,
                input.reducedMotion,
              );
              if (comp.kind === 'seat') {
                destroyEnemyOnce(world, enemy, input.reducedMotion);
                break;
              }
            }
            let remHp = 0;
            let seatAlive = false;
            for (const c of enemy.components) {
              if (!c.destroyed) {
                remHp += Math.max(0, c.hp);
                if (c.kind === 'seat') seatAlive = true;
              }
            }
            enemy.hp = remHp;
            if (!seatAlive || enemy.hp <= 0) {
              destroyEnemyOnce(world, enemy, input.reducedMotion);
            }
            break;
          }
        }
        if (exploded) break;
      }
    }

    // Check vs The Beast (Level 6 Boss) — honest hitboxes (Vulnerable Core vs Armor vs Hull)
    if (!exploded && world.beastBoss && !world.beastBoss.defeated) {
      const bb = world.beastBoss;
      if (Math.hypot(proj.x - bb.x, proj.y - bb.y) <= 230) {
        const hitInfo = testProjectileVsBeast(proj, bb);
        if (hitInfo) {
          exploded = true;
          bb.activated = true;
          const recoveryMult = bb.state === 'recovery' ? 1.25 : 1.0;
          const baseDmg =
            hitInfo === 'core' ? 56 : hitInfo === 'armor' ? 28 : 40;
          damageBeastBoss(
            world,
            bb,
            baseDmg * recoveryMult * ramDamageMult,
            proj.x,
            proj.y,
            hitInfo === 'core',
            input.reducedMotion,
          );
          bb.vx += Math.sign(proj.vx || 1) * 32;
        }
      }
    }

    // Check vs Closed Boss Gate
    if (!exploded && world.bossGate && world.bossGate.openProgress < 0.88) {
      const gate = world.bossGate;
      const liftY = gate.openProgress * 290;
      if (
        proj.x >= gate.x - 8 &&
        proj.x <= gate.x + gate.width + 8 &&
        proj.y >= gate.groundY - gate.height - liftY &&
        proj.y <= gate.groundY - liftY
      ) {
        exploded = true;
        spawnSparks(world, proj.x, proj.y, THEME.yellow, 6, input.reducedMotion);
      }
    }

    // Check vs terrain & overhangs
    if (!exploded) {
      const sample = sampleTerrain(level, proj.x, proj.y, dynWorld);
      if (sample && proj.y >= sample.groundY) {
        exploded = true;
      }
    }
    if (!exploded) {
      for (const wall of level.walls) {
        if (wall.kind === 'bridge') continue;
        if (
          proj.x >= wall.x &&
          proj.x <= wall.x + wall.width &&
          proj.y >= wall.y &&
          proj.y <= wall.y + wall.height
        ) {
          exploded = true;
          break;
        }
      }
    }

    if (exploded) {
      if (level.isSandbox) {
        gameAudio.playCoinPickup();
      }
      spawnConfettiBurst(
        world,
        proj.x,
        proj.y,
        level.isSandbox ? 16 : 9,
        input.reducedMotion,
      );
      world.projectiles.splice(i, 1);
    }
  }

  // --- 7. Destructible Barriers & Target Core (Campaign 1) ---
  for (const barrier of world.barriers) {
    if (barrier.destroyed) continue;
    if (barrier.hitFlash > 0) {
      barrier.hitFlash = Math.max(0, barrier.hitFlash - dt * 5);
    }

    const barrierObb = makeOBB(
      barrier.x,
      barrier.y - barrier.height * 0.5,
      barrier.width * 0.5,
      barrier.height * 0.5,
      0,
    );

    for (const part of v.parts) {
      const pw = localToWorld(v, part.localX, part.localY);
      const partObb = makeOBB(pw.x, pw.y, part.halfW, part.halfH, v.angle);
      const hit = testOBBvsOBB(partObb, barrierObb);
      if (!hit) continue;

      const rx = pw.x - v.x;
      const ry = pw.y - v.y;
      const pvx = v.vx - v.omega * ry;
      const pvy = v.vy + v.omega * rx;
      const impactSpeed = Math.max(0, -(pvx * hit.nx + pvy * hit.ny));

      const isRam = part.type === 'heavy_ram';
      const isSpike = part.type === 'spike';
      const baseKinetic =
        ((impactSpeed * v.mass) / 14) *
        (isRam ? 2.45 * ramDamageMult : isSpike ? 1.5 * ramDamageMult : 0.42);
      const minChip =
        isRam && impactSpeed > 55
          ? 36 * ramDamageMult
          : isSpike && impactSpeed > 70
            ? 24 * ramDamageMult
            : 0;
      const dmg = Math.max(baseKinetic, minChip);

      if (dmg > 6) {
        barrier.hp -= dmg;
        barrier.hitFlash = 1;
        spawnSparks(
          world,
          hit.contactX,
          hit.contactY,
          isRam || isSpike ? THEME.yellow : THEME.coral,
          isRam ? 10 : 5,
          input.reducedMotion,
        );
        triggerShake(world, isRam ? 7 : 3, 0.16, input.reducedMotion);
        if (world.bumpSfxCooldown <= 0) {
          gameAudio.playMeleePunch();
          world.bumpSfxCooldown = 0.16;
        }
      }

      if (barrier.hp <= 0) {
        barrier.destroyed = true;
        telemetry.barriersSmashed += 1;
        if (barrier.required) {
          telemetry.requiredBarriersDestroyed += 1;
        }
        telemetry.scoreEarnedThisRun += getConfig('scoreBarrierSmash') as number;
        gameAudio.playChiptuneExplosion();
        triggerShake(world, 11, 0.25, input.reducedMotion);
        spawnDebrisBurst(
          world,
          barrier.x,
          barrier.y - barrier.height * 0.5,
          ['#D99B38', '#4A5563', THEME.coral, THEME.yellow],
          16,
          260,
          input.reducedMotion,
        );
        v.vx *= 0.78;
        v.omega = clamp(
          v.omega + clamp((ry * 180 * v.mass) / v.inertia, -1.1, 1.1),
          -5.5,
          5.5,
        );
        break;
      } else {
        v.x += hit.nx * hit.pen * 0.9;
        v.y += hit.ny * hit.pen * 0.9;
        const vn = pvx * hit.nx + pvy * hit.ny;
        if (vn < 0) {
          const rCrossN = rx * hit.ny - ry * hit.nx;
          const denom = 1 / v.mass + (rCrossN * rCrossN) / v.inertia;
          const jn = (-(1 + 0.22) * vn) / denom;
          applyVehicleImpulse(v, rx, ry, hit.nx * jn, hit.ny * jn);
          if (Math.abs(vn) > maxImpactJolt) maxImpactJolt = Math.abs(vn);
        }
      }
    }
  }

  // Target Core (Campaign 1 Level 4)
  if (world.targetCore && !world.targetCore.destroyed) {
    const core = world.targetCore;
    if (core.hitFlash > 0) core.hitFlash = Math.max(0, core.hitFlash - dt * 5);

    const coreObb = makeOBB(
      core.x,
      core.y - core.height * 0.5,
      core.width * 0.45,
      core.height * 0.5,
      0,
    );

    for (const part of v.parts) {
      const pw = localToWorld(v, part.localX, part.localY);
      const partObb = makeOBB(pw.x, pw.y, part.halfW, part.halfH, v.angle);
      const hit = testOBBvsOBB(partObb, coreObb);
      if (!hit) continue;

      const rx = pw.x - v.x;
      const ry = pw.y - v.y;
      const pvx = v.vx - v.omega * ry;
      const pvy = v.vy + v.omega * rx;
      const impactSpeed = Math.max(0, -(pvx * hit.nx + pvy * hit.ny));

      const isRam = part.type === 'heavy_ram';
      const baseDmg =
        ((impactSpeed * v.mass) / 13) *
        (isRam ? 2.5 * ramDamageMult : 0.45);
      const minRamHit = isRam && impactSpeed > 50 ? 45 * ramDamageMult : 0;
      const dmg = Math.max(baseDmg, minRamHit);

      if (dmg > 6) {
        core.hp -= dmg;
        core.hitFlash = 1;
        spawnSparks(
          world,
          hit.contactX,
          hit.contactY,
          THEME.coral,
          isRam ? 12 : 6,
          input.reducedMotion,
        );
        triggerShake(world, isRam ? 8 : 4, 0.18, input.reducedMotion);
        if (world.bumpSfxCooldown <= 0) {
          gameAudio.playMeleePunch();
          world.bumpSfxCooldown = 0.16;
        }
      }

      if (core.hp <= 0) {
        core.destroyed = true;
        telemetry.targetDestroyed = true;
        telemetry.scoreEarnedThisRun += 250;
        gameAudio.playChiptuneExplosion();
        gameAudio.playPowerupChime();
        triggerShake(world, 13, 0.3, input.reducedMotion);
        spawnDebrisBurst(
          world,
          core.x,
          core.y - core.height * 0.5,
          [THEME.teal, THEME.coral, THEME.yellow, THEME.ink],
          20,
          300,
          input.reducedMotion,
        );
        v.vx *= 0.8;
        v.omega = clamp(
          v.omega + clamp((ry * 200 * v.mass) / v.inertia, -1.2, 1.2),
          -5.5,
          5.5,
        );
        break;
      } else {
        v.x += hit.nx * hit.pen * 0.9;
        v.y += hit.ny * hit.pen * 0.9;
        const vn = pvx * hit.nx + pvy * hit.ny;
        if (vn < 0) {
          const rCrossN = rx * hit.ny - ry * hit.nx;
          const denom = 1 / v.mass + (rCrossN * rCrossN) / v.inertia;
          const jn = (-(1 + 0.28) * vn) / denom;
          applyVehicleImpulse(v, rx, ry, hit.nx * jn, hit.ny * jn);
        }
      }
    }
  }

  // --- 7B. EXACT PER-COMPONENT ENEMY CONTRAPTIONS & SCRIPTED TIMING (CAMPAIGN 2) ---
  const enemySpeedScale = input.assistOn ? 0.85 : 1.0;

  for (const enemy of world.enemies) {
    if (enemy.destroyed) continue;
    if (enemy.hitFlash > 0) enemy.hitFlash = Math.max(0, enemy.hitFlash - dt * 4.5);
    if (enemy.hitCooldown > 0) enemy.hitCooldown = Math.max(0, enemy.hitCooldown - dt);
    if (enemy.attackCooldown > 0) enemy.attackCooldown = Math.max(0, enemy.attackCooldown - dt);
    for (const c of enemy.components) {
      if (c.hitFlash > 0) c.hitFlash = Math.max(0, c.hitFlash - dt * 4.5);
    }

    // Gravity
    enemy.vy += gravity * dt;

    // Exact Scripted Drive Commands (Campaign 2) OR Proximity-Activated Wave AI (Level 6)!
    let cmdDir: -1 | 0 | 1 = 0;
    const activeWheels = enemy.components.some(
      (c) => !c.destroyed && c.kind === 'wheel',
    );
    if (enemy.activationRange !== undefined) {
      if (!enemy.activated) {
        if (
          Math.abs(v.x - enemy.x) <= enemy.activationRange &&
          Math.abs(v.y - enemy.y) < 340
        ) {
          enemy.activated = true;
          enemy.telegraphTimer = 0.55;
          enemy.facing = v.x < enemy.x ? -1 : 1;
          gameAudio.playCrispClick();
        }
      } else if ((enemy.telegraphTimer ?? 0) > 0) {
        enemy.telegraphTimer = Math.max(0, (enemy.telegraphTimer ?? 0) - dt);
        enemy.facing = v.x < enemy.x ? -1 : 1;
      } else if (activeWheels) {
        const desiredDir: -1 | 1 = v.x < enemy.x ? -1 : 1;
        const pMin = enemy.patrolMinX ?? -Infinity;
        const pMax = enemy.patrolMaxX ?? Infinity;
        if (desiredDir < 0 && enemy.x > pMin) {
          cmdDir = -1;
        } else if (desiredDir > 0 && enemy.x < pMax) {
          cmdDir = 1;
        }
      }
    } else if (activeWheels && enemy.commands.length > 0) {
      for (const cmd of enemy.commands) {
        if (
          telemetry.elapsedSec >= cmd.startSec &&
          telemetry.elapsedSec <= cmd.endSec
        ) {
          cmdDir = cmd.dir;
          break;
        }
      }
    }

    if (cmdDir !== 0) {
      enemy.facing = cmdDir;
      const targetVx = cmdDir * enemy.moveSpeed * enemySpeedScale;
      enemy.vx = approach(enemy.vx, targetVx, enemy.grounded ? 3.8 : 0.45, dt);
    } else {
      enemy.vx = approach(enemy.vx, 0, enemy.grounded ? 4.2 : 0.35, dt);
    }

    enemy.vx = clamp(enemy.vx, -420, 420);
    enemy.vy = clamp(enemy.vy, -600, 720);
    enemy.x += enemy.vx * dt;
    enemy.y += enemy.vy * dt;

    // Terrain follow using exact lowest bottomOffset
    const halfSpan = Math.max(24, enemy.width * 0.38);
    const sL = sampleTerrain(level, enemy.x - halfSpan, enemy.y);
    const sR = sampleTerrain(level, enemy.x + halfSpan, enemy.y);
    const sC = sampleTerrain(level, enemy.x, enemy.y);
    const activeSample = sC ?? sL ?? sR;
    enemy.grounded = false;

    if (activeSample) {
      const groundY =
        sL && sR ? (sL.groundY + sR.groundY) * 0.5 : activeSample.groundY;
      const bottomY = enemy.y + enemy.bottomOffset;
      if (bottomY >= groundY && bottomY - groundY < 96) {
        enemy.y = groundY - enemy.bottomOffset;
        if (enemy.vy > 0) enemy.vy = 0;
        enemy.grounded = true;
        if (sL && sR) {
          const slopeAng = clamp(
            Math.atan2(sR.groundY - sL.groundY, halfSpan * 2),
            -0.45,
            0.45,
          );
          enemy.angle = approach(enemy.angle, slopeAng, 12, dt);
        } else {
          enemy.angle = approach(enemy.angle, 0, 10, dt);
        }
      }
    }

    if (enemy.wheelRadius > 0) {
      enemy.wheelSpin += (enemy.vx / Math.max(10, enemy.wheelRadius)) * dt;
    }

    // Enemy vs Static Walls (skip overhangs)
    const eHalfW = enemy.width * 0.5;
    const eHalfH = enemy.height * 0.5;
    for (const wall of level.walls) {
      if (wall.kind === 'overhang' || wall.kind === 'bridge') continue;
      const eObb = makeOBB(enemy.x, enemy.y, eHalfW, eHalfH, 0);
      const wObb = makeOBB(
        wall.x + wall.width * 0.5,
        wall.y + wall.height * 0.5,
        wall.width * 0.5,
        wall.height * 0.5,
        0,
      );
      const wh = testOBBvsOBB(eObb, wObb);
      if (wh) {
        enemy.x += wh.nx * wh.pen;
        enemy.y += wh.ny * wh.pen;
        if (Math.abs(wh.nx) > 0.5) {
          enemy.vx *= -0.35;
        }
      }
    }

    // Enemy fell into canyon
    if (enemy.y > level.deathY) {
      destroyEnemyOnce(world, enemy, input.reducedMotion);
      continue;
    }

    // Broad-phase distance guard before per-component OBB collision
    const broadRadius = Math.hypot(eHalfW, eHalfH) + 260;
    if (Math.hypot(v.x - enemy.x, v.y - enemy.y) > broadRadius) continue;

    // --- True Per-Component Player Part <-> Enemy Component OBB Collision ---
    // ZERO invisible extra spikes, ZERO proximity-only damage!
    let bestPlayerHit: {
      comp: SimEnemyComponent;
      part: SimPart;
      dmg: number;
      hit: {nx: number; ny: number; pen: number; contactX: number; contactY: number};
    } | null = null;

    let enemySpikeHitCockpit = false;
    let enemySpikeHitShield = false;

    for (const part of v.parts) {
      const pw = localToWorld(v, part.localX, part.localY);
      const pObb = makeOBB(
        pw.x,
        pw.y,
        part.halfW * 0.96,
        part.halfH * 0.96,
        v.angle,
      );

      for (const comp of enemy.components) {
        if (comp.destroyed) continue;
        const cw = localToWorld(
          {x: enemy.x, y: enemy.y, angle: enemy.angle},
          comp.localX,
          comp.localY,
        );
        const cObb = makeOBB(
          cw.x,
          cw.y,
          comp.halfW * 0.95,
          comp.halfH * 0.95,
          enemy.angle,
        );
        const hit = testOBBvsOBB(pObb, cObb);
        if (!hit) continue;

        // Relative velocity at contact point (normal points from enemy comp -> player part)
        const rx = hit.contactX - v.x;
        const ry = hit.contactY - v.y;
        const pvx = v.vx - v.omega * ry;
        const pvy = v.vy + v.omega * rx;
        const relVx = pvx - enemy.vx;
        const relVy = pvy - enemy.vy;
        const approachSpd = Math.max(0, -(relVx * hit.nx + relVy * hit.ny));

        // Proportional mass separation
        const invTotal = 1 / v.mass + 1 / enemy.mass;
        const shareV = (1 / v.mass) / invTotal;
        const shareE = (1 / enemy.mass) / invTotal;
        v.x += hit.nx * hit.pen * shareV * 0.65;
        v.y += hit.ny * hit.pen * shareV * 0.65;
        enemy.x -= hit.nx * hit.pen * shareE * 0.65;
        enemy.y -= hit.ny * hit.pen * shareE * 0.35;

        const vn = relVx * hit.nx + relVy * hit.ny;
        if (vn < 0) {
          const rCrossN = rx * hit.ny - ry * hit.nx;
          const denom =
            1 / v.mass + 1 / enemy.mass + (rCrossN * rCrossN) / v.inertia;
          const jn = (-(1 + 0.32) * vn) / denom;
          applyVehicleImpulse(v, rx, ry, hit.nx * jn, hit.ny * jn);
          enemy.vx -= (hit.nx * jn) / enemy.mass;
          enemy.vy -= (hit.ny * jn) / (enemy.mass * 1.45);
        }

        // Check if an ACTUAL enemy spike component struck the player's Cockpit (tip-aligned!)
        if (comp.kind === 'spike') {
          const spikeAngle = enemy.angle + (comp.flippedX ? Math.PI : 0);
          const tipX = Math.cos(spikeAngle);
          const tipY = Math.sin(spikeAngle);
          // Vector from enemy spike into player part is (hit.nx, hit.ny)
          const tipAlign = tipX * hit.nx + tipY * hit.ny;
          if (tipAlign > 0.38) {
            if (part.type === 'cockpit') {
              enemySpikeHitCockpit = true;
            } else {
              enemySpikeHitShield = true;
            }
          }
        }

        // Compute directional Player Attack Wedge / Heavy Ram / blunt damage to this specific enemy component
        let partDmg = 0;
        if (part.type === 'spike') {
          const tipAngle = v.angle + (part.rotation * Math.PI) / 180;
          const tipX = Math.cos(tipAngle);
          const tipY = Math.sin(tipAngle);
          const toEnemyX = -hit.nx;
          const toEnemyY = -hit.ny;
          const tipAlign = tipX * toEnemyX + tipY * toEnemyY;

          if (tipAlign > 0.4) {
            const speedBonus = Math.min(55, approachSpd * 0.22);
            partDmg =
              (30 + speedBonus) * (0.75 + 0.65 * tipAlign) * ramDamageMult;
          } else {
            partDmg = approachSpd > 90 ? Math.min(12, approachSpd * 0.045) : 0;
          }
        } else if (part.type === 'heavy_ram') {
          const ramAngle = v.angle + (part.rotation * Math.PI) / 180;
          const ramAlign =
            Math.cos(ramAngle) * -hit.nx + Math.sin(ramAngle) * -hit.ny;
          if (ramAlign > 0.35) {
            partDmg = (28 + approachSpd * 0.22) * ramDamageMult;
          } else {
            partDmg = approachSpd > 80 ? approachSpd * 0.06 : 0;
          }
        } else if (approachSpd > 105) {
          partDmg = Math.min(
            enemy.archetype === 'box' ? 28 : 14,
            (approachSpd - 75) * 0.085,
          );
        }

        // Critical multiplier when striking the enemy's exposed Seat/Core directly
        if (comp.kind === 'seat') {
          partDmg *= 1.85;
        }

        if (partDmg > (bestPlayerHit?.dmg ?? 0)) {
          bestPlayerHit = {comp, part, dmg: partDmg, hit};
        }
      }
    }

    // Apply player -> enemy component hit once per cooldown
    if (bestPlayerHit && bestPlayerHit.dmg >= 6 && enemy.hitCooldown <= 0) {
      const {comp, part, dmg, hit} = bestPlayerHit;
      comp.hp -= dmg;
      comp.hitFlash = 1.0;
      enemy.hitFlash = 1.0;
      enemy.hitCooldown = 0.22;

      const strongHit = part.type === 'spike' || part.type === 'heavy_ram';
      spawnSparks(
        world,
        hit.contactX,
        hit.contactY,
        strongHit ? THEME.yellow : THEME.coral,
        strongHit ? 11 : 5,
        input.reducedMotion,
      );
      triggerShake(
        world,
        strongHit ? 6.5 : 3,
        strongHit ? 0.16 : 0.1,
        input.reducedMotion,
      );
      if (world.bumpSfxCooldown <= 0) {
        gameAudio.playMeleePunch();
        world.bumpSfxCooldown = 0.14;
      }

      // Break individual component if depleted
      if (comp.hp <= 0) {
        comp.hp = 0;
        comp.destroyed = true;
        const cw = localToWorld(
          {x: enemy.x, y: enemy.y, angle: enemy.angle},
          comp.localX,
          comp.localY,
        );
        spawnDebrisBurst(
          world,
          cw.x,
          cw.y,
          comp.kind === 'wood'
            ? ['#D9B166', THEME.warmCream]
            : comp.kind === 'spike'
              ? [THEME.coral, THEME.yellow]
              : ['#495360', THEME.teal],
          6,
          190,
          input.reducedMotion,
        );

        // Destroying the enemy Seat/Core immediately destroys the entire enemy contraption once!
        if (comp.kind === 'seat') {
          destroyEnemyOnce(world, enemy, input.reducedMotion);
          continue;
        }
      }

      // Recompute enemy aggregate HP from remaining components
      let remHp = 0;
      let seatAlive = false;
      for (const c of enemy.components) {
        if (!c.destroyed) {
          remHp += Math.max(0, c.hp);
          if (c.kind === 'seat') seatAlive = true;
        }
      }
      enemy.hp = remHp;

      if (strongHit && !enemy.destroyed) {
        enemy.vx += -hit.nx * (enemy.isBoss ? 80 : 145);
        v.vx += hit.nx * 65;
      }

      if (!seatAlive || enemy.hp <= 0) {
        destroyEnemyOnce(world, enemy, input.reducedMotion);
        continue;
      }
    }

    // Apply enemy spike -> player Cockpit damage ONLY on honest spike-to-cockpit contact!
    if (
      !enemy.destroyed &&
      enemy.attackCooldown <= 0 &&
      enemy.spikeDamage > 0 &&
      enemySpikeHitCockpit
    ) {
      const assistMitigation = input.assistOn ? 0.78 : 1.0;
      const rawDmg = enemy.spikeDamage * assistMitigation;
      const cockpitW = localToWorld(v, v.cockpitLocalX, v.cockpitLocalY);
      v.cockpitHp = Math.max(0, v.cockpitHp - rawDmg);
      v.cockpitHitFlash = 1.0;
      v.eyeWobble = 1.0;
      enemy.attackCooldown = 0.62;
      triggerShake(world, 8, 0.2, input.reducedMotion);
      spawnSparks(
        world,
        cockpitW.x,
        cockpitW.y,
        THEME.coral,
        10,
        input.reducedMotion,
      );
      gameAudio.playShieldBlock();
    } else if (
      !enemy.destroyed &&
      enemy.attackCooldown <= 0 &&
      enemySpikeHitShield
    ) {
      // Honest component shielding: beams/rams/spikes deflected the enemy's spike!
      enemy.attackCooldown = 0.35;
      if (world.bumpSfxCooldown <= 0) {
        gameAudio.playShieldBlock();
        world.bumpSfxCooldown = 0.22;
      }
    }
  }

  // --- 7C. THE BEAST (Level 6 Multi-Phase Boss) & SOLID BOSS GATE ---
  if (world.beastBoss) {
    stepBeastBossAndGate(
      world,
      world.beastBoss,
      dt,
      gravity,
      ramDamageMult,
      input,
    );
  }
  if (world.bossGate && world.bossGate.opened) {
    world.bossGate.openProgress = Math.min(
      1,
      world.bossGate.openProgress + dt / 1.35,
    );
  }
  if (level.beastBoss && !telemetry.routeCrossed && v.x >= level.beastBoss.triggerX) {
    telemetry.routeCrossed = true;
  }

  v.hullGrounded = hullGrounded;
  if (hullGrounded) {
    v.airTime = 0;
  }

  const verticalShock = Math.max(0, prevVy - v.vy) * 2.4;
  if (verticalShock > maxImpactJolt && groundedWheels > 0) {
    maxImpactJolt = verticalShock;
  }
  v.prevVy = v.vy;

  // --- 8. Oscillating Mechanical Sweeper (Campaign 1 Level 4) ---
  if (world.sweeper) {
    const sw = world.sweeper;
    const prevAngle = sw.angle;
    sw.prevHeadX = sw.headX;
    sw.prevHeadY = sw.headY;

    const period = sw.periodSec * (input.assistOn ? 1.25 : 1.0);
    sw.phase += (Math.PI * 2 * dt) / period;
    sw.angle = Math.sin(sw.phase) * sw.maxAngle;
    sw.angularVel = (sw.angle - prevAngle) / Math.max(0.001, dt);
    sw.headX = sw.pivotX + Math.sin(sw.angle) * sw.armLength;
    sw.headY = sw.pivotY + Math.cos(sw.angle) * sw.armLength;

    const nearBottom = Math.max(
      0,
      1 - Math.abs(sw.angle) / (sw.maxAngle * 0.72),
    );
    sw.telegraph = clamp(nearBottom, 0, 1);

    if (sw.telegraph > 0.75 && !world.sweeperWarnPlayed) {
      if (Math.abs(v.x - sw.pivotX) < 520) {
        gameAudio.playCrispClick();
      }
      world.sweeperWarnPlayed = true;
    } else if (sw.telegraph < 0.35) {
      world.sweeperWarnPlayed = false;
    }

    if (sw.hitCooldown > 0) sw.hitCooldown -= dt;

    if (sw.hitCooldown <= 0) {
      const headRadius = 38;
      const headVx = Math.cos(sw.angle) * sw.angularVel * sw.armLength;
      const headVy = -Math.sin(sw.angle) * sw.angularVel * sw.armLength;
      const segDx = sw.headX - sw.prevHeadX;
      const segDy = sw.headY - sw.prevHeadY;
      const segLenSq = segDx * segDx + segDy * segDy;

      let bestHit: {
        part: SimPart;
        pw: {x: number; y: number};
        toi: number;
        distToPrev: number;
        hitHeadX: number;
        hitHeadY: number;
      } | null = null;

      for (const part of v.parts) {
        const pw = localToWorld(v, part.localX, part.localY);
        const rPart = Math.max(part.halfW, part.halfH) * 0.92;
        const rSum = headRadius + rPart;

        const fx0 = sw.prevHeadX - pw.x;
        const fy0 = sw.prevHeadY - pw.y;
        const c = fx0 * fx0 + fy0 * fy0 - rSum * rSum;

        let toi: number | null = null;
        if (c <= 0) {
          toi = 0;
        } else if (segLenSq > 0.0001) {
          const b = 2 * (fx0 * segDx + fy0 * segDy);
          const disc = b * b - 4 * segLenSq * c;
          if (disc >= 0) {
            const tHit = (-b - Math.sqrt(disc)) / (2 * segLenSq);
            if (tHit >= 0 && tHit <= 1) {
              toi = tHit;
            }
          }
        }

        if (toi !== null) {
          const distToPrev = Math.hypot(fx0, fy0) - rPart;
          const isBetter =
            !bestHit ||
            toi < bestHit.toi - 0.001 ||
            (Math.abs(toi - bestHit.toi) <= 0.001 &&
              distToPrev < bestHit.distToPrev);
          if (isBetter) {
            bestHit = {
              part,
              pw,
              toi,
              distToPrev,
              hitHeadX: sw.prevHeadX + segDx * toi,
              hitHeadY: sw.prevHeadY + segDy * toi,
            };
          }
        }
      }

      if (bestHit) {
        const {part, pw, hitHeadX, hitHeadY} = bestHit;
        const dx = pw.x - hitHeadX;
        const dy = pw.y - hitHeadY;
        const dist = Math.hypot(dx, dy) || 1;
        const nx = dx / dist;
        const ny = dy / dist;

        const rx = pw.x - v.x;
        const ry = pw.y - v.y;
        const isShielded = part.type !== 'cockpit';
        const pushScale = isShielded ? 0.82 : 1.0;
        const pushX = (nx * 250 + headVx * 0.65) * v.mass * pushScale;
        const pushY = (ny * 150 + headVy * 0.35 - 110) * v.mass * pushScale;
        applyVehicleImpulse(v, rx, ry, pushX, pushY);

        sw.hitCooldown = 0.85;
        v.eyeWobble = isShielded ? 0.55 : 1.0;
        triggerShake(
          world,
          isShielded ? 6 : 10,
          isShielded ? 0.16 : 0.24,
          input.reducedMotion,
        );
        spawnSparks(
          world,
          pw.x,
          pw.y,
          isShielded ? THEME.yellow : THEME.coral,
          isShielded ? 12 : 14,
          input.reducedMotion,
        );
        gameAudio.playShieldBlock();

        if (part.type === 'cockpit') {
          telemetry.sweeperHitsOnCockpit += 1;
          v.cockpitHp = Math.max(0, v.cockpitHp - 38);
          v.cockpitHitFlash = 1.0;
        }
      }
    }
  }

  // --- 9. Coupled Fragile Energy Cell ---
  if (cargo.active && !cargo.shattered) {
    if (cargo.joltFlash > 0) {
      cargo.joltFlash = Math.max(0, cargo.joltFlash - dt * 3.5);
    }

    const cradleAnchor = localToWorld(
      v,
      cargo.trayLocalX,
      cargo.trayLocalY + ENERGY_CELL_TRAY_OFFSET_Y,
    );
    const cosA = Math.cos(v.angle);
    const sinA = Math.sin(v.angle);

    const normAngle = Math.abs(normalizeAngle(v.angle));
    if (!cargo.detached && normAngle > Math.PI * 0.58) {
      detachCargoFromVehicle(v, cargo, fineCellPx);
    }

    if (!cargo.detached) {
      const dx = cradleAnchor.x - cargo.x;
      const dy = cradleAnchor.y - cargo.y;
      const localOffX = dx * cosA + dy * sinA;
      const localOffY = -dx * sinA + dy * cosA;

      const rWorld = localToWorld(
        {x: 0, y: 0, angle: v.angle},
        cargo.trayLocalX,
        cargo.trayLocalY + ENERGY_CELL_TRAY_OFFSET_Y,
      );
      const anchorVx = v.vx - v.omega * rWorld.y;
      const anchorVy = v.vy + v.omega * rWorld.x;

      cargo.vx += (dx * 280 + (anchorVx - cargo.vx) * 24) * dt;
      cargo.vy += (dy * 280 + (anchorVy - cargo.vy) * 24) * dt;
      cargo.x += cargo.vx * dt;
      cargo.y += cargo.vy * dt;

      const clampedX = clamp(-localOffX, -12, 12);
      const clampedY = clamp(-localOffY, -16, 6);
      const constrained = localToWorld(
        v,
        cargo.trayLocalX + clampedX,
        cargo.trayLocalY + ENERGY_CELL_TRAY_OFFSET_Y + clampedY,
      );
      cargo.x = approach(cargo.x, constrained.x, 32, dt);
      cargo.y = approach(cargo.y, constrained.y, 32, dt);
      cargo.angle = approach(cargo.angle, v.angle + clampedX * 0.012, 18, dt);

      const joltThreshold = 205 * cargoDurabilityScale;
      if (maxImpactJolt > joltThreshold) {
        const dmg =
          ((maxImpactJolt - joltThreshold) * 0.088) / cargoDurabilityScale;
        if (dmg > 1.2) {
          cargo.integrity = Math.max(0, cargo.integrity - dmg);
          cargo.joltFlash = 1;
          v.eyeWobble = 0.85;
          if (world.bumpSfxCooldown <= 0) {
            gameAudio.playErrorBuzz();
            world.bumpSfxCooldown = 0.35;
          }
          spawnSparks(
            world,
            cargo.x,
            cargo.y,
            '#4CE0E0',
            6,
            input.reducedMotion,
          );
        }
      }
    } else {
      cargo.vy += gravity * dt;
      cargo.x += cargo.vx * dt;
      cargo.y += cargo.vy * dt;
      cargo.angle += cargo.omega * dt;
      cargo.omega *= 0.992;

      const sample = sampleTerrain(level, cargo.x, cargo.y);
      if (sample && cargo.y + 20 >= sample.groundY) {
        const impact = Math.abs(cargo.vy);
        cargo.y = sample.groundY - 20;
        cargo.vy *= -0.22;
        cargo.vx *= 0.62;
        cargo.omega *= 0.65;
        if (impact > 110) {
          cargo.integrity = Math.max(0, cargo.integrity - impact * 0.42);
          cargo.joltFlash = 1;
        }
      }
      if (cargo.y > level.deathY) {
        cargo.integrity = 0;
      }
    }

    if (cargo.integrity <= 0) {
      cargo.integrity = 0;
      cargo.shattered = true;
      gameAudio.playChiptuneExplosion();
      spawnDebrisBurst(
        world,
        cargo.x,
        cargo.y,
        ['#4CE0E0', THEME.yellow, THEME.coral],
        14,
        210,
        input.reducedMotion,
      );
      telemetry.zoneHoldTimer = 0;
      telemetry.zoneHoldProgress = 0;
      telemetry.inGoalZone = false;
      telemetry.goalStatusHint = null;
      telemetry.failureReason = cargo.detached
        ? 'Energy Cell tipped out of the Cargo Tray—try a wider, lower wheelbase!'
        : 'Energy Cell cracked on impact—ease off over steep crests and landings!';
      syncTelemetryVitals(world);
      return;
    }
  }

  // --- 10. Collect Golden Gears / Trial Coins ---
  for (const gear of world.gears) {
    gear.spin += 2.2 * dt;
    if (gear.collected) continue;
    const pickupBase = input.assistOn ? 46 : 34;
    for (const part of v.parts) {
      const pw = localToWorld(v, part.localX, part.localY);
      const reach = pickupBase + Math.max(part.halfW, part.halfH) * 0.65;
      if (Math.hypot(pw.x - gear.x, pw.y - gear.y) < reach) {
        gear.collected = true;
        telemetry.gearsCollected += 1;
        telemetry.scoreEarnedThisRun += getConfig('scoreGearPickup') as number;
        gameAudio.playCoinPickup();
        spawnSparks(world, gear.x, gear.y, THEME.yellow, 10, input.reducedMotion);
        break;
      }
    }
  }

  // --- 11. Failure Checks (Skipped on Free Play Peaceful Sandbox!) ---
  if (level.isSandbox) {
    if (v.y > level.deathY) {
      // Gentle automatic recovery back to Testing Runway with blueprint intact
      v.x = level.spawnX;
      v.y = level.spawnGroundY - 90;
      v.vx = 0;
      v.vy = 0;
      v.angle = 0;
      v.omega = 0;
      gameAudio.playConfirmSelect();
    }
  } else {
    if (v.cockpitHp <= 0) {
      v.cockpitHp = 0;
      gameAudio.playChiptuneExplosion();
      telemetry.zoneHoldTimer = 0;
      telemetry.zoneHoldProgress = 0;
      telemetry.inGoalZone = false;
      telemetry.goalStatusHint = null;
      telemetry.failureReason =
        'Cockpit took too much damage—shield it with beams, a Heavy Ram, or Attack Wedges!';
      syncTelemetryVitals(world);
      return;
    }

    if (v.y > level.deathY) {
      const outOfFuel = v.boosterCount > 0 && v.fuel <= 1;
      telemetry.zoneHoldTimer = 0;
      telemetry.zoneHoldProgress = 0;
      telemetry.inGoalZone = false;
      telemetry.goalStatusHint = null;
      telemetry.failureReason = outOfFuel
        ? 'Booster fuel depleted mid-gap—save boost for the launch ramp!'
        : 'Machine tumbled off the course—adjust balance or speed!';
      syncTelemetryVitals(world);
      return;
    }
  }

  const absAngle = Math.abs(normalizeAngle(v.angle));
  const speed = Math.hypot(v.vx, v.vy);
  if (absAngle > Math.PI * 0.62 && speed < 42) {
    v.upsideDownTimer += dt;
  } else {
    v.upsideDownTimer = Math.max(0, v.upsideDownTimer - dt * 2);
  }
  telemetry.upsideDownStuck =
    v.upsideDownTimer >= (getConfig('flipRecoveryDelay') as number);

  // --- 12. Victory Evaluation (Campaign 2 Objectives vs Campaign 1 Goal Pad; None in Sandbox) ---
  const cockpitWorld = localToWorld(v, v.cockpitLocalX, v.cockpitLocalY);

  if (!level.isSandbox) {
    if (level.objectives) {
      const obj = level.objectives;
      const collectDone =
        !obj.collect || telemetry.gearsCollected >= obj.collect;
      const destroyDone =
        !obj.destroy || telemetry.enemiesDestroyed >= obj.destroy;
      const surviveDone =
        !obj.surviveSec || telemetry.elapsedSec >= obj.surviveSec;

      if (collectDone && destroyDone && surviveDone && v.cockpitHp > 0) {
        telemetry.succeeded = true;
        spawnDebrisBurst(
          world,
          cockpitWorld.x,
          cockpitWorld.y - 60,
          [THEME.teal, THEME.coral, THEME.yellow, THEME.sageZone],
          22,
          240,
          input.reducedMotion,
        );
      }
    } else if (goalBounds && level.goalZone) {
      let vehMaxY = -Infinity;
      let vehMinX = Infinity;
      let vehMaxX = -Infinity;
      for (const part of v.parts) {
        const pw = localToWorld(v, part.localX, part.localY);
        const r =
          Math.max(part.halfW, part.halfH) + (part.type === 'wheel' ? 4 : 0);
        if (pw.y + r > vehMaxY) vehMaxY = pw.y + r;
        if (pw.x - r < vehMinX) vehMinX = pw.x - r;
        if (pw.x + r > vehMaxX) vehMaxX = pw.x + r;
      }

      const inZone2D =
        cockpitWorld.x >= goalBounds.xStart &&
        cockpitWorld.x <= goalBounds.xEnd &&
        cockpitWorld.y >= goalBounds.yTop &&
        cockpitWorld.y <= goalBounds.surfaceY + 8 &&
        vehMaxY >= goalBounds.surfaceY - 26 &&
        vehMaxY <= goalBounds.surfaceY + 28 &&
        vehMaxX >= goalBounds.xStart &&
        vehMinX <= goalBounds.xEnd;

      const isUpright = absAngle <= 0.7;
      const isGroundedOnPad =
        groundedOnGoalPad &&
        (v.groundedWheels > 0 || v.hullGrounded) &&
        v.airTime === 0;

      const maxAllowedSpeed =
        level.goalZone.kind === 'delivery' || level.goalZone.kind === 'landing'
          ? 130
          : 360;
      const speedValid = speed < maxAllowedSpeed;

      const cargoSpeed = Math.hypot(cargo.vx, cargo.vy);
      const cargoInBay2D =
        !cargo.active ||
        (!cargo.shattered &&
          cargo.integrity > 0 &&
          cargo.x >= goalBounds.xStart &&
          cargo.x <= goalBounds.xEnd &&
          cargo.y >= goalBounds.yTop &&
          cargo.y <= goalBounds.surfaceY + 10);
      const cargoSettled = !cargo.active || cargoSpeed < 120;

      const gearsDone = telemetry.gearsCollected >= telemetry.totalGears;
      const requiredBarriersDone =
        telemetry.requiredBarriersDestroyed >= telemetry.totalRequiredBarriers;
      const targetDone = telemetry.targetDestroyed;
      const beastDone = !level.beastBoss || telemetry.beastDefeated;

      const allConditionsMet =
        inZone2D &&
        isUpright &&
        isGroundedOnPad &&
        speedValid &&
        cargoInBay2D &&
        cargoSettled &&
        gearsDone &&
        requiredBarriersDone &&
        targetDone &&
        beastDone;

      telemetry.inGoalZone = inZone2D;

      if (!inZone2D) {
        telemetry.goalStatusHint = null;
      } else if (!beastDone) {
        telemetry.goalStatusHint = 'DEFEAT THE BEAST FIRST';
      } else if (!gearsDone) {
        telemetry.goalStatusHint = `COLLECT ALL GEARS (${telemetry.gearsCollected}/${telemetry.totalGears})`;
      } else if (!requiredBarriersDone) {
        telemetry.goalStatusHint = 'SMASH REQUIRED BARRIER FIRST';
      } else if (!targetDone) {
        telemetry.goalStatusHint = 'DESTROY TARGET CORE FIRST';
      } else if (!isUpright) {
        telemetry.goalStatusHint = 'UPRIGHT VEHICLE REQUIRED';
      } else if (!isGroundedOnPad) {
        telemetry.goalStatusHint = 'LAND ON PAD SURFACE';
      } else if (!cargoInBay2D) {
        telemetry.goalStatusHint = 'BRING ENERGY CELL INTO BAY';
      } else if (!speedValid || !cargoSettled) {
        telemetry.goalStatusHint = 'SLOW DOWN TO SETTLE';
      } else {
        telemetry.goalStatusHint = null;
      }

      if (allConditionsMet) {
        const reqHold = Math.max(0.1, level.goalZone.holdSeconds);
        telemetry.zoneHoldTimer = Math.min(reqHold, telemetry.zoneHoldTimer + dt);
        telemetry.zoneHoldProgress = clamp(
          telemetry.zoneHoldTimer / reqHold,
          0,
          1,
        );
        if (telemetry.zoneHoldProgress >= 1) {
          telemetry.succeeded = true;
          if (level.princessPavilion) {
            telemetry.princessRescued = true;
            gameAudio.playPowerupChime();
            spawnConfettiBurst(
              world,
              level.princessPavilion.x,
              level.princessPavilion.groundY - 90,
              32,
              input.reducedMotion,
            );
          }
          spawnDebrisBurst(
            world,
            cockpitWorld.x,
            cockpitWorld.y - 60,
            [THEME.teal, THEME.coral, THEME.yellow, THEME.sageZone],
            22,
            240,
            input.reducedMotion,
          );
        }
      } else {
        telemetry.zoneHoldTimer = 0;
        telemetry.zoneHoldProgress = 0;
      }
    }
  }

  // --- 13. Telemetry, Cockpit Expressions, Dynamic Camera & VFX ---
  syncTelemetryVitals(world);

  v.eyeWobble = Math.max(0, v.eyeWobble - dt * 2.5);
  v.eyeBlinkTimer -= dt;
  if (v.eyeBlinkTimer <= -0.12) {
    v.eyeBlinkTimer = 2.6 + Math.random() * 2.4;
  }

  const canvasW = getConfig('baseCanvasWidth') as number;
  const canvasH = getConfig('baseCanvasHeight') as number;
  const dirBias =
    level.routeDirection === 'left'
      ? -120
      : level.routeDirection === 'bidirectional'
        ? 0
        : 120;
  const lookAheadX = clamp(v.vx * 0.44 + dirBias * 0.4, -280, 280);
  const minCamX = (level.worldMinX ?? -200) - 80;
  const maxCamX = Math.max(minCamX, level.worldWidth - canvasW + 180);
  let desiredFocusX = v.x + lookAheadX;
  let desiredZoom = clamp(
    1 -
      Math.abs(v.vx) / 3600 -
      (level.isSandbox ? clamp((420 - v.y) / 900, 0, 0.24) : 0),
    level.isSandbox ? 0.68 : 0.88,
    1.0,
  );

  // Gracefully zoom out & frame both war machine and The Beast inside the Boss Arena!
  if (world.beastBoss && !world.beastBoss.defeated && v.x >= world.beastBoss.triggerX) {
    const bb = world.beastBoss;
    const midX = (v.x + bb.x) * 0.5;
    desiredFocusX = clamp(midX, v.x - 240, v.x + 340);
    const sep = Math.abs(bb.x - v.x);
    desiredZoom = clamp(0.86 - Math.max(0, sep - 420) / 3800, 0.72, 0.82);
  }

  const targetCamX = clamp(desiredFocusX - canvasW * 0.5, minCamX, maxCamX);
  const minCamY = level.isSandbox ? -680 : -180;
  const targetCamY = clamp(v.y - canvasH * 0.56, minCamY, 440);
  world.cameraX = approach(world.cameraX, targetCamX, 5.2, dt);
  world.cameraY = approach(world.cameraY, targetCamY, 4.4, dt);
  world.cameraZoom = approach(world.cameraZoom, desiredZoom, 2.5, dt);

  updateVfx(world, dt);
}

/**
 * Destroys an enemy contraption STRICTLY ONCE, incrementing enemiesDestroyed by 1
 * (for combat target bots) and bursting into bounded geometric debris.
 */
function destroyEnemyOnce(
  world: PhysicsWorldState,
  enemy: SimEnemy,
  reducedMotion: boolean,
) {
  if (enemy.destroyed) return;
  enemy.destroyed = true;
  enemy.hp = 0;
  for (const c of enemy.components) {
    c.destroyed = true;
    c.hp = 0;
  }

  if (enemy.required || enemy.archetype !== 'box') {
    world.telemetry.enemiesDestroyed += 1;
  }
  world.telemetry.scoreEarnedThisRun += enemy.isBoss ? 500 : 180;

  gameAudio.playChiptuneExplosion();
  if (enemy.isBoss) {
    gameAudio.playPowerupChime();
  }
  triggerShake(
    world,
    enemy.isBoss ? 14 : 9,
    enemy.isBoss ? 0.34 : 0.22,
    reducedMotion,
  );
  spawnDebrisBurst(
    world,
    enemy.x,
    enemy.y,
    enemy.isBoss
      ? [THEME.coral, THEME.yellow, THEME.teal, '#495360']
      : enemy.archetype === 'box'
        ? ['#D9B166', THEME.warmCream, THEME.ink]
        : [THEME.coral, THEME.yellow, '#495360', THEME.cobalt],
    enemy.isBoss ? 26 : 15,
    enemy.isBoss ? 320 : 240,
    reducedMotion,
  );
}

// ============================================================================
// THE BEAST — LEVEL 6 ENORMOUS MULTI-PHASE BOSS SIMULATION & HONEST HITBOXES
// ============================================================================

type BeastHitZoneKind = 'core' | 'armor' | 'jaws' | 'spikes' | 'hull';

interface BeastHitZone {
  kind: BeastHitZoneKind;
  obb: OBB;
}

function getBeastHitZones(bb: SimBeastBoss): BeastHitZone[] {
  const f = bb.facing;
  const jawExtra = bb.jawOpen * 16;
  const coreRadiusBoost = bb.state === 'recovery' || bb.state === 'telegraph' ? 10 : 0;

  const mk = (lx: number, ly: number, hw: number, hh: number): OBB => {
    const wp = localToWorld({x: bb.x, y: bb.y, angle: bb.angle}, lx * f, ly);
    return makeOBB(wp.x, wp.y, hw, hh, bb.angle);
  };

  return [
    // Glowing Exposed Jaw/Chest Vulnerable Core
    {
      kind: 'core',
      obb: mk(92, 24, 34 + coreRadiusBoost, 28 + coreRadiusBoost * 0.5),
    },
    // Glowing Upper Dorsal Reactor Vent Vulnerable Core
    {
      kind: 'core',
      obb: mk(-68, -78, 36 + coreRadiusBoost * 0.6, 26),
    },
    // Articulated Chomping Jaws (front-lower bite zone)
    {
      kind: 'jaws',
      obb: mk(142, 32 + jawExtra * 0.25, 36, 30 + jawExtra * 0.35),
    },
    // Heavy Armored Brow / Front Shield Plate
    {
      kind: 'armor',
      obb: mk(118, -26, 34, 46),
    },
    // Prominent Top Dorsal Triangular Spikes
    {
      kind: 'spikes',
      obb: mk(12, -96, 86, 18),
    },
    // Main Solid Chassis Hull (prevents phasing through or driving past!)
    {
      kind: 'hull',
      obb: mk(-16, 14, 118, 72),
    },
  ];
}

function testProjectileVsBeast(
  proj: SimToyProjectile,
  bb: SimBeastBoss,
): 'core' | 'armor' | 'hull' | null {
  const pObb = makeOBB(proj.x, proj.y, 12, 8, proj.angle);
  const zones = getBeastHitZones(bb);
  // Check Vulnerable Cores first so crisp aimed rockets hit the exposed core!
  for (const z of zones) {
    if (z.kind === 'core' && testOBBvsOBB(pObb, z.obb)) return 'core';
  }
  for (const z of zones) {
    if (z.kind === 'armor' && testOBBvsOBB(pObb, z.obb)) return 'armor';
  }
  for (const z of zones) {
    if (
      (z.kind === 'hull' || z.kind === 'jaws' || z.kind === 'spikes') &&
      testOBBvsOBB(pObb, z.obb)
    ) {
      return 'hull';
    }
  }
  return null;
}

function damageBeastBoss(
  world: PhysicsWorldState,
  bb: SimBeastBoss,
  amount: number,
  hitX: number,
  hitY: number,
  isCoreHit: boolean,
  reducedMotion: boolean,
) {
  if (bb.defeated || amount <= 0) return;
  const prevPhase = bb.phase;
  bb.hp = Math.max(0, bb.hp - amount);
  bb.hitFlash = 1.0;
  if (isCoreHit) bb.coreFlash = 1.0;

  const ratio = bb.hp / Math.max(1, bb.maxHp);
  bb.phase = ratio > 0.666 ? 1 : ratio > 0.333 ? 2 : 3;

  spawnSparks(
    world,
    hitX,
    hitY,
    isCoreHit ? THEME.yellow : THEME.coral,
    isCoreHit ? 14 : 8,
    reducedMotion,
  );
  triggerShake(
    world,
    isCoreHit ? 8.5 : 5,
    isCoreHit ? 0.18 : 0.12,
    reducedMotion,
  );
  if (world.bumpSfxCooldown <= 0) {
    gameAudio.playMeleePunch();
    world.bumpSfxCooldown = 0.14;
  }

  // Phase transition burst feedback
  if (bb.phase > prevPhase && bb.hp > 0) {
    gameAudio.playShieldBlock();
    spawnDebrisBurst(
      world,
      bb.x,
      bb.y - 24,
      [THEME.mineralBlue, THEME.coral, THEME.yellow],
      10,
      240,
      reducedMotion,
    );
  }

  if (bb.hp <= 0) {
    bb.defeated = true;
    bb.state = 'defeated';
    bb.vx = 0;
    bb.vy = 0;
    world.telemetry.beastDefeated = true;
    world.telemetry.scoreEarnedThisRun += 800;

    // Open the solid Boss Gate!
    if (world.bossGate) {
      world.bossGate.opened = true;
    }

    gameAudio.playChiptuneExplosion();
    gameAudio.playPowerupChime();
    triggerShake(world, 15, 0.38, reducedMotion);
    spawnDebrisBurst(
      world,
      bb.x - 45,
      bb.y - 20,
      [THEME.mineralBlue, THEME.coral, THEME.yellow, '#495360'],
      18,
      320,
      reducedMotion,
    );
    spawnDebrisBurst(
      world,
      bb.x + 55,
      bb.y + 10,
      [THEME.coral, THEME.yellow, THEME.teal, THEME.ink],
      18,
      300,
      reducedMotion,
    );
  }
}

function stepBeastBossAndGate(
  world: PhysicsWorldState,
  bb: SimBeastBoss,
  dt: number,
  gravity: number,
  ramDamageMult: number,
  input: StepInput,
) {
  if (bb.defeated) return;
  const v = world.vehicle;

  if (bb.hitFlash > 0) bb.hitFlash = Math.max(0, bb.hitFlash - dt * 4.5);
  if (bb.coreFlash > 0) bb.coreFlash = Math.max(0, bb.coreFlash - dt * 3.8);
  if (bb.hitCooldown > 0) bb.hitCooldown = Math.max(0, bb.hitCooldown - dt);
  if (bb.attackCooldown > 0) bb.attackCooldown = Math.max(0, bb.attackCooldown - dt);

  // Activate when player enters Boss Arena approach
  if (!bb.activated) {
    if (v.x >= bb.triggerX) {
      bb.activated = true;
      bb.state = 'patrol';
      bb.stateTimer = 1.1;
      gameAudio.playShieldBlock();
    }
  }

  const speedScale = input.assistOn ? 0.84 : 1.0;

  if (bb.activated) {
    bb.stateTimer -= dt;
    const toPlayerX = v.x - bb.x;

    if (bb.state === 'patrol') {
      bb.facing = toPlayerX < 0 ? -1 : 1;
      bb.jawOpen = approach(
        bb.jawOpen,
        0.18 + 0.08 * Math.sin(world.telemetry.elapsedSec * 4),
        8,
        dt,
      );
      const idealGap = bb.phase === 1 ? 430 : bb.phase === 2 ? 380 : 340;
      const desiredVx =
        Math.abs(toPlayerX) > idealGap + 50
          ? bb.facing * 125 * speedScale
          : Math.abs(toPlayerX) < idealGap - 90
            ? -bb.facing * 95 * speedScale
            : 0;
      bb.vx = approach(bb.vx, desiredVx, 4.5, dt);

      if (bb.stateTimer <= 0) {
        bb.state = 'telegraph';
        bb.facing = toPlayerX < 0 ? -1 : 1;
        bb.surgeSubStep = 0;
        if (bb.phase === 1) {
          bb.pendingAttack = 'charge';
          bb.stateTimer = 0.92;
        } else if (bb.phase === 2) {
          bb.pendingAttack =
            bb.pendingAttack === 'jaw_slam' ? 'charge' : 'jaw_slam';
          bb.stateTimer = 0.82;
        } else {
          bb.pendingAttack = 'frenzy_surge';
          bb.stateTimer = 0.72;
        }
        gameAudio.playCrispClick();
      }
    } else if (bb.state === 'telegraph') {
      bb.vx = approach(bb.vx, -bb.facing * 32, 6, dt);
      bb.jawOpen = approach(bb.jawOpen, 0.96, 9, dt);
      bb.angle = approach(bb.angle, -bb.facing * 0.07, 7, dt);

      if (!input.reducedMotion && Math.random() < 0.35) {
        pushParticle(world, {
          x: bb.x - bb.facing * 68 + (Math.random() - 0.5) * 28,
          y: bb.y - 90,
          vx: (Math.random() - 0.5) * 45,
          vy: -70 - Math.random() * 55,
          size: 5 + Math.random() * 4,
          color: bb.phase === 3 ? THEME.coral : THEME.yellow,
          ttl: 0.25,
          maxTtl: 0.25,
          kind: 'spark',
        });
      }

      if (bb.stateTimer <= 0) {
        bb.state = bb.pendingAttack;
        if (bb.pendingAttack === 'charge') {
          bb.stateTimer = bb.phase === 1 ? 1.15 : 0.95;
          bb.vx = bb.facing * (bb.phase === 1 ? 360 : 410) * speedScale;
        } else if (bb.pendingAttack === 'jaw_slam') {
          bb.stateTimer = 1.05;
          bb.vx = bb.facing * 335 * speedScale;
          bb.vy = -215;
        } else {
          bb.stateTimer = 0.88;
          bb.surgeSubStep = 0;
          bb.vx = bb.facing * 440 * speedScale;
        }
        gameAudio.playArcadeLaser();
      }
    } else if (bb.state === 'charge') {
      const targetSpd = bb.facing * (bb.phase === 1 ? 360 : 410) * speedScale;
      bb.vx = approach(bb.vx, targetSpd, 4.5, dt);
      bb.jawOpen = 0.25 + 0.55 * Math.abs(Math.sin(world.telemetry.elapsedSec * 13));
      bb.angle = approach(bb.angle, bb.facing * 0.03, 8, dt);

      const hitEdge =
        (bb.facing < 0 && bb.x <= bb.arenaMinX + 40) ||
        (bb.facing > 0 && bb.x >= bb.arenaMaxX - 40);
      if (bb.stateTimer <= 0 || hitEdge) {
        if (bb.phase === 2 && bb.surgeSubStep === 0) {
          // Phase 2 Double Charge!
          bb.surgeSubStep = 1;
          bb.facing = v.x < bb.x ? -1 : 1;
          bb.stateTimer = 0.88;
          bb.vx = bb.facing * 390 * speedScale;
          gameAudio.playCrispClick();
        } else {
          bb.state = 'recovery';
          bb.stateTimer = bb.phase === 1 ? 1.7 : 1.45;
          gameAudio.playJumpLandingThud();
        }
      }
    } else if (bb.state === 'jaw_slam') {
      bb.jawOpen = bb.vy < 40 ? 1.0 : 0.08;
      bb.angle = approach(bb.angle, bb.vy < 0 ? -bb.facing * 0.09 : bb.facing * 0.05, 8, dt);
      if (bb.stateTimer <= 0) {
        bb.state = 'recovery';
        bb.stateTimer = 1.5;
        triggerShake(world, 6, 0.14, input.reducedMotion);
        gameAudio.playJumpLandingThud();
      }
    } else if (bb.state === 'frenzy_surge') {
      const targetSpd = bb.facing * 440 * speedScale;
      bb.vx = approach(bb.vx, targetSpd, 5.5, dt);
      bb.jawOpen = 0.2 + 0.72 * Math.abs(Math.sin(world.telemetry.elapsedSec * 17));
      if (!input.reducedMotion && Math.random() < 0.45) {
        pushParticle(world, {
          x: bb.x - bb.facing * 68,
          y: bb.y - 88,
          vx: -bb.vx * 0.25 + (Math.random() - 0.5) * 60,
          vy: -80 - Math.random() * 60,
          size: 6,
          color: THEME.coral,
          ttl: 0.26,
          maxTtl: 0.26,
          kind: 'flame',
        });
      }
      const hitEdge =
        (bb.facing < 0 && bb.x <= bb.arenaMinX + 40) ||
        (bb.facing > 0 && bb.x >= bb.arenaMaxX - 40);
      if (bb.stateTimer <= 0 || hitEdge) {
        if (bb.surgeSubStep === 0) {
          bb.surgeSubStep = 1;
          bb.facing = v.x < bb.x ? -1 : 1;
          bb.stateTimer = 0.85;
          bb.vx = bb.facing * 435 * speedScale;
          gameAudio.playArcadeLaser();
        } else {
          bb.state = 'recovery';
          bb.stateTimer = 1.6;
          gameAudio.playJumpLandingThud();
        }
      }
    } else if (bb.state === 'recovery') {
      // Overheated cooling recovery window — jaws hang wide open, Vulnerable Core glows brightly!
      bb.vx = approach(bb.vx, 0, 6.5, dt);
      bb.jawOpen = approach(bb.jawOpen, 0.92, 6, dt);
      bb.angle = approach(bb.angle, 0, 8, dt);
      if (!input.reducedMotion && Math.random() < 0.35) {
        pushParticle(world, {
          x: bb.x - bb.facing * 68 + (Math.random() - 0.5) * 26,
          y: bb.y - 90,
          vx: (Math.random() - 0.5) * 35,
          vy: -55 - Math.random() * 40,
          size: 5,
          color: THEME.paperDark,
          ttl: 0.32,
          maxTtl: 0.32,
          kind: 'dust',
        });
      }
      if (bb.stateTimer <= 0) {
        bb.state = 'patrol';
        bb.stateTimer = bb.phase === 1 ? 1.45 : bb.phase === 2 ? 1.05 : 0.82;
      }
    }
  } else {
    bb.vx = approach(bb.vx, 0, 5, dt);
    bb.jawOpen = 0.14 + 0.06 * Math.sin(world.telemetry.elapsedSec * 2.5);
  }

  // Gravity & flat Boss Arena ground/boundary containment
  bb.vy += gravity * dt;
  bb.x += bb.vx * dt;
  bb.y += bb.vy * dt;
  bb.x = clamp(bb.x, bb.arenaMinX, bb.arenaMaxX);
  if (bb.x <= bb.arenaMinX + 2 && bb.vx < 0) bb.vx = 0;
  if (bb.x >= bb.arenaMaxX - 2 && bb.vx > 0) bb.vx = 0;

  const sample = sampleTerrain(world.level, bb.x, bb.y);
  if (sample && bb.y + bb.bottomOffset >= sample.groundY) {
    bb.y = sample.groundY - bb.bottomOffset;
    if (bb.vy > 120) {
      triggerShake(world, 6, 0.12, input.reducedMotion);
    }
    if (bb.vy > 0) bb.vy = 0;
  }

  bb.wheelSpin += (bb.vx / 32) * dt;

  // --- Honest Per-Component Player <-> The Beast OBB Collisions ---
  if (Math.hypot(v.x - bb.x, v.y - bb.y) > 420) return;

  const zones = getBeastHitZones(bb);
  let bestHitToBeast: {
    dmg: number;
    isCore: boolean;
    isArmorBlocked: boolean;
    hit: {nx: number; ny: number; pen: number; contactX: number; contactY: number};
  } | null = null;

  let hazardHitCockpit = false;
  let hazardHitShield = false;
  let hazardContact = {x: v.x, y: v.y};

  for (const part of v.parts) {
    const pw = localToWorld(v, part.localX, part.localY);
    const pObb = makeOBB(
      pw.x,
      pw.y,
      part.halfW * 0.96,
      part.halfH * 0.96,
      v.angle,
    );

    for (const zone of zones) {
      const hit = testOBBvsOBB(pObb, zone.obb);
      if (!hit) continue;

      const rx = hit.contactX - v.x;
      const ry = hit.contactY - v.y;
      const pvx = v.vx - v.omega * ry;
      const pvy = v.vy + v.omega * rx;
      const relVx = pvx - bb.vx;
      const relVy = pvy - bb.vy;
      const approachSpd = Math.max(0, -(relVx * hit.nx + relVy * hit.ny));

      // Solid physical separation (prevents driving through/past The Beast!)
      if (zone.kind === 'hull' || zone.kind === 'armor' || zone.kind === 'jaws') {
        const invTotal = 1 / v.mass + 1 / bb.mass;
        const shareV = (1 / v.mass) / invTotal;
        const shareB = (1 / bb.mass) / invTotal;
        v.x += hit.nx * hit.pen * shareV * 0.85;
        v.y += hit.ny * hit.pen * shareV * 0.75;
        bb.x = clamp(
          bb.x - hit.nx * hit.pen * shareB * 0.65,
          bb.arenaMinX,
          bb.arenaMaxX,
        );

        const vn = relVx * hit.nx + relVy * hit.ny;
        if (vn < 0) {
          const rCrossN = rx * hit.ny - ry * hit.nx;
          const denom =
            1 / v.mass + 1 / bb.mass + (rCrossN * rCrossN) / v.inertia;
          const jn = (-(1 + 0.34) * vn) / denom;
          applyVehicleImpulse(v, rx, ry, hit.nx * jn, hit.ny * jn);
          bb.vx -= (hit.nx * jn) / bb.mass;
        }
      }

      // Honest Beast Jaws / Dorsal Spikes hazard contact
      if (zone.kind === 'jaws' || zone.kind === 'spikes') {
        if (part.type === 'cockpit') {
          hazardHitCockpit = true;
          hazardContact = {x: hit.contactX, y: hit.contactY};
        } else {
          hazardHitShield = true;
          hazardContact = {x: hit.contactX, y: hit.contactY};
        }
      }

      // Honest Player Weapon / Ram / High-Speed Impact Damage to The Beast
      let dmg = 0;
      let isArmorBlocked = false;
      const recoveryMult = bb.state === 'recovery' ? 1.4 : 1.0;

      if (part.type === 'spike') {
        const tipAngle = v.angle + (part.rotation * Math.PI) / 180;
        const tipAlign =
          Math.cos(tipAngle) * -hit.nx + Math.sin(tipAngle) * -hit.ny;
        if (tipAlign > 0.38) {
          dmg = (34 + Math.min(58, approachSpd * 0.24)) * ramDamageMult;
        }
      } else if (part.type === 'heavy_ram') {
        const ramAngle = v.angle + (part.rotation * Math.PI) / 180;
        const ramAlign =
          Math.cos(ramAngle) * -hit.nx + Math.sin(ramAngle) * -hit.ny;
        if (ramAlign > 0.32) {
          dmg = (38 + Math.min(62, approachSpd * 0.25)) * ramDamageMult;
        }
      } else if (approachSpd > 140) {
        dmg = Math.min(24, (approachSpd - 115) * 0.1);
      }

      if (dmg > 0) {
        if (zone.kind === 'core') {
          dmg *= 1.65 * recoveryMult;
        } else if (zone.kind === 'armor') {
          // Heavy front armor plates reduce blunt damage honestly!
          if (part.type === 'heavy_ram' || part.type === 'spike') {
            dmg *= 0.72 * recoveryMult;
          } else {
            dmg *= 0.28;
            isArmorBlocked = true;
          }
        } else {
          dmg *= recoveryMult;
        }

        if (dmg > (bestHitToBeast?.dmg ?? 0)) {
          bestHitToBeast = {
            dmg,
            isCore: zone.kind === 'core',
            isArmorBlocked,
            hit,
          };
        }
      }
    }
  }

  // Apply Player -> Beast damage on per-event hit cooldown
  if (bestHitToBeast && bestHitToBeast.dmg >= 6 && bb.hitCooldown <= 0) {
    bb.hitCooldown = 0.36;
    if (bestHitToBeast.isArmorBlocked) {
      gameAudio.playShieldBlock();
      spawnSparks(
        world,
        bestHitToBeast.hit.contactX,
        bestHitToBeast.hit.contactY,
        '#CBD5E1',
        8,
        input.reducedMotion,
      );
    }
    damageBeastBoss(
      world,
      bb,
      bestHitToBeast.dmg,
      bestHitToBeast.hit.contactX,
      bestHitToBeast.hit.contactY,
      bestHitToBeast.isCore,
      input.reducedMotion,
    );
    if (!bb.defeated) {
      v.vx += bestHitToBeast.hit.nx * 115;
    }
  }

  // Apply Beast Jaws / Spikes -> Player Cockpit damage ONLY on honest direct contact
  if (!bb.defeated && bb.attackCooldown <= 0) {
    const attackingHard =
      bb.state === 'charge' ||
      bb.state === 'jaw_slam' ||
      bb.state === 'frenzy_surge';
    if (hazardHitCockpit) {
      const assistMit = input.assistOn ? 0.76 : 1.0;
      const dmg = (attackingHard ? 26 : 18) * assistMit;
      v.cockpitHp = Math.max(0, v.cockpitHp - dmg);
      v.cockpitHitFlash = 1.0;
      v.eyeWobble = 1.0;
      bb.attackCooldown = 0.78;
      triggerShake(world, 9, 0.22, input.reducedMotion);
      spawnSparks(
        world,
        hazardContact.x,
        hazardContact.y,
        THEME.coral,
        12,
        input.reducedMotion,
      );
      gameAudio.playShieldBlock();
    } else if (hazardHitShield && attackingHard) {
      // Armored shield/ram deflected The Beast's bite — push back + sparks!
      bb.attackCooldown = 0.45;
      spawnSparks(
        world,
        hazardContact.x,
        hazardContact.y,
        THEME.yellow,
        8,
        input.reducedMotion,
      );
      if (world.bumpSfxCooldown <= 0) {
        gameAudio.playShieldBlock();
        world.bumpSfxCooldown = 0.25;
      }
    }
  }
}

function updateVfx(world: PhysicsWorldState, dt: number) {
  const gravity = getConfig('gravity') as number;

  if (world.shakeTimer > 0) {
    world.shakeTimer = Math.max(0, world.shakeTimer - dt);
    if (world.shakeTimer <= 0) world.shakeMagnitude = 0;
  }

  for (let i = world.particles.length - 1; i >= 0; i--) {
    const p = world.particles[i];
    p.ttl -= dt;
    if (p.ttl <= 0) {
      world.particles.splice(i, 1);
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if (p.kind === 'spark' || p.kind === 'confetti') {
      p.vy += gravity * 0.55 * dt;
    }
  }

  for (let i = world.debris.length - 1; i >= 0; i--) {
    const d = world.debris[i];
    d.ttl -= dt;
    if (d.ttl <= 0) {
      world.debris.splice(i, 1);
      continue;
    }
    d.vy += gravity * 0.85 * dt;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    d.angle += d.omega * dt;
    const sample = sampleTerrain(world.level, d.x, d.y);
    if (sample && d.y + d.size * 0.5 >= sample.groundY) {
      d.y = sample.groundY - d.size * 0.5;
      d.vy *= -0.35;
      d.vx *= 0.72;
      d.omega *= 0.75;
    }
  }
}

export function normalizeAngle(a: number): number {
  let r = a % (Math.PI * 2);
  if (r > Math.PI) r -= Math.PI * 2;
  if (r < -Math.PI) r += Math.PI * 2;
  return r;
}
