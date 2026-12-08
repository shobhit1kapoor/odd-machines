import {
  BC_BLOCK_VARIANTS,
  BC_ENGINE_VARIANTS,
  BC_WHEEL_VARIANTS,
  BUILDER_CHALLENGES_LEVELS,
  getBcBlockSpec,
  getBcEngineSpec,
  getBcOtherSpec,
  getBcWheelDiameterCells,
  getBuilderPaletteEntries,
  isBuilderPartType,
} from './builderChallengesData';
import {getConfig, THEME} from './constants';
import {
  BeamVariant,
  BlueprintPart,
  BoosterVariant,
  BuildPartTab,
  CampaignId,
  LevelDefinition,
  PalettePartEntry,
  PartCategory,
  PartSpec,
  PartType,
  PartVariant,
  RotationDeg,
  WheelVariant,
  WorkbenchGridBounds,
} from './gameTypes';

export const PART_ORDER: PartType[] = [
  'cockpit',
  'beam',
  'wheel',
  'cargo_tray',
  'motor',
  'booster',
  'heavy_ram',
  'spike',
  'hover_fan',
  'hopper',
  'elastic_strut',
  'ballast',
  'launcher',
  'bc_block',
  'bc_wheel',
  'bc_engine',
  'bc_booster',
  'bc_hook',
  'bc_steed',
  'bc_guard',
  'bc_hinge',
];

export const BEAM_VARIANTS: readonly BeamVariant[] = [
  'plain',
  'blue_rect',
  'split_rect',
  'checker',
  'green_plank',
  'blue_plank',
  'yellow_plank',
  'coral_plank',
  'triangle',
  'tall_strip',
  'x_brace',
  'coral_tri_badge',
  'blue_sq_badge',
  'diag_green',
  'corner_coral',
  'striped',
  'light_long',
  'heavy_chassis',
] as const;

export const WHEEL_VARIANTS: readonly WheelVariant[] = [
  'rubber',
  'coral_disc',
  'yellow_disc',
  'blue_dot_disc',
  'yellow_gear',
  'coral_rim_disc',
  'spoke',
  'roller',
  'offroad',
] as const;

export const BOOSTER_VARIANTS: readonly BoosterVariant[] = [
  'fan',
  'twin',
  'rocket',
] as const;

export interface PartFootprint {
  w: number;
  h: number;
}

const BEAM_BASE_FOOTPRINTS: Record<BeamVariant, PartFootprint> = {
  x_brace: {w: 1, h: 1},
  corner_coral: {w: 1, h: 1},
  green_plank: {w: 2, h: 1},
  blue_rect: {w: 2, h: 1},
  blue_plank: {w: 4, h: 1},
  tall_strip: {w: 1, h: 4},
  yellow_plank: {w: 6, h: 1},
  coral_plank: {w: 6, h: 1},
  light_long: {w: 8, h: 1},
  checker: {w: 2, h: 2},
  triangle: {w: 2, h: 2},
  diag_green: {w: 2, h: 2},
  blue_sq_badge: {w: 2, h: 2},
  coral_tri_badge: {w: 2, h: 2},
  split_rect: {w: 4, h: 2},
  striped: {w: 4, h: 2},
  heavy_chassis: {w: 4, h: 2},
  plain: {w: 4, h: 4},
};

const WHEEL_BASE_FOOTPRINTS: Record<WheelVariant, PartFootprint> = {
  coral_disc: {w: 2, h: 2},
  yellow_disc: {w: 2, h: 2},
  blue_dot_disc: {w: 2, h: 2},
  yellow_gear: {w: 2, h: 2},
  rubber: {w: 4, h: 4},
  coral_rim_disc: {w: 4, h: 4},
  spoke: {w: 4, h: 4},
  roller: {w: 4, h: 4},
  offroad: {w: 6, h: 6},
};

const ROTATABLE_BEAM_VARIANTS = new Set<string>([
  'green_plank',
  'blue_rect',
  'blue_plank',
  'tall_strip',
  'yellow_plank',
  'coral_plank',
  'light_long',
  'heavy_chassis',
  'split_rect',
  'striped',
  'triangle',
  'coral_tri_badge',
  'diag_green',
  'corner_coral',
]);

export const SANDBOX_EXPAND_STEP = 16;
export const SANDBOX_EDGE_MARGIN = 6;

export function getLevelGridSize(level: Pick<LevelDefinition, 'gridCols' | 'gridRows'>): {
  cols: number;
  rows: number;
} {
  return {
    cols: level.gridCols ?? (getConfig('gridCols') as number),
    rows: level.gridRows ?? (getConfig('gridRows') as number),
  };
}

export function getInitialGridBounds(
  level: Pick<LevelDefinition, 'gridCols' | 'gridRows'>,
): WorkbenchGridBounds {
  const {cols, rows} = getLevelGridSize(level);
  return {minCol: 0, maxCol: cols, minRow: 0, maxRow: rows};
}

/**
 * Dynamically expands Free Play workbench bounds in clean increments so placed/dragged parts
 * always retain breathing room on every edge, supporting negative and positive coordinates.
 */
export function expandBoundsForParts(
  current: WorkbenchGridBounds,
  parts: Pick<
    BlueprintPart,
    'col' | 'row' | 'type' | 'variant' | 'rotation' | 'w' | 'h'
  >[],
  extraRect?: {col: number; row: number; w: number; h: number} | null,
  margin = SANDBOX_EDGE_MARGIN,
  step = SANDBOX_EXPAND_STEP,
): WorkbenchGridBounds {
  let {minCol, maxCol, minRow, maxRow} = current;

  const includeRect = (col: number, row: number, w: number, h: number) => {
    if (col - margin < minCol) {
      minCol -= Math.ceil((minCol - (col - margin)) / step) * step;
    }
    if (col + w + margin > maxCol) {
      maxCol += Math.ceil((col + w + margin - maxCol) / step) * step;
    }
    if (row - margin < minRow) {
      minRow -= Math.ceil((minRow - (row - margin)) / step) * step;
    }
    if (row + h + margin > maxRow) {
      maxRow += Math.ceil((row + h + margin - maxRow) / step) * step;
    }
  };

  for (const p of parts) {
    const fp = getBlueprintPartFootprint(p);
    includeRect(p.col, p.row, fp.w, fp.h);
  }
  if (extraRect) {
    includeRect(extraRect.col, extraRect.row, extraRect.w, extraRect.h);
  }

  if (
    minCol === current.minCol &&
    maxCol === current.maxCol &&
    minRow === current.minRow &&
    maxRow === current.maxRow
  ) {
    return current;
  }
  return {minCol, maxCol, minRow, maxRow};
}

export function getDefaultVariant(type: PartType): PartVariant | undefined {
  switch (type) {
    case 'beam':
      return 'plain';
    case 'wheel':
      return 'rubber';
    case 'booster':
      return 'rocket';
    case 'bc_block':
      return 'bc_green_block';
    case 'bc_wheel':
      return 'bc_wheel_black';
    case 'bc_engine':
      return 'bc_engine_small';
    default:
      return undefined;
  }
}

export function isValidVariantForType(
  type: PartType,
  variant: unknown,
): variant is PartVariant {
  if (typeof variant !== 'string') return false;
  if (type === 'beam') {
    return (BEAM_VARIANTS as readonly string[]).includes(variant);
  }
  if (type === 'wheel') {
    return (WHEEL_VARIANTS as readonly string[]).includes(variant);
  }
  if (type === 'booster') {
    return (BOOSTER_VARIANTS as readonly string[]).includes(variant);
  }
  if (type === 'bc_block') {
    return (BC_BLOCK_VARIANTS as readonly string[]).includes(variant);
  }
  if (type === 'bc_wheel') {
    return (BC_WHEEL_VARIANTS as readonly string[]).includes(variant);
  }
  if (type === 'bc_engine') {
    return (BC_ENGINE_VARIANTS as readonly string[]).includes(variant);
  }
  return false;
}

export function resolvePartVariant(
  type: PartType,
  variant?: PartVariant,
): PartVariant | undefined {
  if (variant && isValidVariantForType(type, variant)) {
    return variant;
  }
  return getDefaultVariant(type);
}

export function isPartRotatable(
  type: PartType,
  variant?: PartVariant,
): boolean {
  if (
    type === 'booster' ||
    type === 'heavy_ram' ||
    type === 'spike' ||
    type === 'launcher' ||
    type === 'bc_booster' ||
    type === 'bc_hook' ||
    type === 'bc_steed' ||
    type === 'bc_guard'
  ) {
    return true;
  }
  if (type === 'bc_block') {
    return getBcBlockSpec(variant).rotatable;
  }
  if (type === 'beam') {
    const resolved = resolvePartVariant('beam', variant);
    if (resolved && ROTATABLE_BEAM_VARIANTS.has(resolved)) {
      return true;
    }
  }
  return false;
}

export function isSandboxOnlyPart(
  type: PartType,
  variant?: PartVariant,
): boolean {
  if (
    type === 'hover_fan' ||
    type === 'hopper' ||
    type === 'elastic_strut' ||
    type === 'ballast' ||
    type === 'launcher' ||
    isBuilderPartType(type)
  ) {
    return true;
  }
  if (type === 'wheel' && variant === 'offroad') return true;
  if (type === 'beam' && (variant === 'light_long' || variant === 'heavy_chassis')) {
    return true;
  }
  return false;
}

/**
 * Unrotated base footprint (in fine-grid cells) for any part type + variant.
 */
export function getBasePartFootprint(
  type: PartType,
  variant?: PartVariant,
): PartFootprint {
  if (type === 'bc_block') {
    const spec = getBcBlockSpec(variant);
    return {w: spec.w, h: spec.h};
  }
  if (type === 'bc_wheel') {
    const d = getBcWheelDiameterCells(variant);
    return {w: d, h: d};
  }
  if (type === 'bc_engine') {
    const spec = getBcEngineSpec(variant);
    return {w: spec.w, h: spec.h};
  }
  if (
    type === 'bc_booster' ||
    type === 'bc_hook' ||
    type === 'bc_steed' ||
    type === 'bc_guard' ||
    type === 'bc_hinge'
  ) {
    const spec = getBcOtherSpec(type)!;
    return {w: spec.w, h: spec.h};
  }
  if (type === 'beam') {
    const v = resolvePartVariant('beam', variant) as BeamVariant;
    return BEAM_BASE_FOOTPRINTS[v] ?? {w: 4, h: 4};
  }
  if (type === 'wheel') {
    const v = resolvePartVariant('wheel', variant) as WheelVariant;
    return WHEEL_BASE_FOOTPRINTS[v] ?? {w: 4, h: 4};
  }
  if (type === 'motor') return {w: 2, h: 2};
  if (type === 'booster') return {w: 4, h: 2};
  if (type === 'hover_fan') return {w: 4, h: 2};
  if (type === 'hopper') return {w: 2, h: 3};
  if (type === 'launcher') return {w: 4, h: 2};
  if (type === 'elastic_strut') return {w: 2, h: 2};
  if (type === 'ballast') return {w: 2, h: 2};
  if (type === 'spike') return {w: 2, h: 2};
  // cockpit, cargo_tray, heavy_ram
  return {w: 4, h: 4};
}

/**
 * Effective placed footprint (in fine-grid cells), accounting for 90°/270° rotation
 * and optional explicit legacy v1->v2 migrated (w, h) overrides.
 */
export function getPartFootprint(
  type: PartType,
  variant?: PartVariant,
  rotation: RotationDeg = 0,
  explicitW?: number,
  explicitH?: number,
): PartFootprint {
  if (
    typeof explicitW === 'number' &&
    typeof explicitH === 'number' &&
    explicitW >= 1 &&
    explicitH >= 1
  ) {
    return {w: Math.round(explicitW), h: Math.round(explicitH)};
  }
  const base = getBasePartFootprint(type, variant);
  if (rotation === 90 || rotation === 270) {
    return {w: base.h, h: base.w};
  }
  return {w: base.w, h: base.h};
}

export function getBlueprintPartFootprint(
  part: Pick<BlueprintPart, 'type' | 'variant' | 'rotation' | 'w' | 'h'>,
): PartFootprint {
  return getPartFootprint(
    part.type,
    part.variant,
    part.rotation,
    part.w,
    part.h,
  );
}

export const PALETTE_ENTRIES: PalettePartEntry[] = [
  // BLOCKS tab — Core, course-specific functional blocks, Sandbox blocks & 18 frame skins
  {
    key: 'cockpit',
    type: 'cockpit',
    name: 'Cockpit',
    shortName: 'Cockpit',
    caption: '4×4 Control core (required)',
  },
  {
    key: 'spike',
    type: 'spike',
    name: 'Attack Wedge',
    shortName: 'Spike',
    caption: '2×2 Directional impact wedge (R)',
  },
  {
    key: 'cargo_tray',
    type: 'cargo_tray',
    name: 'Cargo Tray',
    shortName: 'Cargo Tray',
    caption: '4×4 Cradle — auto-loads Energy Cell',
  },
  {
    key: 'heavy_ram',
    type: 'heavy_ram',
    name: 'Heavy Ram',
    shortName: 'Heavy Ram',
    caption: '4×4 Smashes barriers & bots (R)',
  },
  {
    key: 'elastic_strut',
    type: 'elastic_strut',
    name: 'Elastic Strut',
    shortName: 'Strut 2×2',
    caption: '2×2 Softens nearby wheel suspension',
    sandboxOnly: true,
  },
  {
    key: 'ballast',
    type: 'ballast',
    name: 'Ballast Weight',
    shortName: 'Ballast 2×2',
    caption: '2×2 Heavy 3.5× counterweight for balance',
    sandboxOnly: true,
  },
  {
    key: 'beam:light_long',
    type: 'beam',
    variant: 'light_long',
    name: 'Long Light Spar',
    shortName: 'Spar 8×1',
    caption: '8×1 Ultralight wide frame spar (R)',
    sandboxOnly: true,
  },
  {
    key: 'beam:heavy_chassis',
    type: 'beam',
    variant: 'heavy_chassis',
    name: 'Heavy Plate',
    shortName: 'Heavy 4×2',
    caption: '4×2 Dense 2.2× chassis block (R)',
    sandboxOnly: true,
  },
  {
    key: 'beam:plain',
    type: 'beam',
    variant: 'plain',
    name: 'Green Square',
    shortName: 'Green 4×4',
    caption: '4×4 Solid block',
  },
  {
    key: 'beam:split_rect',
    type: 'beam',
    variant: 'split_rect',
    name: 'Blue & Coral Split',
    shortName: 'Split 4×2',
    caption: '4×2 Medium panel (R)',
  },
  {
    key: 'beam:striped',
    type: 'beam',
    variant: 'striped',
    name: 'Green & Yellow Stripes',
    shortName: 'Stripes 4×2',
    caption: '4×2 Medium panel (R)',
  },
  {
    key: 'beam:yellow_plank',
    type: 'beam',
    variant: 'yellow_plank',
    name: 'Yellow Long Plank',
    shortName: 'Yellow 6×1',
    caption: '6×1 Long beam (R)',
  },
  {
    key: 'beam:coral_plank',
    type: 'beam',
    variant: 'coral_plank',
    name: 'Coral Long Plank',
    shortName: 'Coral 6×1',
    caption: '6×1 Long beam (R)',
  },
  {
    key: 'beam:blue_plank',
    type: 'beam',
    variant: 'blue_plank',
    name: 'Blue Plank',
    shortName: 'Blue 4×1',
    caption: '4×1 Beam (R)',
  },
  {
    key: 'beam:tall_strip',
    type: 'beam',
    variant: 'tall_strip',
    name: 'Tall Blue Strip',
    shortName: 'Strip 1×4',
    caption: '1×4 Vertical beam (R)',
  },
  {
    key: 'beam:green_plank',
    type: 'beam',
    variant: 'green_plank',
    name: 'Green Short Plank',
    shortName: 'Short 2×1',
    caption: '2×1 Short block (R)',
  },
  {
    key: 'beam:blue_rect',
    type: 'beam',
    variant: 'blue_rect',
    name: 'Blue Rectangle',
    shortName: 'Blue 2×1',
    caption: '2×1 Short block (R)',
  },
  {
    key: 'beam:checker',
    type: 'beam',
    variant: 'checker',
    name: 'Checker Square',
    shortName: 'Check 2×2',
    caption: '2×2 Square block',
  },
  {
    key: 'beam:blue_sq_badge',
    type: 'beam',
    variant: 'blue_sq_badge',
    name: 'Blue Porthole Square',
    shortName: 'Port 2×2',
    caption: '2×2 Square block',
  },
  {
    key: 'beam:triangle',
    type: 'beam',
    variant: 'triangle',
    name: 'Yellow Triangle',
    shortName: 'Tri 2×2',
    caption: '2×2 Wedge (R)',
  },
  {
    key: 'beam:coral_tri_badge',
    type: 'beam',
    variant: 'coral_tri_badge',
    name: 'Coral Cheer Triangle',
    shortName: 'Cheer 2×2',
    caption: '2×2 Wedge (R)',
  },
  {
    key: 'beam:diag_green',
    type: 'beam',
    variant: 'diag_green',
    name: 'Black & Green Triangle',
    shortName: 'Edge 2×2',
    caption: '2×2 Wedge (R)',
  },
  {
    key: 'beam:x_brace',
    type: 'beam',
    variant: 'x_brace',
    name: 'Tiny X Brace',
    shortName: 'Brace 1×1',
    caption: '1×1 Mini strut',
  },
  {
    key: 'beam:corner_coral',
    type: 'beam',
    variant: 'corner_coral',
    name: 'Coral & Black Corner',
    shortName: 'Corner 1×1',
    caption: '1×1 Mini block (R)',
  },

  // WHEELS tab — 1 Offroad (6×6 sandbox), 4 large (4×4), 4 small (2×2)
  {
    key: 'wheel:offroad',
    type: 'wheel',
    variant: 'offroad',
    name: 'Offroad Wheel',
    shortName: 'Offroad 6×6',
    caption: '6×6 Monster tire — tall clearance & climb torque',
    sandboxOnly: true,
  },
  {
    key: 'wheel:rubber',
    type: 'wheel',
    variant: 'rubber',
    name: 'Black Tire',
    shortName: 'Tire 4×4',
    caption: '4×4 Large drive wheel',
  },
  {
    key: 'wheel:coral_rim_disc',
    type: 'wheel',
    variant: 'coral_rim_disc',
    name: 'Coral & Yellow Rim',
    shortName: 'Rim 4×4',
    caption: '4×4 Large drive wheel',
  },
  {
    key: 'wheel:spoke',
    type: 'wheel',
    variant: 'spoke',
    name: 'Green Spoke Wheel',
    shortName: 'Spoke 4×4',
    caption: '4×4 Large drive wheel',
  },
  {
    key: 'wheel:roller',
    type: 'wheel',
    variant: 'roller',
    name: 'Green Gear Hub',
    shortName: 'Gear 4×4',
    caption: '4×4 Large drive wheel',
  },
  {
    key: 'wheel:coral_disc',
    type: 'wheel',
    variant: 'coral_disc',
    name: 'Coral Disc',
    shortName: 'Coral 2×2',
    caption: '2×2 Compact wheel',
  },
  {
    key: 'wheel:yellow_disc',
    type: 'wheel',
    variant: 'yellow_disc',
    name: 'Yellow Disc',
    shortName: 'Yellow 2×2',
    caption: '2×2 Compact wheel',
  },
  {
    key: 'wheel:blue_dot_disc',
    type: 'wheel',
    variant: 'blue_dot_disc',
    name: 'Blue Dotted Disc',
    shortName: 'Dot 2×2',
    caption: '2×2 Compact wheel',
  },
  {
    key: 'wheel:yellow_gear',
    type: 'wheel',
    variant: 'yellow_gear',
    name: 'Tiny Yellow Gear',
    shortName: 'Cog 2×2',
    caption: '2×2 Compact wheel',
  },

  // ENGINES tab — Functional Drive Motor + 3 Directional Boosters + 3 Sandbox Engines
  {
    key: 'motor',
    type: 'motor',
    name: 'Motor',
    shortName: 'Motor 2×2',
    caption: '2×2 Powers wheel axles (+35% torque & climb)',
    engineSubgroup: 'motor',
  },
  {
    key: 'booster:rocket',
    type: 'booster',
    variant: 'rocket',
    name: 'Rocket Booster',
    shortName: 'Rocket 4×2',
    caption: '4×2 Fires directional thrust (Space/Up, R)',
    engineSubgroup: 'booster',
  },
  {
    key: 'booster:fan',
    type: 'booster',
    variant: 'fan',
    name: 'Fan Turbine',
    shortName: 'Fan 4×2',
    caption: '4×2 Fires directional thrust (Space/Up, R)',
    engineSubgroup: 'booster',
  },
  {
    key: 'booster:twin',
    type: 'booster',
    variant: 'twin',
    name: 'Twin Exhaust',
    shortName: 'Twin 4×2',
    caption: '4×2 Fires directional thrust (Space/Up, R)',
    engineSubgroup: 'booster',
  },
  {
    key: 'hover_fan',
    type: 'hover_fan',
    name: 'Hover Fan',
    shortName: 'Hover 4×2',
    caption: '4×2 Steady vertical lift & pitch stability (Space/Up)',
    sandboxOnly: true,
    engineSubgroup: 'sandbox',
  },
  {
    key: 'hopper',
    type: 'hopper',
    name: 'Spring Hopper',
    shortName: 'Hopper 2×3',
    caption: '2×3 Pneumatic jump piston (press H / Hop)',
    sandboxOnly: true,
    engineSubgroup: 'sandbox',
  },
  {
    key: 'launcher',
    type: 'launcher',
    name: 'Toy Rocket Launcher',
    shortName: 'Toy Tube 4×2',
    caption: '4×2 Fires confetti toy rockets (press F / Fire, R)',
    sandboxOnly: true,
    engineSubgroup: 'sandbox',
  },
  // Complete 40-part Builder Challenges craft library (used in Builder Challenges & Free Play!)
  ...getBuilderPaletteEntries(),
];

export function getPaletteEntry(
  type: PartType,
  variant?: PartVariant,
): PalettePartEntry {
  const resolved = resolvePartVariant(type, variant);
  return (
    PALETTE_ENTRIES.find((e) => e.type === type && e.variant === resolved) ??
    PALETTE_ENTRIES.find((e) => e.type === type) ??
    PALETTE_ENTRIES[0]
  );
}

export const PART_CATEGORIES: {
  id: PartCategory;
  label: string;
  parts: PartType[];
}[] = [
  {
    id: 'structure',
    label: 'Structure',
    parts: ['cockpit', 'beam', 'elastic_strut', 'ballast'],
  },
  {
    id: 'motion',
    label: 'Motion',
    parts: ['wheel', 'motor', 'booster', 'hover_fan', 'hopper', 'launcher'],
  },
  {id: 'cargo', label: 'Cargo', parts: ['cargo_tray']},
  {id: 'impact', label: 'Impact', parts: ['heavy_ram', 'spike']},
];

export const BUILD_PART_TABS: {
  id: BuildPartTab;
  label: string;
  parts: PartType[];
}[] = [
  {
    id: 'blocks',
    label: 'BLOCKS',
    parts: [
      'cockpit',
      'spike',
      'cargo_tray',
      'heavy_ram',
      'elastic_strut',
      'ballast',
      'beam',
      'bc_block',
    ],
  },
  {
    id: 'wheels',
    label: 'WHEELS',
    parts: ['wheel', 'bc_wheel'],
  },
  {
    id: 'engines',
    label: 'ENGINES',
    parts: ['motor', 'bc_engine', 'booster', 'hover_fan', 'hopper', 'launcher'],
  },
  {
    id: 'other',
    label: 'OTHER',
    parts: ['bc_booster', 'bc_hook', 'bc_steed', 'bc_guard', 'bc_hinge'],
  },
];

export const PART_SPECS: Record<PartType, PartSpec> = {
  cockpit: {
    type: 'cockpit',
    category: 'structure',
    name: 'Cockpit',
    shortName: 'Cockpit',
    assetKey: 'part_cockpit',
    mass: 2.6,
    rotatable: false,
    description: 'Required control core. Anchors all connected parts.',
    color: THEME.teal,
  },
  beam: {
    type: 'beam',
    category: 'structure',
    name: 'Frame Beam',
    shortName: 'Beam',
    assetKey: 'part_frame_beam',
    mass: 0.9,
    rotatable: true,
    description: 'Structural block or plank for wheelbases and armor.',
    color: '#4B8E9B',
  },
  wheel: {
    type: 'wheel',
    category: 'motion',
    name: 'Powered Wheel',
    shortName: 'Wheel',
    assetKey: 'part_powered_wheel',
    mass: 1.8,
    rotatable: false,
    description: 'Motorized drive wheel with spring suspension & axle mount.',
    color: THEME.ink,
  },
  cargo_tray: {
    type: 'cargo_tray',
    category: 'cargo',
    name: 'Cargo Tray',
    shortName: 'Tray',
    assetKey: 'part_cargo_tray',
    mass: 1.2,
    rotatable: false,
    description: 'Cushioned U-cradle that auto-loads the fragile Energy Cell.',
    color: THEME.coral,
  },
  motor: {
    type: 'motor',
    category: 'motion',
    name: 'Motor',
    shortName: 'Motor',
    assetKey: 'part_directional_booster',
    mass: 1.35,
    rotatable: false,
    description: 'Drive gear motor that boosts wheel torque, acceleration, and climb power.',
    color: THEME.teal,
  },
  booster: {
    type: 'booster',
    category: 'motion',
    name: 'Directional Booster',
    shortName: 'Booster',
    assetKey: 'part_directional_booster',
    mass: 1.5,
    rotatable: true,
    description: 'Rotatable thruster (R). Applies thrust + torque along arrow.',
    color: THEME.yellow,
  },
  heavy_ram: {
    type: 'heavy_ram',
    category: 'impact',
    name: 'Heavy Ram',
    shortName: 'Ram',
    assetKey: 'part_heavy_ram',
    mass: 3.4,
    rotatable: true,
    description: 'Dense front wedge for smashing barriers & fortified cores.',
    color: '#343D48',
  },
  spike: {
    type: 'spike',
    category: 'impact',
    name: 'Attack Wedge',
    shortName: 'Spike',
    assetKey: 'part_heavy_ram',
    mass: 1.35,
    rotatable: true,
    description: '2×2 rotatable directional wedge. Tip-facing strikes deal heavy bot damage.',
    color: THEME.coral,
  },
  hover_fan: {
    type: 'hover_fan',
    category: 'motion',
    name: 'Hover Fan',
    shortName: 'Hover',
    assetKey: 'part_directional_booster',
    mass: 1.25,
    rotatable: false,
    description: 'Downward lift turbine for smooth hovering & flyers (Space/Up).',
    color: THEME.cobalt,
    sandboxOnly: true,
  },
  hopper: {
    type: 'hopper',
    category: 'motion',
    name: 'Spring Hopper',
    shortName: 'Hopper',
    assetKey: 'part_frame_beam',
    mass: 1.3,
    rotatable: false,
    description: 'Pneumatic jump leg. Press H (or Hop) to leap upward.',
    color: THEME.coral,
    sandboxOnly: true,
  },
  elastic_strut: {
    type: 'elastic_strut',
    category: 'structure',
    name: 'Elastic Strut',
    shortName: 'Strut',
    assetKey: 'part_frame_beam',
    mass: 0.75,
    rotatable: false,
    description: 'Bouncy spring block that softens nearby wheel suspension.',
    color: THEME.sage,
    sandboxOnly: true,
  },
  ballast: {
    type: 'ballast',
    category: 'structure',
    name: 'Ballast Weight',
    shortName: 'Ballast',
    assetKey: 'part_frame_beam',
    mass: 3.2,
    rotatable: false,
    description: 'Dense brass-charcoal counterweight (3.5× beam density) for tuning CoM.',
    color: '#3A414A',
    sandboxOnly: true,
  },
  launcher: {
    type: 'launcher',
    category: 'motion',
    name: 'Toy Rocket Launcher',
    shortName: 'Toy Tube',
    assetKey: 'part_directional_booster',
    mass: 1.3,
    rotatable: true,
    description: 'Striped toy tube firing confetti rockets (F / Fire) at sandbox target stacks.',
    color: THEME.coral,
    sandboxOnly: true,
  },
  bc_block: {
    type: 'bc_block',
    category: 'structure',
    name: 'Craft Chassis Block',
    shortName: 'Block',
    assetKey: 'part_frame_beam',
    mass: 1.1,
    rotatable: true,
    description: 'Occupancy-masked geometric craft chassis block.',
    color: THEME.teal,
  },
  bc_wheel: {
    type: 'bc_wheel',
    category: 'motion',
    name: 'Craft Wheel',
    shortName: 'Wheel',
    assetKey: 'part_powered_wheel',
    mass: 1.4,
    rotatable: false,
    description: 'True-diameter circular wheel with spring suspension.',
    color: THEME.ink,
  },
  bc_engine: {
    type: 'bc_engine',
    category: 'motion',
    name: 'Drive Engine',
    shortName: 'Engine',
    assetKey: 'part_directional_booster',
    mass: 1.8,
    rotatable: false,
    description: 'Additive wheel drive motor (+15 Small Motor, +30 Big Twin Engine).',
    color: THEME.cobalt,
  },
  bc_booster: {
    type: 'bc_booster',
    category: 'motion',
    name: 'Rocket Booster',
    shortName: 'Rocket',
    assetKey: 'part_directional_booster',
    mass: 1.65,
    rotatable: true,
    description: 'Directional rocket thruster activated with Up/W or Boost.',
    color: THEME.coral,
  },
  bc_hook: {
    type: 'bc_hook',
    category: 'impact',
    name: 'Tow Hook',
    shortName: 'Hook',
    assetKey: 'part_heavy_ram',
    mass: 1.1,
    rotatable: true,
    description: 'Mechanical clasp that latches onto the slingshot pouch.',
    color: THEME.ink,
  },
  bc_steed: {
    type: 'bc_steed',
    category: 'structure',
    name: 'Timber Steed',
    shortName: 'Steed',
    assetKey: 'part_frame_beam',
    mass: 2.1,
    rotatable: true,
    description: 'Painted wooden rocking-horse structural figure block.',
    color: '#D9B166',
  },
  bc_guard: {
    type: 'bc_guard',
    category: 'impact',
    name: 'Shield Guard',
    shortName: 'Guard',
    assetKey: 'part_heavy_ram',
    mass: 1.5,
    rotatable: true,
    description: 'Painted wooden visor & lance crest block.',
    color: THEME.cobalt,
  },
  bc_hinge: {
    type: 'bc_hinge',
    category: 'structure',
    name: 'Pivot Hinge',
    shortName: 'Hinge',
    assetKey: 'part_frame_beam',
    mass: 1.0,
    rotatable: false,
    description: 'Real articulated revolute pivot connecting two swinging sub-bodies!',
    color: THEME.yellow,
  },
};

export interface CampaignInfo {
  id: CampaignId;
  label: string;
  shortLabel: string;
  subtitle: string;
}

export const CAMPAIGNS: CampaignInfo[] = [
  {
    id: 'odd_machines',
    label: 'Odd Machines',
    shortLabel: 'Classic',
    subtitle: '6 Classic Courses',
  },
  {
    id: 'contraption_trials_w1',
    label: 'Contraption Trials · World 1',
    shortLabel: 'Trials · W1',
    subtitle: '8 Combat & Trial Courses',
  },
  {
    id: 'builder',
    label: 'Builder Challenges',
    shortLabel: 'Challenges',
    subtitle: '8 Engineering Challenges',
  },
  {
    id: 'free_play',
    label: 'Free Play',
    shortLabel: 'Free Play',
    subtitle: 'Peaceful Sandbox',
  },
];

// ============================================================================
// CAMPAIGN 1 — ODD MACHINES (Original 5 Handcrafted Courses, 100% Preserved)
// ============================================================================
export const CLASSIC_LEVELS: LevelDefinition[] = [
  {
    id: 1,
    campaignId: 'odd_machines',
    campaignIndex: 1,
    name: 'First Gear',
    subtitle: 'Snap beams & wheels to roll over gentle hills',
    goalSummary: 'Collect 3 gears and reach the finish.',
    introHint:
      'Snap parts next to the Cockpit, then Start! Collect all 3 Golden Gears and reach the Finish Pad.',
    routeDirection: 'right',
    collectibleStyle: 'gear',
    worldMinX: -200,
    worldWidth: 2700,
    deathY: 980,
    spawnX: 280,
    spawnGroundY: 560,
    inventory: {
      cockpit: 1,
      beam: 4,
      wheel: 3,
      motor: 1,
      booster: 1,
    },
    buildRequirements: [
      {partType: 'beam', label: 'Blocks', minCount: 2},
      {partType: 'wheel', label: 'Wheels', minCount: 2},
    ],
    requiresCargoTray: false,
    terrainSpans: [
      {
        points: [
          {x: -200, y: 560},
          {x: 520, y: 560},
          {x: 680, y: 545},
          {x: 840, y: 505},
          {x: 980, y: 500},
          {x: 1140, y: 540},
          {x: 1320, y: 575},
          {x: 1480, y: 555},
          {x: 1650, y: 495},
          {x: 1820, y: 490},
          {x: 1980, y: 535},
          {x: 2150, y: 560},
          {x: 2850, y: 560},
        ],
      },
    ],
    walls: [
      {x: -160, y: 120, width: 140, height: 600},
      {x: 2630, y: 260, width: 120, height: 420},
    ],
    gears: [
      {id: 'g1', x: 910, y: 446},
      {id: 'g2', x: 1350, y: 515},
      {id: 'g3', x: 1740, y: 432},
    ],
    barriers: [],
    goalZone: {
      xStart: 2260,
      xEnd: 2560,
      surfaceY: 560,
      padHeight: 175,
      label: 'FINISH PAD',
      kind: 'finish',
      holdSeconds: 0.45,
    },
    achievements: {
      completionText: 'Collect all 3 Golden Gears & reach the Finish Pad',
      efficiencyMaxParts: 5,
      efficiencyText: 'Build with 5 or fewer parts',
      masteryText: 'Finish in under 18.0 seconds',
    },
    starterBlueprint: [
      {type: 'beam', variant: 'plain', col: 8, row: 8, rotation: 0},
      {type: 'cockpit', col: 12, row: 8, rotation: 0},
      {type: 'beam', variant: 'plain', col: 16, row: 8, rotation: 0},
      {type: 'wheel', variant: 'rubber', col: 8, row: 12, rotation: 0},
      {type: 'wheel', variant: 'rubber', col: 16, row: 12, rotation: 0},
    ],
  },

  {
    id: 2,
    campaignId: 'odd_machines',
    campaignIndex: 2,
    name: 'Precious Delivery',
    subtitle: 'Modulate speed over rollers, a stepped crest, and an elevated climb',
    goalSummary: 'Carry the fragile energy cell into the delivery bay.',
    introHint:
      'Keep your Cargo Tray low on a wide wheelbase. Ease off over the stepped crest and climb smoothly onto the Delivery Plateau.',
    routeDirection: 'right',
    collectibleStyle: 'gear',
    worldMinX: -200,
    worldWidth: 3440,
    deathY: 980,
    spawnX: 280,
    spawnGroundY: 585,
    inventory: {
      cockpit: 1,
      beam: 5,
      wheel: 4,
      cargo_tray: 1,
      motor: 2,
      booster: 1,
    },
    buildRequirements: [
      {partType: 'beam', label: 'Blocks', minCount: 2},
      {partType: 'wheel', label: 'Wheels', minCount: 2},
      {partType: 'cargo_tray', label: 'Tray', minCount: 1},
    ],
    requiresCargoTray: true,
    terrainSpans: [
      {
        points: [
          {x: -200, y: 585},
          {x: 500, y: 585},
          {x: 660, y: 558},
          {x: 820, y: 586},
          {x: 980, y: 546},
          {x: 1140, y: 582},
          {x: 1300, y: 564},
          {x: 1470, y: 508},
          {x: 1610, y: 504},
          {x: 1750, y: 582},
          {x: 1910, y: 588},
          {x: 2070, y: 542},
          {x: 2270, y: 492},
          {x: 2470, y: 446},
          {x: 2670, y: 420},
          {x: 2870, y: 420},
          {x: 3580, y: 420},
        ],
      },
    ],
    walls: [
      {x: -160, y: 120, width: 140, height: 600},
      {x: 3320, y: 130, width: 120, height: 390},
    ],
    gears: [],
    barriers: [],
    goalZone: {
      xStart: 2890,
      xEnd: 3250,
      surfaceY: 420,
      padHeight: 175,
      label: 'DELIVERY BAY',
      kind: 'delivery',
      holdSeconds: 1.5,
    },
    achievements: {
      completionText: 'Deliver the Energy Cell intact into the Delivery Bay',
      efficiencyMaxParts: 7,
      efficiencyText: 'Build with 7 or fewer parts',
      masteryText: 'Deliver with Energy Cell condition >= 85%',
    },
    starterBlueprint: [
      {type: 'beam', variant: 'plain', col: 8, row: 8, rotation: 0},
      {type: 'beam', variant: 'striped', col: 12, row: 10, rotation: 0},
      {type: 'beam', variant: 'plain', col: 16, row: 8, rotation: 0},
      {type: 'cargo_tray', col: 8, row: 4, rotation: 0},
      {type: 'cockpit', col: 16, row: 4, rotation: 0},
      {type: 'wheel', variant: 'rubber', col: 8, row: 12, rotation: 0},
      {type: 'wheel', variant: 'rubber', col: 16, row: 12, rotation: 0},
    ],
  },

  {
    id: 3,
    campaignId: 'odd_machines',
    campaignIndex: 3,
    name: 'Across the Divide',
    subtitle: 'Balance booster thrust to clear the canyon ramp',
    goalSummary: 'Boost across the canyon and stop in the landing zone.',
    introHint:
      'Align Directional Boosters near your Center of Mass to avoid flipping mid-air. Boost cleanly up the ramp and settle in the Landing Zone!',
    routeDirection: 'right',
    collectibleStyle: 'gear',
    autoPreviewOnFirstEnter: true,
    worldMinX: -200,
    worldWidth: 3240,
    deathY: 960,
    spawnX: 280,
    spawnGroundY: 565,
    inventory: {
      cockpit: 1,
      beam: 5,
      wheel: 4,
      motor: 2,
      booster: 2,
    },
    buildRequirements: [
      {partType: 'beam', label: 'Blocks', minCount: 2},
      {partType: 'wheel', label: 'Wheels', minCount: 2},
      {partType: 'booster', label: 'Engines', minCount: 1},
    ],
    requiresCargoTray: false,
    terrainSpans: [
      {
        points: [
          {x: -200, y: 565},
          {x: 780, y: 565},
          {x: 1020, y: 548},
          {x: 1260, y: 496},
          {x: 1450, y: 436},
          {x: 1550, y: 406},
        ],
      },
      {
        points: [
          {x: 1910, y: 488},
          {x: 2130, y: 518},
          {x: 2380, y: 524},
          {x: 3320, y: 524},
        ],
      },
    ],
    walls: [
      {x: -160, y: 120, width: 140, height: 600},
      {x: 2990, y: 244, width: 130, height: 340},
    ],
    gears: [],
    barriers: [],
    goalZone: {
      xStart: 2470,
      xEnd: 2930,
      surfaceY: 524,
      padHeight: 175,
      label: 'LANDING ZONE',
      kind: 'landing',
      holdSeconds: 1.0,
    },
    achievements: {
      completionText: 'Clear the canyon and settle inside the Landing Zone',
      efficiencyMaxParts: 7,
      efficiencyText: 'Build with 7 or fewer parts',
      masteryText: 'Finish with at least 25% booster fuel remaining',
    },
    starterBlueprint: [
      {type: 'booster', variant: 'rocket', col: 4, row: 9, rotation: 0},
      {type: 'beam', variant: 'plain', col: 8, row: 8, rotation: 0},
      {type: 'beam', variant: 'striped', col: 12, row: 9, rotation: 0},
      {type: 'beam', variant: 'plain', col: 16, row: 8, rotation: 0},
      {type: 'cockpit', col: 16, row: 4, rotation: 0},
      {type: 'wheel', variant: 'spoke', col: 8, row: 12, rotation: 0},
      {type: 'wheel', variant: 'spoke', col: 16, row: 12, rotation: 0},
    ],
  },

  {
    id: 4,
    campaignId: 'odd_machines',
    campaignIndex: 4,
    name: 'Breakthrough',
    subtitle: 'Smash the barricade, beat the sweeper, shatter the core',
    goalSummary: 'Smash the barrier, disable the target core, and exit.',
    introHint:
      'Mount a Heavy Ram up front! Smash the mandatory barrier, time or shield past the Sweeper pendulum, destroy the Target Core, and hold on the Exit Pad.',
    routeDirection: 'right',
    collectibleStyle: 'gear',
    worldMinX: -200,
    worldWidth: 3640,
    deathY: 980,
    spawnX: 280,
    spawnGroundY: 565,
    inventory: {
      cockpit: 1,
      beam: 6,
      wheel: 4,
      motor: 2,
      booster: 2,
      heavy_ram: 2,
    },
    buildRequirements: [
      {partType: 'beam', label: 'Blocks', minCount: 2},
      {partType: 'wheel', label: 'Wheels', minCount: 2},
      {partType: 'heavy_ram', label: 'Ram', minCount: 1},
    ],
    requiresCargoTray: false,
    terrainSpans: [
      {
        points: [
          {x: -200, y: 565},
          {x: 840, y: 565},
          {x: 1060, y: 552},
          {x: 1260, y: 565},
          {x: 2820, y: 565},
          {x: 3000, y: 545},
          {x: 3740, y: 545},
        ],
      },
    ],
    walls: [
      {x: -160, y: 120, width: 140, height: 600},
      {x: 3490, y: 240, width: 120, height: 400},
    ],
    gears: [],
    barriers: [{id: 'b4_1', x: 1380, y: 565, hp: 95, required: true}],
    sweeper: {
      pivotX: 2040,
      pivotY: 220,
      armLength: 270,
      maxAngle: 0.9,
      periodSec: 3.6,
    },
    targetCore: {
      id: 't4_core',
      x: 2620,
      y: 565,
      hp: 130,
    },
    goalZone: {
      xStart: 3060,
      xEnd: 3430,
      surfaceY: 545,
      padHeight: 175,
      label: 'EXIT PAD',
      kind: 'exit',
      holdSeconds: 0.6,
    },
    achievements: {
      completionText:
        'Destroy the Barrier & Target Core and reach the Exit Pad',
      efficiencyMaxParts: 9,
      efficiencyText: 'Build with 9 or fewer parts',
      masteryText: 'Complete with zero Sweeper hits on the Cockpit',
    },
    starterBlueprint: [
      {type: 'booster', variant: 'rocket', col: 4, row: 9, rotation: 0},
      {type: 'beam', variant: 'plain', col: 8, row: 8, rotation: 0},
      {type: 'beam', variant: 'plain', col: 12, row: 8, rotation: 0},
      {type: 'beam', variant: 'plain', col: 16, row: 8, rotation: 0},
      {type: 'cockpit', col: 12, row: 4, rotation: 0},
      {type: 'heavy_ram', col: 20, row: 8, rotation: 0},
      {type: 'wheel', variant: 'roller', col: 8, row: 12, rotation: 0},
      {type: 'wheel', variant: 'roller', col: 16, row: 12, rotation: 0},
    ],
  },

  {
    id: 5,
    campaignId: 'odd_machines',
    campaignIndex: 5,
    name: 'The Grand Machine',
    subtitle: 'Combine every part: haul, jump, smash the gate, and deliver!',
    goalSummary: 'Deliver intact cargo across the canyon and through the gate.',
    introHint:
      'Protect the Energy Cell across undulating terrain, boost cleanly over the canyon, smash the mandatory gate, and settle in the Grand Delivery Bay.',
    routeDirection: 'right',
    collectibleStyle: 'gear',
    worldMinX: -200,
    worldWidth: 3940,
    deathY: 980,
    spawnX: 280,
    spawnGroundY: 565,
    inventory: {
      cockpit: 1,
      beam: 7,
      wheel: 4,
      cargo_tray: 1,
      motor: 2,
      booster: 2,
      heavy_ram: 2,
    },
    buildRequirements: [
      {partType: 'beam', label: 'Blocks', minCount: 2},
      {partType: 'wheel', label: 'Wheels', minCount: 2},
      {partType: 'cargo_tray', label: 'Tray', minCount: 1},
      {partType: 'booster', label: 'Engines', minCount: 1},
      {partType: 'heavy_ram', label: 'Ram', minCount: 1},
    ],
    requiresCargoTray: true,
    terrainSpans: [
      {
        points: [
          {x: -200, y: 565},
          {x: 540, y: 565},
          {x: 720, y: 534},
          {x: 900, y: 568},
          {x: 1100, y: 526},
          {x: 1300, y: 552},
          {x: 1510, y: 500},
          {x: 1710, y: 442},
        ],
      },
      {
        points: [
          {x: 2000, y: 504},
          {x: 2240, y: 530},
          {x: 2700, y: 530},
          {x: 3120, y: 530},
          {x: 4040, y: 530},
        ],
      },
    ],
    walls: [
      {x: -160, y: 120, width: 140, height: 600},
      {x: 3790, y: 210, width: 140, height: 420},
    ],
    gears: [],
    barriers: [{id: 'b5_1', x: 2820, y: 530, hp: 100, required: true}],
    goalZone: {
      xStart: 3320,
      xEnd: 3730,
      surfaceY: 530,
      padHeight: 175,
      label: 'GRAND DELIVERY BAY',
      kind: 'delivery',
      holdSeconds: 1.5,
    },
    achievements: {
      completionText:
        'Smash the Gate and deliver the Energy Cell intact into the Grand Delivery Bay',
      efficiencyMaxParts: 11,
      efficiencyText: 'Build with 11 or fewer parts',
      masteryText: 'Deliver with Cargo >= 80% in under 38.0 seconds',
    },
    starterBlueprint: [
      {type: 'booster', variant: 'twin', col: 4, row: 9, rotation: 0},
      {type: 'beam', variant: 'plain', col: 8, row: 8, rotation: 0},
      {type: 'beam', variant: 'plain', col: 12, row: 8, rotation: 0},
      {type: 'beam', variant: 'plain', col: 16, row: 8, rotation: 0},
      {type: 'cargo_tray', col: 8, row: 4, rotation: 0},
      {type: 'cockpit', col: 12, row: 4, rotation: 0},
      {type: 'heavy_ram', col: 20, row: 8, rotation: 0},
      {type: 'wheel', variant: 'roller', col: 8, row: 12, rotation: 0},
      {type: 'wheel', variant: 'roller', col: 16, row: 12, rotation: 0},
    ],
  },

  {
    id: 6,
    campaignId: 'odd_machines',
    campaignIndex: 6,
    name: 'Beat the Beast',
    subtitle: 'Cross the gauntlet, topple The Beast, and rescue the Princess!',
    goalSummary:
      'Unlimited Kit · Cross the gauntlet, defeat The Beast to raise the Boss Gate, and reach the Princess.',
    introHint:
      'Build a custom war machine with the full unlimited kit (or load Quick Build: Beast Buster). Clear the rolling hills, bridge gap, and low rocky tunnel, defeat The Beast, and reach the Princess!',
    expandableWorkbench: true,
    fullPartKit: true,
    unlimitedInventory: true,
    fuelCapacityOverride: 180,
    gridCols: 64,
    gridRows: 40,
    routeDirection: 'right',
    collectibleStyle: 'gear',
    worldMinX: -200,
    worldWidth: 8260,
    deathY: 1180,
    spawnX: 340,
    spawnGroundY: 580,
    inventory: {
      cockpit: 1,
      beam: 1,
      wheel: 1,
      cargo_tray: 1,
      motor: 1,
      booster: 1,
      heavy_ram: 1,
      spike: 1,
      hover_fan: 1,
      hopper: 1,
      elastic_strut: 1,
      ballast: 1,
      launcher: 1,
      bc_block: 1,
      bc_wheel: 1,
      bc_engine: 1,
      bc_booster: 1,
      bc_hook: 1,
      bc_steed: 1,
      bc_guard: 1,
      bc_hinge: 1,
    },
    buildRequirements: [
      {partType: 'beam', label: 'Blocks', minCount: 2},
      {partType: 'wheel', label: 'Wheels', minCount: 2},
    ],
    requiresCargoTray: false,
    bossCourseZones: [
      {
        id: 'z1_outpost',
        name: 'Outpost & Hills',
        xStart: 0,
        xEnd: 2200,
        color: '#2B8F8B',
        description: 'Flat launch pad, rolling hills, barricade & Wave 1 cars',
      },
      {
        id: 'z2_valleys',
        name: 'Valleys & Bridge Gap',
        xStart: 2200,
        xEnd: 4000,
        color: '#2E6DA4',
        description: 'Deep crossable valley, Wave 2 cars & broken bridge ramp',
      },
      {
        id: 'z3_passage',
        name: 'Rocky Passage',
        xStart: 4000,
        xEnd: 5400,
        color: '#D99B38',
        description: 'Low rocky tunnel, barricades & Wave 3 fast buggies',
      },
      {
        id: 'z4_arena',
        name: "The Beast's Arena",
        xStart: 5400,
        xEnd: 8260,
        color: '#E45B49',
        description: 'Final uphill, The Beast, Boss Gate & Princess Pavilion',
      },
    ],
    terrainSpans: [
      // Span 1: Wide Start Pad + Rolling Hills + Deep Valley + Broken Bridge Launch Ramp
      {
        points: [
          {x: -240, y: 580},
          {x: 820, y: 580},
          // Zone 1: Rolling Hills (820..2200)
          {x: 1020, y: 535},
          {x: 1220, y: 590},
          {x: 1420, y: 525},
          {x: 1620, y: 575},
          {x: 1840, y: 565},
          {x: 2040, y: 515},
          {x: 2200, y: 560},
          // Zone 2: Deep Crossable Valley & Launch Ramp (2200..3480)
          {x: 2440, y: 655},
          {x: 2680, y: 710},
          {x: 2940, y: 710},
          {x: 3160, y: 625},
          {x: 3340, y: 550},
          {x: 3480, y: 492},
        ],
      },
      // Span 2: Broken Bridge Landing Shelf + Narrow Rocky Passage + Uphill + Boss Arena + Princess Pavilion
      {
        points: [
          {x: 3740, y: 545},
          {x: 3920, y: 565},
          // Zone 3: Narrow Rocky Passage (4000..5400)
          {x: 4000, y: 565},
          {x: 4320, y: 572},
          {x: 4680, y: 565},
          {x: 5050, y: 572},
          {x: 5400, y: 565},
          // Zone 4: Uphill Approach -> Broad Flat Boss Arena -> Princess Rescue Pavilion
          {x: 5660, y: 515},
          {x: 5920, y: 470},
          {x: 7460, y: 470},
          {x: 8340, y: 470},
        ],
      },
    ],
    walls: [
      {x: -240, y: 80, width: 120, height: 640},
      {x: 8200, y: 60, width: 140, height: 540},
      // Genuine Low-Ceiling Rocky Passage Overhangs (~241-248px clear height above y=565..572)
      {x: 4140, y: 120, width: 540, height: 200, kind: 'overhang'},
      {x: 4680, y: 120, width: 580, height: 204, kind: 'overhang'},
    ],
    gears: [],
    barriers: [
      {id: 'b6_1', x: 1560, y: 560, hp: 85, required: false},
      {id: 'b6_2', x: 4460, y: 569, hp: 85, required: false},
      {id: 'b6_3', x: 5050, y: 572, hp: 90, required: false},
    ],
    enemies: [
      // Wave 1 — Outpost & Rolling Hills
      {
        id: 'w6_scout_1',
        archetype: 'smallScout',
        x: 1300,
        y: 520,
        facing: -1,
        required: false,
        activationRange: 640,
        patrolMinX: 980,
        patrolMaxX: 1480,
      },
      {
        id: 'w6_rammer_1',
        archetype: 'lowRammer',
        x: 1940,
        y: 500,
        facing: -1,
        required: false,
        activationRange: 660,
        patrolMinX: 1660,
        patrolMaxX: 2140,
      },
      // Wave 2 — Deep Valleys & Bridge Approach
      {
        id: 'w6_rammer_2',
        archetype: 'lowRammer',
        x: 2820,
        y: 660,
        facing: -1,
        required: false,
        activationRange: 680,
        patrolMinX: 2480,
        patrolMaxX: 3060,
      },
      {
        id: 'w6_scout_2',
        archetype: 'smallScout',
        x: 3200,
        y: 560,
        facing: -1,
        required: false,
        activationRange: 640,
        patrolMinX: 2960,
        patrolMaxX: 3360,
      },
      // Wave 3 — Narrow Rocky Passage Fast Spiked Buggies
      {
        id: 'w6_buggy_1',
        archetype: 'fastSpikedBuggy',
        x: 4720,
        y: 510,
        facing: -1,
        required: false,
        activationRange: 680,
        patrolMinX: 4300,
        patrolMaxX: 4980,
      },
      {
        id: 'w6_buggy_2',
        archetype: 'fastSpikedBuggy',
        x: 5260,
        y: 510,
        facing: -1,
        required: false,
        activationRange: 680,
        patrolMinX: 4920,
        patrolMaxX: 5440,
      },
    ],
    beastBoss: {
      x: 6860,
      groundY: 470,
      arenaMinX: 6040,
      arenaMaxX: 7340,
      triggerX: 5560,
      maxHp: 680,
    },
    bossGate: {
      x: 7470,
      groundY: 470,
      width: 56,
      height: 640,
    },
    princessPavilion: {
      x: 7940,
      groundY: 470,
      width: 320,
    },
    goalZone: {
      xStart: 7660,
      xEnd: 8140,
      surfaceY: 470,
      padHeight: 190,
      label: 'PRINCESS PAVILION',
      kind: 'finish',
      holdSeconds: 0.35,
    },
    achievements: {
      completionText:
        'Defeat The Beast, open the Boss Gate, and rescue the Princess',
      efficiencyMaxParts: 18,
      efficiencyText: 'Build with 18 or fewer parts',
      masteryText: 'Rescue the Princess with >= 60% Cockpit HP',
    },
    // Quick Build: Beast Buster — 16 connected parts, sleek height (~159px) cleanly clears 245px tunnel!
    starterBlueprint: [
      {type: 'beam', variant: 'heavy_chassis', col: 24, row: 22, rotation: 0},
      {type: 'beam', variant: 'heavy_chassis', col: 28, row: 22, rotation: 0},
      {type: 'beam', variant: 'heavy_chassis', col: 32, row: 22, rotation: 0},
      {type: 'beam', variant: 'heavy_chassis', col: 36, row: 22, rotation: 0},
      {type: 'booster', variant: 'twin', col: 24, row: 20, rotation: 0},
      {type: 'motor', col: 28, row: 20, rotation: 0},
      {type: 'cockpit', col: 30, row: 18, rotation: 0},
      {type: 'beam', variant: 'split_rect', col: 34, row: 20, rotation: 0},
      {type: 'beam', variant: 'checker', col: 38, row: 20, rotation: 0},
      {type: 'heavy_ram', col: 40, row: 20, rotation: 0},
      {type: 'launcher', col: 30, row: 16, rotation: 0},
      {type: 'spike', col: 40, row: 18, rotation: 0},
      {type: 'wheel', variant: 'roller', col: 24, row: 23, rotation: 0},
      {type: 'wheel', variant: 'roller', col: 29, row: 23, rotation: 0},
      {type: 'wheel', variant: 'roller', col: 34, row: 23, rotation: 0},
      {type: 'wheel', variant: 'roller', col: 38, row: 23, rotation: 0},
    ],
  },
];

// ============================================================================
// CAMPAIGN 2 — CONTRAPTION TRIALS · WORLD 1 (8 Courses, IDs 101..108)
// Coherent world scale S = 0.6 (100-unit terrain blocks -> 60px relative to 56px 4×4 Cockpit)
// ============================================================================
const S = (v: number) => Math.round(v * 0.6);

export const TRIALS_LEVELS: LevelDefinition[] = [
  // 1. Opening Run (ID 101)
  {
    id: 101,
    campaignId: 'contraption_trials_w1',
    campaignIndex: 1,
    name: 'Opening Run',
    subtitle: 'Build a nimble rover and collect 3 coins across the dip',
    goalSummary: 'Collect all 3 coins.',
    introHint:
      'Attach wheels and a frame to the Cockpit, then drive right to collect all 3 coins.',
    routeDirection: 'right',
    collectibleStyle: 'coin',
    worldMinX: S(-100),
    worldWidth: S(2200),
    deathY: S(1200),
    spawnX: S(150),
    spawnGroundY: S(500),
    inventory: {
      cockpit: 1,
      beam: 3,
      wheel: 2,
    },
    buildRequirements: [
      {partType: 'beam', label: 'Blocks', minCount: 1},
      {partType: 'wheel', label: 'Wheels', minCount: 2},
    ],
    requiresCargoTray: false,
    objectives: {
      collect: 3,
      destroy: 0,
      surviveSec: 0,
    },
    terrainSpans: [
      {
        points: [
          {x: S(-200), y: S(500)},
          {x: S(1000), y: S(500)},
          {x: S(1100), y: S(550)},
          {x: S(1220), y: S(600)},
          {x: S(1580), y: S(600)},
          {x: S(1700), y: S(500)},
          {x: S(2300), y: S(500)},
        ],
      },
    ],
    walls: [
      {x: S(-220), y: S(0), width: S(120), height: S(700)},
      {x: S(2150), y: S(100), width: S(140), height: S(550)},
    ],
    gears: [
      {id: 'c101_1', x: S(500), y: S(400)},
      {id: 'c101_2', x: S(900), y: S(400)},
      {id: 'c101_3', x: S(1400), y: S(500)},
    ],
    barriers: [],
    enemies: [],
    achievements: {
      completionText: 'Collect all 3 coins',
      efficiencyMaxParts: 4,
      efficiencyText: 'Build with 4 or fewer parts',
      masteryText: 'Complete in under 10.0 seconds',
    },
    starterBlueprint: [
      {type: 'beam', variant: 'yellow_plank', col: 11, row: 12, rotation: 0},
      {type: 'cockpit', col: 12, row: 8, rotation: 0},
      {type: 'wheel', variant: 'rubber', col: 9, row: 11, rotation: 0},
      {type: 'wheel', variant: 'rubber', col: 15, row: 11, rotation: 0},
    ],
  },

  // 2. First Clash (ID 102)
  {
    id: 102,
    campaignId: 'contraption_trials_w1',
    campaignIndex: 2,
    name: 'First Clash',
    subtitle: 'Mount an Attack Wedge, smash the rover, and claim 2 coins',
    goalSummary: 'Destroy 1 bot and collect 2 coins.',
    introHint:
      'Mount an Attack Wedge pointing right to smash the parked rover, then roll down into the basin for the second coin.',
    routeDirection: 'right',
    collectibleStyle: 'coin',
    worldMinX: S(-100),
    worldWidth: S(3100),
    deathY: S(1600),
    spawnX: S(200),
    spawnGroundY: S(800),
    inventory: {
      cockpit: 1,
      beam: 5,
      wheel: 4,
      spike: 1,
    },
    buildRequirements: [
      {partType: 'beam', label: 'Blocks', minCount: 2},
      {partType: 'wheel', label: 'Wheels', minCount: 2},
      {partType: 'spike', label: 'Spikes', minCount: 1},
    ],
    requiresCargoTray: false,
    objectives: {
      collect: 2,
      destroy: 1,
      surviveSec: 0,
    },
    terrainSpans: [
      {
        points: [
          {x: S(-200), y: S(800)},
          {x: S(1200), y: S(800)},
          {x: S(1400), y: S(900)},
          {x: S(1600), y: S(1000)},
          {x: S(1800), y: S(1100)},
          {x: S(2500), y: S(1100)},
          {x: S(2700), y: S(950)},
          {x: S(2900), y: S(800)},
          {x: S(3250), y: S(800)},
        ],
      },
    ],
    walls: [
      {x: S(-220), y: S(200), width: S(120), height: S(800)},
      {x: S(3080), y: S(300), width: S(140), height: S(700)},
    ],
    gears: [
      {id: 'c102_1', x: S(700), y: S(700)},
      {id: 'c102_2', x: S(2100), y: S(1000)},
    ],
    barriers: [],
    enemies: [
      {
        id: 'e102_car',
        archetype: 'car',
        x: S(900),
        y: S(700),
        facing: -1,
        required: true,
      },
    ],
    achievements: {
      completionText: 'Destroy the target bot and collect 2 coins',
      efficiencyMaxParts: 6,
      efficiencyText: 'Build with 6 or fewer parts',
      masteryText: 'Finish with 100% Cockpit HP',
    },
    starterBlueprint: [
      {type: 'beam', variant: 'yellow_plank', col: 10, row: 12, rotation: 0},
      {type: 'beam', variant: 'blue_plank', col: 16, row: 12, rotation: 0},
      {type: 'cockpit', col: 11, row: 8, rotation: 0},
      {type: 'spike', col: 20, row: 11, rotation: 0},
      {type: 'wheel', variant: 'rubber', col: 9, row: 11, rotation: 0},
      {type: 'wheel', variant: 'rubber', col: 16, row: 11, rotation: 0},
    ],
  },

  // 3. Wedge Duel (ID 103)
  {
    id: 103,
    campaignId: 'contraption_trials_w1',
    campaignIndex: 3,
    name: 'Wedge Duel',
    subtitle: 'Out-joust an armed spike rover and descend the stepped ramps',
    goalSummary: 'Destroy 1 spike bot and collect 3 coins.',
    introHint:
      'Shield your Cockpit behind beams and front-facing Attack Wedges to win the head-on clash, then collect all 3 coins.',
    routeDirection: 'right',
    collectibleStyle: 'coin',
    worldMinX: S(-100),
    worldWidth: S(3000),
    deathY: S(1550),
    spawnX: S(200),
    spawnGroundY: S(500),
    inventory: {
      cockpit: 1,
      beam: 6,
      wheel: 4,
      spike: 3,
    },
    buildRequirements: [
      {partType: 'beam', label: 'Blocks', minCount: 2},
      {partType: 'wheel', label: 'Wheels', minCount: 2},
      {partType: 'spike', label: 'Spikes', minCount: 1},
    ],
    requiresCargoTray: false,
    objectives: {
      collect: 3,
      destroy: 1,
      surviveSec: 0,
    },
    terrainSpans: [
      {
        points: [
          {x: S(-200), y: S(500)},
          {x: S(1400), y: S(500)},
          {x: S(1600), y: S(620)},
          {x: S(1800), y: S(700)},
          {x: S(2050), y: S(830)},
          {x: S(2350), y: S(910)},
          {x: S(2550), y: S(1000)},
          {x: S(3100), y: S(1000)},
        ],
      },
    ],
    walls: [
      {x: S(-220), y: S(0), width: S(120), height: S(700)},
      {x: S(2960), y: S(500), width: S(140), height: S(700)},
    ],
    gears: [
      {id: 'c103_1', x: S(1000), y: S(400)},
      {id: 'c103_2', x: S(1800), y: S(600)},
      {id: 'c103_3', x: S(2400), y: S(800)},
    ],
    barriers: [],
    enemies: [
      {
        id: 'e103_spikecar',
        archetype: 'spikeCar',
        x: S(900),
        y: S(400),
        facing: -1,
        required: true,
      },
    ],
    achievements: {
      completionText: 'Destroy the spike bot and collect all 3 coins',
      efficiencyMaxParts: 7,
      efficiencyText: 'Build with 7 or fewer parts',
      masteryText: 'Finish with >= 80% Cockpit HP',
    },
    starterBlueprint: [
      {type: 'beam', variant: 'yellow_plank', col: 10, row: 12, rotation: 0},
      {type: 'beam', variant: 'blue_plank', col: 16, row: 12, rotation: 0},
      {type: 'beam', variant: 'split_rect', col: 15, row: 10, rotation: 0},
      {type: 'cockpit', col: 11, row: 8, rotation: 0},
      {type: 'spike', col: 19, row: 10, rotation: 0},
      {type: 'spike', col: 20, row: 12, rotation: 0},
      {type: 'wheel', variant: 'spoke', col: 9, row: 11, rotation: 0},
      {type: 'wheel', variant: 'spoke', col: 16, row: 11, rotation: 0},
    ],
  },

  // 4. Leftward Escape (ID 104)
  {
    id: 104,
    campaignId: 'contraption_trials_w1',
    campaignIndex: 4,
    name: 'Leftward Escape',
    subtitle: 'Flee LEFT through tunnels, grab 6 coins, and survive 25 seconds!',
    goalSummary: 'Drive LEFT: collect 6 coins and survive 25s.',
    introHint:
      'Drive LEFT immediately! Outrun the advancing spike wall and pursuers, weave under tunnel overhangs, grab 6 coins, and survive 25 seconds.',
    routeDirection: 'left',
    collectibleStyle: 'coin',
    worldMinX: S(-4200),
    worldWidth: S(6700),
    deathY: S(1850),
    spawnX: S(4500),
    spawnGroundY: S(700),
    inventory: {
      cockpit: 1,
      beam: 4,
      wheel: 4,
      spike: 1,
    },
    buildRequirements: [
      {partType: 'beam', label: 'Blocks', minCount: 2},
      {partType: 'wheel', label: 'Wheels', minCount: 2},
    ],
    requiresCargoTray: false,
    objectives: {
      collect: 6,
      destroy: 0,
      surviveSec: 25,
    },
    terrainSpans: [
      {
        points: [
          {x: S(-4200), y: S(800)},
          {x: S(-2200), y: S(800)},
          {x: S(-1600), y: S(800)},
          {x: S(-1100), y: S(960)},
          {x: S(-600), y: S(1100)},
          {x: S(-200), y: S(1100)},
          {x: S(250), y: S(1200)},
          {x: S(700), y: S(1200)},
          {x: S(1150), y: S(980)},
          {x: S(1450), y: S(800)},
          {x: S(2900), y: S(800)},
          {x: S(3400), y: S(700)},
          {x: S(6700), y: S(700)},
        ],
      },
      {
        points: [
          {x: S(4300), y: S(1200)},
          {x: S(5900), y: S(1200)},
        ],
      },
    ],
    walls: [
      {x: S(-4280), y: S(100), width: S(120), height: S(900)},
      {x: S(6620), y: S(100), width: S(140), height: S(900)},
      {
        x: S(2200),
        y: S(260),
        width: S(1100),
        height: S(180),
        kind: 'overhang',
      },
      {
        x: S(-700),
        y: S(580),
        width: S(1200),
        height: S(180),
        kind: 'overhang',
      },
      {
        x: S(-3100),
        y: S(260),
        width: S(1100),
        height: S(180),
        kind: 'overhang',
      },
    ],
    gears: [
      {id: 'c104_1', x: S(4100), y: S(600)},
      {id: 'c104_2', x: S(2900), y: S(700)},
      {id: 'c104_3', x: S(1700), y: S(700)},
      {id: 'c104_4', x: S(700), y: S(1100)},
      {id: 'c104_5', x: S(-200), y: S(1000)},
      {id: 'c104_6', x: S(-1600), y: S(700)},
    ],
    barriers: [],
    enemies: [
      {id: 'e104_box1', archetype: 'box', x: S(3700), y: S(600), required: false},
      {id: 'e104_box2', archetype: 'box', x: S(1900), y: S(700), required: false},
      {id: 'e104_sc1', archetype: 'spikeCar', x: S(5100), y: S(600), facing: -1, required: false},
      {id: 'e104_sc2', archetype: 'spikeCar', x: S(5600), y: S(600), facing: -1, required: false},
      {id: 'e104_wall', archetype: 'movingSpikeWall', x: S(6000), y: S(600), facing: -1, required: false},
      {id: 'e104_sc3', archetype: 'spikeCar', x: S(5100), y: S(1100), facing: -1, required: false},
    ],
    achievements: {
      completionText: 'Collect 6 coins and survive 25 seconds escaping left',
      efficiencyMaxParts: 7,
      efficiencyText: 'Build with 7 or fewer parts',
      masteryText: 'Escape with >= 80% Cockpit HP',
    },
    starterBlueprint: [
      {type: 'beam', variant: 'yellow_plank', col: 11, row: 12, rotation: 0},
      {type: 'beam', variant: 'blue_plank', col: 7, row: 12, rotation: 0},
      {type: 'cockpit', col: 12, row: 8, rotation: 0},
      {type: 'spike', col: 5, row: 11, rotation: 180},
      {type: 'wheel', variant: 'rubber', col: 7, row: 11, rotation: 0},
      {type: 'wheel', variant: 'rubber', col: 14, row: 11, rotation: 0},
    ],
  },

  // 5. Twin Peaks (ID 105)
  {
    id: 105,
    campaignId: 'contraption_trials_w1',
    campaignIndex: 5,
    name: 'Twin Peaks',
    subtitle: 'Climb left for the summit coin, then defeat the heavy rover on the right',
    goalSummary: 'Destroy 1 heavy bot and collect 3 coins.',
    introHint:
      'Bidirectional trial: climb left to grab the peak coin, then charge right to defeat the Large Spike Rover!',
    routeDirection: 'bidirectional',
    collectibleStyle: 'coin',
    worldMinX: S(100),
    worldWidth: S(3950),
    deathY: S(1550),
    spawnX: S(1800),
    spawnGroundY: S(1000),
    inventory: {
      cockpit: 1,
      beam: 8,
      wheel: 6,
      spike: 2,
    },
    buildRequirements: [
      {partType: 'beam', label: 'Blocks', minCount: 2},
      {partType: 'wheel', label: 'Wheels', minCount: 2},
      {partType: 'spike', label: 'Spikes', minCount: 1},
    ],
    requiresCargoTray: false,
    objectives: {
      collect: 3,
      destroy: 1,
      surviveSec: 0,
    },
    terrainSpans: [
      {
        points: [
          {x: S(100), y: S(600)},
          {x: S(700), y: S(600)},
          {x: S(900), y: S(700)},
          {x: S(1100), y: S(800)},
          {x: S(1300), y: S(900)},
          {x: S(1500), y: S(1000)},
          {x: S(3100), y: S(1000)},
          {x: S(3300), y: S(880)},
          {x: S(3500), y: S(760)},
          {x: S(3700), y: S(650)},
          {x: S(4050), y: S(650)},
        ],
      },
    ],
    walls: [
      {x: S(40), y: S(150), width: S(120), height: S(650)},
      {x: S(3920), y: S(200), width: S(140), height: S(650)},
    ],
    gears: [
      {id: 'c105_1', x: S(500), y: S(500)},
      {id: 'c105_2', x: S(2200), y: S(900)},
      {id: 'c105_3', x: S(2900), y: S(900)},
    ],
    barriers: [],
    enemies: [
      {
        id: 'e105_large',
        archetype: 'largeSpikeCar',
        x: S(2800),
        y: S(900),
        facing: -1,
        required: true,
      },
    ],
    achievements: {
      completionText: 'Defeat the Large Spike Rover and collect all 3 coins',
      efficiencyMaxParts: 9,
      efficiencyText: 'Build with 9 or fewer parts',
      masteryText: 'Complete in under 28.0 seconds',
    },
    starterBlueprint: [
      {type: 'beam', variant: 'yellow_plank', col: 8, row: 12, rotation: 0},
      {type: 'beam', variant: 'coral_plank', col: 14, row: 12, rotation: 0},
      {type: 'beam', variant: 'split_rect', col: 15, row: 10, rotation: 0},
      {type: 'cockpit', col: 11, row: 8, rotation: 0},
      {type: 'spike', col: 19, row: 10, rotation: 0},
      {type: 'spike', col: 20, row: 12, rotation: 0},
      {type: 'wheel', variant: 'roller', col: 8, row: 11, rotation: 0},
      {type: 'wheel', variant: 'roller', col: 12, row: 11, rotation: 0},
      {type: 'wheel', variant: 'roller', col: 16, row: 11, rotation: 0},
    ],
  },

  // 6. Five-Bot Swarm (ID 106)
  {
    id: 106,
    campaignId: 'contraption_trials_w1',
    campaignIndex: 6,
    name: 'Five-Bot Swarm',
    subtitle: 'Build a spiked juggernaut and dismantle all 5 attack rovers',
    goalSummary: 'Destroy all 5 spike bots.',
    introHint:
      'Beware the left canyon drop! Armor up with multiple Attack Wedges and wheels to crush all 5 advancing bots.',
    routeDirection: 'right',
    collectibleStyle: 'coin',
    worldMinX: S(-300),
    worldWidth: S(3100),
    deathY: S(1500),
    spawnX: S(250),
    spawnGroundY: S(900),
    inventory: {
      cockpit: 1,
      beam: 15,
      wheel: 7,
      spike: 6,
    },
    buildRequirements: [
      {partType: 'beam', label: 'Blocks', minCount: 2},
      {partType: 'wheel', label: 'Wheels', minCount: 2},
      {partType: 'spike', label: 'Spikes', minCount: 1},
    ],
    requiresCargoTray: false,
    objectives: {
      collect: 0,
      destroy: 5,
      surviveSec: 0,
    },
    terrainSpans: [
      {
        points: [
          {x: S(0), y: S(900)},
          {x: S(2600), y: S(900)},
          {x: S(2800), y: S(720)},
          {x: S(3150), y: S(720)},
        ],
      },
    ],
    walls: [{x: S(3040), y: S(250), width: S(140), height: S(650)}],
    gears: [],
    barriers: [],
    enemies: [
      {id: 'e106_1', archetype: 'spikeCar', x: S(800), y: S(800), facing: -1, required: true},
      {id: 'e106_2', archetype: 'spikeCar', x: S(1200), y: S(800), facing: -1, required: true},
      {id: 'e106_3', archetype: 'spikeCar', x: S(1600), y: S(800), facing: -1, required: true},
      {id: 'e106_4', archetype: 'spikeCar', x: S(2000), y: S(800), facing: -1, required: true},
      {id: 'e106_5', archetype: 'spikeCar', x: S(2400), y: S(800), facing: -1, required: true},
    ],
    achievements: {
      completionText: 'Destroy all 5 spike bots',
      efficiencyMaxParts: 12,
      efficiencyText: 'Build with 12 or fewer parts',
      masteryText: 'Survive with >= 70% Cockpit HP',
    },
    starterBlueprint: [
      {type: 'beam', variant: 'yellow_plank', col: 7, row: 12, rotation: 0},
      {type: 'beam', variant: 'coral_plank', col: 13, row: 12, rotation: 0},
      {type: 'beam', variant: 'plain', col: 15, row: 8, rotation: 0},
      {type: 'cockpit', col: 11, row: 8, rotation: 0},
      {type: 'spike', col: 19, row: 8, rotation: 0},
      {type: 'spike', col: 19, row: 10, rotation: 0},
      {type: 'spike', col: 19, row: 12, rotation: 0},
      {type: 'wheel', variant: 'roller', col: 7, row: 11, rotation: 0},
      {type: 'wheel', variant: 'roller', col: 11, row: 11, rotation: 0},
      {type: 'wheel', variant: 'roller', col: 15, row: 11, rotation: 0},
    ],
  },

  // 7. Basin Crossing (ID 107)
  {
    id: 107,
    campaignId: 'contraption_trials_w1',
    campaignIndex: 7,
    name: 'Basin Crossing',
    subtitle: 'Clear the armored basin barge and collect coins on both sides',
    goalSummary: 'Destroy 1 barge and collect 3 coins.',
    introHint:
      'Start in the middle! Grab the left shelf coin, smash the armored Barge patrolling the recessed basin, and climb out to the right coin.',
    routeDirection: 'bidirectional',
    collectibleStyle: 'coin',
    worldMinX: S(-100),
    worldWidth: S(3000),
    deathY: S(1600),
    spawnX: S(1200),
    spawnGroundY: S(800),
    inventory: {
      cockpit: 1,
      beam: 5,
      wheel: 4,
      spike: 2,
    },
    buildRequirements: [
      {partType: 'beam', label: 'Blocks', minCount: 2},
      {partType: 'wheel', label: 'Wheels', minCount: 2},
      {partType: 'spike', label: 'Spikes', minCount: 1},
    ],
    requiresCargoTray: false,
    objectives: {
      collect: 3,
      destroy: 1,
      surviveSec: 0,
    },
    terrainSpans: [
      {
        points: [
          {x: S(-150), y: S(800)},
          {x: S(1300), y: S(800)},
          {x: S(1480), y: S(1000)},
          {x: S(1720), y: S(1000)},
          {x: S(1900), y: S(875)},
          {x: S(2080), y: S(1000)},
          {x: S(2260), y: S(1000)},
          {x: S(2440), y: S(800)},
          {x: S(3100), y: S(800)},
        ],
      },
    ],
    walls: [
      {x: S(-200), y: S(200), width: S(140), height: S(800)},
      {x: S(2960), y: S(200), width: S(140), height: S(800)},
    ],
    gears: [
      {id: 'c107_1', x: S(400), y: S(700)},
      {id: 'c107_2', x: S(1900), y: S(700)},
      {id: 'c107_3', x: S(2600), y: S(700)},
    ],
    barriers: [],
    enemies: [
      {
        id: 'e107_barge',
        archetype: 'barge',
        x: S(1500),
        y: S(800),
        facing: 1,
        required: true,
      },
    ],
    achievements: {
      completionText: 'Destroy the Basin Barge and collect all 3 coins',
      efficiencyMaxParts: 7,
      efficiencyText: 'Build with 7 or fewer parts',
      masteryText: 'Complete with >= 80% Cockpit HP',
    },
    starterBlueprint: [
      {type: 'beam', variant: 'yellow_plank', col: 10, row: 12, rotation: 0},
      {type: 'beam', variant: 'blue_plank', col: 16, row: 12, rotation: 0},
      {type: 'cockpit', col: 12, row: 8, rotation: 0},
      {type: 'spike', col: 20, row: 11, rotation: 0},
      {type: 'spike', col: 8, row: 11, rotation: 180},
      {type: 'wheel', variant: 'coral_rim_disc', col: 9, row: 11, rotation: 0},
      {type: 'wheel', variant: 'coral_rim_disc', col: 16, row: 11, rotation: 0},
    ],
  },

  // 8. Iron Behemoth (ID 108 — World 1 Boss)
  {
    id: 108,
    campaignId: 'contraption_trials_w1',
    campaignIndex: 8,
    name: 'Iron Behemoth',
    subtitle: 'Build your ultimate battle rig and topple the World 1 Boss!',
    goalSummary: 'Destroy the Iron Behemoth boss.',
    introHint:
      'Boss Arena! Reinforce your chassis with front Attack Wedges and sturdy wheels, build momentum, and shatter the Iron Behemoth.',
    routeDirection: 'bidirectional',
    collectibleStyle: 'coin',
    worldMinX: S(-180),
    worldWidth: S(3380),
    deathY: S(1500),
    spawnX: S(1000),
    spawnGroundY: S(900),
    inventory: {
      cockpit: 1,
      beam: 12,
      wheel: 8,
      spike: 4,
    },
    buildRequirements: [
      {partType: 'beam', label: 'Blocks', minCount: 2},
      {partType: 'wheel', label: 'Wheels', minCount: 2},
      {partType: 'spike', label: 'Spikes', minCount: 1},
    ],
    requiresCargoTray: false,
    objectives: {
      collect: 0,
      destroy: 1,
      surviveSec: 0,
    },
    terrainSpans: [
      {
        points: [
          {x: S(-100), y: S(640)},
          {x: S(220), y: S(900)},
          {x: S(2980), y: S(900)},
          {x: S(3300), y: S(640)},
        ],
      },
    ],
    walls: [
      {x: S(-240), y: S(150), width: S(140), height: S(800)},
      {x: S(3300), y: S(150), width: S(140), height: S(800)},
    ],
    gears: [],
    barriers: [],
    enemies: [
      {
        id: 'e108_boss',
        archetype: 'world1Boss',
        x: S(2000),
        y: S(700),
        facing: -1,
        required: true,
      },
    ],
    achievements: {
      completionText: 'Defeat the Iron Behemoth',
      efficiencyMaxParts: 12,
      efficiencyText: 'Build with 12 or fewer parts',
      masteryText: 'Defeat the Boss with >= 60% Cockpit HP',
    },
    starterBlueprint: [
      {type: 'beam', variant: 'yellow_plank', col: 7, row: 12, rotation: 0},
      {type: 'beam', variant: 'coral_plank', col: 13, row: 12, rotation: 0},
      {type: 'beam', variant: 'plain', col: 15, row: 8, rotation: 0},
      {type: 'beam', variant: 'striped', col: 7, row: 10, rotation: 0},
      {type: 'cockpit', col: 11, row: 8, rotation: 0},
      {type: 'spike', col: 19, row: 8, rotation: 0},
      {type: 'spike', col: 19, row: 10, rotation: 0},
      {type: 'spike', col: 19, row: 12, rotation: 0},
      {type: 'spike', col: 5, row: 10, rotation: 180},
      {type: 'wheel', variant: 'roller', col: 7, row: 11, rotation: 0},
      {type: 'wheel', variant: 'roller', col: 11, row: 11, rotation: 0},
      {type: 'wheel', variant: 'roller', col: 15, row: 11, rotation: 0},
    ],
  },
];

// ============================================================================
// CAMPAIGN 3 — FREE PLAY PEACEFUL SANDBOX (ID 201, 64×40 Grid, >= 12,400px World)
// ============================================================================

export const SANDBOX_TEMPLATES: {
  id: string;
  label: string;
  description: string;
  parts: Omit<BlueprintPart, 'id'>[];
}[] = [
  {
    id: 'cruiser',
    label: 'Cruiser Car',
    description: 'Offroad monster rig with Motor, Ballast & Booster',
    parts: [
      {type: 'beam', variant: 'heavy_chassis', col: 26, row: 21, rotation: 0},
      {type: 'beam', variant: 'heavy_chassis', col: 30, row: 21, rotation: 0},
      {type: 'beam', variant: 'heavy_chassis', col: 34, row: 21, rotation: 0},
      {type: 'cockpit', col: 30, row: 17, rotation: 0},
      {type: 'motor', col: 28, row: 19, rotation: 0},
      {type: 'ballast', col: 34, row: 19, rotation: 0},
      {type: 'booster', variant: 'twin', col: 22, row: 21, rotation: 0},
      {type: 'elastic_strut', col: 26, row: 19, rotation: 0},
      {type: 'wheel', variant: 'offroad', col: 24, row: 21, rotation: 0},
      {type: 'wheel', variant: 'offroad', col: 34, row: 21, rotation: 0},
    ],
  },
  {
    id: 'hopper',
    label: 'Spring Hopper',
    description: 'Bouncy twin-piston jumper (press H / Hop!)',
    parts: [
      {type: 'beam', variant: 'yellow_plank', col: 29, row: 21, rotation: 0},
      {type: 'cockpit', col: 30, row: 17, rotation: 0},
      {type: 'elastic_strut', col: 28, row: 19, rotation: 0},
      {type: 'elastic_strut', col: 34, row: 19, rotation: 0},
      {type: 'hopper', col: 29, row: 22, rotation: 0},
      {type: 'hopper', col: 33, row: 22, rotation: 0},
      {type: 'motor', col: 31, row: 22, rotation: 0},
      {type: 'wheel', variant: 'coral_disc', col: 27, row: 21, rotation: 0},
      {type: 'wheel', variant: 'coral_disc', col: 35, row: 21, rotation: 0},
    ],
  },
  {
    id: 'flyer',
    label: 'Sky Flyer',
    description: 'Hover-fan glider with Booster & Toy Rocket Launcher (Space + F)',
    parts: [
      {type: 'beam', variant: 'light_long', col: 28, row: 21, rotation: 0},
      {type: 'cockpit', col: 30, row: 17, rotation: 0},
      {type: 'hover_fan', col: 24, row: 21, rotation: 0},
      {type: 'hover_fan', col: 36, row: 21, rotation: 0},
      {type: 'booster', variant: 'rocket', col: 26, row: 19, rotation: 0},
      {type: 'launcher', col: 34, row: 19, rotation: 0},
      {type: 'wheel', variant: 'yellow_disc', col: 28, row: 22, rotation: 0},
      {type: 'wheel', variant: 'yellow_disc', col: 34, row: 22, rotation: 0},
    ],
  },
];

export const FREE_PLAY_LEVELS: LevelDefinition[] = [
  {
    id: 201,
    campaignId: 'free_play',
    campaignIndex: 1,
    name: 'Free Play',
    subtitle: 'Unlimited craft kit, expandable 64×40 workbench, and 5 playful zones',
    goalSummary: 'Build freely and explore all 5 peaceful playground zones!',
    introHint:
      'Unlimited parts! Snap any contraption on the 64×40 workbench (zoom/pan with toolbar or wheel) and test drive, hop, glide, or fire toy rockets.',
    isSandbox: true,
    unlimitedInventory: true,
    gridCols: 64,
    gridRows: 40,
    routeDirection: 'bidirectional',
    collectibleStyle: 'gear',
    worldMinX: -200,
    worldWidth: 12600,
    deathY: 1380,
    spawnX: 340,
    spawnGroundY: 640,
    inventory: {
      cockpit: 1,
      beam: 1,
      wheel: 1,
      cargo_tray: 1,
      motor: 1,
      booster: 1,
      heavy_ram: 1,
      spike: 1,
      hover_fan: 1,
      hopper: 1,
      elastic_strut: 1,
      ballast: 1,
      launcher: 1,
      bc_block: 1,
      bc_wheel: 1,
      bc_engine: 1,
      bc_booster: 1,
      bc_hook: 1,
      bc_steed: 1,
      bc_guard: 1,
      bc_hinge: 1,
    },
    buildRequirements: [],
    requiresCargoTray: false,
    sandboxZones: [
      {
        id: 'runway',
        name: 'Testing Runway',
        xStart: 0,
        xEnd: 1600,
        color: '#2B8F8B',
        description: 'Smooth launch pad & target crate stacks',
      },
      {
        id: 'hills',
        name: 'Rolling Hills',
        xStart: 1600,
        xEnd: 4400,
        color: '#3A9472',
        description: 'Crests, valleys, climbs & jump ramps',
      },
      {
        id: 'seesaw',
        name: 'Bridge & Seesaw Valley',
        xStart: 4400,
        xEnd: 6800,
        color: '#F2B705',
        description: 'Pivoting seesaw planks & elevated bridges',
      },
      {
        id: 'lifts',
        name: 'Lift & Platform Canyon',
        xStart: 6800,
        xEnd: 9400,
        color: '#2E6DA4',
        description: 'Vertical elevator & moving sky platforms',
      },
      {
        id: 'park',
        name: 'Bounce & Wind Park',
        xStart: 9400,
        xEnd: 12600,
        color: '#E85D4A',
        description: 'Spring bounce pads, fan updrafts & stunt tower',
      },
    ],
    terrainSpans: [
      // Span 1: Testing Runway (0..1600) + Rolling Hills (1600..4400) + Valley Floor into Bridge & Seesaw Valley (4400..6920)
      {
        points: [
          {x: -240, y: 640},
          {x: 1600, y: 640},
          // Rolling Hills (1600..4400)
          {x: 1840, y: 580},
          {x: 2080, y: 645},
          {x: 2340, y: 540},
          {x: 2600, y: 530},
          {x: 2880, y: 650},
          {x: 3160, y: 590},
          {x: 3420, y: 470},
          {x: 3680, y: 460},
          {x: 3920, y: 585},
          {x: 4140, y: 515}, // Launch ramp lip
          {x: 4280, y: 560},
          {x: 4480, y: 640},
          // Bridge & Seesaw Valley (4400..6800) — gentle basin below elevated bridges & seesaws
          {x: 4760, y: 640},
          {x: 4920, y: 745},
          {x: 5620, y: 745},
          {x: 5780, y: 640},
          {x: 5940, y: 640},
          {x: 6080, y: 745},
          {x: 6620, y: 745},
          {x: 6780, y: 640},
          {x: 7020, y: 640},
        ],
      },
      // Span 2: Lift & Platform Canyon safe lower floor + upper ledges (6900..9460)
      {
        points: [
          {x: 7020, y: 640},
          {x: 7160, y: 790},
          {x: 7620, y: 790},
          {x: 7860, y: 840},
          {x: 9120, y: 840},
          {x: 9360, y: 640},
          // Bounce & Wind Park (9400..12600)
          {x: 10050, y: 640},
          {x: 10240, y: 560},
          {x: 10540, y: 560},
          {x: 10740, y: 650},
          {x: 11340, y: 650},
          {x: 11520, y: 595},
          {x: 11780, y: 530},
          {x: 11960, y: 620},
          {x: 12680, y: 620},
        ],
      },
      // Elevated scenic upper deck in Lift & Platform Canyon (x: 7460..7760, y = 470)
      {
        points: [
          {x: 7460, y: 470},
          {x: 7760, y: 470},
        ],
      },
      // Mid sky ledge in Lift & Platform Canyon (x: 8420..8680, y = 470)
      {
        points: [
          {x: 8420, y: 470},
          {x: 8680, y: 470},
        ],
      },
    ],
    walls: [
      {x: -280, y: 120, width: 120, height: 700},
      {x: 12540, y: 140, width: 140, height: 680},
      // Elevated plank bridge in Bridge & Seesaw Valley
      {x: 5690, y: 620, width: 320, height: 22, kind: 'bridge'},
    ],
    seesaws: [
      {
        id: 'ss_1',
        pivotX: 5260,
        pivotY: 642,
        length: 440,
        thickness: 22,
        maxAngle: 0.34,
      },
      {
        id: 'ss_2',
        pivotX: 6350,
        pivotY: 642,
        length: 440,
        thickness: 22,
        maxAngle: 0.34,
      },
    ],
    movingPlatforms: [
      {
        id: 'lift_vert',
        x1: 7280,
        y1: 740,
        x2: 7280,
        y2: 470,
        width: 240,
        height: 24,
        periodSec: 6.4,
        phaseOffset: 0,
        label: 'ELEVATOR',
      },
      {
        id: 'plat_horiz_1',
        x1: 7920,
        y1: 480,
        x2: 8260,
        y2: 480,
        width: 230,
        height: 24,
        periodSec: 5.8,
        phaseOffset: 0.8,
        label: 'SHUTTLE',
      },
      {
        id: 'plat_horiz_2',
        x1: 8820,
        y1: 540,
        x2: 9220,
        y2: 615,
        width: 230,
        height: 24,
        periodSec: 6.2,
        phaseOffset: 2.1,
        label: 'FERRY',
      },
    ],
    bouncePads: [
      {id: 'bp_1', x: 9740, y: 640, width: 130, launchVy: -560},
      {id: 'bp_2', x: 10390, y: 560, width: 130, launchVy: -610},
      {id: 'bp_3', x: 11100, y: 650, width: 140, launchVy: -640},
    ],
    windZones: [
      {
        id: 'wz_1',
        x: 10840,
        yTop: 60,
        yBottom: 650,
        width: 240,
        liftAccel: 760,
      },
      {
        id: 'wz_2',
        x: 11520,
        yTop: 20,
        yBottom: 610,
        width: 270,
        liftAccel: 840,
      },
    ],
    targetCrates: [
      // Runway target stack (x ~ 1050..1240)
      {id: 'tc_r1', x: 1060, y: 620, size: 38, kind: 'wood'},
      {id: 'tc_r2', x: 1102, y: 620, size: 38, kind: 'wood'},
      {id: 'tc_r3', x: 1144, y: 620, size: 38, kind: 'wood'},
      {id: 'tc_r4', x: 1081, y: 580, size: 38, kind: 'tin'},
      {id: 'tc_r5', x: 1123, y: 580, size: 38, kind: 'tin'},
      {id: 'tc_r6', x: 1102, y: 540, size: 38, kind: 'wood'},
      // Bounce & Wind Park tower (x ~ 12140..12280)
      {id: 'tc_p1', x: 12130, y: 600, size: 40, kind: 'tin'},
      {id: 'tc_p2', x: 12174, y: 600, size: 40, kind: 'wood'},
      {id: 'tc_p3', x: 12218, y: 600, size: 40, kind: 'tin'},
      {id: 'tc_p4', x: 12152, y: 558, size: 40, kind: 'wood'},
      {id: 'tc_p5', x: 12196, y: 558, size: 40, kind: 'wood'},
      {id: 'tc_p6', x: 12174, y: 516, size: 40, kind: 'tin'},
    ],
    gears: [],
    barriers: [],
    enemies: [],
    achievements: {
      completionText: 'Peaceful Free Play Sandbox',
      efficiencyMaxParts: 999,
      efficiencyText: 'Unlimited parts',
      masteryText: 'Explore all 5 playground zones',
    },
    starterBlueprint: SANDBOX_TEMPLATES[0].parts,
  },
];

export const ALL_LEVELS: LevelDefinition[] = [
  ...CLASSIC_LEVELS,
  ...TRIALS_LEVELS,
  ...BUILDER_CHALLENGES_LEVELS,
  ...FREE_PLAY_LEVELS,
];

export {BUILDER_CHALLENGES_LEVELS};

/** Preserved export for Campaign 1 classic 5 courses. */
export const LEVELS: LevelDefinition[] = CLASSIC_LEVELS;

export function getLevelsByCampaign(campaignId: CampaignId): LevelDefinition[] {
  if (campaignId === 'contraption_trials_w1') return TRIALS_LEVELS;
  if (campaignId === 'builder') return BUILDER_CHALLENGES_LEVELS;
  if (campaignId === 'free_play') return FREE_PLAY_LEVELS;
  return CLASSIC_LEVELS;
}

export function findLevelById(levelId: number): LevelDefinition | undefined {
  return ALL_LEVELS.find((l) => l.id === levelId);
}

export function getLevelById(levelId: number): LevelDefinition {
  return findLevelById(levelId) ?? CLASSIC_LEVELS[0];
}

export function getNextLevelInCampaign(
  levelId: number,
): LevelDefinition | null {
  const current = getLevelById(levelId);
  const campaignLevels = getLevelsByCampaign(current.campaignId);
  const idx = campaignLevels.findIndex((l) => l.id === current.id);
  if (idx < 0 || idx + 1 >= campaignLevels.length) return null;
  return campaignLevels[idx + 1];
}

export function isFinalLevelInCampaign(levelId: number): boolean {
  return getNextLevelInCampaign(levelId) === null;
}
