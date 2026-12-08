import {SpriteConfig} from './utils/helper';

/**
 * Odd Machines modern workshop visual identity & craft-kit theme tokens.
 * Note: Existing craft-kit palette keys remain intact for unchanged thin-line part drawings.
 */
export const THEME = {
  // Modern Workshop UI Chrome Palette
  workshopBg: '#081E20',
  workshopSurface: '#123337',
  workshopMuted: '#0D292E',
  workshopSubtle: '#102F34',
  workshopBorder: '#31555A',
  workshopBorderStrong: '#4C7276',
  mineralBlue: '#1A725C',
  mineralBlueHover: '#165A4A',
  mineralBlueTint: '#123B35',
  tangerine: '#D93150',
  tangerineHover: '#B92543',
  tangerineTint: '#48222D',
  charcoal: '#FFF6DF',
  charcoalMuted: '#B4D3CE',
  workshopGreen: '#2F855A',
  workshopGreenTint: '#EAF7F0',

  // Existing Craft-Kit & World Tokens (preserved for partRenderer & terrain readability)
  paperBg: '#F5EFE0',
  paperGrid: '#E6DCC8',
  paperDark: '#D9CEB8',
  ink: '#1F242B',
  inkMuted: '#4A5563',
  teal: '#1C8A8A',
  tealDark: '#136363',
  tealLight: '#3DB3B3',
  coral: '#E85D4A',
  coralDark: '#C44332',
  yellow: '#F2B705',
  yellowDark: '#C99600',
  cobalt: '#2E6DA4',
  cobaltDark: '#1F4E78',
  sage: '#3A9472',
  sageDark: '#266B52',
  warmCream: '#FBF6EA',
  slateTerrain: '#256757',
  slateTerrainEdge: '#BFEAE1',
  sageZone: '#2E9E76',
  creamPanel: '#FAF5E8',
  fontDisplay: "'Nunito Sans', 'Inter', system-ui, sans-serif",
  fontMono: "'JetBrains Mono', ui-monospace, monospace",
  strokeWidth: 3,
  borderRadius: 12,
} as const;

/**
 * Configuration for Odd Machines.
 */
export const CONFIG = {
  playerSprite: {
    value: undefined as SpriteConfig | undefined,
    type: 'sprite',
    label: 'Player Sprite',
    group: 'Visuals',
  },
  title: {
    value: 'Odd Machines',
    type: 'string',
    label: 'Game Title',
    group: 'GAME',
  },
  baseCanvasWidth: {
    value: 1376,
    type: 'number',
    label: 'Base Canvas Width',
    group: 'GAME',
  },
  baseCanvasHeight: {
    value: 768,
    type: 'number',
    label: 'Base Canvas Height',
    group: 'GAME',
  },
  targetFPS: {
    value: 60,
    type: 'number',
    label: 'Target FPS',
    group: 'SYSTEM',
  },
  stepMs: {
    value: 1000 / 60,
    type: 'number',
    label: 'Step MS',
    group: 'SYSTEM',
  },
  maxSubSteps: {
    value: 5,
    type: 'number',
    label: 'Max Sub Steps',
    group: 'SYSTEM',
  },

  // Theme colors & typography
  backgroundColor: {
    value: '#081E20',
    type: 'color',
    label: 'Background Color',
    group: 'THEME',
  },
  primaryColor: {
    value: '#1A725C',
    type: 'color',
    label: 'Primary Color',
    group: 'THEME',
  },
  fontFamily: {
    value: "'Nunito Sans', 'Inter', system-ui, sans-serif",
    type: 'string',
    label: 'Font Family',
    group: 'THEME',
  },

  // Audio defaults
  defaultMusicVolume: {
    value: 0.25,
    type: 'number',
    label: 'Default Music Volume',
    group: 'AUDIO',
  },
  defaultSfxVolume: {
    value: 0.65,
    type: 'number',
    label: 'Default SFX Volume',
    group: 'AUDIO',
  },

  // Physics & Vehicle Tuning (also exposed selectively in playground_config.json)
  gravity: {
    value: 480,
    type: 'number',
    label: 'Gravity (px/s²)',
    group: 'PHYSICS',
  },
  wheelTorque: {
    value: 520,
    type: 'number',
    label: 'Wheel Drive Power',
    group: 'PHYSICS',
  },
  maxWheelSpeed: {
    value: 440,
    type: 'number',
    label: 'Max Wheel Speed',
    group: 'PHYSICS',
  },
  boosterThrust: {
    value: 4200,
    type: 'number',
    label: 'Booster Thrust Force',
    group: 'PHYSICS',
  },
  fuelCapacity: {
    value: 100,
    type: 'number',
    label: 'Booster Fuel Capacity',
    group: 'RULES',
  },
  fuelBurnRate: {
    value: 28,
    type: 'number',
    label: 'Fuel Burn Rate (/sec)',
    group: 'PHYSICS',
  },
  cargoDurabilityScale: {
    value: 1.0,
    type: 'number',
    label: 'Cargo Durability',
    group: 'RULES',
  },
  ramDamageMultiplier: {
    value: 1.0,
    type: 'number',
    label: 'Heavy Ram Impact Power',
    group: 'RULES',
  },
  suspensionStiffness: {
    value: 36,
    type: 'number',
    label: 'Wheel Suspension Stiffness',
    group: 'PHYSICS',
  },
  suspensionDamping: {
    value: 5.5,
    type: 'number',
    label: 'Wheel Suspension Damping',
    group: 'PHYSICS',
  },
  airPitchControl: {
    value: 1.85,
    type: 'number',
    label: 'Pitch Stabilization Torque',
    group: 'PHYSICS',
  },
  gridCols: {
    value: 28,
    type: 'number',
    label: 'Workbench Fine Grid Columns',
    group: 'GRID',
  },
  gridRows: {
    value: 20,
    type: 'number',
    label: 'Workbench Fine Grid Rows',
    group: 'GRID',
  },
  cellSize: {
    value: 14,
    type: 'number',
    label: 'Fine Grid Cell Size (px)',
    group: 'GRID',
  },

  // Controls & Analog Touch Tuning (constants.ts only, per html_mobile_compatibility)
  touchDeadZone: {
    value: 0.14,
    type: 'number',
    label: 'Touch Stick Dead Zone',
    group: 'CONTROLS',
  },
  touchSteerExpo: {
    value: 1.5,
    type: 'number',
    label: 'Touch Stick Response Curve',
    group: 'CONTROLS',
  },
  steerRate: {
    value: 12,
    type: 'number',
    label: 'Drive Input Smoothing Rate',
    group: 'CONTROLS',
  },
  steerReturnRate: {
    value: 18,
    type: 'number',
    label: 'Drive Return Smoothing Rate',
    group: 'CONTROLS',
  },
  stickRadiusPx: {
    value: 58,
    type: 'number',
    label: 'Floating Stick Radius',
    group: 'CONTROLS',
  },
  steerAssistBlend: {
    value: 0.25,
    type: 'number',
    label: 'Touch Pitch Stabilization Assist',
    group: 'CONTROLS',
  },

  // Rules & Scoring
  scoreCompletion: {
    value: 500,
    type: 'number',
    label: 'Completion Score Bonus',
    group: 'RULES',
  },
  scoreEfficiency: {
    value: 300,
    type: 'number',
    label: 'Efficiency Badge Score Bonus',
    group: 'RULES',
  },
  scoreMastery: {
    value: 400,
    type: 'number',
    label: 'Mastery Badge Score Bonus',
    group: 'RULES',
  },
  scoreGearPickup: {
    value: 100,
    type: 'number',
    label: 'Golden Gear Score',
    group: 'RULES',
  },
  scoreBarrierSmash: {
    value: 150,
    type: 'number',
    label: 'Barrier Smash Score',
    group: 'RULES',
  },
  deliveryHoldSeconds: {
    value: 1.5,
    type: 'number',
    label: 'Delivery Settle Time (s)',
    group: 'RULES',
  },
  flipRecoveryDelay: {
    value: 2.8,
    type: 'number',
    label: 'Upside-Down Prompt Delay (s)',
    group: 'RULES',
  },

  // Asset Resolutions & Aspect Ratios (derived directly from read_assets_metadata)
  assetBgDraftingAspectRatio: {
    value: 1376 / 768,
    type: 'number',
    label: 'Drafting Background Aspect Ratio',
    group: 'ASSETS',
  },
  assetBgDraftingWidth: {
    value: 1376,
    type: 'number',
    label: 'Drafting Background Width',
    group: 'ASSETS',
  },
  assetBgDraftingHeight: {
    value: 768,
    type: 'number',
    label: 'Drafting Background Height',
    group: 'ASSETS',
  },

  assetCockpitAspectRatio: {
    value: 586 / 525,
    type: 'number',
    label: 'Cockpit Aspect Ratio',
    group: 'ASSETS',
  },
  assetCockpitWidth: {
    value: 56 * (586 / 525),
    type: 'number',
    label: 'Cockpit Draw Width',
    group: 'ASSETS',
  },
  assetCockpitHeight: {
    value: 56,
    type: 'number',
    label: 'Cockpit Draw Height',
    group: 'ASSETS',
  },

  assetFrameBeamAspectRatio: {
    value: 662 / 566,
    type: 'number',
    label: 'Frame Beam Aspect Ratio',
    group: 'ASSETS',
  },
  assetFrameBeamWidth: {
    value: 58,
    type: 'number',
    label: 'Frame Beam Draw Width',
    group: 'ASSETS',
  },
  assetFrameBeamHeight: {
    value: 58 / (662 / 566),
    type: 'number',
    label: 'Frame Beam Draw Height',
    group: 'ASSETS',
  },

  assetWheelAspectRatio: {
    value: 820 / 821,
    type: 'number',
    label: 'Powered Wheel Aspect Ratio',
    group: 'ASSETS',
  },
  assetWheelWidth: {
    value: 58,
    type: 'number',
    label: 'Powered Wheel Draw Width',
    group: 'ASSETS',
  },
  assetWheelHeight: {
    value: 58 / (820 / 821),
    type: 'number',
    label: 'Powered Wheel Draw Height',
    group: 'ASSETS',
  },

  assetCargoTrayAspectRatio: {
    value: 823 / 380,
    type: 'number',
    label: 'Cargo Tray Aspect Ratio',
    group: 'ASSETS',
  },
  assetCargoTrayWidth: {
    value: 64,
    type: 'number',
    label: 'Cargo Tray Draw Width',
    group: 'ASSETS',
  },
  assetCargoTrayHeight: {
    value: 64 / (823 / 380),
    type: 'number',
    label: 'Cargo Tray Draw Height',
    group: 'ASSETS',
  },

  assetBoosterAspectRatio: {
    value: 822 / 273,
    type: 'number',
    label: 'Directional Booster Aspect Ratio',
    group: 'ASSETS',
  },
  assetBoosterWidth: {
    value: 68,
    type: 'number',
    label: 'Directional Booster Draw Width',
    group: 'ASSETS',
  },
  assetBoosterHeight: {
    value: 68 / (822 / 273),
    type: 'number',
    label: 'Directional Booster Draw Height',
    group: 'ASSETS',
  },

  assetHeavyRamAspectRatio: {
    value: 652 / 516,
    type: 'number',
    label: 'Heavy Ram Aspect Ratio',
    group: 'ASSETS',
  },
  assetHeavyRamWidth: {
    value: 64,
    type: 'number',
    label: 'Heavy Ram Draw Width',
    group: 'ASSETS',
  },
  assetHeavyRamHeight: {
    value: 64 / (652 / 516),
    type: 'number',
    label: 'Heavy Ram Draw Height',
    group: 'ASSETS',
  },

  assetEnergyCellAspectRatio: {
    value: 318 / 732,
    type: 'number',
    label: 'Energy Cell Aspect Ratio',
    group: 'ASSETS',
  },
  assetEnergyCellHeight: {
    value: 52,
    type: 'number',
    label: 'Energy Cell Draw Height',
    group: 'ASSETS',
  },
  assetEnergyCellWidth: {
    value: 52 * (318 / 732),
    type: 'number',
    label: 'Energy Cell Draw Width',
    group: 'ASSETS',
  },

  assetGearAspectRatio: {
    value: 762 / 755,
    type: 'number',
    label: 'Golden Gear Aspect Ratio',
    group: 'ASSETS',
  },
  assetGearWidth: {
    value: 50,
    type: 'number',
    label: 'Golden Gear Draw Width',
    group: 'ASSETS',
  },
  assetGearHeight: {
    value: 50 / (762 / 755),
    type: 'number',
    label: 'Golden Gear Draw Height',
    group: 'ASSETS',
  },

  assetBarrierAspectRatio: {
    value: 334 / 817,
    type: 'number',
    label: 'Breakable Barrier Aspect Ratio',
    group: 'ASSETS',
  },
  assetBarrierHeight: {
    value: 156,
    type: 'number',
    label: 'Breakable Barrier Draw Height',
    group: 'ASSETS',
  },
  assetBarrierWidth: {
    value: 156 * (334 / 817),
    type: 'number',
    label: 'Breakable Barrier Draw Width',
    group: 'ASSETS',
  },

  assetTargetCoreAspectRatio: {
    value: 554 / 673,
    type: 'number',
    label: 'Target Core Aspect Ratio',
    group: 'ASSETS',
  },
  assetTargetCoreHeight: {
    value: 122,
    type: 'number',
    label: 'Target Core Draw Height',
    group: 'ASSETS',
  },
  assetTargetCoreWidth: {
    value: 122 * (554 / 673),
    type: 'number',
    label: 'Target Core Draw Width',
    group: 'ASSETS',
  },

  assetSweeperHeadAspectRatio: {
    value: 619 / 522,
    type: 'number',
    label: 'Sweeper Head Aspect Ratio',
    group: 'ASSETS',
  },
  assetSweeperHeadWidth: {
    value: 96,
    type: 'number',
    label: 'Sweeper Head Draw Width',
    group: 'ASSETS',
  },
  assetSweeperHeadHeight: {
    value: 96 / (619 / 522),
    type: 'number',
    label: 'Sweeper Head Draw Height',
    group: 'ASSETS',
  },

  assetHeroShowcaseAspectRatio: {
    value: 935 / 409,
    type: 'number',
    label: 'Hero Showcase Aspect Ratio',
    group: 'ASSETS',
  },
  assetHeroShowcaseWidth: {
    value: 935,
    type: 'number',
    label: 'Hero Showcase Natural Width',
    group: 'ASSETS',
  },
  assetHeroShowcaseHeight: {
    value: 409,
    type: 'number',
    label: 'Hero Showcase Natural Height',
    group: 'ASSETS',
  },
};

// Merge customized config values if present (injected by Playground)
const {playgroundConfig} = globalThis as {
  playgroundConfig?: Record<string, unknown>;
};
if (playgroundConfig) {
  for (const [key, value] of Object.entries(playgroundConfig)) {
    if (key in CONFIG) {
      Object.assign(CONFIG[key as keyof typeof CONFIG], {value});
    }
  }
}

/** Type helper for reading values in game code. */
export type ConfigKey = keyof typeof CONFIG;

/**
 * Gets a configuration value by key.
 * @param key The configuration key.
 * @return The configuration value.
 */
export function getConfig<K extends ConfigKey>(
  key: K,
): (typeof CONFIG)[K]['value'] {
  return CONFIG[key].value;
}

export const PRESETS = {};

export const ASSETS_MANIFEST: Record<string, string> = {
  bg_drafting_workshop: 'assets/images/bg_drafting_workshop.png',
  holiday_night_forest: 'assets/images/christmas-night-forest.webp',
  holiday_night_village: 'assets/images/christmas-night-village.webp',
  holiday_night_mountains: 'assets/images/christmas-night-mountains.webp',
  hero_showcase: 'assets/images/new_asset_1796621059216.png',
  env_breakable_barrier: 'assets/images/env_breakable_barrier.png',
  env_sweeper_head: 'assets/images/env_sweeper_head.png',
  env_target_core: 'assets/images/env_target_core.png',
  item_energy_cell: 'assets/images/item_energy_cell.png',
  item_gear: 'assets/images/item_gear.png',
  part_cargo_tray: 'assets/images/part_cargo_tray.png',
  part_cockpit: 'assets/images/part_cockpit.png',
  part_directional_booster: 'assets/images/part_directional_booster.png',
  part_frame_beam: 'assets/images/part_frame_beam.png',
  part_heavy_ram: 'assets/images/part_heavy_ram.png',
  part_powered_wheel: 'assets/images/part_powered_wheel.png',
};

export const BACKGROUND_MUSIC_URL = 'assets/audio/bgm_workshop_theme.mp3';

export const FINE_SUBDIV = 4;
export const MAJOR_CELL_PX = 56;
export const TOTAL_LEVELS = 6;
export const STORAGE_KEY = 'odd_machines_save_v1';
