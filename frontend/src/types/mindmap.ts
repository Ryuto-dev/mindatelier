export type LayoutType = 'mindmap' | 'org' | 'tree';
export type CanvasGridType = 'none' | 'dots' | 'grid';
export type NodeShape = 'rounded' | 'pill' | 'rect' | 'underline' | 'none';
export type ViewMode = 'map' | 'outline' | 'split';

export interface NodeStyle {
  bgColor?: string;
  textColor?: string;
  borderColor?: string;
  shape?: NodeShape;
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
}

export interface MindNode {
  id: string;
  parentId: string | null;
  isFloating?: boolean;
  positionMode: 'auto' | 'manual';
  manualOffset?: { dx: number; dy: number };
  x?: number;
  y?: number;
  side?: 'left' | 'right';
  order: string;
  text: string;
  collapsed: boolean;
  style: NodeStyle;
  noteMarkdown?: string;
}

export interface MindMapMeta {
  title: string;
  themeId: string;
  layoutType: LayoutType;
  canvasGrid: CanvasGridType;
}

export interface MindMapDocument {
  meta: MindMapMeta;
  nodes: Record<string, MindNode>;
}

export interface UserPreferences {
  appTheme?: 'light' | 'dark' | 'system';
  accentColor?: string;
  wheelMode?: 'trackpad' | 'mouse';
  uiDensity?: 'comfortable' | 'compact';
}

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'member';
  avatarColor: string;
  preferences: UserPreferences;
  createdAt: number;
}

export interface SiteInfo {
  siteName: string;
  allowRegistration: boolean;
}

export interface FolderItem {
  id: string;
  parentId: string | null;
  name: string;
  sortOrder: number;
  createdAt: number;
  updatedAt: number;
}

export interface TagItem {
  id: string;
  name: string;
  color: string;
  createdAt: number;
}

export interface MapSummary {
  id: string;
  folderId: string | null;
  title: string;
  thumbnailSvg: string | null;
  isFavorite: boolean;
  deletedAt: number | null;
  createdAt: number;
  updatedAt: number;
  tagIds: string[];
}

export interface MapDetail extends MapSummary {
  document: MindMapDocument;
}

export interface EnvCheck {
  key: string;
  label: string;
  ok: boolean;
  required: boolean;
}
