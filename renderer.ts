import {
  BUILDER_SCALE,
  getPartOccupancyMask,
  parseBuilderTerrain,
} from './builderChallengesData';
import {FINE_SUBDIV, getConfig, MAJOR_CELL_PX, THEME} from './constants';
import {
  BlueprintPart,
  BuilderSimState,
  LevelDefinition,
  PartType,
  PartVariant,
  PhysicsWorldState,
  RotationDeg,
  ValidationResult,
  WorkbenchGridBounds,
} from './gameTypes';
import {
  getBlueprintPartFootprint,
  getLevelGridSize,
  PART_SPECS,
} from './levels';
import {
  drawBeastBoss,
  drawBoosterFlame,
  drawBossGateAndPavilion,
  drawCoinVisual,
  drawEnemyContraption,
  drawEnergyCellVisual,
  drawPartVisual,
} from './partRenderer';
import {
  computeBlueprintCoM,
  computeWheelMountPoint,
  getGoalZoneBounds,
  isWheelAxleMounted,
  localToWorld,
  ResolvedPlacement,
  WHEEL_MAX_COMPRESS,
  WHEEL_MAX_DROOP,
  WHEEL_REST_OFFSET,
} from './physicsEngine';
import {drawAsset} from './utils/helper';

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

let cachedPaperGrainCanvas: HTMLCanvasElement | null = null;
const paperPatternCache = new WeakMap<
  CanvasRenderingContext2D,
  CanvasPattern | null
>();

function getPaperGrainPattern(
  ctx: CanvasRenderingContext2D,
): CanvasPattern | null {
  if (paperPatternCache.has(ctx)) {
    return paperPatternCache.get(ctx) ?? null;
  }
  if (typeof document === 'undefined') return null;

  if (!cachedPaperGrainCanvas) {
    const off = document.createElement('canvas');
    off.width = 160;
    off.height = 160;
    const octx = off.getContext('2d');
    if (octx) {
      octx.clearRect(0, 0, 160, 160);
      octx.strokeStyle = 'rgba(138, 122, 96, 0.045)';
      octx.lineWidth = 1;
      for (let i = 0; i < 160; i += 8) {
        octx.beginPath();
        octx.moveTo(i + 0.5, 0);
        octx.lineTo(i + 0.5, 160);
        octx.moveTo(0, i + 0.5);
        octx.lineTo(160, i + 0.5);
        octx.stroke();
      }

      let seed = 13379;
      const rand = () => {
        seed = (seed * 16807) % 2147483647;
        return (seed - 1) / 2147483646;
      };
      for (let i = 0; i < 240; i++) {
        const x = rand() * 160;
        const y = rand() * 160;
        const sz = 0.8 + rand() * 1.4;
        const dark = rand() > 0.42;
        octx.fillStyle = dark
          ? `rgba(82, 70, 52, ${(0.035 + rand() * 0.04).toFixed(3)})`
          : `rgba(255, 253, 246, ${(0.18 + rand() * 0.14).toFixed(3)})`;
        octx.fillRect(x, y, sz, sz);
      }
      octx.strokeStyle = 'rgba(110, 95, 72, 0.065)';
      octx.lineWidth = 0.9;
      for (let i = 0; i < 28; i++) {
        const x = rand() * 160;
        const y = rand() * 160;
        const len = 3 + rand() * 6;
        const ang = rand() * Math.PI * 2;
        octx.beginPath();
        octx.moveTo(x, y);
        octx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
        octx.stroke();
      }
    }
    cachedPaperGrainCanvas = off;
  }

  const pattern = ctx.createPattern(cachedPaperGrainCanvas, 'repeat');
  paperPatternCache.set(ctx, pattern);
  return pattern;
}

function fillWarmPaperGrain(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  baseColor: string = THEME.paperBg,
  offsetX = 0,
  offsetY = 0,
) {
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, w, h);

  const pat = getPaperGrainPattern(ctx);
  if (pat) {
    ctx.save();
    if (offsetX !== 0 || offsetY !== 0) {
      const ox = ((offsetX % 160) + 160) % 160;
      const oy = ((offsetY % 160) + 160) % 160;
      ctx.translate(-ox, -oy);
      ctx.fillStyle = pat;
      ctx.fillRect(ox, oy, w + 160, h + 160);
    } else {
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
  }
}

function drawGeometricPinwheel(
  ctx: CanvasRenderingContext2D,
  x: number,
  topY: number,
  baseY: number,
  radius: number,
  spinAngle: number,
  alpha = 1,
) {
  ctx.save();
  ctx.globalAlpha *= alpha;

  ctx.strokeStyle = THEME.ink;
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(x, baseY);
  ctx.lineTo(x, topY);
  ctx.stroke();

  ctx.translate(x, topY);
  ctx.rotate(spinAngle);
  const colors = [THEME.coral, THEME.yellow, THEME.teal, THEME.cobalt];
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 2);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(radius, -radius * 0.22);
    ctx.lineTo(radius * 0.72, radius * 0.36);
    ctx.closePath();
    ctx.fillStyle = colors[i];
    ctx.fill();
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();
  }

  ctx.fillStyle = THEME.warmCream;
  ctx.strokeStyle = THEME.ink;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function drawDraftingBackdrop(
  ctx: CanvasRenderingContext2D,
  assets: Record<string, HTMLImageElement | null>,
  canvasW: number,
  canvasH: number,
  cameraX: number,
  timeSec = 0,
  reducedMotion = false,
) {
  // Crisp ice-white to soft warm-gray daylight workshop sky gradient
  const skyGrad = ctx.createLinearGradient(0, 0, 0, canvasH);
  skyGrad.addColorStop(0, '#F7F9FC');
  skyGrad.addColorStop(0.55, '#EEF3F8');
  skyGrad.addColorStop(1, '#E6EDF3');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, canvasW, canvasH);

  const bgImg = assets['bg_drafting_workshop'];
  if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
    const aspect = getConfig('assetBgDraftingAspectRatio') as number;
    const tileH = canvasH;
    const tileW = tileH * aspect;
    const parallaxX = (((cameraX * 0.14) % tileW) + tileW) % tileW;
    ctx.save();
    ctx.globalAlpha = 0.08;
    for (let x = -parallaxX; x < canvasW + tileW; x += tileW) {
      ctx.drawImage(bgImg, x, 0, tileW + 1, tileH);
    }
    ctx.restore();
  }

  ctx.save();
  ctx.strokeStyle = 'rgba(29, 61, 92, 0.055)';
  ctx.lineWidth = 1;
  const gridStep = 48;
  const offsetX = -((((cameraX * 0.5) % gridStep) + gridStep) % gridStep);
  ctx.beginPath();
  for (let x = offsetX; x < canvasW; x += gridStep) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvasH);
  }
  for (let y = 0; y < canvasH; y += gridStep) {
    ctx.moveTo(0, y);
    ctx.lineTo(canvasW, y);
  }
  ctx.stroke();

  const sunTile = 1600;
  const sunParallax = (((cameraX * 0.08) % sunTile) + sunTile) % sunTile;
  const sunX = canvasW * 0.78 - sunParallax * 0.18;
  const sunY = canvasH * 0.19;
  ctx.fillStyle = 'rgba(242, 106, 39, 0.16)';
  ctx.beginPath();
  ctx.arc(sunX, sunY, 52, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(29, 61, 92, 0.16)';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.setLineDash([7, 7]);
  ctx.beginPath();
  ctx.arc(sunX, sunY, 78, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  const archSpan = 740;
  const archScroll = cameraX * 0.16;
  const firstArch = Math.floor(archScroll / archSpan) - 1;
  const lastArch = firstArch + Math.ceil(canvasW / archSpan) + 3;

  for (let i = firstArch; i <= lastArch; i++) {
    const sx = i * archSpan - archScroll;
    const baseY = canvasH * 0.66;

    ctx.save();
    ctx.fillStyle = '#E4EBF2';
    ctx.strokeStyle = 'rgba(29, 61, 92, 0.22)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(sx + 60, baseY);
    ctx.lineTo(sx + 60, baseY - 120);
    ctx.lineTo(sx + 230, baseY - 120);
    ctx.lineTo(sx + 230, baseY);
    ctx.lineTo(sx + 198, baseY);
    ctx.lineTo(sx + 198, baseY - 56);
    ctx.arc(sx + 145, baseY - 56, 53, 0, Math.PI, true);
    ctx.lineTo(sx + 92, baseY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = 'rgba(29, 61, 92, 0.16)';
    ctx.fillRect(sx + 62, baseY - 118, 166, 12);

    const tx = sx + 470;
    ctx.fillStyle = '#DFE7EF';
    ctx.fillRect(tx, baseY - 165, 42, 165);
    ctx.strokeRect(tx, baseY - 165, 42, 165);
    ctx.fillStyle = 'rgba(242, 106, 39, 0.28)';
    ctx.beginPath();
    ctx.moveTo(tx - 6, baseY - 165);
    ctx.lineTo(tx + 21, baseY - 196);
    ctx.lineTo(tx + 48, baseY - 165);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.arc(tx + 21, baseY - 134, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  const drawParallaxHill = (
    parallax: number,
    baseY: number,
    amp1: number,
    amp2: number,
    freq1: number,
    freq2: number,
    phase: number,
    fill: string,
    stripeColor: string,
    outlineAlpha: number,
  ) => {
    const sampleY = (x: number) => {
      const wx = x + cameraX * parallax;
      return (
        baseY +
        Math.sin(wx * freq1 + phase) * amp1 +
        Math.cos(wx * freq2 + phase * 0.7) * amp2
      );
    };

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(0, canvasH);
    for (let x = 0; x <= canvasW + 24; x += 24) {
      ctx.lineTo(x, sampleY(x));
    }
    ctx.lineTo(canvasW, canvasH);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();

    ctx.save();
    ctx.clip();
    ctx.beginPath();
    ctx.moveTo(0, sampleY(0) + 18);
    for (let x = 24; x <= canvasW + 24; x += 24) {
      ctx.lineTo(x, sampleY(x) + 18);
    }
    ctx.lineTo(canvasW, canvasH);
    ctx.lineTo(0, canvasH);
    ctx.closePath();
    ctx.fillStyle = stripeColor;
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.moveTo(0, sampleY(0));
    for (let x = 24; x <= canvasW + 24; x += 24) {
      ctx.lineTo(x, sampleY(x));
    }
    ctx.strokeStyle = `rgba(29, 61, 92, ${outlineAlpha})`;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  };

  drawParallaxHill(
    0.18,
    canvasH * 0.62,
    38,
    18,
    0.0022,
    0.0048,
    0.4,
    '#E0E7EF',
    'rgba(195, 208, 222, 0.45)',
    0.22,
  );
  drawParallaxHill(
    0.28,
    canvasH * 0.7,
    34,
    15,
    0.0028,
    0.0056,
    2.1,
    '#CFE0DA',
    'rgba(176, 201, 193, 0.40)',
    0.28,
  );

  const pwSpan = 560;
  const pwScroll = cameraX * 0.28;
  const firstPw = Math.floor(pwScroll / pwSpan) - 1;
  const lastPw = firstPw + Math.ceil(canvasW / pwSpan) + 2;
  const pwSpin = reducedMotion ? 0.35 : timeSec * 1.15;
  for (let i = firstPw; i <= lastPw; i++) {
    const px = i * pwSpan + 220 - pwScroll;
    const ridgeY =
      canvasH * 0.7 +
      Math.sin((px + pwScroll) * 0.0028 + 2.1) * 34 +
      Math.cos((px + pwScroll) * 0.0056 + 2.1 * 0.7) * 15;
    drawGeometricPinwheel(
      ctx,
      px,
      ridgeY - 46,
      ridgeY + 8,
      16,
      pwSpin + i * 0.8,
      0.66,
    );
  }

  drawParallaxHill(
    0.38,
    canvasH * 0.78,
    26,
    12,
    0.0034,
    0.0068,
    4.0,
    '#C4D8DC',
    'rgba(164, 194, 200, 0.36)',
    0.32,
  );

  ctx.restore();
}

function drawTerrainAndZones(
  ctx: CanvasRenderingContext2D,
  level: LevelDefinition,
  timeSec: number,
  zoneHoldProgress: number,
  zoneHoldTimer = 0,
  zoneHoldRequired = 1,
  goalStatusHint: string | null = null,
) {
  const bottomY = level.deathY + 260;

  // Named Zone Signposts (Free Play Sandbox & Level 6 Boss Course Landmarks)
  const namedZones = level.sandboxZones ?? level.bossCourseZones;
  if (namedZones && namedZones.length > 0) {
    for (const z of namedZones) {
      const signX = z.xStart + 90;
      const signY =
        (z.xStart >= 5400 && level.beastBoss ? level.beastBoss.groundY : level.spawnGroundY) -
        118;
      ctx.save();
      ctx.strokeStyle = THEME.ink;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(signX, signY + 120);
      ctx.lineTo(signX, signY);
      ctx.stroke();

      const labelW = Math.max(150, z.name.length * 8.5 + 24);
      ctx.fillStyle = z.color;
      ctx.strokeStyle = THEME.ink;
      ctx.lineWidth = 2.5;
      traceRoundedRect(ctx, signX - 18, signY - 18, labelW, 34, 8);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = z.color === THEME.yellow ? THEME.ink : '#FFFFFF';
      ctx.font = `800 12px ${THEME.fontDisplay}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(z.name.toUpperCase(), signX - 6, signY - 1);
      ctx.restore();
    }
  }

  // Canyon gap markers (non-sandbox multi-span gaps)
  if (!level.isSandbox && level.terrainSpans.length > 1) {
    for (let i = 0; i < level.terrainSpans.length - 1; i++) {
      const leftSpan = level.terrainSpans[i].points;
      const rightSpan = level.terrainSpans[i + 1].points;
      const gapStart = leftSpan[leftSpan.length - 1];
      const gapEnd = rightSpan[0];
      if (gapEnd.x - gapStart.x < 30) continue;

      const midX = (gapStart.x + gapEnd.x) * 0.5;
      const warnY = Math.max(gapStart.y, gapEnd.y) + 90;

      ctx.save();
      const grad = ctx.createLinearGradient(0, warnY - 90, 0, warnY + 220);
      grad.addColorStop(0, 'rgba(232, 93, 74, 0)');
      grad.addColorStop(1, 'rgba(232, 93, 74, 0.22)');
      ctx.fillStyle = grad;
      ctx.fillRect(gapStart.x, warnY - 90, gapEnd.x - gapStart.x, 310);

      ctx.fillStyle = THEME.coral;
      ctx.strokeStyle = THEME.ink;
      ctx.lineWidth = 2.5;
      traceRoundedRect(ctx, midX - 64, warnY, 128, 28, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 12px ${THEME.fontMono}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('CANYON GAP', midX, warnY + 14);
      ctx.restore();
    }
  }

  // Draw solid terrain spans (floating upper decks in sandbox draw as crisp thick ledges!)
  for (let sIdx = 0; sIdx < level.terrainSpans.length; sIdx++) {
    const span = level.terrainSpans[sIdx];
    const pts = span.points;
    if (pts.length < 2) continue;

    // Floating elevated decks in Free Play (sIdx >= 2)
    if (level.isSandbox && sIdx >= 2) {
      const lx = pts[0].x;
      const rx = pts[pts.length - 1].x;
      const dy = pts[0].y;
      ctx.save();
      ctx.fillStyle = '#D9B166';
      ctx.strokeStyle = THEME.ink;
      ctx.lineWidth = 3;
      ctx.fillRect(lx, dy, rx - lx, 24);
      ctx.strokeRect(lx, dy, rx - lx, 24);
      // Support struts down to canyon floor
      ctx.fillStyle = '#8D816B';
      ctx.fillRect(lx + 16, dy + 24, 14, 380);
      ctx.strokeRect(lx + 16, dy + 24, 14, 380);
      ctx.fillRect(rx - 30, dy + 24, 14, 380);
      ctx.strokeRect(rx - 30, dy + 24, 14, 380);
      ctx.restore();
      continue;
    }

    if (level.id === 104 && sIdx === 1) {
      const lx = pts[0].x;
      const rx = pts[pts.length - 1].x;
      const deckY = pts[0].y;
      const roofY = level.spawnGroundY + 34;
      ctx.save();
      ctx.fillStyle = '#EFE7D4';
      ctx.fillRect(lx, roofY, rx - lx, deckY - roofY);
      ctx.strokeStyle = THEME.ink;
      ctx.lineWidth = 3;
      ctx.strokeRect(lx, roofY, rx - lx, deckY - roofY);
      ctx.restore();
    }

    const spanBottom = bottomY;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.lineTo(pts[pts.length - 1].x, spanBottom);
    ctx.lineTo(pts[0].x, spanBottom);
    ctx.closePath();

    ctx.fillStyle = THEME.slateTerrain;
    ctx.fill();

    ctx.save();
    ctx.clip();
    ctx.strokeStyle = 'rgba(31, 36, 43, 0.08)';
    ctx.lineWidth = 2;
    const minX = pts[0].x;
    const maxX = pts[pts.length - 1].x;
    ctx.beginPath();
    for (let hx = minX - 400; hx < maxX + 400; hx += 36) {
      ctx.moveTo(hx, 200);
      ctx.lineTo(hx - 240, spanBottom);
    }
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y + 20);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y + 20);
    }
    ctx.lineWidth = 18;
    ctx.strokeStyle = 'rgba(181, 165, 136, 0.45)';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.lineWidth = 15;
    ctx.strokeStyle = '#EFE6D1';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y + 8);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y + 8);
    }
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(31, 36, 43, 0.26)';
    ctx.stroke();
    ctx.restore();

    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x, pts[i].y);
    }
    ctx.lineTo(pts[pts.length - 1].x, spanBottom);
    ctx.moveTo(pts[0].x, pts[0].y);
    ctx.lineTo(pts[0].x, spanBottom);
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 3.5;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }

  // Starting pad strip
  const padStart = level.spawnX - 160;
  const padW = 320;
  const padY = level.spawnGroundY;
  ctx.save();
  ctx.fillStyle = THEME.teal;
  ctx.fillRect(padStart, padY - 5, padW, 9);
  ctx.strokeStyle = THEME.ink;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(padStart, padY - 5, padW, 9);

  if (level.routeDirection === 'left') {
    const arrowY = padY - 125;
    ctx.fillStyle = THEME.coral;
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 2.5;
    traceRoundedRect(ctx, level.spawnX - 78, arrowY - 16, 156, 32, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 13px ${THEME.fontMono}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('← ESCAPE LEFT', level.spawnX, arrowY);
  }
  ctx.restore();

  // Static walls, tunnel overhangs, and plank bridges
  for (const wall of level.walls) {
    if (wall.kind === 'bridge') {
      ctx.save();
      ctx.fillStyle = '#D9B166';
      ctx.strokeStyle = THEME.ink;
      ctx.lineWidth = 2.6;
      ctx.fillRect(wall.x, wall.y, wall.width, wall.height);
      for (let px = wall.x + 28; px < wall.x + wall.width; px += 28) {
        ctx.beginPath();
        ctx.moveTo(px, wall.y);
        ctx.lineTo(px, wall.y + wall.height);
        ctx.stroke();
      }
      ctx.strokeRect(wall.x, wall.y, wall.width, wall.height);
      ctx.restore();
      continue;
    }

    if (wall.kind === 'overhang') {
      ctx.save();
      ctx.fillStyle = '#B8AD98';
      ctx.strokeStyle = THEME.ink;
      ctx.lineWidth = 3;
      ctx.fillRect(wall.x, wall.y, wall.width, wall.height);

      ctx.save();
      ctx.beginPath();
      ctx.rect(wall.x, wall.y, wall.width, wall.height);
      ctx.clip();
      ctx.strokeStyle = 'rgba(31, 36, 43, 0.14)';
      ctx.lineWidth = 2;
      for (let hx = wall.x - 100; hx < wall.x + wall.width + 100; hx += 28) {
        ctx.beginPath();
        ctx.moveTo(hx, wall.y);
        ctx.lineTo(hx - 60, wall.y + wall.height);
        ctx.stroke();
      }
      ctx.fillStyle = THEME.yellow;
      ctx.fillRect(wall.x, wall.y + wall.height - 10, wall.width, 10);
      ctx.restore();

      ctx.strokeRect(wall.x, wall.y, wall.width, wall.height);
      ctx.restore();
      continue;
    }

    ctx.save();
    ctx.fillStyle = '#3B4450';
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 3;
    ctx.fillRect(wall.x, wall.y, wall.width, wall.height);

    const stripeX = wall.x < level.spawnX ? wall.x + wall.width - 16 : wall.x;
    ctx.fillStyle = THEME.yellow;
    ctx.fillRect(stripeX, wall.y, 16, wall.height);
    ctx.save();
    ctx.beginPath();
    ctx.rect(stripeX, wall.y, 16, wall.height);
    ctx.clip();
    ctx.fillStyle = THEME.coral;
    for (let sy = wall.y - 20; sy < wall.y + wall.height + 20; sy += 24) {
      ctx.beginPath();
      ctx.moveTo(stripeX, sy);
      ctx.lineTo(stripeX + 16, sy + 12);
      ctx.lineTo(stripeX + 16, sy + 24);
      ctx.lineTo(stripeX, sy + 12);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
    ctx.strokeRect(wall.x, wall.y, wall.width, wall.height);
    ctx.restore();
  }

  // Exact 2D Goal / Delivery Pad Bounds (Campaign 1)
  const gz = level.goalZone;
  const bounds = getGoalZoneBounds(level);
  if (!gz || !bounds) return;

  const gzMid = (bounds.xStart + bounds.xEnd) * 0.5;
  const gzY = bounds.surfaceY;
  const gzTop = bounds.yTop;
  const gzW = bounds.xEnd - bounds.xStart;
  const gzH = gzY - gzTop;
  const holding = zoneHoldProgress > 0.005;

  ctx.save();
  const colGrad = ctx.createLinearGradient(0, gzTop, 0, gzY);
  colGrad.addColorStop(
    0,
    holding ? 'rgba(46, 158, 118, 0.14)' : 'rgba(46, 158, 118, 0.04)',
  );
  colGrad.addColorStop(
    1,
    holding ? 'rgba(46, 158, 118, 0.36)' : 'rgba(46, 158, 118, 0.22)',
  );
  ctx.fillStyle = colGrad;
  ctx.fillRect(bounds.xStart, gzTop, gzW, gzH);

  ctx.strokeStyle = holding
    ? THEME.sageZone
    : goalStatusHint
      ? THEME.coral
      : 'rgba(46, 158, 118, 0.7)';
  ctx.lineWidth = holding ? 3.5 : 2;
  ctx.setLineDash([10, 6]);
  ctx.strokeRect(bounds.xStart, gzTop, gzW, gzH);
  ctx.setLineDash([]);

  const tileW = 20;
  const numTiles = Math.ceil(gzW / tileW);
  for (let i = 0; i < numTiles; i++) {
    ctx.fillStyle = i % 2 === 0 ? THEME.ink : '#FAF5E8';
    ctx.fillRect(
      bounds.xStart + i * tileW,
      gzY - 10,
      Math.min(tileW, bounds.xEnd - (bounds.xStart + i * tileW)),
      11,
    );
  }
  ctx.strokeStyle = THEME.ink;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(bounds.xStart, gzY - 10, gzW, 11);

  for (const postX of [bounds.xStart, bounds.xEnd]) {
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(postX, gzY);
    ctx.lineTo(postX, gzTop);
    ctx.stroke();

    ctx.fillStyle = holding ? THEME.yellow : THEME.sageZone;
    ctx.beginPath();
    ctx.arc(postX, gzTop, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  const bob = Math.sin(timeSec * 3) * 2.5;
  const bannerW = Math.max(188, gz.label.length * 10 + 36);
  ctx.fillStyle = holding ? '#1E825E' : THEME.sageZone;
  ctx.strokeStyle = THEME.ink;
  ctx.lineWidth = 2.5;
  traceRoundedRect(ctx, gzMid - bannerW / 2, gzTop - 42 + bob, bannerW, 32, 8);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 13px ${THEME.fontDisplay}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(gz.label, gzMid, gzTop - 26 + bob);

  if (holding) {
    const barW = Math.min(220, gzW - 24);
    const barX = gzMid - barW / 2;
    const barY = gzTop + 14;
    ctx.fillStyle = 'rgba(250, 245, 232, 0.96)';
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 2.5;
    traceRoundedRect(ctx, barX - 8, barY - 6, barW + 16, 38, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = THEME.ink;
    ctx.font = `800 11px ${THEME.fontMono}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      `HOLDING: ${zoneHoldTimer.toFixed(1)}s / ${zoneHoldRequired.toFixed(1)}s (${Math.round(zoneHoldProgress * 100)}%)`,
      gzMid,
      barY + 5,
    );

    ctx.fillStyle = '#D9CEB8';
    ctx.fillRect(barX, barY + 15, barW, 10);
    ctx.fillStyle = THEME.sageZone;
    ctx.fillRect(barX, barY + 15, barW * zoneHoldProgress, 10);
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(barX, barY + 15, barW, 10);
  } else if (goalStatusHint) {
    const hintW = Math.max(190, goalStatusHint.length * 8 + 26);
    ctx.fillStyle = THEME.coral;
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 2.5;
    traceRoundedRect(ctx, gzMid - hintW / 2, gzTop + 12, hintW, 28, 7);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 11px ${THEME.fontMono}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(goalStatusHint, gzMid, gzTop + 26);
  }
  ctx.restore();
}

function drawSandboxInteractiveScenery(
  ctx: CanvasRenderingContext2D,
  world: PhysicsWorldState,
  timeSec: number,
  reducedMotion: boolean,
) {
  // 1. Upward Wind / Fan Lift Columns
  for (const wz of world.level.windZones ?? []) {
    ctx.save();
    ctx.fillStyle = 'rgba(88, 196, 190, 0.14)';
    ctx.fillRect(wz.x, wz.yTop, wz.width, wz.yBottom - wz.yTop);

    ctx.strokeStyle = 'rgba(28, 138, 138, 0.45)';
    ctx.lineWidth = 2.2;
    ctx.setLineDash([12, 12]);
    const scroll = reducedMotion ? 0 : (timeSec * 140) % 24;
    ctx.lineDashOffset = scroll;
    for (let i = 1; i <= 4; i++) {
      const rx = wz.x + (wz.width * i) / 5;
      ctx.beginPath();
      ctx.moveTo(rx, wz.yBottom - 16);
      ctx.lineTo(rx, wz.yTop + 10);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Base craft wind fan box
    ctx.fillStyle = THEME.cobalt;
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 2.5;
    traceRoundedRect(ctx, wz.x + 12, wz.yBottom - 20, wz.width - 24, 22, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = THEME.warmCream;
    ctx.font = `800 10px ${THEME.fontMono}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('▲ WIND LIFT ▲', wz.x + wz.width * 0.5, wz.yBottom - 9);
    ctx.restore();
  }

  // 2. Pivoting Seesaws
  for (const ss of world.seesaws) {
    ctx.save();
    // Triangular fulcrum
    ctx.fillStyle = THEME.coral;
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.moveTo(ss.pivotX, ss.pivotY);
    ctx.lineTo(ss.pivotX - 38, ss.pivotY + 104);
    ctx.lineTo(ss.pivotX + 38, ss.pivotY + 104);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Pivoting plank
    ctx.translate(ss.pivotX, ss.pivotY);
    ctx.rotate(ss.angle);
    ctx.fillStyle = THEME.yellow;
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 2.8;
    traceRoundedRect(
      ctx,
      -ss.length * 0.5,
      -ss.thickness * 0.5,
      ss.length,
      ss.thickness,
      6,
    );
    ctx.fill();
    ctx.stroke();

    // End stripes
    ctx.fillStyle = THEME.teal;
    ctx.fillRect(-ss.length * 0.5 + 8, -ss.thickness * 0.5 + 3, 28, ss.thickness - 6);
    ctx.fillRect(ss.length * 0.5 - 36, -ss.thickness * 0.5 + 3, 28, ss.thickness - 6);

    // Center pivot pin
    ctx.fillStyle = THEME.warmCream;
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // 3. Moving Vertical Elevator & Horizontal Platforms
  for (const mp of world.movingPlatforms) {
    ctx.save();
    // Guide rail line
    ctx.strokeStyle = 'rgba(31, 36, 43, 0.35)';
    ctx.lineWidth = 4;
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(mp.x1, mp.y1);
    ctx.lineTo(mp.x2, mp.y2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Platform deck
    ctx.fillStyle = THEME.teal;
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 2.8;
    traceRoundedRect(
      ctx,
      mp.x - mp.width * 0.5,
      mp.y - mp.height * 0.5,
      mp.width,
      mp.height,
      6,
    );
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = THEME.yellow;
    ctx.fillRect(
      mp.x - mp.width * 0.5 + 6,
      mp.y - mp.height * 0.5 + 3,
      mp.width - 12,
      5,
    );

    if (mp.label) {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 10px ${THEME.fontMono}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(mp.label, mp.x, mp.y + 3);
    }
    ctx.restore();
  }

  // 4. Spring Bounce Pads
  for (const bp of world.bouncePads) {
    const lift = bp.springAnim * 18;
    ctx.save();
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 3;

    // Coils
    ctx.beginPath();
    ctx.moveTo(bp.x - bp.width * 0.28, bp.y);
    ctx.lineTo(bp.x + bp.width * 0.28, bp.y - 7 - lift * 0.4);
    ctx.lineTo(bp.x - bp.width * 0.28, bp.y - 14 - lift * 0.8);
    ctx.lineTo(bp.x + bp.width * 0.28, bp.y - 20 - lift);
    ctx.stroke();

    // Pad top
    ctx.fillStyle = THEME.coral;
    traceRoundedRect(
      ctx,
      bp.x - bp.width * 0.5,
      bp.y - 28 - lift,
      bp.width,
      14,
      6,
    );
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = THEME.yellow;
    ctx.fillRect(
      bp.x - bp.width * 0.5 + 14,
      bp.y - 25 - lift,
      bp.width - 28,
      6,
    );
    ctx.restore();
  }

  // 5. Uninhabited Painted Wood/Tin Target Crates
  for (const crate of world.targetCrates) {
    if (crate.destroyed) continue;
    const hs = crate.size * 0.5;
    ctx.save();
    ctx.translate(crate.x, crate.y);
    ctx.rotate(crate.angle);
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 2.2;

    if (crate.kind === 'wood') {
      ctx.fillStyle = '#D9B166';
      ctx.fillRect(-hs, -hs, crate.size, crate.size);
      ctx.strokeRect(-hs, -hs, crate.size, crate.size);
      ctx.beginPath();
      ctx.moveTo(-hs + 5, -hs + 5);
      ctx.lineTo(hs - 5, hs - 5);
      ctx.moveTo(hs - 5, -hs + 5);
      ctx.lineTo(-hs + 5, hs - 5);
      ctx.stroke();
    } else {
      ctx.fillStyle = THEME.cobalt;
      ctx.fillRect(-hs, -hs, crate.size, crate.size);
      ctx.fillStyle = THEME.yellow;
      ctx.fillRect(-hs + 2, -6, crate.size - 4, 12);
      ctx.strokeRect(-hs, -hs, crate.size, crate.size);
      ctx.fillStyle = THEME.coral;
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // 6. Toy Rocket Projectiles
  for (const proj of world.projectiles) {
    ctx.save();
    ctx.translate(proj.x, proj.y);
    ctx.rotate(proj.angle);
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 2;

    ctx.fillStyle = THEME.coral;
    ctx.beginPath();
    ctx.moveTo(-10, -5);
    ctx.lineTo(6, -5);
    ctx.lineTo(14, 0);
    ctx.lineTo(6, 5);
    ctx.lineTo(-10, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = THEME.yellow;
    ctx.fillRect(-5, -4, 6, 8);
    ctx.restore();
  }
}

function drawSweeperVisual(
  ctx: CanvasRenderingContext2D,
  assets: Record<string, HTMLImageElement | null>,
  pivotX: number,
  pivotY: number,
  armLength: number,
  maxAngle: number,
  angle: number,
  headX: number,
  headY: number,
  telegraph: number,
) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(
    pivotX,
    pivotY,
    armLength,
    Math.PI / 2 - maxAngle,
    Math.PI / 2 + maxAngle,
  );
  ctx.setLineDash([8, 8]);
  ctx.strokeStyle =
    telegraph > 0.65
      ? 'rgba(232, 93, 74, 0.78)'
      : 'rgba(242, 183, 5, 0.45)';
  ctx.lineWidth = telegraph > 0.65 ? 4 : 2.5;
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = THEME.ink;
  ctx.lineWidth = 12;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(pivotX, pivotY);
  ctx.lineTo(headX, headY);
  ctx.stroke();

  ctx.strokeStyle = '#525E6C';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(pivotX, pivotY);
  ctx.lineTo(headX, headY);
  ctx.stroke();

  ctx.fillStyle = THEME.creamPanel;
  ctx.strokeStyle = THEME.ink;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(pivotX, pivotY, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(pivotX, pivotY);
  ctx.arc(
    pivotX,
    pivotY,
    18,
    -Math.PI / 2,
    -Math.PI / 2 + Math.PI * 2 * telegraph,
  );
  ctx.closePath();
  ctx.fillStyle = telegraph > 0.65 ? THEME.coral : THEME.yellow;
  ctx.fill();

  ctx.fillStyle = THEME.ink;
  ctx.beginPath();
  ctx.arc(pivotX, pivotY, 6, 0, Math.PI * 2);
  ctx.fill();

  const shW = getConfig('assetSweeperHeadWidth') as number;
  const shH = getConfig('assetSweeperHeadHeight') as number;
  ctx.translate(headX, headY);
  ctx.rotate(-angle);
  drawAsset(
    ctx,
    assets['env_sweeper_head'],
    -shW / 2,
    -shH / 2,
    shW,
    shH,
    (c) => {
      c.fillStyle = THEME.coral;
      c.beginPath();
      c.arc(0, 0, Math.max(0, shW / 2), 0, Math.PI * 2);
      c.fill();
    },
  );
  ctx.restore();
}

/**
 * Renders the live 2D physics driving world (Campaigns 1 & 2 + Free Play Sandbox).
 */
export function renderPhysicsWorld(
  ctx: CanvasRenderingContext2D,
  assets: Record<string, HTMLImageElement | null>,
  world: PhysicsWorldState,
  timeSec: number,
  showCoM: boolean,
  reducedMotion = false,
) {
  const canvasW = getConfig('baseCanvasWidth') as number;
  const canvasH = getConfig('baseCanvasHeight') as number;

  drawDraftingBackdrop(
    ctx,
    assets,
    canvasW,
    canvasH,
    world.cameraX,
    timeSec,
    reducedMotion,
  );

  const shakeX =
    world.shakeTimer > 0
      ? (Math.random() - 0.5) * 2 * world.shakeMagnitude
      : 0;
  const shakeY =
    world.shakeTimer > 0
      ? (Math.random() - 0.5) * 2 * world.shakeMagnitude
      : 0;

  ctx.save();
  ctx.translate(canvasW * 0.5 + shakeX, canvasH * 0.5 + shakeY);
  ctx.scale(world.cameraZoom, world.cameraZoom);
  ctx.translate(
    -canvasW * 0.5 - world.cameraX,
    -canvasH * 0.5 - world.cameraY,
  );

  if (world.builderSim) {
    renderBuilderChallengesWorld(
      ctx,
      assets,
      world,
      world.builderSim,
      timeSec,
      showCoM,
      reducedMotion,
    );
    ctx.restore();
    return;
  }

  // 1. Terrain, Walls, Tunnel Overhangs, Bridges & Goal Zones
  drawTerrainAndZones(
    ctx,
    world.level,
    timeSec,
    world.telemetry.zoneHoldProgress,
    world.telemetry.zoneHoldTimer,
    world.telemetry.zoneHoldRequired,
    world.telemetry.goalStatusHint,
  );

  // 1B. Free Play Interactive Moving Scenery
  if (world.level.isSandbox) {
    drawSandboxInteractiveScenery(ctx, world, timeSec, reducedMotion);
  }

  // 1C. Level 6 Solid Boss Gate & Princess Rescue Pavilion
  if (world.bossGate || world.level.princessPavilion) {
    drawBossGateAndPavilion(
      ctx,
      world.bossGate,
      world.level.princessPavilion ?? null,
      world.telemetry.princessRescued,
      timeSec,
      reducedMotion,
    );
  }

  // 2. Collectible Golden Gears (Campaign 1) or Coins (Campaign 2)
  const gw = getConfig('assetGearWidth') as number;
  const gh = getConfig('assetGearHeight') as number;
  const isCoins = world.level.collectibleStyle === 'coin';
  for (const gear of world.gears) {
    if (gear.collected) continue;
    const bob = Math.sin(timeSec * 3.5 + gear.bobOffset) * 5.5;
    ctx.save();
    ctx.translate(gear.x, gear.y + bob);
    if (isCoins) {
      drawCoinVisual(ctx, 19, timeSec + gear.bobOffset);
    } else {
      ctx.rotate(gear.spin);
      drawAsset(ctx, assets['item_gear'], -gw / 2, -gh / 2, gw, gh, (c) => {
        c.fillStyle = THEME.yellow;
        c.beginPath();
        c.arc(0, 0, Math.max(0, gw / 2), 0, Math.PI * 2);
        c.fill();
      });
    }
    ctx.restore();
  }

  // 3. Breakable Barriers
  for (const b of world.barriers) {
    if (b.destroyed) continue;
    ctx.save();
    const jitter = b.hitFlash > 0 ? (Math.random() - 0.5) * 6 * b.hitFlash : 0;
    drawAsset(
      ctx,
      assets['env_breakable_barrier'],
      b.x - b.width / 2 + jitter,
      b.y - b.height,
      b.width,
      b.height,
      (c) => {
        c.fillStyle = '#D99B38';
        c.fillRect(b.x - b.width / 2, b.y - b.height, b.width, b.height);
      },
    );

    if (b.required) {
      ctx.fillStyle = THEME.coral;
      ctx.strokeStyle = THEME.ink;
      ctx.lineWidth = 2;
      traceRoundedRect(ctx, b.x - 42, b.y - b.height - 34, 84, 18, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 10px ${THEME.fontMono}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('REQUIRED', b.x, b.y - b.height - 25);
    }

    if (b.hp < b.maxHp) {
      const ratio = Math.max(0, b.hp / b.maxHp);
      const barW = 54;
      ctx.fillStyle = THEME.ink;
      ctx.fillRect(b.x - barW / 2 - 2, b.y - b.height - 13, barW + 4, 10);
      ctx.fillStyle = THEME.coral;
      ctx.fillRect(b.x - barW / 2, b.y - b.height - 11, barW * ratio, 6);
    }
    ctx.restore();
  }

  // 4. Target Core
  if (world.targetCore && !world.targetCore.destroyed) {
    const tc = world.targetCore;
    ctx.save();
    const jitter = tc.hitFlash > 0 ? (Math.random() - 0.5) * 7 * tc.hitFlash : 0;
    const pulse = 0.16 + 0.12 * Math.sin(timeSec * 5);
    ctx.fillStyle = `rgba(232, 93, 74, ${pulse})`;
    ctx.beginPath();
    ctx.arc(tc.x, tc.y - tc.height * 0.48, 66, 0, Math.PI * 2);
    ctx.fill();

    drawAsset(
      ctx,
      assets['env_target_core'],
      tc.x - tc.width / 2 + jitter,
      tc.y - tc.height,
      tc.width,
      tc.height,
      (c) => {
        c.fillStyle = THEME.coral;
        c.fillRect(tc.x - tc.width / 2, tc.y - tc.height, tc.width, tc.height);
      },
    );

    const ratio = Math.max(0, tc.hp / tc.maxHp);
    const barW = 74;
    ctx.fillStyle = THEME.ink;
    ctx.fillRect(tc.x - barW / 2 - 2, tc.y - tc.height - 18, barW + 4, 11);
    ctx.fillStyle = THEME.coral;
    ctx.fillRect(tc.x - barW / 2, tc.y - tc.height - 16, barW * ratio, 7);
    ctx.restore();
  }

  // 5. Mechanical Sweeper
  if (world.sweeper) {
    const sw = world.sweeper;
    drawSweeperVisual(
      ctx,
      assets,
      sw.pivotX,
      sw.pivotY,
      sw.armLength,
      sw.maxAngle,
      sw.angle,
      sw.headX,
      sw.headY,
      sw.telegraph,
    );
  }

  // 5B. Per-Component Autonomous Enemy Contraptions (Campaign 2 & Level 6 Waves)
  for (const enemy of world.enemies) {
    drawEnemyContraption(ctx, enemy, timeSec, reducedMotion);
  }

  // 5C. Level 6 Enormous Multi-Phase Boss ("The Beast")
  if (world.beastBoss) {
    drawBeastBoss(ctx, world.beastBoss, timeSec, reducedMotion);
  }

  // 5D. Toy Rocket Projectiles (rendered in both Free Play AND Level 6!)
  if (!world.level.isSandbox && world.projectiles.length > 0) {
    for (const proj of world.projectiles) {
      ctx.save();
      ctx.translate(proj.x, proj.y);
      ctx.rotate(proj.angle);
      ctx.strokeStyle = THEME.ink;
      ctx.lineWidth = 2;

      ctx.fillStyle = THEME.coral;
      ctx.beginPath();
      ctx.moveTo(-10, -5);
      ctx.lineTo(6, -5);
      ctx.lineTo(14, 0);
      ctx.lineTo(6, 5);
      ctx.lineTo(-10, 5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = THEME.yellow;
      ctx.fillRect(-5, -4, 6, 8);
      ctx.restore();
    }
  }

  // 6. Composite Vehicle
  const v = world.vehicle;
  const wheelLookup = new Map(v.wheels.map((w) => [w.partId, w]));
  const drawOrder: Record<PartType, number> = {
    beam: 1,
    bc_block: 1,
    elastic_strut: 1,
    ballast: 2,
    cargo_tray: 2,
    hopper: 2,
    bc_steed: 2,
    cockpit: 3,
    bc_guard: 3,
    motor: 4,
    bc_engine: 4,
    heavy_ram: 4,
    bc_hook: 4,
    spike: 5,
    hover_fan: 5,
    launcher: 5,
    bc_hinge: 5,
    booster: 6,
    bc_booster: 6,
    wheel: 7,
    bc_wheel: 7,
  };
  const sortedParts = [...v.parts].sort(
    (a, b) => drawOrder[a.type] - drawOrder[b.type],
  );

  const worldPartRenderSize = MAJOR_CELL_PX * world.cameraZoom;

  if (world.cargo.active && !world.cargo.shattered) {
    const c = world.cargo;
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.angle);
    drawEnergyCellVisual(ctx, {
      integrity: c.integrity,
      joltFlash: c.joltFlash,
      timeSec,
      scale: 1,
      renderSize: worldPartRenderSize,
    });
    ctx.restore();
  }

  ctx.save();
  ctx.translate(v.x, v.y);
  ctx.rotate(v.angle);

  for (const part of sortedParts) {
    ctx.save();
    ctx.translate(part.localX, part.localY);
    const ws = wheelLookup.get(part.id);
    drawPartVisual(ctx, assets, part.type, {
      variant: part.variant,
      rotationDeg: part.rotation,
      footprintW: part.w,
      footprintH: part.h,
      wheelSpin: ws?.spinAngle ?? 0,
      wheelCompression: ws?.compression ?? 0,
      wheelSuspensionOffset: ws?.suspensionOffset ?? WHEEL_REST_OFFSET,
      wheelAxleMounted: ws?.axleMounted ?? false,
      boosting: v.boosting,
      driveInput: v.driveInput,
      hopperAnim: v.hopperAnim,
      timeSec,
      reducedMotion,
      renderSize: worldPartRenderSize,
      eyeState:
        part.type === 'cockpit'
          ? {
              boosting: v.boosting,
              airborne: v.airTime > 0.22,
              wobble: v.eyeWobble,
              blinking: v.eyeBlinkTimer <= 0,
              celebrate: world.telemetry.succeeded,
              driveDir: v.driveInput,
              hpRatio: v.cockpitHp / Math.max(1, v.maxCockpitHp),
              hitFlash: v.cockpitHitFlash,
              reducedMotion,
            }
          : undefined,
    });

    if ((part.type === 'booster' || part.type === 'bc_booster') && v.boosting) {
      drawBoosterFlame(
        ctx,
        part.type === 'bc_booster' ? 'rocket' : part.variant,
        part.rotation,
        timeSec,
        reducedMotion,
        worldPartRenderSize,
      );
    }

    ctx.restore();
  }

  if (showCoM) {
    ctx.strokeStyle = THEME.ink;
    ctx.fillStyle = THEME.yellow;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();

  // 7. Particles & Tumbling Geometric Debris
  for (const p of world.particles) {
    const a = Math.max(0, p.ttl / p.maxTtl);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(0.5, p.size * a), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  for (const d of world.debris) {
    const a = Math.min(1, d.ttl / 0.5);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(d.x, d.y);
    ctx.rotate(d.angle);
    ctx.fillStyle = d.color;
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 2;
    if (d.shape === 'rect') {
      ctx.fillRect(-d.size / 2, -d.size * 0.35, d.size, d.size * 0.7);
      ctx.strokeRect(-d.size / 2, -d.size * 0.35, d.size, d.size * 0.7);
    } else if (d.shape === 'tri') {
      ctx.beginPath();
      ctx.moveTo(0, -d.size * 0.6);
      ctx.lineTo(d.size * 0.55, d.size * 0.45);
      ctx.lineTo(-d.size * 0.55, d.size * 0.45);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const ang = (i * Math.PI) / 3;
        const px = Math.cos(ang) * d.size * 0.5;
        const py = Math.sin(ang) * d.size * 0.5;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  void localToWorld;
  void PART_SPECS;

  ctx.restore();
}

// ============================================================================
// REAL FINE CONSTRUCTION GRID LAYOUT & RENDERING (28×20 & Zoomable 64×40 Sandbox)
// ============================================================================

export interface BuildGridLayout {
  originX: number; // screen X of grid col 0
  originY: number; // screen Y of grid row 0
  minCol: number;
  maxCol: number;
  minRow: number;
  maxRow: number;
  cols: number;
  rows: number;
  cellSize: number; // px per fine cell
  partScale: number; // fineCellSize / worldFineCellPx (14)
  matLeft: number;
  matTop: number;
  gridWidth: number;
  gridHeight: number;
}

export function computeBuildGridLayout(
  canvasW: number,
  canvasH: number,
  level?: Pick<
    LevelDefinition,
    'gridCols' | 'gridRows' | 'isSandbox' | 'expandableWorkbench'
  >,
  zoom = 1,
  panX = 0,
  panY = 0,
  gridBounds?: WorkbenchGridBounds,
): BuildGridLayout {
  const {cols: baseCols, rows: baseRows} = level
    ? getLevelGridSize(level)
    : {
        cols: getConfig('gridCols') as number,
        rows: getConfig('gridRows') as number,
      };
  const minCol = gridBounds?.minCol ?? 0;
  const maxCol = gridBounds?.maxCol ?? baseCols;
  const minRow = gridBounds?.minRow ?? 0;
  const maxRow = gridBounds?.maxRow ?? baseRows;
  const cols = Math.max(1, maxCol - minCol);
  const rows = Math.max(1, maxRow - minRow);

  const worldFineCell = getConfig('cellSize') as number; // 14

  const padX = Math.max(12, Math.min(34, canvasW * 0.035));
  const padTop = Math.max(12, Math.min(24, canvasH * 0.04));
  const padBottom = Math.max(18, Math.min(32, canvasH * 0.065));

  const availW = Math.max(140, canvasW - padX * 2);
  const availH = Math.max(100, canvasH - padTop - padBottom);

  // Derive stable cell scale & (0, 0) anchor from baseCols × baseRows so dynamically expanding
  // Free Play bounds NEVER rescale or jump existing parts under the player's cursor!
  const fitCell = Math.min(availW / baseCols, availH / baseRows);
  const baseCell =
    baseCols > 28
      ? Math.max(10, Math.min(20, fitCell * 1.45))
      : Math.max(8, Math.min(28, Math.floor(fitCell)));
  const minCellSize =
    level?.isSandbox || level?.expandableWorkbench ? 3.5 : 6;
  const cellSize = Math.max(minCellSize, Math.min(36, baseCell * zoom));

  const baseGridW = baseCols * cellSize;
  const baseGridH = baseRows * cellSize;
  const originX = Math.floor((canvasW - baseGridW) * 0.5 + panX);
  const originY = Math.floor(padTop + (availH - baseGridH) * 0.5 + panY);

  const matLeft = originX + minCol * cellSize;
  const matTop = originY + minRow * cellSize;
  const gridWidth = cols * cellSize;
  const gridHeight = rows * cellSize;

  return {
    originX,
    originY,
    minCol,
    maxCol,
    minRow,
    maxRow,
    cols,
    rows,
    cellSize,
    partScale: cellSize / worldFineCell,
    matLeft,
    matTop,
    gridWidth,
    gridHeight,
  };
}

function drawWheelAxlePin(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number,
  isGhost: boolean,
) {
  const rOuter = Math.max(4.5, 6.2 * scale);
  const rInner = Math.max(2, 2.8 * scale);
  ctx.save();
  ctx.strokeStyle = '#1E1E1E';
  ctx.fillStyle = isGhost ? '#2E9E76' : '#35B37E';
  ctx.lineWidth = Math.max(1.4, 1.8 * scale);
  ctx.beginPath();
  ctx.arc(x, y, rOuter, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#FFFDF7';
  ctx.beginPath();
  ctx.arc(x, y, rInner, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function renderBuildGridCanvas(
  ctx: CanvasRenderingContext2D,
  assets: Record<string, HTMLImageElement | null>,
  state: {
    level: LevelDefinition;
    blueprint: BlueprintPart[];
    validation: ValidationResult;
    selectedPartId: string | null;
    activeToolType: PartType | null;
    activeToolVariant?: PartVariant;
    resolvedGhost: ResolvedPlacement | null;
    showCoM: boolean;
    timeSec: number;
    zoom?: number;
    panX?: number;
    panY?: number;
    gridBounds?: WorkbenchGridBounds;
  },
  canvasW: number,
  canvasH: number,
): void {
  const layout = computeBuildGridLayout(
    canvasW,
    canvasH,
    state.level,
    state.zoom ?? 1,
    state.panX ?? 0,
    state.panY ?? 0,
    state.gridBounds,
  );
  const {
    originX,
    originY,
    minCol,
    maxCol,
    minRow,
    maxRow,
    cellSize,
    partScale,
    matLeft,
    matTop,
    gridWidth,
    gridHeight,
  } = layout;
  const majorPx = cellSize * FINE_SUBDIV;

  // 1. Clean ice-white / light warm-gray modern workshop canvas surround
  ctx.fillStyle = THEME.workshopMuted;
  ctx.fillRect(0, 0, canvasW, canvasH);

  // 2. Crisp elevated ice-white drafting board with soft modern shadow
  const matPad = Math.max(8, Math.round(10 * partScale));
  const matRadius = Math.max(10, Math.round(14 * partScale));
  ctx.save();

  ctx.save();
  ctx.shadowColor = 'rgba(27, 36, 48, 0.08)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 4;
  ctx.fillStyle = '#FFFFFF';
  traceRoundedRect(
    ctx,
    matLeft - matPad,
    matTop - matPad,
    gridWidth + matPad * 2,
    gridHeight + matPad * 2,
    matRadius,
  );
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = THEME.workshopBorderStrong;
  ctx.lineWidth = 1.5;
  traceRoundedRect(
    ctx,
    matLeft - matPad,
    matTop - matPad,
    gridWidth + matPad * 2,
    gridHeight + matPad * 2,
    matRadius,
  );
  ctx.stroke();

  // Subtle ice-white tint inside the active grid footprint
  ctx.fillStyle = '#FAFBFD';
  ctx.fillRect(matLeft, matTop, gridWidth, gridHeight);

  // Ground baseline indicator strip below the bottom row
  const groundLineY =
    matTop + gridHeight + Math.max(4, Math.round(5 * partScale));
  ctx.strokeStyle = THEME.mineralBlue;
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.moveTo(matLeft, groundLineY);
  ctx.lineTo(matLeft + gridWidth, groundLineY);
  ctx.stroke();

  // Viewport-culled column/row ranges so arbitrarily large expanded grids render at 60 FPS
  const visMinCol = Math.max(
    minCol,
    Math.floor((0 - originX) / cellSize) - 1,
  );
  const visMaxCol = Math.min(
    maxCol,
    Math.ceil((canvasW - originX) / cellSize) + 1,
  );
  const visMinRow = Math.max(
    minRow,
    Math.floor((0 - originY) / cellSize) - 1,
  );
  const visMaxRow = Math.min(
    maxRow,
    Math.ceil((canvasH - originY) / cellSize) + 1,
  );
  const lineTop = Math.max(matTop, -4);
  const lineBottom = Math.min(matTop + gridHeight, canvasH + 4);
  const lineLeft = Math.max(matLeft, -4);
  const lineRight = Math.min(matLeft + gridWidth, canvasW + 4);

  const isMajor = (idx: number) =>
    ((idx % FINE_SUBDIV) + FINE_SUBDIV) % FINE_SUBDIV === 0;

  // Subtle cool-gray minor grid lines for all visible fine cells
  if (cellSize >= 7) {
    ctx.strokeStyle = 'rgba(29, 61, 92, 0.065)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = visMinCol; c <= visMaxCol; c++) {
      if (isMajor(c)) continue;
      const gx = originX + c * cellSize + 0.5;
      ctx.moveTo(gx, lineTop);
      ctx.lineTo(gx, lineBottom);
    }
    for (let r = visMinRow; r <= visMaxRow; r++) {
      if (isMajor(r)) continue;
      const gy = originY + r * cellSize + 0.5;
      ctx.moveTo(lineLeft, gy);
      ctx.lineTo(lineRight, gy);
    }
    ctx.stroke();
  }

  // Slightly crisper major grid lines every 4th cell (supports negative & positive indices!)
  const firstMajorCol = Math.ceil(visMinCol / FINE_SUBDIV) * FINE_SUBDIV;
  const firstMajorRow = Math.ceil(visMinRow / FINE_SUBDIV) * FINE_SUBDIV;
  ctx.strokeStyle = 'rgba(29, 61, 92, 0.17)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  for (let c = firstMajorCol; c <= visMaxCol; c += FINE_SUBDIV) {
    const gx = originX + c * cellSize;
    ctx.moveTo(gx, lineTop);
    ctx.lineTo(gx, lineBottom);
  }
  for (let r = firstMajorRow; r <= visMaxRow; r += FINE_SUBDIV) {
    const gy = originY + r * cellSize;
    ctx.moveTo(lineLeft, gy);
    ctx.lineTo(lineRight, gy);
  }
  ctx.stroke();

  // Subtle mineral-blue markers at visible major intersections
  ctx.fillStyle = 'rgba(29, 61, 92, 0.28)';
  for (let c = firstMajorCol; c <= visMaxCol; c += FINE_SUBDIV) {
    const gx = originX + c * cellSize - 1.25;
    for (let r = firstMajorRow; r <= visMaxRow; r += FINE_SUBDIV) {
      ctx.fillRect(gx, originY + r * cellSize - 1.25, 2.5, 2.5);
    }
  }

  // 3. Placed Blueprint Parts (true w×h footprints; wheels cleanly on top)
  const drawOrder: Record<PartType, number> = {
    beam: 1,
    bc_block: 1,
    elastic_strut: 1,
    ballast: 2,
    cargo_tray: 2,
    hopper: 2,
    bc_steed: 2,
    cockpit: 3,
    bc_guard: 3,
    motor: 4,
    bc_engine: 4,
    heavy_ram: 4,
    bc_hook: 4,
    spike: 5,
    hover_fan: 5,
    launcher: 5,
    bc_hinge: 5,
    booster: 6,
    bc_booster: 6,
    wheel: 7,
    bc_wheel: 7,
  };
  const sortedParts = [...state.blueprint].sort(
    (a, b) => drawOrder[a.type] - drawOrder[b.type],
  );

  for (const part of sortedParts) {
    const fp = getBlueprintPartFootprint(part);
    const px = originX + part.col * cellSize;
    const py = originY + part.row * cellSize;
    const pw = fp.w * cellSize;
    const ph = fp.h * cellSize;
    const cx = px + pw * 0.5;
    const cy = py + ph * 0.5;

    const isInvalid =
      state.validation.disconnectedIds.has(part.id) ||
      state.validation.overlappingIds.has(part.id) ||
      state.validation.overLimitIds.has(part.id);
    const isSelected = state.selectedPartId === part.id;

    if (isInvalid) {
      const pulse = 0.22 + 0.18 * Math.sin(state.timeSec * 8);
      ctx.save();
      ctx.fillStyle = `rgba(232, 93, 74, ${pulse})`;
      ctx.strokeStyle = THEME.coral;
      ctx.lineWidth = 2.5;
      ctx.fillRect(px + 1, py + 1, Math.max(2, pw - 2), Math.max(2, ph - 2));
      ctx.strokeRect(px + 1, py + 1, Math.max(2, pw - 2), Math.max(2, ph - 2));
      ctx.restore();
    } else if (isSelected) {
      ctx.save();
      ctx.fillStyle = 'rgba(242, 183, 5, 0.24)';
      ctx.fillRect(px + 1, py + 1, Math.max(2, pw - 2), Math.max(2, ph - 2));
      ctx.restore();
    }

    const axleMounted = isWheelAxleMounted(part, state.blueprint);
    const isSmallWheel = part.type === 'wheel' && Math.min(fp.w, fp.h) <= 2;

    ctx.save();
    ctx.translate(cx, cy);
    if (partScale !== 1) ctx.scale(partScale, partScale);
    drawPartVisual(ctx, assets, part.type, {
      variant: part.variant,
      rotationDeg: part.rotation,
      footprintW: part.w,
      footprintH: part.h,
      wheelAxleMounted: axleMounted,
      wheelSuspensionOffset: axleMounted
        ? 0
        : isSmallWheel
          ? 4
          : WHEEL_REST_OFFSET,
      showWheelStrut: !axleMounted && part.type !== 'bc_wheel',
      showBoosterArrow:
        part.type === 'booster' ||
        part.type === 'launcher' ||
        part.type === 'bc_booster',
      timeSec: state.timeSec,
      renderSize: majorPx,
      eyeState:
        part.type === 'cockpit'
          ? {
              boosting: false,
              airborne: false,
              wobble: 0,
              blinking: Math.sin(state.timeSec * 0.9) > 0.97,
              celebrate: false,
              driveDir: 0.4,
            }
          : undefined,
    });
    ctx.restore();

    // Draw crisp green axle pin / connector ring on valid mounted wheels
    if ((part.type === 'wheel' || part.type === 'bc_wheel') && !isInvalid) {
      const mp = computeWheelMountPoint(
        {col: part.col, row: part.row, w: fp.w, h: fp.h},
        state.blueprint,
        part.id,
      );
      if (mp) {
        drawWheelAxlePin(
          ctx,
          originX + mp.col * cellSize,
          originY + mp.row * cellSize,
          Math.min(1.1, partScale),
          false,
        );
      }
    }

    if (state.level.requiresCargoTray && part.type === 'cargo_tray') {
      ctx.save();
      ctx.translate(cx, cy - 10 * partScale);
      if (partScale !== 1) ctx.scale(partScale, partScale);
      drawEnergyCellVisual(ctx, {
        timeSec: state.timeSec,
        scale: 0.94,
        renderSize: majorPx,
      });
      ctx.restore();
    }
  }

  // 4. Unified Ghost Placement Preview (drawn ABOVE placed parts so wheel axle mounts read crisply!)
  if (state.resolvedGhost && state.activeToolType) {
    const g = state.resolvedGhost;
    const cellX = originX + g.col * cellSize;
    const cellY = originY + g.row * cellSize;
    const boxW = g.w * cellSize;
    const boxH = g.h * cellSize;
    const cx = cellX + boxW * 0.5;
    const cy = cellY + boxH * 0.5;

    ctx.save();
    ctx.fillStyle = g.ok
      ? 'rgba(46, 158, 118, 0.22)'
      : 'rgba(232, 93, 74, 0.28)';
    ctx.strokeStyle = g.ok ? THEME.sageZone : THEME.coral;
    ctx.lineWidth = 2.2;
    ctx.setLineDash(g.ok ? [6, 3] : [4, 3]);

    if (
      state.activeToolType === 'bc_block' ||
      state.activeToolType === 'bc_engine' ||
      state.activeToolType === 'bc_booster' ||
      state.activeToolType === 'bc_hook' ||
      state.activeToolType === 'bc_steed' ||
      state.activeToolType === 'bc_guard' ||
      state.activeToolType === 'bc_hinge'
    ) {
      const mask = getPartOccupancyMask(
        state.activeToolType,
        state.activeToolVariant,
        g.rotation,
      );
      for (let r = 0; r < mask.h; r++) {
        for (let c = 0; c < mask.w; c++) {
          if (!mask.cells[r][c]) continue;
          const mx = cellX + c * cellSize + 1;
          const my = cellY + r * cellSize + 1;
          ctx.fillRect(mx, my, Math.max(2, cellSize - 2), Math.max(2, cellSize - 2));
          ctx.strokeRect(mx, my, Math.max(2, cellSize - 2), Math.max(2, cellSize - 2));
        }
      }
    } else if (state.activeToolType === 'bc_wheel') {
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(4, Math.min(boxW, boxH) * 0.5), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else {
      ctx.fillRect(
        cellX + 1,
        cellY + 1,
        Math.max(2, boxW - 2),
        Math.max(2, boxH - 2),
      );
      ctx.strokeRect(
        cellX + 1,
        cellY + 1,
        Math.max(2, boxW - 2),
        Math.max(2, boxH - 2),
      );
    }
    ctx.setLineDash([]);

    ctx.save();
    ctx.translate(cx, cy);
    if (partScale !== 1) ctx.scale(partScale, partScale);
    drawPartVisual(ctx, assets, state.activeToolType, {
      variant: state.activeToolVariant,
      rotationDeg: g.rotation,
      wheelAxleMounted: g.axleMounted,
      wheelSuspensionOffset: g.axleMounted ? 0 : WHEEL_REST_OFFSET,
      showWheelStrut: !g.axleMounted && state.activeToolType !== 'bc_wheel',
      showBoosterArrow:
        state.activeToolType === 'booster' ||
        state.activeToolType === 'launcher' ||
        state.activeToolType === 'bc_booster',
      alpha: g.ok ? 0.78 : 0.44,
      renderSize: majorPx,
    });
    ctx.restore();

    // Crisp green axle pin & connector ring on valid wheel mount ghost!
    if (
      g.ok &&
      (state.activeToolType === 'wheel' || state.activeToolType === 'bc_wheel') &&
      g.mountPoint
    ) {
      const mx = originX + g.mountPoint.col * cellSize;
      const my = originY + g.mountPoint.row * cellSize;
      // Outer glowing connector ring
      ctx.strokeStyle = '#2E9E76';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(mx, my, Math.max(8, 11 * partScale), 0, Math.PI * 2);
      ctx.stroke();
      drawWheelAxlePin(ctx, mx, my, Math.min(1.2, partScale), true);
    }

    if (!g.ok && g.reasonMessage) {
      const pillW = Math.max(70, g.reasonMessage.length * 6.2 + 16);
      const pillH = 18;
      const px = Math.max(4, Math.min(canvasW - pillW - 4, cx - pillW * 0.5));
      const py = Math.max(4, cellY - 22);
      ctx.fillStyle = THEME.coral;
      ctx.strokeStyle = THEME.ink;
      ctx.lineWidth = 1.6;
      traceRoundedRect(ctx, px, py, pillW, pillH, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 9px ${THEME.fontMono}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(g.reasonMessage, px + pillW * 0.5, py + pillH * 0.5);
    }
    ctx.restore();
  }

  // 5. High-Contrast Selection Frame Around Exact Multi-Size Footprint
  if (state.selectedPartId) {
    const sel = state.blueprint.find((p) => p.id === state.selectedPartId);
    if (sel) {
      const fp = getBlueprintPartFootprint(sel);
      const sx = originX + sel.col * cellSize;
      const sy = originY + sel.row * cellSize;
      const sw = fp.w * cellSize;
      const sh = fp.h * cellSize;
      const hSize = Math.max(5, Math.round(6.5 * partScale));

      ctx.save();
      ctx.strokeStyle = THEME.mineralBlue;
      ctx.lineWidth = 2.6;
      ctx.strokeRect(
        sx + 0.5,
        sy + 0.5,
        Math.max(2, sw - 1),
        Math.max(2, sh - 1),
      );
      ctx.strokeStyle = THEME.tangerine;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(sx + 2, sy + 2, Math.max(2, sw - 4), Math.max(2, sh - 4));

      const corners = [
        [sx, sy],
        [sx + sw, sy],
        [sx, sy + sh],
        [sx + sw, sy + sh],
      ];
      ctx.fillStyle = THEME.tangerine;
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.5;
      for (const [hx, hy] of corners) {
        ctx.fillRect(hx - hSize / 2, hy - hSize / 2, hSize, hSize);
        ctx.strokeRect(hx - hSize / 2, hy - hSize / 2, hSize, hSize);
      }
      ctx.restore();
    }
  }

  // 6. Optional Center of Mass (CoM) Crosshair Marker
  if (state.showCoM) {
    const com = computeBlueprintCoM(
      state.blueprint,
      state.level.requiresCargoTray,
    );
    if (com) {
      const comX = originX + com.col * cellSize;
      const comY = originY + com.row * cellSize;
      const comScale = Math.max(0.75, Math.min(1.15, partScale));
      const r = 10 * comScale;
      const whisker = 16 * comScale;
      ctx.save();
      ctx.strokeStyle = THEME.ink;
      ctx.lineWidth = 2.2;
      ctx.fillStyle = THEME.yellow;
      ctx.beginPath();
      ctx.arc(comX, comY, Math.max(0, r), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = THEME.ink;
      ctx.beginPath();
      ctx.moveTo(comX, comY);
      ctx.arc(comX, comY, Math.max(0, r), 0, Math.PI / 2);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(comX, comY);
      ctx.arc(comX, comY, Math.max(0, r), Math.PI, Math.PI * 1.5);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(comX - whisker, comY);
      ctx.lineTo(comX + whisker, comY);
      ctx.moveTo(comX, comY - whisker);
      ctx.lineTo(comX, comY + whisker);
      ctx.stroke();

      ctx.fillStyle = THEME.ink;
      ctx.font = `800 10px ${THEME.fontMono}`;
      ctx.textAlign = 'center';
      ctx.fillText(
        com.includesCargo ? 'CoM (+Cell)' : 'CoM',
        comX,
        comY - 14 * comScale,
      );
      ctx.restore();
    }
  }

  ctx.restore();
}

// ============================================================================
// DATA-DRIVEN 2D COURSE & SANDBOX ZONE SCHEMATIC MAP PREVIEW
// ============================================================================

export function renderCourseSchematicMap(
  ctx: CanvasRenderingContext2D,
  assets: Record<string, HTMLImageElement | null>,
  level: LevelDefinition,
  canvasW: number,
  canvasH: number,
): void {
  if (level.builderData) {
    renderBuilderCourseSchematicMap(ctx, level, canvasW, canvasH);
    return;
  }

  ctx.fillStyle = '#F7F9FC';
  ctx.fillRect(0, 0, canvasW, canvasH);

  ctx.save();
  ctx.strokeStyle = 'rgba(29, 61, 92, 0.065)';
  ctx.lineWidth = 1;
  for (let x = 28; x < canvasW; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvasH);
    ctx.stroke();
  }
  for (let y = 28; y < canvasH; y += 28) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvasW, y);
    ctx.stroke();
  }
  ctx.restore();

  let minX = level.worldMinX ?? Math.max(0, level.spawnX - 200);
  let maxX = level.worldWidth;
  if (level.goalZone) {
    maxX = Math.max(maxX, level.goalZone.xEnd + 160);
  }
  let minY = level.spawnGroundY - 210;
  let maxY = level.spawnGroundY + 120;
  if (level.goalZone) {
    minY = Math.min(minY, level.goalZone.surfaceY - 190);
    maxY = Math.max(maxY, level.goalZone.surfaceY + 95);
  }

  for (const span of level.terrainSpans) {
    for (const pt of span.points) {
      if (pt.x >= minX - 100 && pt.x <= maxX + 100) {
        if (pt.y - 130 < minY) minY = pt.y - 130;
        if (pt.y + 85 > maxY) maxY = pt.y + 85;
      }
    }
  }
  if (level.sweeper) minY = Math.min(minY, level.sweeper.pivotY - 40);
  for (const g of level.gears) minY = Math.min(minY, g.y - 60);
  for (const e of level.enemies ?? []) {
    minY = Math.min(minY, e.y - 80);
    maxY = Math.max(maxY, e.y + 80);
  }

  const mapZones = level.sandboxZones ?? level.bossCourseZones;
  const padLeft = 24;
  const padRight = 24;
  const padTop = mapZones ? 44 : 48;
  const padBottom = 24;
  const plotW = Math.max(120, canvasW - padLeft - padRight);
  const plotH = Math.max(80, canvasH - padTop - padBottom);

  const worldSpanX = Math.max(400, maxX - minX);
  const worldSpanY = Math.max(240, maxY - minY);

  const toX = (wx: number) => padLeft + ((wx - minX) / worldSpanX) * plotW;
  const toY = (wy: number) => padTop + ((wy - minY) / worldSpanY) * plotH;
  const baseLineY = canvasH - 12;

  // Colored zone bands & labels (Free Play Sandbox & Level 6 Boss Course Zones)
  if (mapZones && mapZones.length > 0) {
    for (let i = 0; i < mapZones.length; i++) {
      const z = mapZones[i];
      const zx1 = Math.max(padLeft, toX(z.xStart));
      const zx2 = Math.min(canvasW - padRight, toX(z.xEnd));
      const zw = Math.max(4, zx2 - zx1);
      ctx.save();
      ctx.fillStyle = `${z.color}22`;
      ctx.fillRect(zx1, 8, zw, baseLineY - 8);

      ctx.strokeStyle = `${z.color}88`;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(zx1, 8);
      ctx.lineTo(zx1, baseLineY);
      ctx.stroke();
      ctx.setLineDash([]);

      // Zone header pill
      ctx.fillStyle = z.color;
      ctx.strokeStyle = THEME.ink;
      ctx.lineWidth = 1.4;
      traceRoundedRect(ctx, zx1 + 3, 10, Math.max(24, zw - 6), 22, 5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = z.color === THEME.yellow ? THEME.ink : '#FFFFFF';
      ctx.font = `800 9px ${THEME.fontDisplay}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const shortLabel = z.name.split('&')[0].trim();
      ctx.fillText(shortLabel, zx1 + zw * 0.5, 21, Math.max(20, zw - 12));
      ctx.restore();
    }
  }

  // Canyon gaps (non-sandbox)
  if (!level.isSandbox && level.terrainSpans.length > 1) {
    for (let i = 0; i < level.terrainSpans.length - 1; i++) {
      const leftPts = level.terrainSpans[i].points;
      const rightPts = level.terrainSpans[i + 1].points;
      const gStart = leftPts[leftPts.length - 1];
      const gEnd = rightPts[0];
      if (gEnd.x - gStart.x < 30) continue;
      const sx1 = toX(gStart.x);
      const sx2 = toX(gEnd.x);
      const topGapY = Math.min(toY(gStart.y), toY(gEnd.y));

      ctx.save();
      ctx.fillStyle = 'rgba(232, 93, 74, 0.22)';
      ctx.fillRect(sx1, topGapY, Math.max(4, sx2 - sx1), baseLineY - topGapY);
      ctx.restore();
    }
  }

  // Real Terrain Spans
  for (let sIdx = 0; sIdx < level.terrainSpans.length; sIdx++) {
    const span = level.terrainSpans[sIdx];
    const clippedPts = span.points
      .filter((p) => p.x >= minX - 240 && p.x <= maxX + 240)
      .map((p) => ({
        x: Math.max(padLeft - 6, Math.min(canvasW - padRight + 6, toX(p.x))),
        y: Math.min(baseLineY, toY(p.y)),
      }));
    if (clippedPts.length < 2) continue;

    ctx.save();
    if (level.isSandbox && sIdx >= 2) {
      ctx.strokeStyle = '#9C7328';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(clippedPts[0].x, clippedPts[0].y);
      ctx.lineTo(clippedPts[clippedPts.length - 1].x, clippedPts[clippedPts.length - 1].y);
      ctx.stroke();
      ctx.restore();
      continue;
    }

    ctx.beginPath();
    ctx.moveTo(clippedPts[0].x, clippedPts[0].y);
    for (let i = 1; i < clippedPts.length; i++) {
      ctx.lineTo(clippedPts[i].x, clippedPts[i].y);
    }
    ctx.lineTo(clippedPts[clippedPts.length - 1].x, baseLineY);
    ctx.lineTo(clippedPts[0].x, baseLineY);
    ctx.closePath();

    ctx.fillStyle = '#D4C8B0';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(clippedPts[0].x, clippedPts[0].y);
    for (let i = 1; i < clippedPts.length; i++) {
      ctx.lineTo(clippedPts[i].x, clippedPts[i].y);
    }
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }

  // Sandbox features on Zone Map
  for (const ss of level.seesaws ?? []) {
    const sx = toX(ss.pivotX);
    const sy = toY(ss.pivotY);
    ctx.save();
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(sx - 12, sy - 3);
    ctx.lineTo(sx + 12, sy + 3);
    ctx.stroke();
    ctx.fillStyle = THEME.yellow;
    ctx.beginPath();
    ctx.arc(sx, sy, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  for (const mp of level.movingPlatforms ?? []) {
    ctx.save();
    ctx.strokeStyle = THEME.teal;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(toX(mp.x1), toY(mp.y1));
    ctx.lineTo(toX(mp.x2), toY(mp.y2));
    ctx.stroke();
    ctx.fillStyle = THEME.teal;
    ctx.fillRect(toX(mp.x1) - 6, toY(mp.y1) - 2, 12, 4);
    ctx.restore();
  }
  for (const bp of level.bouncePads ?? []) {
    ctx.save();
    ctx.fillStyle = THEME.coral;
    ctx.fillRect(toX(bp.x) - 5, toY(bp.y) - 6, 10, 6);
    ctx.restore();
  }
  for (const wz of level.windZones ?? []) {
    ctx.save();
    ctx.fillStyle = 'rgba(46, 158, 118, 0.25)';
    const x = toX(wz.x);
    const w = Math.max(6, (wz.width / worldSpanX) * plotW);
    ctx.fillRect(x, toY(wz.yTop), w, Math.max(8, toY(wz.yBottom) - toY(wz.yTop)));
    ctx.restore();
  }

  // Walls
  for (const w of level.walls) {
    const wx = toX(w.x);
    const wy = toY(w.y);
    const ww = Math.max(5, (w.width / worldSpanX) * plotW);
    const wh = Math.max(
      4,
      Math.min(baseLineY - wy, (w.height / worldSpanY) * plotH),
    );
    if (wx + ww < padLeft - 10 || wx > canvasW - padRight + 10) continue;
    ctx.save();
    ctx.fillStyle =
      w.kind === 'bridge'
        ? '#D9B166'
        : w.kind === 'overhang'
          ? '#B8AD98'
          : '#4A5563';
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 1.4;
    ctx.fillRect(wx, wy, ww, wh);
    ctx.strokeRect(wx, wy, ww, wh);
    ctx.restore();
  }

  // Gears / Coins
  const isCoin = level.collectibleStyle === 'coin';
  for (const g of level.gears) {
    const gx = toX(g.x);
    const gy = toY(g.y);
    ctx.save();
    if (!isCoin) {
      const img = assets['item_gear'];
      if (img && img.complete && img.naturalWidth > 0) {
        ctx.drawImage(img, gx - 10, gy - 10, 20, 20);
        ctx.restore();
        continue;
      }
    }
    ctx.fillStyle = THEME.yellow;
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(gx, gy, isCoin ? 7 : 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (isCoin) {
      ctx.fillStyle = THEME.coral;
      ctx.beginPath();
      ctx.arc(gx, gy, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Barriers
  for (const b of level.barriers) {
    const bx = toX(b.x);
    const by = toY(b.y);
    const bh = Math.max(24, (140 / worldSpanY) * plotH);
    const bw = Math.max(10, bh * 0.42);
    ctx.save();
    ctx.fillStyle = '#D99B38';
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 1.8;
    ctx.fillRect(bx - bw / 2, by - bh, bw, bh);
    ctx.strokeRect(bx - bw / 2, by - bh, bw, bh);
    ctx.restore();
  }

  // Sweeper
  if (level.sweeper) {
    const sw = level.sweeper;
    const px = toX(sw.pivotX);
    const py = toY(sw.pivotY);
    const rx = (sw.armLength / worldSpanX) * plotW;
    const ry = (sw.armLength / worldSpanY) * plotH;
    const hx = px + Math.sin(0.32) * rx;
    const hy = py + Math.cos(0.32) * ry;
    ctx.save();
    ctx.strokeStyle = THEME.coral;
    ctx.lineWidth = 1.8;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    for (let i = 0; i <= 16; i++) {
      const a = -sw.maxAngle + (2 * sw.maxAngle * i) / 16;
      const ax = px + Math.sin(a) * rx;
      const ay = py + Math.cos(a) * ry;
      if (i === 0) ctx.moveTo(ax, ay);
      else ctx.lineTo(ax, ay);
    }
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    ctx.fillStyle = THEME.coral;
    ctx.beginPath();
    ctx.arc(hx, hy, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // Target Core
  if (level.targetCore) {
    const tc = level.targetCore;
    const tx = toX(tc.x);
    const ty = toY(tc.y);
    ctx.save();
    ctx.fillStyle = THEME.coral;
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 1.8;
    ctx.fillRect(tx - 9, ty - 24, 18, 24);
    ctx.strokeRect(tx - 9, ty - 24, 18, 24);
    ctx.restore();
  }

  // Enemy markers
  for (const e of level.enemies ?? []) {
    const ex = toX(e.x);
    const ey = toY(e.y);
    const isBoss = e.archetype === 'world1Boss';
    const isWall = e.archetype === 'movingSpikeWall';
    const isBox = e.archetype === 'box';

    ctx.save();
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 1.8;
    if (isBoss) {
      ctx.fillStyle = THEME.coral;
      traceRoundedRect(ctx, ex - 16, ey - 14, 32, 24, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 8px ${THEME.fontMono}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('BOSS', ex, ey - 2);
    } else if (isWall) {
      ctx.fillStyle = THEME.coralDark;
      ctx.fillRect(ex - 6, ey - 22, 12, 26);
      ctx.strokeRect(ex - 6, ey - 22, 12, 26);
    } else if (isBox) {
      ctx.fillStyle = '#D9B166';
      ctx.fillRect(ex - 6, ey - 6, 12, 12);
      ctx.strokeRect(ex - 6, ey - 6, 12, 12);
    } else {
      ctx.fillStyle = THEME.coral;
      ctx.beginPath();
      ctx.arc(
        ex,
        ey,
        e.archetype === 'largeSpikeCar' || e.archetype === 'barge' ? 9 : 7,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  // Level 6 The Beast Arena Marker & Solid Boss Gate on Schematic Map
  if (level.beastBoss) {
    const bx = toX(level.beastBoss.x);
    const by = toY(level.beastBoss.groundY - 78);
    ctx.save();
    ctx.fillStyle = THEME.coral;
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 1.8;
    traceRoundedRect(ctx, bx - 22, by - 14, 44, 24, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 8px ${THEME.fontMono}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('BEAST', bx, by - 2);
    ctx.restore();
  }

  if (level.bossGate) {
    const gx = toX(level.bossGate.x);
    const gyBottom = toY(level.bossGate.groundY);
    const gyTop = Math.max(padTop, gyBottom - 44);
    ctx.save();
    ctx.fillStyle = THEME.mineralBlue;
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 1.6;
    ctx.fillRect(gx - 3, gyTop, 6, gyBottom - gyTop);
    ctx.strokeRect(gx - 3, gyTop, 6, gyBottom - gyTop);
    ctx.restore();
  }

  // Start Pin
  if (!level.sandboxZones) {
    const sx = toX(level.spawnX);
    const sy = toY(level.spawnGroundY);
    ctx.save();
    ctx.fillStyle = THEME.mineralBlue;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.5;
    ctx.fillRect(sx - 18, sy - 4, 36, 6);
    ctx.strokeRect(sx - 18, sy - 4, 36, 6);

    const startLabelY = Math.max(20, sy - 40);
    ctx.strokeStyle = THEME.mineralBlue;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(sx, sy - 4);
    ctx.lineTo(sx, startLabelY + 10);
    ctx.stroke();

    const dirGlyph =
      level.routeDirection === 'left'
        ? '← Start'
        : level.routeDirection === 'bidirectional'
          ? '← Start →'
          : 'Start →';
    const startPillW = Math.max(66, dirGlyph.length * 7.2 + 16);
    const startPillX = Math.max(
      8,
      Math.min(canvasW - startPillW - 8, sx - startPillW * 0.5),
    );
    ctx.fillStyle = THEME.mineralBlue;
    traceRoundedRect(ctx, startPillX, startLabelY - 10, startPillW, 20, 6);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `700 10.5px ${THEME.fontDisplay}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(dirGlyph, startPillX + startPillW * 0.5, startLabelY);
    ctx.restore();
  }

  // Goal Zone Marker (Campaign 1)
  if (level.goalZone) {
    const gz = level.goalZone;
    const gx1 = toX(gz.xStart);
    const gx2 = toX(gz.xEnd);
    const gMid = (gx1 + gx2) * 0.5;
    const gy = toY(gz.surfaceY);
    const gw = Math.max(24, gx2 - gx1);

    ctx.save();
    ctx.fillStyle = 'rgba(46, 158, 118, 0.22)';
    ctx.fillRect(gx1, gy - 34, gw, 34);
    ctx.strokeStyle = THEME.sageZone;
    ctx.lineWidth = 1.8;
    ctx.setLineDash([5, 3]);
    ctx.strokeRect(gx1, gy - 34, gw, 34);
    ctx.setLineDash([]);

    ctx.fillStyle = THEME.sageZone;
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 1.8;
    ctx.fillRect(gx1, gy - 4, gw, 6);
    ctx.strokeRect(gx1, gy - 4, gw, 6);

    const finLabelY = Math.max(20, gy - 48);
    ctx.strokeStyle = THEME.sageZone;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(gMid, gy - 4);
    ctx.lineTo(gMid, finLabelY + 10);
    ctx.stroke();

    const finPillW = 78;
    const finPillX = Math.min(
      canvasW - finPillW - 8,
      Math.max(8, gMid - finPillW * 0.5),
    );
    ctx.fillStyle = THEME.sageZone;
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 1.8;
    traceRoundedRect(ctx, finPillX, finLabelY - 10, finPillW, 20, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 10.5px ${THEME.fontDisplay}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      level.princessPavilion ? 'Princess ★' : 'Finish',
      finPillX + finPillW * 0.5,
      finLabelY,
    );
    ctx.restore();
  }
}

// ============================================================================
// FULL-STAGE ILLUSTRATED LANDING & LEVEL SELECT BACKDROP
// ============================================================================

export function renderLandingStageScene(
  ctx: CanvasRenderingContext2D,
  assets: Record<string, HTMLImageElement | null>,
  timeSec: number,
  reducedMotion: boolean,
  viewportW?: number,
  viewportH?: number,
  variant: 'landing' | 'level_select' = 'landing',
) {
  const canvasW = viewportW ?? (getConfig('baseCanvasWidth') as number);
  const canvasH = viewportH ?? (getConfig('baseCanvasHeight') as number);
  const unitCell = MAJOR_CELL_PX;

  const isCompactH = canvasH <= 460;
  const trackSpeed = reducedMotion ? 0 : variant === 'landing' ? 78 : 42;
  const scrollDist = timeSec * trackSpeed;

  fillWarmPaperGrain(ctx, canvasW, canvasH, THEME.paperBg, scrollDist * 0.08, 0);

  const bgImg = assets['bg_drafting_workshop'];
  if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
    const aspect = getConfig('assetBgDraftingAspectRatio') as number;
    const tileH = canvasH;
    const tileW = tileH * aspect;
    const parallaxX = (((scrollDist * 0.1) % tileW) + tileW) % tileW;
    ctx.save();
    ctx.globalAlpha = 0.2;
    for (let x = -parallaxX; x < canvasW + tileW; x += tileW) {
      ctx.drawImage(bgImg, x, 0, tileW + 1, tileH);
    }
    ctx.restore();
  }

  ctx.save();
  ctx.strokeStyle = 'rgba(31, 36, 43, 0.055)';
  ctx.lineWidth = 1;
  const gridStep = 44;
  ctx.beginPath();
  for (let x = 0; x < canvasW; x += gridStep) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvasH);
  }
  for (let y = 0; y < canvasH; y += gridStep) {
    ctx.moveTo(0, y);
    ctx.lineTo(canvasW, y);
  }
  ctx.stroke();

  const sunX = variant === 'landing' ? canvasW * 0.82 : canvasW * 0.88;
  const sunY = canvasH * (isCompactH ? 0.24 : 0.23);
  const sunR = Math.min(canvasW, canvasH) * 0.085;
  ctx.fillStyle = 'rgba(242, 183, 5, 0.32)';
  ctx.beginPath();
  ctx.arc(sunX, sunY, Math.max(16, sunR), 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(31, 36, 43, 0.3)';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.setLineDash([7, 6]);
  ctx.beginPath();
  ctx.arc(sunX, sunY, Math.max(24, sunR * 1.48), 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  if (!isCompactH) {
    const ax = canvasW * 0.09;
    const ay = canvasH * 0.62;
    ctx.fillStyle = '#E7DCC4';
    ctx.strokeStyle = 'rgba(31, 36, 43, 0.35)';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(ax, ay - 96);
    ctx.lineTo(ax + 122, ay - 96);
    ctx.lineTo(ax + 122, ay);
    ctx.lineTo(ax + 98, ay);
    ctx.lineTo(ax + 98, ay - 44);
    ctx.arc(ax + 61, ay - 44, 37, 0, Math.PI, true);
    ctx.lineTo(ax + 24, ay);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  const hillBaseY =
    variant === 'landing'
      ? canvasH * (isCompactH ? 0.67 : 0.66)
      : canvasH * (isCompactH ? 0.72 : 0.7);

  ctx.beginPath();
  ctx.moveTo(0, canvasH);
  for (let x = 0; x <= canvasW + 24; x += 24) {
    const t = x / Math.max(1, canvasW);
    const y =
      hillBaseY -
      canvasH * 0.14 +
      Math.sin(t * Math.PI * 1.3 + 1.6 + scrollDist * 0.0003) * (canvasH * 0.062);
    ctx.lineTo(x, y);
  }
  ctx.lineTo(canvasW, canvasH);
  ctx.closePath();
  ctx.fillStyle = THEME.sage;
  ctx.fill();
  ctx.strokeStyle = THEME.ink;
  ctx.lineWidth = 3;
  ctx.stroke();

  const pwX = canvasW * 0.21;
  const pwY =
    hillBaseY -
    canvasH * 0.14 +
    Math.sin(0.21 * Math.PI * 1.3 + 1.6 + scrollDist * 0.0003) * (canvasH * 0.062);
  drawGeometricPinwheel(
    ctx,
    pwX,
    pwY - (isCompactH ? 30 : 44),
    pwY + 6,
    isCompactH ? 13 : 18,
    reducedMotion ? 0.35 : timeSec * 1.25,
    0.92,
  );

  ctx.beginPath();
  ctx.moveTo(0, canvasH);
  for (let x = 0; x <= canvasW + 24; x += 24) {
    const t = x / Math.max(1, canvasW);
    const y =
      hillBaseY -
      canvasH * 0.075 +
      Math.sin(t * Math.PI * 1.45 + 0.35 + scrollDist * 0.0005) *
        (canvasH * 0.072) -
      Math.cos(t * Math.PI * 0.85) * (canvasH * 0.028);
    ctx.lineTo(x, y);
  }
  ctx.lineTo(canvasW, canvasH);
  ctx.closePath();
  ctx.fillStyle = THEME.coral;
  ctx.fill();
  ctx.strokeStyle = THEME.ink;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(0, canvasH);
  for (let x = 0; x <= canvasW + 24; x += 24) {
    const t = x / Math.max(1, canvasW);
    const y =
      hillBaseY -
      canvasH * 0.01 +
      Math.sin(t * Math.PI * 1.65 + 2.3 + scrollDist * 0.0009) *
        (canvasH * 0.062);
    ctx.lineTo(x, y);
  }
  ctx.lineTo(canvasW, canvasH);
  ctx.closePath();
  ctx.fillStyle = THEME.yellow;
  ctx.fill();
  ctx.strokeStyle = THEME.ink;
  ctx.lineWidth = 3;
  ctx.stroke();

  const sampleForeHillY = (wx: number): number => {
    const t = wx / Math.max(1, canvasW);
    const gentleSlope =
      Math.sin(t * Math.PI * 1.25 + 4.1) * (canvasH * 0.048) +
      (reducedMotion
        ? 0
        : Math.sin((wx + scrollDist) * 0.011) * 5.5 +
          Math.sin((wx + scrollDist) * 0.024 + 0.7) * 2.5);
    return hillBaseY + canvasH * 0.068 + gentleSlope;
  };

  ctx.beginPath();
  ctx.moveTo(0, sampleForeHillY(0));
  for (let x = 20; x <= canvasW + 20; x += 20) {
    ctx.lineTo(x, sampleForeHillY(x));
  }
  ctx.lineTo(canvasW, canvasH);
  ctx.lineTo(0, canvasH);
  ctx.closePath();
  ctx.fillStyle = THEME.teal;
  ctx.fill();

  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(19, 99, 99, 0.34)';
  ctx.fillRect(0, hillBaseY + canvasH * 0.14, canvasW, canvasH);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.11)';
  ctx.lineWidth = 2;
  const stripeOffset = -((scrollDist * 0.7) % 36);
  ctx.beginPath();
  for (let sx = stripeOffset - 160; sx < canvasW + 160; sx += 36) {
    ctx.moveTo(sx, hillBaseY - 40);
    ctx.lineTo(sx - 120, canvasH + 40);
  }
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(0, sampleForeHillY(0));
  for (let x = 20; x <= canvasW + 20; x += 20) {
    ctx.lineTo(x, sampleForeHillY(x));
  }
  ctx.lineWidth = 14;
  ctx.strokeStyle = '#EFE6D1';
  ctx.stroke();
  ctx.restore();

  ctx.beginPath();
  ctx.moveTo(0, sampleForeHillY(0));
  for (let x = 20; x <= canvasW + 20; x += 20) {
    ctx.lineTo(x, sampleForeHillY(x));
  }
  ctx.strokeStyle = THEME.ink;
  ctx.lineWidth = 3.5;
  ctx.stroke();

  const stageCx = variant === 'landing' ? canvasW * 0.5 : canvasW * 0.78;
  const baseScale =
    variant === 'landing'
      ? Math.max(0.74, Math.min(1.42, Math.min(canvasW / 760, canvasH / 460)))
      : Math.max(0.58, Math.min(1.05, Math.min(canvasW / 980, canvasH / 560)));

  const wheelRadius = unitCell * 0.5 * baseScale;
  const rearWheelX = stageCx - unitCell * 1.0 * baseScale;
  const frontWheelX = stageCx + unitCell * 1.0 * baseScale;
  const rearGroundY = sampleForeHillY(rearWheelX);
  const frontGroundY = sampleForeHillY(frontWheelX);

  const avgGroundY = (rearGroundY + frontGroundY) * 0.5;
  const pitchSlope = Math.atan2(
    frontGroundY - rearGroundY,
    frontWheelX - rearWheelX,
  );
  const bodyLagHeave = reducedMotion ? 0 : Math.sin(timeSec * 3.4 - 0.5) * 4.5;
  const chassisAngle = reducedMotion
    ? pitchSlope * 0.85
    : pitchSlope * 0.78 + Math.sin(timeSec * 2.5) * 0.022;

  const chassisY = avgGroundY - unitCell * 1.06 * baseScale + bodyLagHeave;

  const computeShowcaseWheelOffset = (
    localX: number,
    localY: number,
    groundY: number,
  ): number => {
    if (reducedMotion) return WHEEL_REST_OFFSET;
    const mountWorldY =
      chassisY +
      (localX * Math.sin(chassisAngle) + localY * Math.cos(chassisAngle)) *
        baseScale;
    const rawOff = (groundY - wheelRadius - mountWorldY) / baseScale;
    return Math.max(WHEEL_MAX_COMPRESS, Math.min(WHEEL_MAX_DROOP, rawOff));
  };

  const demoParts: {
    id: string;
    type: PartType;
    variant?: PartVariant;
    rotation: RotationDeg;
    localX: number;
    localY: number;
    fw?: number;
    fh?: number;
  }[] = [
    {id: 'd_boost', type: 'booster', variant: 'twin', rotation: 0, localX: -unitCell * 2, localY: 0},
    {id: 'd_b1', type: 'beam', variant: 'striped', rotation: 0, localX: -unitCell, localY: 0, fw: 4, fh: 4},
    {id: 'd_b2', type: 'beam', variant: 'blue_sq_badge', rotation: 0, localX: 0, localY: 0, fw: 4, fh: 4},
    {id: 'd_b3', type: 'beam', variant: 'plain', rotation: 0, localX: unitCell, localY: 0, fw: 4, fh: 4},
    {id: 'd_tri', type: 'beam', variant: 'coral_tri_badge', rotation: 270, localX: -unitCell, localY: -unitCell, fw: 4, fh: 4},
    {id: 'd_cockpit', type: 'cockpit', rotation: 0, localX: 0, localY: -unitCell},
    {id: 'd_ram', type: 'heavy_ram', rotation: 0, localX: unitCell * 2, localY: 0},
    {id: 'd_w1', type: 'wheel', variant: 'roller', rotation: 0, localX: -unitCell, localY: unitCell},
    {id: 'd_w2', type: 'wheel', variant: 'coral_rim_disc', rotation: 0, localX: unitCell, localY: unitCell},
  ];

  const rearWheelOffset = computeShowcaseWheelOffset(
    -unitCell,
    unitCell,
    rearGroundY,
  );
  const frontWheelOffset = computeShowcaseWheelOffset(
    unitCell,
    unitCell,
    frontGroundY,
  );
  const wheelSpin = reducedMotion ? 0 : scrollDist / (unitCell * 0.5);
  const pulseBoost =
    !reducedMotion && variant === 'landing' && Math.sin(timeSec * 1.35) > 0.72;

  ctx.fillStyle = 'rgba(31, 36, 43, 0.24)';
  ctx.beginPath();
  ctx.ellipse(
    stageCx,
    avgGroundY + 3,
    Math.max(10, 146 * baseScale),
    Math.max(4, 11 * baseScale),
    pitchSlope,
    0,
    Math.PI * 2,
  );
  ctx.fill();

  ctx.save();
  ctx.translate(stageCx, chassisY);
  ctx.rotate(chassisAngle);
  ctx.scale(baseScale, baseScale);

  const showcaseRenderSize = unitCell * baseScale;

  if (pulseBoost) {
    ctx.save();
    ctx.translate(-unitCell * 2, 0);
    drawBoosterFlame(ctx, 'twin', 0, timeSec, reducedMotion, showcaseRenderSize);
    ctx.restore();
  }

  for (const part of demoParts) {
    ctx.save();
    ctx.translate(part.localX, part.localY);
    const wOff =
      part.id === 'd_w1'
        ? rearWheelOffset
        : part.id === 'd_w2'
          ? frontWheelOffset
          : WHEEL_REST_OFFSET;
    drawPartVisual(ctx, assets, part.type, {
      variant: part.variant,
      rotationDeg: part.rotation,
      footprintW: part.fw,
      footprintH: part.fh,
      wheelSpin,
      wheelSuspensionOffset: wOff,
      boosting: pulseBoost,
      timeSec,
      reducedMotion,
      renderSize: showcaseRenderSize,
      eyeState:
        part.type === 'cockpit'
          ? {
              boosting: pulseBoost,
              airborne: false,
              wobble: 0,
              blinking: Math.sin(timeSec * 0.85) > 0.965,
              celebrate: false,
              driveDir: reducedMotion ? 0.25 : 0.7,
              reducedMotion,
            }
          : undefined,
    });
    ctx.restore();
  }

  ctx.restore();
  ctx.restore();
}

// ============================================================================
// BUILDER CHALLENGES WORLD & FIT-ALL SCHEMATIC MAP RENDERERS
// ============================================================================

function drawBuilderToyBird(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  angle: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.strokeStyle = THEME.ink;
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';

  // Brass wind-up key on tail
  ctx.fillStyle = THEME.yellow;
  ctx.beginPath();
  ctx.arc(-radius * 1.05, -radius * 0.25, radius * 0.26, 0, Math.PI * 2);
  ctx.arc(-radius * 1.05, radius * 0.25, radius * 0.26, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Painted wooden oval glider body
  ctx.fillStyle = THEME.yellow;
  ctx.beginPath();
  ctx.ellipse(0, 0, radius * 1.05, radius * 0.82, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Coral glider wing
  ctx.fillStyle = THEME.coral;
  ctx.beginPath();
  ctx.moveTo(-radius * 0.55, -radius * 0.15);
  ctx.lineTo(radius * 0.15, -radius * 0.95);
  ctx.lineTo(radius * 0.45, -radius * 0.08);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Beak & friendly craft eye dot
  ctx.fillStyle = THEME.coral;
  ctx.beginPath();
  ctx.moveTo(radius * 0.92, -radius * 0.22);
  ctx.lineTo(radius * 1.42, 0);
  ctx.lineTo(radius * 0.92, radius * 0.22);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = THEME.warmCream;
  ctx.beginPath();
  ctx.arc(radius * 0.46, -radius * 0.2, radius * 0.24, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = THEME.ink;
  ctx.beginPath();
  ctx.arc(radius * 0.52, -radius * 0.2, radius * 0.11, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function renderBuilderChallengesWorld(
  ctx: CanvasRenderingContext2D,
  assets: Record<string, HTMLImageElement | null>,
  world: PhysicsWorldState,
  sim: BuilderSimState,
  timeSec: number,
  showCoM: boolean,
  reducedMotion: boolean,
) {
  const S = BUILDER_SCALE;

  // 1. Non-solid translucent teal Water Zones (Course 4 Pond)
  for (const wz of sim.waterZones) {
    ctx.save();
    ctx.fillStyle = 'rgba(28, 138, 138, 0.28)';
    ctx.fillRect(wz.x, wz.y, wz.width, wz.height);

    // Animated wave crest along top surface
    ctx.beginPath();
    ctx.moveTo(wz.x, wz.y + wz.height);
    for (let wx = wz.x; wx <= wz.x + wz.width; wx += 14) {
      const wave = reducedMotion ? 0 : Math.sin(wx * 0.055 + timeSec * 4.5) * 4;
      ctx.lineTo(wx, wz.y + 4 + wave);
    }
    ctx.lineTo(wz.x + wz.width, wz.y + wz.height);
    ctx.closePath();
    ctx.fillStyle = 'rgba(56, 182, 182, 0.34)';
    ctx.fill();

    ctx.strokeStyle = THEME.teal;
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let wx = wz.x; wx <= wz.x + wz.width; wx += 14) {
      const wave = reducedMotion ? 0 : Math.sin(wx * 0.055 + timeSec * 4.5) * 4;
      if (wx === wz.x) ctx.moveTo(wx, wz.y + 4 + wave);
      else ctx.lineTo(wx, wz.y + 4 + wave);
    }
    ctx.stroke();

    ctx.fillStyle = THEME.tealDark;
    ctx.font = `800 12px ${THEME.fontMono}`;
    ctx.textAlign = 'center';
    ctx.fillText('POND HAZARD', wz.x + wz.width * 0.5, wz.y + 42);
    ctx.restore();
  }

  // 2. All Solid Terrain Polygons (Flat, Curved Ramps, Walls, Overhangs, Moving Platforms!)
  for (const solid of sim.solids) {
    if (solid.outline.length < 3) continue;

    // Moving platform travel guide rails
    if (solid.moves && solid.yTravel !== 0) {
      let minX = Infinity;
      let maxX = -Infinity;
      let topY = Infinity;
      for (const [ox, oy] of solid.outline) {
        if (ox < minX) minX = ox;
        if (ox > maxX) maxX = ox;
        if (oy < topY) topY = oy;
      }
      const midX = (minX + maxX) * 0.5;
      ctx.save();
      ctx.strokeStyle = 'rgba(31, 36, 43, 0.35)';
      ctx.lineWidth = 4;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(midX, topY);
      ctx.lineTo(midX, topY + solid.yTravel);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(solid.outline[0][0], solid.outline[0][1] + solid.offsetY);
    for (let i = 1; i < solid.outline.length; i++) {
      ctx.lineTo(solid.outline[i][0], solid.outline[i][1] + solid.offsetY);
    }
    ctx.closePath();
    ctx.fillStyle = solid.color;
    ctx.fill();

    // Subtle top trim & drafting diagonal hatch
    ctx.save();
    ctx.clip();
    ctx.fillStyle = 'rgba(255, 253, 245, 0.28)';
    ctx.fillRect(-12000, -4000, 28000, 12);
    ctx.restore();

    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 2.8;
    ctx.lineJoin = 'round';
    ctx.stroke();

    if (solid.moves) {
      // Crisp top yellow traction stripe on moving platforms
      const p0 = solid.outline[0];
      const p1 = solid.outline[1];
      ctx.strokeStyle = THEME.yellow;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(p0[0] + 4, p0[1] + solid.offsetY + 4);
      ctx.lineTo(p1[0] - 4, p1[1] + solid.offsetY + 4);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 3. Catcher Basin Win Contact Block Highlight (Course 8) & Abyss Warning (Course 3)
  for (const cb of sim.contactBlocks) {
    if (cb.kind === 'win' && cb.target === 'ball') {
      ctx.save();
      ctx.fillStyle = 'rgba(46, 158, 118, 0.2)';
      ctx.fillRect(cb.x, cb.y, cb.width, cb.height);
      ctx.strokeStyle = THEME.sageZone;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 6]);
      ctx.strokeRect(cb.x, cb.y, cb.width, cb.height);
      ctx.setLineDash([]);
      ctx.fillStyle = THEME.sageZone;
      ctx.font = `800 13px ${THEME.fontMono}`;
      ctx.textAlign = 'center';
      ctx.fillText('PARCEL CATCHER', cb.x + cb.width * 0.5, cb.y - 10);
      ctx.restore();
    } else if (cb.kind === 'lose' && cb.target === 'vehicle') {
      ctx.save();
      ctx.fillStyle = 'rgba(232, 93, 74, 0.14)';
      ctx.fillRect(cb.x, cb.y - 60, cb.width, cb.height + 60);
      ctx.restore();
    }
  }

  // 4. Finish Line Arch & Flag (Courses 1, 2, 3, 4, 6)
  if (sim.endActive) {
    const fx = sim.endX;
    const fy = sim.endY;
    ctx.save();
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx, fy - 130);
    ctx.stroke();

    // Checkered pennant flag
    const flagDir = sim.endGoesLeft ? -1 : 1;
    const fw = 52;
    const fh = 32;
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 4; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? THEME.ink : THEME.warmCream;
        ctx.fillRect(
          fx + (flagDir > 0 ? c * (fw / 4) : -(c + 1) * (fw / 4)),
          fy - 130 + r * (fh / 2),
          fw / 4,
          fh / 2,
        );
      }
    }
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 2;
    ctx.strokeRect(
      flagDir > 0 ? fx : fx - fw,
      fy - 130,
      fw,
      fh,
    );

    ctx.fillStyle = THEME.sageZone;
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 2;
    traceRoundedRect(ctx, fx - 44, fy - 166, 88, 24, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 11px ${THEME.fontMono}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(sim.endGoesLeft ? '← FINISH' : 'FINISH →', fx, fy - 154);
    ctx.restore();
  }

  // 5. Course 4 Elastic Slingshot & Painted Wooden Toy Glider Bird
  if (sim.slingshot) {
    const sl = sim.slingshot;
    ctx.save();

    // Rear elastic band
    ctx.strokeStyle = THEME.coralDark;
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(sl.anchorX - 8, sl.anchorY - 12);
    ctx.lineTo(sl.pouchX, sl.pouchY);
    ctx.stroke();

    // Wooden Y-post fork anchored cleanly on the left bank
    ctx.fillStyle = '#D9B166';
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 2.6;
    ctx.fillRect(sl.anchorX - 9, sl.anchorY + 6, 18, sl.baseY - sl.anchorY - 6);
    ctx.strokeRect(sl.anchorX - 9, sl.anchorY + 6, 18, sl.baseY - sl.anchorY - 6);

    ctx.beginPath();
    ctx.moveTo(sl.anchorX - 8, sl.anchorY + 12);
    ctx.lineTo(sl.anchorX - 18, sl.anchorY - 18);
    ctx.lineTo(sl.anchorX - 4, sl.anchorY - 18);
    ctx.lineTo(sl.anchorX + 2, sl.anchorY + 6);
    ctx.lineTo(sl.anchorX + 12, sl.anchorY - 18);
    ctx.lineTo(sl.anchorX + 24, sl.anchorY - 14);
    ctx.lineTo(sl.anchorX + 10, sl.anchorY + 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Dotted trajectory preview & tension gauge while pulling!
    if (sl.state === 'pulling') {
      const dx = sl.anchorX - sl.pouchX;
      const dy = sl.anchorY - sl.pouchY;
      const vx0 = Math.max(120 * S, dx * sl.launchPower * 1.18);
      const vy0 = dy * sl.launchPower * 1.18 - Math.abs(dx) * 0.46 - 90 * S;
      ctx.fillStyle = 'rgba(232, 93, 74, 0.7)';
      for (let step = 1; step <= 14; step++) {
        const t = step * 0.16;
        const px = sl.pouchX + vx0 * t;
        const py = sl.pouchY + vy0 * t + 0.5 * (400 * S) * t * t;
        ctx.beginPath();
        ctx.arc(px, py, Math.max(2, 4.5 - step * 0.2), 0, Math.PI * 2);
        ctx.fill();
      }

      const pct = Math.round(sl.pullRatio * 100);
      ctx.fillStyle = THEME.coral;
      ctx.strokeStyle = THEME.ink;
      ctx.lineWidth = 2;
      traceRoundedRect(ctx, sl.pouchX - 66, sl.pouchY - 58, 132, 24, 6);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 10.5px ${THEME.fontMono}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`PULL ${pct}% · SPACE`, sl.pouchX, sl.pouchY - 46);
    } else if (sl.state === 'cradled') {
      // Anchor latch target ring
      const pulse = 1 + 0.14 * Math.sin(timeSec * 5);
      ctx.strokeStyle = THEME.teal;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.arc(sl.pouchX, sl.pouchY, 22 * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Toy Glider Bird projectile
    drawBuilderToyBird(ctx, sl.birdX, sl.birdY, sl.birdRadius, sl.birdAngle);

    // Front elastic band
    ctx.strokeStyle = THEME.coral;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(sl.anchorX + 14, sl.anchorY - 12);
    ctx.lineTo(sl.pouchX, sl.pouchY);
    ctx.stroke();

    ctx.restore();
  }

  // 6. Course 5 Timber-and-Tin Sparring Automaton & Detachable Head
  if (sim.automaton) {
    const auto = sim.automaton;
    ctx.save();

    // Floor win sensor stripe
    ctx.strokeStyle = 'rgba(46, 158, 118, 0.55)';
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 6]);
    ctx.beginPath();
    ctx.moveTo(-160, auto.winFloorY);
    ctx.lineTo(2600, auto.winFloorY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Wheeled wooden horse chassis
    ctx.translate(auto.x, auto.y);
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 2.4;

    const hw = auto.bodyWidth * 0.5;
    const hh = auto.bodyHeight * 0.5;
    // Wooden carriage base & horse torso
    ctx.fillStyle = '#D9B166';
    traceRoundedRect(ctx, -hw, hh - 28, auto.bodyWidth, 20, 4);
    ctx.fill();
    ctx.stroke();

    // Timber automaton torso pillar
    ctx.fillStyle = THEME.cobalt;
    traceRoundedRect(ctx, -hw * 0.52, -hh + 12, auto.bodyWidth * 0.52, auto.bodyHeight - 36, 8);
    ctx.fill();
    ctx.stroke();

    // Coral shield trim & wooden lance pointing left
    ctx.fillStyle = THEME.coral;
    ctx.fillRect(-hw * 0.52, -16, auto.bodyWidth * 0.52, 16);
    ctx.strokeRect(-hw * 0.52, -16, auto.bodyWidth * 0.52, 16);

    ctx.fillStyle = THEME.yellow;
    ctx.beginPath();
    ctx.moveTo(-hw * 0.4, -12);
    ctx.lineTo(-hw - 34, -4);
    ctx.lineTo(-hw * 0.4, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Two spinning wooden wheels
    for (const wx of [-hw * 0.58, hw * 0.58]) {
      ctx.save();
      ctx.translate(wx, hh - 10);
      ctx.rotate(auto.wheelSpin);
      ctx.fillStyle = THEME.ink;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = THEME.yellow;
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // Detachable Armored Tin-and-Wood Head!
    ctx.save();
    ctx.translate(auto.headX, auto.headY);
    ctx.rotate(auto.headAngle);
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 2.4;

    const hr = auto.headRadius;
    // Plume crest
    ctx.fillStyle = THEME.coral;
    ctx.beginPath();
    ctx.moveTo(-hr * 0.3, -hr * 0.85);
    ctx.quadraticCurveTo(0, -hr * 1.55, hr * 0.65, -hr * 0.72);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Tin helmet dome
    ctx.fillStyle = '#E5DFD2';
    ctx.beginPath();
    ctx.arc(0, 0, hr, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Visor slit & brass band
    ctx.fillStyle = THEME.yellow;
    ctx.fillRect(-hr * 0.88, -5, hr * 1.76, 10);
    ctx.strokeRect(-hr * 0.88, -5, hr * 1.76, 10);
    ctx.fillStyle = THEME.ink;
    ctx.fillRect(-hr * 0.72, -2.5, hr * 0.9, 5);
    ctx.restore();
  }

  // 7. Course 7 Floor-Level Red Push-Button behind Wall
  if (sim.button) {
    const btn = sim.button;
    const compress = btn.pressAnim * 10;
    ctx.save();
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 2.4;

    // Spring-loaded coral dome cap
    ctx.fillStyle = btn.pressed ? THEME.sageZone : THEME.coral;
    traceRoundedRect(
      ctx,
      btn.x - btn.width * 0.42,
      btn.y - btn.height * 0.75 + compress,
      btn.width * 0.84,
      btn.height * 0.75 - compress * 0.5,
      6,
    );
    ctx.fill();
    ctx.stroke();

    // Brass base housing sitting flush on floor
    ctx.fillStyle = THEME.yellow;
    traceRoundedRect(
      ctx,
      btn.x - btn.width * 0.5,
      btn.y - btn.height * 0.25,
      btn.width,
      btn.height * 0.65,
      4,
    );
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = THEME.ink;
    ctx.font = `800 10px ${THEME.fontMono}`;
    ctx.textAlign = 'center';
    ctx.fillText(btn.pressed ? 'PRESSED!' : 'PUSH ME', btn.x, btn.y - btn.height - 10);
    ctx.restore();
  }

  // 8. Course 8 Overhead Pipe Dispenser & Bouncy Painted Wooden Spheres
  if (sim.ballsTotal > 0) {
    ctx.save();
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 2.6;
    // Vertical pipe shaft
    ctx.fillStyle = THEME.teal;
    ctx.fillRect(sim.dispenserX - 20, sim.dispenserY - 120, 40, 120);
    ctx.strokeRect(sim.dispenserX - 20, sim.dispenserY - 120, 40, 120);
    // Flared yellow nozzle collar
    ctx.fillStyle = THEME.yellow;
    traceRoundedRect(ctx, sim.dispenserX - 28, sim.dispenserY - 8, 56, 18, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = THEME.ink;
    ctx.font = `800 10px ${THEME.fontMono}`;
    ctx.textAlign = 'center';
    ctx.fillText(
      `PARCELS ${sim.ballsSpawned}/${sim.ballsTotal}`,
      sim.dispenserX,
      sim.dispenserY - 26,
    );
    ctx.restore();

    for (const ball of sim.balls) {
      ctx.save();
      ctx.translate(ball.x, ball.y);
      ctx.rotate(ball.angle);
      ctx.fillStyle = ball.color;
      ctx.strokeStyle = THEME.ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(2, ball.radius), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Cream craft stripe so rolling rotation is clearly visible!
      ctx.fillStyle = THEME.warmCream;
      ctx.beginPath();
      ctx.arc(ball.radius * 0.36, 0, Math.max(1.5, ball.radius * 0.28), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  // 9. Multi-Body Articulated Vehicle (Body 0 + Any Hinged Sub-Bodies!)
  const partOrder: Record<PartType, number> = {
    beam: 1,
    bc_block: 1,
    elastic_strut: 1,
    ballast: 2,
    cargo_tray: 2,
    hopper: 2,
    bc_steed: 2,
    cockpit: 3,
    bc_guard: 3,
    motor: 4,
    bc_engine: 4,
    heavy_ram: 4,
    bc_hook: 4,
    spike: 5,
    hover_fan: 5,
    launcher: 5,
    bc_hinge: 5,
    booster: 6,
    bc_booster: 6,
    wheel: 7,
    bc_wheel: 7,
  };
  const renderSz = MAJOR_CELL_PX * world.cameraZoom;

  for (const body of sim.bodies) {
    const wheelLookup = new Map(body.wheels.map((w) => [w.partId, w]));
    const sorted = [...body.parts].sort(
      (a, b) => (partOrder[a.type] ?? 1) - (partOrder[b.type] ?? 1),
    );

    ctx.save();
    ctx.translate(body.x, body.y);
    ctx.rotate(body.angle);

    for (const part of sorted) {
      if (body.detachedPartIds.has(part.id)) continue;
      ctx.save();
      ctx.translate(part.localX, part.localY);
      const ws = wheelLookup.get(part.id);
      drawPartVisual(ctx, assets, part.type, {
        variant: part.variant,
        rotationDeg: part.rotation,
        wheelSpin: ws?.spinAngle ?? 0,
        wheelSuspensionOffset: ws?.suspensionOffset ?? 0,
        showWheelStrut: true,
        boosting: world.vehicle.boosting,
        driveInput: world.vehicle.driveInput,
        timeSec,
        reducedMotion,
        renderSize: renderSz,
      });

      if (part.type === 'bc_booster' && world.vehicle.boosting) {
        drawBoosterFlame(ctx, 'rocket', part.rotation, timeSec, reducedMotion, renderSz);
      }
      ctx.restore();
    }

    if (showCoM && body.index === 0) {
      ctx.strokeStyle = THEME.ink;
      ctx.fillStyle = THEME.yellow;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  // Highlight active Pivot Hinge pins cleanly on top
  for (const h of sim.hinges) {
    const bA = sim.bodies[h.bodyA];
    if (!bA) continue;
    const p = localToWorld(bA, h.localAx, h.localAy);
    ctx.save();
    ctx.fillStyle = THEME.yellow;
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // 10. Particles & Tumbling Debris
  for (const p of world.particles) {
    const a = Math.max(0, p.ttl / p.maxTtl);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, Math.max(0.5, p.size * a), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  for (const d of world.debris) {
    const a = Math.min(1, d.ttl / 0.5);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(d.x, d.y);
    ctx.rotate(d.angle);
    ctx.fillStyle = d.color;
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 2;
    ctx.fillRect(-d.size * 0.5, -d.size * 0.35, d.size, d.size * 0.7);
    ctx.strokeRect(-d.size * 0.5, -d.size * 0.35, d.size, d.size * 0.7);
    ctx.restore();
  }
}

/**
 * Shared Fit-All Map Preview for Builder Challenges rendered directly from the
 * EXACT same parsed terrain polygons, water zones, moving platform travel paths,
 * contact goals, slingshot, automaton, button, dispenser, and start/end markers!
 */
function renderBuilderCourseSchematicMap(
  ctx: CanvasRenderingContext2D,
  level: LevelDefinition,
  canvasW: number,
  canvasH: number,
) {
  ctx.fillStyle = '#F7F9FC';
  ctx.fillRect(0, 0, canvasW, canvasH);
  ctx.save();
  ctx.strokeStyle = 'rgba(29, 61, 92, 0.06)';
  ctx.lineWidth = 1;
  for (let x = 28; x < canvasW; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, canvasH);
    ctx.stroke();
  }
  for (let y = 28; y < canvasH; y += 28) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(canvasW, y);
    ctx.stroke();
  }
  ctx.restore();
  const spec = level.builderData;
  if (!spec) return;

  const S = BUILDER_SCALE;
  const parsed = parseBuilderTerrain(spec);
  const {minX, maxX, minY, maxY} = parsed.bounds;

  const pad = 26;
  const plotW = Math.max(100, canvasW - pad * 2);
  const plotH = Math.max(70, canvasH - pad * 2 - 14);

  const spanX = Math.max(200, maxX - minX);
  const spanY = Math.max(160, maxY - minY);
  const scale = Math.min(plotW / spanX, plotH / spanY);
  const offX = pad + (plotW - spanX * scale) * 0.5 - minX * scale;
  const offY = pad + 10 + (plotH - spanY * scale) * 0.5 - minY * scale;

  const tx = (wx: number) => wx * scale + offX;
  const ty = (wy: number) => wy * scale + offY;

  // Water zones
  for (const wz of parsed.waterZones) {
    ctx.save();
    ctx.fillStyle = 'rgba(28, 138, 138, 0.35)';
    ctx.strokeStyle = THEME.teal;
    ctx.lineWidth = 1.6;
    ctx.fillRect(tx(wz.x), ty(wz.y), wz.width * scale, wz.height * scale);
    ctx.strokeRect(tx(wz.x), ty(wz.y), wz.width * scale, wz.height * scale);
    ctx.restore();
  }

  // Solid terrain polygons & moving platform travel ranges
  for (const solid of parsed.solids) {
    if (solid.outline.length < 3) continue;

    if (solid.moves && solid.yTravel !== 0) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(tx(solid.outline[0][0]), ty(solid.outline[0][1] + solid.yTravel));
      for (let i = 1; i < solid.outline.length; i++) {
        ctx.lineTo(tx(solid.outline[i][0]), ty(solid.outline[i][1] + solid.yTravel));
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(28, 138, 138, 0.2)';
      ctx.fill();
      ctx.strokeStyle = THEME.teal;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(tx(solid.outline[0][0]), ty(solid.outline[0][1]));
    for (let i = 1; i < solid.outline.length; i++) {
      ctx.lineTo(tx(solid.outline[i][0]), ty(solid.outline[i][1]));
    }
    ctx.closePath();
    ctx.fillStyle = solid.color;
    ctx.fill();
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();
  }

  // Contact blocks (win catcher, lose abyss)
  for (const cb of spec.contactBlocks) {
    ctx.save();
    ctx.fillStyle =
      cb.kind === 'win' ? 'rgba(46, 158, 118, 0.28)' : 'rgba(232, 93, 74, 0.22)';
    ctx.strokeStyle = cb.kind === 'win' ? THEME.sageZone : THEME.coral;
    ctx.lineWidth = 1.5;
    ctx.fillRect(tx(cb.x * S), ty(cb.y * S), cb.width * S * scale, cb.height * S * scale);
    ctx.strokeRect(tx(cb.x * S), ty(cb.y * S), cb.width * S * scale, cb.height * S * scale);
    ctx.restore();
  }

  // Course specials markers
  if (spec.slingshot) {
    const sx = tx(spec.slingshot.anchorX * S);
    const sy = ty(spec.slingshot.anchorY * S);
    ctx.save();
    ctx.fillStyle = THEME.coral;
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(sx, sy, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = THEME.ink;
    ctx.font = `800 9px ${THEME.fontMono}`;
    ctx.textAlign = 'center';
    ctx.fillText('SLINGSHOT', sx, sy - 10);
    ctx.restore();
  }

  if (spec.automaton) {
    const ax = tx(spec.automaton.x * S);
    const ay = ty((spec.automaton.groundY - 120) * S);
    ctx.save();
    ctx.fillStyle = THEME.coral;
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(ax, ay, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = THEME.ink;
    ctx.font = `800 9px ${THEME.fontMono}`;
    ctx.textAlign = 'center';
    ctx.fillText('AUTOMATON', ax, ay - 11);
    ctx.restore();
  }

  if (spec.button) {
    const bx = tx(spec.button.x * S);
    const by = ty(spec.button.y * S);
    ctx.save();
    ctx.fillStyle = THEME.coral;
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 1.6;
    ctx.fillRect(bx - 6, by - 5, 12, 8);
    ctx.strokeRect(bx - 6, by - 5, 12, 8);
    ctx.fillStyle = THEME.coralDark;
    ctx.font = `800 9px ${THEME.fontMono}`;
    ctx.textAlign = 'center';
    ctx.fillText('BUTTON', bx, by - 11);
    ctx.restore();
  }

  if (spec.dispenser) {
    const dx = tx(spec.dispenser.x * S);
    const dy = ty(spec.dispenser.y * S);
    ctx.save();
    ctx.fillStyle = THEME.teal;
    ctx.strokeStyle = THEME.ink;
    ctx.lineWidth = 1.6;
    ctx.fillRect(dx - 5, dy - 12, 10, 12);
    ctx.strokeRect(dx - 5, dy - 12, 10, 12);
    ctx.fillStyle = THEME.ink;
    ctx.font = `800 9px ${THEME.fontMono}`;
    ctx.textAlign = 'center';
    ctx.fillText('PIPE', dx, dy - 16);
    ctx.restore();
  }

  // Start Marker
  const stX = tx(spec.playerStart.x * S);
  const stY = ty(-spec.playerStart.y * S);
  ctx.save();
  ctx.fillStyle = THEME.teal;
  ctx.strokeStyle = THEME.ink;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(stX, stY, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = THEME.tealDark;
  ctx.font = `800 10px ${THEME.fontDisplay}`;
  ctx.textAlign = 'center';
  ctx.fillText('START', stX, Math.max(14, stY - 10));
  ctx.restore();

  // Finish Marker
  if (spec.end.active) {
    const ex = tx(spec.end.x * S);
    const ey = ty(spec.end.y * S);
    ctx.save();
    ctx.fillStyle = THEME.workshopGreen;
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(ex, ey - 8, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#1C6B43';
    ctx.font = `800 10px ${THEME.fontDisplay}`;
    ctx.textAlign = 'center';
    ctx.fillText(spec.end.goesLeft ? '← FINISH' : 'FINISH →', ex, Math.max(14, ey - 20));
    ctx.restore();
  }
}

// ============================================================================
// LIVE ORIGINAL CONTRAPTION SHOWCASE RENDERER (FOR LANDING PAGE #parts-showcase)
// ============================================================================

export type ShowcasePresetId = 'cruiser' | 'jumper' | 'rammer';

export function renderShowcaseContraption(
  ctx: CanvasRenderingContext2D,
  assets: Record<string, HTMLImageElement | null>,
  preset: ShowcasePresetId,
  canvasW: number,
  canvasH: number,
  timeSec: number,
  reducedMotion = false,
): void {
  const unit = MAJOR_CELL_PX;

  // Clean bright ice-white drafting stage
  ctx.fillStyle = '#F7F9FC';
  ctx.fillRect(0, 0, canvasW, canvasH);

  // Subtle technical grid
  ctx.save();
  ctx.strokeStyle = 'rgba(29, 61, 92, 0.065)';
  ctx.lineWidth = 1;
  const step = 18;
  ctx.beginPath();
  for (let x = step; x < canvasW; x += step) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, canvasH);
  }
  for (let y = step; y < canvasH; y += step) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(canvasW, y + 0.5);
  }
  ctx.stroke();

  // Clean ground horizon bar
  const groundY = Math.round(canvasH * 0.78);
  ctx.strokeStyle = 'rgba(29, 61, 92, 0.24)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(16, groundY);
  ctx.lineTo(canvasW - 16, groundY);
  ctx.stroke();
  ctx.restore();

  type DemoPart = {
    type: PartType;
    variant?: PartVariant;
    rotation: RotationDeg;
    lx: number;
    ly: number;
    fw?: number;
    fh?: number;
  };

  let parts: DemoPart[] = [];
  let spanUnits = 4.2;
  let pulseBoost = false;

  if (preset === 'cruiser') {
    spanUnits = 4.4;
    parts = [
      {type: 'beam', variant: 'plain', rotation: 0, lx: -unit, ly: 0, fw: 4, fh: 4},
      {type: 'beam', variant: 'blue_sq_badge', rotation: 0, lx: 0, ly: 0, fw: 4, fh: 4},
      {type: 'beam', variant: 'plain', rotation: 0, lx: unit, ly: 0, fw: 4, fh: 4},
      {type: 'motor', rotation: 0, lx: -unit, ly: -unit},
      {type: 'cockpit', rotation: 0, lx: 0, ly: -unit},
      {type: 'wheel', variant: 'rubber', rotation: 0, lx: -unit, ly: unit},
      {type: 'wheel', variant: 'rubber', rotation: 0, lx: unit, ly: unit},
    ];
  } else if (preset === 'jumper') {
    spanUnits = 5.0;
    pulseBoost = !reducedMotion && Math.sin(timeSec * 2.1) > -0.15;
    parts = [
      {type: 'booster', variant: 'twin', rotation: 0, lx: -unit * 1.95, ly: 0},
      {type: 'beam', variant: 'striped', rotation: 0, lx: -unit, ly: 0, fw: 4, fh: 4},
      {type: 'beam', variant: 'plain', rotation: 0, lx: 0, ly: 0, fw: 4, fh: 4},
      {type: 'beam', variant: 'coral_tri_badge', rotation: 0, lx: unit, ly: 0, fw: 4, fh: 4},
      {type: 'cockpit', rotation: 0, lx: 0, ly: -unit},
      {type: 'wheel', variant: 'roller', rotation: 0, lx: -unit, ly: unit},
      {type: 'wheel', variant: 'coral_rim_disc', rotation: 0, lx: unit, ly: unit},
    ];
  } else {
    spanUnits = 5.0;
    parts = [
      {type: 'beam', variant: 'heavy_chassis', rotation: 0, lx: -unit, ly: 0, fw: 4, fh: 4},
      {type: 'beam', variant: 'heavy_chassis', rotation: 0, lx: 0, ly: 0, fw: 4, fh: 4},
      {type: 'beam', variant: 'heavy_chassis', rotation: 0, lx: unit, ly: 0, fw: 4, fh: 4},
      {type: 'cockpit', rotation: 0, lx: 0, ly: -unit},
      {type: 'spike', rotation: 0, lx: unit, ly: -unit},
      {type: 'heavy_ram', rotation: 0, lx: unit * 1.95, ly: 0},
      {type: 'wheel', variant: 'offroad', rotation: 0, lx: -unit, ly: unit},
      {type: 'wheel', variant: 'offroad', rotation: 0, lx: unit, ly: unit},
    ];
  }

  const scale = Math.min(
    (canvasW - 44) / (spanUnits * unit),
    (canvasH - 42) / ((preset === 'rammer' ? 3.45 : 3.15) * unit),
    0.84,
  );
  const bobY = reducedMotion
    ? 0
    : Math.sin(timeSec * (preset === 'jumper' ? 3.2 : 2.2) + (preset === 'rammer' ? 1.4 : 0)) * 2.4;
  const cx = canvasW * 0.52;
  const cy = groundY - unit * (preset === 'rammer' ? 1.8 : 1.54) * scale + bobY;
  const wheelSpin = reducedMotion ? 0 : timeSec * (preset === 'jumper' ? 4.4 : 2.6);

  // Soft ground shadow
  ctx.save();
  ctx.fillStyle = 'rgba(27, 36, 48, 0.10)';
  ctx.beginPath();
  ctx.ellipse(cx, groundY + 1, Math.max(24, spanUnits * unit * scale * 0.36), 5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  if (pulseBoost) {
    ctx.save();
    ctx.translate(-unit * 1.95, 0);
    drawBoosterFlame(ctx, 'twin', 0, timeSec, reducedMotion, unit * scale);
    ctx.restore();
  }

  for (const part of parts) {
    ctx.save();
    ctx.translate(part.lx, part.ly);
    drawPartVisual(ctx, assets, part.type, {
      variant: part.variant,
      rotationDeg: part.rotation,
      footprintW: part.fw,
      footprintH: part.fh,
      wheelSpin,
      wheelSuspensionOffset: WHEEL_REST_OFFSET,
      boosting: pulseBoost,
      timeSec,
      reducedMotion,
      renderSize: unit * scale,
      eyeState:
        part.type === 'cockpit'
          ? {
              boosting: pulseBoost,
              airborne: false,
              wobble: 0,
              blinking: Math.sin(timeSec * 0.9) > 0.96,
              celebrate: false,
              driveDir: 0.65,
              reducedMotion,
            }
          : undefined,
    });
    ctx.restore();
  }

  ctx.restore();
}
