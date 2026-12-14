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

export interface NodeAttachment {
  id: string;
  name: string;
  mime: string;
  size: number;
  isImage: boolean;
}

export interface NodeTask {
  checked: boolean;
  dueDate?: string;
}

export interface NodePortalLink {
  targetMapId: string;
  targetMapTitle?: string;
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
  icons?: string[];
  task?: NodeTask;
  portalLink?: NodePortalLink;
  attachments?: NodeAttachment[];
}

export interface MindConnection {
  id: string;
  fromId: string;
  toId: string;
  label?: string;
  color?: string;
  dashed?: boolean;
}

export interface MindBoundary {
  id: string;
  rootNodeId: string;
  shape: 'rounded' | 'cloud';
  color: string;
  label?: string;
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
  connections?: Record<string, MindConnection>;
  boundaries?: Record<string, MindBoundary>;
}

export interface UserPreferences {
  appTheme?: 'light' | 'dark' | 'system';
  accentColor?: string;
  wheelMode?: 'trackpad' | 'mouse';
  uiDensity?: 'comfortable' | 'compact';
  tutorialCompleted?: boolean;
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

export interface TemplateItem {
  id: string;
  ownerId: string;
  scope: 'personal' | 'global';
  category: string;
  title: string;
  description: string;
  document: MindMapDocument | null;
  thumbnailSvg: string | null;
  createdAt: number;
}

export interface BacklinkItem {
  sourceMapId: string;
  sourceNodeId: string;
  title: string;
  updatedAt: number;
}

export interface EnvCheck {
  key: string;
  label: string;
  ok: boolean;
  required: boolean;
}
