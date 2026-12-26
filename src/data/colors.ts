import type { CSSProperties } from 'react';
import type { Position, RowColorKey, ShiftGroup } from '../types';

export interface RowTheme {
  label: string;
  /** 单元格的极浅底色 */
  soft: string;
  /** 岗位名称格 / 表头的底色 */
  tint: string;
  /** 强调色：色块、进度条、A/B 标记 */
  accent: string;
  /** 深色文字 */
  ink: string;
  /** 虚线 / 浅描边 */
  border: string;
}

export const ROW_COLOR_KEYS: RowColorKey[] = [
  'emerald',
  'amber',
  'sky',
  'lilac',
  'rose',
  'olive',
  'teal',
  'sand',
];

export const ROW_COLORS: Record<RowColorKey, RowTheme> = {
  emerald: {
    label: '松绿',
    soft: '#F1F8F3',
    tint: '#DDEFE4',
    accent: '#3A8861',
    ink: '#205B42',
    border: '#BEDDCC',
  },
  amber: {
    label: '鹅黄',
    soft: '#FEF9E8',
    tint: '#F9EFC3',
    accent: '#B88917',
    ink: '#6F550B',
    border: '#E7D78D',
  },
  sky: {
    label: '雾蓝',
    soft: '#F2F7FB',
    tint: '#E1EDF7',
    accent: '#4A80AA',
    ink: '#2D5878',
    border: '#C2D8EA',
  },
  lilac: {
    label: '丁香',
    soft: '#F7F4FB',
    tint: '#ECE6F8',
    accent: '#7E69AB',
    ink: '#55417E',
    border: '#D7CCEB',
  },
  rose: {
    label: '玫瑰',
    soft: '#FCF3F4',
    tint: '#F8E4E6',
    accent: '#BC606D',
    ink: '#8A3C47',
    border: '#EDC8CC',
  },
  olive: {
    label: '橄榄',
    soft: '#F7F8ED',
    tint: '#ECEED8',
    accent: '#7C8A3E',
    ink: '#566022',
    border: '#D6DBB3',
  },
  teal: {
    label: '青瓷',
    soft: '#EFF8F7',
    tint: '#DDF0EE',
    accent: '#3B8E8B',
    ink: '#246463',
    border: '#BEDFDD',
  },
  sand: {
    label: '燕麦',
    soft: '#FAF6EE',
    tint: '#F1E9D8',
    accent: '#A9864A',
    ink: '#725823',
    border: '#E3D3B6',
  },
};

export interface GroupMeta {
  /** 显示在岗位名后的字母 */
  short: ShiftGroup;
  label: string;
  statLabel: string;
  /** 该班次组计入的统计项说明 */
  description: string;
  defaultColor: RowColorKey;
  defaultHours: number;
}

export const GROUP_META: Record<ShiftGroup, GroupMeta> = {
  A: {
    short: 'A',
    label: '上午班',
    statLabel: '上午班天数',
    description: '计入上午班天数',
    defaultColor: 'emerald',
    defaultHours: 6,
  },
  B: {
    short: 'B',
    label: '下午班',
    statLabel: '下午班天数',
    description: '计入下午班天数',
    defaultColor: 'amber',
    defaultHours: 4,
  },
};

export function getPositionLabel(position: Pick<Position, 'name' | 'group'>): string {
  return `${position.name}${position.group}`;
}

/** 供内联 style 使用的 CSS 变量 */
export function rowThemeStyle(color: RowColorKey): CSSProperties {
  const theme = ROW_COLORS[color];
  return {
    '--row-soft': theme.soft,
    '--row-tint': theme.tint,
    '--row-accent': theme.accent,
    '--row-ink': theme.ink,
    '--row-border': theme.border,
  } as CSSProperties;
}

const AVATAR_PALETTE = [
  { bg: '#E1F0E7', fg: '#236147' },
  { bg: '#FBEADB', fg: '#965321' },
  { bg: '#E4EEF8', fg: '#315E86' },
  { bg: '#ECE6F8', fg: '#5B4689' },
  { bg: '#F9E5E7', fg: '#93414C' },
  { bg: '#ECEFD9', fg: '#5C6626' },
  { bg: '#DDF1EF', fg: '#266967' },
  { bg: '#F4E9D6', fg: '#7E5F22' },
  { bg: '#E8EAF6', fg: '#40518F' },
];

export function getAvatarColors(seed: string): { bg: string; fg: string } {
  let hash = 0;
  for (const char of seed) {
    hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}
