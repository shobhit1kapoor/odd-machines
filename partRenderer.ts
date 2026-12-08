import {getBcWheelDiameterCells} from './builderChallengesData';
import {MAJOR_CELL_PX} from './constants';
import {
  BcBlockVariant,
  BcEngineVariant,
  BcWheelVariant,
  BeamVariant,
  BoosterVariant,
  PartType,
  PartVariant,
  PrincessPavilionSpawn,
  RotationDeg,
  SimBeastBoss,
  SimBossGate,
  SimEnemy,
  WheelVariant,
} from './gameTypes';
import {getBasePartFootprint, resolvePartVariant} from './levels';
import {WHEEL_MAX_COMPRESS, WHEEL_MAX_DROOP} from './physicsEngine';

const FINE_PX = MAJOR_CELL_PX / 4; // 14px per fine cell

export interface PartEyeState {
  boosting: boolean;
  airborne: boolean;
  wobble: number;
  blinking: boolean;
  celebrate: boolean;
  driveDir: number;
  hpRatio?: number;
  hitFlash?: number;
  reducedMotion?: boolean;
}

export interface PartVisualOptions {
  variant?: PartVariant;
  rotationDeg?: RotationDeg;
  /** Optional explicit fine-grid footprint override (used for legacy v1->v2 migrated parts). */
  footprintW?: number;
  footprintH?: number;
  wheelSpin?: number;
  wheelCompression?: number;
  wheelSuspensionOffset?: number;
  wheelAxleMounted?: boolean;
  showWheelStrut?: boolean;
  showBoosterArrow?: boolean;
  showLoadedCell?: boolean;
  boosting?: boolean;
  driveInput?: number;
  hopperAnim?: number;
  timeSec?: number;
  reducedMotion?: boolean;
  eyeState?: PartEyeState;
  alpha?: number;
  renderSize?: number;
}

/**
 * Odd Machines flat matte thin-line craft palette.
 * Strictly flat fills — zero gradients, bevels, drop shadows, or metallic clutter.
 */
const CRAFT = {
  cream: '#FBF6EA',
  green: '#3E966C',
  blue: '#4E82B8',
  coral: '#E45B49',
  coralDark: '#C44332',
  yellow: '#F2B938',
  wood: '#D9B166',
  ink: '#1E1E1E',
  slate: '#495360',
  slateLight: '#7A8594',
  teal: '#2B8F8B',
  tealLight: '#58C4BE',
  cellAqua: '#38D4CF',
  cellHighlight: '#A3F3EE',
  white: '#FFFFFF',
} as const;

function getLocalStrokeWidth(renderSize = 56): number {
  const safeSize = Math.max(24, Number.isFinite(renderSize) ? renderSize : 56);
  const targetCssPx = Math.max(1.15, safeSize * 0.02);
  const scale = safeSize / 56;
  return Math.max(1.15, Math.min(2.2, targetCssPx / scale));
}

function seededNoise(seed: number, index: number): number {
  const x = Math.sin(seed * 127.1 + index * 311.7) * 43758.5453123;
  const frac = x - Math.floor(x);
  return frac * 2 - 1;
}

function applyInkStroke(ctx: CanvasRenderingContext2D, lw: number) {
  ctx.strokeStyle = CRAFT.ink;
  ctx.lineWidth = lw;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
}

function traceCraftPoly(
  ctx: CanvasRenderingContext2D,
  pts: readonly [number, number][],
  seed: number,
  jitterFactor = 0.011,
  bowFactor = 0.01,
) {
  const n = pts.length;
  if (n < 3) return;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < n; i++) {
    const [px, py] = pts[i];
    if (px < minX) minX = px;
    if (px > maxX) maxX = px;
    if (py < minY) minY = py;
    if (py > maxY) maxY = py;
  }
  const span = Math.max(10, Math.min(56, Math.max(maxX - minX, maxY - minY)));
  const jAmt = span * jitterFactor;

  const jittered: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const jx = seededNoise(seed, i * 2 + 1) * jAmt;
    const jy = seededNoise(seed, i * 2 + 2) * jAmt;
    jittered.push([pts[i][0] + jx, pts[i][1] + jy]);
  }

  ctx.beginPath();
  ctx.moveTo(jittered[0][0], jittered[0][1]);
  for (let i = 0; i < n; i++) {
    const p0 = jittered[i];
    const p1 = jittered[(i + 1) % n];
    const dx = p1[0] - p0[0];
    const dy = p1[1] - p0[1];
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const bow =
      seededNoise(seed + 41, i * 3 + 7) * Math.min(len, 42) * bowFactor;
    const cx = (p0[0] + p1[0]) * 0.5 + nx * bow;
    const cy = (p0[1] + p1[1]) * 0.5 + ny * bow;
    ctx.quadraticCurveTo(cx, cy, p1[0], p1[1]);
  }
  ctx.closePath();
}

function traceCraftRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  seed: number,
  jitterFactor = 0.009,
) {
  traceCraftPoly(
    ctx,
    [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ],
    seed,
    jitterFactor,
    0.009,
  );
}

function traceCraftLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  seed: number,
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const bow = seededNoise(seed, 5) * Math.min(len, 40) * 0.012;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.quadraticCurveTo(
    (x1 + x2) * 0.5 + nx * bow,
    (y1 + y2) * 0.5 + ny * bow,
    x2,
    y2,
  );
}

function traceCraftCircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  seed: number,
  segments = 16,
  wobble = 0.012,
) {
  const safeR = Math.max(0.5, radius);
  const pts: [number, number][] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const r = safeR * (1 + seededNoise(seed, i + 1) * wobble);
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  const last = pts[segments - 1];
  const first = pts[0];
  ctx.beginPath();
  ctx.moveTo((last[0] + first[0]) * 0.5, (last[1] + first[1]) * 0.5);
  for (let i = 0; i < segments; i++) {
    const curr = pts[i];
    const next = pts[(i + 1) % segments];
    ctx.quadraticCurveTo(
      curr[0],
      curr[1],
      (curr[0] + next[0]) * 0.5,
      (curr[1] + next[1]) * 0.5,
    );
  }
  ctx.closePath();
}

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function traceGearOutline(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  teeth: number,
  tipR: number,
  rootR: number,
  seed: number,
) {
  const pts: [number, number][] = [];
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const base = i * step;
    const a0 = base - step * 0.3;
    const a1 = base - step * 0.16;
    const a2 = base + step * 0.16;
    const a3 = base + step * 0.3;
    const rTip = tipR * (1 + seededNoise(seed, i * 2 + 1) * 0.012);
    const rRoot = rootR * (1 + seededNoise(seed, i * 2 + 2) * 0.01);
    pts.push([cx + Math.cos(a0) * rRoot, cy + Math.sin(a0) * rRoot]);
    pts.push([cx + Math.cos(a1) * rTip, cy + Math.sin(a1) * rTip]);
    pts.push([cx + Math.cos(a2) * rTip, cy + Math.sin(a2) * rTip]);
    pts.push([cx + Math.cos(a3) * rRoot, cy + Math.sin(a3) * rRoot]);
  }
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.closePath();
}

// ============================================================================
// COLLECTIBLE COIN VISUAL (Campaign 2 Flat-Matte Thin-Line Gold Coin)
// ============================================================================

export function drawCoinVisual(
  ctx: CanvasRenderingContext2D,
  radius: number,
  timeSec: number,
) {
  const safeR = Math.max(6, radius);
  const pulse = 0.94 + 0.06 * Math.sin(timeSec * 4.5);
  ctx.save();
  ctx.scale(pulse, pulse);
  applyInkStroke(ctx, 2);

  traceCraftCircle(ctx, 0, 0, safeR, 515, 16, 0.012);
  ctx.fillStyle = CRAFT.yellow;
  ctx.fill();
  ctx.stroke();

  traceCraftCircle(ctx, 0, 0, safeR * 0.66, 516, 14, 0.01);
  ctx.fillStyle = CRAFT.cream;
  ctx.fill();
  ctx.stroke();

  const d = safeR * 0.34;
  ctx.beginPath();
  ctx.moveTo(0, -d);
  ctx.lineTo(d * 0.72, 0);
  ctx.lineTo(0, d);
  ctx.lineTo(-d * 0.72, 0);
  ctx.closePath();
  ctx.fillStyle = CRAFT.coral;
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

// ============================================================================
// ENERGY CELL VISUAL
// ============================================================================

export function drawEnergyCellVisual(
  ctx: CanvasRenderingContext2D,
  options: {
    integrity?: number;
    joltFlash?: number;
    timeSec?: number;
    scale?: number;
    renderSize?: number;
  } = {},
) {
  const {
    integrity = 100,
    joltFlash = 0,
    timeSec = 0,
    scale = 1,
    renderSize = 56,
  } = options;
  const lw = getLocalStrokeWidth(renderSize * scale);

  ctx.save();
  if (scale !== 1) ctx.scale(scale, scale);

  const pulse = 0.16 + 0.06 * Math.sin(timeSec * 4.0);
  ctx.fillStyle =
    joltFlash > 0.05
      ? `rgba(228, 91, 73, ${0.34 * joltFlash})`
      : `rgba(56, 212, 207, ${pulse})`;
  ctx.beginPath();
  ctx.arc(0, 0, 19, 0, Math.PI * 2);
  ctx.fill();

  const w = 20;
  const h = 40;
  const halfW = w / 2;
  const halfH = h / 2;

  traceRoundedRect(ctx, -halfW, -halfH + 4, w, h - 8, 5);
  ctx.fillStyle = CRAFT.cellAqua;
  ctx.fill();

  ctx.save();
  traceRoundedRect(ctx, -halfW, -halfH + 4, w, h - 8, 5);
  ctx.clip();
  ctx.fillStyle = CRAFT.cellHighlight;
  ctx.fillRect(-halfW + 3, -halfH + 6, 4.5, h - 12);
  ctx.restore();

  applyInkStroke(ctx, lw);
  traceRoundedRect(ctx, -halfW, -halfH + 4, w, h - 8, 5);
  ctx.stroke();

  traceCraftRect(ctx, -halfW - 1, -halfH, w + 2, 7.5, 301, 0.01);
  ctx.fillStyle = CRAFT.yellow;
  ctx.fill();
  ctx.stroke();

  traceCraftRect(ctx, -halfW - 1, halfH - 7.5, w + 2, 7.5, 302, 0.01);
  ctx.fillStyle = CRAFT.ink;
  ctx.fill();
  ctx.stroke();

  if (integrity < 65) {
    ctx.strokeStyle = CRAFT.coral;
    ctx.lineWidth = lw * 1.15;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-4, -8);
    ctx.lineTo(3, 0);
    ctx.lineTo(-3, 8);
    if (integrity < 35) {
      ctx.moveTo(3, 0);
      ctx.lineTo(6, 4);
    }
    ctx.stroke();
  }

  ctx.restore();
}

// ============================================================================
// 18 BLOCKS FRAME BEAM SKINS — Rendered at TRUE Fine-Grid Footprint Dimensions
// ============================================================================

function drawBeamVariant(
  ctx: CanvasRenderingContext2D,
  variant: BeamVariant,
  rotationDeg: RotationDeg,
  lw: number,
  boxW: number,
  boxH: number,
) {
  ctx.save();
  ctx.rotate((rotationDeg * Math.PI) / 180);
  applyInkStroke(ctx, lw);

  const w = Math.max(10, boxW - 2);
  const h = Math.max(10, boxH - 2);
  const hw = w * 0.5;
  const hh = h * 0.5;

  switch (variant) {
    case 'plain': {
      traceCraftRect(ctx, -hw, -hh, w, h, 11);
      ctx.fillStyle = CRAFT.green;
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'blue_rect': {
      traceCraftRect(ctx, -hw, -hh, w, h, 12);
      ctx.fillStyle = CRAFT.blue;
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'split_rect': {
      traceCraftRect(ctx, -hw, -hh, w, h, 13);
      ctx.fillStyle = CRAFT.blue;
      ctx.fill();

      ctx.save();
      ctx.clip();
      ctx.fillStyle = CRAFT.coral;
      ctx.fillRect(0, -hh - 2, hw + 2, h + 4);
      traceCraftLine(ctx, 0, -hh, 0, hh, 113);
      ctx.stroke();
      ctx.restore();

      traceCraftRect(ctx, -hw, -hh, w, h, 13);
      ctx.stroke();
      break;
    }

    case 'checker': {
      const cells = 3;
      const tileW = w / cells;
      const tileH = h / cells;

      traceCraftRect(ctx, -hw, -hh, w, h, 14);
      ctx.fillStyle = CRAFT.cream;
      ctx.fill();

      ctx.save();
      ctx.clip();
      for (let r = 0; r < cells; r++) {
        for (let c = 0; c < cells; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? CRAFT.ink : CRAFT.cream;
          ctx.fillRect(
            -hw + c * tileW - 0.3,
            -hh + r * tileH - 0.3,
            tileW + 0.6,
            tileH + 0.6,
          );
        }
      }
      ctx.restore();

      applyInkStroke(ctx, lw);
      traceCraftRect(ctx, -hw, -hh, w, h, 14);
      ctx.stroke();
      break;
    }

    case 'green_plank': {
      traceCraftRect(ctx, -hw, -hh, w, h, 15, 0.01);
      ctx.fillStyle = CRAFT.green;
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'blue_plank': {
      traceCraftRect(ctx, -hw, -hh, w, h, 16, 0.009);
      ctx.fillStyle = CRAFT.blue;
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'yellow_plank': {
      traceCraftRect(ctx, -hw, -hh, w, h, 17, 0.008);
      ctx.fillStyle = CRAFT.yellow;
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'coral_plank': {
      traceCraftRect(ctx, -hw, -hh, w, h, 18, 0.008);
      ctx.fillStyle = CRAFT.coral;
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'light_long': {
      // 8×1 Ultralight cream-teal lattice spar (Sandbox)
      traceCraftRect(ctx, -hw, -hh, w, h, 181, 0.006);
      ctx.fillStyle = CRAFT.cream;
      ctx.fill();
      ctx.stroke();

      ctx.save();
      ctx.beginPath();
      const segs = 8;
      const segW = w / segs;
      for (let i = 0; i < segs; i++) {
        const x0 = -hw + i * segW;
        const x1 = x0 + segW;
        ctx.moveTo(x0, i % 2 === 0 ? -hh : hh);
        ctx.lineTo(x1, i % 2 === 0 ? hh : -hh);
      }
      ctx.strokeStyle = CRAFT.teal;
      ctx.lineWidth = Math.max(1.2, lw * 0.9);
      ctx.stroke();
      ctx.restore();

      applyInkStroke(ctx, lw);
      traceCraftRect(ctx, -hw, -hh, w, h, 181, 0.006);
      ctx.stroke();
      break;
    }

    case 'heavy_chassis': {
      // 4×2 Dense charcoal-slate riveted plate (Sandbox)
      traceCraftRect(ctx, -hw, -hh, w, h, 182, 0.007);
      ctx.fillStyle = CRAFT.slate;
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = CRAFT.yellow;
      ctx.fillRect(-hw + 3, -hh + 3, w - 6, 4.5);
      ctx.fillStyle = CRAFT.cream;
      for (const rx of [-hw + 6, 0, hw - 6]) {
        ctx.beginPath();
        ctx.arc(rx, hh - 6, 2.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      break;
    }

    case 'triangle': {
      traceCraftPoly(
        ctx,
        [
          [-hw, -hh],
          [hw, hh],
          [-hw, hh],
        ],
        19,
      );
      ctx.fillStyle = CRAFT.yellow;
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'tall_strip': {
      traceCraftRect(ctx, -hw, -hh, w, h, 20, 0.009);
      ctx.fillStyle = CRAFT.blue;
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'x_brace': {
      traceCraftRect(ctx, -hw, -hh, w, h, 21, 0.008);
      ctx.fillStyle = CRAFT.cream;
      ctx.fill();
      ctx.stroke();

      const pad = Math.min(2, w * 0.14);
      traceCraftLine(ctx, -hw + pad, -hh + pad, hw - pad, hh - pad, 211);
      ctx.stroke();
      traceCraftLine(ctx, hw - pad, -hh + pad, -hw + pad, hh - pad, 212);
      ctx.stroke();
      break;
    }

    case 'coral_tri_badge': {
      traceCraftPoly(
        ctx,
        [
          [-hw, -hh],
          [hw, hh],
          [-hw, hh],
        ],
        22,
      );
      ctx.fillStyle = CRAFT.coral;
      ctx.fill();
      ctx.stroke();

      const rOuter = Math.max(3, Math.min(w, h) * 0.17);
      const bx = -hw * 0.34;
      const by = hh * 0.34;
      traceCraftCircle(ctx, bx, by, rOuter, 221, 12, 0.012);
      ctx.fillStyle = CRAFT.white;
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = CRAFT.ink;
      ctx.beginPath();
      ctx.arc(bx, by, Math.max(1.2, rOuter * 0.44), 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'blue_sq_badge': {
      traceCraftRect(ctx, -hw, -hh, w, h, 23);
      ctx.fillStyle = CRAFT.blue;
      ctx.fill();
      ctx.stroke();

      const rOuter = Math.max(4, Math.min(w, h) * 0.24);
      traceCraftCircle(ctx, 0, 0, rOuter, 231, 14, 0.012);
      ctx.fillStyle = CRAFT.white;
      ctx.fill();
      ctx.stroke();

      traceCraftCircle(ctx, 0, 0, Math.max(2, rOuter * 0.56), 232, 12, 0.012);
      ctx.fillStyle = CRAFT.teal;
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = CRAFT.ink;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(1.1, rOuter * 0.22), 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'diag_green': {
      traceCraftPoly(
        ctx,
        [
          [-hw, -hh],
          [hw, hh],
          [-hw, hh],
        ],
        24,
      );
      ctx.fillStyle = CRAFT.green;
      ctx.fill();

      ctx.save();
      ctx.clip();
      const band = Math.max(5, Math.min(w, h) * 0.24);
      ctx.beginPath();
      ctx.moveTo(-hw - 2, -hh - 2);
      ctx.lineTo(hw + 2, hh + 2);
      ctx.lineTo(hw - band, hh + 2);
      ctx.lineTo(-hw - 2, -hh + band);
      ctx.closePath();
      ctx.fillStyle = CRAFT.ink;
      ctx.fill();
      ctx.restore();

      traceCraftPoly(
        ctx,
        [
          [-hw, -hh],
          [hw, hh],
          [-hw, hh],
        ],
        24,
      );
      ctx.stroke();
      break;
    }

    case 'corner_coral': {
      traceCraftRect(ctx, -hw, -hh, w, h, 25, 0.008);
      ctx.fillStyle = CRAFT.coral;
      ctx.fill();

      ctx.save();
      ctx.clip();
      ctx.beginPath();
      ctx.moveTo(-1, -hh - 1);
      ctx.lineTo(hw + 1, -hh - 1);
      ctx.lineTo(hw + 1, 1);
      ctx.closePath();
      ctx.fillStyle = CRAFT.ink;
      ctx.fill();
      ctx.restore();

      traceCraftRect(ctx, -hw, -hh, w, h, 25, 0.008);
      ctx.stroke();
      break;
    }

    case 'striped': {
      const stripeCount = 5;
      const stripeW = w / stripeCount;

      traceCraftRect(ctx, -hw, -hh, w, h, 26);
      ctx.fillStyle = CRAFT.green;
      ctx.fill();

      ctx.save();
      ctx.clip();
      for (let i = 0; i < stripeCount; i++) {
        ctx.fillStyle = i % 2 === 0 ? CRAFT.green : CRAFT.yellow;
        ctx.fillRect(
          -hw + i * stripeW - 0.3,
          -hh - 1,
          stripeW + 0.6,
          h + 2,
        );
      }
      ctx.lineWidth = lw * 0.85;
      for (let i = 1; i < stripeCount; i++) {
        const sx = -hw + i * stripeW;
        traceCraftLine(ctx, sx, -hh, sx, hh, 260 + i);
        ctx.stroke();
      }
      ctx.restore();

      applyInkStroke(ctx, lw);
      traceCraftRect(ctx, -hw, -hh, w, h, 26);
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}

// ============================================================================
// 9 WHEELS POWERED WHEEL SKINS (6×6 Offroad, 4×4 Large, 2×2 Small)
// ============================================================================

function drawWheelRimVariant(
  ctx: CanvasRenderingContext2D,
  variant: WheelVariant,
  lw: number,
  scaleFactor: number,
) {
  ctx.save();
  if (scaleFactor !== 1) {
    ctx.scale(scaleFactor, scaleFactor);
  }
  const scaledLw = lw / Math.max(0.45, scaleFactor);
  applyInkStroke(ctx, scaledLw);

  switch (variant) {
    case 'offroad': {
      // Chunky 12-lug monster tire
      traceGearOutline(ctx, 0, 0, 12, 27.2, 23.2, 49);
      ctx.fillStyle = CRAFT.ink;
      ctx.fill();
      ctx.stroke();

      traceCraftCircle(ctx, 0, 0, 17, 491, 16, 0.01);
      ctx.fillStyle = CRAFT.teal;
      ctx.fill();
      ctx.stroke();

      traceCraftCircle(ctx, 0, 0, 10.5, 492, 14, 0.01);
      ctx.fillStyle = CRAFT.yellow;
      ctx.fill();
      ctx.stroke();

      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI) / 3;
        ctx.fillStyle = CRAFT.ink;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 13.5, Math.sin(a) * 13.5, 1.7, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = CRAFT.cream;
      ctx.beginPath();
      ctx.arc(0, 0, 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'rubber': {
      traceCraftCircle(ctx, 0, 0, 26, 41, 18, 0.01);
      ctx.fillStyle = CRAFT.ink;
      ctx.fill();
      ctx.stroke();

      ctx.strokeStyle = CRAFT.white;
      ctx.lineWidth = Math.max(1.2, scaledLw * 1.15);
      traceCraftCircle(ctx, 0, 0, 14.5, 411, 16, 0.01);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(-14.5, 0);
      ctx.lineTo(-9.5, 0);
      ctx.moveTo(9.5, 0);
      ctx.lineTo(14.5, 0);
      ctx.stroke();

      ctx.fillStyle = CRAFT.cream;
      ctx.beginPath();
      ctx.arc(0, 0, 4.2, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'coral_disc': {
      traceCraftCircle(ctx, 0, 0, 25, 42, 16, 0.012);
      ctx.fillStyle = CRAFT.coral;
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = CRAFT.ink;
      ctx.beginPath();
      ctx.arc(8, -2.5, 3.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = CRAFT.cream;
      ctx.beginPath();
      ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'yellow_disc': {
      traceCraftCircle(ctx, 0, 0, 25, 43, 16, 0.012);
      ctx.fillStyle = CRAFT.yellow;
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = CRAFT.ink;
      ctx.beginPath();
      ctx.arc(0, 0, 3.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = CRAFT.cream;
      ctx.beginPath();
      ctx.arc(10.5, 0, 3.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'blue_dot_disc': {
      traceCraftCircle(ctx, 0, 0, 24.5, 44, 16, 0.012);
      ctx.fillStyle = CRAFT.blue;
      ctx.fill();
      ctx.stroke();

      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + Math.PI / 4;
        const dx = Math.cos(a) * 10.5;
        const dy = Math.sin(a) * 10.5;
        ctx.fillStyle = CRAFT.cream;
        ctx.beginPath();
        ctx.arc(dx, dy, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      ctx.fillStyle = CRAFT.ink;
      ctx.beginPath();
      ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'yellow_gear': {
      traceGearOutline(ctx, 0, 0, 8, 25.5, 19.5, 45);
      ctx.fillStyle = CRAFT.yellow;
      ctx.fill();
      ctx.stroke();

      traceCraftCircle(ctx, 0, 0, 8.2, 451, 14, 0.012);
      ctx.fillStyle = CRAFT.cream;
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = CRAFT.ink;
      ctx.beginPath();
      ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'coral_rim_disc': {
      traceCraftCircle(ctx, 0, 0, 26.5, 46, 18, 0.01);
      ctx.fillStyle = CRAFT.yellow;
      ctx.fill();
      ctx.stroke();

      traceCraftCircle(ctx, 0, 0, 19.5, 461, 16, 0.01);
      ctx.fillStyle = CRAFT.coral;
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = CRAFT.ink;
      ctx.beginPath();
      ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = CRAFT.yellow;
      ctx.beginPath();
      ctx.arc(10.5, 0, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'spoke': {
      traceCraftCircle(ctx, 0, 0, 25.5, 47, 18, 0.01);
      ctx.fillStyle = CRAFT.green;
      ctx.fill();
      ctx.stroke();

      traceCraftCircle(ctx, 0, 0, 18.5, 471, 16, 0.01);
      ctx.fillStyle = CRAFT.cream;
      ctx.fill();
      ctx.stroke();

      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 4;
        traceCraftLine(
          ctx,
          Math.cos(a) * -18,
          Math.sin(a) * -18,
          Math.cos(a) * 18,
          Math.sin(a) * 18,
          472 + i,
        );
        ctx.stroke();
      }

      traceCraftCircle(ctx, 0, 0, 6.2, 479, 12, 0.012);
      ctx.fillStyle = CRAFT.cream;
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = CRAFT.ink;
      ctx.beginPath();
      ctx.arc(0, 0, 2.1, 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'roller': {
      traceGearOutline(ctx, 0, 0, 10, 26.5, 22, 48);
      ctx.fillStyle = CRAFT.green;
      ctx.fill();
      ctx.stroke();

      traceCraftCircle(ctx, 0, 0, 11.5, 481, 14, 0.012);
      ctx.fillStyle = CRAFT.coral;
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = CRAFT.ink;
      ctx.beginPath();
      ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
  }

  ctx.restore();
}

// ============================================================================
// FUNCTIONAL MOTOR, BOOSTERS & SANDBOX SPECIAL PARTS
// ============================================================================

/**
 * Functional Drive Motor (`motor`, 2×2 = 28×28px) — Teal/coral casing with rotating
 * yellow flywheel gear & belt pulley detail, clearly distinct from Directional Boosters.
 */
function drawMotorBody(
  ctx: CanvasRenderingContext2D,
  lw: number,
  boxW: number,
  boxH: number,
  driveInput: number,
  timeSec: number,
  reducedMotion: boolean,
) {
  const hw = boxW * 0.5 - 1;
  const hh = boxH * 0.5 - 1;

  ctx.save();
  applyInkStroke(ctx, lw);

  // Main teal engine block with coral top cap
  traceRoundedRect(ctx, -hw, -hh, hw * 2, hh * 2, 4);
  ctx.fillStyle = CRAFT.teal;
  ctx.fill();

  ctx.save();
  traceRoundedRect(ctx, -hw, -hh, hw * 2, hh * 2, 4);
  ctx.clip();
  ctx.fillStyle = CRAFT.coral;
  ctx.fillRect(-hw - 1, -hh - 1, hw * 2 + 2, 6.5);
  traceCraftLine(ctx, -hw, -hh + 5.5, hw, -hh + 5.5, 751);
  ctx.stroke();
  ctx.restore();

  traceRoundedRect(ctx, -hw, -hh, hw * 2, hh * 2, 4);
  ctx.stroke();

  // Drive belt loop connecting main flywheel & small pulley
  ctx.strokeStyle = CRAFT.ink;
  ctx.lineWidth = Math.max(1.3, lw);
  ctx.beginPath();
  ctx.moveTo(-4, -3);
  ctx.lineTo(6.5, 2.5);
  ctx.moveTo(-4, 9.5);
  ctx.lineTo(6.5, 8.5);
  ctx.stroke();

  // Rotating yellow flywheel gear (left-center)
  const spin = reducedMotion
    ? 0.3
    : timeSec * (1.2 + Math.abs(driveInput) * 9.5) * (driveInput < -0.05 ? -1 : 1);
  ctx.save();
  ctx.translate(-3.5, 3.2);
  ctx.rotate(spin);
  traceGearOutline(ctx, 0, 0, 6, 7.6, 5.4, 752);
  ctx.fillStyle = CRAFT.yellow;
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = CRAFT.cream;
  ctx.beginPath();
  ctx.arc(0, 0, 2.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Secondary cream drive pulley (right-bottom)
  ctx.save();
  ctx.translate(6.8, 5.4);
  ctx.rotate(-spin * 1.4);
  traceCraftCircle(ctx, 0, 0, 3.5, 753, 10, 0.01);
  ctx.fillStyle = CRAFT.cream;
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = CRAFT.ink;
  ctx.beginPath();
  ctx.arc(0, 0, 1.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

function drawHoverFanBody(
  ctx: CanvasRenderingContext2D,
  lw: number,
  boosting: boolean,
  timeSec: number,
  reducedMotion: boolean,
) {
  ctx.save();
  applyInkStroke(ctx, lw);

  // Shrouded horizontal turbine frame (56×28px)
  traceRoundedRect(ctx, -26, -11, 52, 20, 6);
  ctx.fillStyle = CRAFT.blue;
  ctx.fill();
  ctx.stroke();

  // Bottom vent skirt
  traceCraftRect(ctx, -21, 5, 42, 7, 761, 0.008);
  ctx.fillStyle = CRAFT.ink;
  ctx.fill();
  ctx.stroke();

  // Spinning top rotor blades
  const phase = reducedMotion ? 0.3 : timeSec * (boosting ? 28 : 4);
  const bladeSpan = 22 * Math.abs(Math.cos(phase));
  ctx.fillStyle = CRAFT.yellow;
  ctx.fillRect(-bladeSpan, -13, bladeSpan * 2, 4.5);
  ctx.strokeRect(-bladeSpan, -13, bladeSpan * 2, 4.5);

  // Center dome + cream airflow stripes
  traceCraftCircle(ctx, 0, -2, 6, 762, 12, 0.01);
  ctx.fillStyle = CRAFT.cream;
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = CRAFT.tealLight;
  for (const lx of [-13, 0, 13]) {
    ctx.fillRect(lx - 3, 7, 6, 3);
  }

  ctx.restore();
}

function drawHopperBody(
  ctx: CanvasRenderingContext2D,
  lw: number,
  hopperAnim: number,
) {
  const extend = hopperAnim * 12;
  ctx.save();
  applyInkStroke(ctx, lw);

  // Top pneumatic cylinder housing (2×3 -> 28×42px)
  traceRoundedRect(ctx, -12, -19, 24, 16, 4);
  ctx.fillStyle = CRAFT.coral;
  ctx.fill();
  ctx.stroke();

  // Yellow pressure band
  ctx.fillStyle = CRAFT.yellow;
  ctx.fillRect(-11, -13, 22, 4.5);
  ctx.strokeRect(-11, -13, 22, 4.5);

  // Telescoping center rod
  ctx.fillStyle = CRAFT.cream;
  ctx.fillRect(-3, -3, 6, 18 + extend);
  ctx.strokeRect(-3, -3, 6, 18 + extend);

  // Zig-zag coil spring
  const topY = -2;
  const botY = 14 + extend;
  const coils = 3;
  const stepY = (botY - topY) / coils;
  ctx.beginPath();
  ctx.moveTo(0, topY);
  for (let i = 0; i < coils; i++) {
    ctx.lineTo(-8, topY + (i + 0.25) * stepY);
    ctx.lineTo(8, topY + (i + 0.75) * stepY);
  }
  ctx.lineTo(0, botY);
  ctx.strokeStyle = CRAFT.ink;
  ctx.lineWidth = Math.max(1.5, lw * 1.15);
  ctx.stroke();

  // Rubber foot pad
  applyInkStroke(ctx, lw);
  traceRoundedRect(ctx, -11, 13 + extend, 22, 7, 3);
  ctx.fillStyle = CRAFT.ink;
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

function drawElasticStrutBody(ctx: CanvasRenderingContext2D, lw: number) {
  ctx.save();
  applyInkStroke(ctx, lw);

  // Top & bottom green plates
  traceCraftRect(ctx, -12, -12, 24, 6, 771, 0.008);
  ctx.fillStyle = CRAFT.green;
  ctx.fill();
  ctx.stroke();

  traceCraftRect(ctx, -12, 6, 24, 6, 772, 0.008);
  ctx.fillStyle = CRAFT.green;
  ctx.fill();
  ctx.stroke();

  // Cream shock background + crisp coil spring
  ctx.fillStyle = CRAFT.cream;
  ctx.fillRect(-8, -6, 16, 12);
  ctx.beginPath();
  ctx.moveTo(0, -6);
  ctx.lineTo(-7, -3);
  ctx.lineTo(7, 0);
  ctx.lineTo(-7, 3);
  ctx.lineTo(0, 6);
  ctx.strokeStyle = CRAFT.ink;
  ctx.lineWidth = Math.max(1.6, lw * 1.25);
  ctx.stroke();

  ctx.restore();
}

function drawBallastBody(ctx: CanvasRenderingContext2D, lw: number) {
  ctx.save();
  applyInkStroke(ctx, lw);

  // Heavy charcoal-brass trapezoidal counterweight (2×2 = 28×28px)
  traceCraftPoly(
    ctx,
    [
      [-10, -12],
      [10, -12],
      [12.5, 12],
      [-12.5, 12],
    ],
    781,
    0.008,
  );
  ctx.fillStyle = CRAFT.slate;
  ctx.fill();
  ctx.stroke();

  // Brass stripe & center weight plate
  ctx.fillStyle = CRAFT.yellow;
  ctx.fillRect(-9, -4, 18, 9);
  ctx.strokeRect(-9, -4, 18, 9);

  ctx.fillStyle = CRAFT.ink;
  ctx.font = '900 8px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('W', 0, 1);

  ctx.restore();
}

function drawLauncherBody(ctx: CanvasRenderingContext2D, lw: number) {
  ctx.save();
  applyInkStroke(ctx, lw);

  // Striped cardboard-tube toy rocket launcher (4×2 = 56×28px)
  traceRoundedRect(ctx, -24, -10, 42, 20, 4);
  ctx.fillStyle = CRAFT.cream;
  ctx.fill();

  ctx.save();
  traceRoundedRect(ctx, -24, -10, 42, 20, 4);
  ctx.clip();
  ctx.fillStyle = CRAFT.coral;
  for (let x = -22; x < 18; x += 12) {
    ctx.beginPath();
    ctx.moveTo(x, -12);
    ctx.lineTo(x + 6, -12);
    ctx.lineTo(x + 1, 12);
    ctx.lineTo(x - 5, 12);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  traceRoundedRect(ctx, -24, -10, 42, 20, 4);
  ctx.stroke();

  // Rear brass cap
  traceCraftRect(ctx, -26, -11, 7, 22, 791, 0.008);
  ctx.fillStyle = CRAFT.teal;
  ctx.fill();
  ctx.stroke();

  // Peeking playful yellow-coral foam toy rocket nose
  ctx.beginPath();
  ctx.moveTo(16, -7.5);
  ctx.quadraticCurveTo(24, -5, 27, 0);
  ctx.quadraticCurveTo(24, 5, 16, 7.5);
  ctx.closePath();
  ctx.fillStyle = CRAFT.yellow;
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

// ============================================================================
// 3 ENGINES DIRECTIONAL BOOSTER SKINS (4×2 -> 56×28px footprint)
// ============================================================================

function drawBoosterVariant(
  ctx: CanvasRenderingContext2D,
  variant: BoosterVariant,
  boosting: boolean,
  timeSec: number,
  reducedMotion: boolean,
  lw: number,
) {
  ctx.save();
  applyInkStroke(ctx, lw);

  if (variant === 'fan') {
    traceCraftPoly(
      ctx,
      [
        [-16, -7],
        [-27, -10.5],
        [-27, 10.5],
        [-16, 7],
      ],
      61,
      0.01,
    );
    ctx.fillStyle = CRAFT.ink;
    ctx.fill();
    ctx.stroke();

    traceRoundedRect(ctx, -18, -12, 39, 24, 7);
    ctx.fillStyle = CRAFT.blue;
    ctx.fill();
    ctx.stroke();

    ctx.save();
    traceRoundedRect(ctx, -18, -12, 39, 24, 7);
    ctx.clip();
    ctx.fillStyle = CRAFT.cream;
    ctx.fillRect(13, -13, 9, 26);
    traceCraftLine(ctx, 13, -12, 13, 12, 611);
    ctx.stroke();
    ctx.restore();
    traceRoundedRect(ctx, -18, -12, 39, 24, 7);
    ctx.stroke();

    const gearAngle = boosting && !reducedMotion ? timeSec * 12 : 0.25;
    ctx.save();
    ctx.translate(-7, -8);
    ctx.rotate(gearAngle);
    traceGearOutline(ctx, 0, 0, 6, 7.6, 5.2, 612);
    ctx.fillStyle = CRAFT.coral;
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = CRAFT.cream;
    ctx.beginPath();
    ctx.arc(0, 0, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
    return;
  }

  if (variant === 'twin') {
    for (let idx = 0; idx < 2; idx++) {
      const by = idx === 0 ? -7.2 : 7.2;
      const bodyColor = idx === 0 ? CRAFT.yellow : CRAFT.coral;

      traceCraftPoly(
        ctx,
        [
          [-15, by - 3.5],
          [-27, by - 5.2],
          [-27, by + 5.2],
          [-15, by + 3.5],
        ],
        62 + idx,
        0.01,
      );
      ctx.fillStyle = CRAFT.ink;
      ctx.fill();
      ctx.stroke();

      traceRoundedRect(ctx, -16, by - 5.8, 38, 11.6, 4.8);
      ctx.fillStyle = bodyColor;
      ctx.fill();

      ctx.save();
      traceRoundedRect(ctx, -16, by - 5.8, 38, 11.6, 4.8);
      ctx.clip();
      ctx.fillStyle = CRAFT.teal;
      ctx.fillRect(12, by - 7, 11, 14);
      traceCraftLine(ctx, 12, by - 6, 12, by + 6, 625 + idx);
      ctx.stroke();
      ctx.restore();

      traceRoundedRect(ctx, -16, by - 5.8, 38, 11.6, 4.8);
      ctx.stroke();
    }

    traceCraftRect(ctx, -4, -13.5, 8, 27, 629, 0.01);
    ctx.fillStyle = CRAFT.teal;
    ctx.fill();
    ctx.stroke();

    ctx.restore();
    return;
  }

  // 'rocket'
  traceCraftPoly(
    ctx,
    [
      [-17, -7.5],
      [-23, -13.5],
      [-7, -9],
    ],
    631,
    0.01,
  );
  ctx.fillStyle = CRAFT.coral;
  ctx.fill();
  ctx.stroke();

  traceCraftPoly(
    ctx,
    [
      [-17, 7.5],
      [-23, 13.5],
      [-7, 9],
    ],
    632,
    0.01,
  );
  ctx.fillStyle = CRAFT.coral;
  ctx.fill();
  ctx.stroke();

  traceCraftPoly(
    ctx,
    [
      [-17, -5.8],
      [-26, -8.5],
      [-26, 8.5],
      [-17, 5.8],
    ],
    633,
    0.01,
  );
  ctx.fillStyle = CRAFT.ink;
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-18, -9.2);
  ctx.lineTo(6, -9.2);
  ctx.quadraticCurveTo(18, -7, 27, 0);
  ctx.quadraticCurveTo(18, 7, 6, 9.2);
  ctx.lineTo(-18, 9.2);
  ctx.closePath();
  ctx.fillStyle = CRAFT.yellow;
  ctx.fill();

  ctx.save();
  ctx.clip();
  ctx.fillStyle = CRAFT.coral;
  ctx.fillRect(8, -12, 21, 24);
  traceCraftLine(ctx, 8, -10, 8, 10, 634);
  ctx.stroke();
  ctx.restore();

  ctx.beginPath();
  ctx.moveTo(-18, -9.2);
  ctx.lineTo(6, -9.2);
  ctx.quadraticCurveTo(18, -7, 27, 0);
  ctx.quadraticCurveTo(18, 7, 6, 9.2);
  ctx.lineTo(-18, 9.2);
  ctx.closePath();
  ctx.stroke();

  traceCraftCircle(ctx, -5, 0, 3.8, 635, 12, 0.012);
  ctx.fillStyle = CRAFT.cream;
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

export function drawBoosterFlame(
  ctx: CanvasRenderingContext2D,
  variant: PartVariant | undefined,
  rotationDeg: RotationDeg,
  timeSec: number,
  reducedMotion = false,
  renderSize = 56,
) {
  const resolved = resolvePartVariant('booster', variant) as BoosterVariant;
  const jitter = reducedMotion ? 0 : Math.sin(timeSec * 55) * 6;
  const lw = getLocalStrokeWidth(renderSize);

  ctx.save();
  ctx.rotate((rotationDeg * Math.PI) / 180);
  applyInkStroke(ctx, lw);

  if (resolved === 'twin') {
    const flameLen = 22 + jitter * 0.75;
    for (const by of [-7.2, 7.2]) {
      ctx.fillStyle = CRAFT.coral;
      ctx.beginPath();
      ctx.moveTo(-27, by - 4.8);
      ctx.lineTo(-27 - flameLen, by);
      ctx.lineTo(-27, by + 4.8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = CRAFT.yellow;
      ctx.beginPath();
      ctx.moveTo(-27, by - 2.4);
      ctx.lineTo(-27 - flameLen * 0.58, by);
      ctx.lineTo(-27, by + 2.4);
      ctx.closePath();
      ctx.fill();
    }
  } else if (resolved === 'fan') {
    const flameLen = 23 + jitter * 0.65;
    ctx.fillStyle = CRAFT.tealLight;
    ctx.beginPath();
    ctx.moveTo(-27, -8);
    ctx.lineTo(-27 - flameLen * 1.05, 0);
    ctx.lineTo(-27, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = CRAFT.cream;
    ctx.beginPath();
    ctx.moveTo(-27, -4);
    ctx.lineTo(-27 - flameLen * 0.6, 0);
    ctx.lineTo(-27, 4);
    ctx.closePath();
    ctx.fill();
  } else {
    const flameLen = 26 + jitter;
    ctx.fillStyle = CRAFT.coral;
    ctx.beginPath();
    ctx.moveTo(-26, -7.8);
    ctx.lineTo(-26 - flameLen, 0);
    ctx.lineTo(-26, 7.8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = CRAFT.yellow;
    ctx.beginPath();
    ctx.moveTo(-26, -4.2);
    ctx.lineTo(-26 - flameLen * 0.6, 0);
    ctx.lineTo(-26, 4.2);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

// ============================================================================
// CORE & IMPACT PARTS (Cockpit, Cargo Tray, Heavy Ram, Attack Wedge / Spike)
// ============================================================================

function drawCockpitBody(
  ctx: CanvasRenderingContext2D,
  eyeState: PartEyeState | undefined,
  reducedMotion: boolean,
  lw: number,
) {
  const w = 52;
  const h = 50;
  const hw = w / 2;
  const hh = h / 2;

  ctx.save();
  applyInkStroke(ctx, lw);

  const traceCabOutline = () => {
    ctx.beginPath();
    ctx.moveTo(-hw + 12, -hh);
    ctx.lineTo(hw - 12, -hh);
    ctx.quadraticCurveTo(hw, -hh, hw, -hh + 12);
    ctx.lineTo(hw, hh - 4);
    ctx.quadraticCurveTo(hw, hh, hw - 4, hh);
    ctx.lineTo(-hw + 4, hh);
    ctx.quadraticCurveTo(-hw, hh, -hw, hh - 4);
    ctx.lineTo(-hw, -hh + 12);
    ctx.quadraticCurveTo(-hw, -hh, -hw + 12, -hh);
    ctx.closePath();
  };

  traceCabOutline();
  ctx.fillStyle = CRAFT.teal;
  ctx.fill();

  ctx.save();
  ctx.clip();
  ctx.fillStyle = CRAFT.coral;
  ctx.fillRect(-hw - 1, -hh - 1, w + 2, 12);
  traceCraftLine(ctx, -hw, -hh + 11, hw, -hh + 11, 701);
  ctx.stroke();
  ctx.restore();

  traceCabOutline();
  ctx.stroke();

  const hpRatio = eyeState?.hpRatio ?? 1;
  const hitFlash = eyeState?.hitFlash ?? 0;
  const eyeReduced = Boolean(eyeState?.reducedMotion ?? reducedMotion);

  if (hitFlash > 0.05) {
    ctx.save();
    if (eyeReduced) {
      ctx.strokeStyle = CRAFT.coral;
      ctx.lineWidth = lw * 2.2;
      traceCabOutline();
      ctx.stroke();
    } else {
      ctx.fillStyle = `rgba(228, 91, 73, ${0.38 * hitFlash})`;
      traceCabOutline();
      ctx.fill();
    }
    ctx.restore();
  }

  const vx = 2.5;
  const vy = 4;
  const vr = 14;

  traceCraftCircle(ctx, vx, vy, vr, 702, 16, 0.01);
  ctx.fillStyle = CRAFT.cream;
  ctx.fill();
  ctx.stroke();

  const wobbleOffset =
    !eyeReduced && eyeState && eyeState.wobble > 0
      ? Math.sin(eyeState.wobble * 24) * 2.1 * eyeState.wobble
      : 0;
  const lookX = (eyeState?.driveDir ?? 0.35) * 1.9;

  ctx.save();
  ctx.translate(vx, vy + wobbleOffset);

  if (eyeState?.celebrate) {
    ctx.strokeStyle = CRAFT.ink;
    ctx.lineWidth = lw * 1.45;
    ctx.lineCap = 'round';
    for (const ox of [-4.8, 4.8]) {
      ctx.beginPath();
      ctx.arc(ox, 2, 3.5, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    }
  } else if (hitFlash > 0.2 || hpRatio < 0.35) {
    ctx.strokeStyle = CRAFT.coralDark;
    ctx.lineWidth = lw * 1.4;
    ctx.lineCap = 'round';
    for (const ox of [-4.8, 4.8]) {
      ctx.beginPath();
      ctx.moveTo(ox - 2.6, -2.6);
      ctx.lineTo(ox + 2.6, 2.6);
      ctx.moveTo(ox + 2.6, -2.6);
      ctx.lineTo(ox - 2.6, 2.6);
      ctx.stroke();
    }
  } else if (eyeState?.blinking) {
    ctx.strokeStyle = CRAFT.ink;
    ctx.lineWidth = lw * 1.35;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-7.6, 0);
    ctx.lineTo(-2.0, 0);
    ctx.moveTo(2.0, 0);
    ctx.lineTo(7.6, 0);
    ctx.stroke();
  } else if (eyeState?.boosting) {
    ctx.strokeStyle = CRAFT.ink;
    ctx.lineWidth = lw * 1.45;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-7.6, -2.6);
    ctx.lineTo(-2.0, 0);
    ctx.lineTo(-7.6, 2.6);
    ctx.moveTo(7.6, -2.6);
    ctx.lineTo(2.0, 0);
    ctx.lineTo(7.6, 2.6);
    ctx.stroke();
  } else {
    const rEye = eyeState?.airborne ? 4.0 : 3.0;
    for (const ox of [-4.8, 4.8]) {
      if (eyeState?.airborne) {
        ctx.fillStyle = CRAFT.white;
        ctx.strokeStyle = CRAFT.ink;
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.arc(ox, 0, Math.max(0.5, rEye), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.fillStyle = CRAFT.ink;
      ctx.beginPath();
      ctx.arc(
        ox + lookX,
        0,
        Math.max(0.5, eyeState?.airborne ? 1.9 : 2.8),
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  }
  ctx.restore();

  if (hpRatio < 0.85) {
    ctx.strokeStyle = hpRatio < 0.55 ? CRAFT.coralDark : CRAFT.ink;
    ctx.lineWidth = lw * 1.15;
    ctx.beginPath();
    ctx.moveTo(-hw + 4, -hh + 14);
    ctx.lineTo(-hw + 11, -hh + 21);
    ctx.lineTo(-hw + 7, -hh + 28);
    ctx.stroke();
  }

  ctx.restore();
}

function drawCargoTrayBody(
  ctx: CanvasRenderingContext2D,
  showLoadedCell: boolean,
  timeSec: number,
  lw: number,
  renderSize: number,
) {
  const w = 52;
  const hw = w / 2;
  const baseY = 24;
  const floorTopY = 11;
  const wallTopY = -9;
  const wallW = 9.5;

  ctx.save();
  applyInkStroke(ctx, lw);

  if (showLoadedCell) {
    ctx.save();
    ctx.translate(0, -10);
    drawEnergyCellVisual(ctx, {timeSec, scale: 0.88, renderSize});
    ctx.restore();
  }

  const uPts: [number, number][] = [
    [-hw, wallTopY],
    [-hw + wallW, wallTopY],
    [-hw + wallW, floorTopY],
    [hw - wallW, floorTopY],
    [hw - wallW, wallTopY],
    [hw, wallTopY],
    [hw, baseY],
    [-hw, baseY],
  ];

  traceCraftPoly(ctx, uPts, 801, 0.008, 0.008);
  ctx.fillStyle = CRAFT.yellow;
  ctx.fill();

  ctx.save();
  ctx.clip();
  ctx.fillStyle = CRAFT.teal;
  ctx.fillRect(-hw - 1, floorTopY + 5, w + 2, baseY - floorTopY);

  ctx.fillStyle = CRAFT.coral;
  ctx.fillRect(-hw - 1, wallTopY - 1, wallW + 2, 7.5);
  ctx.fillRect(hw - wallW - 1, wallTopY - 1, wallW + 2, 7.5);

  traceCraftLine(ctx, -hw, floorTopY + 5, hw, floorTopY + 5, 802);
  ctx.stroke();
  traceCraftLine(ctx, -hw, wallTopY + 6.5, -hw + wallW, wallTopY + 6.5, 803);
  ctx.stroke();
  traceCraftLine(ctx, hw - wallW, wallTopY + 6.5, hw, wallTopY + 6.5, 804);
  ctx.stroke();
  ctx.restore();

  traceCraftPoly(ctx, uPts, 801, 0.008, 0.008);
  ctx.stroke();

  ctx.restore();
}

function drawHeavyRamBody(ctx: CanvasRenderingContext2D, lw: number) {
  const xL = -25;
  const xTip = 27;
  const hh = 23;

  const ramPts: [number, number][] = [
    [xL, -hh],
    [xL + 11, -hh],
    [xTip, -3.5],
    [xTip, 3.5],
    [xL + 11, hh],
    [xL, hh],
  ];

  ctx.save();
  applyInkStroke(ctx, lw);

  traceCraftPoly(ctx, ramPts, 901, 0.009, 0.009);
  ctx.fillStyle = CRAFT.ink;
  ctx.fill();

  ctx.save();
  ctx.clip();
  ctx.fillStyle = CRAFT.yellow;
  ctx.fillRect(xL + 10, -hh - 2, 10, hh * 2 + 4);
  ctx.fillStyle = CRAFT.coral;
  ctx.fillRect(xL + 20, -hh - 2, xTip - xL, hh * 2 + 4);

  traceCraftLine(ctx, xL + 10, -hh, xL + 10, hh, 902);
  ctx.stroke();
  traceCraftLine(ctx, xL + 20, -hh, xL + 20, hh, 903);
  ctx.stroke();
  ctx.restore();

  traceCraftPoly(ctx, ramPts, 901, 0.009, 0.009);
  ctx.stroke();

  ctx.restore();
}

function drawSpikeBody(
  ctx: CanvasRenderingContext2D,
  lw: number,
  boxW: number,
  boxH: number,
) {
  const hw = boxW * 0.5 - 1;
  const hh = boxH * 0.5 - 1;
  const basePlateW = Math.max(5, boxW * 0.24);

  ctx.save();
  applyInkStroke(ctx, lw);

  const wedgePts: [number, number][] = [
    [-hw, -hh],
    [-hw + basePlateW, -hh],
    [hw, 0],
    [-hw + basePlateW, hh],
    [-hw, hh],
  ];

  traceCraftPoly(ctx, wedgePts, 951, 0.008, 0.006);
  ctx.fillStyle = CRAFT.coral;
  ctx.fill();

  ctx.save();
  ctx.clip();
  ctx.fillStyle = CRAFT.ink;
  ctx.fillRect(-hw - 2, -hh - 2, basePlateW + 2, hh * 2 + 4);

  ctx.fillStyle = CRAFT.yellow;
  ctx.fillRect(-hw + basePlateW, -hh - 2, 4.5, hh * 2 + 4);

  ctx.strokeStyle = CRAFT.cream;
  ctx.lineWidth = Math.max(1.1, lw * 0.8);
  ctx.beginPath();
  ctx.moveTo(-hw + basePlateW + 5, 0);
  ctx.lineTo(hw - 3, 0);
  ctx.stroke();

  applyInkStroke(ctx, lw);
  traceCraftLine(ctx, -hw + basePlateW, -hh, -hw + basePlateW, hh, 952);
  ctx.stroke();
  traceCraftLine(
    ctx,
    -hw + basePlateW + 4.5,
    -hh,
    -hw + basePlateW + 4.5,
    hh,
    953,
  );
  ctx.stroke();
  ctx.restore();

  traceCraftPoly(ctx, wedgePts, 951, 0.008, 0.006);
  ctx.stroke();

  ctx.fillStyle = CRAFT.cream;
  for (const by of [-hh * 0.52, hh * 0.52]) {
    ctx.beginPath();
    ctx.arc(-hw + basePlateW * 0.5, by, 1.4, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

// ============================================================================
// SHARED PART RENDERER (True Fine-Grid Scale across Palette, Grid, & Physics)
// ============================================================================

export function drawPartVisual(
  ctx: CanvasRenderingContext2D,
  _assets: Record<string, HTMLImageElement | null>,
  partType: PartType,
  options: PartVisualOptions = {},
) {
  const {
    variant,
    rotationDeg = 0,
    footprintW,
    footprintH,
    wheelSpin = 0,
    wheelCompression = 0.3,
    wheelSuspensionOffset,
    wheelAxleMounted = false,
    showWheelStrut = true,
    showBoosterArrow = false,
    showLoadedCell = false,
    boosting = false,
    driveInput = 0,
    hopperAnim = 0,
    timeSec = 0,
    reducedMotion = false,
    eyeState,
    alpha = 1,
    renderSize = 56,
  } = options;

  const baseFp = getBasePartFootprint(partType, variant);
  const drawWCells =
    typeof footprintW === 'number' && footprintW > 0
      ? rotationDeg === 90 || rotationDeg === 270
        ? (footprintH ?? baseFp.w)
        : footprintW
      : baseFp.w;
  const drawHCells =
    typeof footprintH === 'number' && footprintH > 0
      ? rotationDeg === 90 || rotationDeg === 270
        ? (footprintW ?? baseFp.h)
        : footprintH
      : baseFp.h;

  const boxW = drawWCells * FINE_PX;
  const boxH = drawHCells * FINE_PX;
  const lw = getLocalStrokeWidth(renderSize);

  ctx.save();
  ctx.globalAlpha *= alpha;

  if (partType === 'beam') {
    const beamVar = resolvePartVariant('beam', variant) as BeamVariant;
    drawBeamVariant(ctx, beamVar, rotationDeg, lw, boxW, boxH);
  } else if (partType === 'cockpit') {
    drawCockpitBody(ctx, eyeState, reducedMotion, lw);
  } else if (partType === 'motor') {
    drawMotorBody(ctx, lw, boxW, boxH, driveInput, timeSec, reducedMotion);
  } else if (partType === 'hover_fan') {
    drawHoverFanBody(ctx, lw, boosting, timeSec, reducedMotion);
  } else if (partType === 'hopper') {
    drawHopperBody(ctx, lw, hopperAnim);
  } else if (partType === 'elastic_strut') {
    drawElasticStrutBody(ctx, lw);
  } else if (partType === 'ballast') {
    drawBallastBody(ctx, lw);
  } else if (partType === 'launcher') {
    ctx.rotate((rotationDeg * Math.PI) / 180);
    drawLauncherBody(ctx, lw);
  } else if (partType === 'wheel') {
    const wheelVar = resolvePartVariant('wheel', variant) as WheelVariant;
    const minCells = Math.min(drawWCells, drawHCells);
    const isOffroad = wheelVar === 'offroad' || minCells >= 6;
    const isSmall = minCells <= 2;
    const wheelScale = isOffroad ? 1.5 : isSmall ? 0.5 : 1.0;
    const maxDroop = isOffroad ? 17 : isSmall ? 8 : WHEEL_MAX_DROOP;
    const maxCompress = isOffroad ? -11 : isSmall ? -5 : WHEEL_MAX_COMPRESS;

    const hubY = showWheelStrut
      ? typeof wheelSuspensionOffset === 'number'
        ? wheelSuspensionOffset
        : wheelAxleMounted
          ? 0
          : maxDroop - wheelCompression * (maxDroop - maxCompress)
      : 0;

    ctx.save();
    if (showWheelStrut && !wheelAxleMounted) {
      const mountTopY = isOffroad ? -26 : isSmall ? -9 : -18;
      const rodH = Math.max(3, hubY - mountTopY);
      applyInkStroke(ctx, lw);
      traceCraftRect(
        ctx,
        isSmall ? -1.8 : -2.8,
        mountTopY,
        isSmall ? 3.6 : 5.6,
        rodH,
        501,
        0.008,
      );
      ctx.fillStyle = CRAFT.cream;
      ctx.fill();
      ctx.stroke();

      const coilTop = isOffroad ? -18 : isSmall ? -7 : -13;
      const coilBot = Math.max(coilTop + 3, hubY - 2);
      const coils = isSmall ? 2 : 3;
      const stepY = (coilBot - coilTop) / coils;
      const coilW = isSmall ? 3.4 : 5.5;

      ctx.beginPath();
      ctx.moveTo(0, coilTop);
      for (let i = 0; i < coils; i++) {
        ctx.lineTo(-coilW, coilTop + (i + 0.25) * stepY);
        ctx.lineTo(coilW, coilTop + (i + 0.75) * stepY);
      }
      ctx.lineTo(0, coilBot);
      ctx.strokeStyle = CRAFT.ink;
      ctx.lineWidth = lw * 1.2;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    ctx.translate(0, hubY);
    ctx.save();
    ctx.rotate(wheelSpin);
    drawWheelRimVariant(ctx, wheelVar, lw, wheelScale);
    ctx.restore();

    if (wheelAxleMounted) {
      ctx.fillStyle = CRAFT.cream;
      ctx.strokeStyle = CRAFT.ink;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.arc(0, 0, isOffroad ? 6 : isSmall ? 3.2 : 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = CRAFT.ink;
      ctx.beginPath();
      ctx.arc(0, 0, isOffroad ? 2.4 : isSmall ? 1.3 : 1.9, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  } else if (partType === 'cargo_tray') {
    drawCargoTrayBody(ctx, showLoadedCell, timeSec, lw, renderSize);
  } else if (partType === 'booster') {
    const boostVar = resolvePartVariant('booster', variant) as BoosterVariant;
    ctx.rotate((rotationDeg * Math.PI) / 180);
    drawBoosterVariant(ctx, boostVar, boosting, timeSec, reducedMotion, lw);

    if (showBoosterArrow) {
      const arrowStart = boostVar === 'rocket' ? 28 : 25;
      ctx.save();
      applyInkStroke(ctx, lw);
      ctx.strokeStyle = CRAFT.coral;
      ctx.fillStyle = CRAFT.coral;
      ctx.lineWidth = Math.max(2, lw * 1.8);
      ctx.beginPath();
      ctx.moveTo(arrowStart, 0);
      ctx.lineTo(arrowStart + 10, 0);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(arrowStart + 17, 0);
      ctx.lineTo(arrowStart + 8, -5);
      ctx.lineTo(arrowStart + 8, 5);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = CRAFT.ink;
      ctx.lineWidth = lw;
      ctx.stroke();
      ctx.restore();
    }
  } else if (partType === 'heavy_ram') {
    ctx.rotate((rotationDeg * Math.PI) / 180);
    drawHeavyRamBody(ctx, lw);
  } else if (partType === 'spike') {
    ctx.rotate((rotationDeg * Math.PI) / 180);
    drawSpikeBody(ctx, lw, boxW, boxH);
  } else if (partType === 'bc_block') {
    const bv = resolvePartVariant('bc_block', variant) as BcBlockVariant;
    drawBcBlockVariant(ctx, bv, rotationDeg, lw, boxW, boxH);
  } else if (partType === 'bc_wheel') {
    const wv = resolvePartVariant('bc_wheel', variant) as BcWheelVariant;
    const diamCells = getBcWheelDiameterCells(wv);
    const radiusPx = Math.max(6, (diamCells * FINE_PX) * 0.5 - 0.8);
    const hubY = showWheelStrut && typeof wheelSuspensionOffset === 'number'
      ? wheelSuspensionOffset
      : 0;
    ctx.save();
    ctx.translate(0, hubY);
    ctx.rotate(wheelSpin);
    drawBcWheelVariant(ctx, wv, radiusPx, lw);
    ctx.restore();
  } else if (partType === 'bc_engine') {
    const ev = resolvePartVariant('bc_engine', variant) as BcEngineVariant;
    drawBcEngineVariant(ctx, ev, lw, boxW, boxH, driveInput, timeSec, reducedMotion);
  } else if (partType === 'bc_booster') {
    ctx.rotate((rotationDeg * Math.PI) / 180);
    drawBcBoosterBody(ctx, lw, boxW, boxH, showBoosterArrow);
  } else if (partType === 'bc_hook') {
    ctx.rotate((rotationDeg * Math.PI) / 180);
    drawBcHookBody(ctx, lw, boxW, boxH);
  } else if (partType === 'bc_steed') {
    ctx.rotate((rotationDeg * Math.PI) / 180);
    drawBcSteedBody(ctx, lw, boxW, boxH);
  } else if (partType === 'bc_guard') {
    ctx.rotate((rotationDeg * Math.PI) / 180);
    drawBcGuardBody(ctx, lw, boxW, boxH);
  } else if (partType === 'bc_hinge') {
    drawBcHingeBody(ctx, lw, boxW, boxH);
  }

  ctx.restore();
}

// ============================================================================
// 40-PART BUILDER CHALLENGES CRAFT LIBRARY RENDERER (FLAT-MATTE THIN-LINE)
// ============================================================================

function drawBcBlockVariant(
  ctx: CanvasRenderingContext2D,
  variant: BcBlockVariant,
  rotationDeg: RotationDeg,
  lw: number,
  boxW: number,
  boxH: number,
) {
  ctx.save();
  ctx.rotate((rotationDeg * Math.PI) / 180);
  applyInkStroke(ctx, lw);

  const w = Math.max(10, boxW - 1.5);
  const h = Math.max(10, boxH - 1.5);
  const hw = w * 0.5;
  const hh = h * 0.5;

  switch (variant) {
    case 'bc_green_block': {
      traceCraftRect(ctx, -hw, -hh, w, h, 311);
      ctx.fillStyle = CRAFT.green;
      ctx.fill();
      ctx.stroke();
      traceCraftCircle(ctx, 0, 0, Math.min(hw, hh) * 0.64, 312, 16, 0.01);
      ctx.fillStyle = CRAFT.cream;
      ctx.fill();
      ctx.stroke();
      traceCraftCircle(ctx, 0, 0, Math.min(hw, hh) * 0.34, 313, 14, 0.01);
      ctx.fillStyle = CRAFT.green;
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'bc_checker_sq': {
      traceCraftRect(ctx, -hw, -hh, w, h, 314);
      ctx.fillStyle = CRAFT.cream;
      ctx.fill();
      ctx.save();
      ctx.clip();
      const s = 2;
      const tw = w / s;
      const th = h / s;
      for (let r = 0; r < s; r++) {
        for (let c = 0; c < s; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? CRAFT.ink : CRAFT.cream;
          ctx.fillRect(-hw + c * tw, -hh + r * th, tw + 0.5, th + 0.5);
        }
      }
      ctx.restore();
      traceCraftRect(ctx, -hw, -hh, w, h, 314);
      ctx.stroke();
      break;
    }

    case 'bc_yellow_porthole': {
      traceCraftRect(ctx, -hw, -hh, w, h, 315);
      ctx.fillStyle = CRAFT.yellow;
      ctx.fill();
      ctx.stroke();
      const rO = Math.min(hw, hh) * 0.52;
      traceCraftCircle(ctx, 0, 0, rO, 316, 16, 0.01);
      ctx.fillStyle = CRAFT.cream;
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = CRAFT.ink;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(2.2, rO * 0.32), 0, Math.PI * 2);
      ctx.fill();
      break;
    }

    case 'bc_coral_pyramid': {
      // Mask 001100 / 011110 / 111111 / 111111 -> sleek flat-top geometric pyramid!
      const pts: [number, number][] = [
        [-hw / 3, -hh],
        [hw / 3, -hh],
        [hw, 0],
        [hw, hh],
        [-hw, hh],
        [-hw, 0],
      ];
      traceCraftPoly(ctx, pts, 317, 0.008);
      ctx.fillStyle = CRAFT.coral;
      ctx.fill();
      ctx.stroke();
      const rB = Math.min(hw, hh) * 0.38;
      traceCraftCircle(ctx, 0, hh * 0.25, rB, 318, 16, 0.01);
      ctx.fillStyle = CRAFT.cream;
      ctx.fill();
      ctx.stroke();
      traceCraftCircle(ctx, 0, hh * 0.25, rB * 0.52, 319, 12, 0.01);
      ctx.fillStyle = CRAFT.teal;
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'bc_green_bar':
      traceCraftRect(ctx, -hw, -hh, w, h, 320);
      ctx.fillStyle = CRAFT.green;
      ctx.fill();
      ctx.stroke();
      break;

    case 'bc_blue_bar':
      traceCraftRect(ctx, -hw, -hh, w, h, 321);
      ctx.fillStyle = CRAFT.blue;
      ctx.fill();
      ctx.stroke();
      break;

    case 'bc_yellow_bar':
      traceCraftRect(ctx, -hw, -hh, w, h, 322);
      ctx.fillStyle = CRAFT.yellow;
      ctx.fill();
      ctx.stroke();
      break;

    case 'bc_coral_bar':
      traceCraftRect(ctx, -hw, -hh, w, h, 323);
      ctx.fillStyle = CRAFT.coral;
      ctx.fill();
      ctx.stroke();
      break;

    case 'bc_check_notch': {
      // Mask 011 / 111 / 111 / 111 -> top-left cell genuinely notched out!
      const cw = w / 3;
      const ch = h / 4;
      const pts: [number, number][] = [
        [-hw + cw, -hh],
        [hw, -hh],
        [hw, hh],
        [-hw, hh],
        [-hw, -hh + ch],
        [-hw + cw, -hh + ch],
      ];
      traceCraftPoly(ctx, pts, 324, 0.006);
      ctx.fillStyle = CRAFT.cream;
      ctx.fill();
      ctx.save();
      ctx.clip();
      for (let r = 0; r < 4; r++) {
        for (let c = 0; c < 3; c++) {
          ctx.fillStyle = (r + c) % 2 === 0 ? CRAFT.ink : CRAFT.cream;
          ctx.fillRect(-hw + c * cw, -hh + r * ch, cw + 0.5, ch + 0.5);
        }
      }
      ctx.restore();
      traceCraftPoly(ctx, pts, 324, 0.006);
      ctx.stroke();
      break;
    }

    case 'bc_coral_corner': {
      traceCraftRect(ctx, -hw, -hh, w, h, 325);
      ctx.fillStyle = CRAFT.coral;
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.beginPath();
      ctx.moveTo(-hw - 1, 0);
      ctx.lineTo(0, hh + 1);
      ctx.lineTo(-hw - 1, hh + 1);
      ctx.closePath();
      ctx.fillStyle = CRAFT.ink;
      ctx.fill();
      ctx.restore();
      traceCraftRect(ctx, -hw, -hh, w, h, 325);
      ctx.stroke();
      break;
    }

    case 'bc_blue_corner': {
      traceCraftRect(ctx, -hw, -hh, w, h, 326);
      ctx.fillStyle = CRAFT.blue;
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.beginPath();
      ctx.moveTo(-hw - 1, -hh - 1);
      ctx.lineTo(hw + 1, -hh - 1);
      ctx.lineTo(-hw - 1, 0);
      ctx.closePath();
      ctx.fillStyle = CRAFT.ink;
      ctx.fill();
      ctx.restore();
      traceCraftRect(ctx, -hw, -hh, w, h, 326);
      ctx.stroke();
      break;
    }

    case 'bc_striped_wide': {
      traceCraftRect(ctx, -hw, -hh, w, h, 327);
      ctx.fillStyle = CRAFT.green;
      ctx.fill();
      ctx.save();
      ctx.clip();
      const stripes = 6;
      const sw = w / stripes;
      for (let i = 0; i < stripes; i++) {
        ctx.fillStyle = i % 2 === 0 ? CRAFT.green : CRAFT.yellow;
        ctx.fillRect(-hw + i * sw, -hh - 1, sw + 0.5, h + 2);
      }
      for (let i = 1; i < stripes; i++) {
        traceCraftLine(ctx, -hw + i * sw, -hh, -hw + i * sw, hh, 3270 + i);
        ctx.stroke();
      }
      ctx.restore();
      traceCraftRect(ctx, -hw, -hh, w, h, 327);
      ctx.stroke();
      break;
    }

    case 'bc_blue_trim': {
      traceCraftRect(ctx, -hw, -hh, w, h, 328);
      ctx.fillStyle = CRAFT.blue;
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = CRAFT.cream;
      ctx.fillRect(-hw - 1, -hh - 1, w + 2, h * 0.28);
      ctx.fillStyle = CRAFT.coral;
      ctx.fillRect(hw - w * 0.28, -hh + h * 0.28, w * 0.3, h * 0.75);
      traceCraftLine(ctx, -hw, -hh + h * 0.28, hw, -hh + h * 0.28, 3281);
      ctx.stroke();
      ctx.restore();
      traceCraftRect(ctx, -hw, -hh, w, h, 328);
      ctx.stroke();
      break;
    }

    case 'bc_saw_brace': {
      traceCraftRect(ctx, -hw, -hh, w, h, 329);
      ctx.fillStyle = CRAFT.cream;
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.beginPath();
      ctx.moveTo(-hw, -hh);
      ctx.lineTo(0, -hh);
      const teeth = 3;
      const step = h / teeth;
      for (let i = 0; i < teeth; i++) {
        const y0 = -hh + i * step;
        ctx.lineTo(hw * 0.55, y0 + step * 0.5);
        ctx.lineTo(-hw * 0.1, y0 + step);
      }
      ctx.lineTo(-hw, hh);
      ctx.closePath();
      ctx.fillStyle = CRAFT.ink;
      ctx.fill();
      ctx.restore();
      traceCraftRect(ctx, -hw, -hh, w, h, 329);
      ctx.stroke();
      break;
    }

    case 'bc_horizon_panel': {
      // Clean modernist cream-over-blue split geometric arch block with coral semicircular sun motif
      traceCraftRect(ctx, -hw, -hh, w, h, 330);
      ctx.fillStyle = CRAFT.cream;
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = CRAFT.blue;
      ctx.fillRect(-hw - 1, 0, w + 2, hh + 2);
      ctx.beginPath();
      ctx.arc(0, 0, Math.min(hw * 0.44, hh * 0.78), Math.PI, 0);
      ctx.closePath();
      ctx.fillStyle = CRAFT.coral;
      ctx.fill();
      ctx.stroke();
      traceCraftLine(ctx, -hw, 0, hw, 0, 3301);
      ctx.stroke();
      ctx.restore();
      traceCraftRect(ctx, -hw, -hh, w, h, 330);
      ctx.stroke();
      break;
    }

    case 'bc_arch_pillar': {
      traceCraftRect(ctx, -hw, -hh, w, h, 331);
      ctx.fillStyle = CRAFT.cream;
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = CRAFT.green;
      ctx.fillRect(0, -hh - 1, hw + 2, h + 2);
      ctx.beginPath();
      ctx.arc(0, hh, hw * 0.58, Math.PI, 0);
      ctx.closePath();
      ctx.fillStyle = CRAFT.ink;
      ctx.fill();
      ctx.stroke();
      traceCraftLine(ctx, 0, -hh, 0, hh - hw * 0.58, 3311);
      ctx.stroke();
      ctx.restore();
      traceCraftRect(ctx, -hw, -hh, w, h, 331);
      ctx.stroke();
      break;
    }

    case 'bc_dome_top': {
      ctx.beginPath();
      ctx.moveTo(-hw, hh);
      ctx.quadraticCurveTo(0, -hh * 1.4, hw, hh);
      ctx.closePath();
      ctx.fillStyle = CRAFT.coral;
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = CRAFT.cream;
      ctx.fillRect(-hw, 0, w, hh + 1);
      ctx.restore();
      ctx.beginPath();
      ctx.moveTo(-hw, hh);
      ctx.quadraticCurveTo(0, -hh * 1.4, hw, hh);
      ctx.closePath();
      ctx.stroke();
      break;
    }

    case 'bc_dome_bottom': {
      ctx.beginPath();
      ctx.moveTo(-hw, -hh);
      ctx.lineTo(hw, -hh);
      ctx.quadraticCurveTo(0, hh * 2.1, -hw, -hh);
      ctx.closePath();
      ctx.fillStyle = CRAFT.coral;
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'bc_zigzag_cap': {
      const teeth = 4;
      const tw = w / teeth;
      const pts: [number, number][] = [[-hw, hh], [-hw, -hh * 0.1]];
      for (let i = 0; i < teeth; i++) {
        const x0 = -hw + i * tw;
        pts.push([x0 + tw * 0.5, -hh]);
        pts.push([x0 + tw, -hh * 0.1]);
      }
      pts.push([hw, hh]);
      traceCraftPoly(ctx, pts, 334, 0.006);
      ctx.fillStyle = CRAFT.coral;
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'bc_green_tri': {
      // Mask 01/11 -> right-angled green triangle (top-left empty!) with matte black hypotenuse stripe
      const pts: [number, number][] = [
        [hw, -hh],
        [hw, hh],
        [-hw, hh],
      ];
      traceCraftPoly(ctx, pts, 335, 0.008);
      ctx.fillStyle = CRAFT.green;
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = CRAFT.ink;
      ctx.lineWidth = Math.max(4, Math.min(w, h) * 0.2);
      ctx.beginPath();
      ctx.moveTo(-hw - 2, hh + 2);
      ctx.lineTo(hw + 2, -hh - 2);
      ctx.stroke();
      ctx.restore();
      applyInkStroke(ctx, lw);
      traceCraftPoly(ctx, pts, 335, 0.008);
      ctx.stroke();
      break;
    }

    case 'bc_coral_tri': {
      const pts: [number, number][] = [
        [0, -hh],
        [hw, hh],
        [-hw, hh],
      ];
      traceCraftPoly(ctx, pts, 336, 0.008);
      ctx.fillStyle = CRAFT.coral;
      ctx.fill();
      ctx.stroke();
      traceCraftPoly(
        ctx,
        [
          [0, -hh * 0.3],
          [hw * 0.45, hh * 0.65],
          [-hw * 0.45, hh * 0.65],
        ],
        3361,
        0.008,
      );
      ctx.fillStyle = CRAFT.ink;
      ctx.fill();
      break;
    }

    case 'bc_yellow_tri': {
      // Mask 10/11 -> left-angled mustard-yellow right triangle (top-right empty!)
      const pts: [number, number][] = [
        [-hw, -hh],
        [hw, hh],
        [-hw, hh],
      ];
      traceCraftPoly(ctx, pts, 337, 0.008);
      ctx.fillStyle = CRAFT.yellow;
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'bc_vert_strip': {
      traceCraftRect(ctx, -hw, -hh, w, h, 338);
      ctx.fillStyle = CRAFT.blue;
      ctx.fill();
      ctx.stroke();
      break;
    }

    case 'bc_tiny_x': {
      traceCraftRect(ctx, -hw, -hh, w, h, 339);
      ctx.fillStyle = CRAFT.cream;
      ctx.fill();
      ctx.stroke();
      const pad = 2;
      traceCraftLine(ctx, -hw + pad, -hh + pad, hw - pad, hh - pad, 3391);
      ctx.stroke();
      traceCraftLine(ctx, hw - pad, -hh + pad, -hw + pad, hh - pad, 3392);
      ctx.stroke();
      break;
    }

    case 'bc_blue_dial': {
      traceCraftRect(ctx, -hw, -hh, w, h, 340);
      ctx.fillStyle = CRAFT.blue;
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = CRAFT.cream;
      ctx.lineWidth = Math.max(1, lw * 0.75);
      ctx.beginPath();
      ctx.moveTo(-hw + 3, -hh + 3.5);
      ctx.lineTo(hw - 3, -hh + 3.5);
      ctx.stroke();
      applyInkStroke(ctx, lw);
      const rD = Math.min(hw, hh) * 0.48;
      traceCraftCircle(ctx, 0, 2, rD, 3401, 14, 0.01);
      ctx.fillStyle = CRAFT.white;
      ctx.fill();
      ctx.stroke();
      traceCraftCircle(ctx, 0, 2, rD * 0.52, 3402, 12, 0.01);
      ctx.fillStyle = CRAFT.teal;
      ctx.fill();
      ctx.stroke();
      break;
    }
  }

  ctx.restore();
}

function drawBcWheelVariant(
  ctx: CanvasRenderingContext2D,
  variant: BcWheelVariant,
  r: number,
  lw: number,
) {
  applyInkStroke(ctx, lw);

  switch (variant) {
    case 'bc_wheel_black':
      traceCraftCircle(ctx, 0, 0, r, 410, 18, 0.01);
      ctx.fillStyle = CRAFT.ink;
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = CRAFT.white;
      ctx.lineWidth = Math.max(1.3, lw * 1.1);
      traceCraftCircle(ctx, 0, 0, r * 0.56, 411, 16, 0.01);
      ctx.stroke();
      ctx.fillStyle = CRAFT.cream;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(2, r * 0.16), 0, Math.PI * 2);
      ctx.fill();
      break;

    case 'bc_wheel_red':
      traceCraftCircle(ctx, 0, 0, r, 412, 16, 0.01);
      ctx.fillStyle = CRAFT.coral;
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = CRAFT.ink;
      ctx.beginPath();
      ctx.arc(r * 0.35, 0, Math.max(1.8, r * 0.13), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = CRAFT.cream;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(2, r * 0.16), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      break;

    case 'bc_wheel_blue':
      traceCraftCircle(ctx, 0, 0, r, 413, 14, 0.01);
      ctx.fillStyle = CRAFT.blue;
      ctx.fill();
      ctx.stroke();
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2 + Math.PI / 4;
        ctx.fillStyle = CRAFT.cream;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * r * 0.45, Math.sin(a) * r * 0.45, Math.max(1.4, r * 0.14), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      break;

    case 'bc_wheel_yellow':
      traceCraftCircle(ctx, 0, 0, r, 414, 16, 0.01);
      ctx.fillStyle = CRAFT.yellow;
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = CRAFT.cream;
      ctx.beginPath();
      ctx.arc(r * 0.42, 0, Math.max(1.8, r * 0.14), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = CRAFT.ink;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(1.8, r * 0.16), 0, Math.PI * 2);
      ctx.fill();
      break;

    case 'bc_wheel_bigred':
      traceCraftCircle(ctx, 0, 0, r, 415, 18, 0.01);
      ctx.fillStyle = CRAFT.yellow;
      ctx.fill();
      ctx.stroke();
      traceCraftCircle(ctx, 0, 0, r * 0.74, 416, 16, 0.01);
      ctx.fillStyle = CRAFT.coral;
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = CRAFT.yellow;
      ctx.beginPath();
      ctx.arc(r * 0.36, 0, Math.max(2, r * 0.1), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = CRAFT.ink;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(2.2, r * 0.13), 0, Math.PI * 2);
      ctx.fill();
      break;

    case 'bc_wheel_biggreen':
      traceCraftCircle(ctx, 0, 0, r, 417, 18, 0.01);
      ctx.fillStyle = CRAFT.green;
      ctx.fill();
      ctx.stroke();
      traceCraftCircle(ctx, 0, 0, r * 0.7, 418, 16, 0.01);
      ctx.fillStyle = CRAFT.cream;
      ctx.fill();
      ctx.stroke();
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 4;
        traceCraftLine(
          ctx,
          Math.cos(a) * -r * 0.68,
          Math.sin(a) * -r * 0.68,
          Math.cos(a) * r * 0.68,
          Math.sin(a) * r * 0.68,
          4180 + i,
        );
        ctx.stroke();
      }
      traceCraftCircle(ctx, 0, 0, r * 0.24, 419, 12, 0.01);
      ctx.fillStyle = CRAFT.cream;
      ctx.fill();
      ctx.stroke();
      break;

    case 'bc_wheel_greencog':
      traceGearOutline(ctx, 0, 0, 10, r, r * 0.82, 420);
      ctx.fillStyle = CRAFT.green;
      ctx.fill();
      ctx.stroke();
      traceCraftCircle(ctx, 0, 0, r * 0.44, 421, 14, 0.01);
      ctx.fillStyle = CRAFT.coral;
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = CRAFT.ink;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(1.8, r * 0.12), 0, Math.PI * 2);
      ctx.fill();
      break;

    case 'bc_wheel_yellowcog':
      traceGearOutline(ctx, 0, 0, 8, r, r * 0.76, 422);
      ctx.fillStyle = CRAFT.yellow;
      ctx.fill();
      ctx.stroke();
      traceCraftCircle(ctx, 0, 0, r * 0.36, 423, 12, 0.01);
      ctx.fillStyle = CRAFT.cream;
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = CRAFT.ink;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(1.5, r * 0.14), 0, Math.PI * 2);
      ctx.fill();
      break;
  }
}

function drawBcEngineVariant(
  ctx: CanvasRenderingContext2D,
  variant: BcEngineVariant,
  lw: number,
  boxW: number,
  boxH: number,
  driveInput: number,
  timeSec: number,
  reducedMotion: boolean,
) {
  const hw = boxW * 0.5 - 1.5;
  const hh = boxH * 0.5 - 1.5;
  const spin = reducedMotion
    ? 0.2
    : timeSec * (1.2 + Math.abs(driveInput) * 10) * (driveInput < -0.05 ? -1 : 1);

  applyInkStroke(ctx, lw);

  if (variant === 'bc_engine_small') {
    traceRoundedRect(ctx, -hw + 5, -hh + 1, hw * 2 - 7, hh * 2 - 2, 6);
    ctx.fillStyle = CRAFT.blue;
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = CRAFT.cream;
    ctx.fillRect(hw - 10, -hh + 2, 7, hh * 2 - 4);
    traceCraftLine(ctx, hw - 10, -hh + 1, hw - 10, hh - 1, 760);
    ctx.stroke();

    ctx.save();
    ctx.translate(-hw + 8, -hh + 8);
    ctx.rotate(spin);
    traceGearOutline(ctx, 0, 0, 6, 8, 5.5, 761);
    ctx.fillStyle = CRAFT.coral;
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = CRAFT.cream;
    ctx.beginPath();
    ctx.arc(0, 0, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return;
  }

  // bc_engine_big (3×3 compact V-twin cylinder motor block)
  traceRoundedRect(ctx, -hw + 2, -hh + 10, hw * 2 - 4, hh * 2 - 11, 5);
  ctx.fillStyle = CRAFT.teal;
  ctx.fill();
  ctx.stroke();

  // Left & right angled cylinder heads
  for (const dir of [-1, 1]) {
    ctx.save();
    ctx.translate(dir * 9, -hh + 11);
    ctx.rotate(dir * 0.34);
    traceRoundedRect(ctx, -6, -11, 12, 16, 3);
    ctx.fillStyle = dir < 0 ? CRAFT.coral : CRAFT.yellow;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Spinning flywheel gear in front
  ctx.save();
  ctx.translate(0, 5);
  ctx.rotate(spin * 1.15);
  traceGearOutline(ctx, 0, 0, 8, 10.5, 7.8, 762);
  ctx.fillStyle = CRAFT.yellow;
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = CRAFT.cream;
  ctx.beginPath();
  ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

function drawBcBoosterBody(
  ctx: CanvasRenderingContext2D,
  lw: number,
  boxW: number,
  boxH: number,
  showArrow: boolean,
) {
  const hw = boxW * 0.5 - 1;
  const hh = boxH * 0.5 - 1;
  applyInkStroke(ctx, lw);

  // Top & bottom coral fins (matching mask 1000 / 1111 / 1000!)
  traceCraftPoly(
    ctx,
    [
      [-hw + 2, -hh * 0.32],
      [-hw, -hh],
      [-hw + 14, -hh * 0.32],
    ],
    841,
  );
  ctx.fillStyle = CRAFT.coral;
  ctx.fill();
  ctx.stroke();

  traceCraftPoly(
    ctx,
    [
      [-hw + 2, hh * 0.32],
      [-hw, hh],
      [-hw + 14, hh * 0.32],
    ],
    842,
  );
  ctx.fillStyle = CRAFT.coral;
  ctx.fill();
  ctx.stroke();

  // Exhaust nozzle
  traceCraftPoly(
    ctx,
    [
      [-hw + 2, -6],
      [-hw - 5, -9],
      [-hw - 5, 9],
      [-hw + 2, 6],
    ],
    843,
  );
  ctx.fillStyle = CRAFT.ink;
  ctx.fill();
  ctx.stroke();

  // Fuselage body
  ctx.beginPath();
  ctx.moveTo(-hw + 2, -8);
  ctx.lineTo(hw - 16, -8);
  ctx.quadraticCurveTo(hw - 4, -6, hw, 0);
  ctx.quadraticCurveTo(hw - 4, 6, hw - 16, 8);
  ctx.lineTo(-hw + 2, 8);
  ctx.closePath();
  ctx.fillStyle = CRAFT.yellow;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = CRAFT.coral;
  ctx.fillRect(hw - 16, -10, 18, 20);
  ctx.restore();
  ctx.stroke();

  traceCraftCircle(ctx, -4, 0, 3.6, 844, 12, 0.01);
  ctx.fillStyle = CRAFT.cream;
  ctx.fill();
  ctx.stroke();

  if (showArrow) {
    ctx.strokeStyle = CRAFT.coral;
    ctx.fillStyle = CRAFT.coral;
    ctx.lineWidth = Math.max(2, lw * 1.4);
    ctx.beginPath();
    ctx.moveTo(hw + 3, 0);
    ctx.lineTo(hw + 13, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(hw + 18, 0);
    ctx.lineTo(hw + 10, -4.5);
    ctx.lineTo(hw + 10, 4.5);
    ctx.closePath();
    ctx.fill();
  }
}

function drawBcHookBody(
  ctx: CanvasRenderingContext2D,
  lw: number,
  boxW: number,
  boxH: number,
) {
  const hw = boxW * 0.5 - 1;
  const hh = boxH * 0.5 - 1;
  applyInkStroke(ctx, lw);

  // Mounting block (left 2×2 cells of 3×2 mask 110/110)
  traceRoundedRect(ctx, -hw, -hh, boxW * 0.62, boxH - 2, 4);
  ctx.fillStyle = CRAFT.slate;
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = CRAFT.coral;
  ctx.fillRect(-hw + 3, -hh + 3, 6, boxH - 8);

  // Curved mechanical tow-hook clasp jaw extending right
  ctx.strokeStyle = CRAFT.ink;
  ctx.lineWidth = Math.max(3.6, lw * 2.3);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-hw + boxW * 0.6, 0);
  ctx.lineTo(hw - 7, 0);
  ctx.arc(hw - 6, 4, 6.5, -Math.PI * 0.5, Math.PI * 0.78);
  ctx.stroke();

  ctx.strokeStyle = CRAFT.yellow;
  ctx.lineWidth = Math.max(1.5, lw * 0.9);
  ctx.stroke();
}

function drawBcSteedBody(
  ctx: CanvasRenderingContext2D,
  lw: number,
  boxW: number,
  boxH: number,
) {
  const hw = boxW * 0.5 - 1.5;
  const hh = boxH * 0.5 - 1.5;
  applyInkStroke(ctx, lw);

  // Playful painted wooden craft steed matching mask 1100/1110/1111/1111
  const pts: [number, number][] = [
    [-hw + 2, -hh + 2],
    [-hw + 18, -hh + 2],
    [-hw + 26, -hh + 14],
    [-hw + 18, -2],
    [hw - 4, -2],
    [hw - 2, hh - 2],
    [-hw + 2, hh - 2],
  ];
  traceCraftPoly(ctx, pts, 850, 0.008);
  ctx.fillStyle = CRAFT.wood;
  ctx.fill();
  ctx.stroke();

  // Saddle blanket
  ctx.fillStyle = CRAFT.coral;
  ctx.fillRect(-4, -1, 20, 12);
  ctx.strokeRect(-4, -1, 20, 12);

  // Craft eye dot & wooden base stripe
  ctx.fillStyle = CRAFT.teal;
  ctx.fillRect(-hw + 3, hh - 9, boxW - 8, 6);
  ctx.strokeRect(-hw + 3, hh - 9, boxW - 8, 6);

  ctx.fillStyle = CRAFT.ink;
  ctx.beginPath();
  ctx.arc(-hw + 13, -hh + 9, 2.2, 0, Math.PI * 2);
  ctx.fill();
}

function drawBcGuardBody(
  ctx: CanvasRenderingContext2D,
  lw: number,
  boxW: number,
  boxH: number,
) {
  const hw = boxW * 0.5 - 1.5;
  const hh = boxH * 0.5 - 1.5;
  applyInkStroke(ctx, lw);

  // Painted wooden visor & lance crest matching mask 111/111/011
  const pts: [number, number][] = [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw + boxW / 3, hh],
    [-hw + boxW / 3, hh - boxH / 3],
    [-hw, hh - boxH / 3],
  ];
  traceCraftPoly(ctx, pts, 855, 0.008);
  ctx.fillStyle = CRAFT.blue;
  ctx.fill();
  ctx.stroke();

  // Yellow crest & visor slit
  ctx.fillStyle = CRAFT.yellow;
  ctx.fillRect(-hw + 4, -hh + 3, boxW - 10, 7);
  ctx.strokeRect(-hw + 4, -hh + 3, boxW - 10, 7);

  ctx.fillStyle = CRAFT.ink;
  ctx.fillRect(-2, -3, hw - 1, 5);

  ctx.fillStyle = CRAFT.coral;
  ctx.fillRect(-hw + boxW / 3 + 3, 5, boxW * 0.52, hh - 8);
  ctx.strokeRect(-hw + boxW / 3 + 3, 5, boxW * 0.52, hh - 8);
}

function drawBcHingeBody(
  ctx: CanvasRenderingContext2D,
  lw: number,
  boxW: number,
  boxH: number,
) {
  const hw = boxW * 0.5 - 1.5;
  const hh = boxH * 0.5 - 1.5;
  applyInkStroke(ctx, lw);

  // Dual teal clevis plates
  traceRoundedRect(ctx, -hw, -hh, hw * 2, hh * 2, 6);
  ctx.fillStyle = CRAFT.teal;
  ctx.fill();
  ctx.stroke();

  // Horizontal & vertical joint seam marks
  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = Math.max(1.2, lw * 0.9);
  ctx.beginPath();
  ctx.moveTo(-hw + 3, 0);
  ctx.lineTo(hw - 3, 0);
  ctx.moveTo(0, -hh + 3);
  ctx.lineTo(0, hh - 3);
  ctx.stroke();

  // Brass central revolute pivot pin
  applyInkStroke(ctx, lw);
  traceCraftCircle(ctx, 0, 0, Math.min(hw, hh) * 0.62, 860, 14, 0.01);
  ctx.fillStyle = CRAFT.yellow;
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = CRAFT.ink;
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(2.2, Math.min(hw, hh) * 0.22), 0, Math.PI * 2);
  ctx.fill();
}

// ============================================================================
// EXACT PER-COMPONENT ENEMY CONTRAPTIONS (Thin-Line Craft Art — ZERO Phantom Spikes)
// ============================================================================

function drawEnemyWheel(
  ctx: CanvasRenderingContext2D,
  r: number,
  spin: number,
  rimColor: string,
  lw: number,
) {
  ctx.save();
  ctx.rotate(spin);
  applyInkStroke(ctx, lw);

  traceCraftCircle(ctx, 0, 0, r, 650, 14, 0.012);
  ctx.fillStyle = CRAFT.ink;
  ctx.fill();
  ctx.stroke();

  traceCraftCircle(ctx, 0, 0, Math.max(3, r * 0.56), 651, 12, 0.01);
  ctx.fillStyle = rimColor;
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-r * 0.45, 0);
  ctx.lineTo(r * 0.45, 0);
  ctx.stroke();

  ctx.fillStyle = CRAFT.cream;
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(1.8, r * 0.18), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawEnemySeatCore(
  ctx: CanvasRenderingContext2D,
  halfW: number,
  halfH: number,
  facing: -1 | 1,
  isBoss: boolean,
  timeSec: number,
  lw: number,
) {
  ctx.save();
  applyInkStroke(ctx, lw);
  const w = halfW * 2 - 2;
  const h = halfH * 2 - 2;

  traceRoundedRect(ctx, -w * 0.5, -h * 0.5, w, h, 6);
  ctx.fillStyle = isBoss ? CRAFT.coral : CRAFT.teal;
  ctx.fill();
  ctx.stroke();

  // Top visor cap
  ctx.fillStyle = isBoss ? CRAFT.yellow : CRAFT.coral;
  ctx.fillRect(-w * 0.5 + 1, -h * 0.5 + 1, w - 2, 6);

  // Expressive angry bot sensor eye
  const eyeR = Math.max(5.5, halfW * 0.48);
  traceCraftCircle(ctx, facing * 2, 2, eyeR, 720, 12, 0.01);
  ctx.fillStyle = CRAFT.cream;
  ctx.fill();
  ctx.stroke();

  const pulse = isBoss ? 0.8 + 0.2 * Math.sin(timeSec * 6) : 1;
  ctx.fillStyle = isBoss ? CRAFT.coral : CRAFT.ink;
  ctx.beginPath();
  ctx.arc(
    facing * 2 + facing * eyeR * 0.3,
    2,
    Math.max(2, eyeR * 0.44 * pulse),
    0,
    Math.PI * 2,
  );
  ctx.fill();

  // Angry brow line
  ctx.strokeStyle = CRAFT.ink;
  ctx.lineWidth = lw * 1.25;
  ctx.beginPath();
  ctx.moveTo(facing * 2 - eyeR * 0.85, 2 - eyeR * 0.65 - facing * 1.8);
  ctx.lineTo(facing * 2 + eyeR * 0.85, 2 - eyeR * 0.65 + facing * 1.8);
  ctx.stroke();
  ctx.restore();
}

export function drawEnemyContraption(
  ctx: CanvasRenderingContext2D,
  enemy: SimEnemy,
  timeSec: number,
  reducedMotion = false,
) {
  if (enemy.destroyed) return;

  const lw = 1.9;
  const jitter =
    !reducedMotion && enemy.hitFlash > 0.05
      ? Math.sin(timeSec * 85) * 3.0 * enemy.hitFlash
      : 0;

  ctx.save();
  ctx.translate(enemy.x + jitter, enemy.y);
  ctx.rotate(enemy.angle);
  applyInkStroke(ctx, lw);

  // Render structural blocks first, then seat & spikes, then wheels cleanly on top
  const compOrder: Record<string, number> = {
    wood: 1,
    block: 1,
    seat: 2,
    spike: 3,
    wheel: 4,
  };
  const sorted = [...enemy.components].sort(
    (a, b) => (compOrder[a.kind] ?? 1) - (compOrder[b.kind] ?? 1),
  );

  for (const comp of sorted) {
    if (comp.destroyed) continue;
    ctx.save();
    ctx.translate(comp.localX, comp.localY);
    const hw = comp.halfW - 0.8;
    const hh = comp.halfH - 0.8;
    const w = hw * 2;
    const h = hh * 2;

    if (comp.kind === 'wood') {
      traceCraftRect(ctx, -hw, -hh, w, h, 811, 0.008);
      ctx.fillStyle = enemy.isBoss ? CRAFT.slate : CRAFT.wood;
      ctx.fill();
      ctx.stroke();

      // Subtle craft grain / boss armor rivet
      ctx.strokeStyle = enemy.isBoss
        ? 'rgba(242, 185, 56, 0.65)'
        : 'rgba(30, 30, 30, 0.28)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-hw + 4, 0);
      ctx.lineTo(hw - 4, 0);
      ctx.stroke();

      if (comp.hp < comp.maxHp * 0.65) {
        ctx.strokeStyle = CRAFT.coral;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(-hw + 5, -hh + 5);
        ctx.lineTo(2, 1);
        ctx.lineTo(hw - 5, hh - 4);
        ctx.stroke();
      }
    } else if (comp.kind === 'block') {
      traceCraftRect(ctx, -hw, -hh, w, h, 812, 0.008);
      ctx.fillStyle = CRAFT.slate;
      ctx.fill();
      ctx.stroke();

      traceCraftRect(ctx, -hw + 4, -hh + 4, w - 8, h - 8, 813, 0.008);
      ctx.fillStyle = CRAFT.cream;
      ctx.fill();
      ctx.stroke();

      traceCraftLine(ctx, -hw + 4, -hh + 4, hw - 4, hh - 4, 814);
      ctx.stroke();
    } else if (comp.kind === 'wheel') {
      drawEnemyWheel(
        ctx,
        comp.halfW - 0.5,
        enemy.wheelSpin,
        enemy.isBoss ? CRAFT.yellow : CRAFT.coral,
        lw,
      );
    } else if (comp.kind === 'seat') {
      drawEnemySeatCore(
        ctx,
        comp.halfW,
        comp.halfH,
        comp.flippedX ? -1 : 1,
        enemy.isBoss,
        timeSec,
        lw,
      );
    } else if (comp.kind === 'spike') {
      ctx.save();
      if (comp.flippedX) {
        ctx.scale(-1, 1);
      }
      drawSpikeBody(ctx, lw, comp.halfW * 2, comp.halfH * 2);
      ctx.restore();
    }

    if (comp.hitFlash > 0.05 && !reducedMotion) {
      ctx.fillStyle = `rgba(255, 255, 255, ${(0.45 * comp.hitFlash).toFixed(2)})`;
      ctx.fillRect(-hw, -hh, w, h);
    }

    ctx.restore();
  }

  ctx.restore();

  // Brief charge telegraph indicator above wave cars
  if ((enemy.telegraphTimer ?? 0) > 0) {
    ctx.save();
    const ty = enemy.y - enemy.height * 0.5 - 24;
    ctx.fillStyle = CRAFT.coral;
    ctx.strokeStyle = CRAFT.ink;
    ctx.lineWidth = 2;
    traceRoundedRect(ctx, enemy.x - 13, ty - 11, 26, 22, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = CRAFT.white;
    ctx.font = '900 13px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', enemy.x, ty + 1);
    ctx.restore();
  }

  // World-space crisp HP bar (always shown on Boss, shown when damaged on regular enemies)
  if (enemy.isBoss || enemy.hp < enemy.maxHp) {
    const ratio = Math.max(0, Math.min(1, enemy.hp / Math.max(1, enemy.maxHp)));
    const barW = enemy.isBoss ? 140 : 60;
    const barH = enemy.isBoss ? 10 : 7;
    const bx = enemy.x - barW * 0.5;
    const by = enemy.y - enemy.height * 0.5 - (enemy.isBoss ? 26 : 18);

    ctx.save();
    if (enemy.isBoss) {
      ctx.fillStyle = CRAFT.ink;
      ctx.font = '800 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText('IRON BEHEMOTH', enemy.x, by - 3);
    }
    ctx.fillStyle = CRAFT.ink;
    ctx.fillRect(bx - 2, by - 2, barW + 4, barH + 4);
    ctx.fillStyle = '#E6DCC8';
    ctx.fillRect(bx, by, barW, barH);
    ctx.fillStyle = enemy.isBoss
      ? CRAFT.coral
      : ratio > 0.45
        ? CRAFT.yellow
        : CRAFT.coral;
    ctx.fillRect(bx, by, barW * ratio, barH);
    ctx.restore();
  }
}

// ============================================================================
// THE BEAST — LEVEL 6 ENORMOUS MULTI-PHASE BOSS CONTRAPTION (Thin-Line Craft Art)
// ============================================================================

export function drawBeastBoss(
  ctx: CanvasRenderingContext2D,
  beast: SimBeastBoss,
  timeSec: number,
  reducedMotion = false,
) {
  if (beast.defeated) return;

  const lw = 2.4;
  const jitter =
    !reducedMotion && (beast.hitFlash > 0.05 || beast.phase === 3)
      ? Math.sin(timeSec * 82) *
        (beast.hitFlash > 0.05 ? 4.2 * beast.hitFlash : 1.2)
      : 0;

  ctx.save();
  ctx.translate(beast.x + jitter, beast.y);
  ctx.rotate(beast.angle);
  // Mirror cleanly by facing so local +X always points toward The Beast's front jaws!
  ctx.scale(beast.facing, 1);
  applyInkStroke(ctx, lw);

  const isTelegraph = beast.state === 'telegraph';
  const isRecovery = beast.state === 'recovery';
  const corePulse = reducedMotion
    ? 0.85
    : 0.65 + 0.35 * Math.sin(timeSec * (isRecovery ? 12 : isTelegraph ? 15 : 5));

  // 1. Rear Exhaust Smokestacks & Dorsal Vulnerable Core Reactor Vent (-68, -78)
  ctx.save();
  // Dual iron exhaust pipes
  traceRoundedRect(ctx, -126, -104, 18, 46, 4);
  ctx.fillStyle = CRAFT.slate;
  ctx.fill();
  ctx.stroke();
  traceRoundedRect(ctx, -104, -96, 16, 38, 4);
  ctx.fillStyle = CRAFT.slate;
  ctx.fill();
  ctx.stroke();

  // Upper Dorsal Vulnerable Core Dome (glowing golden-tangerine vent)
  const ventGlowR = isRecovery ? 44 : 34;
  ctx.fillStyle = isRecovery
    ? `rgba(242, 185, 56, ${(0.34 * corePulse).toFixed(2)})`
    : `rgba(242, 106, 39, ${(0.22 * corePulse).toFixed(2)})`;
  ctx.beginPath();
  ctx.arc(-68, -74, ventGlowR, 0, Math.PI * 2);
  ctx.fill();

  traceRoundedRect(ctx, -98, -88, 60, 28, 8);
  ctx.fillStyle = '#1D3D5C';
  ctx.fill();
  ctx.stroke();

  // Glowing reactor core window
  traceRoundedRect(ctx, -90, -82, 44, 16, 5);
  ctx.fillStyle =
    beast.coreFlash > 0.1
      ? CRAFT.white
      : isRecovery
        ? '#FFE066'
        : CRAFT.yellow;
  ctx.fill();
  ctx.stroke();

  // Reactor louver bars
  ctx.strokeStyle = CRAFT.coral;
  ctx.lineWidth = 2;
  for (const gx of [-78, -68, -58]) {
    ctx.beginPath();
    ctx.moveTo(gx, -80);
    ctx.lineTo(gx, -68);
    ctx.stroke();
  }
  ctx.restore();

  // 2. Prominent Top Dorsal Triangular Spikes (charcoal + coral tips)
  applyInkStroke(ctx, lw);
  const dorsalSpikes = [-26, 6, 38, 70];
  for (let i = 0; i < dorsalSpikes.length; i++) {
    const sx = dorsalSpikes[i];
    const sh = i % 2 === 0 ? 34 : 26;
    ctx.beginPath();
    ctx.moveTo(sx - 15, -72);
    ctx.lineTo(sx + 2, -72 - sh);
    ctx.lineTo(sx + 16, -72);
    ctx.closePath();
    ctx.fillStyle = CRAFT.ink;
    ctx.fill();
    ctx.stroke();

    // Coral accent tip
    ctx.beginPath();
    ctx.moveTo(sx - 6, -72 - sh * 0.52);
    ctx.lineTo(sx + 2, -72 - sh);
    ctx.lineTo(sx + 8, -72 - sh * 0.52);
    ctx.closePath();
    ctx.fillStyle = CRAFT.coral;
    ctx.fill();
  }

  // 3. Massive Layered Deep Mineral-Blue Chassis Hull
  const hullPts: [number, number][] = [
    [-142, 68],
    [-148, -16],
    [-124, -64],
    [-34, -76],
    [84, -76],
    [136, -42],
    [122, 68],
  ];
  traceCraftPoly(ctx, hullPts, 960, 0.005, 0.005);
  ctx.fillStyle = '#1D3D5C';
  ctx.fill();
  ctx.stroke();

  // Coral mid-chassis armor band + golden rivets
  traceRoundedRect(ctx, -134, -22, 232, 34, 6);
  ctx.fillStyle = CRAFT.coral;
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = CRAFT.yellow;
  for (let rx = -118; rx <= 82; rx += 34) {
    ctx.beginPath();
    ctx.arc(rx, -5, 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Lower armored undercarriage skirt
  traceRoundedRect(ctx, -136, 34, 248, 34, 6);
  ctx.fillStyle = CRAFT.slate;
  ctx.fill();
  ctx.stroke();

  // 4. Glowing Exposed Jaw/Chest Vulnerable Core Bay (+92, +24)
  ctx.save();
  const bayR = isRecovery ? 38 : 28;
  ctx.fillStyle = isRecovery
    ? `rgba(255, 224, 102, ${(0.45 * corePulse).toFixed(2)})`
    : `rgba(242, 185, 56, ${(0.28 * corePulse).toFixed(2)})`;
  ctx.beginPath();
  ctx.arc(96, 22, bayR, 0, Math.PI * 2);
  ctx.fill();

  traceCraftCircle(ctx, 94, 22, 22, 961, 14, 0.01);
  ctx.fillStyle = CRAFT.ink;
  ctx.fill();
  ctx.stroke();

  traceCraftCircle(ctx, 94, 22, 15, 962, 12, 0.01);
  ctx.fillStyle =
    beast.coreFlash > 0.1
      ? CRAFT.white
      : isRecovery
        ? '#FFE066'
        : CRAFT.yellow;
  ctx.fill();
  ctx.stroke();

  // Inner orange-coral core spark
  ctx.fillStyle = isRecovery ? CRAFT.white : '#F26A27';
  ctx.beginPath();
  ctx.arc(94, 22, 6.5 * corePulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 5. Articulated Chomping Lower Jaw (pivots at x=86, y=42)
  const lowerJawAngle = beast.jawOpen * 0.44;
  ctx.save();
  ctx.translate(86, 42);
  ctx.rotate(lowerJawAngle);
  applyInkStroke(ctx, lw);

  const lJawPts: [number, number][] = [
    [-8, -6],
    [82, -10],
    [94, 10],
    [76, 24],
    [-12, 22],
  ];
  traceCraftPoly(ctx, lJawPts, 963, 0.006, 0.005);
  ctx.fillStyle = '#1D3D5C';
  ctx.fill();
  ctx.stroke();

  // Lower jaw interlocking charcoal & cream triangular teeth
  for (let tx = 14; tx <= 74; tx += 20) {
    ctx.beginPath();
    ctx.moveTo(tx - 8, -8);
    ctx.lineTo(tx, -28);
    ctx.lineTo(tx + 8, -8);
    ctx.closePath();
    ctx.fillStyle = tx > 60 ? CRAFT.coral : CRAFT.cream;
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  // 6. Articulated Upper Armored Brow & Chomping Upper Jaw (pivots at x=84, y=-22)
  const upperJawAngle = -beast.jawOpen * 0.34;
  ctx.save();
  ctx.translate(84, -22);
  ctx.rotate(upperJawAngle);
  applyInkStroke(ctx, lw);

  // Heavy coral armored brow shield
  const browPts: [number, number][] = [
    [-22, -48],
    [48, -42],
    [96, -6],
    [86, 18],
    [-12, 16],
  ];
  traceCraftPoly(ctx, browPts, 964, 0.006, 0.005);
  ctx.fillStyle = CRAFT.coral;
  ctx.fill();
  ctx.stroke();

  // Golden armor trim strip on brow
  ctx.fillStyle = CRAFT.yellow;
  ctx.fillRect(-10, -34, 58, 10);
  ctx.strokeRect(-10, -34, 58, 10);

  // Upper jaw downward teeth
  for (let tx = 16; tx <= 76; tx += 20) {
    ctx.beginPath();
    ctx.moveTo(tx - 8, 16);
    ctx.lineTo(tx + 2, 36);
    ctx.lineTo(tx + 9, 16);
    ctx.closePath();
    ctx.fillStyle = tx > 60 ? CRAFT.ink : CRAFT.cream;
    ctx.fill();
    ctx.stroke();
  }

  // Expressive glowing mechanical Beast eye!
  traceCraftCircle(ctx, 26, -8, 15, 965, 14, 0.01);
  ctx.fillStyle = CRAFT.cream;
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle =
    isTelegraph || beast.phase === 3
      ? '#F26A27'
      : isRecovery
        ? CRAFT.slateLight
        : CRAFT.ink;
  ctx.beginPath();
  ctx.arc(31, -8, isTelegraph ? 8.5 : 6.5, 0, Math.PI * 2);
  ctx.fill();

  // Fierce angled brow ridge
  ctx.strokeStyle = CRAFT.ink;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(8, -22);
  ctx.lineTo(44, -14);
  ctx.stroke();

  // Prominent nose horn spike
  applyInkStroke(ctx, lw);
  ctx.beginPath();
  ctx.moveTo(64, -26);
  ctx.lineTo(106, -46);
  ctx.lineTo(84, -8);
  ctx.closePath();
  ctx.fillStyle = CRAFT.ink;
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // 7. Five Massive Heavy Spinning Wheels along the bottom (r = 32px, y = +76 -> bottom +108)
  const wheelXs = [-116, -58, 0, 58, 114];
  for (const wx of wheelXs) {
    ctx.save();
    ctx.translate(wx, 76);
    ctx.rotate(beast.wheelSpin * beast.facing);
    applyInkStroke(ctx, lw);

    // 10-lug giant monster tire
    traceGearOutline(ctx, 0, 0, 10, 32, 27.5, 970);
    ctx.fillStyle = CRAFT.ink;
    ctx.fill();
    ctx.stroke();

    // Mineral-blue heavy rim
    traceCraftCircle(ctx, 0, 0, 19.5, 971, 16, 0.01);
    ctx.fillStyle = '#1D3D5C';
    ctx.fill();
    ctx.stroke();

    // Golden center hub & spokes
    ctx.strokeStyle = CRAFT.yellow;
    ctx.lineWidth = 2.6;
    for (let s = 0; s < 3; s++) {
      const a = (s * Math.PI) / 3;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * -17, Math.sin(a) * -17);
      ctx.lineTo(Math.cos(a) * 17, Math.sin(a) * 17);
      ctx.stroke();
    }

    applyInkStroke(ctx, lw);
    traceCraftCircle(ctx, 0, 0, 8.5, 972, 12, 0.01);
    ctx.fillStyle = CRAFT.yellow;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Hit-flash tint
  if (beast.hitFlash > 0.08 && !reducedMotion) {
    ctx.fillStyle = `rgba(255, 255, 255, ${(0.32 * beast.hitFlash).toFixed(2)})`;
    traceCraftPoly(ctx, hullPts, 960, 0.005, 0.005);
    ctx.fill();
  }

  ctx.restore();

  // World-space clear Telegraph / Recovery callout above The Beast
  if (isTelegraph || isRecovery) {
    ctx.save();
    const label = isRecovery
      ? '★ CORE OPEN! ★'
      : beast.pendingAttack === 'jaw_slam'
        ? '⚠ JAW SLAM!'
        : beast.pendingAttack === 'frenzy_surge'
          ? '⚠ FRENZY SURGE!'
          : '⚠ CHARGING!';
    const badgeW = 148;
    const bx = beast.x - badgeW * 0.5;
    const by = beast.y - 146;
    ctx.fillStyle = isRecovery ? CRAFT.yellow : CRAFT.coral;
    ctx.strokeStyle = CRAFT.ink;
    ctx.lineWidth = 2.2;
    traceRoundedRect(ctx, bx, by, badgeW, 26, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isRecovery ? CRAFT.ink : CRAFT.white;
    ctx.font = '800 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, beast.x, by + 13);
    ctx.restore();
  }
}

// ============================================================================
// SOLID BOSS GATE & PRINCESS RESCUE PAVILION (Level 6 Finale Art)
// ============================================================================

export function drawBossGateAndPavilion(
  ctx: CanvasRenderingContext2D,
  gate: SimBossGate | null,
  pavilion: PrincessPavilionSpawn | null,
  princessRescued: boolean,
  timeSec: number,
  reducedMotion = false,
) {
  // 1. Solid Vertical Boss Gate (visibly lifts when The Beast is defeated!)
  if (gate) {
    const liftY = gate.openProgress * 290;
    const gateTop = gate.groundY - gate.height - liftY;
    const gateBottom = gate.groundY - liftY;

    ctx.save();
    applyInkStroke(ctx, 2.4);

    // Side structural guide pillars (stay grounded while gate lifts!)
    ctx.fillStyle = '#1D3D5C';
    ctx.fillRect(gate.x - 14, gate.groundY - 340, 14, 340);
    ctx.strokeRect(gate.x - 14, gate.groundY - 340, 14, 340);
    ctx.fillRect(gate.x + gate.width, gate.groundY - 340, 14, 340);
    ctx.strokeRect(gate.x + gate.width, gate.groundY - 340, 14, 340);

    // Top mechanical arch header & lifting gear
    traceRoundedRect(ctx, gate.x - 24, gate.groundY - 376, gate.width + 48, 42, 8);
    ctx.fillStyle = '#1D3D5C';
    ctx.fill();
    ctx.stroke();

    // Spinning winch gear on top header
    ctx.save();
    ctx.translate(gate.x + gate.width * 0.5, gate.groundY - 355);
    ctx.rotate(gate.openProgress * Math.PI * 5);
    traceGearOutline(ctx, 0, 0, 8, 15, 11, 981);
    ctx.fillStyle = gate.opened ? '#2F855A' : CRAFT.yellow;
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Moving heavy steel-and-chevron vertical gate slab
    ctx.fillStyle = CRAFT.slate;
    ctx.fillRect(gate.x, gateTop, gate.width, gate.height);

    // Hazard diagonal stripes on lower portion
    ctx.save();
    ctx.beginPath();
    ctx.rect(gate.x, gateBottom - 260, gate.width, 260);
    ctx.clip();
    ctx.fillStyle = '#343D48';
    ctx.fillRect(gate.x, gateBottom - 260, gate.width, 260);
    ctx.fillStyle = gate.opened ? '#2F855A' : CRAFT.yellow;
    for (let sy = gateBottom - 280; sy < gateBottom + 40; sy += 34) {
      ctx.beginPath();
      ctx.moveTo(gate.x, sy);
      ctx.lineTo(gate.x + gate.width, sy + 18);
      ctx.lineTo(gate.x + gate.width, sy + 32);
      ctx.lineTo(gate.x, sy + 14);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    ctx.strokeStyle = CRAFT.ink;
    ctx.lineWidth = 3;
    ctx.strokeRect(gate.x, gateTop, gate.width, gate.height);

    // Prominent Boss Gate Lock Emblem Badge
    const lockY = gateBottom - 115;
    traceRoundedRect(ctx, gate.x - 10, lockY - 24, gate.width + 20, 48, 10);
    ctx.fillStyle = gate.opened ? '#2F855A' : CRAFT.coral;
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = CRAFT.white;
    ctx.font = '800 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(gate.opened ? 'OPEN' : 'BOSS', gate.x + gate.width * 0.5, lockY - 6);
    ctx.fillText(gate.opened ? '▲' : 'GATE', gate.x + gate.width * 0.5, lockY + 9);
    ctx.restore();
  }

  // 2. Celebratory Princess Rescue Pavilion & Friendly Waving Craft-Kit Princess!
  if (pavilion) {
    const px = pavilion.x;
    const gy = pavilion.groundY;
    const halfW = pavilion.width * 0.5;
    const colH = 190;
    const roofY = gy - colH;

    ctx.save();
    applyInkStroke(ctx, 2.2);

    // Decorative raised wooden/stone dais platform
    traceRoundedRect(ctx, px - halfW + 18, gy - 14, pavilion.width - 36, 16, 4);
    ctx.fillStyle = CRAFT.cream;
    ctx.fill();
    ctx.stroke();

    // Left & right mineral-blue pavilion columns
    for (const cx of [px - halfW + 34, px + halfW - 34]) {
      ctx.fillStyle = '#1D3D5C';
      ctx.fillRect(cx - 8, roofY, 16, colH - 12);
      ctx.strokeRect(cx - 8, roofY, 16, colH - 12);
      ctx.fillStyle = CRAFT.yellow;
      ctx.fillRect(cx - 12, roofY, 24, 10);
      ctx.strokeRect(cx - 12, roofY, 24, 10);
    }

    // Scalloped Pavilion Awning Canopy (bright tangerine & warm cream stripes)
    const stripeCount = 8;
    const roofW = pavilion.width - 20;
    const roofL = px - roofW * 0.5;
    const sw = roofW / stripeCount;

    ctx.beginPath();
    ctx.moveTo(roofL - 8, roofY);
    ctx.lineTo(px, roofY - 64);
    ctx.lineTo(roofL + roofW + 8, roofY);
    ctx.closePath();
    ctx.fillStyle = '#F26A27';
    ctx.fill();
    ctx.save();
    ctx.clip();
    for (let i = 0; i < stripeCount; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#F26A27' : CRAFT.cream;
      ctx.fillRect(roofL + i * sw, roofY - 66, sw + 0.5, 70);
    }
    ctx.restore();
    ctx.stroke();

    // Scallop trim hanging along awning edge
    for (let i = 0; i < stripeCount; i++) {
      const sx = roofL + i * sw + sw * 0.5;
      ctx.beginPath();
      ctx.arc(sx, roofY, sw * 0.5, 0, Math.PI);
      ctx.fillStyle = i % 2 === 0 ? '#F26A27' : CRAFT.cream;
      ctx.fill();
      ctx.stroke();
    }

    // Wavy Pennant Banner Pole on Pavilion Peak!
    const poleTopY = roofY - 124;
    ctx.strokeStyle = CRAFT.ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(px, roofY - 62);
    ctx.lineTo(px, poleTopY);
    ctx.stroke();

    const wave = reducedMotion ? 0 : Math.sin(timeSec * 5.2) * 6;
    ctx.beginPath();
    ctx.moveTo(px, poleTopY + 4);
    ctx.quadraticCurveTo(px + 32, poleTopY + 2 + wave, px + 68, poleTopY + 14 - wave * 0.5);
    ctx.quadraticCurveTo(px + 32, poleTopY + 26 + wave, px, poleTopY + 28);
    ctx.closePath();
    ctx.fillStyle = '#F26A27';
    ctx.fill();
    ctx.stroke();

    // Golden crown finial on flagpole
    ctx.fillStyle = CRAFT.yellow;
    ctx.beginPath();
    ctx.arc(px, poleTopY, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // --- Friendly Waving Thin-Line Craft-Kit PRINCESS Character ---
    const charX = px + 36;
    const charBaseY = gy - 14;
    const excited = Boolean(gate?.opened || princessRescued);
    const bounce =
      reducedMotion ? 0 : Math.abs(Math.sin(timeSec * (excited ? 6.5 : 2.6))) * (excited ? 6 : 2);
    const waveAng = reducedMotion
      ? -0.6
      : -0.75 + Math.sin(timeSec * (excited ? 9.5 : 4.2)) * (excited ? 0.52 : 0.28);

    ctx.save();
    ctx.translate(charX, charBaseY - bounce);
    applyInkStroke(ctx, 2.0);

    // Flowing geometric coral-and-cream gown
    ctx.beginPath();
    ctx.moveTo(-10, -48);
    ctx.lineTo(10, -48);
    ctx.lineTo(24, 0);
    ctx.lineTo(-24, 0);
    ctx.closePath();
    ctx.fillStyle = CRAFT.coral;
    ctx.fill();
    ctx.stroke();

    // Cream apron panel & golden sash
    ctx.beginPath();
    ctx.moveTo(-6, -42);
    ctx.lineTo(6, -42);
    ctx.lineTo(11, 0);
    ctx.lineTo(-11, 0);
    ctx.closePath();
    ctx.fillStyle = CRAFT.cream;
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = CRAFT.yellow;
    ctx.fillRect(-11, -44, 22, 6);
    ctx.strokeRect(-11, -44, 22, 6);

    // Left waving arm (facing left toward approaching player!)
    ctx.save();
    ctx.translate(-10, -42);
    ctx.rotate(waveAng);
    ctx.strokeStyle = CRAFT.ink;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-22, -14);
    ctx.stroke();
    ctx.fillStyle = '#FCE1C6';
    ctx.beginPath();
    ctx.arc(-23, -15, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Right arm (waves happily too once gate opens!)
    ctx.save();
    ctx.translate(10, -42);
    ctx.rotate(excited ? -waveAng : 0.4);
    ctx.strokeStyle = CRAFT.ink;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(18, excited ? -12 : 12);
    ctx.stroke();
    ctx.fillStyle = '#FCE1C6';
    ctx.beginPath();
    ctx.arc(19, excited ? -13 : 13, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Hair silhouette behind head
    ctx.fillStyle = '#D99B38';
    ctx.beginPath();
    ctx.arc(0, -64, 17, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Smiling friendly craft-kit face
    ctx.fillStyle = '#FCE1C6';
    ctx.beginPath();
    ctx.arc(-1, -63, 13.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Eyes & happy smile
    ctx.fillStyle = CRAFT.ink;
    ctx.beginPath();
    ctx.arc(-6, -65, 2.0, 0, Math.PI * 2);
    ctx.arc(3, -65, 2.0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = CRAFT.ink;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(-1.5, -60, 4.5, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();

    // Golden 3-point Royal Crown!
    ctx.beginPath();
    ctx.moveTo(-11, -76);
    ctx.lineTo(-13, -90);
    ctx.lineTo(-4, -82);
    ctx.lineTo(0, -93);
    ctx.lineTo(4, -82);
    ctx.lineTo(13, -90);
    ctx.lineTo(11, -76);
    ctx.closePath();
    ctx.fillStyle = CRAFT.yellow;
    ctx.fill();
    ctx.stroke();

    // Speech cheer bubble once the Boss Gate opens!
    if (excited) {
      const bubbleText = princessRescued ? 'Hooray! ★' : 'Come here!';
      ctx.fillStyle = CRAFT.white;
      ctx.strokeStyle = CRAFT.ink;
      ctx.lineWidth = 1.8;
      traceRoundedRect(ctx, -46, -124, 92, 24, 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#1D3D5C';
      ctx.font = '800 11px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(bubbleText, 0, -112);
    }

    ctx.restore();
    ctx.restore();
  }
}
