import {THEME} from './constants';
import {
  BcBlockVariant,
  BcEngineVariant,
  BcWheelVariant,
  BlueprintPart,
  BuilderCourseSpec,
  BuilderParsedSolid,
  BuilderQuad,
  BuilderWaterZone,
  LevelDefinition,
  PalettePartEntry,
  PartType,
  PartVariant,
  RotationDeg,
} from './gameTypes';

/**
 * Uniform world scale converting Builder Challenges source pixels (32px grid)
 * cleanly to Odd Machines fine-grid pixels (14px grid), preserving exact
 * proportions, jump arcs, wheel radii, and gravity timing across every course.
 */
export const BUILDER_SOURCE_CELL_PX = 32;
export const BUILDER_FINE_CELL_PX = 14;
export const BUILDER_SCALE = BUILDER_FINE_CELL_PX / BUILDER_SOURCE_CELL_PX; // 0.4375
export const BUILDER_GRAVITY = 400 * BUILDER_SCALE; // 175 px/s² (exact Box2D -10 @ 40px/m equivalent)

export interface OccupancyMask {
  w: number;
  h: number;
  cells: boolean[][]; // cells[row][col] === true means occupied ('1')
}

export interface BcBlockSpec {
  id: BcBlockVariant;
  name: string;
  shortName: string;
  caption: string;
  w: number;
  h: number;
  mask: string;
  mass: number;
  rotatable: boolean;
}

export interface BcWheelSpec {
  id: BcWheelVariant;
  name: string;
  shortName: string;
  caption: string;
  diameterPx: number; // exact authoritative source diameter in px
  diameterCells: number; // diameterPx / 32
  mass: number;
}

export interface BcEngineSpec {
  id: BcEngineVariant;
  name: string;
  shortName: string;
  caption: string;
  w: number;
  h: number;
  mask: string;
  mass: number;
  targetOmega: number; // +15 small, +30 big
}

export interface BcOtherSpec {
  type: 'bc_booster' | 'bc_hook' | 'bc_steed' | 'bc_guard' | 'bc_hinge';
  name: string;
  shortName: string;
  caption: string;
  w: number;
  h: number;
  mask: string;
  mass: number;
  rotatable: boolean;
  skipInLevel: number[];
}

// ============================================================================
// 25 CHASSIS BLOCKS (WITH EXACT OCCUPANCY MASKS)
// ============================================================================
export const BC_BLOCK_SPECS: readonly BcBlockSpec[] = [
  {
    id: 'bc_green_block',
    name: 'Green Ring Block',
    shortName: 'Ring 3×3',
    caption: '3×3 Matte green concentric wood block',
    w: 3,
    h: 3,
    mask: '111/111/111',
    mass: 1.55,
    rotatable: false,
  },
  {
    id: 'bc_checker_sq',
    name: 'Checker Square',
    shortName: 'Check 2×2',
    caption: '2×2 Matte black-and-cream checker block',
    w: 2,
    h: 2,
    mask: '11/11',
    mass: 0.9,
    rotatable: false,
  },
  {
    id: 'bc_yellow_porthole',
    name: 'Yellow Porthole Cabin',
    shortName: 'Cabin 4×4',
    caption: '4×4 Mustard-yellow cabin block with porthole',
    w: 4,
    h: 4,
    mask: '1111/1111/1111/1111',
    mass: 2.35,
    rotatable: false,
  },
  {
    id: 'bc_coral_pyramid',
    name: 'Coral Pyramid Wedge',
    shortName: 'Wedge 6×4',
    caption: '6×4 Coral craft pyramid (open top corners!)',
    w: 6,
    h: 4,
    mask: '001100/011110/111111/111111',
    mass: 2.4,
    rotatable: true,
  },
  {
    id: 'bc_green_bar',
    name: 'Short Green Plank',
    shortName: 'Green 2×1',
    caption: '2×1 Short green structural bar (R)',
    w: 2,
    h: 1,
    mask: '11',
    mass: 0.55,
    rotatable: true,
  },
  {
    id: 'bc_blue_bar',
    name: 'Medium Blue Plank',
    shortName: 'Blue 3×1',
    caption: '3×1 Medium blue structural bar (R)',
    w: 3,
    h: 1,
    mask: '111',
    mass: 0.72,
    rotatable: true,
  },
  {
    id: 'bc_yellow_bar',
    name: 'Long Mustard Plank',
    shortName: 'Gold 4×1',
    caption: '4×1 Long mustard structural bar (R)',
    w: 4,
    h: 1,
    mask: '1111',
    mass: 0.9,
    rotatable: true,
  },
  {
    id: 'bc_coral_bar',
    name: 'Extra-Long Coral Plank',
    shortName: 'Coral 5×1',
    caption: '5×1 Extra-long coral chassis beam (R)',
    w: 5,
    h: 1,
    mask: '11111',
    mass: 1.08,
    rotatable: true,
  },
  {
    id: 'bc_check_notch',
    name: 'Notched Checker Block',
    shortName: 'Notch 3×4',
    caption: '3×4 Tall checker block (top-left open!)',
    w: 3,
    h: 4,
    mask: '011/111/111/111',
    mass: 1.75,
    rotatable: true,
  },
  {
    id: 'bc_coral_corner',
    name: 'Coral Corner Square',
    shortName: 'Slash 2×2',
    caption: '2×2 Coral square with dark diagonal corner (R)',
    w: 2,
    h: 2,
    mask: '11/11',
    mass: 0.9,
    rotatable: true,
  },
  {
    id: 'bc_blue_corner',
    name: 'Slim Blue Corner',
    shortName: 'Slim 1×2',
    caption: '1×2 Slim vertical blue block with dark slash (R)',
    w: 1,
    h: 2,
    mask: '1/1',
    mass: 0.52,
    rotatable: true,
  },
  {
    id: 'bc_striped_wide',
    name: 'Striped Bulkhead Panel',
    shortName: 'Panel 6×4',
    caption: '6×4 Wide green-and-mustard striped bulkhead (R)',
    w: 6,
    h: 4,
    mask: '111111/111111/111111/111111',
    mass: 3.1,
    rotatable: true,
  },
  {
    id: 'bc_blue_trim',
    name: 'Trimmed Blue Block',
    shortName: 'Trim 2×3',
    caption: '2×3 Powder-blue block with cream cap & coral trim (R)',
    w: 2,
    h: 3,
    mask: '11/11/11',
    mass: 1.15,
    rotatable: true,
  },
  {
    id: 'bc_saw_brace',
    name: 'Notched Saw Bracket',
    shortName: 'Tooth 2×3',
    caption: '2×3 Charcoal-and-cream toothed bracket block (R)',
    w: 2,
    h: 3,
    mask: '11/11/11',
    mass: 1.15,
    rotatable: true,
  },
  {
    id: 'bc_horizon_panel',
    name: 'Horizon Sun Panel',
    shortName: 'Sun 5×3',
    caption: '5×3 Cream-over-blue geometric horizon arch block (R)',
    w: 5,
    h: 3,
    mask: '11111/11111/11111',
    mass: 2.25,
    rotatable: true,
  },
  {
    id: 'bc_arch_pillar',
    name: 'Arch Column Pillar',
    shortName: 'Arch 4×5',
    caption: '4×5 Tall cream-and-green architectural arch column (R)',
    w: 4,
    h: 5,
    mask: '1111/1111/1111/1111/1111',
    mass: 2.65,
    rotatable: true,
  },
  {
    id: 'bc_dome_top',
    name: 'Convex Dome Cap',
    shortName: 'Dome 4×1',
    caption: '4×1 Curved coral-and-cream craft dome cap (R)',
    w: 4,
    h: 1,
    mask: '1111',
    mass: 0.82,
    rotatable: true,
  },
  {
    id: 'bc_dome_bottom',
    name: 'Concave Cradle Hull',
    shortName: 'Hull 4×1',
    caption: '4×1 Curved coral concave boat-hull cradle (R)',
    w: 4,
    h: 1,
    mask: '1111',
    mass: 0.82,
    rotatable: true,
  },
  {
    id: 'bc_zigzag_cap',
    name: 'Serrated Crest Block',
    shortName: 'Crest 4×2',
    caption: '4×2 Playful coral serrated crenellated wood block (R)',
    w: 4,
    h: 2,
    mask: '1111/1111',
    mass: 1.35,
    rotatable: true,
  },
  {
    id: 'bc_green_tri',
    name: 'Green Right Triangle',
    shortName: 'Tri-G 2×2',
    caption: '2×2 Right-angled green wedge (top-left open!)',
    w: 2,
    h: 2,
    mask: '01/11',
    mass: 0.72,
    rotatable: true,
  },
  {
    id: 'bc_coral_tri',
    name: 'Coral Chevron Triangle',
    shortName: 'Tri-C 2×2',
    caption: '2×2 Upright coral chevron triangle block (R)',
    w: 2,
    h: 2,
    mask: '11/11',
    mass: 0.85,
    rotatable: true,
  },
  {
    id: 'bc_yellow_tri',
    name: 'Mustard Right Triangle',
    shortName: 'Tri-Y 2×2',
    caption: '2×2 Left-angled mustard wedge (top-right open!)',
    w: 2,
    h: 2,
    mask: '10/11',
    mass: 0.72,
    rotatable: true,
  },
  {
    id: 'bc_vert_strip',
    name: 'Tall Blue Vertical Beam',
    shortName: 'Beam 1×5',
    caption: '1×5 Tall slim powder-blue vertical beam (R)',
    w: 1,
    h: 5,
    mask: '1/1/1/1/1',
    mass: 0.95,
    rotatable: true,
  },
  {
    id: 'bc_tiny_x',
    name: 'Tiny X-Brace Block',
    shortName: 'Mini 1×1',
    caption: '1×1 Tiny cream square with thin-line X brace',
    w: 1,
    h: 1,
    mask: '1',
    mass: 0.35,
    rotatable: false,
  },
  {
    id: 'bc_blue_dial',
    name: 'Blue Gauge Dial Block',
    shortName: 'Dial 2×2',
    caption: '2×2 Powder-blue block with round teal dial',
    w: 2,
    h: 2,
    mask: '11/11',
    mass: 0.95,
    rotatable: false,
  },
] as const;

export const BC_BLOCK_VARIANTS: readonly BcBlockVariant[] = BC_BLOCK_SPECS.map(
  (b) => b.id,
);

const BC_BLOCK_MAP = new Map<BcBlockVariant, BcBlockSpec>(
  BC_BLOCK_SPECS.map((b) => [b.id, b]),
);

// ============================================================================
// 8 TRUE-DIAMETER WHEELS (EXACT SOURCE PIXEL DIAMETERS: 124, 91, 55, 86, 132, 105, 75, 51)
// ============================================================================
export const BC_WHEEL_SPECS: readonly BcWheelSpec[] = [
  {
    id: 'bc_wheel_black',
    name: 'Matte Black Tire',
    shortName: 'Black 3.9',
    caption: 'Ø 124px (3.88 cells) Matte black tire with white ring',
    diameterPx: 124,
    diameterCells: 124 / 32,
    mass: 1.75,
  },
  {
    id: 'bc_wheel_red',
    name: 'Coral Disc Wheel',
    shortName: 'Coral 2.8',
    caption: 'Ø 91px (2.84 cells) Flat coral-red disc wheel',
    diameterPx: 91,
    diameterCells: 91 / 32,
    mass: 1.35,
  },
  {
    id: 'bc_wheel_blue',
    name: 'Blue Dotted Wheel',
    shortName: 'Blue 1.7',
    caption: 'Ø 55px (1.72 cells) Small powder-blue dotted disc wheel',
    diameterPx: 55,
    diameterCells: 55 / 32,
    mass: 0.9,
  },
  {
    id: 'bc_wheel_yellow',
    name: 'Mustard Disc Wheel',
    shortName: 'Gold 2.7',
    caption: 'Ø 86px (2.69 cells) Flat mustard-yellow disc wheel',
    diameterPx: 86,
    diameterCells: 86 / 32,
    mass: 1.28,
  },
  {
    id: 'bc_wheel_bigred',
    name: 'XL Coral Rim Wheel',
    shortName: 'XL Rim 4.1',
    caption: 'Ø 132px (4.13 cells) Extra-large coral wheel with yellow rim',
    diameterPx: 132,
    diameterCells: 132 / 32,
    mass: 1.92,
  },
  {
    id: 'bc_wheel_biggreen',
    name: 'Large Green Spoke Wheel',
    shortName: 'Spoke 3.3',
    caption: 'Ø 105px (3.28 cells) Large green 4-spoke craft wheel',
    diameterPx: 105,
    diameterCells: 105 / 32,
    mass: 1.55,
  },
  {
    id: 'bc_wheel_greencog',
    name: 'Medium Green Cog Wheel',
    shortName: 'Cog-G 2.3',
    caption: 'Ø 75px (2.34 cells) Medium green cog wheel with coral hub',
    diameterPx: 75,
    diameterCells: 75 / 32,
    mass: 1.15,
  },
  {
    id: 'bc_wheel_yellowcog',
    name: 'Tiny Mustard Gear Wheel',
    shortName: 'Cog-Y 1.6',
    caption: 'Ø 51px (1.59 cells) Tiny mustard-yellow gear wheel',
    diameterPx: 51,
    diameterCells: 51 / 32,
    mass: 0.82,
  },
] as const;

export const BC_WHEEL_VARIANTS: readonly BcWheelVariant[] = BC_WHEEL_SPECS.map(
  (w) => w.id,
);

const BC_WHEEL_MAP = new Map<BcWheelVariant, BcWheelSpec>(
  BC_WHEEL_SPECS.map((w) => [w.id, w]),
);

// ============================================================================
// 2 DRIVE ENGINES (+15 SMALL, +30 BIG, ADDITIVE)
// ============================================================================
export const BC_ENGINE_SPECS: readonly BcEngineSpec[] = [
  {
    id: 'bc_engine_small',
    name: 'Small Motor',
    shortName: 'Small 3×2',
    caption: '3×2 Powder-blue drive motor (+15 drive power)',
    w: 3,
    h: 2,
    mask: '111/111',
    mass: 1.5,
    targetOmega: 15,
  },
  {
    id: 'bc_engine_big',
    name: 'Big Twin Engine',
    shortName: 'Twin 3×3',
    caption: '3×3 V-twin cylinder drive engine (+30 drive power)',
    w: 3,
    h: 3,
    mask: '111/111/111',
    mass: 2.3,
    targetOmega: 30,
  },
] as const;

export const BC_ENGINE_VARIANTS: readonly BcEngineVariant[] =
  BC_ENGINE_SPECS.map((e) => e.id);

const BC_ENGINE_MAP = new Map<BcEngineVariant, BcEngineSpec>(
  BC_ENGINE_SPECS.map((e) => [e.id, e]),
);

// ============================================================================
// 5 OTHER FUNCTIONAL PARTS
// ============================================================================
export const BC_OTHER_SPECS: readonly BcOtherSpec[] = [
  {
    type: 'bc_booster',
    name: 'Rocket Booster',
    shortName: 'Rocket 4×3',
    caption: '4×3 Directional rocket thruster (Up/W, R to rotate)',
    w: 4,
    h: 3,
    mask: '1000/1111/1000',
    mass: 1.65,
    rotatable: true,
    skipInLevel: [1, 4],
  },
  {
    type: 'bc_hook',
    name: 'Tow Hook',
    shortName: 'Hook 3×2',
    caption: '3×2 Mechanical clasp that latches onto slingshot anchor',
    w: 3,
    h: 2,
    mask: '110/110',
    mass: 1.1,
    rotatable: true,
    skipInLevel: [1, 3],
  },
  {
    type: 'bc_steed',
    name: 'Timber Steed',
    shortName: 'Steed 4×4',
    caption: '4×4 Painted wooden rocking-horse figure block (R)',
    w: 4,
    h: 4,
    mask: '1100/1110/1111/1111',
    mass: 2.1,
    rotatable: true,
    skipInLevel: [1, 3, 4],
  },
  {
    type: 'bc_guard',
    name: 'Shield Guard',
    shortName: 'Guard 3×3',
    caption: '3×3 Painted wooden visor & lance crest block (R)',
    w: 3,
    h: 3,
    mask: '111/111/011',
    mass: 1.5,
    rotatable: true,
    skipInLevel: [1, 3, 4],
  },
  {
    type: 'bc_hinge',
    name: 'Pivot Hinge',
    shortName: 'Hinge 2×2',
    caption: '2×2 Articulated revolute pivot splitting chassis into swinging arm!',
    w: 2,
    h: 2,
    mask: '11/11',
    mass: 1.0,
    rotatable: false,
    skipInLevel: [1, 3, 4],
  },
] as const;

const BC_OTHER_MAP = new Map<BcOtherSpec['type'], BcOtherSpec>(
  BC_OTHER_SPECS.map((o) => [o.type, o]),
);

// ============================================================================
// OCCUPANCY MASK & SPEC LOOKUP HELPERS
// ============================================================================

export function isBuilderPartType(type: PartType): boolean {
  return (
    type === 'bc_block' ||
    type === 'bc_wheel' ||
    type === 'bc_engine' ||
    type === 'bc_booster' ||
    type === 'bc_hook' ||
    type === 'bc_steed' ||
    type === 'bc_guard' ||
    type === 'bc_hinge'
  );
}

export function getBcBlockSpec(variant?: PartVariant): BcBlockSpec {
  if (variant && BC_BLOCK_MAP.has(variant as BcBlockVariant)) {
    return BC_BLOCK_MAP.get(variant as BcBlockVariant)!;
  }
  return BC_BLOCK_SPECS[0];
}

export function getBcWheelSpec(variant?: PartVariant): BcWheelSpec {
  if (variant && BC_WHEEL_MAP.has(variant as BcWheelVariant)) {
    return BC_WHEEL_MAP.get(variant as BcWheelVariant)!;
  }
  return BC_WHEEL_SPECS[0];
}

export function getBcEngineSpec(variant?: PartVariant): BcEngineSpec {
  if (variant && BC_ENGINE_MAP.has(variant as BcEngineVariant)) {
    return BC_ENGINE_MAP.get(variant as BcEngineVariant)!;
  }
  return BC_ENGINE_SPECS[0];
}

export function getBcOtherSpec(type: PartType): BcOtherSpec | undefined {
  return BC_OTHER_MAP.get(type as BcOtherSpec['type']);
}

export function getBcWheelDiameterCells(variant?: PartVariant): number {
  return getBcWheelSpec(variant).diameterCells;
}

export function getBcWheelRadiusWorld(variant?: PartVariant): number {
  return (getBcWheelSpec(variant).diameterPx * 0.5) * BUILDER_SCALE;
}

export function getBcEngineTargetOmega(variant?: PartVariant): number {
  return getBcEngineSpec(variant).targetOmega;
}

export function parseMaskString(maskStr: string): OccupancyMask {
  const rows = maskStr.split('/');
  const h = rows.length;
  const w = rows[0]?.length ?? 1;
  const cells: boolean[][] = [];
  for (let r = 0; r < h; r++) {
    const row: boolean[] = [];
    const line = rows[r] ?? '';
    for (let c = 0; c < w; c++) {
      row.push(line[c] === '1');
    }
    cells.push(row);
  }
  return {w, h, cells};
}

export function rotateMask(
  mask: OccupancyMask,
  rotation: RotationDeg,
): OccupancyMask {
  if (rotation === 0) return mask;
  let curr = mask;
  const steps = ((rotation / 90) % 4 + 4) % 4;
  for (let s = 0; s < steps; s++) {
    const nextW = curr.h;
    const nextH = curr.w;
    const nextCells: boolean[][] = Array.from({length: nextH}, () =>
      Array<boolean>(nextW).fill(false),
    );
    for (let r = 0; r < curr.h; r++) {
      for (let c = 0; c < curr.w; c++) {
        nextCells[c][curr.h - 1 - r] = curr.cells[r][c];
      }
    }
    curr = {w: nextW, h: nextH, cells: nextCells};
  }
  return curr;
}

const MASK_CACHE = new Map<string, OccupancyMask>();

export function getPartOccupancyMask(
  type: PartType,
  variant?: PartVariant,
  rotation: RotationDeg = 0,
  fallbackW = 2,
  fallbackH = 2,
): OccupancyMask {
  const key = `${type}|${variant ?? ''}|${rotation}|${fallbackW}x${fallbackH}`;
  const cached = MASK_CACHE.get(key);
  if (cached) return cached;

  let baseMask: OccupancyMask;
  if (type === 'bc_block') {
    baseMask = parseMaskString(getBcBlockSpec(variant).mask);
  } else if (type === 'bc_engine') {
    baseMask = parseMaskString(getBcEngineSpec(variant).mask);
  } else if (
    type === 'bc_booster' ||
    type === 'bc_hook' ||
    type === 'bc_steed' ||
    type === 'bc_guard' ||
    type === 'bc_hinge'
  ) {
    baseMask = parseMaskString(getBcOtherSpec(type)!.mask);
  } else {
    const w = Math.max(1, Math.round(fallbackW));
    const h = Math.max(1, Math.round(fallbackH));
    baseMask = {
      w,
      h,
      cells: Array.from({length: h}, () => Array<boolean>(w).fill(true)),
    };
    MASK_CACHE.set(key, baseMask);
    return baseMask;
  }

  const rotated = rotateMask(baseMask, rotation);
  MASK_CACHE.set(key, rotated);
  return rotated;
}

export function getBuilderPaletteEntries(): PalettePartEntry[] {
  const entries: PalettePartEntry[] = [];
  for (const b of BC_BLOCK_SPECS) {
    entries.push({
      key: `bc_block:${b.id}`,
      type: 'bc_block',
      variant: b.id,
      name: b.name,
      shortName: b.shortName,
      caption: b.caption,
      builderPart: true,
    });
  }
  for (const w of BC_WHEEL_SPECS) {
    entries.push({
      key: `bc_wheel:${w.id}`,
      type: 'bc_wheel',
      variant: w.id,
      name: w.name,
      shortName: w.shortName,
      caption: w.caption,
      builderPart: true,
    });
  }
  for (const e of BC_ENGINE_SPECS) {
    entries.push({
      key: `bc_engine:${e.id}`,
      type: 'bc_engine',
      variant: e.id,
      name: e.name,
      shortName: e.shortName,
      caption: e.caption,
      builderPart: true,
      engineSubgroup: 'motor',
    });
  }
  for (const o of BC_OTHER_SPECS) {
    entries.push({
      key: o.type,
      type: o.type,
      name: o.name,
      shortName: o.shortName,
      caption: o.caption,
      builderPart: true,
      skipInLevel: o.skipInLevel,
    });
  }
  return entries;
}

// ============================================================================
// EXACT AUTHORITATIVE TERRAIN GEOMETRY PARSER (RUNNING ORIGIN + CURVES + MOVERS)
// ============================================================================

function rotatePt(
  px: number,
  py: number,
  cx: number,
  cy: number,
  angleRad: number,
): [number, number] {
  const dx = px - cx;
  const dy = py - cy;
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  return [cx + dx * c - dy * s, cy + dx * s + dy * c];
}

function makeQuad(
  verts: [number, number][],
  externalEdges: [boolean, boolean, boolean, boolean],
  color: string,
): BuilderQuad {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of verts) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return {verts, externalEdges, minX, maxX, minY, maxY, color};
}

export function parseBuilderTerrain(spec: BuilderCourseSpec): {
  solids: BuilderParsedSolid[];
  waterZones: BuilderWaterZone[];
  bounds: {minX: number; maxX: number; minY: number; maxY: number};
} {
  const S = BUILDER_SCALE;
  const solids: BuilderParsedSolid[] = [];
  const waterZones: BuilderWaterZone[] = [];

  let r = spec.terrain.x;
  const s = spec.terrain.y;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  const includeBounds = (x: number, y: number) => {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };

  for (let i = 0; i < spec.terrain.blocks.length; i++) {
    const blk = spec.terrain.blocks[i];
    const xOff = blk.xOffset ?? blk.xoffset ?? 0;
    const yOff = blk.yOffset ?? blk.yoffset ?? 0;
    const left = r + xOff;
    const top = s + yOff;
    const w = blk.width;
    const h = blk.height;

    // ALWAYS advance running origin r += block.width (even on isGap or isWater!)
    r += w;

    if (blk.isGap) {
      includeBounds(left * S, top * S);
      includeBounds((left + w) * S, (top + h) * S);
      continue;
    }

    if (blk.isWater) {
      const wz: BuilderWaterZone = {
        id: `water_${spec.courseNumber}_${i}`,
        x: left * S,
        y: top * S,
        width: w * S,
        height: h * S,
      };
      waterZones.push(wz);
      includeBounds(wz.x, wz.y);
      includeBounds(wz.x + wz.width, wz.y + wz.height);
      continue;
    }

    const cx = left + w * 0.5;
    const cy = top + h * 0.5;
    const angleRad = ((blk.angle ?? 0) * Math.PI) / 180;
    const color = blk.color ?? (blk.moves ? THEME.teal : THEME.slateTerrain);

    const quads: BuilderQuad[] = [];
    const outline: [number, number][] = [];

    if (blk.curvePoints && blk.curvePoints.length >= 2) {
      const sorted = [...blk.curvePoints].sort((a, b) => a.x - b.x);
      const upper: [number, number][] = [];
      const lower: [number, number][] = [];

      for (const pt of sorted) {
        const ux = cx + (pt.x - w * 0.5);
        const uy = cy + (pt.y - h * 0.5);
        const lx = cx + (pt.x - w * 0.5);
        const ly = cy + (pt.y + h * 0.5);
        const ru = rotatePt(ux, uy, cx, cy, angleRad);
        const rl = rotatePt(lx, ly, cx, cy, angleRad);
        upper.push([ru[0] * S, ru[1] * S]);
        lower.push([rl[0] * S, rl[1] * S]);
      }

      for (const p of upper) {
        outline.push(p);
        includeBounds(p[0], p[1]);
      }
      for (let k = lower.length - 1; k >= 0; k--) {
        outline.push(lower[k]);
        includeBounds(lower[k][0], lower[k][1]);
      }

      const segCount = sorted.length - 1;
      for (let k = 0; k < segCount; k++) {
        const verts: [number, number][] = [
          upper[k],
          upper[k + 1],
          lower[k + 1],
          lower[k],
        ];
        // Edge 0: top (always external), Edge 1: right (external only on last seg),
        // Edge 2: bottom (always external), Edge 3: left (external only on first seg)
        quads.push(
          makeQuad(verts, [true, k === segCount - 1, true, k === 0], color),
        );
      }
    } else {
      const rawVerts: [number, number][] = [
        [left, top],
        [left + w, top],
        [left + w, top + h],
        [left, top + h],
      ];
      const rotVerts: [number, number][] = rawVerts.map(([vx, vy]) => {
        const rp = rotatePt(vx, vy, cx, cy, angleRad);
        const sp: [number, number] = [rp[0] * S, rp[1] * S];
        includeBounds(sp[0], sp[1]);
        return sp;
      });
      for (const v of rotVerts) outline.push(v);
      quads.push(makeQuad(rotVerts, [true, true, true, true], color));
    }

    const yTravelScaled = (blk.yTravel ?? 0) * S;
    if (blk.moves && yTravelScaled !== 0) {
      includeBounds(left * S, top * S + yTravelScaled);
      includeBounds((left + w) * S, (top + h) * S + yTravelScaled);
    }

    solids.push({
      id: `solid_${spec.courseNumber}_${i}`,
      quads,
      outline,
      moves: Boolean(blk.moves),
      yTravel: yTravelScaled,
      travelTimeSec: Math.max(0.5, (blk.travelTime ?? 5000) / 1000),
      delaySec: Math.max(0, (blk.delay ?? 0) / 1000),
      offsetY: 0,
      vy: 0,
      color,
    });
  }

  // Include start, end, contactBlocks, and specials in bounds for fit-all map preview
  includeBounds(spec.playerStart.x * S, -spec.playerStart.y * S);
  if (spec.end.active) {
    includeBounds(spec.end.x * S, spec.end.y * S);
  }
  if (spec.slingshot) {
    includeBounds(spec.slingshot.anchorX * S, spec.slingshot.anchorY * S);
  }
  if (spec.automaton) {
    includeBounds(
      spec.automaton.x * S,
      (spec.automaton.groundY + spec.automaton.headOffsetY) * S,
    );
  }
  if (spec.button) {
    includeBounds(spec.button.x * S, spec.button.y * S);
  }
  if (spec.dispenser) {
    includeBounds(spec.dispenser.x * S, spec.dispenser.y * S);
  }
  for (const cb of spec.contactBlocks) {
    if (cb.kind === 'win') {
      includeBounds(cb.x * S, cb.y * S);
      includeBounds((cb.x + cb.width) * S, (cb.y + cb.height) * S);
    }
  }

  if (!Number.isFinite(minX)) {
    minX = 0;
    maxX = 2000;
    minY = -200;
    maxY = 600;
  }

  return {solids, waterZones, bounds: {minX, maxX, minY, maxY}};
}

// ============================================================================
// ALL 8 BUILDER CHALLENGES COURSES (IDs 301..308, campaignId: 'builder')
// ============================================================================

const COURSE_301_SPEC: BuilderCourseSpec = {
  courseNumber: 1,
  terrain: {
    x: -600,
    y: 520,
    blocks: [
      // Opening flat stretch: -600 .. 1800
      {width: 2400, height: 220},
      // Gentle rolling hill 1: 1800 .. 3400
      {
        width: 1600,
        height: 220,
        curvePoints: [
          {x: 0, y: 110},
          {x: 320, y: 78},
          {x: 640, y: 24},
          {x: 960, y: 34},
          {x: 1280, y: 86},
          {x: 1600, y: 110},
        ],
      },
      // Dip & second gentle roller: 3400 .. 5200
      {
        width: 1800,
        height: 220,
        curvePoints: [
          {x: 0, y: 110},
          {x: 360, y: 146},
          {x: 720, y: 130},
          {x: 1080, y: 52},
          {x: 1440, y: 66},
          {x: 1800, y: 110},
        ],
      },
      // Smooth cruise to finish line (x = 7000): 5200 .. 8200 (r -> 8200)
      {width: 3000, height: 220},
      // Right end backstop at x = 8060..8200 (r -> 8340)
      {width: 140, height: 500, xOffset: -140, yOffset: -360, color: '#3B4450'},
      // Left boundary wall at x = -740..-600
      {width: 140, height: 600, xOffset: -9080, yOffset: -420, color: '#3B4450'},
    ],
  },
  playerStart: {x: 400, y: -250}, // screen y = +250 cleanly above road y = 520
  end: {x: 7000, y: 520, active: true},
  requirements: {blocks: 3, wheels: 2, engines: 1, other: 0},
  contactBlocks: [],
};

const COURSE_302_SPEC: BuilderCourseSpec = {
  courseNumber: 2,
  terrain: {
    x: -200,
    y: 260,
    blocks: [
      // Steep initial downhill coasting ramp: -200 .. 1600 (drops from y=260 to y=740)
      {
        width: 1800,
        height: 200,
        curvePoints: [
          {x: 0, y: 100},
          {x: 350, y: 185},
          {x: 700, y: 295},
          {x: 1150, y: 445},
          {x: 1500, y: 545},
          {x: 1800, y: 580},
        ],
      },
      // Roller wave 1 (net downhill so unpowered gravity car cruises easily): 1600 .. 3400
      {
        width: 1800,
        height: 200,
        yOffset: 480,
        curvePoints: [
          {x: 0, y: 100},
          {x: 360, y: 150},
          {x: 720, y: 112},
          {x: 1080, y: 188},
          {x: 1440, y: 260},
          {x: 1800, y: 310},
        ],
      },
      // Roller wave 2 (continues descending smoothly): 3400 .. 5200
      {
        width: 1800,
        height: 200,
        yOffset: 690,
        curvePoints: [
          {x: 0, y: 100},
          {x: 360, y: 140},
          {x: 720, y: 112},
          {x: 1080, y: 196},
          {x: 1440, y: 270},
          {x: 1800, y: 310},
        ],
      },
      // Final downhill coast across finish x = 6000: 5200 .. 7200 (r -> 7200)
      {
        width: 2000,
        height: 200,
        yOffset: 900,
        curvePoints: [
          {x: 0, y: 100},
          {x: 600, y: 135},
          {x: 1200, y: 155},
          {x: 2000, y: 155},
        ],
      },
      // Right stop wall at x = 7060..7200 (r -> 7340)
      {width: 140, height: 600, xOffset: -140, yOffset: 540, color: '#3B4450'},
      // Left retaining wall at x = -340..-200
      {width: 140, height: 600, xOffset: -7680, yOffset: -380, color: '#3B4450'},
    ],
  },
  playerStart: {x: 350, y: 0}, // screen y = 0 cleanly above sloped road starting near y = 395
  end: {x: 6000, y: 1195, active: true},
  requirements: {blocks: 4, wheels: 2, engines: 0, other: 0},
  contactBlocks: [],
};

const COURSE_303_SPEC: BuilderCourseSpec = {
  courseNumber: 3,
  terrain: {
    x: -200,
    y: 0,
    blocks: [
      // Long downhill run-up: -200 .. 2600 (drops from y=0 to y=560)
      {
        width: 2800,
        height: 200,
        curvePoints: [
          {x: 0, y: 100},
          {x: 550, y: 215},
          {x: 1200, y: 370},
          {x: 1900, y: 520},
          {x: 2400, y: 610},
          {x: 2800, y: 660},
        ],
      },
      // Curved upward launch ramp: 2600 .. 3600 (curves up cleanly to lip at y=380!)
      {
        width: 1000,
        height: 200,
        yOffset: 560,
        curvePoints: [
          {x: 0, y: 100},
          {x: 250, y: 85},
          {x: 500, y: 40},
          {x: 750, y: -32},
          {x: 1000, y: -128},
        ],
      },
      // Real 2000px abyss gap: 3600 .. 5600 (ZERO collision!)
      {width: 2000, height: 200, isGap: true},
      // Far landing shelf with solid cliff wall face at x = 5600..8200, y = 480..1220 (r -> 8200)
      {width: 2600, height: 740, yOffset: 480},
      // Right stop wall at x = 8060..8200 (r -> 8340)
      {width: 140, height: 550, xOffset: -140, yOffset: 80, color: '#3B4450'},
      // Left retaining wall at x = -340..-200
      {width: 140, height: 600, xOffset: -8680, yOffset: -420, color: '#3B4450'},
    ],
  },
  playerStart: {x: 350, y: 250}, // screen y = -250 cleanly above sloped ramp near y = 0..250
  end: {x: 7000, y: 480, active: true},
  requirements: {blocks: 3, wheels: 2, engines: 1, other: 1},
  breakThreshold: 15,
  contactBlocks: [
    {
      id: 'c303_abyss',
      x: 3450,
      y: 1250,
      width: 2300,
      height: 180,
      kind: 'lose',
      target: 'vehicle',
      reason: 'Fell into the 2000px canyon abyss—fire your Rocket Booster (Up/W) up the ramp!',
    },
  ],
};

const COURSE_304_SPEC: BuilderCourseSpec = {
  courseNumber: 4,
  terrain: {
    x: -400,
    y: 520,
    blocks: [
      // Left bank road: -400 .. 3100 at y = 520
      {width: 3500, height: 260},
      // Non-solid Water Pit sensor: 3100 .. 4600 (1500px wide!)
      {width: 1500, height: 340, yOffset: 30, isWater: true},
      // Far bank landing road: 4600 .. 7600 at y = 520 (finish at x = 6700, r -> 7600)
      {width: 3000, height: 260},
      // Right backstop at x = 7460..7600 (r -> 7740)
      {width: 140, height: 600, xOffset: -140, yOffset: -400, color: '#3B4450'},
      // Left stop wall at x = -540..-400
      {width: 140, height: 600, xOffset: -8280, yOffset: -420, color: '#3B4450'},
    ],
  },
  playerStart: {x: 2450, y: -250}, // screen y = +250 cleanly above left bank y = 520 near slingshot
  end: {x: 6700, y: 520, active: true},
  requirements: {blocks: 5, wheels: 3, engines: 1, other: 1},
  slingshot: {
    anchorX: 2900,
    anchorY: 390,
    baseY: 520,
    maxPull: 1250,
    launchPower: 1.58,
  },
  contactBlocks: [
    {
      id: 'c304_water_lose',
      x: 3100,
      y: 550,
      width: 1500,
      height: 320,
      kind: 'lose',
      target: 'any',
      reason: 'Splashed into the pond! Latch the Tow Hook onto the slingshot, pull LEFT, and press Space!',
    },
  ],
};

const COURSE_305_SPEC: BuilderCourseSpec = {
  courseNumber: 5,
  terrain: {
    x: -400,
    y: 520,
    blocks: [
      // Flat jousting charge arena: -400 .. 6000 at y = 520 (r -> 6000)
      {width: 6400, height: 240},
      // Right stop wall at x = 5860..6000 (r -> 6140)
      {width: 140, height: 600, xOffset: -140, yOffset: -420, color: '#3B4450'},
      // Left stop wall at x = -540..-400
      {width: 140, height: 600, xOffset: -6680, yOffset: -420, color: '#3B4450'},
    ],
  },
  playerStart: {x: 400, y: -250}, // screen y = +250 cleanly above y = 520 arena
  end: {x: 5600, y: 520, active: false}, // Bypassing does NOT win — ONLY detached head on floor wins!
  requirements: {blocks: 1, wheels: 2, engines: 1, other: -1},
  breakThreshold: 10,
  automaton: {
    x: 4000,
    groundY: 520,
    patrolSpeed: 72,
    headOffsetY: -206,
    headRadius: 44,
    winFloorY: 510,
  },
  contactBlocks: [
    {
      id: 'c305_head_floor',
      x: -400,
      y: 510,
      width: 6400,
      height: 120,
      kind: 'win',
      target: 'head',
    },
  ],
};

const COURSE_306_SPEC: BuilderCourseSpec = {
  courseNumber: 6,
  terrain: {
    x: -200,
    y: 410,
    blocks: [
      // Upper shelf going RIGHT: -200 .. 2500 at y = 410 (thickness 120 -> underside at y = 530!)
      {width: 2700, height: 120},
      // Curved drop lip on upper shelf: 2500 .. 2900
      {
        width: 400,
        height: 120,
        curvePoints: [
          {x: 0, y: 60},
          {x: 160, y: 78},
          {x: 300, y: 128},
          {x: 400, y: 195},
        ],
      },
      // Open drop chute gap: 2900 .. 3480 (vehicle drops between upper lip and outer right wall!)
      {width: 580, height: 120, isGap: true},
      // Outer right vertical retaining wall (x = 3480..3620, y = 210..1460, r -> 3620)
      {width: 140, height: 1250, xOffset: 0, yOffset: -200, color: '#3B4450'},
      // Angled switchback deflector ramp guiding vehicle LEFT onto lower road (x = 2760..3580, r -> 4440)
      {
        width: 820,
        height: 110,
        xOffset: -860,
        yOffset: 680,
        angle: -22,
        color: '#B8AD98',
      },
      // Intermediate ceiling overhang baffle in middle of lower tunnel (x = 800..2000, y = 830..940, r -> 5640)
      {
        width: 1200,
        height: 110,
        xOffset: -3640,
        yOffset: 420,
        color: '#B8AD98',
      },
      // Lower return road heading LEFT back underneath the upper shelf: x = -1300..3620 at y = 1260 (r -> 10560)
      {
        width: 4920,
        height: 220,
        xOffset: -6940,
        yOffset: 850,
      },
      // Far-left backstop past finish at x = -1360..-1220 (r -> 10700)
      {
        width: 140,
        height: 600,
        xOffset: -11920,
        yOffset: 470,
        color: '#3B4450',
      },
      // Upper-left retaining wall at x = -340..-200, y = 70..530
      {
        width: 140,
        height: 460,
        xOffset: -11040,
        yOffset: -340,
        color: '#3B4450',
      },
    ],
  },
  playerStart: {x: 350, y: -250}, // screen y = +250 cleanly above upper shelf y = 410
  end: {x: -600, y: 1260, active: true, goesLeft: true, minY: 920},
  requirements: {blocks: 1, wheels: -1, engines: -1, other: -1},
  contactBlocks: [],
};

const COURSE_307_SPEC: BuilderCourseSpec = {
  courseNumber: 7,
  terrain: {
    x: -200,
    y: 0,
    blocks: [
      // Main workshop floor: -200 .. 2800 at y = 0 (r -> 2800)
      {width: 3000, height: 220},
      // Solid vertical blocking wall at x = 1370..1418, y = -340..0! (r -> 2848)
      {
        width: 48,
        height: 340,
        xOffset: -1430,
        yOffset: -340,
        color: '#495360',
      },
      // Left boundary wall at x = -340..-200 (r -> 2988)
      {width: 140, height: 600, xOffset: -3188, yOffset: -450, color: '#3B4450'},
      // Right boundary wall at x = 2660..2800
      {width: 140, height: 600, xOffset: -328, yOffset: -450, color: '#3B4450'},
    ],
  },
  playerStart: {x: 450, y: 250}, // screen y = -250 cleanly above y = 0 floor
  end: {x: 2400, y: 10000, active: false}, // Offscreen end is NOT a goal — ONLY touching button wins!
  requirements: {blocks: 1, wheels: 2, engines: 1, other: 1},
  button: {
    x: 1580,
    y: -16,
    width: 112,
    height: 34,
  },
  contactBlocks: [
    {
      id: 'c307_button_win',
      x: 1524,
      y: -46,
      width: 112,
      height: 52,
      kind: 'win',
      target: 'chassis',
    },
  ],
};

const COURSE_308_SPEC: BuilderCourseSpec = {
  courseNumber: 8,
  terrain: {
    x: -200,
    y: 0,
    blocks: [
      // Starting loading bay under pipe dispenser (x = 870): -200 .. 1500 at y = 0
      {width: 1700, height: 220},
      // Bumpy roller section 1: 1500 .. 3000
      {
        width: 1500,
        height: 220,
        curvePoints: [
          {x: 0, y: 110},
          {x: 300, y: 80},
          {x: 600, y: 136},
          {x: 900, y: 84},
          {x: 1200, y: 140},
          {x: 1500, y: 135},
        ],
      },
      // Bumpy roller section 2 leading to platform chasm: 3000 .. 4450 (exit top at y = 210)
      {
        width: 1450,
        height: 220,
        yOffset: 25,
        curvePoints: [
          {x: 0, y: 110},
          {x: 360, y: 148},
          {x: 720, y: 108},
          {x: 1100, y: 155},
          {x: 1450, y: 185},
        ],
      },
      // Clean transition gap: 4450 .. 4495
      {width: 45, height: 200, isGap: true},
      // MOVING VERTICAL PLATFORM 1: 380×200 at x = 4495..4875 (yTravel: -100, travelTime: 10000, delay: 0)
      {
        width: 380,
        height: 200,
        yOffset: 210,
        moves: true,
        yTravel: -100,
        travelTime: 10000,
        delay: 0,
        color: THEME.teal,
      },
      // Gap between Platform 1 & Platform 2: 4875 .. 4920
      {width: 45, height: 200, isGap: true},
      // MOVING VERTICAL PLATFORM 2: 380×200 at x = 4920..5300 (yTravel: -200, travelTime: 10000, delay: 10)
      {
        width: 380,
        height: 200,
        yOffset: 220,
        moves: true,
        yTravel: -200,
        travelTime: 10000,
        delay: 10,
        color: THEME.cobalt,
      },
      // Gap between Platform 2 & Platform 3: 5300 .. 5345
      {width: 45, height: 200, isGap: true},
      // MOVING VERTICAL PLATFORM 3: 380×200 at x = 5345..5725 (yTravel: -200, travelTime: 10000, delay: 2000)
      {
        width: 380,
        height: 200,
        yOffset: 220,
        moves: true,
        yTravel: -200,
        travelTime: 10000,
        delay: 2000,
        color: THEME.sage,
      },
      // Gap into far landing road: 5725 .. 5770
      {width: 45, height: 200, isGap: true},
      // Far landing approach leading to catcher trough: 5770 .. 7480 (top y = 220 -> 310)
      {
        width: 1710,
        height: 220,
        yOffset: 110,
        curvePoints: [
          {x: 0, y: 110},
          {x: 500, y: 115},
          {x: 1100, y: 130},
          {x: 1500, y: 160},
          {x: 1710, y: 200},
        ],
      },
      // Catcher Basin Floor (x = 7480 .. 8240, floor at y = 310)
      {width: 760, height: 180, yOffset: 310, color: '#2E9E76'},
      // Far-right tall retaining wall of catcher trough (x = 8240..8400, r -> 8400)
      {width: 160, height: 640, yOffset: -150, color: '#3B4450'},
      // Left boundary wall at x = -340..-200
      {width: 140, height: 640, xOffset: -8740, yOffset: -480, color: '#3B4450'},
    ],
  },
  playerStart: {x: 450, y: 250}, // screen y = -250 cleanly above y = 0 floor
  end: {x: 7860, y: 250, active: false}, // ONLY a dispensed sphere inside catcher wins!
  requirements: {blocks: 1, wheels: 2, engines: 1, other: 1},
  breakThreshold: 30,
  dispenser: {
    x: 870,
    y: -310,
    count: 20,
    intervalMs: 2000,
    startDelayMs: 1000,
    radius: 28,
    restitution: 0.4,
  },
  contactBlocks: [
    {
      id: 'c308_catcher_win',
      x: 7500,
      y: 140,
      width: 700,
      height: 190,
      kind: 'win',
      target: 'ball',
    },
    {
      id: 'c308_chasm_lose',
      x: 4350,
      y: 1100,
      width: 1520,
      height: 180,
      kind: 'lose',
      target: 'vehicle',
      reason: 'Tumbled into the moving-platform chasm—time each lift carefully!',
    },
  ],
};

function makeBuilderLevel(
  id: number,
  name: string,
  subtitle: string,
  goalSummary: string,
  introHint: string,
  spec: BuilderCourseSpec,
  achievements: LevelDefinition['achievements'],
  starterBlueprint: Omit<BlueprintPart, 'id'>[],
): LevelDefinition {
  const parsed = parseBuilderTerrain(spec);
  return {
    id,
    campaignId: 'builder',
    campaignIndex: spec.courseNumber,
    name,
    subtitle,
    goalSummary,
    introHint,
    unlimitedInventory: true,
    gridCols: 28,
    gridRows: 20,
    routeDirection: spec.end.goesLeft ? 'left' : 'right',
    worldMinX: parsed.bounds.minX - 180,
    worldWidth: parsed.bounds.maxX + 240,
    deathY: parsed.bounds.maxY + 420,
    spawnX: spec.playerStart.x * BUILDER_SCALE,
    spawnGroundY: -spec.playerStart.y * BUILDER_SCALE + 120,
    inventory: {
      bc_block: 99,
      bc_wheel: 99,
      bc_engine: spec.requirements.engines === 0 ? 0 : 99,
      bc_booster:
        spec.requirements.other === 0 ||
        getBcOtherSpec('bc_booster')!.skipInLevel.includes(spec.courseNumber)
          ? 0
          : 99,
      bc_hook:
        spec.requirements.other === 0 ||
        getBcOtherSpec('bc_hook')!.skipInLevel.includes(spec.courseNumber)
          ? 0
          : 99,
      bc_steed:
        spec.requirements.other === 0 ||
        getBcOtherSpec('bc_steed')!.skipInLevel.includes(spec.courseNumber)
          ? 0
          : 99,
      bc_guard:
        spec.requirements.other === 0 ||
        getBcOtherSpec('bc_guard')!.skipInLevel.includes(spec.courseNumber)
          ? 0
          : 99,
      bc_hinge:
        spec.requirements.other === 0 ||
        getBcOtherSpec('bc_hinge')!.skipInLevel.includes(spec.courseNumber)
          ? 0
          : 99,
    },
    buildRequirements: [],
    requiresCargoTray: false,
    terrainSpans: [],
    walls: [],
    gears: [],
    barriers: [],
    builderData: spec,
    achievements,
    starterBlueprint,
  };
}

export const BUILDER_CHALLENGES_LEVELS: LevelDefinition[] = [
  makeBuilderLevel(
    301,
    'Smooth Cruise',
    'Assemble a powered craft rover and cruise over rolling curves',
    'Drive across the rolling hills to reach the finish line.',
    'Connect at least 3 blocks, 2 wheels, and 1 engine—no cockpit needed! Use Left/Right (A/D) to cruise to the flag.',
    COURSE_301_SPEC,
    {
      completionText: 'Reach the finish line on Smooth Cruise',
      efficiencyMaxParts: 7,
      efficiencyText: 'Build with 7 or fewer parts',
      masteryText: 'Finish in under 15.0 seconds',
    },
    [
      {type: 'bc_block', variant: 'bc_yellow_bar', col: 10, row: 12, rotation: 0},
      {type: 'bc_block', variant: 'bc_yellow_bar', col: 14, row: 12, rotation: 0},
      {type: 'bc_block', variant: 'bc_yellow_porthole', col: 12, row: 8, rotation: 0},
      {type: 'bc_engine', variant: 'bc_engine_small', col: 9, row: 10, rotation: 0},
      {type: 'bc_wheel', variant: 'bc_wheel_black', col: 9, row: 11, rotation: 0},
      {type: 'bc_wheel', variant: 'bc_wheel_black', col: 15, row: 11, rotation: 0},
    ],
  ),

  makeBuilderLevel(
    302,
    'Gravity Coast',
    'Zero engines allowed—build a smooth gravity soapbox racer!',
    'Coast purely by gravity over the rollers to the finish.',
    'Engines are prohibited here! Wheels freewheel with zero torque, so use big smooth wheels and low balanced blocks to coast.',
    COURSE_302_SPEC,
    {
      completionText: 'Coast across the finish line with 0 engines',
      efficiencyMaxParts: 6,
      efficiencyText: 'Build with 6 or fewer parts',
      masteryText: 'Finish in under 16.0 seconds',
    },
    [
      {type: 'bc_block', variant: 'bc_yellow_bar', col: 10, row: 12, rotation: 0},
      {type: 'bc_block', variant: 'bc_yellow_bar', col: 14, row: 12, rotation: 0},
      {type: 'bc_block', variant: 'bc_green_block', col: 10, row: 9, rotation: 0},
      {type: 'bc_block', variant: 'bc_coral_tri', col: 13, row: 10, rotation: 0},
      {type: 'bc_wheel', variant: 'bc_wheel_bigred', col: 9, row: 11, rotation: 0},
      {type: 'bc_wheel', variant: 'bc_wheel_bigred', col: 15, row: 11, rotation: 0},
    ],
  ),

  makeBuilderLevel(
    303,
    'Canyon Leap',
    'Build speed down the slope and rocket across a 2000px abyss!',
    'Boost off the curved launch ramp to clear the canyon abyss.',
    'Attach a Rocket Booster from the OTHER tab! Drive down the ramp, hold Up/W (or Space) at the upward curve, and land on the far shelf.',
    COURSE_303_SPEC,
    {
      completionText: 'Clear the abyss and reach the far finish flag',
      efficiencyMaxParts: 7,
      efficiencyText: 'Build with 7 or fewer parts',
      masteryText: 'Finish in under 14.0 seconds',
    },
    [
      {type: 'bc_block', variant: 'bc_coral_bar', col: 10, row: 12, rotation: 0},
      {type: 'bc_block', variant: 'bc_blue_bar', col: 15, row: 12, rotation: 0},
      {type: 'bc_block', variant: 'bc_green_block', col: 12, row: 9, rotation: 0},
      {type: 'bc_engine', variant: 'bc_engine_big', col: 15, row: 9, rotation: 0},
      {type: 'bc_booster', col: 8, row: 9, rotation: 0},
      {type: 'bc_wheel', variant: 'bc_wheel_biggreen', col: 9.5, row: 11.5, rotation: 0},
      {type: 'bc_wheel', variant: 'bc_wheel_biggreen', col: 15.5, row: 11.5, rotation: 0},
    ],
  ),

  makeBuilderLevel(
    304,
    'Pond Slingshot',
    'Latch your Tow Hook, pull the elastic taut, and launch the toy glider!',
    'Pull the slingshot LEFT and press Space to launch the glider over the pond.',
    'Mount the Tow Hook on the right nose of your heavy tractor! Drive right to latch, reverse LEFT to stretch the bands, then press Space (or Release).',
    COURSE_304_SPEC,
    {
      completionText: 'Launch the toy glider across the pond past the flag',
      efficiencyMaxParts: 10,
      efficiencyText: 'Build with 10 or fewer parts',
      masteryText: 'Complete in under 18.0 seconds',
    },
    [
      {type: 'bc_block', variant: 'bc_coral_bar', col: 8, row: 12, rotation: 0},
      {type: 'bc_block', variant: 'bc_coral_bar', col: 13, row: 12, rotation: 0},
      {type: 'bc_block', variant: 'bc_green_block', col: 10, row: 9, rotation: 0},
      {type: 'bc_block', variant: 'bc_blue_dial', col: 13, row: 10, rotation: 0},
      {type: 'bc_block', variant: 'bc_checker_sq', col: 15, row: 10, rotation: 0},
      {type: 'bc_engine', variant: 'bc_engine_big', col: 7, row: 9, rotation: 0},
      {type: 'bc_hook', col: 17, row: 10, rotation: 0},
      {type: 'bc_wheel', variant: 'bc_wheel_black', col: 7, row: 11.5, rotation: 0},
      {type: 'bc_wheel', variant: 'bc_wheel_black', col: 11.5, row: 11.5, rotation: 0},
      {type: 'bc_wheel', variant: 'bc_wheel_black', col: 16, row: 11.5, rotation: 0},
    ],
  ),

  makeBuilderLevel(
    305,
    'Tilt & Topple',
    'Build a tall jousting rig and knock the sparring automaton’s head onto the floor!',
    'Knock the automaton’s detachable head down to the arena floor.',
    'Driving past does not win! Build a tall forward lance or guard arm to knock the wooden automaton’s armored head onto the floor.',
    COURSE_305_SPEC,
    {
      completionText: 'Knock the automaton’s head onto the floor sensor',
      efficiencyMaxParts: 8,
      efficiencyText: 'Build with 8 or fewer parts',
      masteryText: 'Topple the head in under 12.0 seconds',
    },
    [
      {type: 'bc_block', variant: 'bc_coral_bar', col: 10, row: 13, rotation: 0},
      {type: 'bc_block', variant: 'bc_coral_bar', col: 15, row: 13, rotation: 0},
      {type: 'bc_block', variant: 'bc_arch_pillar', col: 14, row: 8, rotation: 0},
      {type: 'bc_block', variant: 'bc_coral_bar', col: 18, row: 8, rotation: 0},
      {type: 'bc_engine', variant: 'bc_engine_big', col: 11, row: 10, rotation: 0},
      {type: 'bc_guard', col: 18, row: 9, rotation: 0},
      {type: 'bc_wheel', variant: 'bc_wheel_bigred', col: 9.5, row: 12, rotation: 0},
      {type: 'bc_wheel', variant: 'bc_wheel_bigred', col: 16.5, row: 12, rotation: 0},
    ],
  ),

  makeBuilderLevel(
    306,
    'Hairpin Switchback',
    'Drop around the opposing wall dogleg and reverse LEFT beneath the overhang!',
    'Navigate the hairpin switchback and reach the far-left lower finish.',
    'Drive right off the top shelf, drop down the angled wall chute, then drive LEFT underneath the overhang all the way to the left flag!',
    COURSE_306_SPEC,
    {
      completionText: 'Navigate the switchback and cross the far-left finish',
      efficiencyMaxParts: 6,
      efficiencyText: 'Build with 6 or fewer parts',
      masteryText: 'Complete in under 20.0 seconds',
    },
    [
      {type: 'bc_block', variant: 'bc_yellow_bar', col: 10, row: 12, rotation: 0},
      {type: 'bc_block', variant: 'bc_yellow_bar', col: 14, row: 12, rotation: 0},
      {type: 'bc_block', variant: 'bc_blue_dial', col: 13, row: 10, rotation: 0},
      {type: 'bc_engine', variant: 'bc_engine_small', col: 10, row: 10, rotation: 0},
      {type: 'bc_wheel', variant: 'bc_wheel_red', col: 9.5, row: 11.5, rotation: 0},
      {type: 'bc_wheel', variant: 'bc_wheel_red', col: 15.5, row: 11.5, rotation: 0},
    ],
  ),

  makeBuilderLevel(
    307,
    'Over the Wall',
    'Build an articulated Pivot Hinge arm to reach over the wall and push the button!',
    'Reach over the tall blocking wall and press the red floor button.',
    'Place a Pivot Hinge connecting a tall mast to a separate swinging arm! Drive up to the wall so the hinged arm swings over and presses the red button.',
    COURSE_307_SPEC,
    {
      completionText: 'Press the red push-button behind the wall',
      efficiencyMaxParts: 11,
      efficiencyText: 'Build with 11 or fewer parts',
      masteryText: 'Press the button in under 12.0 seconds',
    },
    [
      // Body 0: Drive base + 10-cell tall vertical mast
      {type: 'bc_block', variant: 'bc_coral_bar', col: 10, row: 14, rotation: 0},
      {type: 'bc_block', variant: 'bc_coral_bar', col: 15, row: 14, rotation: 0},
      {type: 'bc_block', variant: 'bc_vert_strip', col: 14, row: 9, rotation: 0},
      {type: 'bc_block', variant: 'bc_vert_strip', col: 14, row: 4, rotation: 0},
      {type: 'bc_engine', variant: 'bc_engine_small', col: 10, row: 12, rotation: 0},
      {type: 'bc_wheel', variant: 'bc_wheel_black', col: 9.5, row: 13.5, rotation: 0},
      {type: 'bc_wheel', variant: 'bc_wheel_black', col: 16.5, row: 13.5, rotation: 0},
      // Pivot Hinge joining Body 0 mast to Body 1 swinging arm!
      {type: 'bc_hinge', col: 14, row: 2, rotation: 0},
      // Body 1: Articulated weighted boom arm reaching over the wall
      {type: 'bc_block', variant: 'bc_coral_bar', col: 16, row: 2, rotation: 0},
      {type: 'bc_block', variant: 'bc_coral_bar', col: 21, row: 2, rotation: 0},
      {type: 'bc_block', variant: 'bc_yellow_bar', col: 21, row: 3, rotation: 0},
    ],
  ),

  makeBuilderLevel(
    308,
    'Parcel Pipeline',
    'Catch wooden spheres from the pipe and carry one across 3 moving lifts!',
    'Deliver at least 1 dispensed wooden sphere into the far-right catcher basin.',
    'Build an open-top cradle to catch spheres under the overhead pipe, then time the 3 moving vertical platforms and tip a sphere into the basin!',
    COURSE_308_SPEC,
    {
      completionText: 'Deliver at least one wooden sphere into the catcher basin',
      efficiencyMaxParts: 11,
      efficiencyText: 'Build with 11 or fewer parts',
      masteryText: 'Complete in under 45.0 seconds',
    },
    [
      {type: 'bc_block', variant: 'bc_coral_bar', col: 8, row: 14, rotation: 0},
      {type: 'bc_block', variant: 'bc_coral_bar', col: 13, row: 14, rotation: 0},
      {type: 'bc_block', variant: 'bc_blue_bar', col: 18, row: 14, rotation: 0},
      {type: 'bc_block', variant: 'bc_vert_strip', col: 8, row: 9, rotation: 0},
      {type: 'bc_block', variant: 'bc_vert_strip', col: 18, row: 9, rotation: 0},
      {type: 'bc_engine', variant: 'bc_engine_big', col: 19, row: 11, rotation: 0},
      {type: 'bc_booster', col: 4, row: 11, rotation: 0},
      {type: 'bc_wheel', variant: 'bc_wheel_biggreen', col: 8, row: 13.5, rotation: 0},
      {type: 'bc_wheel', variant: 'bc_wheel_biggreen', col: 13, row: 13.5, rotation: 0},
      {type: 'bc_wheel', variant: 'bc_wheel_biggreen', col: 18, row: 13.5, rotation: 0},
    ],
  ),
];
