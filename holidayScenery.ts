/** Presentation only. This module never reads or writes simulation state. */
export const WINTER = {
  sky: '#08232F',
  board: '#102E37',
  grid: 'rgba(165, 219, 223, 0.12)',
  ground: '#246252',
  groundAlt: '#27586A',
  snow: '#EAF9FF',
  gold: '#FFD26C',
  mint: '#7DEBC0',
  rose: '#FF617B',
};

const SCENES = ['holiday_night_forest', 'holiday_night_village', 'holiday_night_mountains'];

export function drawHolidayScenery(
  ctx: CanvasRenderingContext2D,
  assets: Record<string, HTMLImageElement | null>,
  width: number,
  height: number,
  levelId = 1,
  map = false,
) {
  ctx.save();
  ctx.fillStyle = WINTER.sky;
  ctx.fillRect(0, 0, width, height);
  const scene = assets[SCENES[Math.abs(levelId) % SCENES.length]];
  if (scene?.complete && scene.naturalWidth > 0) {
    const scale = Math.max(width / scene.naturalWidth, height / scene.naturalHeight);
    const drawWidth = scene.naturalWidth * scale;
    const drawHeight = scene.naturalHeight * scale;
    ctx.globalAlpha = map ? 0.72 : 1;
    ctx.drawImage(scene, (width - drawWidth) / 2, height - drawHeight, drawWidth, drawHeight);
    ctx.globalAlpha = 1;
  }
  if (map) {
    ctx.fillStyle = 'rgba(5, 25, 35, 0.22)';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.restore();
}

/** Dark graph paper behind construction previews, not a simulation coordinate grid. */
export function drawHolidayDraftingPaper(ctx: CanvasRenderingContext2D, width: number, height: number) {
  ctx.save();
  ctx.fillStyle = WINTER.board;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = WINTER.gold;
  for (let i = 0; i < 7; i++) {
    const x = 12 + i * ((width - 24) / 6);
    ctx.beginPath();
    ctx.arc(x, 8 + (i % 2) * 2, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}
