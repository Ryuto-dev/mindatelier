export interface MindMapTheme {
  id: string;
  name: string;
  isDark: boolean;
  canvasBg: string;
  gridColor: string;
  rootBg: string;
  rootText: string;
  rootBorder: string;
  nodeBg: string;
  nodeText: string;
  nodeBorder: string;
  branchPalette: string[];
}

export const MINDMAP_THEMES: MindMapTheme[] = [
  {
    id: 'atelier-light',
    name: 'Atelier Light',
    isDark: false,
    canvasBg: '#f8fafc',
    gridColor: 'rgba(148, 163, 184, 0.35)',
    rootBg: '#4f46e5',
    rootText: '#ffffff',
    rootBorder: '#4338ca',
    nodeBg: '#ffffff',
    nodeText: '#0f172a',
    nodeBorder: '#e2e8f0',
    branchPalette: ['#4f46e5', '#0284c7', '#059669', '#d97706', '#e11d48', '#7c3aed', '#0d9488', '#ea580c'],
  },
  {
    id: 'midnight-dark',
    name: 'Midnight Dark',
    isDark: true,
    canvasBg: '#0b1120',
    gridColor: 'rgba(148, 163, 184, 0.16)',
    rootBg: '#6366f1',
    rootText: '#ffffff',
    rootBorder: '#818cf8',
    nodeBg: '#1e293b',
    nodeText: '#f8fafc',
    nodeBorder: '#334155',
    branchPalette: ['#818cf8', '#38bdf8', '#34d399', '#fbbf24', '#fb7185', '#c084fc', '#2dd4bf', '#fb923c'],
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
    nodeBg: '#ffffff',
    nodeText: '#334155',
    nodeBorder: '#f1f5f9',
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
    nodeBg: '#ffffff',
    nodeText: '#0c4a6e',
    nodeBorder: '#bae6fd',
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
    nodeBg: '#ffffff',
    nodeText: '#14532d',
    nodeBorder: '#bbf7d0',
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
    nodeBg: '#163a66',
    nodeText: '#e0f2fe',
    nodeBorder: '#60a5fa',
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
    nodeBg: '#fffdf9',
    nodeText: '#451a03',
    nodeBorder: '#fde68a',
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
    nodeBg: '#111111',
    nodeText: '#ffffff',
    nodeBorder: '#ffffff',
    branchPalette: ['#facc15', '#38bdf8', '#4ade80', '#fb7185', '#c084fc', '#fb923c', '#2dd4bf', '#f472b6'],
  },
];

export function getThemeById(id?: string): MindMapTheme {
  return MINDMAP_THEMES.find((t) => t.id === id) ?? MINDMAP_THEMES[0];
}
