import { ACHIEVEMENTS } from '../core/achievements';
import { formatSeedCode } from '../core/replayLink';
import { formatMultiplier } from '../core/streak';
import { Cell, GameMode, StreakFlareId } from '../core/types';

export type ShareCardFormat = 'og' | 'square' | 'story';

export interface ShareCardFormatSpec {
  readonly id: ShareCardFormat;
  readonly label: string;
  readonly ratioLabel: string;
  readonly width: number;
  readonly height: number;
}

export const SHARE_CARD_FORMATS: readonly ShareCardFormatSpec[] = [
  { id: 'og', label: 'Feed', ratioLabel: '1.91:1', width: 1200, height: 630 },
  { id: 'square', label: 'Square', ratioLabel: '1:1', width: 1080, height: 1080 },
  { id: 'story', label: 'Story', ratioLabel: '9:16', width: 1080, height: 1920 },
];

export interface ShareCardData {
  readonly mode: GameMode;
  readonly level: number;
  readonly seed: number;
  readonly score: number;
  readonly baseScore: number;
  readonly streakDays: number;
  readonly streakTierName: string;
  readonly streakMultiplier: number;
  readonly streakFlare: StreakFlareId;
  readonly length: number;
  readonly diamondsEaten: number;
  readonly unlockedBadgeIds: readonly string[];
  readonly cols: number;
  readonly rows: number;
  readonly snake: readonly Cell[];
  readonly walls: readonly Cell[];
  readonly food: Cell;
}

const TOKENS = {
  void: '#060E09',
  canvas: '#0B1911',
  surface: '#13261B',
  elevated: '#1A3325',
  hairline: '#214230',
  control: '#487E60',
  emerald: '#2EE585',
  emeraldHi: '#66F2A8',
  emeraldDim: '#1D8C53',
  onEmerald: '#0B1911',
  amber: '#FFB547',
  diamond: '#FFE27A',
  textPrimary: '#E8F5ED',
  textSecondary: '#8FB09C',
  textMuted: '#769684',
};

function getFlareColors(flare: StreakFlareId): { edge: string; text: string; glow: string } {
  switch (flare) {
    case 'spark':
      return { edge: '#2EE585', text: '#7BE6AE', glow: 'rgba(46, 229, 133, 0.25)' };
    case 'phosphor':
      return { edge: '#49F2D0', text: '#49F2D0', glow: 'rgba(73, 242, 208, 0.28)' };
    case 'prism':
      return { edge: '#6DA8FF', text: '#C28CFF', glow: 'rgba(109, 168, 255, 0.30)' };
    case 'nova':
      return { edge: '#FFB547', text: '#FFF1B8', glow: 'rgba(255, 181, 71, 0.38)' };
    default:
      return { edge: '#487E60', text: '#8FB09C', glow: 'rgba(72, 126, 96, 0.12)' };
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function pickBadgeDisplay(unlockedBadgeIds: readonly string[]) {
  const set = new Set(unlockedBadgeIds);
  const unlockedDefs = ACHIEVEMENTS.filter((def) => set.has(def.id));
  if (unlockedDefs.length <= 3) {
    return { shown: unlockedDefs, overflow: 0, totalUnlocked: unlockedDefs.length };
  }
  // Show the 2 rarest (later in ACHIEVEMENTS progression order) + +N overflow chip
  return {
    shown: unlockedDefs.slice(-2),
    overflow: unlockedDefs.length - 2,
    totalUnlocked: unlockedDefs.length,
  };
}

function drawMiniBoardSilhouette(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  data: ShareCardData,
) {
  const cols = Math.max(1, data.cols);
  const rows = Math.max(1, data.rows);
  const cell = Math.min(w / cols, h / rows);
  const bw = cell * cols;
  const bh = cell * rows;
  const ox = x + (w - bw) / 2;
  const oy = y + (h - bh) / 2;

  // Frame
  ctx.save();
  drawRoundedRect(ctx, ox - 8, oy - 8, bw + 16, bh + 16, 10);
  ctx.fillStyle = TOKENS.canvas;
  ctx.fill();
  ctx.lineWidth = 2;
  if (data.mode === 'WRAP') {
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = 'rgba(46, 229, 133, 0.48)';
  } else {
    ctx.strokeStyle = '#5B8F72';
  }
  ctx.stroke();
  ctx.setLineDash([]);

  // Subtle inner grid lines
  ctx.strokeStyle = '#162E20';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let gx = 1; gx < cols; gx++) {
    ctx.moveTo(ox + gx * cell, oy);
    ctx.lineTo(ox + gx * cell, oy + bh);
  }
  for (let gy = 1; gy < rows; gy++) {
    ctx.moveTo(ox, oy + gy * cell);
    ctx.lineTo(ox + bw, oy + gy * cell);
  }
  ctx.stroke();

  // Walls
  ctx.fillStyle = '#2A5941';
  for (const wall of data.walls) {
    ctx.fillRect(ox + wall.x * cell + 1, oy + wall.y * cell + 1, Math.max(2, cell - 2), Math.max(2, cell - 2));
  }

  // Food dot
  ctx.fillStyle = TOKENS.amber;
  ctx.beginPath();
  ctx.arc(
    ox + (data.food.x + 0.5) * cell,
    oy + (data.food.y + 0.5) * cell,
    Math.max(2.5, cell * 0.34),
    0,
    Math.PI * 2,
  );
  ctx.fill();

  // Snake silhouette (head brightest -> tail falloff)
  const len = data.snake.length;
  for (let i = len - 1; i >= 0; i--) {
    const seg = data.snake[i];
    const ratio = len > 1 ? 1 - i / len : 1;
    ctx.fillStyle = i === 0 ? TOKENS.emerald : TOKENS.emeraldDim;
    ctx.globalAlpha = i === 0 ? 1 : 0.42 + ratio * 0.48;
    const pad = Math.max(0.8, cell * 0.08);
    ctx.fillRect(
      ox + seg.x * cell + pad,
      oy + seg.y * cell + pad,
      Math.max(2, cell - pad * 2),
      Math.max(2, cell - pad * 2),
    );
  }
  ctx.restore();
}

function drawBadgeTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  title: string,
  flare: StreakFlareId,
) {
  const fc = getFlareColors(flare);
  ctx.save();
  ctx.shadowColor = fc.glow;
  ctx.shadowBlur = 14;
  drawRoundedRect(ctx, x, y, w, h, 10);
  ctx.fillStyle = TOKENS.elevated;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = flare === 'nova' ? 2.5 : 2;
  ctx.strokeStyle = fc.edge;
  ctx.stroke();

  if (flare === 'nova') {
    ctx.save();
    drawRoundedRect(ctx, x - 3, y - 3, w + 6, h + 6, 12);
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(255, 107, 138, 0.72)';
    ctx.stroke();
    ctx.restore();
  }

  // Spark glyph + title
  ctx.fillStyle = fc.text;
  ctx.font = '700 18px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('✦', x + 14, y + h / 2);

  ctx.fillStyle = TOKENS.textPrimary;
  ctx.font = '700 16px "JetBrains Mono", monospace';
  const maxTextW = w - 48;
  let display = title;
  while (display.length > 4 && ctx.measureText(display).width > maxTextW) {
    display = display.slice(0, -2) + '…';
  }
  ctx.fillText(display, x + 38, y + h / 2 + 1);
  ctx.restore();
}

function drawModePill(
  ctx: CanvasRenderingContext2D,
  rightX: number,
  y: number,
  mode: GameMode,
  seed: number,
  level: number,
) {
  const label =
    mode === 'MAZE'
      ? `DAILY MAZE #${String(Math.abs(Math.floor(seed))).padStart(8, '0').slice(4, 6)}-${String(Math.abs(Math.floor(seed))).padStart(8, '0').slice(6, 8)}`
      : `CLASSIC WRAP · L${level}`;

  ctx.save();
  ctx.font = '700 17px "JetBrains Mono", monospace';
  const textW = ctx.measureText(label).width;
  const pillW = textW + 34;
  const pillH = 42;
  const px = rightX - pillW;

  drawRoundedRect(ctx, px, y, pillW, pillH, 10);
  ctx.fillStyle = TOKENS.surface;
  ctx.fill();
  ctx.lineWidth = 2;
  if (mode === 'WRAP') {
    ctx.setLineDash([7, 5]);
    ctx.strokeStyle = TOKENS.emerald;
  } else {
    ctx.strokeStyle = '#5B8F72';
  }
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = mode === 'WRAP' ? TOKENS.emeraldHi : TOKENS.textPrimary;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, px + pillW / 2, y + pillH / 2 + 1);
  ctx.restore();
}

function drawStreakPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  data: ShareCardData,
) {
  const fc = getFlareColors(data.streakFlare);
  ctx.save();
  ctx.shadowColor = fc.glow;
  ctx.shadowBlur = 18;
  drawRoundedRect(ctx, x, y, w, h, 14);
  ctx.fillStyle = TOKENS.surface;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 2;
  ctx.strokeStyle = fc.edge;
  ctx.stroke();

  ctx.fillStyle = fc.text;
  ctx.font = '700 22px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const topLine =
    data.streakDays > 0
      ? `✦ ${data.streakTierName.toUpperCase()} • ${formatMultiplier(data.streakMultiplier)}`
      : `NO STREAK • 1X`;
  ctx.fillText(topLine, x + w / 2, y + h * 0.36);

  ctx.fillStyle = TOKENS.textSecondary;
  ctx.font = '600 16px "JetBrains Mono", monospace';
  const bottomLine =
    data.streakDays > 0
      ? `${data.streakDays}-DAY STREAK · LEN ${data.length}`
      : `LEN ${data.length} · DIAMONDS ${data.diamondsEaten}`;
  ctx.fillText(bottomLine, x + w / 2, y + h * 0.68);
  ctx.restore();
}

function drawScanlinesAndVignette(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.11)';
  for (let y = 0; y < h; y += 3) {
    ctx.fillRect(0, y, w, 1);
  }
  const vig = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.72);
  vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vig.addColorStop(1, 'rgba(4, 10, 6, 0.48)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function drawFooter(
  ctx: CanvasRenderingContext2D,
  left: number,
  right: number,
  footerY: number,
  seedCode: string,
) {
  ctx.save();
  ctx.strokeStyle = TOKENS.hairline;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(left, footerY);
  ctx.lineTo(right, footerY);
  ctx.stroke();

  ctx.fillStyle = TOKENS.textSecondary;
  ctx.font = '600 16px "JetBrains Mono", monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('SHADOWSPARK TECHNOLOGIES', left, footerY + 18);

  ctx.textAlign = 'right';
  ctx.fillStyle = TOKENS.textMuted;
  ctx.fillText(`${seedCode} • shadowspark-tech.com`, right, footerY + 18);
  ctx.restore();
}

/**
 * Renders the shareable Pixel Serpent run recap PNG 100% client-side on an HTML5 canvas.
 */
export async function renderShareCard(
  canvas: HTMLCanvasElement,
  data: ShareCardData,
  format: ShareCardFormat,
): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const spec = SHARE_CARD_FORMATS.find((f) => f.id === format) ?? SHARE_CARD_FORMATS[0];
  const { width: W, height: H } = spec;
  canvas.width = W;
  canvas.height = H;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Outer void background + inner crisp card bezel
  ctx.fillStyle = TOKENS.void;
  ctx.fillRect(0, 0, W, H);

  const outerPad = format === 'og' ? 24 : 32;
  drawRoundedRect(ctx, outerPad, outerPad, W - outerPad * 2, H - outerPad * 2, 18);
  ctx.fillStyle = TOKENS.canvas;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = TOKENS.control;
  ctx.stroke();

  const seedCode = formatSeedCode(data.mode, data.seed);
  const badgeInfo = pickBadgeDisplay(data.unlockedBadgeIds);

  if (format === 'og') {
    // 1200 × 630 Landscape Layout
    const left = 64;
    const right = W - 64;

    // Header
    ctx.fillStyle = TOKENS.textPrimary;
    ctx.font = '700 34px "Silkscreen", "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('PIXEL SERPENT', left, 54);

    ctx.fillStyle = TOKENS.textMuted;
    ctx.font = '600 15px "JetBrains Mono", monospace';
    ctx.fillText('BY SHADOWSPARK', left, 98);

    drawModePill(ctx, right, 56, data.mode, data.seed, data.level);

    // Center-Left Hero Score
    ctx.fillStyle = TOKENS.textSecondary;
    ctx.font = '600 16px "JetBrains Mono", monospace';
    ctx.fillText('FINAL SCORE', left, 166);

    ctx.fillStyle = TOKENS.textPrimary;
    ctx.font = '700 78px "Silkscreen", "JetBrains Mono", monospace';
    ctx.fillText(data.score.toLocaleString(), left, 196);

    ctx.fillStyle = TOKENS.textSecondary;
    ctx.font = '500 20px "JetBrains Mono", monospace';
    const breakdown =
      data.streakMultiplier > 1
        ? `Base ${data.baseScore.toLocaleString()} × ${data.streakMultiplier.toFixed(2)} Streak`
        : `Pure run · Level ${data.level} · Length ${data.length}`;
    ctx.fillText(breakdown, left, 294);

    // Badges Earned (bottom-left)
    ctx.fillStyle = TOKENS.textMuted;
    ctx.font = '600 15px "JetBrains Mono", monospace';
    ctx.fillText(`BADGES EARNED (${badgeInfo.totalUnlocked}/${ACHIEVEMENTS.length})`, left, 376);

    if (badgeInfo.shown.length === 0) {
      drawRoundedRect(ctx, left, 410, 290, 62, 10);
      ctx.fillStyle = TOKENS.surface;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = TOKENS.hairline;
      ctx.stroke();
      ctx.fillStyle = TOKENS.textMuted;
      ctx.font = '500 16px "JetBrains Mono", monospace';
      ctx.textBaseline = 'middle';
      ctx.fillText('First badge awaits on the grid', left + 18, 441);
    } else {
      let bx = left;
      for (const b of badgeInfo.shown) {
        drawBadgeTile(ctx, bx, 410, 212, 62, b.title, data.streakFlare);
        bx += 226;
      }
      if (badgeInfo.overflow > 0) {
        drawRoundedRect(ctx, bx, 410, 88, 62, 10);
        ctx.fillStyle = TOKENS.surface;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = TOKENS.control;
        ctx.stroke();
        ctx.fillStyle = TOKENS.textPrimary;
        ctx.font = '700 20px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`+${badgeInfo.overflow}`, bx + 44, 441);
      }
    }

    // Center-Right Streak Flare Pill + Mini Board Trail Silhouette
    drawStreakPill(ctx, right - 380, 158, 380, 104, data);
    drawMiniBoardSilhouette(ctx, right - 340, 292, 340, 210, data);

    // Footer
    drawFooter(ctx, left, right, H - 96, seedCode);
  } else {
    // Stacked Layout: Square (1080×1080) & Story (1080×1920 with 250px top/bottom safe zones)
    const topSafe = format === 'story' ? 250 : 76;
    const bottomSafe = format === 'story' ? 250 : 72;
    const left = 84;
    const right = W - 84;
    const innerW = right - left;

    // Header
    ctx.fillStyle = TOKENS.textPrimary;
    ctx.font = '700 40px "Silkscreen", "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('PIXEL SERPENT', left, topSafe);

    ctx.fillStyle = TOKENS.textMuted;
    ctx.font = '600 18px "JetBrains Mono", monospace';
    ctx.fillText('BY SHADOWSPARK', left, topSafe + 52);

    drawModePill(ctx, right, topSafe + 6, data.mode, data.seed, data.level);

    // Hero score centered
    const scoreY = format === 'story' ? topSafe + 190 : topSafe + 145;
    ctx.textAlign = 'center';
    ctx.fillStyle = TOKENS.textSecondary;
    ctx.font = '600 20px "JetBrains Mono", monospace';
    ctx.fillText('FINAL SCORE', W / 2, scoreY);

    ctx.fillStyle = TOKENS.textPrimary;
    ctx.font = '700 96px "Silkscreen", "JetBrains Mono", monospace';
    ctx.fillText(data.score.toLocaleString(), W / 2, scoreY + 38);

    ctx.fillStyle = TOKENS.textSecondary;
    ctx.font = '500 24px "JetBrains Mono", monospace';
    const breakdown =
      data.streakMultiplier > 1
        ? `Base ${data.baseScore.toLocaleString()} × ${data.streakMultiplier.toFixed(2)} Streak`
        : `Pure run · Level ${data.level} · Length ${data.length}`;
    ctx.fillText(breakdown, W / 2, scoreY + 158);

    // Streak Pill
    const streakY = scoreY + 230;
    drawStreakPill(ctx, left + 80, streakY, innerW - 160, 118, data);

    // Mini Board Silhouette
    const boardY = streakY + 168;
    const boardH = format === 'story' ? 420 : 240;
    drawMiniBoardSilhouette(ctx, left + 70, boardY, innerW - 140, boardH, data);

    // Badges row
    const badgeLabelY = boardY + boardH + 40;
    ctx.textAlign = 'center';
    ctx.fillStyle = TOKENS.textMuted;
    ctx.font = '600 18px "JetBrains Mono", monospace';
    ctx.fillText(`BADGES EARNED (${badgeInfo.totalUnlocked}/${ACHIEVEMENTS.length})`, W / 2, badgeLabelY);

    if (badgeInfo.shown.length > 0) {
      const tileW = 248;
      const tileGap = 20;
      const totalItems = badgeInfo.shown.length + (badgeInfo.overflow > 0 ? 1 : 0);
      const overflowW = badgeInfo.overflow > 0 ? 96 : 0;
      const rowW =
        badgeInfo.shown.length * tileW +
        Math.max(0, totalItems - 1) * tileGap +
        overflowW;
      let bx = (W - rowW) / 2;
      const by = badgeLabelY + 36;
      for (const b of badgeInfo.shown) {
        drawBadgeTile(ctx, bx, by, tileW, 66, b.title, data.streakFlare);
        bx += tileW + tileGap;
      }
      if (badgeInfo.overflow > 0) {
        drawRoundedRect(ctx, bx, by, overflowW, 66, 10);
        ctx.fillStyle = TOKENS.surface;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = TOKENS.control;
        ctx.stroke();
        ctx.fillStyle = TOKENS.textPrimary;
        ctx.font = '700 22px "JetBrains Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`+${badgeInfo.overflow}`, bx + overflowW / 2, by + 33);
      }
    }

    // Footer inside safe zone
    drawFooter(ctx, left, right, H - bottomSafe - 46, seedCode);
  }

  drawScanlinesAndVignette(ctx, W, H);
}

export async function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png', 0.92);
  });
}
