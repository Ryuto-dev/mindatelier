import type { NodeShape } from '../types/mindmap';

export interface MindMapTheme {
  id: string;
  name: string;
  isDark: boolean;
  canvasBg: string;
  gridColor: string;
  rootBg: string;
  rootText: string;
  rootBorder: string;
  rootShape: NodeShape;
  nodeBg: string;
  nodeText: string;
  nodeBorder: string;
  defaultNodeShape: NodeShape;
  branchPalette: string[];
}

export const MINDMAP_THEMES: MindMapTheme[] = [
  {
    id: 'atelier-light',
    name: 'Atelier Pure',
    isDark: false,
    canvasBg: '#ffffff',
    gridColor: 'rgba(148, 163, 184, 0.35)',
    rootBg: 'transparent',
    rootText: '#0f172a',
    rootBorder: 'transparent',
    rootShape: 'none',
    nodeBg: 'transparent',
    nodeText: '#1e293b',
    nodeBorder: 'transparent',
    defaultNodeShape: 'none',
    branchPalette: ['#3b82f6', '#8b5cf6', '#ec4899', '#ef4444', '#f59e0b', '#22c55e', '#06b6d4', '#f97316'],
  },
  {
    id: 'midnight-dark',
    name: 'Midnight Dark',
    isDark: true,
    canvasBg: '#0b1120',
    gridColor: 'rgba(148, 163, 184, 0.16)',
    rootBg: 'transparent',
    rootText: '#f8fafc',
    rootBorder: 'transparent',
    rootShape: 'none',
    nodeBg: 'transparent',
    nodeText: '#e2e8f0',
    nodeBorder: 'transparent',
    defaultNodeShape: 'none',
    branchPalette: ['#60a5fa', '#a78bfa', '#f472b6', '#fb7185', '#fbbf24', '#34d399', '#22d3ee', '#fb923c'],
  },
  {
    id: 'atelier-pastel',
    name: 'Atelier Pastel',
    isDark: false,
    canvasBg: '#fdfcfb',
    gridColor: 'rgba(168, 162, 158, 0.25)',
    rootBg: '#ec4899',
    rootText: '#ffffff',
    rootBorder: '#db2777',
    rootShape: 'pill',
    nodeBg: '#ffffff',
    nodeText: '#334155',
    nodeBorder: '#e2e8f0',
    defaultNodeShape: 'rounded',
    branchPalette: ['#ec4899', '#8b5cf6', '#06b6d4', '#10b981', '#f59e0b', '#f43f5e', '#3b82f6', '#14b8a6'],
  },
  {
    id: 'ocean-breeze',
    name: 'Ocean Breeze',
    isDark: false,
    canvasBg: '#f0f9ff',
    gridColor: 'rgba(56, 189, 248, 0.25)',
    rootBg: '#0369a1',
    rootText: '#ffffff',
    rootBorder: '#075985',
    rootShape: 'pill',
    nodeBg: '#ffffff',
    nodeText: '#0c4a6e',
    nodeBorder: '#bae6fd',
    defaultNodeShape: 'rounded',
    branchPalette: ['#0284c7', '#0d9488', '#2563eb', '#059669', '#7c3aed', '#0891b2', '#4f46e5', '#0ea5e9'],
  },
  {
    id: 'forest-sage',
    name: 'Forest Sage',
    isDark: false,
    canvasBg: '#f4f8f5',
    gridColor: 'rgba(74, 222, 128, 0.22)',
    rootBg: '#15803d',
    rootText: '#ffffff',
    rootBorder: '#166534',
    rootShape: 'pill',
    nodeBg: '#ffffff',
    nodeText: '#14532d',
    nodeBorder: '#bbf7d0',
    defaultNodeShape: 'rounded',
    branchPalette: ['#16a34a', '#0d9488', '#ca8a04', '#0284c7', '#65a30d', '#059669', '#d97706', '#15803d'],
  },
  {
    id: 'blueprint',
    name: 'Blueprint',
    isDark: true,
    canvasBg: '#0f294a',
    gridColor: 'rgba(147, 197, 253, 0.2)',
    rootBg: '#1d4ed8',
    rootText: '#ffffff',
    rootBorder: '#93c5fd',
    rootShape: 'rounded',
    nodeBg: '#163a66',
    nodeText: '#e0f2fe',
    nodeBorder: '#60a5fa',
    defaultNodeShape: 'rounded',
    branchPalette: ['#60a5fa', '#38bdf8', '#93c5fd', '#7dd3fc', '#a5b4fc', '#34d399', '#fde047', '#f9a8d4'],
  },
  {
    id: 'warm-paper',
    name: 'Warm Paper',
    isDark: false,
    canvasBg: '#faf6ef',
    gridColor: 'rgba(180, 148, 108, 0.24)',
    rootBg: '#b45309',
    rootText: '#fffbeb',
    rootBorder: '#92400e',
    rootShape: 'pill',
    nodeBg: 'transparent',
    nodeText: '#451a03',
    nodeBorder: 'transparent',
    defaultNodeShape: 'none',
    branchPalette: ['#d97706', '#b45309', '#059669', '#dc2626', '#2563eb', '#9333ea', '#0d9488', '#ea580c'],
  },
  {
    id: 'high-contrast',
    name: 'High Contrast',
    isDark: true,
    canvasBg: '#000000',
    gridColor: 'rgba(255, 255, 255, 0.16)',
    rootBg: '#facc15',
    rootText: '#000000',
    rootBorder: '#ffffff',
    rootShape: 'rounded',
    nodeBg: '#111111',
    nodeText: '#ffffff',
    nodeBorder: '#ffffff',
    defaultNodeShape: 'rounded',
    branchPalette: ['#facc15', '#38bdf8', '#4ade80', '#fb7185', '#c084fc', '#fb923c', '#2dd4bf', '#f472b6'],
  },
];

export function getThemeById(id?: string): MindMapTheme {
  return MINDMAP_THEMES.find((t) => t.id === id) ?? MINDMAP_THEMES[0];
}
