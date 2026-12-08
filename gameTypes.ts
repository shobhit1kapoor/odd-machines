export type PartType =
  | 'cockpit'
  | 'beam'
  | 'wheel'
  | 'cargo_tray'
  | 'motor'
  | 'booster'
  | 'heavy_ram'
  | 'spike'
  | 'hover_fan'
  | 'hopper'
  | 'elastic_strut'
  | 'ballast'
  | 'launcher'
  | 'bc_block'
  | 'bc_wheel'
  | 'bc_engine'
  | 'bc_booster'
  | 'bc_hook'
  | 'bc_steed'
  | 'bc_guard'
  | 'bc_hinge';

export type CampaignId =
  | 'odd_machines'
  | 'contraption_trials_w1'
  | 'builder'
  | 'free_play';

export type EnemyArchetype =
  | 'box'
  | 'car'
  | 'spikeCar'
  | 'largeSpikeCar'
  | 'movingSpikeWall'
  | 'barge'
  | 'world1Boss'
  | 'smallScout'
  | 'lowRammer'
  | 'fastSpikedBuggy';

export type BeamVariant =
  | 'plain'
  | 'blue_rect'
  | 'split_rect'
  | 'checker'
  | 'green_plank'
  | 'blue_plank'
  | 'yellow_plank'
  | 'coral_plank'
  | 'triangle'
  | 'tall_strip'
  | 'x_brace'
  | 'coral_tri_badge'
  | 'blue_sq_badge'
  | 'diag_green'
  | 'corner_coral'
  | 'striped'
  | 'light_long'
  | 'heavy_chassis';

export type WheelVariant =
  | 'rubber'
  | 'coral_disc'
  | 'yellow_disc'
  | 'blue_dot_disc'
  | 'yellow_gear'
  | 'coral_rim_disc'
  | 'spoke'
  | 'roller'
  | 'offroad';

export type BoosterVariant = 'fan' | 'twin' | 'rocket';

export type BcBlockVariant =
  | 'bc_green_block'
  | 'bc_checker_sq'
  | 'bc_yellow_porthole'
  | 'bc_coral_pyramid'
  | 'bc_green_bar'
  | 'bc_blue_bar'
  | 'bc_yellow_bar'
  | 'bc_coral_bar'
  | 'bc_check_notch'
  | 'bc_coral_corner'
  | 'bc_blue_corner'
  | 'bc_striped_wide'
  | 'bc_blue_trim'
  | 'bc_saw_brace'
  | 'bc_horizon_panel'
  | 'bc_arch_pillar'
  | 'bc_dome_top'
  | 'bc_dome_bottom'
  | 'bc_zigzag_cap'
  | 'bc_green_tri'
  | 'bc_coral_tri'
  | 'bc_yellow_tri'
  | 'bc_vert_strip'
  | 'bc_tiny_x'
  | 'bc_blue_dial';

export type BcWheelVariant =
  | 'bc_wheel_black'
  | 'bc_wheel_red'
  | 'bc_wheel_blue'
  | 'bc_wheel_yellow'
  | 'bc_wheel_bigred'
  | 'bc_wheel_biggreen'
  | 'bc_wheel_greencog'
  | 'bc_wheel_yellowcog';

export type BcEngineVariant = 'bc_engine_small' | 'bc_engine_big';

export type PartVariant =
  | BeamVariant
  | WheelVariant
  | BoosterVariant
  | BcBlockVariant
  | BcWheelVariant
  | BcEngineVariant;

export type RotationDeg = 0 | 90 | 180 | 270;

export interface WorkbenchGridBounds {
  minCol: number;
  maxCol: number;
  minRow: number;
  maxRow: number;
}

export interface BlueprintPart {
  id: string;
  type: PartType;
  variant?: PartVariant;
  col: number; // Fine-grid X (0..27 on campaigns; dynamically expandable on Free Play)
  row: number; // Fine-grid Y (0..19 on campaigns; dynamically expandable on Free Play)
  rotation: RotationDeg;
  /** Optional explicit fine-grid footprint (preserved on legacy v1->v2 migrated saves). */
  w?: number;
  h?: number;
}

export interface PalettePartEntry {
  key: string;
  type: PartType;
  variant?: PartVariant;
  name: string;
  shortName: string;
  caption: string;
  sandboxOnly?: boolean;
  builderPart?: boolean;
  skipInLevel?: number[];
  engineSubgroup?: 'motor' | 'booster' | 'sandbox';
}

export type PartCategory = 'structure' | 'motion' | 'cargo' | 'impact';
export type BuildPartTab = 'blocks' | 'wheels' | 'engines' | 'other';

export interface BuilderTerrainPoint {
  x: number;
  y: number;
}

export interface BuilderTerrainBlockRaw {
  width: number;
  height: number;
  angle?: number;
  xOffset?: number;
  xoffset?: number;
  yOffset?: number;
  yoffset?: number;
  isGap?: boolean;
  isWater?: boolean;
  curvePoints?: BuilderTerrainPoint[];
  moves?: boolean;
  yTravel?: number;
  travelTime?: number;
  delay?: number;
  color?: string;
}

export interface BuilderContactBlockSpec {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  kind: 'win' | 'lose';
  target: 'vehicle' | 'chassis' | 'projectile' | 'head' | 'ball' | 'any';
  reason?: string;
}

export interface BuilderSlingshotSpec {
  anchorX: number;
  anchorY: number;
  baseY: number;
  maxPull: number;
  launchPower: number;
}

export interface BuilderAutomatonSpec {
  x: number;
  groundY: number;
  patrolSpeed: number;
  headOffsetY: number;
  headRadius: number;
  winFloorY: number;
}

export interface BuilderButtonSpec {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BuilderDispenserSpec {
  x: number;
  y: number;
  count: number;
  intervalMs: number;
  startDelayMs: number;
  radius: number;
  restitution: number;
}

export interface BuilderCourseRequirements {
  blocks: number; // -1 unrestricted, 0 prohibited, >= 1 minimum required
  wheels: number;
  engines: number;
  other: number;
}

export interface BuilderCourseSpec {
  courseNumber: number; // 1..8
  terrain: {
    x: number;
    y: number;
    blocks: BuilderTerrainBlockRaw[];
  };
  playerStart: {x: number; y: number}; // raw y-up physics coords (converted via -y)
  end: {x: number; y: number; active: boolean; goesLeft?: boolean; minY?: number};
  requirements: BuilderCourseRequirements;
  breakThreshold?: number;
  contactBlocks: BuilderContactBlockSpec[];
  slingshot?: BuilderSlingshotSpec;
  automaton?: BuilderAutomatonSpec;
  button?: BuilderButtonSpec;
  dispenser?: BuilderDispenserSpec;
}

export interface BuilderQuad {
  verts: [number, number][]; // 4 world-space vertices (clockwise)
  externalEdges: [boolean, boolean, boolean, boolean];
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  color: string;
}

export interface BuilderParsedSolid {
  id: string;
  quads: BuilderQuad[];
  outline: [number, number][];
  moves: boolean;
  yTravel: number;
  travelTimeSec: number;
  delaySec: number;
  offsetY: number;
  vy: number;
  color: string;
}

export interface BuilderWaterZone {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BuilderSubBody {
  index: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  omega: number;
  mass: number;
  inertia: number;
  parts: SimPart[];
  wheels: SimWheelState[];
  detachedPartIds: Set<string>;
}

export interface BuilderHingeJoint {
  id: string;
  bodyA: number;
  bodyB: number;
  localAx: number;
  localAy: number;
  localBx: number;
  localBy: number;
}

export interface BuilderSimBall {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  omega: number;
  radius: number;
  color: string;
  restitution: number;
  inCatcher: boolean;
}

export interface BuilderSimSlingshot {
  anchorX: number;
  anchorY: number;
  baseY: number;
  maxPull: number;
  launchPower: number;
  pouchX: number;
  pouchY: number;
  state: 'cradled' | 'pulling' | 'launched';
  birdX: number;
  birdY: number;
  birdVx: number;
  birdVy: number;
  birdAngle: number;
  birdRadius: number;
  stoppedTimer: number;
  pullRatio: number;
}

export interface BuilderSimAutomaton {
  x: number;
  y: number;
  vx: number;
  groundY: number;
  patrolSpeed: number;
  wheelSpin: number;
  bodyWidth: number;
  bodyHeight: number;
  headDetached: boolean;
  headX: number;
  headY: number;
  headVx: number;
  headVy: number;
  headAngle: number;
  headOmega: number;
  headRadius: number;
  winFloorY: number;
  hitFlash: number;
}

export interface BuilderSimButton {
  x: number;
  y: number;
  width: number;
  height: number;
  pressed: boolean;
  pressAnim: number;
}

export interface BuilderSimState {
  solids: BuilderParsedSolid[];
  waterZones: BuilderWaterZone[];
  contactBlocks: BuilderContactBlockSpec[];
  bodies: BuilderSubBody[];
  hinges: BuilderHingeJoint[];
  slingshot: BuilderSimSlingshot | null;
  automaton: BuilderSimAutomaton | null;
  button: BuilderSimButton | null;
  balls: BuilderSimBall[];
  dispenserTimer: number;
  ballsSpawned: number;
  ballsTotal: number;
  dispenserX: number;
  dispenserY: number;
  dispenserIntervalSec: number;
  dispenserRadius: number;
  dispenserRestitution: number;
  enginePowerTotal: number;
  breakThreshold: number;
  spawnGraceSec: number;
  endX: number;
  endY: number;
  endActive: boolean;
  endGoesLeft: boolean;
  endMinY?: number;
}

export interface BuildRequirement {
  partType: PartType;
  label: string;
  minCount: number;
}

export interface PartSpec {
  type: PartType;
  category: PartCategory;
  name: string;
  shortName: string;
  assetKey: string;
  mass: number;
  rotatable: boolean;
  description: string;
  color: string;
  sandboxOnly?: boolean;
}

export interface TerrainPoint {
  x: number;
  y: number;
}

export interface TerrainSpan {
  points: TerrainPoint[];
}

export interface WallBlock {
  x: number;
  y: number;
  width: number;
  height: number;
  kind?: 'wall' | 'overhang' | 'bridge';
}

export interface GearSpawn {
  id: string;
  x: number;
  y: number;
}

export interface BarrierSpawn {
  id: string;
  x: number;
  y: number; // ground y where barrier base rests
  hp: number;
  required: boolean;
}

export interface TargetCoreSpawn {
  id: string;
  x: number;
  y: number; // ground y where base rests
  hp: number;
}

export interface SweeperSpawn {
  pivotX: number;
  pivotY: number;
  armLength: number;
  maxAngle: number; // radians from straight down
  periodSec: number;
}

export interface EnemySpawn {
  id: string;
  archetype: EnemyArchetype;
  x: number;
  y: number; // approximate center or reference Y above its supporting ground
  facing?: -1 | 1;
  patrolMinX?: number;
  patrolMaxX?: number;
  required?: boolean;
  activationRange?: number;
}

export interface BeastBossSpawn {
  x: number;
  groundY: number;
  arenaMinX: number;
  arenaMaxX: number;
  triggerX: number;
  maxHp: number;
}

export interface BossGateSpawn {
  x: number;
  groundY: number;
  width: number;
  height: number;
}

export interface PrincessPavilionSpawn {
  x: number;
  groundY: number;
  width: number;
}

export interface SandboxZone {
  id: string;
  name: string;
  xStart: number;
  xEnd: number;
  color: string;
  description: string;
}

export interface SeesawSpawn {
  id: string;
  pivotX: number;
  pivotY: number;
  length: number;
  thickness: number;
  maxAngle: number;
}

export interface MovingPlatformSpawn {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  height: number;
  periodSec: number;
  phaseOffset?: number;
  label?: string;
}

export interface BouncePadSpawn {
  id: string;
  x: number;
  y: number; // ground surface y
  width: number;
  launchVy: number;
}

export interface WindZoneSpawn {
  id: string;
  x: number;
  yTop: number;
  yBottom: number;
  width: number;
  liftAccel: number;
}

export interface TargetCrateSpawn {
  id: string;
  x: number;
  y: number;
  size: number;
  kind: 'wood' | 'tin';
}

export interface CourseObjectives {
  collect?: number;
  destroy?: number;
  surviveSec?: number;
}

export interface GoalZone {
  xStart: number;
  xEnd: number;
  surfaceY: number;
  padHeight: number;
  label: string;
  kind: 'finish' | 'delivery' | 'landing' | 'exit';
  holdSeconds: number;
}

export interface AchievementCriteria {
  completionText: string;
  efficiencyMaxParts: number;
  efficiencyText: string;
  masteryText: string;
}

export interface LevelDefinition {
  id: number;
  campaignId: CampaignId;
  campaignIndex: number; // 1..5 in Campaign 1, 1..8 in Campaign 2, 1 in Free Play
  name: string;
  subtitle: string;
  goalSummary: string;
  introHint: string;
  isSandbox?: boolean;
  expandableWorkbench?: boolean;
  fullPartKit?: boolean;
  unlimitedInventory?: boolean;
  fuelCapacityOverride?: number;
  gridCols?: number;
  gridRows?: number;
  routeDirection?: 'right' | 'left' | 'bidirectional';
  collectibleStyle?: 'gear' | 'coin';
  autoPreviewOnFirstEnter?: boolean;
  worldMinX?: number;
  worldWidth: number;
  deathY: number;
  spawnX: number;
  spawnGroundY: number;
  inventory: Partial<Record<PartType, number>>;
  buildRequirements: BuildRequirement[];
  requiresCargoTray: boolean;
  terrainSpans: TerrainSpan[];
  walls: WallBlock[];
  gears: GearSpawn[];
  barriers: BarrierSpawn[];
  enemies?: EnemySpawn[];
  objectives?: CourseObjectives;
  targetCore?: TargetCoreSpawn;
  sweeper?: SweeperSpawn;
  goalZone?: GoalZone;
  sandboxZones?: SandboxZone[];
  bossCourseZones?: SandboxZone[];
  beastBoss?: BeastBossSpawn;
  bossGate?: BossGateSpawn;
  princessPavilion?: PrincessPavilionSpawn;
  seesaws?: SeesawSpawn[];
  movingPlatforms?: MovingPlatformSpawn[];
  bouncePads?: BouncePadSpawn[];
  windZones?: WindZoneSpawn[];
  targetCrates?: TargetCrateSpawn[];
  builderData?: BuilderCourseSpec;
  achievements: AchievementCriteria;
  starterBlueprint: Omit<BlueprintPart, 'id'>[];
}

export interface MissingRequirement {
  partType: PartType;
  label: string;
  have: number;
  need: number;
}

export interface ValidationResult {
  valid: boolean;
  hasCockpit: boolean;
  hasRequiredCargoTray: boolean;
  disconnectedIds: Set<string>;
  overlappingIds: Set<string>;
  overLimitIds: Set<string>;
  overLimitTypes: PartType[];
  missingRequirements: MissingRequirement[];
  warnings: string[];
  advisoryWarning?: string | null;
}

export interface LevelAchievements {
  completion: boolean;
  efficiency: boolean;
  mastery: boolean;
}

export interface PersistedProgress {
  gridVersion?: number;
  unlockedLevel: number;
  blueprints: Record<number, BlueprintPart[]>;
  achievements: Record<number, LevelAchievements>;
  reducedMotion: boolean;
  seenAutoPreview: Record<number, boolean>;
}

export interface DebrisPiece {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  omega: number;
  size: number;
  color: string;
  shape: 'rect' | 'tri' | 'hex';
  ttl: number;
  maxTtl: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  ttl: number;
  maxTtl: number;
  kind: 'flame' | 'spark' | 'dust' | 'confetti';
}

export interface SimToyProjectile {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  ttl: number;
}

export interface SimSeesaw {
  id: string;
  pivotX: number;
  pivotY: number;
  length: number;
  thickness: number;
  maxAngle: number;
  angle: number;
  omega: number;
}

export interface SimMovingPlatform {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  height: number;
  periodSec: number;
  phaseOffset: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  label?: string;
}

export interface SimBouncePad {
  id: string;
  x: number;
  y: number;
  width: number;
  launchVy: number;
  springAnim: number; // 0..1 pop animation
  cooldown: number;
}

export interface SimTargetCrate {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  omega: number;
  size: number;
  kind: 'wood' | 'tin';
  hp: number;
  destroyed: boolean;
}

export interface SimWheelState {
  partId: string;
  localX: number;
  localY: number;
  radius: number;
  restOffset: number;
  maxDroop: number;
  maxCompress: number;
  axleMounted: boolean;
  torqueMult: number;
  elasticBoost: number; // 0..1 softness & shock absorption from nearby elastic_strut
  compression: number; // 0..1 normalized compression from physical suspensionOffset
  suspensionOffset: number; // px along local +Y from chassis mount to wheel hub (+ = droop, - = compressed)
  suspensionVel: number; // px/s vertical hub travel velocity for damped spring rebound
  spinAngle: number;
  spinVel: number; // rad/s angular wheel velocity (road-matched on ground, coasts in air)
  grounded: boolean;
  wasGrounded: boolean;
  contactX: number;
  contactY: number;
}

export interface SimCargoState {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  omega: number;
  integrity: number; // 0..100
  detached: boolean;
  shattered: boolean;
  joltFlash: number;
  trayLocalX: number;
  trayLocalY: number;
}

export interface SimBarrier {
  id: string;
  x: number;
  y: number; // ground y
  width: number;
  height: number;
  hp: number;
  maxHp: number;
  required: boolean;
  destroyed: boolean;
  hitFlash: number;
}

export interface SimTargetCore {
  id: string;
  x: number;
  y: number; // ground y
  width: number;
  height: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  hitFlash: number;
}

export type EnemyComponentKind = 'wood' | 'block' | 'wheel' | 'seat' | 'spike';

export interface EnemyDriveCommand {
  dir: -1 | 1;
  startSec: number;
  endSec: number;
}

export interface SimEnemyComponent {
  id: string;
  kind: EnemyComponentKind;
  localX: number;
  localY: number;
  halfW: number;
  halfH: number;
  flippedX: boolean;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  hitFlash: number;
}

export interface SimEnemy {
  id: string;
  archetype: EnemyArchetype;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  omega: number;
  width: number;
  height: number;
  bottomOffset: number; // local Y distance from enemy center to lowest wheel/block bottom
  mass: number;
  hp: number;
  maxHp: number;
  facing: -1 | 1;
  wheelSpin: number;
  wheelRadius: number;
  moveSpeed: number;
  canDrive: boolean;
  spikeDamage: number;
  isBoss: boolean;
  required: boolean;
  commands: EnemyDriveCommand[];
  components: SimEnemyComponent[];
  grounded: boolean;
  hitFlash: number;
  hitCooldown: number;
  attackCooldown: number;
  destroyed: boolean;
  activationRange?: number;
  activated?: boolean;
  telegraphTimer?: number;
  patrolMinX?: number;
  patrolMaxX?: number;
}

export type BeastAttackState =
  | 'idle'
  | 'patrol'
  | 'telegraph'
  | 'charge'
  | 'jaw_slam'
  | 'frenzy_surge'
  | 'recovery'
  | 'defeated';

export interface SimBeastBoss {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  width: number;
  height: number;
  bottomOffset: number;
  mass: number;
  hp: number;
  maxHp: number;
  phase: 1 | 2 | 3;
  facing: -1 | 1;
  arenaMinX: number;
  arenaMaxX: number;
  triggerX: number;
  activated: boolean;
  state: BeastAttackState;
  stateTimer: number;
  pendingAttack: 'charge' | 'jaw_slam' | 'frenzy_surge';
  surgeSubStep: number;
  jawOpen: number; // 0 (closed) .. 1 (wide open)
  wheelSpin: number;
  hitFlash: number;
  coreFlash: number;
  hitCooldown: number;
  attackCooldown: number;
  defeated: boolean;
}

export interface SimBossGate {
  x: number;
  groundY: number;
  width: number;
  height: number;
  openProgress: number; // 0 (closed/solid) .. 1 (fully lifted)
  opened: boolean;
}

export interface SimSweeper {
  pivotX: number;
  pivotY: number;
  armLength: number;
  maxAngle: number;
  periodSec: number;
  phase: number;
  angle: number;
  angularVel: number;
  headX: number;
  headY: number;
  prevHeadX: number;
  prevHeadY: number;
  telegraph: number; // 0..1 intensity
  hitCooldown: number;
}

export interface SimGear {
  id: string;
  x: number;
  y: number;
  collected: boolean;
  spin: number;
  bobOffset: number;
}

export interface SimPart extends BlueprintPart {
  w: number; // Fine cells width (rotated)
  h: number; // Fine cells height (rotated)
  halfW: number; // World px half-width
  halfH: number; // World px half-height
  localX: number;
  localY: number;
  mass: number;
}

export interface SimVehicle {
  x: number; // World CoM x
  y: number; // World CoM y
  vx: number;
  vy: number;
  angle: number;
  omega: number;
  mass: number;
  inertia: number;
  comGridX: number; // in px relative to grid origin
  comGridY: number;
  parts: SimPart[];
  wheels: SimWheelState[];
  cockpitLocalX: number;
  cockpitLocalY: number;
  cockpitHp: number;
  maxCockpitHp: number;
  cockpitHitFlash: number;
  cargoMassIncluded: boolean;
  motorCount: number;
  boosterCount: number;
  hoverFanCount: number;
  hopperCount: number;
  launcherCount: number;
  hopperCooldown: number;
  hopperAnim: number; // 0..1 piston extension
  launcherCooldown: number;
  fuel: number;
  maxFuel: number;
  infiniteFuel: boolean;
  boosting: boolean;
  driveInput: number;
  airTime: number;
  upsideDownTimer: number;
  groundedWheels: number;
  hullGrounded: boolean;
  prevVy: number;
  eyeBlinkTimer: number;
  eyeWobble: number;
}

export interface RunTelemetry {
  elapsedSec: number;
  gearsCollected: number;
  totalGears: number;
  enemiesDestroyed: number;
  enemiesTarget: number;
  surviveRequiredSec: number;
  hasBoss: boolean;
  bossHpPercent: number;
  routeCrossed: boolean;
  beastActive: boolean;
  beastDefeated: boolean;
  beastHpPercent: number;
  beastPhase: 1 | 2 | 3;
  beastStateLabel: string | null;
  bossGateOpen: boolean;
  princessRescued: boolean;
  requiredBarriersDestroyed: number;
  totalRequiredBarriers: number;
  targetDestroyed: boolean;
  barriersSmashed: number;
  sweeperHitsOnCockpit: number;
  cockpitHpPercent: number;
  fuelPercent: number;
  infiniteFuel: boolean;
  cargoIntegrity: number;
  zoneHoldTimer: number;
  zoneHoldRequired: number;
  zoneHoldProgress: number; // 0..1
  inGoalZone: boolean;
  goalStatusHint: string | null;
  currentSandboxZone: string | null;
  upsideDownStuck: boolean;
  partCount: number;
  failureReason: string | null;
  succeeded: boolean;
  scoreEarnedThisRun: number;
}

export interface PhysicsWorldState {
  level: LevelDefinition;
  vehicle: SimVehicle;
  cargo: SimCargoState;
  gears: SimGear[];
  barriers: SimBarrier[];
  enemies: SimEnemy[];
  targetCore: SimTargetCore | null;
  sweeper: SimSweeper | null;
  beastBoss: SimBeastBoss | null;
  bossGate: SimBossGate | null;
  seesaws: SimSeesaw[];
  movingPlatforms: SimMovingPlatform[];
  bouncePads: SimBouncePad[];
  targetCrates: SimTargetCrate[];
  projectiles: SimToyProjectile[];
  builderSim?: BuilderSimState;
  debris: DebrisPiece[];
  particles: Particle[];
  telemetry: RunTelemetry;
  cameraX: number;
  cameraY: number;
  cameraZoom: number;
  shakeTimer: number;
  shakeMagnitude: number;
  hitFlash: number;
  boosterSfxCooldown: number;
  bumpSfxCooldown: number;
  sweeperWarnPlayed: boolean;
}

export type PlayPhase = 'LEVEL_SELECT' | 'PREVIEW' | 'BUILD' | 'DRIVE';
