import {getConfig, THEME} from './constants';
import {
  BlueprintPart,
  BuilderHingeJoint,
  BuilderParsedSolid,
  BuilderQuad,
  BuilderSimBall,
  BuilderSimState,
  BuilderSubBody,
  LevelDefinition,
  PhysicsWorldState,
  SimPart,
  SimWheelState,
} from './gameTypes';
import {
  BUILDER_FINE_CELL_PX,
  BUILDER_GRAVITY,
  BUILDER_SCALE,
  getBcBlockSpec,
  getBcEngineSpec,
  getBcEngineTargetOmega,
  getBcOtherSpec,
  getBcWheelDiameterCells,
  getBcWheelRadiusWorld,
  getBcWheelSpec,
  getPartOccupancyMask,
  parseBuilderTerrain,
} from './builderChallengesData';
import {approach, shapeAxis, TouchState} from './TouchControls';
import {clamp, gameAudio} from './utils/helper';

export interface BuilderStepInput {
  keyLeft: boolean;
  keyRight: boolean;
  keyUp: boolean;
  keySpace: boolean;
  keySpaceJustPressed: boolean;
  touch: TouchState;
  assistOn: boolean;
  reducedMotion: boolean;
}

const MAX_PARTICLES = 130;
const MAX_DEBRIS = 64;
const BALL_COLORS = ['#E85D4A', '#F2B705', '#1C8A8A', '#4E82B8', '#3E966C'];

function localToWorld(
  b: {x: number; y: number; angle: number},
  lx: number,
  ly: number,
): {x: number; y: number} {
  const c = Math.cos(b.angle);
  const s = Math.sin(b.angle);
  return {
    x: b.x + lx * c - ly * s,
    y: b.y + lx * s + ly * c,
  };
}

function getBuilderPartDim(p: BlueprintPart): {w: number; h: number} {
  if (p.type === 'bc_wheel') {
    const d = getBcWheelDiameterCells(p.variant);
    return {w: d, h: d};
  }
  const mask = getPartOccupancyMask(p.type, p.variant, p.rotation);
  return {w: mask.w, h: mask.h};
}

function getBuilderPartMass(p: BlueprintPart): number {
  if (p.type === 'bc_block') return getBcBlockSpec(p.variant).mass;
  if (p.type === 'bc_wheel') return getBcWheelSpec(p.variant).mass;
  if (p.type === 'bc_engine') return getBcEngineSpec(p.variant).mass;
  const o = getBcOtherSpec(p.type);
  return o ? o.mass : 1.2;
}

/**
 * Checks whether two Builder Challenges parts are connected via exact occupied mask cells
 * (orthogonal edge contact for non-wheels; circular disc overlap/touch for wheels onto non-wheels).
 */
export function areBuilderPartsConnected(
  a: BlueprintPart,
  b: BlueprintPart,
): boolean {
  if (a.type === 'bc_wheel' && b.type === 'bc_wheel') return false;

  if (a.type === 'bc_wheel' || b.type === 'bc_wheel') {
    const wheel = a.type === 'bc_wheel' ? a : b;
    const other = a.type === 'bc_wheel' ? b : a;
    const diam = getBcWheelDiameterCells(wheel.variant);
    const wcx = wheel.col + diam * 0.5;
    const wcy = wheel.row + diam * 0.5;
    const wr = diam * 0.5;
    const mask = getPartOccupancyMask(other.type, other.variant, other.rotation);

    for (let r = 0; r < mask.h; r++) {
      for (let c = 0; c < mask.w; c++) {
        if (!mask.cells[r][c]) continue;
        const cellX0 = other.col + c;
        const cellY0 = other.row + r;
        const qx = clamp(wcx, cellX0, cellX0 + 1);
        const qy = clamp(wcy, cellY0, cellY0 + 1);
        if (Math.hypot(wcx - qx, wcy - qy) <= wr + 0.32) {
          return true;
        }
      }
    }
    return false;
  }

  const ma = getPartOccupancyMask(a.type, a.variant, a.rotation);
  const mb = getPartOccupancyMask(b.type, b.variant, b.rotation);

  for (let ra = 0; ra < ma.h; ra++) {
    for (let ca = 0; ca < ma.w; ca++) {
      if (!ma.cells[ra][ca]) continue;
      const ax = a.col + ca;
      const ay = a.row + ra;
      for (let rb = 0; rb < mb.h; rb++) {
        for (let cb = 0; cb < mb.w; cb++) {
          if (!mb.cells[rb][cb]) continue;
          const bx = b.col + cb;
          const by = b.row + rb;
          if (Math.abs(ax - bx) + Math.abs(ay - by) === 1) {
            return true;
          }
        }
      }
    }
  }
  return false;
}

/**
 * Checks whether two Builder Challenges non-wheel parts overlap on any occupied ('1') mask cell.
 */
export function doBuilderMaskedPartsOverlap(
  a: Pick<BlueprintPart, 'type' | 'variant' | 'col' | 'row' | 'rotation'>,
  b: Pick<BlueprintPart, 'type' | 'variant' | 'col' | 'row' | 'rotation'>,
): boolean {
  if (a.type === 'bc_wheel' || b.type === 'bc_wheel') return false;
  const ma = getPartOccupancyMask(a.type, a.variant, a.rotation);
  const mb = getPartOccupancyMask(b.type, b.variant, b.rotation);

  // Fast bounding-box reject
  if (
    a.col + ma.w <= b.col ||
    b.col + mb.w <= a.col ||
    a.row + ma.h <= b.row ||
    b.row + mb.h <= a.row
  ) {
    return false;
  }

  for (let ra = 0; ra < ma.h; ra++) {
    for (let ca = 0; ca < ma.w; ca++) {
      if (!ma.cells[ra][ca]) continue;
      const gx = a.col + ca;
      const gy = a.row + ra;
      const cb = gx - b.col;
      const rb = gy - b.row;
      if (
        Number.isInteger(cb) &&
        Number.isInteger(rb) &&
        cb >= 0 &&
        cb < mb.w &&
        rb >= 0 &&
        rb < mb.h &&
        mb.cells[rb][cb]
      ) {
        return true;
      }
    }
  }
  return false;
}

function buildSubBody(
  index: number,
  parts: BlueprintPart[],
  originGridX: number,
  originGridY: number,
  spawnWorldX: number,
  spawnWorldY: number,
): BuilderSubBody {
  const cellPx = BUILDER_FINE_CELL_PX;
  let totalMass = 0;
  let sumX = 0;
  let sumY = 0;

  const temp = parts.map((p) => {
    const dim = getBuilderPartDim(p);
    const m = getBuilderPartMass(p);
    const gx = (p.col + dim.w * 0.5) * cellPx;
    const gy = (p.row + dim.h * 0.5) * cellPx;
    totalMass += m;
    sumX += gx * m;
    sumY += gy * m;
    return {p, dim, m, gx, gy};
  });

  totalMass = Math.max(0.8, totalMass);
  const comX = sumX / totalMass;
  const comY = sumY / totalMass;

  let inertia = 0;
  const simParts: SimPart[] = [];
  const wheels: SimWheelState[] = [];

  for (const item of temp) {
    const lx = item.gx - comX;
    const ly = item.gy - comY;
    const wPx = item.dim.w * cellPx;
    const hPx = item.dim.h * cellPx;
    const distSq = lx * lx + ly * ly;
    inertia += item.m * (distSq + (wPx * wPx + hPx * hPx) / 9.5);

    simParts.push({
      ...item.p,
      w: item.dim.w,
      h: item.dim.h,
      halfW: wPx * 0.5,
      halfH: hPx * 0.5,
      localX: lx,
      localY: ly,
      mass: item.m,
    });

    if (item.p.type === 'bc_wheel') {
      const r = getBcWheelRadiusWorld(item.p.variant);
      const maxTravel = 8 * BUILDER_SCALE; // ±0.2m equivalent (±3.5px)
      wheels.push({
        partId: item.p.id,
        localX: lx,
        localY: ly,
        radius: r,
        restOffset: 0,
        maxDroop: maxTravel,
        maxCompress: -maxTravel,
        axleMounted: true,
        torqueMult: 1.0,
        elasticBoost: 0,
        compression: 0.5,
        suspensionOffset: 0,
        suspensionVel: 0,
        spinAngle: 0,
        spinVel: 0,
        grounded: false,
        wasGrounded: false,
        contactX: 0,
        contactY: 0,
      });
    }
  }

  inertia = Math.max(inertia, totalMass * 320);

  return {
    index,
    x: spawnWorldX + (comX - originGridX),
    y: spawnWorldY + (comY - originGridY),
    vx: 0,
    vy: 0,
    angle: 0,
    omega: 0,
    mass: totalMass,
    inertia,
    parts: simParts,
    wheels,
    detachedPartIds: new Set<string>(),
  };
}

/**
 * Exact Circle vs Convex Quad collision (only testing external edges so curved ramps
 * have zero internal seam snags!). Returns outward normal pointing FROM quad TO circle.
 */
function collideCircleWithQuad(
  cx: number,
  cy: number,
  radius: number,
  quad: BuilderQuad,
  offsetY: number,
): {nx: number; ny: number; pen: number; contactX: number; contactY: number} | null {
  if (
    cx + radius < quad.minX ||
    cx - radius > quad.maxX ||
    cy + radius < quad.minY + offsetY ||
    cy - radius > quad.maxY + offsetY
  ) {
    return null;
  }

  const v = quad.verts;
  // Check signed distances to all 4 edges (vertices are clockwise in y-down screen coords,
  // so outward normal of edge a->b is (dy, -dx) / len!)
  let inside = true;
  let bestInsideEdgeDist = -Infinity;
  let bestInsideNx = 0;
  let bestInsideNy = -1;
  let bestInsideQx = cx;
  let bestInsideQy = cy;

  let minDistSq = Infinity;
  let bestOutNx = 0;
  let bestOutNy = -1;
  let bestOutQx = cx;
  let bestOutQy = cy;

  for (let i = 0; i < 4; i++) {
    const a = v[i];
    const b = v[(i + 1) & 3];
    const ax = a[0];
    const ay = a[1] + offsetY;
    const bx = b[0];
    const by = b[1] + offsetY;
    const ex = bx - ax;
    const ey = by - ay;
    const lenSq = ex * ex + ey * ey;
    if (lenSq < 1e-6) continue;
    const len = Math.sqrt(lenSq);
    const nx = ey / len;
    const ny = -ex / len;

    const signedDist = (cx - ax) * nx + (cy - ay) * ny;
    if (signedDist > 0) {
      inside = false;
    }

    // Only consider external edges for contact resolution (prevents ghost bumps on curved strips!)
    if (!quad.externalEdges[i]) continue;

    const t = clamp(((cx - ax) * ex + (cy - ay) * ey) / lenSq, 0, 1);
    const qx = ax + ex * t;
    const qy = ay + ey * t;
    const dx = cx - qx;
    const dy = cy - qy;
    const dSq = dx * dx + dy * dy;

    if (signedDist <= 0 && signedDist > bestInsideEdgeDist) {
      bestInsideEdgeDist = signedDist;
      bestInsideNx = nx;
      bestInsideNy = ny;
      bestInsideQx = qx;
      bestInsideQy = qy;
    }

    if (dSq < minDistSq) {
      minDistSq = dSq;
      const d = Math.sqrt(dSq);
      if (d > 1e-5) {
        bestOutNx = dx / d;
        bestOutNy = dy / d;
      } else {
        bestOutNx = nx;
        bestOutNy = ny;
      }
      bestOutQx = qx;
      bestOutQy = qy;
    }
  }

  if (inside) {
    const pen = radius - bestInsideEdgeDist;
    if (pen > 0 && pen < 140) {
      return {
        nx: bestInsideNx,
        ny: bestInsideNy,
        pen,
        contactX: bestInsideQx,
        contactY: bestInsideQy,
      };
    }
    return null;
  }

  if (minDistSq < radius * radius) {
    const d = Math.sqrt(minDistSq);
    const pen = radius - d;
    if (pen > 0) {
      return {
        nx: bestOutNx,
        ny: bestOutNy,
        pen,
        contactX: bestOutQx,
        contactY: bestOutQy,
      };
    }
  }

  return null;
}

/**
 * Helper to find the road top directly underneath spawnX so spawn never clips inside terrain.
 */
function findHighestSurfaceBelow(
  solids: BuilderParsedSolid[],
  x: number,
  minY: number,
): number | null {
  let bestY: number | null = null;
  for (const solid of solids) {
    for (const q of solid.quads) {
      if (x < q.minX - 4 || x > q.maxX + 4) continue;
      // Top edge is verts[0] -> verts[1]
      const a = q.verts[0];
      const b = q.verts[1];
      const loX = Math.min(a[0], b[0]);
      const hiX = Math.max(a[0], b[0]);
      if (x >= loX && x <= hiX && Math.abs(b[0] - a[0]) > 1) {
        const t = (x - a[0]) / (b[0] - a[0]);
        const y = a[1] + (b[1] - a[1]) * t + solid.offsetY;
        if (y >= minY - 40 && (bestY === null || y < bestY)) {
          bestY = y;
        }
      }
    }
  }
  return bestY;
}

/**
 * Builds the complete Builder Challenges physics simulation state, including
 * articulated Pivot Hinge multi-body splitting!
 */
export function createBuilderSimState(
  level: LevelDefinition,
  blueprint: BlueprintPart[],
): BuilderSimState {
  const spec = level.builderData!;
  const S = BUILDER_SCALE;
  const cellPx = BUILDER_FINE_CELL_PX;
  const parsed = parseBuilderTerrain(spec);

  // Separate hinge parts from structural parts so hinges split the vehicle into real articulated bodies!
  const hingeParts = blueprint.filter((p) => p.type === 'bc_hinge');
  const otherParts = blueprint.filter((p) => p.type !== 'bc_hinge');

  // Connected components among non-hinge parts
  const compIds = new Map<string, number>();
  const components: BlueprintPart[][] = [];

  for (const p of otherParts) {
    if (compIds.has(p.id)) continue;
    const compIdx = components.length;
    const comp: BlueprintPart[] = [];
    const queue: BlueprintPart[] = [p];
    compIds.set(p.id, compIdx);

    while (queue.length > 0) {
      const curr = queue.shift()!;
      comp.push(curr);
      for (const cand of otherParts) {
        if (compIds.has(cand.id)) continue;
        if (areBuilderPartsConnected(curr, cand)) {
          compIds.set(cand.id, compIdx);
          queue.push(cand);
        }
      }
    }
    components.push(comp);
  }

  // Fallback if blueprint consists ONLY of hinges (rare edge case)
  if (components.length === 0 && hingeParts.length > 0) {
    components.push([...hingeParts]);
  }

  // Choose primary body (Body 0) = component with most wheels + engines + mass
  let primaryIdx = 0;
  let bestScore = -1;
  for (let i = 0; i < components.length; i++) {
    const score = components[i].reduce((acc, p) => {
      if (p.type === 'bc_wheel') return acc + 25;
      if (p.type === 'bc_engine') return acc + 30;
      return acc + getBuilderPartMass(p);
    }, 0);
    if (score > bestScore) {
      bestScore = score;
      primaryIdx = i;
    }
  }
  if (primaryIdx !== 0) {
    const tmp = components[0];
    components[0] = components[primaryIdx];
    components[primaryIdx] = tmp;
    compIds.clear();
    components.forEach((comp, idx) => {
      comp.forEach((p) => compIds.set(p.id, idx));
    });
  }

  // Assign each hinge to its primary touching component & record joints between distinct components
  const rawJoints: {
    id: string;
    bodyA: number;
    bodyB: number;
    gx: number;
    gy: number;
  }[] = [];

  for (const h of hingeParts) {
    const touchedComps = new Set<number>();
    for (const op of otherParts) {
      if (areBuilderPartsConnected(h, op)) {
        const cid = compIds.get(op.id);
        if (cid !== undefined) touchedComps.add(cid);
      }
    }
    const list = Array.from(touchedComps).sort((a, b) => a - b);
    const hostIdx = list.length > 0 ? list[0] : 0;
    components[hostIdx].push(h);

    if (list.length >= 2) {
      const dim = getBuilderPartDim(h);
      const gx = (h.col + dim.w * 0.5) * cellPx;
      const gy = (h.row + dim.h * 0.5) * cellPx;
      for (let k = 1; k < list.length; k++) {
        rawJoints.push({
          id: `joint_${h.id}_${list[0]}_${list[k]}`,
          bodyA: list[0],
          bodyB: list[k],
          gx,
          gy,
        });
      }
    }
  }

  // Compute overall bounding box & CoM of primary body in grid space to anchor exact spawn
  let minGridY = Infinity;
  let maxGridY = -Infinity;
  let pSumX = 0;
  let pSumY = 0;
  let pMass = 0;
  for (const p of blueprint) {
    const dim = getBuilderPartDim(p);
    const gx = (p.col + dim.w * 0.5) * cellPx;
    const gy = (p.row + dim.h * 0.5) * cellPx;
    const bottomY =
      p.type === 'bc_wheel'
        ? gy + getBcWheelRadiusWorld(p.variant)
        : (p.row + dim.h) * cellPx;
    const topY =
      p.type === 'bc_wheel'
        ? gy - getBcWheelRadiusWorld(p.variant)
        : p.row * cellPx;
    if (topY < minGridY) minGridY = topY;
    if (bottomY > maxGridY) maxGridY = bottomY;
    const m = getBuilderPartMass(p);
    pSumX += gx * m;
    pSumY += gy * m;
    pMass += m;
  }
  const originGridX = pMass > 0 ? pSumX / pMass : 14 * cellPx;
  const originGridY = pMass > 0 ? pSumY / pMass : 10 * cellPx;

  // Authoritative Y-conversion: screenY = -playerStart.y * BUILDER_SCALE
  const spawnWorldX = spec.playerStart.x * S;
  let spawnWorldY = -spec.playerStart.y * S;

  // Ensure tall custom vehicles never spawn intersecting the road surface
  const surfaceY = findHighestSurfaceBelow(
    parsed.solids,
    spawnWorldX,
    spawnWorldY - 120,
  );
  if (surfaceY !== null) {
    const vehicleBottomOffset = maxGridY - originGridY;
    const maxAllowedCenterY = surfaceY - vehicleBottomOffset - 6;
    if (spawnWorldY > maxAllowedCenterY) {
      spawnWorldY = maxAllowedCenterY;
    }
  }

  // Build sub-bodies & compute exact local hinge anchors
  const bodies: BuilderSubBody[] = components.map((comp, idx) =>
    buildSubBody(idx, comp, originGridX, originGridY, spawnWorldX, spawnWorldY),
  );

  const hinges: BuilderHingeJoint[] = rawJoints.map((rj) => {
    const bA = bodies[rj.bodyA];
    const bB = bodies[rj.bodyB];
    const worldHingeX = spawnWorldX + (rj.gx - originGridX);
    const worldHingeY = spawnWorldY + (rj.gy - originGridY);
    return {
      id: rj.id,
      bodyA: rj.bodyA,
      bodyB: rj.bodyB,
      localAx: worldHingeX - bA.x,
      localAy: worldHingeY - bA.y,
      localBx: worldHingeX - bB.x,
      localBy: worldHingeY - bB.y,
    };
  });

  // Additive engine power across all intact bc_engine parts (+15 small, +30 big, 0 if none!)
  let enginePowerTotal = 0;
  for (const p of blueprint) {
    if (p.type === 'bc_engine') {
      enginePowerTotal += getBcEngineTargetOmega(p.variant);
    }
  }

  // Scale contactBlocks into world coordinates
  const contactBlocks = spec.contactBlocks.map((cb) => ({
    ...cb,
    x: cb.x * S,
    y: cb.y * S,
    width: cb.width * S,
    height: cb.height * S,
  }));

  const slingshot = spec.slingshot
    ? {
        anchorX: spec.slingshot.anchorX * S,
        anchorY: spec.slingshot.anchorY * S,
        baseY: spec.slingshot.baseY * S,
        maxPull: spec.slingshot.maxPull * S,
        launchPower: spec.slingshot.launchPower,
        pouchX: spec.slingshot.anchorX * S,
        pouchY: spec.slingshot.anchorY * S,
        state: 'cradled' as const,
        birdX: spec.slingshot.anchorX * S,
        birdY: spec.slingshot.anchorY * S,
        birdVx: 0,
        birdVy: 0,
        birdAngle: 0,
        birdRadius: 34 * S,
        stoppedTimer: 0,
        pullRatio: 0,
      }
    : null;

  const automaton = spec.automaton
    ? {
        x: spec.automaton.x * S,
        y: spec.automaton.groundY * S - 102 * S,
        vx: 0,
        groundY: spec.automaton.groundY * S,
        patrolSpeed: spec.automaton.patrolSpeed * S,
        wheelSpin: 0,
        bodyWidth: 165 * S,
        bodyHeight: 204 * S,
        headDetached: false,
        headX: spec.automaton.x * S,
        headY: (spec.automaton.groundY + spec.automaton.headOffsetY) * S,
        headVx: 0,
        headVy: 0,
        headAngle: 0,
        headOmega: 0,
        headRadius: spec.automaton.headRadius * S,
        winFloorY: spec.automaton.winFloorY * S,
        hitFlash: 0,
      }
    : null;

  const button = spec.button
    ? {
        x: spec.button.x * S,
        y: spec.button.y * S,
        width: spec.button.width * S,
        height: spec.button.height * S,
        pressed: false,
        pressAnim: 0,
      }
    : null;

  return {
    solids: parsed.solids,
    waterZones: parsed.waterZones,
    contactBlocks,
    bodies,
    hinges,
    slingshot,
    automaton,
    button,
    balls: [],
    dispenserTimer: spec.dispenser ? spec.dispenser.startDelayMs / 1000 : 0,
    ballsSpawned: 0,
    ballsTotal: spec.dispenser ? spec.dispenser.count : 0,
    dispenserX: spec.dispenser ? spec.dispenser.x * S : 0,
    dispenserY: spec.dispenser ? spec.dispenser.y * S : 0,
    dispenserIntervalSec: spec.dispenser ? spec.dispenser.intervalMs / 1000 : 2,
    dispenserRadius: spec.dispenser ? spec.dispenser.radius * S : 12,
    dispenserRestitution: spec.dispenser ? spec.dispenser.restitution : 0.4,
    enginePowerTotal,
    breakThreshold: spec.breakThreshold ?? 0,
    spawnGraceSec: 0.65,
    endX: spec.end.x * S,
    endY: spec.end.y * S,
    endActive: spec.end.active,
    endGoesLeft: Boolean(spec.end.goesLeft),
    endMinY: spec.end.minY !== undefined ? spec.end.minY * S : undefined,
  };
}

function pushParticle(world: PhysicsWorldState, p: PhysicsWorldState['particles'][number]) {
  if (world.particles.length >= MAX_PARTICLES) world.particles.shift();
  world.particles.push(p);
}

function pushDebris(world: PhysicsWorldState, d: PhysicsWorldState['debris'][number]) {
  if (world.debris.length >= MAX_DEBRIS) world.debris.shift();
  world.debris.push(d);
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
    const spd = 60 + Math.random() * 140;
    pushParticle(world, {
      x,
      y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 35,
      size: 4 + Math.random() * 4,
      color,
      ttl: 0.3 + Math.random() * 0.2,
      maxTtl: 0.5,
      kind: 'spark',
    });
  }
}

function spawnConfetti(
  world: PhysicsWorldState,
  x: number,
  y: number,
  reducedMotion: boolean,
) {
  const colors = [THEME.teal, THEME.coral, THEME.yellow, THEME.sageZone, THEME.cobalt];
  const n = reducedMotion ? 8 : 22;
  for (let i = 0; i < n; i++) {
    const ang = -Math.PI * 0.15 - Math.random() * Math.PI * 0.7;
    const spd = 120 + Math.random() * 200;
    pushDebris(world, {
      x: x + (Math.random() - 0.5) * 30,
      y: y + (Math.random() - 0.5) * 20,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 40,
      angle: Math.random() * Math.PI * 2,
      omega: (Math.random() - 0.5) * 10,
      size: 9 + Math.random() * 8,
      color: colors[i % colors.length],
      shape: i % 3 === 0 ? 'rect' : i % 3 === 1 ? 'tri' : 'hex',
      ttl: 1.6,
      maxTtl: 1.6,
    });
  }
}

function applyBodyImpulse(
  b: BuilderSubBody,
  rx: number,
  ry: number,
  jx: number,
  jy: number,
) {
  b.vx += jx / b.mass;
  b.vy += jy / b.mass;
  b.omega += (rx * jy - ry * jx) / b.inertia;
}

function pointInBox(
  px: number,
  py: number,
  r: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
): boolean {
  return px + r >= bx && px - r <= bx + bw && py + r >= by && py - r <= by + bh;
}

function updateBuilderMovingPlatforms(
  sim: BuilderSimState,
  elapsedSec: number,
  dtSub: number,
) {
  for (const solid of sim.solids) {
    if (!solid.moves || solid.yTravel === 0) continue;
    const prevOff = solid.offsetY;
    if (elapsedSec < solid.delaySec) {
      solid.offsetY = 0;
      solid.vy = 0;
      continue;
    }
    const u = (elapsedSec - solid.delaySec) / Math.max(0.25, solid.travelTimeSec);
    // Smooth ease-in-out oscillation: 0 -> yTravel in travelTimeSec, back to 0 in travelTimeSec
    const s = 0.5 - 0.5 * Math.cos(u * Math.PI);
    solid.offsetY = solid.yTravel * s;
    solid.vy = (solid.offsetY - prevOff) / Math.max(0.0001, dtSub);
  }
}

/**
 * Deterministic 4-substep multi-surface physics update for all 8 Builder Challenges courses.
 */
export function stepBuilderPhysicsWorld(
  world: PhysicsWorldState,
  dt: number,
  input: BuilderStepInput,
): void {
  const sim = world.builderSim;
  if (!sim) return;

  const {telemetry} = world;
  if (telemetry.failureReason || telemetry.succeeded) {
    // Decay particles & debris after win/lose
    updateBuilderVfx(world, sim, dt);
    return;
  }

  telemetry.elapsedSec += dt;
  if (sim.spawnGraceSec > 0) {
    sim.spawnGraceSec = Math.max(0, sim.spawnGraceSec - dt);
  }
  if (world.boosterSfxCooldown > 0) world.boosterSfxCooldown -= dt;
  if (world.bumpSfxCooldown > 0) world.bumpSfxCooldown -= dt;

  // Combine keyboard + touch inputs
  const keyDrive = (input.keyRight ? 1 : 0) - (input.keyLeft ? 1 : 0);
  const rawTargetDrive = input.touch.stickActive
    ? shapeAxis(
        input.touch.stickX,
        getConfig('touchDeadZone') as number,
        getConfig('touchSteerExpo') as number,
      )
    : keyDrive;
  const steerRate =
    Math.abs(rawTargetDrive) < 0.02
      ? (getConfig('steerReturnRate') as number)
      : (getConfig('steerRate') as number);
  world.vehicle.driveInput = approach(
    world.vehicle.driveInput,
    rawTargetDrive,
    steerRate,
    dt,
  );
  const driveInput = world.vehicle.driveInput;

  const hasSlingshot = sim.slingshot !== null;
  const wantsBoost =
    input.keyUp ||
    Boolean(input.touch.held.boost) ||
    (!hasSlingshot && input.keySpace);
  const hasBooster = sim.bodies.some((b) =>
    b.parts.some((p) => p.type === 'bc_booster' && !b.detachedPartIds.has(p.id)),
  );
  world.vehicle.boosting = wantsBoost && hasBooster;

  const wantsRelease =
    input.keySpaceJustPressed || (input.touch.taps.release ?? 0) > 0;
  if ((input.touch.taps.release ?? 0) > 0) input.touch.taps.release = 0;

  // Course 8 Pipe Dispenser: up to 20 bouncy painted wooden spheres
  if (sim.ballsTotal > 0 && sim.ballsSpawned < sim.ballsTotal) {
    sim.dispenserTimer -= dt;
    if (sim.dispenserTimer <= 0) {
      sim.dispenserTimer = sim.dispenserIntervalSec;
      const idx = sim.ballsSpawned;
      sim.ballsSpawned += 1;
      const ball: BuilderSimBall = {
        id: `ball_${idx}`,
        x: sim.dispenserX + (Math.random() - 0.5) * 8,
        y: sim.dispenserY + 14,
        vx: (Math.random() - 0.5) * 18,
        vy: 45,
        angle: 0,
        omega: (Math.random() - 0.5) * 3,
        radius: sim.dispenserRadius,
        color: BALL_COLORS[idx % BALL_COLORS.length],
        restitution: sim.dispenserRestitution,
        inCatcher: false,
      };
      sim.balls.push(ball);
      gameAudio.playCrispClick();
    }
  }

  // Course 4 Slingshot Release Trigger
  if (sim.slingshot && sim.slingshot.state === 'pulling' && wantsRelease) {
    const sl = sim.slingshot;
    const dx = sl.anchorX - sl.pouchX;
    const dy = sl.anchorY - sl.pouchY;
    const stretch = Math.hypot(dx, dy);
    if (stretch > 20 * BUILDER_SCALE) {
      sl.state = 'launched';
      // Launch right with clean upward arc over the 1500px pond!
      const speedScale = sl.launchPower * 1.18;
      sl.birdVx = Math.max(120 * BUILDER_SCALE, dx * speedScale);
      sl.birdVy = dy * speedScale - Math.abs(dx) * 0.46 - 90 * BUILDER_SCALE;
      sl.birdAngle = Math.atan2(sl.birdVy, sl.birdVx);
      sl.pouchX = sl.anchorX;
      sl.pouchY = sl.anchorY;
      sl.pullRatio = 0;
      gameAudio.playPowerupChime();
      spawnSparks(world, sl.anchorX, sl.anchorY, THEME.yellow, 12, input.reducedMotion);
    }
  }

  // ============================================================================
  // 4 FIXED SUBSTEPS PER 1/60s TICK (dtSub = 1/240s) FOR CRISP POLYGON & HINGE STABILITY
  // ============================================================================
  const SUBSTEPS = 4;
  const dtSub = dt / SUBSTEPS;
  const g = BUILDER_GRAVITY;
  const cellPx = BUILDER_FINE_CELL_PX;
  const cellRadius = cellPx * 0.48;

  // Recalculate live additive engine power from intact bc_engine parts
  let liveEnginePower = 0;
  for (const body of sim.bodies) {
    for (const part of body.parts) {
      if (part.type === 'bc_engine' && !body.detachedPartIds.has(part.id)) {
        liveEnginePower += getBcEngineTargetOmega(part.variant);
      }
    }
  }
  sim.enginePowerTotal = liveEnginePower;

  for (let sub = 0; sub < SUBSTEPS; sub++) {
    const subElapsed = telemetry.elapsedSec - dt + (sub + 1) * dtSub;
    updateBuilderMovingPlatforms(sim, subElapsed, dtSub);

    // 1. Forces & velocity integration for every sub-body
    for (const body of sim.bodies) {
      let fx = 0;
      let fy = body.mass * g;
      let torque = 0;

      // Very light air drag so gravity coasting (Course 2) preserves momentum faithfully
      const linDrag = sim.enginePowerTotal === 0 ? 0.028 : 0.085;
      fx += -body.vx * linDrag * body.mass;
      fy += -body.vy * 0.045 * body.mass;
      torque += -body.omega * 0.28 * body.inertia;

      // Rocket Boosters on this body
      if (world.vehicle.boosting) {
        for (const part of body.parts) {
          if (part.type !== 'bc_booster' || body.detachedPartIds.has(part.id)) {
            continue;
          }
          const worldAng = body.angle + (part.rotation * Math.PI) / 180;
          const dirX = Math.cos(worldAng);
          const dirY = Math.sin(worldAng);
          const thrustMag = 2450 * BUILDER_SCALE * (input.assistOn ? 1.12 : 1.0);
          const bfx = dirX * thrustMag;
          const bfy = dirY * thrustMag;
          fx += bfx;
          fy += bfy;

          const off = localToWorld(
            {x: 0, y: 0, angle: body.angle},
            part.localX,
            part.localY,
          );
          torque += (off.x * bfy - off.y * bfx) * 0.42;

          if (sub === 0 && (!input.reducedMotion || Math.random() < 0.4)) {
            const nozzle = localToWorld(
              body,
              part.localX - Math.cos((part.rotation * Math.PI) / 180) * 26,
              part.localY - Math.sin((part.rotation * Math.PI) / 180) * 26,
            );
            pushParticle(world, {
              x: nozzle.x + (Math.random() - 0.5) * 4,
              y: nozzle.y + (Math.random() - 0.5) * 4,
              vx: body.vx - dirX * 190 + (Math.random() - 0.5) * 30,
              vy: body.vy - dirY * 190 + (Math.random() - 0.5) * 30,
              size: 5 + Math.random() * 5,
              color: Math.random() < 0.55 ? THEME.yellow : THEME.coral,
              ttl: 0.2,
              maxTtl: 0.25,
              kind: 'flame',
            });
          }
        }
        if (sub === 0 && world.boosterSfxCooldown <= 0) {
          gameAudio.playArcadeLaser();
          world.boosterSfxCooldown = 0.24;
        }
      }

      // Course 4 Hooke's Law elastic tension opposing car while pulling slingshot
      if (sim.slingshot && sim.slingshot.state === 'pulling' && body.index === 0) {
        const sl = sim.slingshot;
        const dx = sl.anchorX - sl.pouchX;
        const dy = sl.anchorY - sl.pouchY;
        const kElastic = 1.65 * body.mass;
        fx += dx * kElastic;
        fy += dy * kElastic * 0.3;
      }

      // Gentle in-air pitch nudge when wheels aren't grounded
      const anyWheelGrounded = body.wheels.some((w) => w.grounded);
      if (!anyWheelGrounded && body.index === 0 && Math.abs(driveInput) > 0.05) {
        torque += driveInput * 1.15 * body.inertia;
      }

      body.vx += (fx / body.mass) * dtSub;
      body.vy += (fy / body.mass) * dtSub;
      body.omega += (torque / body.inertia) * dtSub;

      body.vx = clamp(body.vx, -900, 900);
      body.vy = clamp(body.vy, -820, 820);
      body.omega = clamp(body.omega, -6.5, 6.5);

      body.x += body.vx * dtSub;
      body.y += body.vy * dtSub;
      body.angle += body.omega * dtSub;
    }

    // 2. Multi-Surface Polygon Collisions for Wheels (True Radius + Spring Suspension + Motor)
    //    AND Occupied Mask Cells for All Non-Wheel Parts
    const omegaSpring = 2 * Math.PI * 2.4; // hertz ~ 2-2.4 Hz
    const zetaSpring = 0.35; // crisp springy compliance without jitter
    const wheelMotorTorqueCap = 200 * BUILDER_SCALE * 34; // scaled motor torque ceiling

    for (const body of sim.bodies) {
      const nWheels = Math.max(1, body.wheels.length);
      const wheelMassShare = body.mass / nWheels;
      const kSusp = wheelMassShare * omegaSpring * omegaSpring;
      const cSusp = 2 * zetaSpring * wheelMassShare * omegaSpring;

      for (const w of body.wheels) {
        if (body.detachedPartIds.has(w.partId)) continue;
        w.grounded = false;

        // Spring returns wheel hub toward 0 offset along local +Y
        const springRestAcc =
          -w.suspensionOffset * (omegaSpring * omegaSpring) -
          w.suspensionVel * (2 * zetaSpring * omegaSpring);
        w.suspensionVel += springRestAcc * dtSub;
        w.suspensionOffset = clamp(
          w.suspensionOffset + w.suspensionVel * dtSub,
          w.maxCompress,
          w.maxDroop,
        );

        const hubWorld = localToWorld(body, w.localX, w.localY + w.suspensionOffset);

        for (const solid of sim.solids) {
          for (const quad of solid.quads) {
            const hit = collideCircleWithQuad(
              hubWorld.x,
              hubWorld.y,
              w.radius,
              quad,
              solid.offsetY,
            );
            if (!hit) continue;

            w.grounded = true;
            w.contactX = hit.contactX;
            w.contactY = hit.contactY;

            // Compress suspension visibly along local +Y
            const localUpY = -Math.cos(body.angle);
            const normalUpProj = hit.ny * localUpY;
            if (normalUpProj > 0.25) {
              w.suspensionOffset = clamp(
                w.suspensionOffset - hit.pen * 0.45,
                w.maxCompress,
                w.maxDroop,
              );
            }

            // Positional resolution
            body.x += hit.nx * hit.pen * 0.78;
            body.y += hit.ny * hit.pen * 0.78;

            const rx = hit.contactX - body.x;
            const ry = hit.contactY - body.y;
            const pvx = body.vx - body.omega * ry;
            const pvy = body.vy + body.omega * rx - solid.vy;

            const vn = pvx * hit.nx + pvy * hit.ny;
            const rCrossN = rx * hit.ny - ry * hit.nx;
            const denomN = 1 / body.mass + (rCrossN * rCrossN) / body.inertia;

            let jn = 0;
            if (vn < 0) {
              jn = (-(1 + 0.08) * vn) / denomN;
              applyBodyImpulse(body, rx, ry, hit.nx * jn, hit.ny * jn);
            }
            // Spring normal support force
            const springF = Math.max(0, hit.pen * kSusp - vn * cSusp * 0.15);
            const jSpring = springF * dtSub;
            applyBodyImpulse(body, rx, ry, hit.nx * jSpring, hit.ny * jSpring);
            const totalNormalJ = jn + jSpring;

            // Tangential vector along surface (pointing rightward when normal points up)
            const tx = -hit.ny;
            const ty = hit.nx;
            const vt = pvx * tx + pvy * ty;
            const rCrossT = rx * ty - ry * tx;
            const denomT = 1 / body.mass + (rCrossT * rCrossT) / body.inertia;

            let jt = 0;
            if (sim.enginePowerTotal > 0 && Math.abs(driveInput) > 0.04) {
              // Additive engine angular speed (+15 small, +30 big)
              const targetOmega = clamp(
                driveInput * sim.enginePowerTotal,
                -68,
                68,
              );
              const targetVt = targetOmega * w.radius;
              const desiredJt = (targetVt - vt) / denomT;
              const maxMotorJ = (wheelMotorTorqueCap / Math.max(8, w.radius)) * dtSub;
              const maxFrictionJ = Math.max(
                totalNormalJ * 1.25,
                body.mass * 240 * dtSub,
              );
              const capJ = Math.min(maxMotorJ, maxFrictionJ);
              jt = clamp(desiredJt * 0.42, -capJ, capJ);
            } else if (sim.enginePowerTotal > 0) {
              // Gentle engine braking when idle on powered cars
              const maxFric = Math.max(totalNormalJ * 0.55, body.mass * 45 * dtSub);
              jt = clamp((-vt * 0.08) / denomT, -maxFric, maxFric);
            } else {
              // ZERO MOTOR TORQUE (Course 2 Gravity Coast): pure low-friction freewheel!
              const rollFric = Math.max(totalNormalJ * 0.018, 0.15 * dtSub);
              jt = clamp((-vt * 0.01) / denomT, -rollFric, rollFric);
            }

            if (Math.abs(jt) > 1e-5) {
              applyBodyImpulse(body, rx, ry, tx * jt, ty * jt);
            }

            // Road-matched wheel spin
            w.spinVel = vt / Math.max(8, w.radius);
            w.spinAngle += w.spinVel * dtSub;
          }
        }

        if (!w.grounded) {
          if (sim.enginePowerTotal > 0 && Math.abs(driveInput) > 0.04) {
            const airOmega = clamp(driveInput * sim.enginePowerTotal, -50, 50);
            w.spinVel = approach(w.spinVel, airOmega, 4.5, dtSub);
          } else {
            w.spinVel *= 0.996;
          }
          w.spinAngle += w.spinVel * dtSub;
        }
        w.compression = clamp(
          (w.maxDroop - w.suspensionOffset) /
            Math.max(1, w.maxDroop - w.maxCompress),
          0,
          1,
        );
      }

      // Non-wheel occupied mask cells vs all external terrain quads!
      for (const part of body.parts) {
        if (part.type === 'bc_wheel' || body.detachedPartIds.has(part.id)) {
          continue;
        }
        const mask = getPartOccupancyMask(part.type, part.variant, part.rotation);
        const partLeft = part.localX - (mask.w * cellPx) * 0.5;
        const partTop = part.localY - (mask.h * cellPx) * 0.5;
        let maxPartImpact = 0;

        for (let r = 0; r < mask.h; r++) {
          for (let c = 0; c < mask.w; c++) {
            if (!mask.cells[r][c]) continue;
            const lx = partLeft + (c + 0.5) * cellPx;
            const ly = partTop + (r + 0.5) * cellPx;
            const wp = localToWorld(body, lx, ly);

            for (const solid of sim.solids) {
              for (const quad of solid.quads) {
                const hit = collideCircleWithQuad(
                  wp.x,
                  wp.y,
                  cellRadius,
                  quad,
                  solid.offsetY,
                );
                if (!hit) continue;

                body.x += hit.nx * hit.pen * 0.68;
                body.y += hit.ny * hit.pen * 0.68;

                const rx = hit.contactX - body.x;
                const ry = hit.contactY - body.y;
                const pvx = body.vx - body.omega * ry;
                const pvy = body.vy + body.omega * rx - solid.vy;
                const vn = pvx * hit.nx + pvy * hit.ny;

                if (vn < 0) {
                  const rCrossN = rx * hit.ny - ry * hit.nx;
                  const denomN = 1 / body.mass + (rCrossN * rCrossN) / body.inertia;
                  const jn = (-(1 + 0.12) * vn) / denomN;
                  applyBodyImpulse(body, rx, ry, hit.nx * jn, hit.ny * jn);

                  const tx = -hit.ny;
                  const ty = hit.nx;
                  const vt = pvx * tx + pvy * ty;
                  const rCrossT = rx * ty - ry * tx;
                  const denomT = 1 / body.mass + (rCrossT * rCrossT) / body.inertia;
                  const jt = clamp((-vt * 0.35) / denomT, -jn * 0.4, jn * 0.4);
                  applyBodyImpulse(body, rx, ry, tx * jt, ty * jt);

                  const impact = Math.abs(vn);
                  if (impact > maxPartImpact) maxPartImpact = impact;
                }
              }
            }
          }
        }

        // Structural breakThreshold on extreme violent slams (never on sensible landings!)
        if (
          sim.breakThreshold > 0 &&
          sim.spawnGraceSec <= 0 &&
          body.parts.length - body.detachedPartIds.size > 3 &&
          part.type === 'bc_block'
        ) {
          const breakVel = sim.breakThreshold * 28 * BUILDER_SCALE;
          if (maxPartImpact > breakVel) {
            body.detachedPartIds.add(part.id);
            const wp = localToWorld(body, part.localX, part.localY);
            spawnSparks(world, wp.x, wp.y, THEME.coral, 8, input.reducedMotion);
            pushDebris(world, {
              x: wp.x,
              y: wp.y,
              vx: body.vx * 0.5 + (Math.random() - 0.5) * 140,
              vy: body.vy * 0.4 - 90,
              angle: body.angle,
              omega: (Math.random() - 0.5) * 9,
              size: Math.min(28, Math.max(12, part.halfW * 1.4)),
              color: THEME.coral,
              shape: 'rect',
              ttl: 1.5,
              maxTtl: 1.5,
            });
            if (world.bumpSfxCooldown <= 0) {
              gameAudio.playMeleePunch();
              world.bumpSfxCooldown = 0.2;
            }
          }
        }
      }
    }

    // 3. Real Articulated Pivot Hinge Constraints (6 Gauss-Seidel iterations per substep!)
    if (sim.hinges.length > 0) {
      for (let iter = 0; iter < 6; iter++) {
        for (const h of sim.hinges) {
          const bA = sim.bodies[h.bodyA];
          const bB = sim.bodies[h.bodyB];
          if (!bA || !bB) continue;

          const pA = localToWorld(bA, h.localAx, h.localAy);
          const pB = localToWorld(bB, h.localBx, h.localBy);
          const rAx = pA.x - bA.x;
          const rAy = pA.y - bA.y;
          const rBx = pB.x - bB.x;
          const rBy = pB.y - bB.y;

          const invMA = 1 / bA.mass;
          const invMB = 1 / bB.mass;
          const invIA = 1 / bA.inertia;
          const invIB = 1 / bB.inertia;

          // Position error (Baumgarte bias + direct positional correction)
          const errX = pB.x - pA.x;
          const errY = pB.y - pA.y;

          // Velocity error at anchor
          const vAx = bA.vx - bA.omega * rAy;
          const vAy = bA.vy + bA.omega * rAx;
          const vBx = bB.vx - bB.omega * rBy;
          const vBy = bB.vy + bB.omega * rBx;

          const bias = 0.28 / dtSub;
          const rvx = vBx - vAx + errX * bias;
          const rvy = vBy - vAy + errY * bias;

          // 2x2 effective inverse mass matrix K
          const k11 = invMA + invMB + rAy * rAy * invIA + rBy * rBy * invIB;
          const k22 = invMA + invMB + rAx * rAx * invIA + rBx * rBx * invIB;
          const k12 = -(rAx * rAy * invIA + rBx * rBy * invIB);
          const det = k11 * k22 - k12 * k12;
          if (Math.abs(det) > 1e-8) {
            const jx = -(k22 * rvx - k12 * rvy) / det;
            const jy = -(-k12 * rvx + k11 * rvy) / det;
            applyBodyImpulse(bA, rAx, rAy, -jx, -jy);
            applyBodyImpulse(bB, rBx, rBy, jx, jy);
          }

          // Gentle rotational pivot damping so hinged arms swing smoothly without jitter
          if (iter === 0) {
            const relOmega = bB.omega - bA.omega;
            const dampTorque = relOmega * 0.08 * Math.min(bA.inertia, bB.inertia);
            bA.omega += dampTorque / bA.inertia;
            bB.omega -= dampTorque / bB.inertia;
          }
        }
      }
    }

    // 4. Course 4 Slingshot & Toy Glider Bird Physics
    if (sim.slingshot) {
      const sl = sim.slingshot;
      if (sl.state === 'cradled') {
        // Check if any intact bc_hook on any body reaches the slingshot pouch ring
        for (const body of sim.bodies) {
          for (const part of body.parts) {
            if (part.type !== 'bc_hook' || body.detachedPartIds.has(part.id)) {
              continue;
            }
            const hookTip = localToWorld(
              body,
              part.localX + Math.cos((part.rotation * Math.PI) / 180) * part.halfW * 0.85,
              part.localY + Math.sin((part.rotation * Math.PI) / 180) * part.halfW * 0.85,
            );
            if (Math.hypot(hookTip.x - sl.pouchX, hookTip.y - sl.pouchY) <= 58 * BUILDER_SCALE) {
              sl.state = 'pulling';
              gameAudio.playCrispClick();
              spawnSparks(world, sl.pouchX, sl.pouchY, THEME.tealLight, 8, input.reducedMotion);
              break;
            }
          }
          if (sl.state === 'pulling') break;
        }
      } else if (sl.state === 'pulling') {
        // Track the hook position (clamped to maxPull leftward from anchor)
        let hookPos: {x: number; y: number} | null = null;
        for (const body of sim.bodies) {
          const hp = body.parts.find(
            (p) => p.type === 'bc_hook' && !body.detachedPartIds.has(p.id),
          );
          if (hp) {
            hookPos = localToWorld(
              body,
              hp.localX + Math.cos((hp.rotation * Math.PI) / 180) * hp.halfW * 0.75,
              hp.localY + Math.sin((hp.rotation * Math.PI) / 180) * hp.halfW * 0.75,
            );
            break;
          }
        }
        if (hookPos) {
          let dx = Math.min(0, hookPos.x - sl.anchorX);
          let dy = clamp(hookPos.y - sl.anchorY, -140 * BUILDER_SCALE, 110 * BUILDER_SCALE);
          const dist = Math.hypot(dx, dy);
          if (dist > sl.maxPull) {
            const k = sl.maxPull / dist;
            dx *= k;
            dy *= k;
          }
          sl.pouchX = sl.anchorX + dx;
          sl.pouchY = sl.anchorY + dy;
          sl.birdX = sl.pouchX;
          sl.birdY = sl.pouchY;
          sl.pullRatio = clamp(Math.hypot(dx, dy) / sl.maxPull, 0, 1);
          sl.birdAngle = Math.atan2(sl.anchorY - sl.pouchY - Math.abs(dx) * 0.35, Math.max(10, sl.anchorX - sl.pouchX));
        }
      } else if (sl.state === 'launched') {
        sl.birdVy += g * dtSub;
        sl.birdVx *= 1 - 0.04 * dtSub;
        sl.birdX += sl.birdVx * dtSub;
        sl.birdY += sl.birdVy * dtSub;
        const spd = Math.hypot(sl.birdVx, sl.birdVy);
        if (spd > 15) {
          sl.birdAngle = Math.atan2(sl.birdVy, sl.birdVx);
        }

        // Toy bird vs terrain quads
        for (const solid of sim.solids) {
          for (const quad of solid.quads) {
            const hit = collideCircleWithQuad(
              sl.birdX,
              sl.birdY,
              sl.birdRadius,
              quad,
              solid.offsetY,
            );
            if (!hit) continue;
            sl.birdX += hit.nx * hit.pen;
            sl.birdY += hit.ny * hit.pen;
            const vn = sl.birdVx * hit.nx + sl.birdVy * hit.ny;
            if (vn < 0) {
              sl.birdVx -= (1 + 0.48) * vn * hit.nx;
              sl.birdVy -= (1 + 0.48) * vn * hit.ny;
              sl.birdVx *= 0.92;
              if (Math.abs(vn) > 70 && world.bumpSfxCooldown <= 0) {
                gameAudio.playJumpLandingThud();
                world.bumpSfxCooldown = 0.2;
              }
            }
          }
        }

        // Check bird splashing into water
        for (const wz of sim.waterZones) {
          if (pointInBox(sl.birdX, sl.birdY, sl.birdRadius * 0.6, wz.x, wz.y, wz.width, wz.height)) {
            telemetry.failureReason =
              'Toy glider splashed into the pond—reverse further LEFT to stretch the slingshot before pressing Space!';
            gameAudio.playErrorBuzz();
            return;
          }
        }

        // Check bird crossing finish line (x >= 6700 * S)!
        if (sl.birdX >= sim.endX) {
          telemetry.succeeded = true;
          spawnConfetti(world, sl.birdX, sl.birdY - 25, input.reducedMotion);
          return;
        }

        if (spd < 24 * BUILDER_SCALE) {
          sl.stoppedTimer += dtSub;
          if (sl.stoppedTimer > 1.8) {
            telemetry.failureReason =
              'Toy glider came up short—stretch the slingshot further LEFT before pressing Space!';
            return;
          }
        } else {
          sl.stoppedTimer = 0;
        }
      }
    }

    // 5. Course 5 Sparring Automaton & Detachable Head Physics
    if (sim.automaton) {
      const auto = sim.automaton;
      if (auto.hitFlash > 0) auto.hitFlash = Math.max(0, auto.hitFlash - dtSub * 4);

      // Automaton rolls steadily left along the arena floor toward the player
      if (!auto.headDetached) {
        auto.vx = -auto.patrolSpeed;
        auto.x = Math.max(600 * BUILDER_SCALE, auto.x + auto.vx * dtSub);
        auto.wheelSpin += (auto.vx / (26 * BUILDER_SCALE)) * dtSub;
        auto.headX = auto.x;
        auto.headY = auto.groundY - auto.bodyHeight - auto.headRadius * 0.2;
      } else {
        auto.vx *= 1 - 1.8 * dtSub;
        auto.x += auto.vx * dtSub;
        auto.wheelSpin += (auto.vx / (26 * BUILDER_SCALE)) * dtSub;
      }

      // Vehicle parts colliding with Automaton head & wooden horse body
      for (const body of sim.bodies) {
        for (const part of body.parts) {
          if (body.detachedPartIds.has(part.id)) continue;
          const pw = localToWorld(body, part.localX, part.localY);
          const pr = Math.max(part.halfW, part.halfH) * 0.88;

          // Direct hit on the detachable head!
          const dhx = auto.headX - pw.x;
          const dhy = auto.headY - pw.y;
          const dHead = Math.hypot(dhx, dhy);
          if (dHead < pr + auto.headRadius) {
            const nx = dHead > 0.1 ? dhx / dHead : 1;
            const ny = dHead > 0.1 ? dhy / dHead : -0.3;
            const relVx = body.vx - auto.headVx;
            const relVy = body.vy - auto.headVy;
            if (!auto.headDetached) {
              auto.headDetached = true;
              auto.hitFlash = 1;
              auto.headVx = relVx * 0.85 + nx * 135;
              auto.headVy = relVy * 0.45 - 125;
              auto.headOmega = (Math.random() > 0.5 ? 1 : -1) * 7.5;
              gameAudio.playMeleePunch();
              spawnSparks(world, auto.headX, auto.headY, THEME.yellow, 14, input.reducedMotion);
            } else {
              const pen = pr + auto.headRadius - dHead;
              auto.headX += nx * pen * 0.8;
              auto.headY += ny * pen * 0.8;
              auto.headVx += nx * 85;
              auto.headVy += ny * 65 - 30;
            }
          }

          // Hit on Automaton timber horse body (jolting hard also knocks head loose!)
          const halfBW = auto.bodyWidth * 0.5;
          const halfBH = auto.bodyHeight * 0.5;
          if (
            Math.abs(pw.x - auto.x) < halfBW + part.halfW * 0.85 &&
            Math.abs(pw.y - auto.y) < halfBH + part.halfH * 0.85
          ) {
            const pushDir = pw.x < auto.x ? -1 : 1;
            const relSpd = Math.abs(body.vx - auto.vx);
            body.vx = approach(body.vx, pushDir * 40, 14, dtSub);
            auto.vx -= pushDir * 35 * dtSub;
            auto.x -= pushDir * 1.4;
            if (!auto.headDetached && relSpd > 145 * BUILDER_SCALE) {
              auto.headDetached = true;
              auto.hitFlash = 1;
              auto.headVx = body.vx * 0.7 + 90;
              auto.headVy = -140;
              auto.headOmega = 6.5;
              gameAudio.playMeleePunch();
              spawnSparks(world, auto.headX, auto.headY, THEME.coral, 12, input.reducedMotion);
            }
          }
        }
      }

      // Detached head dynamic physics + win sensor check!
      if (auto.headDetached) {
        auto.headVy += g * dtSub;
        auto.headX += auto.headVx * dtSub;
        auto.headY += auto.headVy * dtSub;
        auto.headAngle += auto.headOmega * dtSub;

        for (const solid of sim.solids) {
          for (const quad of solid.quads) {
            const hit = collideCircleWithQuad(
              auto.headX,
              auto.headY,
              auto.headRadius,
              quad,
              solid.offsetY,
            );
            if (!hit) continue;
            auto.headX += hit.nx * hit.pen;
            auto.headY += hit.ny * hit.pen;
            const vn = auto.headVx * hit.nx + auto.headVy * hit.ny;
            if (vn < 0) {
              auto.headVx -= (1 + 0.35) * vn * hit.nx;
              auto.headVy -= (1 + 0.35) * vn * hit.ny;
              auto.headVx *= 0.84;
              auto.headOmega *= 0.86;
            }
          }
        }

        // ONLY detached head touching the floor sensor wins!
        if (auto.headY + auto.headRadius >= auto.winFloorY) {
          telemetry.succeeded = true;
          spawnConfetti(world, auto.headX, auto.headY - 20, input.reducedMotion);
          return;
        }
      }
    }

    // 6. Course 7 Floor Push-Button Contact Check (intact main chassis/body of primary rigid body ONLY —
    //    explicitly excludes wheels, detached/broken parts, and secondary hinged sub-bodies!)
    if (sim.button) {
      const btn = sim.button;
      if (btn.pressed) {
        btn.pressAnim = Math.min(1, btn.pressAnim + dtSub * 4.5);
      } else {
        const mainBody = sim.bodies[0];
        if (mainBody && mainBody.index === 0) {
          for (const part of mainBody.parts) {
            if (mainBody.detachedPartIds.has(part.id)) continue;
            if (part.type === 'bc_wheel' || part.type === 'wheel') continue;
            const mask = getPartOccupancyMask(part.type, part.variant, part.rotation);
            const partLeft = part.localX - (mask.w * cellPx) * 0.5;
            const partTop = part.localY - (mask.h * cellPx) * 0.5;
            for (let r = 0; r < mask.h; r++) {
              for (let c = 0; c < mask.w; c++) {
                if (!mask.cells[r][c]) continue;
                const wp = localToWorld(
                  mainBody,
                  partLeft + (c + 0.5) * cellPx,
                  partTop + (r + 0.5) * cellPx,
                );
                if (
                  pointInBox(
                    wp.x,
                    wp.y,
                    cellRadius + 4,
                    btn.x - btn.width * 0.5,
                    btn.y - btn.height * 0.8,
                    btn.width,
                    btn.height * 1.3,
                  )
                ) {
                  btn.pressed = true;
                  btn.pressAnim = 1;
                  telemetry.succeeded = true;
                  gameAudio.playConfirmSelect();
                  spawnConfetti(world, btn.x, btn.y - 24, input.reducedMotion);
                  return;
                }
              }
            }
          }
        }
      }
    }

    // 7. Course 8 Dispensed Wooden Spheres Physics (Terrain + Moving Platforms + Vehicle Cradle + Catcher!)
    if (sim.balls.length > 0) {
      for (let i = 0; i < sim.balls.length; i++) {
        const ball = sim.balls[i];
        ball.vy += g * dtSub;
        ball.x += ball.vx * dtSub;
        ball.y += ball.vy * dtSub;
        ball.angle += ball.omega * dtSub;
        ball.vx *= 1 - 0.08 * dtSub;

        // Ball vs Terrain Quads (including the 3 moving platforms!)
        for (const solid of sim.solids) {
          for (const quad of solid.quads) {
            const hit = collideCircleWithQuad(
              ball.x,
              ball.y,
              ball.radius,
              quad,
              solid.offsetY,
            );
            if (!hit) continue;
            ball.x += hit.nx * hit.pen;
            ball.y += hit.ny * hit.pen;
            const rvx = ball.vx;
            const rvy = ball.vy - solid.vy;
            const vn = rvx * hit.nx + rvy * hit.ny;
            if (vn < 0) {
              ball.vx -= (1 + ball.restitution) * vn * hit.nx;
              ball.vy -= (1 + ball.restitution) * vn * hit.ny;
              const tx = -hit.ny;
              const ty = hit.nx;
              const vt = rvx * tx + rvy * ty;
              ball.vx -= vt * 0.06 * tx;
              ball.omega = vt / Math.max(6, ball.radius);
            }
          }
        }

        // Ball vs Vehicle Occupied Cells (so balls sit & ride cleanly inside custom cradles!)
        for (const body of sim.bodies) {
          if (Math.hypot(ball.x - body.x, ball.y - body.y) > 260) continue;
          for (const part of body.parts) {
            if (part.type === 'bc_wheel' || body.detachedPartIds.has(part.id)) {
              continue;
            }
            const mask = getPartOccupancyMask(part.type, part.variant, part.rotation);
            const partLeft = part.localX - (mask.w * cellPx) * 0.5;
            const partTop = part.localY - (mask.h * cellPx) * 0.5;
            for (let r = 0; r < mask.h; r++) {
              for (let c = 0; c < mask.w; c++) {
                if (!mask.cells[r][c]) continue;
                const wp = localToWorld(
                  body,
                  partLeft + (c + 0.5) * cellPx,
                  partTop + (r + 0.5) * cellPx,
                );
                const dx = ball.x - wp.x;
                const dy = ball.y - wp.y;
                const dist = Math.hypot(dx, dy);
                const minDist = ball.radius + cellRadius;
                if (dist < minDist && dist > 1e-4) {
                  const nx = dx / dist;
                  const ny = dy / dist;
                  const pen = minDist - dist;
                  ball.x += nx * pen * 0.92;
                  ball.y += ny * pen * 0.92;

                  const rx = wp.x - body.x;
                  const ry = wp.y - body.y;
                  const pvx = body.vx - body.omega * ry;
                  const pvy = body.vy + body.omega * rx;
                  const relVx = ball.vx - pvx;
                  const relVy = ball.vy - pvy;
                  const vn = relVx * nx + relVy * ny;
                  if (vn < 0) {
                    const e = ball.restitution * 0.55;
                    ball.vx -= (1 + e) * vn * nx;
                    ball.vy -= (1 + e) * vn * ny;
                    // Friction carries ball smoothly with the vehicle cradle!
                    const tx = -ny;
                    const ty = nx;
                    const vt = relVx * tx + relVy * ty;
                    ball.vx -= vt * 0.35 * tx;
                    ball.vy -= vt * 0.35 * ty;
                  }
                }
              }
            }
          }
        }

        // Ball vs Ball collisions
        for (let j = i + 1; j < sim.balls.length; j++) {
          const ob = sim.balls[j];
          const dx = ob.x - ball.x;
          const dy = ob.y - ball.y;
          const dist = Math.hypot(dx, dy);
          const minD = ball.radius + ob.radius;
          if (dist < minD && dist > 1e-4) {
            const nx = dx / dist;
            const ny = dy / dist;
            const pen = (minD - dist) * 0.5;
            ball.x -= nx * pen;
            ball.y -= ny * pen;
            ob.x += nx * pen;
            ob.y += ny * pen;
            const rvx = ob.vx - ball.vx;
            const rvy = ob.vy - ball.vy;
            const vn = rvx * nx + rvy * ny;
            if (vn < 0) {
              const imp = -(1 + ball.restitution) * vn * 0.5;
              ball.vx -= imp * nx;
              ball.vy -= imp * ny;
              ob.vx += imp * nx;
              ob.vy += imp * ny;
            }
          }
        }

        // Check Catcher Basin WIN contactBlock (ONLY a dispensed sphere wins!)
        for (const cb of sim.contactBlocks) {
          if (cb.kind === 'win' && cb.target === 'ball') {
            if (pointInBox(ball.x, ball.y, ball.radius, cb.x, cb.y, cb.width, cb.height)) {
              ball.inCatcher = true;
              telemetry.succeeded = true;
              spawnConfetti(world, ball.x, ball.y - 24, input.reducedMotion);
              return;
            }
          }
        }
      }
    }

    // 8. Water Zones, Lose Contact Blocks, and Finish Line Checks for Vehicle
    const leadBody = sim.bodies[0];
    if (leadBody) {
      // Water sensor check (Course 4 vehicle splashing into pond)
      for (const wz of sim.waterZones) {
        if (
          pointInBox(
            leadBody.x,
            leadBody.y,
            18,
            wz.x,
            wz.y + 18 * BUILDER_SCALE,
            wz.width,
            wz.height,
          )
        ) {
          telemetry.failureReason =
            'Vehicle splashed into the pond! Latch the Tow Hook on the slingshot, pull LEFT, and press Space!';
          gameAudio.playErrorBuzz();
          return;
        }
      }

      // Lose contactBlocks (Course 3 abyss, Course 8 chasm)
      for (const cb of sim.contactBlocks) {
        if (cb.kind !== 'lose') continue;
        if (cb.target === 'vehicle' || cb.target === 'any') {
          if (pointInBox(leadBody.x, leadBody.y, 16, cb.x, cb.y, cb.width, cb.height)) {
            telemetry.failureReason =
              cb.reason ?? 'Machine fell off the course—adjust balance or speed!';
            return;
          }
        }
      }

      // Standard finish line check (Courses 1, 2, 3, 6)
      if (sim.endActive && !sim.slingshot) {
        const yOk = sim.endMinY === undefined || leadBody.y >= sim.endMinY;
        const crossed = sim.endGoesLeft
          ? leadBody.x <= sim.endX && yOk
          : leadBody.x >= sim.endX && yOk;
        if (crossed) {
          telemetry.succeeded = true;
          spawnConfetti(world, leadBody.x, leadBody.y - 30, input.reducedMotion);
          return;
        }
      }

      // General fall-below-world safety
      if (leadBody.y > world.level.deathY) {
        telemetry.failureReason =
          'Machine fell below the course—refine your build and try again!';
        return;
      }
    }
  }

  // Sync primary Body 0 back to world.vehicle for HUD, camera, and telemetry
  const b0 = sim.bodies[0];
  if (b0) {
    world.vehicle.x = b0.x;
    world.vehicle.y = b0.y;
    world.vehicle.vx = b0.vx;
    world.vehicle.vy = b0.vy;
    world.vehicle.angle = b0.angle;
    world.vehicle.omega = b0.omega;
    world.vehicle.groundedWheels = b0.wheels.filter((w) => w.grounded).length;

    const absAng = Math.abs(
      ((b0.angle + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) -
        Math.PI,
    );
    const spd = Math.hypot(b0.vx, b0.vy);
    if (absAng > Math.PI * 0.65 && spd < 32) {
      world.vehicle.upsideDownTimer += dt;
    } else {
      world.vehicle.upsideDownTimer = Math.max(
        0,
        world.vehicle.upsideDownTimer - dt * 2,
      );
    }
    telemetry.upsideDownStuck =
      world.vehicle.upsideDownTimer >= (getConfig('flipRecoveryDelay') as number);
  }

  // Smooth Camera Tracking (tracks flying Toy Glider Bird on Course 4 after launch!)
  const canvasW = getConfig('baseCanvasWidth') as number;
  const canvasH = getConfig('baseCanvasHeight') as number;

  let focusX = b0 ? b0.x : world.vehicle.x;
  let focusY = b0 ? b0.y : world.vehicle.y;
  let focusVx = b0 ? b0.vx : 0;

  if (sim.slingshot && sim.slingshot.state === 'launched') {
    focusX = sim.slingshot.birdX;
    focusY = sim.slingshot.birdY;
    focusVx = sim.slingshot.birdVx;
  }

  const lookAhead = clamp(focusVx * 0.36, -240, 240);
  const targetCamX = focusX + lookAhead - canvasW * 0.5;
  const targetCamY = focusY - canvasH * 0.54;
  world.cameraX = approach(world.cameraX, targetCamX, 5.5, dt);
  world.cameraY = approach(world.cameraY, targetCamY, 4.8, dt);

  const spdFocus = Math.hypot(focusVx, b0?.vy ?? 0);
  const targetZoom = clamp(1.06 - spdFocus / 2600, 0.78, 1.06);
  world.cameraZoom = approach(world.cameraZoom, targetZoom, 2.5, dt);

  updateBuilderVfx(world, sim, dt);
}

function updateBuilderVfx(
  world: PhysicsWorldState,
  sim: BuilderSimState,
  dt: number,
) {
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
      p.vy += BUILDER_GRAVITY * 0.65 * dt;
    }
  }
  for (let i = world.debris.length - 1; i >= 0; i--) {
    const d = world.debris[i];
    d.ttl -= dt;
    if (d.ttl <= 0) {
      world.debris.splice(i, 1);
      continue;
    }
    d.vy += BUILDER_GRAVITY * 0.9 * dt;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    d.angle += d.omega * dt;
    void sim;
  }
}
