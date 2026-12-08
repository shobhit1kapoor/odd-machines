import {FINE_SUBDIV, getConfig} from './constants';
import {
  BlueprintPart,
  LevelDefinition,
  PartType,
  PartVariant,
  RotationDeg,
} from './gameTypes';
import {
  findLevelById,
  getLevelById,
  getLevelGridSize,
  getPartFootprint,
  isPartRotatable,
  isValidVariantForType,
  PART_ORDER,
} from './levels';
import {validateBlueprint} from './physicsEngine';

export const BLUEPRINT_SCHEMA = 'odd-machines-blueprint' as const;
export const BLUEPRINT_VERSION = 2 as const;

export interface ExportedBlueprintPart {
  type: PartType;
  variant?: PartVariant;
  gx: number;
  gy: number;
  rotation: RotationDeg;
  w?: number;
  h?: number;
}

export interface BlueprintExportV2 {
  schema: typeof BLUEPRINT_SCHEMA;
  version: typeof BLUEPRINT_VERSION;
  gridCols: number;
  gridRows: number;
  level: number;
  parts: ExportedBlueprintPart[];
}

export type BlueprintImportResult =
  | {ok: true; parts: BlueprintPart[]; level: number; migratedFromV1?: boolean}
  | {ok: false; error: string};

const VALID_PART_TYPES = new Set<string>(PART_ORDER);
const VALID_ROTATIONS = new Set<number>([0, 90, 180, 270]);

/**
 * Lossless one-time migration of legacy v1 (7×5) blueprints onto the v2 (28×20) fine grid:
 * multiplies gx*4, gy*4 and stores explicit w=4, h=4 so legacy custom builds keep
 * exact world geometry, connectivity, and skin!
 */
export function migrateLegacyPartsV1ToV2(
  parts: BlueprintPart[],
): BlueprintPart[] {
  const cols = getConfig('gridCols') as number;
  const rows = getConfig('gridRows') as number;
  return parts.map((p) => {
    const col = Math.max(
      0,
      Math.min(cols - FINE_SUBDIV, Math.round(p.col * FINE_SUBDIV)),
    );
    const row = Math.max(
      0,
      Math.min(rows - FINE_SUBDIV, Math.round(p.row * FINE_SUBDIV)),
    );
    return {
      ...p,
      col,
      row,
      w: FINE_SUBDIV,
      h: FINE_SUBDIV,
    };
  });
}

export function buildBlueprintExport(
  levelId: number,
  parts: BlueprintPart[],
): BlueprintExportV2 {
  const level = getLevelById(levelId);
  const baseGrid = getLevelGridSize(level);
  let gridCols = baseGrid.cols;
  let gridRows = baseGrid.rows;
  if ((level.isSandbox || level.expandableWorkbench) && parts.length > 0) {
    let minCol = 0;
    let maxCol = baseGrid.cols;
    let minRow = 0;
    let maxRow = baseGrid.rows;
    for (const p of parts) {
      const rot = isPartRotatable(p.type, p.variant) ? p.rotation : 0;
      const fp = getPartFootprint(p.type, p.variant, rot, p.w, p.h);
      if (p.col < minCol) minCol = Math.floor(p.col);
      if (p.col + fp.w > maxCol) maxCol = Math.ceil(p.col + fp.w);
      if (p.row < minRow) minRow = Math.floor(p.row);
      if (p.row + fp.h > maxRow) maxRow = Math.ceil(p.row + fp.h);
    }
    gridCols = Math.max(baseGrid.cols, maxCol - minCol);
    gridRows = Math.max(baseGrid.rows, maxRow - minRow);
  }
  const sorted = [...parts].sort((a, b) => {
    if (a.row !== b.row) return a.row - b.row;
    if (a.col !== b.col) return a.col - b.col;
    return a.type.localeCompare(b.type);
  });

  return {
    schema: BLUEPRINT_SCHEMA,
    version: BLUEPRINT_VERSION,
    gridCols,
    gridRows,
    level: levelId,
    parts: sorted.map((p) => {
      const rot = isPartRotatable(p.type, p.variant) ? p.rotation : 0;
      const fp = getPartFootprint(p.type, p.variant, rot, p.w, p.h);
      return {
        type: p.type,
        ...(p.variant ? {variant: p.variant} : {}),
        gx: p.col,
        gy: p.row,
        rotation: rot,
        w: fp.w,
        h: fp.h,
      };
    }),
  };
}

export function serializeBlueprintExport(
  levelId: number,
  parts: BlueprintPart[],
): string {
  return JSON.stringify(buildBlueprintExport(levelId, parts), null, 2);
}

export function getBlueprintFilename(levelId: number): string {
  const lvl = getLevelById(levelId);
  if (lvl.campaignId === 'free_play') {
    return 'odd-machines-free-play.json';
  }
  if (lvl.campaignId === 'contraption_trials_w1') {
    return `odd-machines-trials-w1-${lvl.campaignIndex}.json`;
  }
  if (lvl.campaignId === 'builder') {
    return `odd-machines-builder-${lvl.campaignIndex}.json`;
  }
  return `odd-machines-level-${lvl.id}.json`;
}

/**
 * Parses and validates an imported blueprint JSON string against the active level.
 * Supports BOTH version 2 (28×20 campaign / 64×40 sandbox) AND lossless migration from legacy v1 (7×5).
 * Respects unlimitedInventory on Free Play Sandbox!
 */
export function parseAndValidateBlueprintImport(
  rawJson: string,
  activeLevel: LevelDefinition,
  makeId: () => string,
): BlueprintImportResult {
  const trimmed = rawJson.trim();
  if (!trimmed) {
    return {ok: false, error: 'Paste or upload a blueprint JSON file first.'};
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return {
      ok: false,
      error: 'Invalid JSON syntax. Check that the full blueprint text was pasted.',
    };
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return {
      ok: false,
      error: 'Blueprint file must be a JSON object.',
    };
  }

  const obj = parsed as Record<string, unknown>;

  if (obj.schema !== BLUEPRINT_SCHEMA) {
    return {
      ok: false,
      error: `Unrecognized blueprint schema (expected "${BLUEPRINT_SCHEMA}").`,
    };
  }

  const version = obj.version;
  if (version !== 1 && version !== 2) {
    return {
      ok: false,
      error: `Unsupported blueprint version "${String(version)}" (supported: version 1 or 2).`,
    };
  }

  if (typeof obj.level !== 'number' || !Number.isInteger(obj.level)) {
    return {
      ok: false,
      error: 'Blueprint has an invalid course level ID.',
    };
  }

  const targetLvl = findLevelById(obj.level);
  if (!targetLvl) {
    return {
      ok: false,
      error: `Blueprint references unknown course ID ${obj.level}.`,
    };
  }

  // Free Play Sandbox and expandable unlimited workbenches can also import any campaign blueprint seamlessly!
  if (
    obj.level !== activeLevel.id &&
    !activeLevel.isSandbox &&
    !activeLevel.expandableWorkbench
  ) {
    return {
      ok: false,
      error: `This blueprint is for ${targetLvl.campaignIndex}. ${targetLvl.name}, not ${activeLevel.campaignIndex}. ${activeLevel.name}. Switch courses to import it.`,
    };
  }

  if (!Array.isArray(obj.parts) || obj.parts.length === 0) {
    return {
      ok: false,
      error: 'Blueprint must contain a non-empty "parts" array.',
    };
  }

  const {cols: gridCols, rows: gridRows} = getLevelGridSize(activeLevel);
  const maxCols = version === 1 ? 7 : gridCols;
  const maxRows = version === 1 ? 5 : gridRows;

  const converted: BlueprintPart[] = [];

  for (let i = 0; i < obj.parts.length; i++) {
    const item = obj.parts[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return {ok: false, error: `Part #${i + 1} is malformed.`};
    }
    const rec = item as Record<string, unknown>;
    if (typeof rec.type !== 'string' || !VALID_PART_TYPES.has(rec.type)) {
      return {
        ok: false,
        error: `Part #${i + 1} has an unknown part type "${String(rec.type)}".`,
      };
    }
    const allowHalf = rec.type === 'bc_wheel';
    const unboundedSandbox =
      Boolean(activeLevel.isSandbox || activeLevel.expandableWorkbench) &&
      version === 2;
    const isValidCoord = (v: unknown, max: number): v is number => {
      if (typeof v !== 'number' || !Number.isFinite(v)) return false;
      const validStep = allowHalf
        ? Math.abs(v * 2 - Math.round(v * 2)) < 1e-4
        : Number.isInteger(v);
      if (!validStep) return false;
      if (unboundedSandbox) {
        return v >= -10000 && v <= 10000;
      }
      return v >= 0 && v < max;
    };

    const gx = rec.gx;
    const gy = rec.gy;

    if (!isValidCoord(gx, maxCols)) {
      return {
        ok: false,
        error: unboundedSandbox
          ? `Part #${i + 1} (${rec.type}) has invalid gx=${String(gx)}.`
          : `Part #${i + 1} (${rec.type}) has out-of-bounds gx=${String(gx)} (allowed 0–${maxCols - 1}).`,
      };
    }
    if (!isValidCoord(gy, maxRows)) {
      return {
        ok: false,
        error: unboundedSandbox
          ? `Part #${i + 1} (${rec.type}) has invalid gy=${String(gy)}.`
          : `Part #${i + 1} (${rec.type}) has out-of-bounds gy=${String(gy)} (allowed 0–${maxRows - 1}).`,
      };
    }
    if (
      typeof rec.rotation !== 'number' ||
      !VALID_ROTATIONS.has(rec.rotation)
    ) {
      return {
        ok: false,
        error: `Part #${i + 1} (${rec.type}) has invalid rotation "${String(rec.rotation)}" (allowed 0, 90, 180, 270).`,
      };
    }

    const partType = rec.type as PartType;
    let parsedVariant: PartVariant | undefined = undefined;
    if (rec.variant !== undefined) {
      if (!isValidVariantForType(partType, rec.variant)) {
        return {
          ok: false,
          error: `Part #${i + 1} (${partType}) has invalid variant "${String(rec.variant)}".`,
        };
      }
      parsedVariant = rec.variant;
    }

    const rot = isPartRotatable(partType, parsedVariant)
      ? (rec.rotation as RotationDeg)
      : 0;

    if (version === 1) {
      converted.push({
        id: makeId(),
        type: partType,
        ...(parsedVariant ? {variant: parsedVariant} : {}),
        col: gx * FINE_SUBDIV,
        row: gy * FINE_SUBDIV,
        rotation: rot,
        w: FINE_SUBDIV,
        h: FINE_SUBDIV,
      });
    } else {
      let explicitW: number | undefined;
      let explicitH: number | undefined;
      if (rec.w !== undefined || rec.h !== undefined) {
        const maxDimW = unboundedSandbox ? 64 : gridCols;
        const maxDimH = unboundedSandbox ? 64 : gridRows;
        const validDim = (d: unknown, max: number): d is number =>
          typeof d === 'number' &&
          Number.isFinite(d) &&
          (partType === 'bc_wheel' ? d > 0.5 : Number.isInteger(d) && d >= 1) &&
          d <= max;
        if (!validDim(rec.w, maxDimW) || !validDim(rec.h, maxDimH)) {
          return {
            ok: false,
            error: `Part #${i + 1} (${partType}) has invalid w/h dimensions.`,
          };
        }
        if (partType !== 'bc_wheel') {
          explicitW = rec.w;
          explicitH = rec.h;
        }
      }

      const fp = getPartFootprint(
        partType,
        parsedVariant,
        rot,
        explicitW,
        explicitH,
      );
      const epsB = partType === 'bc_wheel' ? 0.05 : 0;
      if (
        !unboundedSandbox &&
        (gx + fp.w > gridCols + epsB || gy + fp.h > gridRows + epsB)
      ) {
        return {
          ok: false,
          error: `Part #${i + 1} (${partType}) extends outside the ${gridCols}×${gridRows} grid.`,
        };
      }

      const defaultFp = getPartFootprint(partType, parsedVariant, rot);
      const keepExplicit =
        explicitW !== undefined &&
        explicitH !== undefined &&
        (explicitW !== defaultFp.w || explicitH !== defaultFp.h);

      converted.push({
        id: makeId(),
        type: partType,
        ...(parsedVariant ? {variant: parsedVariant} : {}),
        col: gx,
        row: gy,
        rotation: rot,
        ...(keepExplicit ? {w: explicitW, h: explicitH} : {}),
      });
    }
  }

  const check = validateBlueprint(converted, activeLevel);
  if (!check.valid) {
    return {
      ok: false,
      error:
        check.warnings[0] ??
        'Imported blueprint failed structural, overlap, or inventory validation.',
    };
  }

  return {
    ok: true,
    parts: converted,
    level: obj.level,
    migratedFromV1: version === 1,
  };
}
