import type {MachineGift} from './giftWorkshopTypes';
// tslint:disable
/* eslint-disable */
import {
  Activity,
  ArrowLeft,
  Clock,
  HelpCircle,
  Home,
  Menu,
  Package,
  Play,
  RotateCw,
  Settings,
  Shield,
  Sparkles,
  Star,
  Trophy,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import React, {
  useCallback,
  lazy,
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {getBcOtherSpec} from './builderChallengesData';
import {
  getBlueprintFilename,
  migrateLegacyPartsV1ToV2,
  parseAndValidateBlueprintImport,
  serializeBlueprintExport,
} from './blueprintIO';
import {
  ASSETS_MANIFEST,
  BACKGROUND_MUSIC_URL,
  getConfig,
  MAJOR_CELL_PX,
  STORAGE_KEY,
  THEME,
  TOTAL_LEVELS,
} from './constants';
import {
  BlueprintPart,
  BuildPartTab,
  CampaignId,
  LevelAchievements,
  LevelDefinition,
  PalettePartEntry,
  PartType,
  PartVariant,
  PersistedProgress,
  PhysicsWorldState,
  PlayPhase,
  RotationDeg,
  WorkbenchGridBounds,
} from './gameTypes';
import {
  BUILD_PART_TABS,
  CAMPAIGNS,
  expandBoundsForParts,
  findLevelById,
  getBasePartFootprint,
  getBlueprintPartFootprint,
  getDefaultVariant,
  getInitialGridBounds,
  getLevelById,
  getLevelGridSize,
  getLevelsByCampaign,
  getNextLevelInCampaign,
  getPaletteEntry,
  getPartFootprint,
  isFinalLevelInCampaign,
  isPartRotatable,
  PALETTE_ENTRIES,
  PART_ORDER,
  resolvePartVariant,
  SANDBOX_EXPAND_STEP,
  SANDBOX_TEMPLATES,
} from './levels';
import {drawPartVisual} from './partRenderer';
import {
  canPlacePartAt,
  createPhysicsWorld,
  evaluateAchievements,
  flipAndRepairVehicle,
  ResolvedPlacement,
  resolvePartPlacement,
  stepPhysicsWorld,
  validateBlueprint,
} from './physicsEngine';
import {LandingPage, WorkshopBrandMark} from './LandingPage';
import {ChristmasNote, HolidayLights, HolidaySprig} from './HolidayDecor';
import {
  computeBuildGridLayout,
  renderBuildGridCanvas,
  renderCourseSchematicMap,
  renderPhysicsWorld,
} from './renderer';
import {
  createTouchState,
  FloatingStick,
  HoldButton,
  TapButton,
  useTouchMode,
  useTouchReset,
} from './TouchControls';
import BackgroundMusic from './utils/BackgroundMusic';
import {
  clamp,
  createFixedStepper,
  formatTime,
  gameAudio,
  GameState,
  MenuOverlay,
  prepareCanvas,
  useAssets,
  useInput,
  useIsMobile,
  useOverlayFocusNavigation,
} from './utils/helper';
import {
  usePlayground,
  usePlaygroundGameLifecycle,
  usePlaygroundResume,
  useRpc,
} from './utils/usePlayground';

interface CustomWindow extends Window {
  canHandleBackKey?: boolean;
}

type StartScreenView = 'LANDING' | 'LEVEL_SELECT';
type BuildInteractionMode = 'place' | 'select' | 'pan';

const BUILD_GUIDE_SESSION_KEY = 'odd_machines_build_guide_seen_v1';

interface HudTelemetrySnapshot {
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
  cockpitHpPercent: number;
  fuelPercent: number;
  infiniteFuel: boolean;
  cargoIntegrity: number;
  zoneHoldTimer: number;
  zoneHoldRequired: number;
  zoneHoldProgress: number;
  inGoalZone: boolean;
  goalStatusHint: string | null;
  currentSandboxZone: string | null;
  upsideDownStuck: boolean;
  hasBooster: boolean;
  hasHoverFan: boolean;
  hasHopper: boolean;
  hasLauncher: boolean;
  hasCargo: boolean;
  hasTarget: boolean;
  partCount: number;
  builderObjectiveText: string | null;
  hasSlingshot: boolean;
  slingshotState: 'cradled' | 'pulling' | 'launched' | null;
  builderEnginePower: number;
}

function snapshotFromWorld(world: PhysicsWorldState): HudTelemetrySnapshot {
  const tel = world.telemetry;
  const bsim = world.builderSim;
  let builderObjectiveText: string | null = null;
  if (bsim) {
    if (bsim.slingshot) {
      builderObjectiveText =
        bsim.slingshot.state === 'cradled'
          ? 'Latch Hook to Slingshot'
          : bsim.slingshot.state === 'pulling'
            ? `Pull LEFT (${Math.round(bsim.slingshot.pullRatio * 100)}%) · Release`
            : 'Glider Airborne!';
    } else if (bsim.automaton) {
      builderObjectiveText = bsim.automaton.headDetached
        ? 'Head Detached!'
        : 'Knock Head to Floor';
    } else if (bsim.button) {
      builderObjectiveText = bsim.button.pressed
        ? 'Button Pressed!'
        : 'Push Red Button';
    } else if (bsim.ballsTotal > 0) {
      builderObjectiveText = `Parcels ${bsim.ballsSpawned}/${bsim.ballsTotal} → Catcher`;
    } else if (bsim.endGoesLeft) {
      builderObjectiveText = 'Drop Right → Drive Left';
    } else if (bsim.enginePowerTotal === 0) {
      builderObjectiveText = 'Coast to Finish (0 Engines)';
    } else {
      builderObjectiveText = 'Reach Finish Flag';
    }
  }

  return {
    elapsedSec: tel.elapsedSec,
    gearsCollected: tel.gearsCollected,
    totalGears: tel.totalGears,
    enemiesDestroyed: tel.enemiesDestroyed,
    enemiesTarget: tel.enemiesTarget,
    surviveRequiredSec: tel.surviveRequiredSec,
    hasBoss: tel.hasBoss,
    bossHpPercent: tel.bossHpPercent,
    routeCrossed: tel.routeCrossed,
    beastActive: tel.beastActive,
    beastDefeated: tel.beastDefeated,
    beastHpPercent: tel.beastHpPercent,
    beastPhase: tel.beastPhase,
    beastStateLabel: tel.beastStateLabel,
    bossGateOpen: tel.bossGateOpen,
    princessRescued: tel.princessRescued,
    requiredBarriersDestroyed: tel.requiredBarriersDestroyed,
    totalRequiredBarriers: tel.totalRequiredBarriers,
    targetDestroyed: tel.targetDestroyed,
    cockpitHpPercent: tel.cockpitHpPercent,
    fuelPercent: tel.fuelPercent,
    infiniteFuel: tel.infiniteFuel,
    cargoIntegrity: tel.cargoIntegrity,
    zoneHoldTimer: tel.zoneHoldTimer,
    zoneHoldRequired: tel.zoneHoldRequired,
    zoneHoldProgress: tel.zoneHoldProgress,
    inGoalZone: tel.inGoalZone,
    goalStatusHint: tel.goalStatusHint,
    currentSandboxZone: tel.currentSandboxZone,
    upsideDownStuck: tel.upsideDownStuck,
    hasBooster: world.vehicle.boosterCount > 0,
    hasHoverFan: world.vehicle.hoverFanCount > 0,
    hasHopper: world.vehicle.hopperCount > 0,
    hasLauncher: world.vehicle.launcherCount > 0,
    hasCargo: world.cargo.active,
    hasTarget: world.targetCore !== null,
    partCount: tel.partCount,
    builderObjectiveText,
    hasSlingshot: Boolean(bsim?.slingshot),
    slingshotState: bsim?.slingshot?.state ?? null,
    builderEnginePower: bsim?.enginePowerTotal ?? 0,
  };
}

interface RunResultSummary {
  levelId: number;
  elapsedSec: number;
  partCount: number;
  cargoIntegrity: number;
  fuelPercent: number;
  sweeperHits: number;
  achievements: LevelAchievements;
  pointsAwarded: number;
  failureReason: string | null;
}

let partIdCounter = 1;
function nextPartId(): string {
  partIdCounter += 1;
  return `p_${Date.now().toString(36)}_${partIdCounter}`;
}

function cloneBlankBlueprint(levelId: number): BlueprintPart[] {
  const level = getLevelById(levelId);
  // Builder Challenges unsaved courses start with a clean empty workbench grid!
  if (level.campaignId === 'builder') {
    return [];
  }
  const starterCockpit = level.starterBlueprint.find(
    (p) => p.type === 'cockpit',
  );
  if (starterCockpit) {
    return [
      {
        ...starterCockpit,
        id: nextPartId(),
      },
    ];
  }
  const {cols, rows} = getLevelGridSize(level);
  return [
    {
      id: nextPartId(),
      type: 'cockpit',
      col: Math.floor(cols / 2) - 2,
      row: Math.floor(rows / 2) - 2,
      rotation: 0,
    },
  ];
}

function cloneStarterBlueprint(levelId: number): BlueprintPart[] {
  const level = getLevelById(levelId);
  return level.starterBlueprint.map((p) => ({
    ...p,
    id: nextPartId(),
  }));
}

function loadPersistedProgress(): PersistedProgress {
  const fallback: PersistedProgress = {
    gridVersion: 2,
    unlockedLevel: TOTAL_LEVELS,
    blueprints: {},
    achievements: {},
    reducedMotion: false,
    seenAutoPreview: {},
  };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedProgress>;
    const needsMigration = parsed.gridVersion !== 2;

    const rawBlueprints =
      parsed.blueprints && typeof parsed.blueprints === 'object'
        ? parsed.blueprints
        : {};
    const migratedBlueprints: Record<number, BlueprintPart[]> = {};

    for (const [key, list] of Object.entries(rawBlueprints)) {
      const lvlId = Number(key);
      if (!Number.isFinite(lvlId) || !Array.isArray(list) || list.length === 0) {
        continue;
      }
      migratedBlueprints[lvlId] = needsMigration
        ? migrateLegacyPartsV1ToV2(list as BlueprintPart[])
        : (list as BlueprintPart[]);
    }

    const result: PersistedProgress = {
      gridVersion: 2,
      unlockedLevel: TOTAL_LEVELS,
      blueprints: migratedBlueprints,
      achievements:
        parsed.achievements && typeof parsed.achievements === 'object'
          ? parsed.achievements
          : {},
      reducedMotion: Boolean(parsed.reducedMotion),
      seenAutoPreview:
        parsed.seenAutoPreview && typeof parsed.seenAutoPreview === 'object'
          ? parsed.seenAutoPreview
          : {},
    };

    if (needsMigration) {
      savePersistedProgress(result);
    }
    return result;
  } catch {
    return fallback;
  }
}

function savePersistedProgress(progress: PersistedProgress): void {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({...progress, gridVersion: 2}),
    );
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function hasSeenBuildGuideThisSession(): boolean {
  try {
    return window.sessionStorage.getItem(BUILD_GUIDE_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

function markBuildGuideSeenThisSession(): void {
  try {
    window.sessionStorage.setItem(BUILD_GUIDE_SESSION_KEY, '1');
  } catch {
    // Ignore sessionStorage errors
  }
}

function GeometricEyeIcon({size = 18}: {size?: number}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.3"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true">
      <path d="M2.5 12C5 7.2 8.2 5 12 5s7 2.2 9.5 7c-2.5 4.8-5.7 7-9.5 7s-7-2.2-9.5-7Z" />
      <circle cx="12" cy="12" r="3.2" />
      <circle cx="12" cy="12" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}

function CourseSchematicCanvas({
  level,
  assets,
  compact = false,
}: {
  level: LevelDefinition;
  assets: Record<string, HTMLImageElement | null>;
  compact?: boolean;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const mapCanvasRef = useRef<HTMLCanvasElement>(null);
  const [dims, setDims] = useState({w: 620, h: 240});

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const sync = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 40 && r.height > 40) {
        setDims({w: Math.floor(r.width), h: Math.floor(r.height)});
      }
    };
    sync();
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(sync);
      ro.observe(el);
    }
    window.addEventListener('resize', sync);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', sync);
    };
  }, []);

  useEffect(() => {
    const c = mapCanvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    prepareCanvas(ctx, dims.w, dims.h);
    renderCourseSchematicMap(ctx, assets, level, dims.w, dims.h);
  }, [level, assets, dims.w, dims.h]);

  return (
    <div
      ref={wrapRef}
      aria-hidden={compact || undefined}
      className={`${compact ? 'h-[112px] [@media(max-height:460px)]:h-[84px]' : 'h-[210px] sm:h-[250px] [@media(max-height:450px)]:h-[145px]'} w-full rounded-xl border border-[#31555A] overflow-hidden bg-[#081E20]`}>
      <canvas
        ref={mapCanvasRef}
        className="w-full h-full block"
        aria-label={`Course schematic map for ${level.name}`}
      />
    </div>
  );
}

/**
 * TRUE RELATIVE PROPORTION PALETTE THUMBNAIL CANVAS:
 * Uses ONE shared `pxPerFineCell` across the entire sheet (NO per-item fit-to-tile stretch!)
 * with subtle reference fine-grid ticks behind each centered part so 1×1 vs 2×2 vs 4×4 vs 6×1 vs 8×1
 * proportions are immediately clear at a glance.
 */
function PartThumbnailCanvas({
  type,
  variant,
  assets,
  pxPerFineCell = 9,
  width = 72,
  height = 56,
}: {
  type: PartType;
  variant?: PartVariant;
  assets: Record<string, HTMLImageElement | null>;
  pxPerFineCell?: number;
  width?: number;
  height?: number;
}) {
  const thumbRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const c = thumbRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    prepareCanvas(ctx, width, height);
    ctx.clearRect(0, 0, width, height);

    const cx = width * 0.5;
    const cy = height * 0.5;

    // Subtle faint reference fine-grid ticks centered behind the part
    ctx.save();
    ctx.strokeStyle = 'rgba(31, 36, 43, 0.08)';
    ctx.lineWidth = 1;
    const halfCols = Math.ceil(width / (2 * pxPerFineCell));
    const halfRows = Math.ceil(height / (2 * pxPerFineCell));
    ctx.beginPath();
    for (let i = -halfCols; i <= halfCols; i++) {
      const gx = Math.round(cx + i * pxPerFineCell) + 0.5;
      ctx.moveTo(gx, 2);
      ctx.lineTo(gx, height - 2);
    }
    for (let j = -halfRows; j <= halfRows; j++) {
      const gy = Math.round(cy + j * pxPerFineCell) + 0.5;
      ctx.moveTo(2, gy);
      ctx.lineTo(width - 2, gy);
    }
    ctx.stroke();
    ctx.restore();

    // ONE uniform scale across EVERY part on the sheet: pxPerFineCell / 14
    const worldFinePx = MAJOR_CELL_PX / 4; // 14
    const scale = pxPerFineCell / worldFinePx;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    if (type === 'cargo_tray') {
      ctx.translate(0, 5);
    }
    drawPartVisual(ctx, assets, type, {
      variant,
      rotationDeg: 0,
      wheelSpin: 0,
      showWheelStrut: false,
      showBoosterArrow: false,
      showLoadedCell: type === 'cargo_tray',
      boosting: false,
      timeSec: 0,
      reducedMotion: true,
      renderSize: pxPerFineCell * 4,
    });
    ctx.restore();
  }, [type, variant, assets, pxPerFineCell, width, height]);

  return (
    <canvas
      ref={thumbRef}
      width={width}
      height={height}
      className="w-full h-full object-contain block pointer-events-none"
      aria-hidden="true"
    />
  );
}

/**
 * 1:1 Drag-from-Palette Ghost Preview matching the exact live workbench `fineCellSize`!
 */
function DragGhostPreviewCanvas({
  type,
  variant,
  rotation,
  fineCellSize,
  assets,
}: {
  type: PartType;
  variant?: PartVariant;
  rotation: RotationDeg;
  fineCellSize: number;
  assets: Record<string, HTMLImageElement | null>;
}) {
  const dragRef = useRef<HTMLCanvasElement>(null);
  const fp = getPartFootprint(type, variant, rotation);
  const pad = 10;
  const w = Math.max(24, Math.ceil(fp.w * fineCellSize + pad * 2));
  const h = Math.max(24, Math.ceil(fp.h * fineCellSize + pad * 2));

  useEffect(() => {
    const c = dragRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    prepareCanvas(ctx, w, h);
    ctx.clearRect(0, 0, w, h);

    const scale = fineCellSize / (MAJOR_CELL_PX / 4);
    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    ctx.scale(scale, scale);
    drawPartVisual(ctx, assets, type, {
      variant,
      rotationDeg: rotation,
      showWheelStrut: false,
      showBoosterArrow: type === 'booster' || type === 'launcher',
      alpha: 0.85,
      renderSize: fineCellSize * 4,
    });
    ctx.restore();
  }, [type, variant, rotation, fineCellSize, assets, w, h]);

  return (
    <canvas
      ref={dragRef}
      width={w}
      height={h}
      style={{width: w, height: h}}
      className="block pointer-events-none"
      aria-hidden="true"
    />
  );
}

const GiftWorkshop = lazy(() => import('./GiftWorkshop'));

export default function App() {
  const buildCanvasRef = useRef<HTMLCanvasElement>(null);
  const buildContainerRef = useRef<HTMLDivElement>(null);
  const buildSizeRef = useRef({w: 720, h: 460});

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stepperRef = useRef<ReturnType<typeof createFixedStepper>>();
  const isMobile = useIsMobile();

  const leftPanelRef = useRef<HTMLElement>(null);
  const rightPanelRef = useRef<HTMLElement>(null);
  const reqBarRef = useRef<HTMLDivElement>(null);
  const eyeBtnRef = useRef<HTMLButtonElement>(null);
  const startDriveBtnRef = useRef<HTMLButtonElement>(null);

  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth : 1280,
  );
  const isNarrowBuildViewport = viewportWidth < 900;
  const [leftRailOpen, setLeftRailOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 900 : true,
  );
  const [rightRailOpen, setRightRailOpen] = useState(true);
  const prevNarrowRef = useRef(isNarrowBuildViewport);

  // --- PLAYGROUND SDK INTEGRATION ---
  const {sdk, isReady} = usePlayground();
  const [exitChat] = useRpc<Record<string, unknown>, void>('ExitChat');

  // --- ASSETS ---
  const {assets, isReady: assetsReady} = useAssets(ASSETS_MANIFEST);

  const canvasWidth = getConfig('baseCanvasWidth') as number;
  const canvasHeight = getConfig('baseCanvasHeight') as number;

  const resetStepperClock = useCallback(() => {
    const stepMs = getConfig('stepMs') as number;
    const maxSubSteps = Math.min(4, getConfig('maxSubSteps') as number);
    stepperRef.current = createFixedStepper(stepMs, maxSubSteps);
  }, []);

  if (!stepperRef.current) {
    const stepMs = getConfig('stepMs') as number;
    const maxSubSteps = Math.min(4, getConfig('maxSubSteps') as number);
    stepperRef.current = createFixedStepper(stepMs, maxSubSteps);
  }

  useEffect(() => {
    const linkId = 'odd-machines-fonts';
    if (!document.getElementById(linkId)) {
      const link = document.createElement('link');
      link.id = linkId;
      link.rel = 'stylesheet';
      link.href =
        'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@500;600&family=Nunito+Sans:wght@400;500;600;700&display=swap';
      document.head.appendChild(link);
    }
    gameAudio.setVolume(getConfig('defaultSfxVolume') as number);
  }, []);

  // --- PERSISTED LOCAL PROGRESS ---
  const [progress, setProgress] = useState<PersistedProgress>(() =>
    loadPersistedProgress(),
  );
  const progressRef = useRef(progress);
  progressRef.current = progress;

  const updateProgress = useCallback(
    (updater: (prev: PersistedProgress) => PersistedProgress) => {
      setProgress((prev) => {
        const next = updater(prev);
        savePersistedProgress(next);
        return next;
      });
    },
    [],
  );

  // --- FOUR-SCREEN FLOW, 3-TAB CAMPAIGN & MODAL STATE ---
  const [startScreenView, setStartScreenView] =
    useState<StartScreenView>('LANDING');
  const startScreenViewRef = useRef(startScreenView);
  startScreenViewRef.current = startScreenView;

  const [activeCampaignId, setActiveCampaignId] =
    useState<CampaignId>('odd_machines');

  const [playPhase, setPlayPhase] = useState<PlayPhase>('BUILD');
  const playPhaseRef = useRef(playPhase);
  playPhaseRef.current = playPhase;

  const [activeBuildTab, setActiveBuildTab] = useState<BuildPartTab>('blocks');
  const [buildMode, setBuildMode] = useState<BuildInteractionMode>('place');
  const buildModeRef = useRef(buildMode);
  buildModeRef.current = buildMode;

  const [buildZoom, setBuildZoom] = useState(1);
  const buildZoomRef = useRef(buildZoom);
  buildZoomRef.current = buildZoom;

  const [buildPan, setBuildPan] = useState({x: 0, y: 0});
  const buildPanRef = useRef(buildPan);
  buildPanRef.current = buildPan;

  const [sandboxBounds, setSandboxBounds] = useState<WorkbenchGridBounds>(() => {
    const lvl = getLevelById(201);
    const saved = progress.blueprints[201];
    const base = getInitialGridBounds(lvl);
    return saved && saved.length > 0 ? expandBoundsForParts(base, saved) : base;
  });
  const sandboxBoundsRef = useRef(sandboxBounds);
  sandboxBoundsRef.current = sandboxBounds;

  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const [isMapPreviewOpen, setIsMapPreviewOpen] = useState(false);
  const [isBuildGuideOpen, setIsBuildGuideOpen] = useState(false);
  const [isGiftWorkshopOpen, setIsGiftWorkshopOpen] = useState(() => new URLSearchParams(window.location.search).has('room'));
  const giftWorkshopOpenRef = useRef(isGiftWorkshopOpen);
  giftWorkshopOpenRef.current = isGiftWorkshopOpen;
  const [giftRoomCode, setGiftRoomCode] = useState(() => new URLSearchParams(window.location.search).get('room') ?? '');
  const [pendingMachineGift, setPendingMachineGift] = useState<{level: number; parts: BlueprintPart[]} | null>(null);

  const mapDialogRef = useRef<HTMLDivElement>(null);
  const buildGuideDialogRef = useRef<HTMLDivElement>(null);
  useOverlayFocusNavigation(mapDialogRef, isMapPreviewOpen);
  useOverlayFocusNavigation(buildGuideDialogRef, isBuildGuideOpen);
  const [guideDismissedInSession, setGuideDismissedInSession] = useState(() =>
    hasSeenBuildGuideThisSession(),
  );

  const [isGameMenuOpen, setIsGameMenuOpen] = useState(false);
  const [isHowToPlayOpen, setIsHowToPlayOpen] = useState(false);
  const [isLandingSettingsOpen, setIsLandingSettingsOpen] = useState(false);
  const [isBlueprintModalOpen, setIsBlueprintModalOpen] = useState(false);
  const [blueprintModalTab, setBlueprintModalTab] = useState<
    'export' | 'import'
  >('export');
  const [importJsonText, setImportJsonText] = useState('');
  const [blueprintFeedback, setBlueprintFeedback] = useState<{
    kind: 'success' | 'error';
    message: string;
  } | null>(null);

  const [paletteDragVisual, setPaletteDragVisual] = useState<{
    type: PartType;
    variant?: PartVariant;
    x: number;
    y: number;
    cellSize: number;
  } | null>(null);
  const exportTextareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const moreMenuRef = useRef<HTMLDivElement>(null);

  const [isMusicMuted, setIsMusicMuted] = useState(false);
  const [isSfxMuted, setIsSfxMuted] = useState(false);
  const [assistOn, setAssistOn] = useState(false);
  const [showCoM, setShowCoM] = useState(false);

  const isMoreMenuOpenRef = useRef(isMoreMenuOpen);
  isMoreMenuOpenRef.current = isMoreMenuOpen;
  const isGameMenuOpenRef = useRef(isGameMenuOpen);
  isGameMenuOpenRef.current = isGameMenuOpen;
  const isHowToPlayOpenRef = useRef(isHowToPlayOpen);
  isHowToPlayOpenRef.current = isHowToPlayOpen;
  const isLandingSettingsOpenRef = useRef(isLandingSettingsOpen);
  isLandingSettingsOpenRef.current = isLandingSettingsOpen;
  const isBlueprintModalOpenRef = useRef(isBlueprintModalOpen);
  isBlueprintModalOpenRef.current = isBlueprintModalOpen;
  const isMapPreviewOpenRef = useRef(isMapPreviewOpen);
  isMapPreviewOpenRef.current = isMapPreviewOpen;
  const isBuildGuideOpenRef = useRef(isBuildGuideOpen);
  isBuildGuideOpenRef.current = isBuildGuideOpen;
  const assistOnRef = useRef(assistOn);
  assistOnRef.current = assistOn;
  const showCoMRef = useRef(showCoM);
  showCoMRef.current = showCoM;

  // --- TOUCH STATE (strictly via TouchControls.tsx, no useIsMobile gating) ---
  const touchRef = useRef(createTouchState());
  const showTouchControls = useTouchMode(touchRef);

  // Do not remove: Playground save/resume
  const {initialLevel, initialScore, persistenceEnabled, autoStartPending} =
    usePlaygroundResume({
      isReady,
      assetsReady,
      onAutoStart: () => {
        if (gameStateRef.current.status === 'START') {
          initGame();
        }
      },
    });

  const resolvedInitial = findLevelById(initialLevel);
  const startLevel = resolvedInitial
    ? resolvedInitial.id
    : Math.min(Math.max(1, initialLevel), TOTAL_LEVELS);
  const startScore = initialScore;

  const levelStartScoreRef = useRef(startScore);
  const prevLevelRef = useRef(startLevel);
  const runWonRef = useRef(false);

  const [gameState, setGameState] = useState<GameState>({
    status: 'START',
    score: startScore,
    level: startLevel,
  });

  const gameStateRef = useRef(gameState);
  gameStateRef.current = gameState;

  useTouchReset(
    touchRef,
    `${gameState.status}-${playPhase}`,
    showTouchControls,
    isGameMenuOpen,
  );

  useEffect(() => {
    if (gameState.level !== prevLevelRef.current) {
      prevLevelRef.current = gameState.level;
      levelStartScoreRef.current = gameStateRef.current.score;
    }
  }, [gameState.level]);

  useEffect(() => {
    if (gameState.status === 'VICTORY') {
      runWonRef.current = true;
    }
  }, [gameState.status]);

  useEffect(() => {
    if (gameState.status === 'GAME_OVER') {
      gameAudio.playDefeatMotif();
    } else if (
      gameState.status === 'VICTORY' ||
      gameState.status === 'LEVEL_COMPLETE'
    ) {
      gameAudio.playVictoryFanfare();
    }
  }, [gameState.status]);

  useEffect(() => {
    const canHandleBackKey =
      gameState.status !== 'START' || startScreenView === 'LEVEL_SELECT';
    (window as CustomWindow).canHandleBackKey = canHandleBackKey;
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(
        {
          type: 'PLAYGROUND_CAN_HANDLE_BACK_KEY',
          value: canHandleBackKey,
        },
        '*',
      );
    }
  }, [gameState.status, startScreenView]);

  const inputRef = useInput(canvasRef, true, {
    width: canvasWidth,
    height: canvasHeight,
  });

  // --- WORKBENCH BLUEPRINT & HISTORY STATE ---
  const [blueprint, setBlueprint] = useState<BlueprintPart[]>(() => {
    const saved = progress.blueprints[startLevel];
    if (saved && saved.length > 0) return saved;
    return cloneBlankBlueprint(startLevel);
  });
  const blueprintRef = useRef(blueprint);
  blueprintRef.current = blueprint;
  const blueprintDirtyRef = useRef(false);
  const autoTriggeredGuideRef = useRef(false);

  const [undoStack, setUndoStack] = useState<BlueprintPart[][]>([]);
  const [redoStack, setRedoStack] = useState<BlueprintPart[][]>([]);
  const [selectedPartId, setSelectedPartId] = useState<string | null>(null);
  const [activeTool, setActiveTool] = useState<{
    type: PartType;
    variant?: PartVariant;
  }>({type: 'beam', variant: 'plain'});
  const [toolRotation, setToolRotation] = useState<RotationDeg>(0);
  const [validationToast, setValidationToast] = useState<string | null>(null);

  const selectedPartIdRef = useRef(selectedPartId);
  selectedPartIdRef.current = selectedPartId;
  const activeToolRef = useRef(activeTool);
  activeToolRef.current = activeTool;
  const toolRotationRef = useRef(toolRotation);
  toolRotationRef.current = toolRotation;

  // --- LIVE SIMULATION & TELEMETRY STATE ---
  const worldRef = useRef<PhysicsWorldState | null>(null);
  const timeSecRef = useRef(0);
  const resolvedGhostRef = useRef<ResolvedPlacement | null>(null);
  const dragPartRef = useRef<{
    partId: string;
    origCol: number;
    origRow: number;
    grabOffCol: number;
    grabOffRow: number;
    moved: boolean;
  } | null>(null);
  const panDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origPanX: number;
    origPanY: number;
  } | null>(null);
  const paletteDragRef = useRef<{
    type: PartType;
    variant?: PartVariant;
    pointerId: number;
    startX: number;
    startY: number;
    active: boolean;
  } | null>(null);
  const hudSyncAccumRef = useRef(0);
  const keysHeldRef = useRef({
    left: false,
    right: false,
    boost: false,
    up: false,
    space: false,
    spaceJustPressed: false,
    hopTapped: false,
    fireTapped: false,
  });

  const dismissBuildGuide = useCallback(() => {
    setIsBuildGuideOpen(false);
    setGuideDismissedInSession(true);
    markBuildGuideSeenThisSession();
  }, []);

  const clearAllInputs = useCallback(() => {
    keysHeldRef.current = {
      left: false,
      right: false,
      boost: false,
      up: false,
      space: false,
      spaceJustPressed: false,
      hopTapped: false,
      fireTapped: false,
    };
    if (inputRef.current) {
      inputRef.current.actions = {
        left: false,
        right: false,
        up: false,
        down: false,
        confirm: false,
        cancel: false,
        tap: false,
      };
      inputRef.current.pointer.down = false;
    }
    Object.assign(touchRef.current, {
      stickX: 0,
      stickY: 0,
      stickActive: false,
      held: {},
      taps: {},
    });
    dragPartRef.current = null;
    panDragRef.current = null;
    paletteDragRef.current = null;
    resolvedGhostRef.current = null;
    setPaletteDragVisual(null);
  }, [inputRef]);

  useEffect(() => {
    resetStepperClock();
    clearAllInputs();
  }, [
    gameState.status,
    startScreenView,
    playPhase,
    isGameMenuOpen,
    isHowToPlayOpen,
    isLandingSettingsOpen,
    isBlueprintModalOpen,
    isMapPreviewOpen,
    isBuildGuideOpen,
    isGiftWorkshopOpen,
    resetStepperClock,
    clearAllInputs,
  ]);

  const [hudTelemetry, setHudTelemetry] = useState<HudTelemetrySnapshot>({
    elapsedSec: 0,
    gearsCollected: 0,
    totalGears: 0,
    enemiesDestroyed: 0,
    enemiesTarget: 0,
    surviveRequiredSec: 0,
    hasBoss: false,
    bossHpPercent: 0,
    routeCrossed: false,
    beastActive: false,
    beastDefeated: false,
    beastHpPercent: 0,
    beastPhase: 1,
    beastStateLabel: null,
    bossGateOpen: false,
    princessRescued: false,
    requiredBarriersDestroyed: 0,
    totalRequiredBarriers: 0,
    targetDestroyed: true,
    cockpitHpPercent: 100,
    fuelPercent: 100,
    infiniteFuel: false,
    cargoIntegrity: 100,
    zoneHoldTimer: 0,
    zoneHoldRequired: 1,
    zoneHoldProgress: 0,
    inGoalZone: false,
    goalStatusHint: null,
    currentSandboxZone: null,
    upsideDownStuck: false,
    hasBooster: false,
    hasHoverFan: false,
    hasHopper: false,
    hasLauncher: false,
    hasCargo: false,
    hasTarget: false,
    partCount: 0,
    builderObjectiveText: null,
    hasSlingshot: false,
    slingshotState: null,
    builderEnginePower: 0,
  });

  const [runResult, setRunResult] = useState<RunResultSummary | null>(null);

  const currentLevel = useMemo(
    () => getLevelById(gameState.level),
    [gameState.level],
  );
  const validation = useMemo(
    () => validateBlueprint(blueprint, currentLevel),
    [blueprint, currentLevel],
  );

  const inventoryStats = useMemo(() => {
    const stats: Partial<
      Record<
        PartType,
        {used: number; cap: number; remaining: number; over: boolean; unlimited: boolean}
      >
    > = {};
    const unlimited = Boolean(currentLevel.unlimitedInventory);
    for (const type of PART_ORDER) {
      const cap =
        unlimited && type !== 'cockpit'
          ? Infinity
          : (currentLevel.inventory[type] ?? 0);
      const used = blueprint.filter((p) => p.type === type).length;
      stats[type] = {
        used,
        cap,
        remaining: unlimited && type !== 'cockpit' ? Infinity : Math.max(0, cap - used),
        over: !unlimited && used > cap,
        unlimited: unlimited && type !== 'cockpit',
      };
    }
    return stats;
  }, [blueprint, currentLevel]);

  const requirementItems = useMemo(() => {
    if (currentLevel.campaignId === 'builder' && currentLevel.builderData) {
      const req = currentLevel.builderData.requirements;
      const items: {
        partType: PartType;
        label: string;
        minCount: number;
        have: number;
        met: boolean;
        prohibited?: boolean;
      }[] = [];

      const blockCount = blueprint.filter((p) => p.type === 'bc_block').length;
      const wheelCount = blueprint.filter((p) => p.type === 'bc_wheel').length;
      const engineCount = blueprint.filter((p) => p.type === 'bc_engine').length;
      const otherCount = blueprint.filter((p) =>
        Boolean(getBcOtherSpec(p.type)),
      ).length;

      if (req.blocks >= 0) {
        items.push({
          partType: 'bc_block',
          label: 'Blocks',
          minCount: req.blocks,
          have: blockCount,
          met: req.blocks === 0 ? blockCount === 0 : blockCount >= req.blocks,
          prohibited: req.blocks === 0,
        });
      }
      if (req.wheels >= 0) {
        items.push({
          partType: 'bc_wheel',
          label: 'Wheels',
          minCount: req.wheels,
          have: wheelCount,
          met: req.wheels === 0 ? wheelCount === 0 : wheelCount >= req.wheels,
          prohibited: req.wheels === 0,
        });
      }
      if (req.engines >= 0) {
        items.push({
          partType: 'bc_engine',
          label: 'Engines',
          minCount: req.engines,
          have: engineCount,
          met:
            req.engines === 0 ? engineCount === 0 : engineCount >= req.engines,
          prohibited: req.engines === 0,
        });
      }
      if (req.other > 0) {
        items.push({
          partType: 'bc_booster',
          label: 'Other',
          minCount: req.other,
          have: otherCount,
          met: otherCount >= req.other,
        });
      }
      return items;
    }

    const labelForPart = (partType: PartType, fallback: string) => {
      switch (partType) {
        case 'beam':
          return 'Blocks';
        case 'wheel':
          return 'Wheels';
        case 'booster':
          return 'Engines';
        case 'cargo_tray':
          return 'Tray';
        case 'heavy_ram':
          return 'Ram';
        case 'spike':
          return 'Spikes';
        default:
          return fallback;
      }
    };
    return currentLevel.buildRequirements
      .filter((req) => req.partType !== 'cockpit')
      .map((req) => {
        let have = blueprint.filter((p) => p.type === req.partType).length;
        if (currentLevel.fullPartKit) {
          if (req.partType === 'wheel') {
            have += blueprint.filter((p) => p.type === 'bc_wheel').length;
          } else if (req.partType === 'beam') {
            have += blueprint.filter(
              (p) =>
                p.type === 'bc_block' ||
                p.type === 'heavy_ram' ||
                p.type === 'elastic_strut' ||
                p.type === 'ballast' ||
                p.type === 'bc_steed' ||
                p.type === 'bc_guard',
            ).length;
          }
        }
        return {
          ...req,
          label: labelForPart(req.partType, req.label),
          have,
          met: have >= req.minCount,
          prohibited: false,
        };
      });
  }, [blueprint, currentLevel]);

  const isExpandableLevel = useCallback(
    (lvl: Pick<LevelDefinition, 'isSandbox' | 'expandableWorkbench'>) =>
      Boolean(lvl.isSandbox || lvl.expandableWorkbench),
    [],
  );

  const syncSandboxBoundsForParts = useCallback(
    (
      parts: BlueprintPart[],
      level: LevelDefinition,
      extraRect?: {col: number; row: number; w: number; h: number} | null,
      resetBase = false,
    ) => {
      if (!level.isSandbox && !level.expandableWorkbench) return;
      const base = resetBase
        ? getInitialGridBounds(level)
        : sandboxBoundsRef.current;
      const next = expandBoundsForParts(base, parts, extraRect);
      if (
        next.minCol !== sandboxBoundsRef.current.minCol ||
        next.maxCol !== sandboxBoundsRef.current.maxCol ||
        next.minRow !== sandboxBoundsRef.current.minRow ||
        next.maxRow !== sandboxBoundsRef.current.maxRow
      ) {
        sandboxBoundsRef.current = next;
        setSandboxBounds(next);
      }
    },
    [],
  );

  const expandSandboxBoundsForViewport = useCallback(
    (panX: number, panY: number, zoom: number) => {
      const lvl = getLevelById(gameStateRef.current.level);
      if (!lvl.isSandbox && !lvl.expandableWorkbench) return;
      const {w, h} = buildSizeRef.current;
      if (w <= 0 || h <= 0) return;
      const curr = sandboxBoundsRef.current;
      const layout = computeBuildGridLayout(w, h, lvl, zoom, panX, panY, curr);
      const visMinCol = (0 - layout.originX) / layout.cellSize;
      const visMaxCol = (w - layout.originX) / layout.cellSize;
      const visMinRow = (0 - layout.originY) / layout.cellSize;
      const visMaxRow = (h - layout.originY) / layout.cellSize;

      let {minCol, maxCol, minRow, maxRow} = curr;
      const step = SANDBOX_EXPAND_STEP;
      const margin = 4;
      if (visMinCol - margin < minCol) {
        minCol -= Math.ceil((minCol - (visMinCol - margin)) / step) * step;
      }
      if (visMaxCol + margin > maxCol) {
        maxCol += Math.ceil((visMaxCol + margin - maxCol) / step) * step;
      }
      if (visMinRow - margin < minRow) {
        minRow -= Math.ceil((minRow - (visMinRow - margin)) / step) * step;
      }
      if (visMaxRow + margin > maxRow) {
        maxRow += Math.ceil((visMaxRow + margin - maxRow) / step) * step;
      }
      if (
        minCol !== curr.minCol ||
        maxCol !== curr.maxCol ||
        minRow !== curr.minRow ||
        maxRow !== curr.maxRow
      ) {
        const next = {minCol, maxCol, minRow, maxRow};
        sandboxBoundsRef.current = next;
        setSandboxBounds(next);
      }
    },
    [],
  );

  const handleFitSandboxView = useCallback(() => {
    const lvl = getLevelById(gameStateRef.current.level);
    if (!lvl.isSandbox && !lvl.expandableWorkbench) return;
    const parts = blueprintRef.current;
    const base = getInitialGridBounds(lvl);
    const nextBounds = expandBoundsForParts(base, parts);
    sandboxBoundsRef.current = nextBounds;
    setSandboxBounds(nextBounds);

    const {w, h} = buildSizeRef.current;
    if (parts.length === 0 || w <= 0 || h <= 0) {
      setBuildZoom(1);
      buildZoomRef.current = 1;
      setBuildPan({x: 0, y: 0});
      buildPanRef.current = {x: 0, y: 0};
      return;
    }

    let pMinCol = Infinity;
    let pMaxCol = -Infinity;
    let pMinRow = Infinity;
    let pMaxRow = -Infinity;
    for (const p of parts) {
      const fp = getBlueprintPartFootprint(p);
      if (p.col < pMinCol) pMinCol = p.col;
      if (p.col + fp.w > pMaxCol) pMaxCol = p.col + fp.w;
      if (p.row < pMinRow) pMinRow = p.row;
      if (p.row + fp.h > pMaxRow) pMaxRow = p.row + fp.h;
    }

    const spanCols = Math.max(24, pMaxCol - pMinCol + 12);
    const spanRows = Math.max(16, pMaxRow - pMinRow + 10);
    const midCol = (pMinCol + pMaxCol) * 0.5;
    const midRow = (pMinRow + pMaxRow) * 0.5;

    const layoutAt1 = computeBuildGridLayout(w, h, lvl, 1, 0, 0, nextBounds);
    const targetCellSize = Math.min((w - 48) / spanCols, (h - 48) / spanRows);
    const fitZoom = clamp(
      Number(Math.min(1, targetCellSize / layoutAt1.cellSize).toFixed(2)),
      0.25,
      1.0,
    );
    const fitLayout = computeBuildGridLayout(w, h, lvl, fitZoom, 0, 0, nextBounds);
    const {cols: baseCols, rows: baseRows} = getLevelGridSize(lvl);
    const nextPan = {
      x: Math.round((baseCols * 0.5 - midCol) * fitLayout.cellSize),
      y: Math.round((baseRows * 0.5 - midRow) * fitLayout.cellSize),
    };

    setBuildZoom(fitZoom);
    buildZoomRef.current = fitZoom;
    setBuildPan(nextPan);
    buildPanRef.current = nextPan;
  }, []);

  const commitBlueprint = useCallback(
    (nextParts: BlueprintPart[], pushUndo = true) => {
      if (pushUndo) {
        const previousParts = blueprintRef.current;
        setUndoStack((prev) => [...prev.slice(-29), previousParts]);
        setRedoStack([]);
      }
      blueprintDirtyRef.current = true;
      setBlueprint(nextParts);
      blueprintRef.current = nextParts;
      setValidationToast(null);
      const lvlId = gameStateRef.current.level;
      syncSandboxBoundsForParts(nextParts, getLevelById(lvlId));
      updateProgress((prev) => ({
        ...prev,
        blueprints: {
          ...prev.blueprints,
          [lvlId]: nextParts,
        },
      }));
    },
    [updateProgress, syncSandboxBoundsForParts],
  );

  const loadLevelIntoWorkbench = useCallback((levelId: number) => {
    const lvl = getLevelById(levelId);
    const saved = progressRef.current.blueprints[lvl.id];
    const initialParts =
      saved && saved.length > 0
        ? saved.map((p) => ({...p}))
        : cloneBlankBlueprint(lvl.id);

    blueprintDirtyRef.current = false;
    setBlueprint(initialParts);
    blueprintRef.current = initialParts;
    if (lvl.isSandbox || lvl.expandableWorkbench) {
      const nextBounds = expandBoundsForParts(
        getInitialGridBounds(lvl),
        initialParts,
      );
      sandboxBoundsRef.current = nextBounds;
      setSandboxBounds(nextBounds);
    }
    setUndoStack([]);
    setRedoStack([]);
    setSelectedPartId(null);
    setToolRotation(0);
    setBuildMode('place');
    setBuildZoom(1);
    buildZoomRef.current = 1;
    setBuildPan({x: 0, y: 0});
    buildPanRef.current = {x: 0, y: 0};
    setValidationToast(null);
    setIsMoreMenuOpen(false);
    setIsMapPreviewOpen(false);
    setRunResult(null);
    setActiveBuildTab('blocks');
    setActiveCampaignId(lvl.campaignId);

    if (lvl.campaignId === 'builder') {
      setActiveTool({
        type: 'bc_block',
        variant: 'bc_yellow_bar',
      });
    } else {
      const defaultTool: PartType =
        lvl.unlimitedInventory || (lvl.inventory.beam ?? 0) > 0
          ? 'beam'
          : 'wheel';
      setActiveTool({
        type: defaultTool,
        variant:
          lvl.campaignId === 'contraption_trials_w1' && defaultTool === 'beam'
            ? 'yellow_plank'
            : getDefaultVariant(defaultTool),
      });
    }
    worldRef.current = null;
    setPlayPhase('BUILD');
  }, []);

  const persistActiveBlueprint = useCallback(
    (partsOverride?: BlueprintPart[], force = false) => {
      if (!force && !blueprintDirtyRef.current) return;
      const lvlId = gameStateRef.current.level;
      const lvl = getLevelById(lvlId);
      const activeParts = partsOverride ?? blueprintRef.current;
      if (!activeParts || (activeParts.length === 0 && lvl.campaignId !== 'builder')) return;
      const snapshot = activeParts.map((p) => ({...p}));
      blueprintRef.current = snapshot;
      setBlueprint(snapshot);
      updateProgress((prev) => ({
        ...prev,
        blueprints: {
          ...prev.blueprints,
          [lvlId]: snapshot,
        },
      }));
    },
    [updateProgress],
  );

  const launchMachine = useCallback(
    (partsOverride?: BlueprintPart[]) => {
      const lvl = getLevelById(gameStateRef.current.level);
      const activeParts = partsOverride ?? blueprintRef.current;
      const check = validateBlueprint(activeParts, lvl);
      if (!check.valid) {
        gameAudio.playErrorBuzz();
        setValidationToast(
          check.warnings[0] ?? 'Complete all requirements first.',
        );
        return;
      }
      persistActiveBlueprint(activeParts);
      setValidationToast(null);
      setRunResult(null);
      setIsMoreMenuOpen(false);
      setIsGameMenuOpen(false);
      setIsHowToPlayOpen(false);
      setIsLandingSettingsOpen(false);
      setIsBlueprintModalOpen(false);
      setIsMapPreviewOpen(false);
      setIsBuildGuideOpen(false);
      clearAllInputs();
      resetStepperClock();
      hudSyncAccumRef.current = 0;
      gameAudio.playConfirmSelect();

      const world = createPhysicsWorld(lvl, activeParts);
      worldRef.current = world;
      setHudTelemetry(snapshotFromWorld(world));
      setPlayPhase('DRIVE');
      setGameState((prev) => ({
        ...prev,
        status: 'PLAYING',
      }));
    },
    [persistActiveBlueprint, clearAllInputs, resetStepperClock],
  );

  // --- Core Game Lifecycle ---
  const startRun = useCallback(
    (levelId: number, score: number, launchDirectly = false) => {
      const resolvedLevel = getLevelById(levelId);
      const targetId = resolvedLevel.id;
      levelStartScoreRef.current = score;
      prevLevelRef.current = targetId;
      runWonRef.current = false;
      setActiveCampaignId(resolvedLevel.campaignId);
      setIsMoreMenuOpen(false);
      setIsGameMenuOpen(false);
      setIsHowToPlayOpen(false);
      setIsLandingSettingsOpen(false);
      setIsBlueprintModalOpen(false);
      setIsMapPreviewOpen(false);
      setRunResult(null);
      setValidationToast(null);
      clearAllInputs();
      resetStepperClock();
      hudSyncAccumRef.current = 0;

      setGameState((prev) => ({
        ...prev,
        status: 'PLAYING',
        level: targetId,
        score,
      }));

      if (sdk) {
        sdk.startGame();
      }

      if (launchDirectly) {
        const saved = progressRef.current.blueprints[targetId];
        const bp =
          targetId === gameStateRef.current.level &&
          blueprintRef.current.length > 0
            ? blueprintRef.current
            : saved && saved.length > 0
              ? saved
              : cloneBlankBlueprint(targetId);
        const check = validateBlueprint(bp, resolvedLevel);
        if (check.valid) {
          const world = createPhysicsWorld(resolvedLevel, bp);
          worldRef.current = world;
          setHudTelemetry(snapshotFromWorld(world));
          setPlayPhase('DRIVE');
          return;
        }
        setValidationToast(
          check.warnings[0] ?? 'Complete all requirements first.',
        );
      }

      loadLevelIntoWorkbench(targetId);
    },
    [sdk, loadLevelIntoWorkbench, clearAllInputs, resetStepperClock],
  );

  const initGame = useCallback(() => {
    if (persistenceEnabled && !runWonRef.current) {
      startRun(gameStateRef.current.level, levelStartScoreRef.current, false);
    } else {
      startRun(1, 0, false);
    }
  }, [startRun, persistenceEnabled]);

  const resetGame = useCallback(() => {
    const curr = getLevelById(gameStateRef.current.level);
    const firstInCampaign = getLevelsByCampaign(curr.campaignId)[0]?.id ?? 1;
    startRun(firstInCampaign, 0, false);
  }, [startRun]);

  const restartAttempt = useCallback(() => {
    startRun(gameStateRef.current.level, levelStartScoreRef.current, true);
  }, [startRun]);

  const returnToEditMachine = useCallback(() => {
    gameAudio.playCrispClick();
    const wasWon =
      gameStateRef.current.status === 'LEVEL_COMPLETE' ||
      gameStateRef.current.status === 'VICTORY';
    setIsMoreMenuOpen(false);
    setIsGameMenuOpen(false);
    setIsHowToPlayOpen(false);
    setIsLandingSettingsOpen(false);
    setIsBlueprintModalOpen(false);
    setIsMapPreviewOpen(false);
    setIsBuildGuideOpen(false);
    setValidationToast(null);
    setRunResult(null);
    clearAllInputs();
    resetStepperClock();
    worldRef.current = null;
    setPlayPhase('BUILD');
    setGameState((prev) => ({
      ...prev,
      status: 'PLAYING',
      score: wasWon ? prev.score : levelStartScoreRef.current,
    }));
  }, [clearAllInputs, resetStepperClock]);

  const openLevelSelectScreen = useCallback(() => {
    gameAudio.playCrispClick();
    if (gameStateRef.current.status !== 'START') {
      persistActiveBlueprint();
      const lvl = getLevelById(gameStateRef.current.level);
      setActiveCampaignId(lvl.campaignId);
    }
    setIsMoreMenuOpen(false);
    setIsGameMenuOpen(false);
    setIsHowToPlayOpen(false);
    setIsLandingSettingsOpen(false);
    setIsBlueprintModalOpen(false);
    setIsMapPreviewOpen(false);
    setIsBuildGuideOpen(false);
    setSelectedPartId(null);
    setValidationToast(null);
    setRunResult(null);
    clearAllInputs();
    resetStepperClock();
    worldRef.current = null;
    setStartScreenView('LEVEL_SELECT');
    setGameState((prev) => ({...prev, status: 'START'}));
  }, [persistActiveBlueprint, clearAllInputs, resetStepperClock]);

  const openLandingScreen = useCallback(() => {
    gameAudio.playCrispClick();
    setIsMoreMenuOpen(false);
    setIsGameMenuOpen(false);
    setIsHowToPlayOpen(false);
    setIsLandingSettingsOpen(false);
    setIsBlueprintModalOpen(false);
    setIsMapPreviewOpen(false);
    setIsBuildGuideOpen(false);
    setSelectedPartId(null);
    setValidationToast(null);
    setRunResult(null);
    clearAllInputs();
    resetStepperClock();
    worldRef.current = null;
    setStartScreenView('LANDING');
    setGameState((prev) => ({...prev, status: 'START'}));
  }, [clearAllInputs, resetStepperClock]);

  usePlaygroundGameLifecycle(gameState, sdk);

  const hasAutoplayed = useRef(false);
  useEffect(() => {
    if (
      !hasAutoplayed.current &&
      assetsReady &&
      new URLSearchParams(window.location.search).has('autoplay')
    ) {
      hasAutoplayed.current = true;
      startRun(1, 0, false);
    }
  }, [assetsReady, startRun]);

  // --- WORKBENCH ACTIONS ---
  const handleRotate = useCallback(() => {
    const lvl = getLevelById(gameStateRef.current.level);
    const {cols: gridCols, rows: gridRows} = getLevelGridSize(lvl);
    const selId = selectedPartIdRef.current;
    if (selId) {
      const target = blueprintRef.current.find((p) => p.id === selId);
      if (target && isPartRotatable(target.type, target.variant)) {
        const oldFp = getBlueprintPartFootprint(target);
        const nextRot = ((target.rotation + 90) % 360) as RotationDeg;
        const hasExplicit =
          typeof target.w === 'number' && typeof target.h === 'number';
        const nextW = hasExplicit
          ? target.h!
          : getPartFootprint(target.type, target.variant, nextRot).w;
        const nextH = hasExplicit
          ? target.w!
          : getPartFootprint(target.type, target.variant, nextRot).h;

        const cx = target.col + oldFp.w * 0.5;
        const cy = target.row + oldFp.h * 0.5;
        const isExp = Boolean(lvl.isSandbox || lvl.expandableWorkbench);
        const newCol = isExp
          ? Math.round(cx - nextW * 0.5)
          : clamp(Math.round(cx - nextW * 0.5), 0, gridCols - nextW);
        const newRow = isExp
          ? Math.round(cy - nextH * 0.5)
          : clamp(Math.round(cy - nextH * 0.5), 0, gridRows - nextH);

        const next = blueprintRef.current.map((p) =>
          p.id === selId
            ? {
                ...p,
                col: newCol,
                row: newRow,
                rotation: nextRot,
                ...(hasExplicit ? {w: nextW, h: nextH} : {}),
              }
            : p,
        );
        commitBlueprint(next, true);
        gameAudio.playCrispClick();
        return;
      }
    }
    setToolRotation((prev) => {
      const nextRot = ((prev + 90) % 360) as RotationDeg;
      if (
        resolvedGhostRef.current &&
        isPartRotatable(activeToolRef.current.type, activeToolRef.current.variant)
      ) {
        const g = resolvedGhostRef.current;
        const nextGhost = resolvePartPlacement(
          blueprintRef.current,
          lvl,
          activeToolRef.current.type,
          activeToolRef.current.variant,
          g.col + g.w * 0.5,
          g.row + g.h * 0.5,
          nextRot,
        );
        resolvedGhostRef.current = nextGhost;
        if (nextGhost.ok) {
          setValidationToast(null);
        }
      }
      return nextRot;
    });
    gameAudio.playCrispClick();
  }, [commitBlueprint]);

  const handleDeleteSelected = useCallback(() => {
    const selId = selectedPartIdRef.current;
    if (!selId) return;
    const next = blueprintRef.current.filter((p) => p.id !== selId);
    commitBlueprint(next, true);
    setSelectedPartId(null);
    gameAudio.playCrispClick();
  }, [commitBlueprint]);

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const last = undoStack[undoStack.length - 1];
    const current = blueprintRef.current;
    setUndoStack(undoStack.slice(0, -1));
    blueprintDirtyRef.current = true;
    setRedoStack((r) => [...r.slice(-29), current]);
    setBlueprint(last);
    blueprintRef.current = last;
    setValidationToast(null);
    const lvlId = gameStateRef.current.level;
    syncSandboxBoundsForParts(last, getLevelById(lvlId));
    updateProgress((p) => ({
      ...p,
      blueprints: {...p.blueprints, [lvlId]: last},
    }));
    gameAudio.playCrispClick();
  }, [undoStack, updateProgress, syncSandboxBoundsForParts]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    const current = blueprintRef.current;
    setRedoStack(redoStack.slice(0, -1));
    blueprintDirtyRef.current = true;
    setUndoStack((u) => [...u.slice(-29), current]);
    setBlueprint(next);
    blueprintRef.current = next;
    setValidationToast(null);
    const lvlId = gameStateRef.current.level;
    syncSandboxBoundsForParts(next, getLevelById(lvlId));
    updateProgress((p) => ({
      ...p,
      blueprints: {...p.blueprints, [lvlId]: next},
    }));
    gameAudio.playCrispClick();
  }, [redoStack, updateProgress, syncSandboxBoundsForParts]);

  const handleQuickBuild = useCallback(() => {
    const lvl = getLevelById(gameStateRef.current.level);
    const starter = cloneStarterBlueprint(lvl.id);
    if (lvl.isSandbox || lvl.expandableWorkbench) {
      syncSandboxBoundsForParts(starter, lvl, null, true);
      setBuildZoom(1);
      buildZoomRef.current = 1;
      setBuildPan({x: 0, y: 0});
      buildPanRef.current = {x: 0, y: 0};
    }
    commitBlueprint(starter, true);
    setSelectedPartId(null);
    setValidationToast(null);
    setBlueprintFeedback({
      kind: 'success',
      message:
        lvl.id === 6
          ? 'Loaded Beast Buster war machine! Previous build saved in Undo.'
          : `Loaded recommended starter build for ${lvl.name}. Previous build saved in Undo.`,
    });
    gameAudio.playConfirmSelect();
  }, [commitBlueprint, syncSandboxBoundsForParts]);

  const handleLoadSandboxTemplate = useCallback(
    (templateId: string) => {
      const tpl = SANDBOX_TEMPLATES.find((t) => t.id === templateId);
      if (!tpl) return;
      const parts: BlueprintPart[] = tpl.parts.map((p) => ({
        ...p,
        id: nextPartId(),
      }));
      const lvl = getLevelById(gameStateRef.current.level);
      syncSandboxBoundsForParts(parts, lvl, null, true);
      commitBlueprint(parts, true);
      setSelectedPartId(null);
      setValidationToast(null);
      setBuildZoom(1);
      buildZoomRef.current = 1;
      setBuildPan({x: 0, y: 0});
      buildPanRef.current = {x: 0, y: 0};
      gameAudio.playConfirmSelect();
    },
    [commitBlueprint, syncSandboxBoundsForParts],
  );

  const handleClearToCockpit = useCallback(() => {
    setValidationToast(null);
    const curr = blueprintRef.current;
    const lvl = getLevelById(gameStateRef.current.level);
    const blank = cloneBlankBlueprint(lvl.id);
    if (blank.length === 0) {
      if (curr.length === 0) {
        gameAudio.playCrispClick();
        return;
      }
      commitBlueprint([], true);
      setSelectedPartId(null);
      gameAudio.playCrispClick();
      return;
    }
    const anchor = blank[0];
    const alreadyCockpitOnly =
      curr.length === 1 &&
      curr[0].type === 'cockpit' &&
      curr[0].col === anchor.col &&
      curr[0].row === anchor.row &&
      curr[0].rotation === anchor.rotation;
    if (alreadyCockpitOnly) {
      gameAudio.playCrispClick();
      return;
    }
    if (lvl.isSandbox || lvl.expandableWorkbench) {
      syncSandboxBoundsForParts(blank, lvl, null, true);
    }
    commitBlueprint(blank, true);
    setSelectedPartId(null);
    gameAudio.playCrispClick();
  }, [commitBlueprint, syncSandboxBoundsForParts]);

  // --- KEYBOARD HANDLERS ---
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key;
      const code = e.code;

      if (key === 'Escape' || code === 'Escape') {
        e.preventDefault();
        if (giftWorkshopOpenRef.current) {
          setIsGiftWorkshopOpen(false);
          return;
        }
        if (isMoreMenuOpenRef.current) {
          setIsMoreMenuOpen(false);
          return;
        }
        if (isBuildGuideOpenRef.current) {
          dismissBuildGuide();
          return;
        }
        if (isMapPreviewOpenRef.current) {
          setIsMapPreviewOpen(false);
          return;
        }
        if (isBlueprintModalOpenRef.current) {
          setIsBlueprintModalOpen(false);
          return;
        }
        if (isHowToPlayOpenRef.current) {
          setIsHowToPlayOpen(false);
          return;
        }
        if (isLandingSettingsOpenRef.current) {
          setIsLandingSettingsOpen(false);
          return;
        }
        const status = gameStateRef.current.status;
        if (status === 'PLAYING') {
          // Pressing Escape in BUILD while a part tool is armed disarms into Select mode!
          if (
            playPhaseRef.current === 'BUILD' &&
            !isGameMenuOpenRef.current &&
            buildModeRef.current !== 'select'
          ) {
            setBuildMode('select');
            resolvedGhostRef.current = null;
            gameAudio.playCrispClick();
            return;
          }
          setIsGameMenuOpen((prev) => !prev);
        } else if (status === 'START') {
          if (startScreenViewRef.current === 'LEVEL_SELECT') {
            setStartScreenView('LANDING');
          } else {
            exitChat({}).catch(() => {});
          }
        } else if (
          status === 'GAME_OVER' ||
          status === 'LEVEL_COMPLETE' ||
          status === 'VICTORY'
        ) {
          openLevelSelectScreen();
        }
        return;
      }

      const targetEl = e.target as HTMLElement | null;
      if (
        targetEl?.closest?.('input, textarea, select') ||
        targetEl?.isContentEditable
      ) {
        return;
      }

      if (
        isHowToPlayOpenRef.current ||
        isLandingSettingsOpenRef.current ||
        isBlueprintModalOpenRef.current ||
        isMapPreviewOpenRef.current ||
        isBuildGuideOpenRef.current ||
        giftWorkshopOpenRef.current
      ) {
        return;
      }

      if (key === 'b' || key === 'B') {
        const status = gameStateRef.current.status;
        if (
          (isGameMenuOpenRef.current &&
            status === 'PLAYING' &&
            playPhaseRef.current === 'DRIVE') ||
          status === 'GAME_OVER' ||
          status === 'LEVEL_COMPLETE' ||
          status === 'VICTORY'
        ) {
          e.preventDefault();
          returnToEditMachine();
          return;
        }
      }

      if (isGameMenuOpenRef.current) return;

      if (
        key === 'a' ||
        key === 'A' ||
        key === 'ArrowLeft' ||
        code === 'KeyA'
      ) {
        keysHeldRef.current.left = true;
      }
      if (
        key === 'd' ||
        key === 'D' ||
        key === 'ArrowRight' ||
        code === 'KeyD'
      ) {
        keysHeldRef.current.right = true;
      }
      if (key === ' ' || code === 'Space') {
        if (
          gameStateRef.current.status === 'PLAYING' &&
          playPhaseRef.current === 'DRIVE'
        ) {
          e.preventDefault();
        }
        if (!e.repeat && !keysHeldRef.current.space) {
          keysHeldRef.current.spaceJustPressed = true;
        }
        keysHeldRef.current.space = true;
        keysHeldRef.current.boost = true;
      }
      if (key === 'ArrowUp' || key === 'w' || key === 'W' || code === 'KeyW') {
        if (
          gameStateRef.current.status === 'PLAYING' &&
          playPhaseRef.current === 'DRIVE'
        ) {
          e.preventDefault();
        }
        keysHeldRef.current.up = true;
        keysHeldRef.current.boost = true;
      }

      if (gameStateRef.current.status !== 'PLAYING') return;

      if (playPhaseRef.current === 'BUILD') {
        if (key === 'r' || key === 'R') {
          e.preventDefault();
          handleRotate();
        } else if (key === 'Delete' || key === 'Backspace') {
          e.preventDefault();
          handleDeleteSelected();
        } else if ((e.ctrlKey || e.metaKey) && (key === 'z' || key === 'Z')) {
          e.preventDefault();
          if (e.shiftKey) handleRedo();
          else handleUndo();
        } else if ((e.ctrlKey || e.metaKey) && (key === 'y' || key === 'Y')) {
          e.preventDefault();
          handleRedo();
        } else if (key === 'b' || key === 'B') {
          e.preventDefault();
          launchMachine();
        }
      } else if (playPhaseRef.current === 'DRIVE') {
        if (key === 'h' || key === 'H' || code === 'KeyH') {
          e.preventDefault();
          keysHeldRef.current.hopTapped = true;
        } else if (key === 'f' || key === 'F' || code === 'KeyF') {
          e.preventDefault();
          keysHeldRef.current.fireTapped = true;
        } else if (key === 'b' || key === 'B') {
          e.preventDefault();
          returnToEditMachine();
        } else if (key === 'r' || key === 'R') {
          e.preventDefault();
          restartAttempt();
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const key = e.key;
      const code = e.code;
      if (
        key === 'a' ||
        key === 'A' ||
        key === 'ArrowLeft' ||
        code === 'KeyA'
      ) {
        keysHeldRef.current.left = false;
      }
      if (
        key === 'd' ||
        key === 'D' ||
        key === 'ArrowRight' ||
        code === 'KeyD'
      ) {
        keysHeldRef.current.right = false;
      }
      if (key === ' ' || code === 'Space') {
        keysHeldRef.current.space = false;
        keysHeldRef.current.boost = keysHeldRef.current.up;
      }
      if (key === 'ArrowUp' || key === 'w' || key === 'W' || code === 'KeyW') {
        keysHeldRef.current.up = false;
        keysHeldRef.current.boost = keysHeldRef.current.space;
      }
    };

    const onBlurOrFocus = () => {
      clearAllInputs();
      resetStepperClock();
    };

    const onVisibilityChange = () => {
      clearAllInputs();
      resetStepperClock();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlurOrFocus);
    window.addEventListener('focus', onBlurOrFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlurOrFocus);
      window.removeEventListener('focus', onBlurOrFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [
    exitChat,
    dismissBuildGuide,
    openLevelSelectScreen,
    handleRotate,
    handleDeleteSelected,
    handleUndo,
    handleRedo,
    launchMachine,
    returnToEditMachine,
    restartAttempt,
    clearAllInputs,
    resetStepperClock,
  ]);

  // --- RESIZE OBSERVERS & RESPONSIVE 3-COLUMN RAIL SYNC ---
  useLayoutEffect(() => {
    const syncSizes = () => {
      const vw = window.innerWidth;
      setViewportWidth(vw);
      const nowNarrow = vw < 900;
      if (nowNarrow !== prevNarrowRef.current) {
        prevNarrowRef.current = nowNarrow;
        if (nowNarrow) {
          setLeftRailOpen(false);
        } else {
          setLeftRailOpen(true);
          setRightRailOpen(true);
        }
      }
      if (buildContainerRef.current) {
        const r = buildContainerRef.current.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          buildSizeRef.current = {w: Math.floor(r.width), h: Math.floor(r.height)};
        }
      }
    };

    syncSizes();
    const rafId = requestAnimationFrame(syncSizes);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(syncSizes);
      if (buildContainerRef.current) ro.observe(buildContainerRef.current);
    }
    window.addEventListener('resize', syncSizes);
    window.addEventListener('orientationchange', syncSizes);
    return () => {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', syncSizes);
      window.removeEventListener('orientationchange', syncSizes);
    };
  }, [
    assetsReady,
    autoStartPending,
    gameState.status,
    startScreenView,
    playPhase,
    leftRailOpen,
    rightRailOpen,
  ]);

  // --- SHARED 1:1 POINTER HIT-TESTING ON FINE GRID CANVAS (28×20 & 64×40) ---
  const screenToBuildFinePos = useCallback(
    (
      clientX: number,
      clientY: number,
    ): {
      col: number;
      row: number;
      exactCol: number;
      exactRow: number;
      inBounds: boolean;
      cellSize: number;
    } | null => {
      const canvas = buildCanvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;

      const w = Math.floor(rect.width);
      const h = Math.floor(rect.height);
      buildSizeRef.current = {w, h};

      const lx = clientX - rect.left;
      const ly = clientY - rect.top;
      const lvl = getLevelById(gameStateRef.current.level);
      const isExp = Boolean(lvl.isSandbox || lvl.expandableWorkbench);
      const layout = computeBuildGridLayout(
        w,
        h,
        lvl,
        buildZoomRef.current,
        buildPanRef.current.x,
        buildPanRef.current.y,
        isExp ? sandboxBoundsRef.current : undefined,
      );

      const exactCol = (lx - layout.originX) / layout.cellSize;
      const exactRow = (ly - layout.originY) / layout.cellSize;
      const col = Math.floor(exactCol);
      const row = Math.floor(exactRow);
      const inBounds = isExp
        ? true
        : col >= layout.minCol &&
          col < layout.maxCol &&
          row >= layout.minRow &&
          row < layout.maxRow;
      return {col, row, exactCol, exactRow, inBounds, cellSize: layout.cellSize};
    },
    [],
  );

  const findPartAtFineCell = useCallback(
    (col: number, row: number): BlueprintPart | null => {
      const priority: Record<PartType, number> = {
        wheel: 10,
        bc_wheel: 10,
        booster: 9,
        bc_booster: 9,
        launcher: 8,
        hover_fan: 7,
        spike: 6,
        bc_hinge: 6,
        bc_hook: 6,
        motor: 5,
        bc_engine: 5,
        heavy_ram: 4,
        hopper: 4,
        bc_guard: 4,
        cockpit: 3,
        bc_steed: 3,
        cargo_tray: 2,
        ballast: 2,
        elastic_strut: 2,
        beam: 1,
        bc_block: 1,
      };
      const sorted = [...blueprintRef.current].sort(
        (a, b) => priority[b.type] - priority[a.type],
      );
      for (const p of sorted) {
        const fp = getBlueprintPartFootprint(p);
        if (
          col >= p.col &&
          col < p.col + fp.w &&
          row >= p.row &&
          row < p.row + fp.h
        ) {
          return p;
        }
      }
      return null;
    },
    [],
  );

  // --- UNIFIED BUILD CANVAS POINTER HANDLERS (NEVER STEAL VALID WHEEL CLICKS!) ---
  const handleBuildCanvasPointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (
        gameStateRef.current.status !== 'PLAYING' ||
        playPhaseRef.current !== 'BUILD' ||
        isGameMenuOpenRef.current ||
        isHowToPlayOpenRef.current ||
        isBlueprintModalOpenRef.current ||
        isMapPreviewOpenRef.current ||
        isBuildGuideOpenRef.current ||
        giftWorkshopOpenRef.current
      ) {
        return;
      }

      // Pan mode or middle-mouse drag on sandbox workbench
      if (buildModeRef.current === 'pan' || e.button === 1) {
        e.preventDefault();
        panDragRef.current = {
          pointerId: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          origPanX: buildPanRef.current.x,
          origPanY: buildPanRef.current.y,
        };
        return;
      }

      const pos = screenToBuildFinePos(e.clientX, e.clientY);
      if (!pos) {
        setSelectedPartId(null);
        resolvedGhostRef.current = null;
        return;
      }

      // Right-click removes any part under cursor
      if (e.button === 2) {
        e.preventDefault();
        const existing = pos.inBounds
          ? findPartAtFineCell(pos.col, pos.row)
          : null;
        if (existing) {
          const next = blueprintRef.current.filter((p) => p.id !== existing.id);
          commitBlueprint(next, true);
          if (selectedPartIdRef.current === existing.id) {
            setSelectedPartId(null);
          }
          gameAudio.playCrispClick();
        }
        return;
      }

      // EXPLICIT SELECT MODE: select & drag existing parts (including covered beams & mounted wheels)
      if (buildModeRef.current === 'select') {
        const existing = pos.inBounds
          ? findPartAtFineCell(pos.col, pos.row)
          : null;
        if (existing) {
          setSelectedPartId(existing.id);
          dragPartRef.current = {
            partId: existing.id,
            origCol: existing.col,
            origRow: existing.row,
            grabOffCol: pos.col - existing.col,
            grabOffRow: pos.row - existing.row,
            moved: false,
          };
          gameAudio.playCrispClick();
        } else {
          setSelectedPartId(null);
        }
        return;
      }

      // PLACE MODE: ALWAYS resolve & place the armed tool FIRST via shared resolvePartPlacement!
      // NEVER silently steal a wheel click (or any armed tool click) to select/drag an underlying beam!
      const lvl = getLevelById(gameStateRef.current.level);
      const tool = activeToolRef.current;
      const resolvedVariant = resolvePartVariant(tool.type, tool.variant);
      const rot: RotationDeg = isPartRotatable(tool.type, resolvedVariant)
        ? toolRotationRef.current
        : 0;

      const resolved = resolvePartPlacement(
        blueprintRef.current,
        lvl,
        tool.type,
        resolvedVariant,
        pos.exactCol,
        pos.exactRow,
        rot,
      );

      if (resolved.ok) {
        const newPart: BlueprintPart = {
          id: nextPartId(),
          type: tool.type,
          ...(resolvedVariant ? {variant: resolvedVariant} : {}),
          col: resolved.col,
          row: resolved.row,
          rotation: resolved.rotation,
        };
        commitBlueprint([...blueprintRef.current, newPart], true);
        setSelectedPartId(newPart.id);
        setValidationToast(null);
        resolvedGhostRef.current = null;
        gameAudio.playCrispClick();
      } else {
        gameAudio.playErrorBuzz();
        setValidationToast(
          resolved.reasonMessage ?? 'Cannot place part here.',
        );
      }
    },
    [screenToBuildFinePos, findPartAtFineCell, commitBlueprint],
  );

  const handleBuildCanvasPointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (
        gameStateRef.current.status !== 'PLAYING' ||
        playPhaseRef.current !== 'BUILD' ||
        isGameMenuOpenRef.current ||
        isMapPreviewOpenRef.current ||
        isBuildGuideOpenRef.current ||
        giftWorkshopOpenRef.current
      ) {
        resolvedGhostRef.current = null;
        return;
      }

      if (panDragRef.current) {
        const pd = panDragRef.current;
        const nextPan = {
          x: clamp(pd.origPanX + (e.clientX - pd.startX), -24000, 24000),
          y: clamp(pd.origPanY + (e.clientY - pd.startY), -24000, 24000),
        };
        buildPanRef.current = nextPan;
        setBuildPan(nextPan);
        expandSandboxBoundsForViewport(
          nextPan.x,
          nextPan.y,
          buildZoomRef.current,
        );
        resolvedGhostRef.current = null;
        return;
      }

      const pos = screenToBuildFinePos(e.clientX, e.clientY);
      const drag = dragPartRef.current;

      // Moving an existing placed part in Select mode using the shared placement resolver
      if (drag && pos) {
        const curr = blueprintRef.current.find((p) => p.id === drag.partId);
        if (curr) {
          const lvl = getLevelById(gameStateRef.current.level);
          const {cols: gridCols, rows: gridRows} = getLevelGridSize(lvl);
          const fp = getBlueprintPartFootprint(curr);
          const isBcWheel = curr.type === 'bc_wheel';
          const rawNextCol = isBcWheel
            ? Math.round((pos.exactCol - fp.w * 0.5) * 2) / 2
            : pos.col - drag.grabOffCol;
          const rawNextRow = isBcWheel
            ? Math.round((pos.exactRow - fp.h * 0.5) * 2) / 2
            : pos.row - drag.grabOffRow;
          const isExp = Boolean(lvl.isSandbox || lvl.expandableWorkbench);
          let nextCol = isExp
            ? rawNextCol
            : clamp(rawNextCol, 0, Math.max(0, gridCols - fp.w));
          let nextRow = isExp
            ? rawNextRow
            : clamp(rawNextRow, 0, Math.max(0, gridRows - fp.h));

          // Smart wheel axle snapping when moving an existing wheel too!
          if (curr.type === 'wheel' || curr.type === 'bc_wheel') {
            const snapped = resolvePartPlacement(
              blueprintRef.current,
              lvl,
              curr.type,
              curr.variant,
              isBcWheel ? pos.exactCol : nextCol + fp.w * 0.5,
              isBcWheel ? pos.exactRow : nextRow + fp.h * 0.5,
              curr.rotation,
              {ignorePartId: curr.id, skipStockCheck: true},
            );
            if (snapped.ok) {
              nextCol = snapped.col;
              nextRow = snapped.row;
            }
          }

          if (curr.col !== nextCol || curr.row !== nextRow) {
            drag.moved = true;
            const next = blueprintRef.current.map((p) =>
              p.id === drag.partId ? {...p, col: nextCol, row: nextRow} : p,
            );
            setBlueprint(next);
            blueprintRef.current = next;
            if (lvl.isSandbox || lvl.expandableWorkbench) {
              syncSandboxBoundsForParts(next, lvl, {
                col: nextCol,
                row: nextRow,
                w: fp.w,
                h: fp.h,
              });
            }
          }
        }
        resolvedGhostRef.current = null;
        return;
      }

      if (pos && buildModeRef.current === 'place') {
        const lvl = getLevelById(gameStateRef.current.level);
        const tool = activeToolRef.current;
        const resolvedVariant = resolvePartVariant(tool.type, tool.variant);
        const rot: RotationDeg = isPartRotatable(tool.type, resolvedVariant)
          ? toolRotationRef.current
          : 0;
        const ghost = resolvePartPlacement(
          blueprintRef.current,
          lvl,
          tool.type,
          resolvedVariant,
          pos.exactCol,
          pos.exactRow,
          rot,
        );
        resolvedGhostRef.current = ghost;
        if (lvl.isSandbox || lvl.expandableWorkbench) {
          syncSandboxBoundsForParts(blueprintRef.current, lvl, {
            col: ghost.col,
            row: ghost.row,
            w: ghost.w,
            h: ghost.h,
          });
        }
      } else {
        resolvedGhostRef.current = null;
      }
    },
    [
      screenToBuildFinePos,
      expandSandboxBoundsForViewport,
      syncSandboxBoundsForParts,
    ],
  );

  const handleBuildCanvasPointerUp = useCallback(() => {
    if (panDragRef.current) {
      panDragRef.current = null;
      return;
    }
    const drag = dragPartRef.current;
    if (drag) {
      if (drag.moved) {
        blueprintDirtyRef.current = true;
        const snapshotBefore = blueprintRef.current.map((p) =>
          p.id === drag.partId
            ? {...p, col: drag.origCol, row: drag.origRow}
            : p,
        );
        setUndoStack((prev) => [...prev.slice(-29), snapshotBefore]);
        setRedoStack([]);
        const lvlId = gameStateRef.current.level;
        const lvl = getLevelById(lvlId);
        const movedPart = blueprintRef.current.find(
          (p) => p.id === drag.partId,
        );
        if (movedPart) {
          const check = canPlacePartAt(
            blueprintRef.current,
            lvl,
            movedPart.type,
            movedPart.variant,
            movedPart.col,
            movedPart.row,
            movedPart.rotation,
            {
              ignorePartId: movedPart.id,
              explicitW: movedPart.w,
              explicitH: movedPart.h,
              skipStockCheck: true,
            },
          );
          if (check.ok) {
            setValidationToast(null);
          }
        }
        syncSandboxBoundsForParts(blueprintRef.current, lvl);
        updateProgress((prev) => ({
          ...prev,
          blueprints: {...prev.blueprints, [lvlId]: blueprintRef.current},
        }));
        gameAudio.playCrispClick();
      }
      dragPartRef.current = null;
    }
  }, [updateProgress, syncSandboxBoundsForParts]);

  const handleBuildCanvasWheel = useCallback(
    (e: React.WheelEvent<HTMLCanvasElement>) => {
      const lvl = getLevelById(gameStateRef.current.level);
      if (!lvl.isSandbox && !lvl.expandableWorkbench) return;
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.14 : -0.14;
      setBuildZoom((z) => {
        const next = clamp(Number((z + delta).toFixed(2)), 0.25, 2.4);
        buildZoomRef.current = next;
        expandSandboxBoundsForViewport(
          buildPanRef.current.x,
          buildPanRef.current.y,
          next,
        );
        return next;
      });
    },
    [expandSandboxBoundsForViewport],
  );

  // --- DRAG-AND-DROP FROM LEFT PARTS PANEL (1:1 Grid Scale + Unified Resolver!) ---
  useEffect(() => {
    const onWindowPointerMove = (e: PointerEvent) => {
      const drag = paletteDragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      if (
        gameStateRef.current.status !== 'PLAYING' ||
        playPhaseRef.current !== 'BUILD' ||
        isGameMenuOpenRef.current ||
        isBlueprintModalOpenRef.current ||
        isMapPreviewOpenRef.current ||
        isBuildGuideOpenRef.current ||
        giftWorkshopOpenRef.current
      ) {
        paletteDragRef.current = null;
        resolvedGhostRef.current = null;
        setPaletteDragVisual(null);
        return;
      }

      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (!drag.active) {
        const isMouse = e.pointerType === 'mouse';
        // Right Parts Palette drags leftward toward the central canvas
        const pulledTowardCanvas =
          Math.abs(dx) > 12 && Math.abs(dx) >= Math.abs(dy) * 0.7;
        if (
          (isMouse && Math.hypot(dx, dy) > 8) ||
          (!isMouse && pulledTowardCanvas)
        ) {
          drag.active = true;
          setActiveTool({type: drag.type, variant: drag.variant});
          setBuildMode('place');
          setSelectedPartId(null);
        } else {
          return;
        }
      }

      const lvl = getLevelById(gameStateRef.current.level);
      const isExp = Boolean(lvl.isSandbox || lvl.expandableWorkbench);
      const layout = computeBuildGridLayout(
        buildSizeRef.current.w,
        buildSizeRef.current.h,
        lvl,
        buildZoomRef.current,
        buildPanRef.current.x,
        buildPanRef.current.y,
        isExp ? sandboxBoundsRef.current : undefined,
      );

      setPaletteDragVisual({
        type: drag.type,
        variant: drag.variant,
        x: e.clientX,
        y: e.clientY,
        cellSize: layout.cellSize,
      });

      const pos = screenToBuildFinePos(e.clientX, e.clientY);
      if (pos) {
        const resolvedVariant = resolvePartVariant(drag.type, drag.variant);
        const rot: RotationDeg = isPartRotatable(drag.type, resolvedVariant)
          ? toolRotationRef.current
          : 0;
        const ghost = resolvePartPlacement(
          blueprintRef.current,
          lvl,
          drag.type,
          resolvedVariant,
          pos.exactCol,
          pos.exactRow,
          rot,
        );
        resolvedGhostRef.current = ghost;
        if (lvl.isSandbox || lvl.expandableWorkbench) {
          syncSandboxBoundsForParts(blueprintRef.current, lvl, {
            col: ghost.col,
            row: ghost.row,
            w: ghost.w,
            h: ghost.h,
          });
        }
      } else {
        resolvedGhostRef.current = null;
      }
    };

    const onWindowPointerUp = (e: PointerEvent) => {
      const drag = paletteDragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      paletteDragRef.current = null;
      setPaletteDragVisual(null);

      if (!drag.active) return;

      const pos = screenToBuildFinePos(e.clientX, e.clientY);
      resolvedGhostRef.current = null;
      if (!pos) return;

      const lvl = getLevelById(gameStateRef.current.level);
      const resolvedVariant = resolvePartVariant(drag.type, drag.variant);
      const rot: RotationDeg = isPartRotatable(drag.type, resolvedVariant)
        ? toolRotationRef.current
        : 0;

      const resolved = resolvePartPlacement(
        blueprintRef.current,
        lvl,
        drag.type,
        resolvedVariant,
        pos.exactCol,
        pos.exactRow,
        rot,
      );

      if (resolved.ok) {
        const newPart: BlueprintPart = {
          id: nextPartId(),
          type: drag.type,
          ...(resolvedVariant ? {variant: resolvedVariant} : {}),
          col: resolved.col,
          row: resolved.row,
          rotation: resolved.rotation,
        };
        commitBlueprint([...blueprintRef.current, newPart], true);
        setSelectedPartId(newPart.id);
        setValidationToast(null);
        gameAudio.playCrispClick();
      } else {
        gameAudio.playErrorBuzz();
        setValidationToast(
          resolved.reasonMessage ?? 'Cannot drop part here.',
        );
      }
    };

    window.addEventListener('pointermove', onWindowPointerMove);
    window.addEventListener('pointerup', onWindowPointerUp);
    window.addEventListener('pointercancel', onWindowPointerUp);
    return () => {
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', onWindowPointerUp);
      window.removeEventListener('pointercancel', onWindowPointerUp);
    };
  }, [screenToBuildFinePos, commitBlueprint, syncSandboxBoundsForParts]);

  // --- BLUEPRINT EXPORT & IMPORT ---
  const exportedBlueprintJson = useMemo(
    () => serializeBlueprintExport(currentLevel.id, blueprint),
    [currentLevel.id, blueprint],
  );

  const openBlueprintModal = useCallback((tab: 'export' | 'import') => {
    gameAudio.playCrispClick();
    setIsMoreMenuOpen(false);
    setBlueprintModalTab(tab);
    setBlueprintFeedback(null);
    setIsBlueprintModalOpen(true);
  }, []);

  useEffect(() => {
    if (!isMoreMenuOpen) return;
    const onPointerDownOutside = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (moreMenuRef.current && target && !moreMenuRef.current.contains(target)) {
        setIsMoreMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDownOutside, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDownOutside, true);
    };
  }, [isMoreMenuOpen]);

  const handleDownloadBlueprint = useCallback(() => {
    const filename = getBlueprintFilename(currentLevel.id);
    try {
      const blob = new Blob([exportedBlueprintJson], {
        type: 'application/json;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      gameAudio.playConfirmSelect();
      setBlueprintFeedback({
        kind: 'success',
        message: `Downloaded ${filename} (or use Copy Blueprint below).`,
      });
    } catch {
      gameAudio.playErrorBuzz();
      setBlueprintFeedback({
        kind: 'error',
        message: 'Download blocked by browser — use Copy Blueprint below.',
      });
    }
  }, [currentLevel.id, exportedBlueprintJson]);

  const handleCopyBlueprint = useCallback(async () => {
    let copied = false;
    try {
      if (
        navigator.clipboard &&
        typeof navigator.clipboard.writeText === 'function'
      ) {
        await navigator.clipboard.writeText(exportedBlueprintJson);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied && exportTextareaRef.current) {
      try {
        exportTextareaRef.current.focus();
        exportTextareaRef.current.select();
        copied = document.execCommand('copy');
      } catch {
        copied = false;
      }
    }

    if (copied) {
      gameAudio.playConfirmSelect();
      setBlueprintFeedback({
        kind: 'success',
        message: `Copied blueprint JSON for ${currentLevel.name}!`,
      });
    } else {
      exportTextareaRef.current?.focus();
      exportTextareaRef.current?.select();
      setBlueprintFeedback({
        kind: 'error',
        message: 'Clipboard blocked — JSON is selected below for manual copy.',
      });
    }
  }, [currentLevel, exportedBlueprintJson]);

  const applyImportedJson = useCallback(
    (raw: string) => {
      const result = parseAndValidateBlueprintImport(
        raw,
        currentLevel,
        nextPartId,
      );
      if (!result.ok) {
        gameAudio.playErrorBuzz();
        setBlueprintFeedback({kind: 'error', message: result.error});
        return;
      }
      commitBlueprint(result.parts, true);
      setSelectedPartId(null);
      setValidationToast(null);
      gameAudio.playConfirmSelect();
      setBlueprintFeedback({
        kind: 'success',
        message: `Imported ${result.parts.length} parts${result.migratedFromV1 ? ' (migrated from v1)' : ''}! Previous build saved in Undo.`,
      });
    },
    [currentLevel, commitBlueprint],
  );

  const openGiftWorkshop = useCallback(() => {
    let saved = '';
    try { saved = sessionStorage.getItem('odd-machines-gift-room') ?? ''; } catch {}
    setGiftRoomCode(saved || new URLSearchParams(window.location.search).get('room') || '');
    setIsMoreMenuOpen(false);
    setIsGiftWorkshopOpen(true);
  }, []);

  const loadMachineGift = useCallback((gift: MachineGift): string | null => {
    const level = findLevelById(gift.blueprint.level);
    if (!level) return 'This machine belongs to an unknown course.';
    const parsed = parseAndValidateBlueprintImport(JSON.stringify(gift.blueprint), level, nextPartId);
    if (!parsed.ok) return parsed.error;
    persistActiveBlueprint();
    startRun(level.id, gameStateRef.current.score, false);
    setPendingMachineGift({level: level.id, parts: parsed.parts});
    setIsGiftWorkshopOpen(false);
    return null;
  }, [startRun, persistActiveBlueprint]);

  useEffect(() => {
    if (!pendingMachineGift || gameState.level !== pendingMachineGift.level || gameState.status !== 'PLAYING') return;
    commitBlueprint(pendingMachineGift.parts, true);
    setSelectedPartId(null);
    setBuildMode('select');
    setPendingMachineGift(null);
  }, [pendingMachineGift, gameState.level, gameState.status, commitBlueprint]);

  const handleImportFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const text = typeof reader.result === 'string' ? reader.result : '';
        setImportJsonText(text);
        applyImportedJson(text);
      };
      reader.onerror = () => {
        gameAudio.playErrorBuzz();
        setBlueprintFeedback({
          kind: 'error',
          message: 'Could not read the selected file. Try pasting JSON instead.',
        });
      };
      reader.readAsText(file);
    },
    [applyImportedJson],
  );

  // --- MAIN FIXED-TIMESTEP UPDATE & DRAW ---
  const update = (dt: number) => {
    timeSecRef.current += dt;

    if (
      gameStateRef.current.status !== 'PLAYING' ||
      isGameMenuOpenRef.current ||
      isHowToPlayOpenRef.current ||
      isLandingSettingsOpenRef.current ||
      isBlueprintModalOpenRef.current ||
      isMapPreviewOpenRef.current ||
      isBuildGuideOpenRef.current ||
      giftWorkshopOpenRef.current
    ) {
      return;
    }

    if (playPhaseRef.current === 'DRIVE' && worldRef.current) {
      const world = worldRef.current;
      const wasFailed = Boolean(world.telemetry.failureReason);
      const wasSucceeded = world.telemetry.succeeded;

      const keyHop = keysHeldRef.current.hopTapped;
      const keyFire = keysHeldRef.current.fireTapped;
      const keySpaceJustPressed = keysHeldRef.current.spaceJustPressed;
      keysHeldRef.current.hopTapped = false;
      keysHeldRef.current.fireTapped = false;
      keysHeldRef.current.spaceJustPressed = false;

      stepPhysicsWorld(world, dt, {
        keyLeft:
          keysHeldRef.current.left || Boolean(inputRef.current?.actions.left),
        keyRight:
          keysHeldRef.current.right || Boolean(inputRef.current?.actions.right),
        keyBoost:
          keysHeldRef.current.boost || Boolean(inputRef.current?.actions.up),
        keyUp: keysHeldRef.current.up || Boolean(inputRef.current?.actions.up),
        keySpace: keysHeldRef.current.space,
        keySpaceJustPressed,
        keyHop,
        keyFire,
        touch: touchRef.current,
        assistOn: assistOnRef.current,
        reducedMotion: progressRef.current.reducedMotion,
      });

      const justFailed = !wasFailed && Boolean(world.telemetry.failureReason);
      const justSucceeded = !wasSucceeded && world.telemetry.succeeded;

      hudSyncAccumRef.current += dt;
      if (justFailed || justSucceeded || hudSyncAccumRef.current >= 0.1) {
        hudSyncAccumRef.current = 0;
        setHudTelemetry(snapshotFromWorld(world));
      }

      if (justFailed) {
        const tel = world.telemetry;
        setRunResult({
          levelId: world.level.id,
          elapsedSec: tel.elapsedSec,
          partCount: tel.partCount,
          cargoIntegrity: tel.cargoIntegrity,
          fuelPercent: tel.fuelPercent,
          sweeperHits: tel.sweeperHitsOnCockpit,
          achievements: {completion: false, efficiency: false, mastery: false},
          pointsAwarded: 0,
          failureReason: tel.failureReason,
        });
        setGameState((prev) => ({
          ...prev,
          status: 'GAME_OVER',
        }));
      }

      if (justSucceeded) {
        const tel = world.telemetry;
        const earned = evaluateAchievements(world);
        const points =
          tel.scoreEarnedThisRun +
          (earned.completion ? (getConfig('scoreCompletion') as number) : 0) +
          (earned.efficiency ? (getConfig('scoreEfficiency') as number) : 0) +
          (earned.mastery ? (getConfig('scoreMastery') as number) : 0);

        updateProgress((prev) => {
          const prevAch = prev.achievements[world.level.id] ?? {
            completion: false,
            efficiency: false,
            mastery: false,
          };
          return {
            ...prev,
            unlockedLevel: TOTAL_LEVELS,
            achievements: {
              ...prev.achievements,
              [world.level.id]: {
                completion: prevAch.completion || earned.completion,
                efficiency: prevAch.efficiency || earned.efficiency,
                mastery: prevAch.mastery || earned.mastery,
              },
            },
          };
        });

        setRunResult({
          levelId: world.level.id,
          elapsedSec: tel.elapsedSec,
          partCount: tel.partCount,
          cargoIntegrity: tel.cargoIntegrity,
          fuelPercent: tel.fuelPercent,
          sweeperHits: tel.sweeperHitsOnCockpit,
          achievements: earned,
          pointsAwarded: points,
          failureReason: null,
        });

        const nextStatus = isFinalLevelInCampaign(world.level.id)
          ? 'VICTORY'
          : 'LEVEL_COMPLETE';
        setGameState((prev) => ({
          ...prev,
          status: nextStatus,
          score: levelStartScoreRef.current + points,
        }));
      }
    }
  };

  const draw = () => {
    const status = gameStateRef.current.status;
    const phase = playPhaseRef.current;

    if (status === 'START') {
      return;
    }

    if (status === 'PLAYING' && phase === 'BUILD') {
      const bc = buildCanvasRef.current;
      const ctx = bc?.getContext('2d');
      if (ctx) {
        const {w, h} = buildSizeRef.current;
        if (w > 0 && h > 0) {
          const lvl = getLevelById(gameStateRef.current.level);
          prepareCanvas(ctx, w, h);
          ctx.clearRect(0, 0, w, h);
          renderBuildGridCanvas(
            ctx,
            assets,
            {
              level: lvl,
              blueprint: blueprintRef.current,
              validation: validateBlueprint(blueprintRef.current, lvl),
              selectedPartId: selectedPartIdRef.current,
              activeToolType:
                buildModeRef.current === 'place'
                  ? activeToolRef.current.type
                  : null,
              activeToolVariant: activeToolRef.current.variant,
              resolvedGhost:
                buildModeRef.current === 'place'
                  ? resolvedGhostRef.current
                  : null,
              showCoM: showCoMRef.current,
              timeSec: timeSecRef.current,
              zoom: buildZoomRef.current,
              panX: buildPanRef.current.x,
              panY: buildPanRef.current.y,
              gridBounds:
                lvl.isSandbox || lvl.expandableWorkbench
                  ? sandboxBoundsRef.current
                  : undefined,
            },
            w,
            h,
          );
        }
      }
      return;
    }

    const c = canvasRef.current;
    const ctx = c?.getContext('2d');
    if (ctx && worldRef.current) {
      prepareCanvas(ctx, canvasWidth, canvasHeight);
      ctx.clearRect(0, 0, canvasWidth, canvasHeight);
      renderPhysicsWorld(
        ctx,
        assets,
        worldRef.current,
        timeSecRef.current,
        showCoMRef.current,
        progressRef.current.reducedMotion,
      );
    }
  };

  const updateRef = useRef(update);
  const drawRef = useRef(draw);
  updateRef.current = update;
  drawRef.current = draw;

  useEffect(() => {
    let raf = 0;
    const loop = (time: number) => {
      stepperRef.current?.(time, (dt) => updateRef.current(dt));
      drawRef.current();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const isMusicPlaying =
    assetsReady &&
    !['GAME_OVER', 'VICTORY'].includes(gameState.status) &&
    !isGameMenuOpen;

  const activeCampaignLevels = useMemo(
    () => getLevelsByCampaign(activeCampaignId),
    [activeCampaignId],
  );

  const activeCampaignBadgesEarned = useMemo(() => {
    let count = 0;
    for (const lvl of activeCampaignLevels) {
      const a = progress.achievements[lvl.id];
      if (!a) continue;
      if (a.completion) count += 1;
      if (a.efficiency) count += 1;
      if (a.mastery) count += 1;
    }
    return count;
  }, [activeCampaignLevels, progress.achievements]);

  const currentCampaignLevels = useMemo(
    () => getLevelsByCampaign(currentLevel.campaignId),
    [currentLevel.campaignId],
  );

  const currentCampaignBadgesEarned = useMemo(() => {
    let count = 0;
    for (const lvl of currentCampaignLevels) {
      const a = progress.achievements[lvl.id];
      if (!a) continue;
      if (a.completion) count += 1;
      if (a.efficiency) count += 1;
      if (a.mastery) count += 1;
    }
    return count;
  }, [currentCampaignLevels, progress.achievements]);

  const selectedPart = useMemo(
    () => blueprint.find((p) => p.id === selectedPartId) ?? null,
    [blueprint, selectedPartId],
  );

  const visibleBuildTabs = useMemo(() => {
    if (
      currentLevel.campaignId === 'builder' ||
      currentLevel.isSandbox ||
      currentLevel.fullPartKit
    ) {
      return BUILD_PART_TABS;
    }
    return BUILD_PART_TABS.filter((t) => t.id !== 'other');
  }, [
    currentLevel.campaignId,
    currentLevel.isSandbox,
    currentLevel.fullPartKit,
  ]);

  const isBuildTabDisabled = useCallback(
    (tabId: BuildPartTab): boolean => {
      if (currentLevel.campaignId !== 'builder' || !currentLevel.builderData) {
        return false;
      }
      const req = currentLevel.builderData.requirements;
      const courseNum = currentLevel.builderData.courseNumber;
      if (tabId === 'engines' && req.engines === 0) return true;
      if (tabId === 'other') {
        if (req.other === 0) return true;
        const otherTab = BUILD_PART_TABS.find((t) => t.id === 'other');
        const hasAny = PALETTE_ENTRIES.some(
          (e) =>
            e.builderPart &&
            otherTab?.parts.includes(e.type) &&
            !e.skipInLevel?.includes(courseNum),
        );
        return !hasAny;
      }
      return false;
    },
    [currentLevel],
  );

  const activeTabEntries = useMemo(() => {
    const tabDef =
      visibleBuildTabs.find((t) => t.id === activeBuildTab) ??
      visibleBuildTabs[0];

    if (currentLevel.campaignId === 'builder' && currentLevel.builderData) {
      const req = currentLevel.builderData.requirements;
      const courseNum = currentLevel.builderData.courseNumber;
      return PALETTE_ENTRIES.filter((entry) => {
        if (!entry.builderPart) return false;
        if (!tabDef.parts.includes(entry.type)) return false;
        if (entry.type === 'bc_engine' && req.engines === 0) return false;
        if (
          tabDef.id === 'other' &&
          (req.other === 0 || entry.skipInLevel?.includes(courseNum))
        ) {
          return false;
        }
        return true;
      });
    }

    const hasFullKit = Boolean(
      currentLevel.isSandbox || currentLevel.fullPartKit,
    );
    return PALETTE_ENTRIES.filter((entry) => {
      if (!tabDef.parts.includes(entry.type)) return false;
      if (entry.builderPart && !hasFullKit) return false;
      if (entry.sandboxOnly && !hasFullKit) return false;
      if (currentLevel.unlimitedInventory) return true;
      return (currentLevel.inventory[entry.type] ?? 0) > 0;
    });
  }, [activeBuildTab, currentLevel, visibleBuildTabs]);

  const activeFamilyStock = useMemo(() => {
    if (currentLevel.campaignId === 'builder') {
      if (isBuildTabDisabled(activeBuildTab)) {
        return {
          label: 'Disabled',
          text: 'Prohibited (0)',
          over: false,
          empty: true,
        };
      }
      return {
        label: 'Craft Kit',
        text: '∞ Craft Kit',
        over: false,
        empty: false,
      };
    }
    if (currentLevel.unlimitedInventory) {
      return {
        label: 'Unlimited',
        text: '∞ Unlimited',
        over: false,
        empty: false,
      };
    }
    if (activeBuildTab === 'blocks') {
      const stat = inventoryStats.beam;
      return {
        label: 'Blocks',
        text: stat?.over
          ? `Blocks: ${stat.used}/${stat.cap}`
          : `Blocks left: ${stat?.remaining ?? 0}`,
        over: Boolean(stat?.over),
        empty: (stat?.remaining ?? 0) === 0,
      };
    }
    if (activeBuildTab === 'wheels') {
      const stat = inventoryStats.wheel;
      return {
        label: 'Wheels',
        text: stat?.over
          ? `Wheels: ${stat.used}/${stat.cap}`
          : `Wheels left: ${stat?.remaining ?? 0}`,
        over: Boolean(stat?.over),
        empty: (stat?.remaining ?? 0) === 0,
      };
    }
    const mRem = inventoryStats.motor?.remaining ?? 0;
    const bRem = inventoryStats.booster?.remaining ?? 0;
    const over = Boolean(
      inventoryStats.motor?.over || inventoryStats.booster?.over,
    );
    return {
      label: 'Engines',
      text: `Motor: ${mRem} · Boost: ${bRem}`,
      over,
      empty: mRem === 0 && bRem === 0,
    };
  }, [activeBuildTab, inventoryStats, currentLevel.unlimitedInventory]);

  // ONE shared pxPerFineCell scale across the ENTIRE palette sheet!
  const sharedPaletteScale =
    currentLevel.campaignId === 'builder' ||
    currentLevel.isSandbox ||
    currentLevel.fullPartKit
      ? 7.5
      : 9.5;

  // Concise top-bar objective badges for PLAY HUD
  const playObjectivePills = useMemo(() => {
    if (currentLevel.campaignId === 'builder') {
      return [
        {
          id: 'builder_goal',
          label:
            hudTelemetry.builderObjectiveText ??
            `${currentLevel.campaignIndex}. ${currentLevel.name}`,
          done: false,
        },
      ];
    }
    if (currentLevel.isSandbox) {
      return [
        {
          id: 'sandbox_zone',
          label: hudTelemetry.currentSandboxZone ?? 'Testing Runway',
          done: false,
        },
      ];
    }

    if (currentLevel.beastBoss) {
      return [
        {
          id: 'route',
          label: 'Cross the route',
          done: hudTelemetry.routeCrossed,
        },
        {
          id: 'beast',
          label: 'Defeat the Beast',
          done: hudTelemetry.beastDefeated,
        },
        {
          id: 'princess',
          label: 'Reach the Princess',
          done: hudTelemetry.princessRescued,
        },
      ];
    }

    const items: {id: string; label: string; done: boolean}[] = [];

    if (currentLevel.objectives) {
      const obj = currentLevel.objectives;
      if ((obj.collect ?? 0) > 0) {
        items.push({
          id: 'coins',
          label: `Coins ${hudTelemetry.gearsCollected}/${obj.collect}`,
          done: hudTelemetry.gearsCollected >= (obj.collect ?? 0),
        });
      }
      if ((obj.destroy ?? 0) > 0) {
        if (hudTelemetry.hasBoss) {
          items.push({
            id: 'boss',
            label: `Boss ${hudTelemetry.bossHpPercent}%`,
            done: hudTelemetry.enemiesDestroyed >= (obj.destroy ?? 1),
          });
        } else {
          items.push({
            id: 'bots',
            label: `Bots ${hudTelemetry.enemiesDestroyed}/${obj.destroy}`,
            done: hudTelemetry.enemiesDestroyed >= (obj.destroy ?? 0),
          });
        }
      }
      if ((obj.surviveSec ?? 0) > 0) {
        const rem = Math.max(
          0,
          Math.ceil((obj.surviveSec ?? 0) - hudTelemetry.elapsedSec),
        );
        items.push({
          id: 'survive',
          label: rem > 0 ? `Survive ${rem}s` : 'Survived!',
          done: rem <= 0,
        });
      }
      return items;
    }

    if (hudTelemetry.totalGears > 0) {
      items.push({
        id: 'gears',
        label: `Gears ${hudTelemetry.gearsCollected}/${hudTelemetry.totalGears}`,
        done: hudTelemetry.gearsCollected >= hudTelemetry.totalGears,
      });
    }
    if (hudTelemetry.totalRequiredBarriers > 0) {
      items.push({
        id: 'barrier',
        label: currentLevel.id === 5 ? 'Gate' : 'Barrier',
        done:
          hudTelemetry.requiredBarriersDestroyed >=
          hudTelemetry.totalRequiredBarriers,
      });
    }
    if (hudTelemetry.hasTarget) {
      items.push({
        id: 'core',
        label: 'Core',
        done: hudTelemetry.targetDestroyed,
      });
    }
    if ((items.length === 0 || hudTelemetry.inGoalZone) && currentLevel.goalZone) {
      items.push({
        id: 'goal',
        label:
          currentLevel.goalZone.kind === 'delivery'
            ? 'Delivery Bay'
            : currentLevel.goalZone.kind === 'landing'
              ? 'Landing Zone'
              : currentLevel.goalZone.kind === 'exit'
                ? 'Exit'
                : 'Finish',
        done: hudTelemetry.zoneHoldProgress >= 1,
      });
    }
    return items;
  }, [currentLevel, hudTelemetry]);

  const isDriveScreen =
    gameState.status !== 'START' &&
    !(gameState.status === 'PLAYING' && playPhase === 'BUILD');
  const isBuildScreen =
    gameState.status === 'PLAYING' && playPhase === 'BUILD';

  const isCockpitOnlyCenter = useMemo(() => {
    if (currentLevel.campaignId === 'builder') {
      return blueprint.length === 0;
    }
    const starterCockpit = currentLevel.starterBlueprint.find(
      (p) => p.type === 'cockpit',
    );
    const {cols, rows} = getLevelGridSize(currentLevel);
    const targetCol = starterCockpit?.col ?? Math.floor(cols / 2) - 2;
    const targetRow = starterCockpit?.row ?? Math.floor(rows / 2) - 2;
    const targetRot = starterCockpit?.rotation ?? 0;
    return (
      blueprint.length === 1 &&
      blueprint[0].type === 'cockpit' &&
      blueprint[0].col === targetCol &&
      blueprint[0].row === targetRow &&
      blueprint[0].rotation === targetRot
    );
  }, [blueprint, currentLevel]);

  useEffect(() => {
    if (
      isBuildScreen &&
      assetsReady &&
      !autoTriggeredGuideRef.current &&
      !guideDismissedInSession &&
      !hasSeenBuildGuideThisSession()
    ) {
      autoTriggeredGuideRef.current = true;
      setIsBuildGuideOpen(true);
    }
  }, [isBuildScreen, assetsReady, guideDismissedInSession]);

  const isPlayingDriveLive =
    gameState.status === 'PLAYING' &&
    playPhase === 'DRIVE' &&
    !isGameMenuOpen &&
    !isHowToPlayOpen &&
    !isBlueprintModalOpen &&
    !isMapPreviewOpen;

  const buildFooterWarning = useMemo(() => {
    if (currentLevel.campaignId === 'builder' && blueprint.length === 0) {
      return 'Place parts or try More → Quick Build';
    }
    if (validation.disconnectedIds.size > 0) {
      return 'Connect all parts';
    }
    if (!validation.hasCockpit) {
      const count = blueprint.filter((p) => p.type === 'cockpit').length;
      return count === 0 ? 'Place 1 Cockpit' : 'Keep 1 Cockpit';
    }
    if (validation.overlappingIds.size > 0) {
      return 'Separate overlapping parts';
    }
    if (validation.overLimitTypes.length > 0) {
      return currentLevel.campaignId === 'builder'
        ? 'Remove unavailable part'
        : 'Over part limit';
    }
    return null;
  }, [validation, blueprint, currentLevel.campaignId]);

  const showCockpitHpMeter =
    !currentLevel.isSandbox &&
    (Boolean(currentLevel.sweeper) ||
      Boolean(currentLevel.beastBoss) ||
      (currentLevel.enemies?.length ?? 0) > 0 ||
      hudTelemetry.cockpitHpPercent < 100);

  const [guideAnchors, setGuideAnchors] = useState<{
    parts: {x: number; y: number};
    grid: {x: number; y: number};
    req: {x: number; y: number};
    eye: {x: number; y: number};
    drive: {x: number; y: number};
  } | null>(null);

  useLayoutEffect(() => {
    if (!isBuildGuideOpen || !isBuildScreen) return;
    const measure = () => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const pRect = rightPanelRef.current?.getBoundingClientRect();
      const gRect = buildContainerRef.current?.getBoundingClientRect();
      const rRect = reqBarRef.current?.getBoundingClientRect();
      const eRect = eyeBtnRef.current?.getBoundingClientRect();
      const dRect = startDriveBtnRef.current?.getBoundingClientRect();

      setGuideAnchors({
        parts: pRect
          ? {
              x: clamp(pRect.left + pRect.width * 0.5, 96, vw - 96),
              y: clamp(
                pRect.top + Math.min(180, pRect.height * 0.45),
                64,
                vh - 64,
              ),
            }
          : {x: vw - 110, y: vh * 0.45},
        grid: gRect
          ? {
              x: clamp(gRect.left + gRect.width * 0.5, 116, vw - 116),
              y: clamp(gRect.top + gRect.height * 0.44, 76, vh - 100),
            }
          : {x: vw * 0.5, y: vh * 0.46},
        req: rRect
          ? {
              x: clamp(rRect.left + rRect.width * 0.5, 96, vw - 96),
              y: clamp(rRect.top - 8, 64, vh - 80),
            }
          : {x: 116, y: vh * 0.45},
        eye: eRect
          ? {
              x: clamp(eRect.left + eRect.width * 0.5, 92, vw - 92),
              y: clamp(eRect.bottom + 8, 52, vh - 64),
            }
          : {x: 116, y: vh * 0.65},
        drive: dRect
          ? {
              x: clamp(dRect.left + dRect.width * 0.5, 92, vw - 92),
              y: clamp(dRect.top - 8, 64, vh - 48),
            }
          : {x: 116, y: vh - 64},
      });
    };
    measure();
    const raf = requestAnimationFrame(measure);
    window.addEventListener('resize', measure);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', measure);
    };
  }, [isBuildGuideOpen, isBuildScreen, leftRailOpen, rightRailOpen]);

  const cycleBuildTab = useCallback(
    (dir: -1 | 1) => {
      gameAudio.playCrispClick();
      setActiveBuildTab((prev) => {
        const idx = visibleBuildTabs.findIndex((t) => t.id === prev);
        const safeIdx = idx < 0 ? 0 : idx;
        const nextIdx =
          (safeIdx + dir + visibleBuildTabs.length) % visibleBuildTabs.length;
        return visibleBuildTabs[nextIdx].id;
      });
    },
    [visibleBuildTabs],
  );

  const nextCampaignLevel = useMemo(
    () => getNextLevelInCampaign(currentLevel.id),
    [currentLevel.id],
  );

  const currentCampaignMeta = useMemo(
    () =>
      CAMPAIGNS.find((c) => c.id === currentLevel.campaignId) ?? CAMPAIGNS[0],
    [currentLevel.campaignId],
  );

  // Reusable palette tile renderer (with true relative proportion canvas + ∞ badge)
  const renderPaletteTile = (entry: PalettePartEntry) => {
    const stat = inventoryStats[entry.type];
    const isUnlimited = Boolean(stat?.unlimited);
    const remaining = isUnlimited ? Infinity : (stat?.remaining ?? 0);
    const isOver = Boolean(stat?.over);
    const fp = getBasePartFootprint(entry.type, entry.variant);
    const dimLabel =
      entry.type === 'bc_wheel'
        ? `Ø${fp.w.toFixed(1)}`
        : `${fp.w}×${fp.h}`;

    const showBadge =
      isOver ||
      isUnlimited ||
      entry.type === 'motor' ||
      entry.type === 'booster' ||
      entry.type === 'cargo_tray' ||
      entry.type === 'heavy_ram' ||
      entry.type === 'spike' ||
      (entry.type === 'cockpit' && remaining > 0);

    const isSelected =
      buildMode === 'place' &&
      activeTool.type === entry.type &&
      resolvePartVariant(activeTool.type, activeTool.variant) ===
        resolvePartVariant(entry.type, entry.variant);

    return (
      <button
        key={entry.key}
        type="button"
        title={`${entry.name} (${dimLabel}) — ${entry.caption}`}
        aria-label={`${entry.name} (${dimLabel}): ${entry.caption}`}
        onPointerDown={(e) => {
          if (e.button !== 0 && e.pointerType === 'mouse') return;
          paletteDragRef.current = {
            type: entry.type,
            variant: entry.variant,
            pointerId: e.pointerId,
            startX: e.clientX,
            startY: e.clientY,
            active: false,
          };
        }}
        onClick={() => {
          gameAudio.playCrispClick();
          setActiveTool({
            type: entry.type,
            variant: entry.variant,
          });
          setBuildMode('place');
          setSelectedPartId(null);
        }}
        className={`group relative rounded-xl p-1 sm:p-1.5 [@media(max-height:460px)]:p-1 min-h-[68px] [@media(max-height:460px)]:min-h-[58px] transition-all flex flex-col items-center justify-center gap-0.5 text-center ${
          isOver
            ? 'border-2 border-[#B92543] bg-[#48222D]'
            : isSelected
              ? 'border-2 border-[#1A725C] bg-[#123B35] shadow-sm'
              : 'border border-transparent bg-[#081E20] hover:border-[#4C7276] hover:bg-[#0D292E]'
        } ${!isUnlimited && remaining === 0 && !isOver ? 'opacity-45' : ''}`}>
        {showBadge && (
          <span
            className={`absolute top-1 right-1 px-1.5 py-[1px] rounded-md text-[8.5px] font-mono font-semibold leading-none pointer-events-none ${
              isOver
                ? 'bg-[#B92543] text-white'
                : isUnlimited
                  ? 'bg-[#1A725C] text-white'
                  : entry.type === 'spike'
                    ? 'bg-[#D93150] text-white'
                    : 'bg-[#123B35] text-[#80EBC1] border border-[#4C7276]'
            }`}>
            {isOver
              ? `${stat?.used}/${stat?.cap}`
              : isUnlimited
                ? '∞'
                : `×${remaining}`}
          </span>
        )}

        <div className="w-[64px] h-[48px] sm:w-[70px] sm:h-[52px] [@media(max-height:460px)]:w-[56px] [@media(max-height:460px)]:h-[42px] flex items-center justify-center shrink-0">
          <PartThumbnailCanvas
            type={entry.type}
            variant={entry.variant}
            assets={assets}
            pxPerFineCell={sharedPaletteScale}
            width={70}
            height={52}
          />
        </div>

        <span className="w-full text-[9.5px] sm:text-[10px] [@media(max-height:460px)]:text-[9px] font-semibold text-[#FFF6DF] leading-tight truncate">
          {entry.shortName}
        </span>
      </button>
    );
  };

  return (
    <div
      className="holiday-game fixed inset-0 overflow-hidden touch-none flex flex-col select-none"
      style={{
        backgroundColor: THEME.workshopBg,
        color: THEME.charcoal,
        fontFamily: THEME.fontDisplay,
      }}>
      <HolidayLights className="holiday-shell-lights" />
      {!assetsReady && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#081E20] text-[#FFF6DF]">
          <div className="w-11 h-11 rounded-full border-[3px] border-[#31555A] border-t-[#1A725C] animate-spin mb-3" />
          <div className="text-sm font-semibold tracking-wide text-[#B4D3CE]">
            Opening Santa’s workshop...
          </div>
        </div>
      )}

      {isGiftWorkshopOpen && assetsReady && <Suspense fallback={<div className="gift-backdrop"><button className="gift-secondary" onClick={() => setIsGiftWorkshopOpen(false)}>Opening gift workshop… Close</button></div>}>
        <GiftWorkshop initialCode={giftRoomCode} currentBlueprint={isBuildScreen ? exportedBlueprintJson : null} assets={assets} onClose={() => setIsGiftWorkshopOpen(false)} onLoad={loadMachineGift} />
      </Suspense>}

      <BackgroundMusic
        url={BACKGROUND_MUSIC_URL}
        isPlaying={isMusicPlaying}
        isMuted={isMusicMuted}
        volume={getConfig('defaultMusicVolume') as number}
      />

      {/* ================================================================= */}
      {/* SCREEN 1 & 2: SCROLLABLE LANDING PAGE & LEVEL SELECT              */}
      {/* ================================================================= */}
      {gameState.status === 'START' && !autoStartPending && assetsReady && (
        <div className="relative flex-1 w-full h-full min-h-0 flex flex-col overflow-hidden bg-[#081E20]">
          {/* --- SCREEN 1: FULL-SCREEN SCROLLABLE LANDING PAGE --- */}
          {startScreenView === 'LANDING' && (
            <LandingPage
              assets={assets}
              reducedMotion={progress.reducedMotion}
              isMuted={isSfxMuted && isMusicMuted}
              onToggleMute={() => {
                const nextMuted = gameAudio.toggleMute();
                setIsSfxMuted(nextMuted);
                setIsMusicMuted(nextMuted);
              }}
              onOpenGiftWorkshop={openGiftWorkshop}
              onOpenSettings={() => setIsLandingSettingsOpen(true)}
              onStartBuilding={() => setStartScreenView('LEVEL_SELECT')}
            />
          )}

          {/* --- SCREEN 2: MODERN WORKSHOP LEVEL SELECT --- */}
          {startScreenView === 'LEVEL_SELECT' && (
            <div
              data-overlay-container=""
              className="relative z-10 w-full h-full flex flex-col bg-[#081E20]">
              {/* Top Bar */}
              <div className="w-full bg-[#123337] border-b border-[#31555A] px-3 sm:px-6 py-2.5 [@media(max-height:460px)]:py-1.5 flex items-center justify-between gap-2 shrink-0">
                <button
                  type="button"
                  onClick={openLandingScreen}
                  aria-label="Back to Landing Page"
                  className="min-h-[38px] [@media(max-height:460px)]:min-h-[32px] px-3 py-1.5 rounded-xl border border-[#31555A] bg-[#123337] hover:bg-[#0D292E] text-[#FFF6DF] font-semibold text-xs sm:text-sm flex items-center gap-1.5 shrink-0 transition-colors">
                  <ArrowLeft size={15} />
                  <span>Back</span>
                </button>

                <div className="flex items-center gap-2 min-w-0">
                  <WorkshopBrandMark size={24} />
                  <h1 className="text-base sm:text-xl [@media(max-height:460px)]:text-base font-semibold tracking-tight text-[#FFF6DF] truncate">
                    Choose a Course
                  </h1>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {activeCampaignId !== 'free_play' && (
                    <span
                      title="Campaign Badges Earned"
                      className="px-2.5 py-1 rounded-lg bg-[#48222D] border border-[#D93150]/30 text-[#FF8497] font-mono font-semibold text-xs sm:text-sm tabular-nums whitespace-nowrap">
                      {activeCampaignBadgesEarned}/
                      {activeCampaignLevels.length * 3} ★
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      gameAudio.playCrispClick();
                      setIsLandingSettingsOpen(true);
                    }}
                    aria-label="Workshop Settings"
                    title="Settings"
                    className="w-9 h-9 [@media(max-height:460px)]:w-8 [@media(max-height:460px)]:h-8 rounded-xl border border-[#31555A] bg-[#123337] hover:bg-[#0D292E] text-[#B4D3CE] hover:text-[#FFF6DF] flex items-center justify-center transition-colors">
                    <Settings size={16} />
                  </button>
                </div>
              </div>

              <ChristmasNote className="course-christmas-note" />
              {/* Four-Tab Campaign Switcher */}
              <div className="w-full px-3 sm:px-6 pt-3 pb-1 [@media(max-height:460px)]:pt-2 [@media(max-height:460px)]:pb-1 shrink-0">
                <div
                  role="tablist"
                  aria-label="Game Modes"
                  className="max-w-4xl mx-auto grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 rounded-2xl border border-[#31555A] bg-[#0D292E]">
                  {CAMPAIGNS.map((camp) => {
                    const isActive = activeCampaignId === camp.id;
                    const count = getLevelsByCampaign(camp.id).length;
                    return (
                      <button
                        key={camp.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => {
                          gameAudio.playCrispClick();
                          setActiveCampaignId(camp.id);
                        }}
                        className={`min-h-[38px] [@media(max-height:460px)]:min-h-[30px] px-2.5 py-1 rounded-xl font-semibold text-[11px] sm:text-xs md:text-sm [@media(max-height:460px)]:text-xs transition-all flex items-center justify-center gap-1.5 truncate ${
                          isActive
                            ? 'bg-[#1A725C] text-white shadow-sm'
                            : 'bg-transparent text-[#B4D3CE] hover:bg-[#123337]/80 hover:text-[#FFF6DF]'
                        }`}>
                        <span className="truncate">
                          {isMobile ? camp.shortLabel : camp.label}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded-md font-mono text-[10px] tabular-nums shrink-0 ${
                            isActive
                              ? 'bg-[#123337]/20 text-white'
                              : 'bg-[#123337] text-[#B4D3CE] border border-[#31555A]'
                          }`}>
                          {camp.id === 'free_play' ? '∞' : count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Course Cards / Free Play Sandbox Card */}
              <div className="flex-1 min-h-0 overflow-y-auto touch-auto px-3 sm:px-6 py-4 [@media(max-height:460px)]:py-2">
                <div className="max-w-5xl mx-auto min-h-full flex flex-col justify-center">
                  {activeCampaignId === 'free_play' ? (
                    <div className="max-w-xl mx-auto w-full">
                      {activeCampaignLevels.map((lvl) => (
                        <button
                          key={lvl.id}
                          type="button"
                          onClick={() => {
                            gameAudio.playConfirmSelect();
                            startRun(lvl.id, gameState.score, false);
                          }}
                          className="w-full text-left bg-[#123337] hover:border-[#1A725C] border border-[#31555A] rounded-2xl p-6 [@media(max-height:460px)]:p-4 shadow-sm hover:shadow-md transition-all flex flex-col gap-3.5 [@media(max-height:460px)]:gap-2">
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              <span className="px-2.5 py-1 rounded-lg bg-[#123B35] border border-[#2F855A]/25 text-[#80EBC1] font-mono font-semibold text-xs">
                                ∞ SANDBOX
                              </span>
                              <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#FFF6DF]">
                                Free Play
                              </h2>
                            </div>
                            <span className="px-4 py-2 rounded-xl bg-[#D93150] text-white font-semibold text-xs sm:text-sm flex items-center gap-1.5 shadow-sm">
                              <Play size={14} />
                              <span>Open Sandbox</span>
                            </span>
                          </div>

                          <CourseSchematicCanvas level={lvl} assets={assets} compact />
                          <p className="text-xs sm:text-sm text-[#B4D3CE] leading-relaxed">
                            Build freely on an expandable 64×40 workbench with
                            unlimited parts, Hover Fans, Spring Hoppers, Offroad
                            Tires &amp; Toy Rockets. Explore 5 peaceful zones
                            with zero timers or hazards.
                          </p>

                          <div className="flex flex-wrap gap-1.5">
                            {(lvl.sandboxZones ?? []).map((z) => (
                              <span
                                key={z.id}
                                className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-[#081E20] border border-[#31555A] text-[#80EBC1] flex items-center gap-1.5">
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{backgroundColor: z.color}}
                                />
                                {z.name}
                              </span>
                            ))}
                          </div>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div
                      className={`grid gap-3 [@media(max-height:460px)]:gap-2 ${
                        activeCampaignLevels.length > 6
                          ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 [@media(max-height:460px)]:grid-cols-4'
                          : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 [@media(max-height:460px)]:grid-cols-3'
                      }`}>
                      {activeCampaignLevels.map((lvl) => {
                        const ach = progress.achievements[lvl.id];
                        const accentPalette = [
                          '#61DCA7',
                          '#FF617B',
                          '#FFD26C',
                          '#69C8FF',
                          '#B8A0FF',
                        ];
                        const accentColor =
                          accentPalette[
                            (lvl.campaignIndex - 1) % accentPalette.length
                          ];
                        return (
                          <button
                            key={lvl.id}
                            type="button"
                            onClick={() => {
                              gameAudio.playConfirmSelect();
                              startRun(lvl.id, gameState.score, false);
                            }}
                            className="group text-left bg-[#123337] hover:border-[#1A725C] border border-[#31555A] rounded-2xl p-4 [@media(max-height:460px)]:p-2.5 shadow-sm hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 transition-all flex flex-col justify-between gap-3 [@media(max-height:460px)]:gap-1.5 min-h-[104px] [@media(max-height:460px)]:min-h-[72px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#1A725C]">
                            <div className="flex flex-col gap-1.5">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  aria-hidden="true"
                                  className="w-2 h-6 [@media(max-height:460px)]:h-4 rounded-full shrink-0"
                                  style={{backgroundColor: accentColor}}
                                />
                                <div className="font-semibold text-sm sm:text-[15px] [@media(max-height:460px)]:text-xs tracking-tight text-[#FFF6DF] leading-tight">
                                  {lvl.campaignIndex}. {lvl.name}
                                </div>
                              </div>
                              <p className="text-[11px] text-[#B4D3CE] leading-snug line-clamp-2 [@media(max-height:460px)]:hidden">
                                {lvl.goalSummary}
                              </p>
                            </div>

                            <CourseSchematicCanvas level={lvl} assets={assets} compact />
                            <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#0D292E]">
                              <div className="flex items-center gap-1">
                                {[
                                  {
                                    key: 'C',
                                    label: 'Completion',
                                    earned: Boolean(ach?.completion),
                                  },
                                  {
                                    key: 'E',
                                    label: 'Efficiency',
                                    earned: Boolean(ach?.efficiency),
                                  },
                                  {
                                    key: 'M',
                                    label: 'Mastery',
                                    earned: Boolean(ach?.mastery),
                                  },
                                ].map((badge) => (
                                  <span
                                    key={badge.key}
                                    title={`${badge.label}: ${badge.earned ? 'Earned' : 'Not yet earned'}`}
                                    aria-label={`${badge.label}: ${badge.earned ? 'Earned' : 'Not yet earned'}`}
                                    className={`w-5 h-5 rounded-full border flex items-center justify-center ${
                                      badge.earned
                                        ? 'bg-[#48222D] border-[#D93150] text-[#FF8497]'
                                        : 'bg-[#081E20] border-[#31555A] text-[#B8C4D0]'
                                    }`}>
                                    <Star
                                      size={10}
                                      fill={
                                        badge.earned ? 'currentColor' : 'none'
                                      }
                                    />
                                  </span>
                                ))}
                              </div>
                              <span className="text-[11px] font-semibold text-[#80EBC1] group-hover:text-[#FF8497] transition-colors">
                                Build →
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* SCREEN 3: 3-COLUMN BUILD SCREEN (LEFT RAIL · CANVAS · RIGHT PARTS) */}
      {/* ================================================================= */}
      {isBuildScreen && assetsReady && (
        <div className="relative flex-1 w-full min-h-0 flex flex-row overflow-hidden bg-[#0D292E]">
          {/* Narrow-viewport backdrop when Left Course Rail drawer is open */}
          {isNarrowBuildViewport && leftRailOpen && (
            <div
              onClick={() => setLeftRailOpen(false)}
              className="fixed inset-0 z-20 bg-[#020E16]/70 backdrop-blur-[1px]"
              aria-hidden="true"
            />
          )}

          {/* 1. COMPACT LEFT COURSE RAIL (Course Context, Requirements, Map & Launch) */}
          {leftRailOpen && (
            <aside
              ref={leftPanelRef}
              aria-label="Course details and launch"
              className={`${
                isNarrowBuildViewport
                  ? 'absolute inset-y-0 left-0 w-[264px] max-w-[85vw] shadow-xl z-30'
                  : 'w-[228px] xl:w-[254px] shrink-0 z-10'
              } bg-[#123337] border-r border-[#31555A] flex flex-col min-h-0`}>
              {/* Top Navigation Row */}
              <div className="px-3 py-2.5 border-b border-[#0D292E] flex items-center justify-between gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={openLevelSelectScreen}
                  aria-label="Back to Level Select"
                  className="min-h-[34px] px-2.5 py-1 rounded-lg border border-[#31555A] bg-[#123337] hover:bg-[#0D292E] text-[#FFF6DF] font-semibold text-xs flex items-center gap-1 transition-colors shrink-0">
                  <ArrowLeft size={13} />
                  <span>Back</span>
                </button>

                <span className="px-2 py-0.5 rounded-full bg-[#123B35] text-[#80EBC1] text-[10px] font-semibold truncate">
                  {currentCampaignMeta.shortLabel}
                </span>

                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setLeftRailOpen(false);
                  }}
                  aria-label="Collapse course panel"
                  title="Collapse panel"
                  className="w-7 h-7 rounded-lg border border-transparent hover:border-[#31555A] hover:bg-[#0D292E] text-[#B4D3CE] flex items-center justify-center shrink-0">
                  {isNarrowBuildViewport ? <X size={14} /> : '‹'}
                </button>
              </div>

              {/* Scrollable Course Context, Requirements, Map & Launch */}
              <div className="flex-1 min-h-0 overflow-y-auto touch-auto p-3.5 flex flex-col gap-3.5">
                {/* Course Title & Concise Objective */}
                <div className="flex flex-col gap-1">
                  <h1 className="text-base sm:text-lg font-semibold tracking-tight text-[#FFF6DF] leading-tight">
                    {currentLevel.isSandbox
                      ? 'Free Play'
                      : `${currentLevel.campaignIndex}. ${currentLevel.name}`}
                  </h1>
                  <p className="text-xs text-[#B4D3CE] leading-snug">
                    {currentLevel.goalSummary}
                  </p>
                  {isExpandableLevel(currentLevel) && (
                    <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                      <span className="text-[10px] font-mono font-semibold text-[#80EBC1]">
                        Grid: {sandboxBounds.maxCol - sandboxBounds.minCol}×
                        {sandboxBounds.maxRow - sandboxBounds.minRow}
                      </span>
                      {currentLevel.unlimitedInventory &&
                        !currentLevel.isSandbox && (
                          <span className="px-1.5 py-0.5 rounded-md bg-[#1A725C] text-white font-mono text-[9.5px] font-semibold">
                            Unlimited Kit · ∞
                          </span>
                        )}
                    </div>
                  )}
                </div>

                {/* Live Requirements Panel */}
                <div
                  ref={reqBarRef}
                  className="rounded-xl border border-[#31555A] bg-[#081E20] p-3 flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-[#B4D3CE]">
                      {currentLevel.isSandbox ? 'Sandbox Status' : 'Requirements'}
                    </span>
                    {validation.valid && !currentLevel.isSandbox && (
                      <span className="px-1.5 py-0.5 rounded-md bg-[#123B35] text-[#80EBC1] text-[10px] font-semibold">
                        Ready
                      </span>
                    )}
                  </div>

                  {currentLevel.isSandbox ? (
                    <div className="flex flex-col gap-1.5 text-xs font-semibold text-[#FFF6DF]">
                      <div className="flex items-center justify-between">
                        <span>Cockpit</span>
                        <span
                          className="font-mono font-semibold tabular-nums"
                          style={{
                            color: validation.hasCockpit
                              ? '#80EBC1'
                              : '#FF8497',
                          }}>
                          {blueprint.filter((p) => p.type === 'cockpit').length}
                          /1
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span>Parts Placed</span>
                        <span className="font-mono font-semibold tabular-nums text-[#B4D3CE]">
                          {blueprint.length} (∞)
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      {requirementItems.map((req) => (
                        <div
                          key={req.partType}
                          className="flex items-baseline justify-between gap-2 text-xs sm:text-[13px] leading-tight">
                          <span className="font-semibold text-[#FFF6DF]">
                            {req.label}
                          </span>
                          <span className="font-mono font-semibold tabular-nums whitespace-nowrap">
                            <span
                              style={{
                                color: req.met
                                  ? '#80EBC1'
                                  : req.prohibited
                                    ? '#FF8497'
                                    : '#8A96A6',
                              }}>
                              {req.have}
                            </span>
                            <span className="text-[#FFF6DF]">
                              {req.prohibited
                                ? ' (0 max)'
                                : ` / ${req.minCount}`}
                            </span>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {buildFooterWarning && (
                    <div
                      role="status"
                      aria-live="polite"
                      className="pt-1.5 border-t border-[#31555A] text-xs font-semibold text-[#FF8497]">
                      {buildFooterWarning}
                    </div>
                  )}
                  {!buildFooterWarning && validation.advisoryWarning && (
                    <div className="pt-1.5 border-t border-[#31555A] text-[11px] font-semibold text-[#B45309]">
                      {validation.advisoryWarning}
                    </div>
                  )}
                </div>

                {/* Quick Build: Beast Buster shortcut on Level 6 */}
                {currentLevel.id === 6 && (
                  <button
                    type="button"
                    onClick={handleQuickBuild}
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-[#D93150]/40 bg-[#48222D] hover:bg-[#5F2939] text-[#FF8497] font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors">
                    <Sparkles size={14} className="text-[#FF8497] shrink-0" />
                    <span>Quick Build: Beast Buster</span>
                  </button>
                )}

                {/* Map Preview Button */}
                <button
                  ref={eyeBtnRef}
                  type="button"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setIsMoreMenuOpen(false);
                    setIsMapPreviewOpen(true);
                  }}
                  aria-label="Open Map Preview"
                  title={currentLevel.isSandbox ? 'Zone Map' : 'Map Preview'}
                  className="w-full min-h-[40px] px-3.5 py-2 rounded-xl border border-[#1A725C]/30 bg-[#123B35] hover:bg-[#1B4640] text-[#80EBC1] font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 transition-colors">
                  <GeometricEyeIcon size={16} />
                  <span>{currentLevel.isSandbox ? 'Zone Map' : 'Map'}</span>
                </button>

                {/* Primary Tangerine Start Drive CTA */}
                <button
                  ref={startDriveBtnRef}
                  type="button"
                  disabled={!validation.valid}
                  title={
                    validation.valid
                      ? 'Start Drive (B)'
                      : (buildFooterWarning ?? 'Complete build requirements')
                  }
                  onClick={() => launchMachine()}
                  className={`w-full min-h-[48px] px-4 py-2.5 rounded-xl font-semibold text-sm sm:text-base tracking-wide flex items-center justify-center gap-2 transition-all ${
                    validation.valid
                      ? 'bg-[#D93150] hover:bg-[#B92543] text-white shadow-sm active:translate-y-0.5 cursor-pointer'
                      : 'bg-[#0D292E] text-[#8A96A6] border border-[#31555A] cursor-not-allowed'
                  }`}>
                  <Play size={16} />
                  <span>Start Drive</span>
                </button>
              </div>
              <ChristmasNote className="builder-christmas-note" illustrated />
            </aside>
          )}

          {/* 2. BROAD CENTRAL CONSTRUCTION CANVAS & TOP EDITOR TOOLBAR */}
          <div className="flex-1 min-w-0 flex flex-col min-h-0 bg-[#0D292E]">
            {/* Top Editor Toolbar */}
            <div className="w-full px-2 sm:px-3 py-1.5 [@media(max-height:460px)]:py-1 bg-[#123337] border-b border-[#31555A] flex flex-nowrap items-center justify-between gap-1.5 shrink-0 z-20 overflow-x-auto">
              <div className="flex items-center gap-1 shrink-0">
                {!leftRailOpen && (
                  <>
                    <button
                      type="button"
                      onClick={openLevelSelectScreen}
                      aria-label="Back to Level Select"
                      title="Back to Level Select"
                      className="min-h-[36px] [@media(max-height:460px)]:min-h-[32px] px-2 py-1 rounded-lg border border-[#31555A] bg-[#123337] hover:bg-[#0D292E] text-[#FFF6DF] font-semibold text-[11px] flex items-center gap-1 shrink-0">
                      <ArrowLeft size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        gameAudio.playCrispClick();
                        setLeftRailOpen(true);
                      }}
                      aria-label="Open course details and requirements"
                      title="Course & Requirements"
                      className="min-h-[36px] [@media(max-height:460px)]:min-h-[32px] px-2.5 py-1 rounded-lg border border-[#31555A] bg-[#123B35] hover:bg-[#1B4640] text-[#80EBC1] font-semibold text-[11px] flex items-center gap-1.5 whitespace-nowrap shrink-0">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          validation.valid ? 'bg-[#1A725C]' : 'bg-[#D93150]'
                        }`}
                      />
                      <span className="max-w-[96px] truncate">
                        {currentLevel.isSandbox
                          ? 'Free Play'
                          : `${currentLevel.campaignIndex}. ${currentLevel.name}`}
                      </span>
                    </button>
                  </>
                )}

                {/* Select Mode */}
                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setBuildMode((prev) =>
                      prev === 'select' ? 'place' : 'select',
                    );
                    resolvedGhostRef.current = null;
                  }}
                  title="Select & Move existing parts (Esc)"
                  aria-pressed={buildMode === 'select'}
                  className={`min-h-[36px] [@media(max-height:460px)]:min-h-[32px] px-2.5 py-1 rounded-lg border text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-colors ${
                    buildMode === 'select'
                      ? 'border-[#1A725C] bg-[#1A725C] text-white'
                      : 'border-[#31555A] bg-[#123337] hover:bg-[#0D292E] text-[#FFF6DF]'
                  }`}>
                  Select
                </button>

                {isExpandableLevel(currentLevel) && (
                  <button
                    type="button"
                    onClick={() => {
                      gameAudio.playCrispClick();
                      setBuildMode((prev) =>
                        prev === 'pan' ? 'place' : 'pan',
                      );
                      resolvedGhostRef.current = null;
                    }}
                    title="Drag to pan the expandable grid"
                    aria-pressed={buildMode === 'pan'}
                    className={`min-h-[36px] [@media(max-height:460px)]:min-h-[32px] px-2.5 py-1 rounded-lg border text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-colors ${
                      buildMode === 'pan'
                        ? 'border-[#1A725C] bg-[#1A725C] text-white'
                        : 'border-[#31555A] bg-[#123337] hover:bg-[#0D292E] text-[#FFF6DF]'
                    }`}>
                    Pan
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleRotate}
                  title="Rotate 90° (R)"
                  className={`min-h-[36px] [@media(max-height:460px)]:min-h-[32px] px-2.5 py-1 rounded-lg border text-[11px] sm:text-xs font-semibold whitespace-nowrap flex items-center gap-1 transition-colors ${
                    (selectedPart &&
                      isPartRotatable(
                        selectedPart.type,
                        selectedPart.variant,
                      )) ||
                    (buildMode === 'place' &&
                      !selectedPart &&
                      isPartRotatable(activeTool.type, activeTool.variant))
                      ? 'border-[#D93150]/50 bg-[#48222D] text-[#FF8497] hover:bg-[#5F2939]'
                      : 'border-[#31555A] bg-[#123337] hover:bg-[#0D292E] text-[#FFF6DF]'
                  }`}>
                  <RotateCw size={12} />
                  <span className="max-[520px]:hidden">Rotate</span>
                </button>

                <button
                  type="button"
                  onClick={handleDeleteSelected}
                  disabled={!selectedPart}
                  title="Remove Selected Part (Del)"
                  className={`min-h-[36px] [@media(max-height:460px)]:min-h-[32px] px-2.5 py-1 rounded-lg border disabled:opacity-40 text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-colors ${
                    selectedPart
                      ? 'border-[#B92543] bg-[#B92543] text-white hover:bg-[#9E1D37]'
                      : 'border-[#31555A] bg-[#123337] text-[#B4D3CE]'
                  }`}>
                  Remove
                </button>

                <button
                  type="button"
                  onClick={handleUndo}
                  disabled={undoStack.length === 0}
                  title="Undo (Ctrl+Z)"
                  className="min-h-[36px] [@media(max-height:460px)]:min-h-[32px] px-2.5 py-1 rounded-lg border border-[#31555A] bg-[#123337] disabled:opacity-40 hover:bg-[#0D292E] text-[#FFF6DF] text-[11px] sm:text-xs font-semibold whitespace-nowrap transition-colors">
                  Undo
                </button>

                {/* Expandable Workbench Zoom Controls (- / + / Fit) */}
                {isExpandableLevel(currentLevel) && (
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        setBuildZoom((z) => {
                          const n = clamp(
                            Number((z - 0.2).toFixed(2)),
                            0.25,
                            2.4,
                          );
                          buildZoomRef.current = n;
                          expandSandboxBoundsForViewport(
                            buildPanRef.current.x,
                            buildPanRef.current.y,
                            n,
                          );
                          return n;
                        })
                      }
                      title="Zoom Out"
                      aria-label="Zoom Out"
                      className="min-h-[36px] min-w-[28px] [@media(max-height:460px)]:min-h-[32px] px-1.5 rounded-lg border border-[#31555A] bg-[#123337] hover:bg-[#0D292E] text-[#FFF6DF] text-xs font-semibold">
                      −
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setBuildZoom((z) => {
                          const n = clamp(
                            Number((z + 0.2).toFixed(2)),
                            0.25,
                            2.4,
                          );
                          buildZoomRef.current = n;
                          return n;
                        })
                      }
                      title="Zoom In"
                      aria-label="Zoom In"
                      className="min-h-[36px] min-w-[28px] [@media(max-height:460px)]:min-h-[32px] px-1.5 rounded-lg border border-[#31555A] bg-[#123337] hover:bg-[#0D292E] text-[#FFF6DF] text-xs font-semibold">
                      +
                    </button>
                    <button
                      type="button"
                      onClick={handleFitSandboxView}
                      title="Fit Contraption & Reset View"
                      className="min-h-[36px] [@media(max-height:460px)]:min-h-[32px] px-2 rounded-lg border border-[#31555A] bg-[#123337] hover:bg-[#0D292E] text-[#FFF6DF] text-[11px] font-semibold">
                      Fit
                    </button>
                  </div>
                )}

                <button type="button" onClick={openGiftWorkshop} aria-label="Open Gift Workshop" title="Gift Workshop" className="min-h-[36px] px-2.5 rounded-lg border border-[#A98443] bg-[#3B3524] text-[#FFD46C] text-[11px] font-semibold whitespace-nowrap">🎁 <span className="hidden sm:inline">Gifts</span></button>

                <div ref={moreMenuRef} className="relative">
                  <button
                    type="button"
                    aria-haspopup="menu"
                    aria-expanded={isMoreMenuOpen}
                    onClick={() => {
                      gameAudio.playCrispClick();
                      setIsMoreMenuOpen((prev) => !prev);
                    }}
                    className={`min-h-[36px] [@media(max-height:460px)]:min-h-[32px] px-2.5 py-1 rounded-lg border text-[11px] sm:text-xs font-semibold whitespace-nowrap flex items-center gap-1 transition-colors ${
                      isMoreMenuOpen
                        ? 'border-[#1A725C] bg-[#1A725C] text-white'
                        : 'border-[#31555A] bg-[#123337] hover:bg-[#0D292E] text-[#FFF6DF]'
                    }`}>
                    <span>More</span>
                    <span
                      aria-hidden="true"
                      className="text-[10px] leading-none">
                      ▾
                    </span>
                  </button>

                  {isMoreMenuOpen && (
                    <div
                      role="menu"
                      aria-label="More build tools"
                      className="absolute left-0 top-full mt-1.5 z-30 w-56 max-h-[calc(100dvh-64px)] overflow-y-auto touch-auto rounded-xl border border-[#31555A] bg-[#123337] shadow-lg p-1.5 flex flex-col gap-0.5">
                      {currentLevel.isSandbox ? (
                        <>
                          <div className="px-2.5 pt-1 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#B4D3CE]">
                            Sandbox Templates
                          </div>
                          {SANDBOX_TEMPLATES.map((tpl) => (
                            <button
                              key={tpl.id}
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setIsMoreMenuOpen(false);
                                handleLoadSandboxTemplate(tpl.id);
                              }}
                              className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg hover:bg-[#123B35] text-left text-xs font-semibold text-[#FFF6DF] flex items-center gap-2">
                              <Sparkles
                                size={13}
                                className="text-[#80EBC1] shrink-0"
                              />
                              <span>{tpl.label}</span>
                            </button>
                          ))}
                        </>
                      ) : (
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setIsMoreMenuOpen(false);
                            handleQuickBuild();
                          }}
                          className="w-full min-h-[40px] px-2.5 py-1.5 rounded-lg hover:bg-[#123B35] text-left text-xs font-semibold text-[#FFF6DF] flex items-center gap-2">
                          <Sparkles size={14} className="text-[#FF8497]" />
                          <span>
                            {currentLevel.id === 6
                              ? 'Quick Build: Beast Buster'
                              : 'Quick Build'}
                          </span>
                        </button>
                      )}

                      <button
                        type="button"
                        role="menuitem"
                        disabled={isCockpitOnlyCenter}
                        onClick={() => {
                          setIsMoreMenuOpen(false);
                          handleClearToCockpit();
                        }}
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg hover:bg-[#48222D] disabled:opacity-40 text-left text-xs font-semibold text-[#FFF6DF] flex items-center justify-between gap-2">
                        <span>Clear</span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        disabled={redoStack.length === 0}
                        onClick={() => {
                          setIsMoreMenuOpen(false);
                          handleRedo();
                        }}
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg hover:bg-[#0D292E] disabled:opacity-40 text-left text-xs font-semibold text-[#FFF6DF] flex items-center justify-between gap-2">
                        <span>Redo</span>
                        <span className="text-[10px] font-mono text-[#B4D3CE]">
                          Ctrl+Y
                        </span>
                      </button>

                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => openBlueprintModal('export')}
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg hover:bg-[#0D292E] text-left text-xs font-semibold text-[#FFF6DF] flex items-center justify-between gap-2">
                        <span className="flex items-center gap-2">
                          <Package size={14} className="text-[#80EBC1]" />
                          <span>Blueprint</span>
                        </span>
                        <span className="text-[10px] font-mono text-[#B4D3CE]">
                          JSON
                        </span>
                      </button>

                      <div className="my-1 border-t border-[#0D292E]" />

                      <button
                        type="button"
                        role="menuitemcheckbox"
                        aria-checked={showCoM}
                        onClick={() => {
                          gameAudio.playCrispClick();
                          setShowCoM((prev) => !prev);
                        }}
                        className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg hover:bg-[#0D292E] text-left text-xs font-semibold text-[#FFF6DF] flex items-center justify-between gap-2">
                        <span>Center of Mass (CoM)</span>
                        <span
                          aria-hidden="true"
                          className={`w-9 h-5 rounded-full p-0.5 flex items-center transition-colors shrink-0 ${
                            showCoM
                              ? 'bg-[#1A725C] justify-end'
                              : 'bg-[#4C7276] justify-start'
                          }`}>
                          <span className="w-4 h-4 rounded-full bg-[#123337] shadow-sm" />
                        </span>
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setIsMoreMenuOpen(false);
                    setIsBuildGuideOpen(true);
                  }}
                  aria-label="Show Build Guide"
                  title="Build Guide (?)"
                  className="min-h-[36px] min-w-[34px] [@media(max-height:460px)]:min-h-[32px] [@media(max-height:460px)]:min-w-[30px] px-2 py-1 rounded-lg border border-[#31555A] bg-[#123337] hover:bg-[#0D292E] text-[#B4D3CE] hover:text-[#FFF6DF] font-semibold text-xs flex items-center justify-center shrink-0">
                  ?
                </button>
              </div>

              {/* Right Toolbar Cluster: Always-reachable Map & Start when Left Rail is collapsed + Parts Toggle */}
              <div className="flex items-center gap-1.5 shrink-0">
                {!leftRailOpen && (
                  <>
                    <button
                      ref={eyeBtnRef}
                      type="button"
                      onClick={() => {
                        gameAudio.playCrispClick();
                        setIsMoreMenuOpen(false);
                        setIsMapPreviewOpen(true);
                      }}
                      aria-label="Open Map Preview"
                      title={currentLevel.isSandbox ? 'Zone Map' : 'Map Preview'}
                      className="min-h-[36px] [@media(max-height:460px)]:min-h-[32px] px-2.5 py-1 rounded-lg border border-[#1A725C]/30 bg-[#123B35] hover:bg-[#1B4640] text-[#80EBC1] font-semibold text-[11px] flex items-center gap-1 shrink-0">
                      <GeometricEyeIcon size={14} />
                      <span>Map</span>
                    </button>

                    <button
                      ref={startDriveBtnRef}
                      type="button"
                      disabled={!validation.valid}
                      title={
                        validation.valid
                          ? 'Start (B)'
                          : (buildFooterWarning ?? 'Complete build requirements')
                      }
                      onClick={() => launchMachine()}
                      className={`min-h-[36px] [@media(max-height:460px)]:min-h-[32px] px-3 py-1 rounded-lg font-semibold text-[11px] sm:text-xs flex items-center gap-1 shrink-0 transition-colors ${
                        validation.valid
                          ? 'bg-[#D93150] hover:bg-[#B92543] text-white shadow-sm'
                          : 'bg-[#0D292E] text-[#8A96A6] border border-[#31555A] cursor-not-allowed'
                      }`}>
                      <Play size={12} />
                      <span>Start</span>
                    </button>
                  </>
                )}

                {(isNarrowBuildViewport || !rightRailOpen) && (
                  <button
                    type="button"
                    onClick={() => {
                      gameAudio.playCrispClick();
                      setRightRailOpen((prev) => !prev);
                    }}
                    aria-label={
                      rightRailOpen ? 'Hide Parts Palette' : 'Show Parts Palette'
                    }
                    className={`min-h-[36px] [@media(max-height:460px)]:min-h-[32px] px-2.5 py-1 rounded-lg border text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors ${
                      rightRailOpen
                        ? 'border-[#1A725C] bg-[#123B35] text-[#80EBC1]'
                        : 'border-[#1A725C] bg-[#1A725C] text-white'
                    }`}>
                    {rightRailOpen ? 'Parts ›' : '‹ Parts'}
                  </button>
                )}
              </div>
            </div>

            {/* Broad Ice-White Construction Grid Canvas */}
            <div
              ref={buildContainerRef}
              className="flex-1 min-h-0 relative w-full overflow-hidden">
              <canvas
                ref={buildCanvasRef}
                onPointerDown={handleBuildCanvasPointerDown}
                onPointerMove={handleBuildCanvasPointerMove}
                onPointerUp={handleBuildCanvasPointerUp}
                onPointerCancel={handleBuildCanvasPointerUp}
                onWheel={handleBuildCanvasWheel}
                onPointerLeave={() => {
                  if (!paletteDragRef.current?.active) {
                    resolvedGhostRef.current = null;
                  }
                }}
                onContextMenu={(e) => e.preventDefault()}
                className={`w-full h-full block ${
                  buildMode === 'pan'
                    ? 'cursor-grab'
                    : buildMode === 'select'
                      ? 'cursor-default'
                      : 'cursor-crosshair'
                }`}
              />

              {validationToast && (
                <div className="absolute top-2.5 left-1/2 -translate-x-1/2 z-20 pointer-events-auto flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#B92543] text-white text-xs font-semibold shadow-md max-w-[92%]">
                  <span>{validationToast}</span>
                  <button
                    type="button"
                    onClick={() => setValidationToast(null)}
                    aria-label="Dismiss message"
                    className="p-0.5 rounded hover:bg-black/15">
                    <X size={13} />
                  </button>
                </div>
              )}
            </div>

            {/* Compact Live Requirements Strip when Left Course Rail is collapsed */}
            {!leftRailOpen && (
              <div
                ref={reqBarRef}
                className="w-full px-3 py-1.5 bg-[#123337] border-t border-[#31555A] flex flex-wrap items-center justify-between gap-x-3 gap-y-1 shrink-0 text-[11px]">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
                  <span className="font-semibold uppercase tracking-wider text-[#B4D3CE] text-[10px]">
                    {currentLevel.isSandbox ? 'Sandbox' : 'Req'}
                  </span>
                  {currentLevel.isSandbox ? (
                    <span className="font-mono font-semibold text-[#FFF6DF]">
                      Cockpit{' '}
                      <span
                        style={{
                          color: validation.hasCockpit ? '#80EBC1' : '#FF8497',
                        }}>
                        {blueprint.filter((p) => p.type === 'cockpit').length}/1
                      </span>{' '}
                      · {blueprint.length} parts (∞)
                    </span>
                  ) : (
                    requirementItems.map((req) => (
                      <span
                        key={req.partType}
                        className="font-semibold text-[#FFF6DF] whitespace-nowrap">
                        {req.label}{' '}
                        <span className="font-mono font-semibold tabular-nums">
                          <span
                            style={{
                              color: req.met
                                ? '#80EBC1'
                                : req.prohibited
                                  ? '#FF8497'
                                  : '#8A96A6',
                            }}>
                            {req.have}
                          </span>
                          <span>
                            {req.prohibited ? ' (0)' : `/${req.minCount}`}
                          </span>
                        </span>
                      </span>
                    ))
                  )}
                </div>
                {buildFooterWarning && (
                  <span
                    role="status"
                    aria-live="polite"
                    className="font-semibold text-[#FF8497] whitespace-nowrap">
                    {buildFooterWarning}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* 3. RIGHT PARTS PALETTE (Tabs, Stock Counts, True Relative Previews & Drag/Drop) */}
          {rightRailOpen && (
            <aside
              ref={rightPanelRef}
              aria-label="Parts palette"
              className={`${
                isNarrowBuildViewport
                  ? 'w-[214px] sm:w-[248px]'
                  : 'w-[278px] lg:w-[316px] xl:w-[356px]'
              } shrink-0 bg-[#123337] border-l border-[#31555A] flex flex-col min-h-0 z-10`}>
              {/* Palette Header */}
              <div className="px-3 py-2 [@media(max-height:460px)]:py-1.5 border-b border-[#0D292E] flex items-center justify-between gap-1.5 shrink-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <h2 className="text-xs sm:text-sm font-semibold tracking-tight text-[#FFF6DF] uppercase shrink-0">
                    Parts
                  </h2>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] [@media(max-height:460px)]:text-[9px] font-mono font-semibold whitespace-nowrap truncate ${
                      activeFamilyStock.over
                        ? 'bg-[#48222D] text-[#FF8497] border border-[#B92543]/40'
                        : currentLevel.unlimitedInventory
                          ? 'bg-[#1A725C] text-white'
                          : !activeFamilyStock.empty
                            ? 'bg-[#123B35] text-[#80EBC1]'
                            : 'bg-[#0D292E] text-[#B4D3CE]'
                    }`}>
                    {activeFamilyStock.text}
                  </span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => cycleBuildTab(-1)}
                    aria-label="Previous part category"
                    className="w-6 h-6 rounded-md border border-[#31555A] bg-[#081E20] hover:bg-[#0D292E] text-[#FFF6DF] text-xs font-semibold flex items-center justify-center">
                    ‹
                  </button>
                  <button
                    type="button"
                    onClick={() => cycleBuildTab(1)}
                    aria-label="Next part category"
                    className="w-6 h-6 rounded-md border border-[#31555A] bg-[#081E20] hover:bg-[#0D292E] text-[#FFF6DF] text-xs font-semibold flex items-center justify-center">
                    ›
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      gameAudio.playCrispClick();
                      setRightRailOpen(false);
                    }}
                    aria-label="Collapse parts palette"
                    title="Collapse palette"
                    className="w-6 h-6 rounded-md border border-transparent hover:border-[#31555A] hover:bg-[#0D292E] text-[#B4D3CE] text-xs font-semibold flex items-center justify-center">
                    »
                  </button>
                </div>
              </div>

              {/* Part Category Tabs */}
              <div
                role="tablist"
                aria-label="Part Categories"
                className={`grid ${visibleBuildTabs.length === 4 ? 'grid-cols-4' : 'grid-cols-3'} gap-1 p-1.5 border-b border-[#0D292E] bg-[#081E20] shrink-0`}>
                {visibleBuildTabs.map((tab) => {
                  const isActive = activeBuildTab === tab.id;
                  const disabled = isBuildTabDisabled(tab.id);
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      disabled={disabled}
                      aria-selected={isActive}
                      title={
                        disabled
                          ? `${tab.label} unavailable on this course`
                          : tab.label
                      }
                      onClick={() => {
                        if (disabled) return;
                        gameAudio.playCrispClick();
                        setActiveBuildTab(tab.id);
                      }}
                      className={`min-h-[30px] [@media(max-height:460px)]:min-h-[26px] px-1 py-0.5 rounded-lg font-semibold text-[10px] sm:text-[11px] tracking-wide transition-colors whitespace-nowrap ${
                        disabled
                          ? 'bg-transparent text-[#94A3B8] line-through cursor-not-allowed'
                          : isActive
                            ? 'bg-[#1A725C] text-white shadow-sm'
                            : 'bg-transparent text-[#B4D3CE] hover:bg-[#123337] hover:text-[#FFF6DF]'
                      }`}>
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* Scrollable Part Grid */}
              <div className="flex-1 min-h-0 overflow-y-auto touch-auto p-2 [@media(max-height:460px)]:p-1.5 bg-[#123337]">
                {activeBuildTab === 'engines' ? (
                  <div className="flex flex-col gap-3">
                    {activeTabEntries.some(
                      (e) => e.engineSubgroup === 'motor',
                    ) && (
                      <div>
                        <div className="flex items-baseline justify-between px-1 mb-1">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#80EBC1]">
                            Motor
                          </span>
                          <span className="text-[9.5px] font-medium text-[#B4D3CE]">
                            Powers wheel axles
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                          {activeTabEntries
                            .filter((e) => e.engineSubgroup === 'motor')
                            .map(renderPaletteTile)}
                        </div>
                      </div>
                    )}

                    {activeTabEntries.some(
                      (e) => e.engineSubgroup === 'booster',
                    ) && (
                      <div>
                        <div className="flex items-baseline justify-between px-1 mb-1">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#FF8497]">
                            Boosters
                          </span>
                          <span className="text-[9.5px] font-medium text-[#B4D3CE]">
                            Fires directional thrust
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                          {activeTabEntries
                            .filter((e) => e.engineSubgroup === 'booster')
                            .map(renderPaletteTile)}
                        </div>
                      </div>
                    )}

                    {activeTabEntries.some(
                      (e) => e.engineSubgroup === 'sandbox',
                    ) && (
                      <div>
                        <div className="flex items-baseline justify-between px-1 mb-1">
                          <span className="text-[10px] font-semibold uppercase tracking-wider text-[#1C8A8A]">
                            Sandbox Gadgets
                          </span>
                          <span className="text-[9.5px] font-medium text-[#B4D3CE]">
                            Space / H / F
                          </span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                          {activeTabEntries
                            .filter((e) => e.engineSubgroup === 'sandbox')
                            .map(renderPaletteTile)}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 [@media(max-height:460px)]:gap-1">
                    {activeTabEntries.map(renderPaletteTile)}
                  </div>
                )}
              </div>
            </aside>
          )}

          {/* 1:1 Grid-Scale Drag Ghost Preview */}
          {paletteDragVisual && (
            <div
              className="fixed z-50 pointer-events-none -translate-x-1/2 -translate-y-1/2 flex flex-col items-center"
              style={{
                left: paletteDragVisual.x,
                top: paletteDragVisual.y,
              }}>
              <DragGhostPreviewCanvas
                type={paletteDragVisual.type}
                variant={paletteDragVisual.variant}
                rotation={
                  isPartRotatable(
                    paletteDragVisual.type,
                    paletteDragVisual.variant,
                  )
                    ? toolRotation
                    : 0
                }
                fineCellSize={paletteDragVisual.cellSize}
                assets={assets}
              />
              <span className="px-2 py-0.5 rounded-md border border-[#31555A] bg-[#123337]/95 text-[10px] font-semibold text-[#FFF6DF] shadow-sm">
                {
                  getPaletteEntry(
                    paletteDragVisual.type,
                    paletteDragVisual.variant,
                  ).shortName
                }
              </span>
            </div>
          )}

          {/* Tap-Anywhere Contextual Build Guide */}
          {isBuildGuideOpen && guideAnchors && (
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Quick Build Guide"
              ref={buildGuideDialogRef}
              tabIndex={-1}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                e.stopPropagation();
                dismissBuildGuide();
              }}
              className="fixed inset-0 z-40 bg-[#020E16]/70 backdrop-blur-[1px] cursor-pointer">
              <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 px-4 py-1.5 rounded-full border border-[#31555A] bg-[#123337] text-[#FFF6DF] text-xs font-semibold shadow-md whitespace-nowrap">
                Tap or click anywhere to start building
              </div>

              <div
                className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center"
                style={{left: guideAnchors.parts.x, top: guideAnchors.parts.y}}>
                <div className="px-3 py-1.5 rounded-xl bg-[#1A725C] text-white font-semibold text-xs sm:text-sm shadow-md whitespace-nowrap">
                  Choose a part →
                </div>
              </div>

              <div
                className="absolute -translate-x-1/2 -translate-y-1/2 pointer-events-none flex flex-col items-center"
                style={{left: guideAnchors.grid.x, top: guideAnchors.grid.y}}>
                <div className="px-3 py-1.5 rounded-xl bg-[#1A725C] text-white font-semibold text-xs sm:text-sm shadow-md whitespace-nowrap">
                  Snap parts &amp; click beams for wheels ↓
                </div>
              </div>

              <div
                className="absolute -translate-x-1/2 pointer-events-none flex flex-col items-center"
                style={{left: guideAnchors.eye.x, top: guideAnchors.eye.y}}>
                <div className="px-3 py-1.5 rounded-xl bg-[#D93150] text-white font-semibold text-xs sm:text-sm shadow-md whitespace-nowrap">
                  ↑ Peek at the map
                </div>
              </div>

              <div
                className="absolute -translate-x-1/2 -translate-y-full pointer-events-none flex flex-col items-center"
                style={{left: guideAnchors.req.x, top: guideAnchors.req.y}}>
                <div className="px-3 py-1.5 rounded-xl bg-[#1A725C] text-white font-semibold text-xs sm:text-sm shadow-md whitespace-nowrap">
                  Check requirements ↓
                </div>
              </div>

              <div
                className="absolute -translate-x-1/2 -translate-y-full pointer-events-none flex flex-col items-center"
                style={{left: guideAnchors.drive.x, top: guideAnchors.drive.y}}>
                <div className="px-3 py-1.5 rounded-xl bg-[#D93150] text-white font-semibold text-xs sm:text-sm shadow-md whitespace-nowrap">
                  Start driving ↓
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* SCREEN 4: PLAY SCREEN (60 Hz Driving Simulation & Modern HUD)     */}
      {/* ================================================================= */}
      {isDriveScreen && (
        <>
          <header className="w-full max-w-full overflow-x-hidden flex flex-wrap items-center justify-between gap-x-1.5 gap-y-1 px-2 sm:px-3 py-1.5 bg-[#123337]/95 backdrop-blur-sm border-b border-[#31555A] z-20 shrink-0">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0 flex-1">
              {playObjectivePills.map((item) => (
                <span
                  key={item.id}
                  className={`px-2 py-0.5 rounded-lg border text-[10px] sm:text-xs font-semibold whitespace-nowrap flex items-center gap-1 ${
                    item.done
                      ? 'border-[#2F855A]/30 bg-[#123B35] text-[#80EBC1]'
                      : item.id === 'boss'
                        ? 'border-[#B92543]/40 bg-[#48222D] text-[#FF8497]'
                        : item.id === 'sandbox_zone'
                          ? 'border-[#1A725C] bg-[#1A725C] text-white'
                          : 'border-[#31555A] bg-[#123B35] text-[#80EBC1]'
                  }`}>
                  {item.done && <span aria-hidden="true">✓</span>}
                  {item.id === 'survive' && !item.done && (
                    <Clock size={11} className="shrink-0" />
                  )}
                  <span>{item.label}</span>
                </span>
              ))}

              {showCockpitHpMeter && (
                <div className="flex items-center gap-1 px-1.5 py-0.5 rounded-lg border border-[#31555A] bg-[#081E20] text-[10px] sm:text-xs font-semibold text-[#FFF6DF] whitespace-nowrap">
                  <Shield size={12} className="text-[#80EBC1] shrink-0" />
                  <span className="max-[400px]:hidden">HP</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {hudTelemetry.cockpitHpPercent}%
                  </span>
                  <div className="w-9 sm:w-12 h-2 bg-[#E2E8F0] rounded-full overflow-hidden max-[480px]:hidden">
                    <div
                      className="h-full transition-all rounded-full"
                      style={{
                        width: `${hudTelemetry.cockpitHpPercent}%`,
                        backgroundColor:
                          hudTelemetry.cockpitHpPercent >= 70
                            ? THEME.workshopGreen
                            : hudTelemetry.cockpitHpPercent >= 35
                              ? THEME.tangerine
                              : THEME.coral,
                      }}
                    />
                  </div>
                </div>
              )}

              {hudTelemetry.hasCargo && (
                <div className="flex items-center gap-1 px-1.5 py-0.5 rounded-lg border border-[#31555A] bg-[#081E20] text-[10px] sm:text-xs font-semibold text-[#FFF6DF] whitespace-nowrap">
                  <Package size={12} className="text-[#1C8A8A] shrink-0" />
                  <span className="max-[400px]:hidden">Cargo</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {hudTelemetry.cargoIntegrity}%
                  </span>
                  <div className="w-9 sm:w-12 h-2 bg-[#E2E8F0] rounded-full overflow-hidden max-[480px]:hidden">
                    <div
                      className="h-full transition-all rounded-full"
                      style={{
                        width: `${hudTelemetry.cargoIntegrity}%`,
                        backgroundColor:
                          hudTelemetry.cargoIntegrity >= 80
                            ? THEME.workshopGreen
                            : hudTelemetry.cargoIntegrity >= 45
                              ? THEME.tangerine
                              : THEME.coral,
                      }}
                    />
                  </div>
                </div>
              )}

              {(hudTelemetry.hasBooster ||
                hudTelemetry.hasHoverFan ||
                currentLevel.isSandbox) && (
                <div className="flex items-center gap-1 px-1.5 py-0.5 rounded-lg border border-[#31555A] bg-[#081E20] text-[10px] sm:text-xs font-semibold text-[#FFF6DF] whitespace-nowrap">
                  <Zap size={12} className="text-[#FF8497] shrink-0" />
                  <span className="max-[400px]:hidden">Fuel</span>
                  <span className="font-mono font-semibold tabular-nums">
                    {hudTelemetry.infiniteFuel
                      ? '∞'
                      : `${hudTelemetry.fuelPercent}%`}
                  </span>
                  {!hudTelemetry.infiniteFuel && (
                    <div className="w-9 sm:w-12 h-2 bg-[#E2E8F0] rounded-full overflow-hidden max-[480px]:hidden">
                      <div
                        className="h-full bg-[#D93150] rounded-full"
                        style={{width: `${hudTelemetry.fuelPercent}%`}}
                      />
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5 min-w-0 shrink-0">
              {currentLevel.isSandbox && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      if (worldRef.current) {
                        flipAndRepairVehicle(worldRef.current);
                      }
                    }}
                    title="Flip Upright & Repair"
                    className="px-2 py-1 rounded-lg border border-[#2F855A]/30 bg-[#123B35] text-[#80EBC1] text-[10px] sm:text-xs font-semibold whitespace-nowrap hover:bg-[#1B4640] transition-colors">
                    Flip
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      gameAudio.playCrispClick();
                      setIsMapPreviewOpen(true);
                    }}
                    aria-label="Open Zone Map"
                    title="Zone Map"
                    className="px-2 py-1 rounded-lg border border-[#1A725C]/30 bg-[#123B35] text-[#80EBC1] text-[10px] sm:text-xs font-semibold whitespace-nowrap hover:bg-[#1B4640] flex items-center gap-1 transition-colors">
                    <GeometricEyeIcon size={13} />
                    <span className="max-[400px]:hidden">Map</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={restartAttempt}
                aria-label={
                  currentLevel.isSandbox ? 'Reset to Runway' : 'Retry'
                }
                title={
                  currentLevel.isSandbox ? 'Reset to Runway (R)' : 'Retry (R)'
                }
                className="px-2.5 py-1 rounded-lg bg-[#D93150] hover:bg-[#B92543] text-white text-[10px] sm:text-xs font-semibold whitespace-nowrap flex items-center gap-1 transition-colors">
                <RotateCw size={12} />
                <span className="max-[400px]:hidden">
                  {currentLevel.isSandbox ? 'Reset' : 'Retry'}
                </span>
              </button>

              <button
                type="button"
                onClick={returnToEditMachine}
                className="px-2.5 py-1 rounded-lg border border-[#1A725C]/30 bg-[#123B35] hover:bg-[#1B4640] text-[#80EBC1] text-[10px] sm:text-xs font-semibold whitespace-nowrap transition-colors">
                Edit
              </button>

              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setIsGameMenuOpen((prev) => !prev);
                }}
                aria-label="Open Game Menu"
                className="shrink-0 px-2.5 py-1 rounded-lg border border-[#31555A] bg-[#123337] hover:bg-[#0D292E] text-[#FFF6DF] text-[10px] sm:text-xs font-semibold flex items-center gap-1 transition-colors">
                <Menu size={14} />
                <span>Menu</span>
              </button>
            </div>
          </header>

          <div className="flex-1 w-full min-h-0 relative flex items-center justify-center bg-[#0D292E]">
            {assetsReady && (
              <canvas
                ref={canvasRef}
                width={canvasWidth}
                height={canvasHeight}
                onContextMenu={(e) => e.preventDefault()}
                style={{
                  aspectRatio: `${canvasWidth} / ${canvasHeight}`,
                  width: `min(100%, calc(100vh * ${canvasWidth} / ${canvasHeight}))`,
                }}
                className="h-auto max-w-full max-h-full"
              />
            )}

            {/* PROMINENT BOSS HEALTH BAR FOR "THE BEAST" (Top-Center, Zero Touch Corner Overlap!) */}
            {isPlayingDriveLive &&
              hudTelemetry.beastActive &&
              !hudTelemetry.beastDefeated && (
                <div className="absolute top-2 left-1/2 -translate-x-1/2 z-20 pointer-events-none w-[260px] sm:w-[340px] max-w-[92%]">
                  <div className="bg-[#123337]/95 backdrop-blur-sm border-2 border-[#1A725C] rounded-xl px-3 py-1.5 shadow-md flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2 text-[10px] sm:text-xs font-semibold tracking-wide">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-[#80EBC1] truncate">
                          THE BEAST
                        </span>
                        <span className="px-1.5 py-0.5 rounded-md bg-[#48222D] border border-[#D93150]/40 text-[#FF8497] font-mono text-[9.5px] sm:text-[10px] shrink-0">
                          Phase {hudTelemetry.beastPhase}/3
                        </span>
                      </div>
                      <span className="font-mono font-semibold text-[#FFF6DF] tabular-nums shrink-0">
                        {hudTelemetry.beastHpPercent}%
                      </span>
                    </div>
                    <div className="relative w-full h-2.5 bg-[#E2E8F0] rounded-full overflow-hidden border border-[#4C7276]">
                      <div
                        className="h-full transition-all duration-100 rounded-full"
                        style={{
                          width: `${hudTelemetry.beastHpPercent}%`,
                          backgroundColor:
                            hudTelemetry.beastPhase === 3
                              ? '#E45B49'
                              : hudTelemetry.beastPhase === 2
                                ? '#D93150'
                                : '#1A725C',
                        }}
                      />
                      <div className="absolute inset-y-0 left-1/3 w-[1.5px] bg-[#123337]/80" />
                      <div className="absolute inset-y-0 left-2/3 w-[1.5px] bg-[#123337]/80" />
                    </div>
                    {hudTelemetry.beastStateLabel && (
                      <div
                        className={`text-center font-mono font-semibold text-[9.5px] tracking-wider ${
                          hudTelemetry.beastStateLabel === 'CORE OPEN!'
                            ? 'text-[#80EBC1]'
                            : 'text-[#FF8497]'
                        }`}>
                        {hudTelemetry.beastStateLabel}
                      </div>
                    )}
                  </div>
                </div>
              )}

            {isPlayingDriveLive &&
              currentLevel.goalZone &&
              hudTelemetry.zoneHoldProgress > 0.005 && (
                <div className="absolute top-2.5 left-1/2 -translate-x-1/2 z-20 pointer-events-none w-[200px] sm:w-[230px]">
                  <div className="bg-[#123337]/95 border border-[#31555A] rounded-xl px-3 py-2 shadow-md">
                    <div className="flex items-center justify-between text-[10px] font-mono font-semibold text-[#80EBC1]">
                      <span>{currentLevel.goalZone.label}</span>
                      <span>
                        {hudTelemetry.zoneHoldTimer.toFixed(1)}s /{' '}
                        {hudTelemetry.zoneHoldRequired.toFixed(1)}s
                      </span>
                    </div>
                    <div className="w-full h-2 mt-1.5 bg-[#E2E8F0] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#1A725C] rounded-full"
                        style={{
                          width: `${Math.round(hudTelemetry.zoneHoldProgress * 100)}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>
              )}

            {isPlayingDriveLive && hudTelemetry.upsideDownStuck && (
              <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 pointer-events-none max-w-[92%]">
                <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-[#31555A] bg-[#123337]/95 shadow-lg">
                  <span className="text-xs font-semibold text-[#FFF6DF]">
                    Machine flipped!
                  </span>
                  {currentLevel.isSandbox ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (worldRef.current) {
                          flipAndRepairVehicle(worldRef.current);
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[#1A725C] hover:bg-[#246a47] text-white text-xs font-semibold">
                      Flip Upright
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={restartAttempt}
                      className="px-3 py-1.5 rounded-lg bg-[#D93150] hover:bg-[#B92543] text-white text-xs font-semibold">
                      Restart Attempt
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={returnToEditMachine}
                    className="px-3 py-1.5 rounded-lg bg-[#1A725C] hover:bg-[#165A4A] text-white text-xs font-semibold">
                    Edit Machine
                  </button>
                </div>
              </div>
            )}

            {/* TWO-THUMB DRIVING TOUCH CONTROLS (useTouchMode only, <= 3 right buttons, <= 1 HoldButton) */}
            {showTouchControls && isPlayingDriveLive && (
              <div className="absolute inset-0 z-30 pointer-events-none">
                <FloatingStick
                  touch={touchRef}
                  radius={getConfig('stickRadiusPx') as number}
                  axis="x"
                  className="left-8 w-[calc(50%-40px)] max-w-[220px] h-[45%] max-h-[190px] min-h-[120px]"
                  style={{
                    bottom: 'calc(28px + env(safe-area-inset-bottom, 0px))',
                  }}
                />

                {(hudTelemetry.hasBooster ||
                  hudTelemetry.hasHoverFan ||
                  hudTelemetry.hasHopper ||
                  hudTelemetry.hasLauncher ||
                  hudTelemetry.hasSlingshot) && (
                  <div
                    className="absolute right-8 flex flex-wrap justify-end items-end gap-3 max-w-[calc(50%-40px)]"
                    style={{
                      bottom: 'calc(28px + env(safe-area-inset-bottom, 0px))',
                    }}>
                    {hudTelemetry.hasSlingshot && (
                      <TapButton
                        touch={touchRef}
                        name="release"
                        className="w-16 h-16 sm:w-20 sm:h-20 rounded-full border-2 border-white bg-[#D93150] text-white text-[11px] font-semibold shadow-md flex flex-col items-center justify-center shrink-0">
                        <span>RELEASE</span>
                      </TapButton>
                    )}

                    {hudTelemetry.hasHopper && (
                      <TapButton
                        touch={touchRef}
                        name="hop"
                        className="w-14 h-14 sm:w-16 sm:h-16 rounded-full border-2 border-white bg-[#1A725C] text-white text-xs font-semibold shadow-md flex flex-col items-center justify-center shrink-0">
                        <span>HOP</span>
                      </TapButton>
                    )}

                    {hudTelemetry.hasLauncher && (
                      <TapButton
                        touch={touchRef}
                        name="fire"
                        className="w-14 h-14 sm:w-16 sm:h-16 rounded-full border-2 border-white bg-[#1A725C] text-white text-xs font-semibold shadow-md flex flex-col items-center justify-center shrink-0">
                        <span>FIRE</span>
                      </TapButton>
                    )}

                    {(hudTelemetry.hasBooster || hudTelemetry.hasHoverFan) && (
                      <HoldButton
                        touch={touchRef}
                        name="boost"
                        className="w-16 h-16 sm:w-20 sm:h-20 rounded-full border-2 border-white bg-[#D93150] text-white text-xs font-semibold shadow-md flex flex-col items-center justify-center shrink-0">
                        <Zap size={18} />
                        <span>BOOST</span>
                      </HoldButton>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}

      {/* ================================================================= */}
      {/* ROOT-MOUNTED MODALS (COHESIVE MODERN WORKSHOP IDENTITY)           */}
      {/* ================================================================= */}

      {/* MAP PREVIEW / SANDBOX ZONE MAP MODAL */}
      {isMapPreviewOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Map Preview — ${currentLevel.name}`}
          ref={mapDialogRef}
          tabIndex={-1}
          data-overlay-container=""
          data-playground-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              gameAudio.playCrispClick();
              setIsMapPreviewOpen(false);
            }
          }}
          className="holiday-map-dialog fixed inset-0 z-50 bg-[#081E20]/80 backdrop-blur-[2px] overflow-y-auto touch-auto">
          <div className="min-h-full flex flex-col items-center p-3 sm:p-5">
            <div className="m-auto w-full max-w-2xl max-h-[calc(100dvh-20px)] overflow-y-auto bg-[#123337] text-[#FFF6DF] border border-[#31555A] rounded-2xl p-4 sm:p-5 [@media(max-height:450px)]:p-3 shadow-xl flex flex-col gap-3 [@media(max-height:450px)]:gap-1.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-md bg-[#1A725C] text-white text-[10px] font-mono font-semibold uppercase tracking-wider">
                      {currentLevel.isSandbox ? 'Zone Map' : 'Map Preview'}
                    </span>
                    <h2 className="text-base sm:text-xl font-semibold tracking-tight text-[#FFF6DF] truncate">
                      {currentLevel.isSandbox
                        ? 'Free Play Playground'
                        : `${currentLevel.campaignIndex}. ${currentLevel.name}`}
                    </h2>
                  </div>
                  <p className="text-xs sm:text-sm text-[#B4D3CE] mt-1">
                    {currentLevel.goalSummary}
                  </p>
                </div>

                <button
                  type="button"
                  autoFocus
                  onClick={() => {
                    gameAudio.playCrispClick();
                    setIsMapPreviewOpen(false);
                  }}
                  aria-label="Close Map Preview"
                  className="shrink-0 min-h-[38px] px-3 py-1.5 rounded-xl border border-[#31555A] bg-[#081E20] hover:bg-[#0D292E] text-[#FFF6DF] font-semibold text-xs sm:text-sm flex items-center gap-1 transition-colors">
                  <X size={15} />
                  <span>Close</span>
                </button>
              </div>

              <CourseSchematicCanvas level={currentLevel} assets={assets} />

              {currentLevel.sandboxZones || currentLevel.bossCourseZones ? (
                <div className="flex flex-col gap-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                    {(
                      currentLevel.sandboxZones ??
                      currentLevel.bossCourseZones ??
                      []
                    ).map((z) => (
                      <div
                        key={z.id}
                        className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-[#31555A] bg-[#081E20]">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{backgroundColor: z.color}}
                        />
                        <span className="font-semibold text-[#FFF6DF] shrink-0">
                          {z.name}:
                        </span>
                        <span className="text-[#B4D3CE] truncate">
                          {z.description}
                        </span>
                      </div>
                    ))}
                  </div>
                  {currentLevel.beastBoss && (
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] sm:text-xs font-semibold text-[#B4D3CE]">
                      <span className="px-2.5 py-0.5 rounded-full bg-[#1A725C] text-white">
                        Start →
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-[#D93150] text-white">
                        3 Hostile Car Waves
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-[#C44332] text-white">
                        The Beast (3 Phases)
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-[#1A725C] text-white">
                        Boss Gate
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-[#1A725C] text-white">
                        Princess Pavilion ★
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-1.5 text-[10px] sm:text-xs font-semibold text-[#B4D3CE]">
                  <span className="px-2.5 py-0.5 rounded-full bg-[#1A725C] text-white">
                    {currentLevel.routeDirection === 'left'
                      ? '← Escape Left'
                      : currentLevel.routeDirection === 'bidirectional'
                        ? '← Both Ways →'
                        : 'Start →'}
                  </span>
                  {currentLevel.goalZone && (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#1A725C] text-white">
                      Finish here
                    </span>
                  )}
                  {currentLevel.gears.length > 0 && (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#48222D] text-[#FF8497] border border-[#D93150]/30">
                      {currentLevel.collectibleStyle === 'coin'
                        ? `Coins (×${currentLevel.gears.length})`
                        : `Golden Gears (×${currentLevel.gears.length})`}
                    </span>
                  )}
                  {(currentLevel.enemies?.length ?? 0) > 0 && (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#D93150] text-white">
                      {currentLevel.enemies?.some(
                        (e) => e.archetype === 'world1Boss',
                      )
                        ? 'Iron Behemoth Boss'
                        : `Enemy Bots (×${currentLevel.enemies?.length})`}
                    </span>
                  )}
                  {(currentLevel.objectives?.surviveSec ?? 0) > 0 && (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#344E5A] text-white">
                      Survive {currentLevel.objectives?.surviveSec}s
                    </span>
                  )}
                  {currentLevel.requiresCargoTray && (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#123B35] text-[#80EBC1] border border-[#4C7276]">
                      Energy Cell Delivery
                    </span>
                  )}
                  {currentLevel.barriers.length > 0 && (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#48222D] text-[#FF8497] border border-[#D93150]/30">
                      {currentLevel.id === 5
                        ? 'Breakable Gate'
                        : 'Breakable Barrier'}
                    </span>
                  )}
                  {currentLevel.sweeper && (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#48222D] text-[#FF8497] border border-[#D93150]/30">
                      Mechanical Sweeper
                    </span>
                  )}
                  {currentLevel.targetCore && (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#D93150] text-white">
                      Target Core
                    </span>
                  )}
                  {currentLevel.builderData?.slingshot && (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#D93150] text-white">
                      Elastic Slingshot + Pond
                    </span>
                  )}
                  {currentLevel.builderData?.automaton && (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#D93150] text-white">
                      Sparring Automaton
                    </span>
                  )}
                  {currentLevel.builderData?.button && (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#D93150] text-white">
                      Wall + Floor Push-Button
                    </span>
                  )}
                  {currentLevel.builderData?.dispenser && (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#1C8A8A] text-white">
                      Pipe Dispenser + 3 Moving Lifts + Catcher
                    </span>
                  )}
                  {currentLevel.builderData?.end.active && (
                    <span className="px-2.5 py-0.5 rounded-full bg-[#1A725C] text-white">
                      {currentLevel.builderData.end.goesLeft
                        ? '← Lower Left Finish'
                        : 'Finish Flag →'}
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* SETTINGS MODAL */}
      {isLandingSettingsOpen && (
        <MenuOverlay tone="neutral" zIndex={50}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#123337] text-[#FFF6DF] border border-[#31555A] rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-xl">
            <HolidaySprig className="holiday-dialog-sprig" />
            <h2 className="text-xl sm:text-2xl font-semibold text-center tracking-tight">
              Workshop Settings
            </h2>

            <div className="w-full grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  const nextMuted = gameAudio.toggleMute();
                  setIsSfxMuted(nextMuted);
                }}
                className="min-h-[48px] px-3 py-2 rounded-xl border border-[#31555A] bg-[#081E20] hover:bg-[#0D292E] text-[#FFF6DF] font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors">
                {isSfxMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                <span>SFX: {isSfxMuted ? 'Off' : 'On'}</span>
              </button>

              <button
                type="button"
                onClick={() => setIsMusicMuted((prev) => !prev)}
                className="min-h-[48px] px-3 py-2 rounded-xl border border-[#31555A] bg-[#081E20] hover:bg-[#0D292E] text-[#FFF6DF] font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors">
                {isMusicMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                <span>Music: {isMusicMuted ? 'Off' : 'On'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  updateProgress((prev) => ({
                    ...prev,
                    reducedMotion: !prev.reducedMotion,
                  }));
                }}
                className={`min-h-[48px] px-3 py-2 rounded-xl border font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors ${
                  progress.reducedMotion
                    ? 'border-[#1A725C] bg-[#1A725C] text-white'
                    : 'border-[#31555A] bg-[#081E20] text-[#FFF6DF] hover:bg-[#0D292E]'
                }`}>
                <Activity size={15} />
                <span>Motion: {progress.reducedMotion ? 'Low' : 'Full'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setAssistOn((prev) => !prev);
                }}
                className={`min-h-[48px] px-3 py-2 rounded-xl border font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors ${
                  assistOn
                    ? 'border-[#2F855A] bg-[#1A725C] text-white'
                    : 'border-[#31555A] bg-[#081E20] text-[#FFF6DF] hover:bg-[#0D292E]'
                }`}>
                <Shield size={15} />
                <span>Assist: {assistOn ? 'On' : 'Off'}</span>
              </button>
            </div>

            <button
              type="button"
              autoFocus
              onClick={() => {
                gameAudio.playCrispClick();
                setIsLandingSettingsOpen(false);
              }}
              className="w-full min-h-[48px] px-4 py-2 rounded-xl bg-[#1A725C] hover:bg-[#165A4A] text-white font-semibold text-sm sm:text-base transition-colors">
              Done
            </button>
          </div>
        </MenuOverlay>
      )}

      {/* GAME MENU (PAUSE OVERLAY) */}
      {isGameMenuOpen && (
        <MenuOverlay tone="neutral" zIndex={40}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#123337] text-[#FFF6DF] border border-[#31555A] rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-xl">
            <HolidaySprig className="holiday-dialog-sprig" />
            <h2 className="text-2xl sm:text-3xl [@media(max-height:450px)]:text-xl font-semibold text-center tracking-tight leading-tight">
              Game Menu
            </h2>

            <button
              type="button"
              autoFocus
              onClick={() => {
                gameAudio.playCrispClick();
                setIsGameMenuOpen(false);
              }}
              className="w-full min-h-[48px] px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl bg-[#D93150] hover:bg-[#B92543] text-white font-semibold text-base [@media(max-height:450px)]:text-sm shadow-sm flex items-center justify-center gap-2 transition-colors">
              <Play size={18} />
              <span>Resume</span>
            </button>

            <div className="w-full grid grid-cols-2 [@media(max-height:450px)]:grid-cols-3 gap-2 [@media(max-height:450px)]:gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setIsGameMenuOpen(false);
                  startRun(
                    gameStateRef.current.level,
                    levelStartScoreRef.current,
                    playPhase === 'DRIVE',
                  );
                }}
                className="min-h-[48px] px-2.5 py-2 rounded-xl border border-[#31555A] bg-[#123B35] hover:bg-[#1B4640] text-[#80EBC1] font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors">
                <RotateCw size={15} />
                <span>{currentLevel.isSandbox ? 'Reset' : 'Try Again'}</span>
              </button>

              <button
                type="button"
                onClick={returnToEditMachine}
                className="min-h-[48px] px-2.5 py-2 rounded-xl border border-[#31555A] bg-[#081E20] hover:bg-[#0D292E] text-[#FFF6DF] font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors">
                <Settings size={15} />
                <span>Edit Machine</span>
              </button>

              <button
                type="button"
                onClick={() => openBlueprintModal('export')}
                className="min-h-[48px] px-2.5 py-2 rounded-xl border border-[#31555A] bg-[#081E20] hover:bg-[#0D292E] text-[#FFF6DF] font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors">
                <Package size={15} className="text-[#80EBC1]" />
                <span>Blueprint</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const nextMuted = gameAudio.toggleMute();
                  setIsSfxMuted(nextMuted);
                }}
                className="min-h-[48px] px-2.5 py-2 rounded-xl border border-[#31555A] bg-[#081E20] hover:bg-[#0D292E] text-[#FFF6DF] font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors">
                {isSfxMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                <span>SFX: {isSfxMuted ? 'Off' : 'On'}</span>
              </button>

              <button
                type="button"
                onClick={() => setIsMusicMuted((prev) => !prev)}
                className="min-h-[48px] px-2.5 py-2 rounded-xl border border-[#31555A] bg-[#081E20] hover:bg-[#0D292E] text-[#FFF6DF] font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors">
                {isMusicMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                <span>Music: {isMusicMuted ? 'Off' : 'On'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setAssistOn((prev) => !prev);
                }}
                className={`min-h-[48px] px-2.5 py-2 rounded-xl border font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors ${
                  assistOn
                    ? 'border-[#2F855A] bg-[#1A725C] text-white'
                    : 'border-[#31555A] bg-[#081E20] text-[#FFF6DF] hover:bg-[#0D292E]'
                }`}>
                <Shield size={15} />
                <span>Assist: {assistOn ? 'On' : 'Off'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  updateProgress((prev) => ({
                    ...prev,
                    reducedMotion: !prev.reducedMotion,
                  }));
                }}
                className={`min-h-[48px] px-2.5 py-2 rounded-xl border font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors ${
                  progress.reducedMotion
                    ? 'border-[#1A725C] bg-[#1A725C] text-white'
                    : 'border-[#31555A] bg-[#081E20] text-[#FFF6DF] hover:bg-[#0D292E]'
                }`}>
                <Activity size={15} />
                <span>Motion: {progress.reducedMotion ? 'Low' : 'Full'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setIsHowToPlayOpen(true);
                }}
                className="min-h-[48px] px-2.5 py-2 rounded-xl border border-[#31555A] bg-[#081E20] hover:bg-[#0D292E] text-[#FFF6DF] font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors">
                <HelpCircle size={15} />
                <span>How to Play</span>
              </button>

              <button
                type="button"
                onClick={openLevelSelectScreen}
                className="min-h-[48px] px-2.5 py-2 rounded-xl bg-[#1A725C] hover:bg-[#165A4A] text-white font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors">
                <Home size={15} />
                <span>Level Select</span>
              </button>
            </div>

            <div className="w-full px-3 py-1.5 rounded-xl border border-[#31555A] bg-[#081E20] text-[11px] font-medium text-[#B4D3CE] text-center [@media(max-height:450px)]:hidden">
              Drive: A/D + Motor · Boost/Hover: Space/Up · Hop: H · Toy Rocket:
              F · Retry: R · Edit: B
            </div>
          </div>
        </MenuOverlay>
      )}

      {/* EXPORT / IMPORT BLUEPRINT MODAL */}
      {isBlueprintModalOpen && (
        <MenuOverlay tone="neutral" zIndex={50}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-stretch bg-[#123337] text-[#FFF6DF] border border-[#31555A] rounded-2xl p-4 sm:p-5 [@media(max-height:450px)]:p-3 gap-2.5 [@media(max-height:450px)]:gap-1.5 shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <div>
                <HolidaySprig className="holiday-dialog-sprig" />
                <h2 className="text-lg sm:text-xl font-semibold tracking-tight leading-tight">
                  Blueprint — {currentLevel.name}
                </h2>
                <p className="text-[10px] font-mono font-semibold text-[#B4D3CE]">
                  {getBlueprintFilename(currentLevel.id)} · v2 (
                  {isExpandableLevel(currentLevel)
                    ? `${sandboxBounds.maxCol - sandboxBounds.minCol}×${sandboxBounds.maxRow - sandboxBounds.minRow}+`
                    : `${getLevelGridSize(currentLevel).cols}×${getLevelGridSize(currentLevel).rows}`}
                  )
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setIsBlueprintModalOpen(false);
                }}
                aria-label="Close blueprint modal"
                className="p-1.5 rounded-lg border border-[#31555A] bg-[#081E20] hover:bg-[#0D292E]">
                <X size={16} />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#0D292E]">
              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setBlueprintModalTab('export');
                  setBlueprintFeedback(null);
                }}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  blueprintModalTab === 'export'
                    ? 'bg-[#1A725C] text-white shadow-sm'
                    : 'bg-transparent text-[#B4D3CE] hover:text-[#FFF6DF]'
                }`}>
                Export Blueprint
              </button>
              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setBlueprintModalTab('import');
                  setBlueprintFeedback(null);
                }}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  blueprintModalTab === 'import'
                    ? 'bg-[#1A725C] text-white shadow-sm'
                    : 'bg-transparent text-[#B4D3CE] hover:text-[#FFF6DF]'
                }`}>
                Import Blueprint
              </button>
            </div>

            {blueprintFeedback && (
              <div
                className={`px-3 py-2 rounded-xl border text-[11px] font-semibold ${
                  blueprintFeedback.kind === 'success'
                    ? 'border-[#2F855A]/30 bg-[#123B35] text-[#80EBC1]'
                    : 'border-[#B92543]/40 bg-[#48222D] text-[#FF8497]'
                }`}>
                {blueprintFeedback.message}
              </div>
            )}

            {blueprintModalTab === 'export' ? (
              <div className="flex flex-col gap-2">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadBlueprint}
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-[#1A725C] hover:bg-[#165A4A] text-white font-semibold text-xs sm:text-sm transition-colors">
                    Download .json
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyBlueprint}
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-[#D93150] hover:bg-[#B92543] text-white font-semibold text-xs sm:text-sm transition-colors">
                    Copy Blueprint
                  </button>
                </div>

                <textarea
                  ref={exportTextareaRef}
                  readOnly
                  value={exportedBlueprintJson}
                  onFocus={(e) => e.currentTarget.select()}
                  aria-label="Exported blueprint JSON"
                  className="w-full h-32 [@media(max-height:450px)]:h-20 p-2.5 rounded-xl border border-[#31555A] bg-[#081E20] font-mono text-[10px] sm:text-[11px] text-[#FFF6DF] select-text resize-none"
                />
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleImportFileChange}
                  className="hidden"
                />

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[44px] px-3 py-2 rounded-xl border border-[#31555A] bg-[#081E20] hover:bg-[#0D292E] text-[#FFF6DF] font-semibold text-xs sm:text-sm transition-colors">
                    Upload .json File
                  </button>
                  <button
                    type="button"
                    onClick={() => applyImportedJson(importJsonText)}
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-[#1A725C] hover:bg-[#246a47] text-white font-semibold text-xs sm:text-sm transition-colors">
                    Load Blueprint
                  </button>
                </div>

                <textarea
                  value={importJsonText}
                  onChange={(e) => setImportJsonText(e.target.value)}
                  placeholder={`Paste ${getBlueprintFilename(currentLevel.id)} here (v1 or v2)...`}
                  aria-label="Paste blueprint JSON to import"
                  className="w-full h-32 [@media(max-height:450px)]:h-20 p-2.5 rounded-xl border border-[#31555A] bg-[#081E20] font-mono text-[10px] sm:text-[11px] text-[#FFF6DF] select-text resize-none"
                />
              </div>
            )}

            <div className="pt-2 border-t border-[#0D292E] flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-[#B4D3CE]">
                Want a fresh baseline?
              </span>
              <button
                type="button"
                onClick={handleQuickBuild}
                className="min-h-[38px] px-3 py-1.5 rounded-xl border border-[#31555A] bg-[#081E20] hover:bg-[#0D292E] text-[#FFF6DF] font-semibold text-xs flex items-center gap-1.5">
                <Sparkles size={13} className="text-[#FF8497]" />
                <span>Load Quick Build</span>
              </button>
            </div>
          </div>
        </MenuOverlay>
      )}

      {/* HOW TO PLAY MODAL */}
      {isHowToPlayOpen && (
        <MenuOverlay tone="neutral" zIndex={50}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#123337] text-[#FFF6DF] border border-[#31555A] rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 shadow-xl">
            <HolidaySprig className="holiday-dialog-sprig" />
            <h2 className="text-xl sm:text-2xl font-semibold text-center tracking-tight">
              Workshop Manual
            </h2>

            <div className="w-full space-y-2.5 text-xs sm:text-sm leading-relaxed bg-[#081E20] border border-[#31555A] rounded-xl p-3.5 text-[#B4D3CE]">
              <p>
                <strong className="text-[#FFF6DF]">
                  1. Build &amp; Mount Wheels:
                </strong>{' '}
                Pick a part from the right palette and click or drag onto the
                grid. Wheels snap right onto or beside any beam with a green
                axle pin. Switch to <strong>Select</strong> (or press{' '}
                <strong>Esc</strong>) to move blocks, and <strong>R</strong> to
                rotate.
              </p>
              <p>
                <strong className="text-[#FFF6DF]">
                  2. Drive (A/D) vs Boost (Space/Up):
                </strong>{' '}
                {isMobile
                  ? 'Slide the left-thumb stick to drive wheels (add a Motor for extra climbing torque). Hold BOOST for thrusters & Hover Fans, and tap HOP / FIRE when equipped.'
                  : 'Use A/D or Left/Right to drive wheels (add a Motor in Engines for +35% wheel torque & hill climb). Hold Space/Up to fire Directional Boosters & Hover Fans.'}
              </p>
              <p>
                <strong className="text-[#FFF6DF]">
                  3. Free Play Sandbox:
                </strong>{' '}
                Build on an expandable 64×40 grid with unlimited parts. Press{' '}
                <strong>H</strong> for Spring Hoppers, <strong>F</strong> for
                Toy Rocket Launchers, and explore 5 peaceful zones with seesaws,
                lifts, bounce pads &amp; wind columns.
              </p>
            </div>

            <button
              type="button"
              autoFocus
              onClick={() => {
                gameAudio.playCrispClick();
                setIsHowToPlayOpen(false);
              }}
              className="w-full min-h-[48px] px-4 py-2 rounded-xl bg-[#1A725C] hover:bg-[#165A4A] text-white font-semibold text-sm sm:text-base transition-colors">
              Close
            </button>
          </div>
        </MenuOverlay>
      )}

      {/* FAILURE / GAME OVER MODAL */}
      {gameState.status === 'GAME_OVER' && (
        <MenuOverlay tone="danger" zIndex={40}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#123337] text-[#FFF6DF] border border-[#31555A] rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-xl">
            <HolidaySprig className="holiday-dialog-sprig" />
            <h2 className="text-2xl sm:text-3xl [@media(max-height:450px)]:text-xl font-semibold text-[#FF8497] text-center tracking-tight leading-tight">
              Run Interrupted
            </h2>

            <p className="text-xs sm:text-sm font-semibold text-center bg-[#48222D] border border-[#D93150]/30 text-[#FFF6DF] rounded-xl px-3.5 py-2.5 w-full">
              {runResult?.failureReason ??
                'Your contraption could not complete the course.'}
            </p>

            <p className="text-xs text-[#B4D3CE] text-center [@media(max-height:450px)]:hidden">
              Your blueprint is safely preserved. Retry immediately or refine
              your design.
            </p>

            <button
              type="button"
              autoFocus
              data-testid="start-button"
              onClick={restartAttempt}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-[#D93150] hover:bg-[#B92543] text-white font-semibold text-sm sm:text-base shadow-sm flex items-center justify-center gap-2 transition-colors">
              <RotateCw size={18} />
              <span>Restart Attempt</span>
            </button>

            <div className="w-full grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={returnToEditMachine}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-[#1A725C] hover:bg-[#165A4A] text-white font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors">
                <Settings size={15} />
                <span>Edit Machine</span>
              </button>

              <button
                type="button"
                onClick={openLevelSelectScreen}
                className="min-h-[48px] px-3 py-2 rounded-xl border border-[#31555A] bg-[#081E20] hover:bg-[#0D292E] text-[#FFF6DF] font-semibold text-xs sm:text-sm flex items-center justify-center gap-1.5 transition-colors">
                <Home size={15} />
                <span>Level Select</span>
              </button>
            </div>
          </div>
        </MenuOverlay>
      )}

      {/* LEVEL COMPLETE RESULTS MODAL */}
      {gameState.status === 'LEVEL_COMPLETE' && runResult && (
        <MenuOverlay tone="victory" zIndex={40}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#123337] text-[#FFF6DF] border border-[#31555A] rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-xl">
            <HolidaySprig className="holiday-dialog-sprig" />
            <h2 className="text-2xl sm:text-3xl [@media(max-height:450px)]:text-xl font-semibold text-[#80EBC1] text-center tracking-tight leading-tight">
              Course Complete!
            </h2>

            <div className="w-full flex flex-col gap-1.5 [@media(max-height:450px)]:gap-1 bg-[#081E20] border border-[#31555A] rounded-xl p-3 [@media(max-height:450px)]:p-2 text-xs">
              {[
                {
                  title: 'Completion',
                  desc: currentLevel.achievements.completionText,
                  ok: runResult.achievements.completion,
                },
                {
                  title: 'Efficiency',
                  desc: currentLevel.achievements.efficiencyText,
                  ok: runResult.achievements.efficiency,
                },
                {
                  title: 'Mastery',
                  desc: currentLevel.achievements.masteryText,
                  ok: runResult.achievements.mastery,
                },
              ].map((b) => (
                <div
                  key={b.title}
                  className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="font-semibold text-[#FFF6DF]">{b.title}: </span>
                    <span className="text-[#B4D3CE]">{b.desc}</span>
                  </div>
                  <span
                    className={`shrink-0 w-6 h-6 rounded-full border flex items-center justify-center ${
                      b.ok
                        ? 'bg-[#48222D] border-[#D93150] text-[#FF8497]'
                        : 'bg-[#123337] border-[#31555A] text-[#B8C4D0]'
                    }`}>
                    <Star size={12} fill={b.ok ? 'currentColor' : 'none'} />
                  </span>
                </div>
              ))}
            </div>

            <div className="flex items-center gap-3 text-xs font-mono font-semibold text-[#B4D3CE] tabular-nums [@media(max-height:450px)]:hidden">
              <span>Time: {runResult.elapsedSec.toFixed(1)}s</span>
              <span>•</span>
              <span>Parts: {runResult.partCount}</span>
              <span>•</span>
              <span className="text-[#80EBC1] font-semibold">
                +{runResult.pointsAwarded} pts
              </span>
            </div>

            {nextCampaignLevel && (
              <button
                type="button"
                autoFocus
                data-testid="start-button"
                onClick={() => {
                  gameAudio.playConfirmSelect();
                  persistActiveBlueprint();
                  startRun(nextCampaignLevel.id, gameState.score, false);
                }}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-[#D93150] hover:bg-[#B92543] text-white font-semibold text-base shadow-sm flex items-center justify-center gap-2 transition-colors">
                <Play size={18} />
                <span>Next Course</span>
              </button>
            )}

            <div className="w-full grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={restartAttempt}
                className="min-h-[48px] px-2 py-2 rounded-xl border border-[#31555A] bg-[#123B35] hover:bg-[#1B4640] text-[#80EBC1] font-semibold text-xs sm:text-sm transition-colors">
                Replay
              </button>
              <button
                type="button"
                onClick={returnToEditMachine}
                className="min-h-[48px] px-2 py-2 rounded-xl border border-[#31555A] bg-[#081E20] hover:bg-[#0D292E] text-[#FFF6DF] font-semibold text-xs sm:text-sm transition-colors">
                Edit Machine
              </button>
              <button
                type="button"
                onClick={openLevelSelectScreen}
                className="min-h-[48px] px-2 py-2 rounded-xl bg-[#1A725C] hover:bg-[#165A4A] text-white font-semibold text-xs sm:text-sm transition-colors">
                Level Select
              </button>
            </div>
          </div>
        </MenuOverlay>
      )}

      {/* GRAND VICTORY MODAL */}
      {gameState.status === 'VICTORY' && (
        <MenuOverlay tone="victory" zIndex={40}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#123337] text-[#FFF6DF] border border-[#31555A] rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-xl">
            <div className="w-12 h-12 rounded-full bg-[#48222D] border border-[#D93150]/30 text-[#FF8497] flex items-center justify-center [@media(max-height:450px)]:hidden">
              <Trophy size={24} />
            </div>

            <HolidaySprig className="holiday-dialog-sprig" />
            <h2 className="text-2xl sm:text-3xl [@media(max-height:450px)]:text-xl font-semibold text-[#80EBC1] text-center tracking-tight leading-tight">
              {currentLevel.id === 6
                ? 'Princess Rescued!'
                : currentLevel.campaignId === 'contraption_trials_w1'
                  ? 'World 1 Champion!'
                  : currentLevel.campaignId === 'builder'
                    ? 'Master Contraption Builder!'
                    : 'Grand Engineer!'}
            </h2>

            <p className="text-xs sm:text-sm font-semibold text-center text-[#B4D3CE]">
              {currentLevel.id === 6
                ? 'The Beast is defeated and the Princess is safe! All 6 Odd Machines courses conquered!'
                : currentLevel.campaignId === 'contraption_trials_w1'
                  ? 'All 8 World 1 trials conquered!'
                  : currentLevel.campaignId === 'builder'
                    ? 'All 8 Builder Challenges conquered!'
                    : 'All 6 Odd Machines courses conquered!'}{' '}
              Score:{' '}
              <span className="font-mono font-semibold text-[#FFF6DF]">
                {gameState.score}
              </span>{' '}
              • Badges: {currentCampaignBadgesEarned}/
              {currentCampaignLevels.length * 3} ★
            </p>

            {runResult && (
              <div className="w-full flex flex-col gap-1 bg-[#081E20] border border-[#31555A] rounded-xl p-3 text-xs [@media(max-height:450px)]:hidden">
                <div className="font-semibold text-[#80EBC1]">
                  {currentLevel.campaignIndex}. {currentLevel.name} Badges:
                </div>
                <div className="flex items-center justify-between">
                  <span>Completion</span>
                  <span className="text-[#FF8497]">
                    {runResult.achievements.completion ? '★' : '☆'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>{currentLevel.achievements.efficiencyText}</span>
                  <span className="text-[#FF8497]">
                    {runResult.achievements.efficiency ? '★' : '☆'}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>{currentLevel.achievements.masteryText}</span>
                  <span className="text-[#FF8497]">
                    {runResult.achievements.mastery ? '★' : '☆'}
                  </span>
                </div>
              </div>
            )}

            <button
              type="button"
              autoFocus
              data-testid="start-button"
              onClick={resetGame}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-[#D93150] hover:bg-[#B92543] text-white font-semibold text-base shadow-sm flex items-center justify-center gap-2 transition-colors">
              <RotateCw size={18} />
              <span>PLAY AGAIN</span>
            </button>

            <div className="w-full grid grid-cols-3 gap-1.5">
              <button
                type="button"
                onClick={restartAttempt}
                className="min-h-[48px] px-2 py-2 rounded-xl border border-[#31555A] bg-[#123B35] hover:bg-[#1B4640] text-[#80EBC1] font-semibold text-xs sm:text-sm transition-colors">
                Replay
              </button>

              <button
                type="button"
                onClick={returnToEditMachine}
                className="min-h-[48px] px-2 py-2 rounded-xl border border-[#31555A] bg-[#081E20] hover:bg-[#0D292E] text-[#FFF6DF] font-semibold text-xs sm:text-sm transition-colors">
                Edit Machine
              </button>

              <button
                type="button"
                onClick={openLevelSelectScreen}
                className="min-h-[48px] px-2 py-2 rounded-xl bg-[#1A725C] hover:bg-[#165A4A] text-white font-semibold text-xs sm:text-sm transition-colors">
                Level Select
              </button>
            </div>
          </div>
        </MenuOverlay>
      )}
    </div>
  );
}

void formatTime;
