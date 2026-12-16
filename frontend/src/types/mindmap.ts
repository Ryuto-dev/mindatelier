export type LayoutType = 'mindmap' | 'org' | 'tree';
export type CanvasGridType = 'none' | 'dots' | 'grid';
export type NodeShape = 'rounded' | 'pill' | 'rect' | 'underline' | 'none';
export type ViewMode = 'map' | 'outline' | 'split';

export type SharePermission = 'owner' | 'editor' | 'commenter' | 'viewer' | 'observer';
export type ShareMode = 'share' | 'observer' | 'embed';
export type ObserverMode = 'guided' | 'free';
export type ProjectionMode = 'follow' | 'spotlight' | 'presentation';

export interface NodeStyle {
  bgColor?: string;
  textColor?: string;
  borderColor?: string;
  shape?: NodeShape;
  fontSize?: number;
  width?: number;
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

export type ConnectionMarkerShape = 'none' | 'arrow' | 'open-arrow' | 'circle' | 'diamond' | 'bar';

export interface ConnectionPoint {
  x: number;
  y: number;
}

export interface MindConnection {
  id: string;
  fromId: string;
  toId: string;
  label?: string;
  color?: string;
  dashed?: boolean;
  startMarker?: ConnectionMarkerShape;
  endMarker?: ConnectionMarkerShape;
  waypoints?: ConnectionPoint[];
}

export interface MindBoundary {
  id: string;
  rootNodeId: string;
  nodeIds?: string[];
  shape: 'rounded' | 'cloud';
  color: string;
  label?: string;
}

export interface WorkshopTimer {
  id: string;
  running: boolean;
  durationSec: number;
  remainingSec: number;
  endsAt: number | null; // epoch ms when running
  label?: string;
  updatedAt: number;
}

export interface VoteSession {
  id: string;
  active: boolean;
  revealed: boolean;
  maxVotesPerUser: number;
  anonymous: boolean;
  votes: Record<string, Record<string, number>>; // voterKey -> nodeId -> count
  updatedAt: number;
}

export interface WorkshopSession {
  timer?: WorkshopTimer;
  voteSession?: VoteSession;
}

export interface PresentationSlide {
  id: string;
  title?: string;
  nodeIds: string[];
  speakerNote?: string;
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
  slides?: PresentationSlide[];
  session?: WorkshopSession;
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
  sharedAiEnabled?: boolean;
  sharedAiModel?: string;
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
  hasActiveShares?: boolean;
}

export interface MapDetail extends MapSummary {
  document: MindMapDocument;
  yjsState?: string | null;
  latestSeq?: number;
}

export interface MapShareItem {
  id: string;
  mapId: string;
  token: string;
  mode: ShareMode;
  permission: SharePermission;
  observerMode: ObserverMode;
  hasPassword: boolean;
  expiresAt: number | null;
  allowCopy: boolean;
  isActive: boolean;
  createdAt: number;
}

export interface PeerPresence {
  clientId: string;
  userName: string;
  avatarColor: string;
  role: SharePermission;
  cursorX: number | null;
  cursorY: number | null;
  selectedNodeId: string | null;
  updatedAt: number;
}

export interface NodeComment {
  id: string;
  mapId: string;
  nodeId: string;
  authorId: string | null;
  authorName: string;
  authorColor: string;
  body: string;
  resolved: boolean;
  createdAt: number;
}

export interface MonitorSessionInfo {
  id: string;
  code: string;
  mapId: string | null;
  status: 'waiting' | 'paired' | 'closed';
  projectionMode: ProjectionMode;
  spotlightNodeId: string | null;
  cleanView: boolean;
  frozen: boolean;
  blackout: boolean;
  allowMapSwitch: boolean;
  camera: { x: number; y: number; zoom: number } | null;
  pairedAt: number | null;
  lastHeartbeat: number;
}

export interface PublicMapResponse {
  map: {
    id: string;
    title: string;
    document: MindMapDocument;
    yjsState: string | null;
    latestSeq: number;
    updatedAt: number;
  };
  share: {
    id: string;
    mode: ShareMode;
    permission: SharePermission;
    observerMode: ObserverMode;
    allowCopy: boolean;
    expiresAt: number | null;
  };
  hostCamera: { x: number; y: number; zoom: number } | null;
}

export interface RemoteYjsUpdate {
  seq: number;
  clientId: string;
  userName: string;
  data: string;
}

export interface SyncResponse {
  latestSeq: number;
  updates: RemoteYjsUpdate[];
  peers: PeerPresence[];
  hostCamera: { x: number; y: number; zoom: number } | null;
  voteSession?: VoteSession | null;
}

export interface WebRtcSignalItem {
  fromClientId: string;
  type: 'offer' | 'answer' | 'ice';
  payload: unknown;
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

export interface SnapshotSummary {
  id: string;
  authorName: string;
  summary: string;
  isManual: boolean;
  nodeCount: number;
  createdAt: number;
}

export interface SnapshotDetail extends SnapshotSummary {
  document: MindMapDocument;
}

export interface AiConfig {
  mode: 'local' | 'server';
  apiKey: string;
  fastModel: string;
  proModel: string;
  hideAiWhenUnconfigured: boolean;
}

export interface AiStatusInfo {
  sharedAiEnabled: boolean;
  defaultModel: string;
  dailyLimit: number;
  usedToday: number;
  remainingToday: number;
}

export interface AdminSettingsResponse {
  settings: {
    siteName: string;
    allowRegistration: boolean;
    embedFrameAncestors: string;
    maxUploadMb: number;
    sharedAiConfigured: boolean;
    sharedAiDailyLimit: number;
    sharedAiModel: string;
  };
  stats: {
    users: number;
    maps: number;
    snapshots: number;
    attachments: number;
    shares: number;
    dbBytes: number;
    uploadsBytes: number;
  };
  checks: EnvCheck[];
  zipSupported: boolean;
}
