import { SkinId } from './types';

export interface SkinPalette {
  readonly id: SkinId;
  readonly name: string;
  readonly shortName: string;
  readonly isDark: boolean;
  // Outer app shell
  readonly shellBg: string;
  readonly surface: string;
  readonly surfaceElevated: string;
  readonly hairline: string;
  readonly border: string;
  readonly ink: string;
  readonly inkMuted: string;
  readonly textMuted: string;
  readonly textDisabled: string;
  readonly accent: string;
  readonly accentHi: string;
  readonly accentInk: string;
  // Game canvas board (calibrated WCAG 2.2 AA contrast)
  readonly boardBg: string;
  readonly boardFrame: string;
  readonly wrapBorder: string;
  readonly gridLine: string;
  readonly snakeHead: string;
  readonly snakeHeadOutline: string;
  readonly snakeBody: string;
  readonly snakeEye: string;
  readonly foodNormal: string;
  readonly foodGlow: string;
  readonly foodBonus: string;
  readonly foodBonusStroke: string;
  readonly wallFill: string;
  readonly wallHighlight: string;
  readonly danger: string;
  readonly portalGlow: string;
  readonly powerSpeed: string;
  readonly powerMult: string;
  readonly powerGhost: string;
  readonly scrimBg: string;
  readonly overlayClass: 'lcd-grid-overlay' | 'crt-scanlines';
}

export const SKINS: Record<SkinId, SkinPalette> = {
  lcd: {
    id: 'lcd',
    name: 'LCD Green',
    shortName: 'LCD',
    isDark: false,
    shellBg: '#8BAC0F',
    surface: '#9BBC0F',
    surfaceElevated: '#A8C81D',
    hairline: '#6E8F0F',
    border: '#306230',
    ink: '#0F380F',
    inkMuted: '#1E461E',
    textMuted: '#274E27',
    textDisabled: '#5C7B24',
    accent: '#0F380F',
    accentHi: '#245224',
    accentInk: '#9BBC0F',
    boardBg: '#9BBC0F',
    boardFrame: '#0F380F',
    wrapBorder: '#245224',
    gridLine: 'rgba(15, 56, 15, 0.14)',
    snakeHead: '#0A290A',
    snakeHeadOutline: '#9BBC0F',
    snakeBody: '#245224',
    snakeEye: '#B9DC2A',
    foodNormal: '#0F380F',
    foodGlow: 'rgba(15, 56, 15, 0.28)',
    foodBonus: '#0F380F',
    foodBonusStroke: '#306230',
    wallFill: '#306230',
    wallHighlight: '#0F380F',
    danger: '#0F380F',
    portalGlow: 'rgba(15, 56, 15, 0.55)',
    powerSpeed: '#0F380F',
    powerMult: '#0F380F',
    powerGhost: '#306230',
    scrimBg: 'rgba(155, 188, 15, 0.88)',
    overlayClass: 'lcd-grid-overlay',
  },
  classic: {
    id: 'classic',
    name: 'Classic Green',
    shortName: 'Classic',
    isDark: true,
    shellBg: '#060E09',
    surface: '#13261B',
    surfaceElevated: '#1A3325',
    hairline: '#214230',
    border: '#487E60',
    ink: '#E8F5ED',
    inkMuted: '#8FB09C',
    textMuted: '#769684',
    textDisabled: '#426150',
    accent: '#2EE585',
    accentHi: '#66F2A8',
    accentInk: '#0B1911',
    boardBg: '#0B1911',
    boardFrame: '#5B8F72',
    wrapBorder: 'rgba(46, 229, 133, 0.45)',
    gridLine: '#162E20',
    snakeHead: '#2EE585',
    snakeHeadOutline: '#0B1911',
    snakeBody: '#1D8C53',
    snakeEye: '#0B1911',
    foodNormal: '#FFB547',
    foodGlow: 'rgba(255, 181, 71, 0.28)',
    foodBonus: '#FFE27A',
    foodBonusStroke: '#FFB547',
    wallFill: '#214230',
    wallHighlight: '#5B8F72',
    danger: '#FF5C6C',
    portalGlow: '#66F2A8',
    powerSpeed: '#38BDF8',
    powerMult: '#FFE27A',
    powerGhost: '#C28CFF',
    scrimBg: 'rgba(6, 14, 9, 0.80)',
    overlayClass: 'crt-scanlines',
  },
  neon: {
    id: 'neon',
    name: 'Dark Neon',
    shortName: 'Neon',
    isDark: true,
    shellBg: '#06090D',
    surface: '#0B0F14',
    surfaceElevated: '#141B24',
    hairline: '#1D2939',
    border: '#3E5573',
    ink: '#F1F5F9',
    inkMuted: '#A8B8CC',
    textMuted: '#879CB5',
    textDisabled: '#44566B',
    accent: '#38BDF8',
    accentHi: '#7DD3FC',
    accentInk: '#04131D',
    boardBg: '#090D12',
    boardFrame: '#334863',
    wrapBorder: 'rgba(56, 189, 248, 0.55)',
    gridLine: 'rgba(56, 189, 248, 0.08)',
    snakeHead: '#99F6E4',
    snakeHeadOutline: '#042F2E',
    snakeBody: '#14B8A6',
    snakeEye: '#042F2E',
    foodNormal: '#FFB547',
    foodGlow: 'rgba(255, 181, 71, 0.30)',
    foodBonus: '#FFE27A',
    foodBonusStroke: '#FB923C',
    wallFill: '#253347',
    wallHighlight: '#475D7A',
    danger: '#FF5C6C',
    portalGlow: '#7DD3FC',
    powerSpeed: '#38BDF8',
    powerMult: '#FFE27A',
    powerGhost: '#C28CFF',
    scrimBg: 'rgba(5, 9, 14, 0.80)',
    overlayClass: 'crt-scanlines',
  },
};

export const SKIN_LIST: readonly SkinPalette[] = [SKINS.lcd, SKINS.classic, SKINS.neon];
