import { generateThumbnailSvg } from '../engine/layout';
import type {
  AdminSettingsResponse,
  AiStatusInfo,
  BacklinkItem,
  FolderItem,
  MapDetail,
  MapShareItem,
  MapSummary,
  MindMapDocument,
  MonitorSessionInfo,
  NodeAttachment,
  NodeComment,
  ObserverMode,
  ProjectionMode,
  PublicMapResponse,
  ShareMode,
  SharePermission,
  SiteInfo,
  SnapshotDetail,
  SnapshotSummary,
  SyncResponse,
  TagItem,
  TemplateItem,
  UserPreferences,
  UserProfile,
  VoteSession,
  WebRtcSignalItem,
} from '../types/mindmap';
import type { RealApi } from './client';
import { ApiError } from './errors';

const STORAGE_KEY = 'mindatelier_demo_v1';

interface StoredMonitor extends MonitorSessionInfo {
  monitorToken: string;
}

interface StoredShare extends MapShareItem {
  password?: string;
}

interface StoredSnapshot extends SnapshotDetail {}

interface DemoStore {
  user: UserProfile;
  site: SiteInfo;
  folders: FolderItem[];
  tags: TagItem[];
  maps: MapDetail[];
  templates: TemplateItem[];
  snapshots: Record<string, StoredSnapshot[]>;
  comments: Record<string, NodeComment[]>;
  shares: Record<string, StoredShare[]>;
  attachments: Record<string, { mapId: string; dataUrl: string; meta: NodeAttachment }>;
  monitors: StoredMonitor[];
  admin: {
    embedFrameAncestors: string;
    maxUploadMb: number;
  };
}

function uid(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function findPrimaryRootId(doc: MindMapDocument): string | null {
  if (doc.nodes['node-root']) return 'node-root';
  const nonFloatingRoot = Object.values(doc.nodes).find(
    (n) => n.parentId === null && !n.isFloating
  );
  if (nonFloatingRoot) return nonFloatingRoot.id;
  return Object.keys(doc.nodes)[0] ?? null;
}

function syncDocRootTitle(doc: MindMapDocument, title: string): void {
  doc.meta.title = title;
  const rootId = findPrimaryRootId(doc);
  if (rootId && doc.nodes[rootId]) {
    doc.nodes[rootId].text = title;
  }
}

function extractRootTitle(doc: MindMapDocument, fallback: string): string {
  const rootId = findPrimaryRootId(doc);
  if (rootId && doc.nodes[rootId]?.text) {
    const normalized = doc.nodes[rootId].text.replace(/[\r\n\s]+/g, ' ').trim();
    if (normalized) return normalized;
  }
  const metaTitle = (doc.meta?.title ?? '').trim();
  return metaTitle || fallback;
}

function extractPlainText(doc: MindMapDocument): string {
  return Object.values(doc.nodes)
    .map((n) => `${n.text} ${n.noteMarkdown ?? ''}`)
    .join('\n')
    .toLowerCase();
}

function starterDocument(
  title: string,
  template: 'blank' | 'brainstorm' | 'meeting' | 'wbs' | 'kpt' | 'swot' = 'blank'
): MindMapDocument {
  if (template === 'wbs') {
    return {
      meta: { title, themeId: 'atelier-light', layoutType: 'mindmap', canvasGrid: 'none' },
      nodes: {
        'node-root': { id: 'node-root', parentId: null, positionMode: 'auto', order: 'a0', text: title, collapsed: false, style: { bold: true, fontSize: 19 }, icons: ['🎯'] },
        'w-1': { id: 'w-1', parentId: 'node-root', side: 'right', positionMode: 'auto', order: 'a0', text: 'Phase 1: 要件定義・調査', collapsed: false, style: { bold: true } },
        'w-1a': { id: 'w-1a', parentId: 'w-1', positionMode: 'auto', order: 'a0', text: '課題ヒアリング完了', collapsed: false, style: {}, task: { checked: true } },
        'w-1b': { id: 'w-1b', parentId: 'w-1', positionMode: 'auto', order: 'a1', text: '仕様書レビュー', collapsed: false, style: {}, task: { checked: false } },
        'w-2': { id: 'w-2', parentId: 'node-root', side: 'right', positionMode: 'auto', order: 'a1', text: 'Phase 2: プロトタイプ開発', collapsed: false, style: { bold: true } },
        'w-2a': { id: 'w-2a', parentId: 'w-2', positionMode: 'auto', order: 'a0', text: 'UIモック作成', collapsed: false, style: {}, task: { checked: true } },
        'w-2b': { id: 'w-2b', parentId: 'w-2', positionMode: 'auto', order: 'a1', text: 'コアエンジン実装', collapsed: false, style: {}, task: { checked: false } },
        'w-3': { id: 'w-3', parentId: 'node-root', side: 'left', positionMode: 'auto', order: 'a0', text: 'Phase 3: テスト・公開', collapsed: false, style: { bold: true } },
        'w-3a': { id: 'w-3a', parentId: 'w-3', positionMode: 'auto', order: 'a0', text: 'リリースノート作成', collapsed: false, style: {}, task: { checked: false } },
      },
      boundaries: {
        'bnd-w2': { id: 'bnd-w2', rootNodeId: 'w-2', shape: 'rounded', color: '#2563eb', label: 'スプリント中' },
      },
    };
  }
  if (template === 'kpt') {
    return {
      meta: { title, themeId: 'atelier-light', layoutType: 'mindmap', canvasGrid: 'none' },
      nodes: {
        'node-root': { id: 'node-root', parentId: null, positionMode: 'auto', order: 'a0', text: title, collapsed: false, style: { bold: true, fontSize: 19 } },
        'k-1': { id: 'k-1', parentId: 'node-root', side: 'right', positionMode: 'auto', order: 'a0', text: 'Keep（続けること）', collapsed: false, style: { bold: true }, icons: ['✅'] },
        'k-1a': { id: 'k-1a', parentId: 'k-1', positionMode: 'auto', order: 'a0', text: '毎日の朝会15分で認識揃え', collapsed: false, style: {} },
        'k-2': { id: 'k-2', parentId: 'node-root', side: 'right', positionMode: 'auto', order: 'a1', text: 'Problem（課題）', collapsed: false, style: { bold: true }, icons: ['⚠️'] },
        'k-2a': { id: 'k-2a', parentId: 'k-2', positionMode: 'auto', order: 'a0', text: 'レビュー待ちが滞留しがち', collapsed: false, style: {} },
        'k-3': { id: 'k-3', parentId: 'node-root', side: 'left', positionMode: 'auto', order: 'a0', text: 'Try（次に試すこと）', collapsed: false, style: { bold: true }, icons: ['🚀'] },
        'k-3a': { id: 'k-3a', parentId: 'k-3', positionMode: 'auto', order: 'a0', text: 'PRサイズを小さく分割する', collapsed: false, style: {}, task: { checked: false } },
      },
    };
  }
  if (template === 'brainstorm') {
    return {
      meta: { title, themeId: 'atelier-light', layoutType: 'mindmap', canvasGrid: 'none' },
      nodes: {
        'node-root': { id: 'node-root', parentId: null, positionMode: 'auto', order: 'a0', text: title, collapsed: false, style: { bold: true, fontSize: 19 }, icons: ['💡'] },
        'b-1': { id: 'b-1', parentId: 'node-root', side: 'right', positionMode: 'auto', order: 'a0', text: 'アイデア A', collapsed: false, style: {} },
        'b-2': { id: 'b-2', parentId: 'node-root', side: 'right', positionMode: 'auto', order: 'a1', text: 'アイデア B', collapsed: false, style: {} },
        'b-3': { id: 'b-3', parentId: 'node-root', side: 'left', positionMode: 'auto', order: 'a0', text: '制約・リスク', collapsed: false, style: {} },
      },
    };
  }
  if (template === 'meeting') {
    return {
      meta: { title, themeId: 'atelier-light', layoutType: 'mindmap', canvasGrid: 'none' },
      nodes: {
        'node-root': { id: 'node-root', parentId: null, positionMode: 'auto', order: 'a0', text: title, collapsed: false, style: { bold: true, fontSize: 19 }, icons: ['📝'] },
        'm-1': { id: 'm-1', parentId: 'node-root', side: 'right', positionMode: 'auto', order: 'a0', text: 'アジェンダ', collapsed: false, style: { bold: true } },
        'm-2': { id: 'm-2', parentId: 'node-root', side: 'right', positionMode: 'auto', order: 'a1', text: '決定事項', collapsed: false, style: { bold: true } },
        'm-3': { id: 'm-3', parentId: 'node-root', side: 'left', positionMode: 'auto', order: 'a0', text: 'TODO・担当', collapsed: false, style: { bold: true } },
      },
    };
  }
  if (template === 'swot') {
    return {
      meta: { title, themeId: 'atelier-light', layoutType: 'mindmap', canvasGrid: 'none' },
      nodes: {
        'node-root': { id: 'node-root', parentId: null, positionMode: 'auto', order: 'a0', text: title, collapsed: false, style: { bold: true, fontSize: 19 } },
        's-1': { id: 's-1', parentId: 'node-root', side: 'right', positionMode: 'auto', order: 'a0', text: 'Strengths（強み）', collapsed: false, style: { bold: true } },
        's-2': { id: 's-2', parentId: 'node-root', side: 'right', positionMode: 'auto', order: 'a1', text: 'Weaknesses（弱み）', collapsed: false, style: { bold: true } },
        's-3': { id: 's-3', parentId: 'node-root', side: 'left', positionMode: 'auto', order: 'a0', text: 'Opportunities（機会）', collapsed: false, style: { bold: true } },
        's-4': { id: 's-4', parentId: 'node-root', side: 'left', positionMode: 'auto', order: 'a1', text: 'Threats（脅威）', collapsed: false, style: { bold: true } },
      },
    };
  }
  return {
    meta: { title, themeId: 'atelier-light', layoutType: 'mindmap', canvasGrid: 'none' },
    nodes: {
      'node-root': { id: 'node-root', parentId: null, positionMode: 'auto', order: 'a0', text: title, collapsed: false, style: { bold: true, fontSize: 19 } },
      'node-1': { id: 'node-1', parentId: 'node-root', side: 'right', positionMode: 'auto', order: 'a0', text: 'メイントピック', collapsed: false, style: {} },
    },
  };
}

function createInitialDemoStore(): DemoStore {
  const now = Math.floor(Date.now() / 1000);

  const welcomeDoc: MindMapDocument = {
    meta: {
      title: 'MindAtelier へようこそ',
      themeId: 'atelier-light',
      layoutType: 'mindmap',
      canvasGrid: 'none',
    },
    nodes: {
      'node-root': {
        id: 'node-root',
        parentId: null,
        positionMode: 'auto',
        order: 'a0',
        text: 'MindAtelier へようこそ',
        collapsed: false,
        style: { bold: true, fontSize: 19 },
        icons: ['✨'],
        noteMarkdown: 'ここはブラウザ内だけで動作する MindAtelier の体験デモです。変更内容はサーバーへ一切送信されず、お使いのブラウザ（localStorage）にのみ保存されます。',
      },
      'd-1': { id: 'd-1', parentId: 'node-root', side: 'right', positionMode: 'auto', order: 'a0', text: '爆速キーボード操作', collapsed: false, style: { bold: true }, icons: ['⌨️'] },
      'd-1a': { id: 'd-1a', parentId: 'd-1', positionMode: 'auto', order: 'a0', text: 'Tab キーで子トピックを作成', collapsed: false, style: {} },
      'd-1b': { id: 'd-1b', parentId: 'd-1', positionMode: 'auto', order: 'a1', text: 'Enter キーで兄弟トピックを作成', collapsed: false, style: {} },
      'd-1c': { id: 'd-1c', parentId: 'd-1', positionMode: 'auto', order: 'a2', text: '矢印キー移動 / Space で開閉', collapsed: false, style: {} },
      'd-2': { id: 'd-2', parentId: 'node-root', side: 'right', positionMode: 'auto', order: 'a1', text: '自動整列 × 手動配置', collapsed: false, style: { bold: true }, icons: ['🎨'] },
      'd-2a': { id: 'd-2a', parentId: 'd-2', positionMode: 'auto', order: 'a0', text: '「...」から自動整列OFFで自由配置', collapsed: false, style: {} },
      'd-2b': { id: 'd-2b', parentId: 'd-2', positionMode: 'auto', order: 'a1', text: '他ノードへドラッグで親子付替', collapsed: false, style: {} },
      'd-2c': { id: 'd-2c', parentId: 'd-2', positionMode: 'auto', order: 'a2', text: '関連マップ（WBSサンプル）へジャンプ', collapsed: false, style: {}, portalLink: { targetMapId: 'demo-wbs', targetMapTitle: '新規プロダクト企画 WBS' } },
      'd-3': { id: 'd-3', parentId: 'node-root', side: 'left', positionMode: 'auto', order: 'a0', text: '高機能モードを試す', collapsed: false, style: { bold: true }, icons: ['🚀'] },
      'd-3a': { id: 'd-3a', parentId: 'd-3', positionMode: 'auto', order: 'a0', text: '右上のアイコンからプレゼン再生', collapsed: false, style: {}, task: { checked: true } },
      'd-3b': { id: 'd-3b', parentId: 'd-3', positionMode: 'auto', order: 'a1', text: 'タイマー＆ライブ投票を体験', collapsed: false, style: {}, task: { checked: false } },
      'd-3c': { id: 'd-3c', parentId: 'd-3', positionMode: 'auto', order: 'a2', text: 'Ctrl/⌘ + K でコマンドパレット', collapsed: false, style: {} },
      'd-4': { id: 'd-4', parentId: 'node-root', side: 'left', positionMode: 'auto', order: 'a1', text: '自分のAIキーで思考支援', collapsed: false, style: { bold: true }, icons: ['💡'] },
      'd-4a': { id: 'd-4a', parentId: 'd-4', positionMode: 'auto', order: 'a0', text: 'Google AI Studio キーを入力して利用可', collapsed: false, style: {} },
      'd-4b': { id: 'd-4b', parentId: 'd-4', positionMode: 'auto', order: 'a1', text: 'PNG / SVG / Markdown / Zip 出力', collapsed: false, style: {} },
    },
    boundaries: {
      'bnd-demo': { id: 'bnd-demo', rootNodeId: 'd-3', shape: 'rounded', color: '#6366f1', label: 'おすすめ機能' },
    },
    connections: {
      'conn-demo': { id: 'conn-demo', fromId: 'd-1c', toId: 'd-3a', label: 'すぐプレゼン可', color: '#94a3b8', dashed: true, startMarker: 'none', endMarker: 'arrow' },
    },
  };

  const wbsDoc = starterDocument('新規プロダクト企画 WBS', 'wbs');
  const kptDoc = starterDocument('チーム振り返り KPT', 'kpt');

  const maps: MapDetail[] = [
    {
      id: 'demo-welcome',
      folderId: 'fld-starter',
      title: 'MindAtelier へようこそ',
      document: welcomeDoc,
      thumbnailSvg: generateThumbnailSvg(welcomeDoc),
      isFavorite: true,
      deletedAt: null,
      createdAt: now - 3600,
      updatedAt: now,
      tagIds: ['tag-1', 'tag-2'],
      hasActiveShares: false,
      latestSeq: 0,
      yjsState: null,
    },
    {
      id: 'demo-wbs',
      folderId: 'fld-ideas',
      title: '新規プロダクト企画 WBS',
      document: wbsDoc,
      thumbnailSvg: generateThumbnailSvg(wbsDoc),
      isFavorite: false,
      deletedAt: null,
      createdAt: now - 7200,
      updatedAt: now - 1800,
      tagIds: ['tag-3'],
      hasActiveShares: false,
      latestSeq: 0,
      yjsState: null,
    },
    {
      id: 'demo-kpt',
      folderId: 'fld-starter',
      title: 'チーム振り返り KPT',
      document: kptDoc,
      thumbnailSvg: generateThumbnailSvg(kptDoc),
      isFavorite: false,
      deletedAt: null,
      createdAt: now - 10800,
      updatedAt: now - 5400,
      tagIds: ['tag-2'],
      hasActiveShares: false,
      latestSeq: 0,
      yjsState: null,
    },
  ];

  return {
    user: {
      id: 'demo-user',
      email: 'demo@local.mindatelier',
      name: 'デモユーザー',
      role: 'admin',
      avatarColor: '#4f46e5',
      preferences: {
        appTheme: 'light',
        wheelMode: 'trackpad',
        tutorialCompleted: true,
      },
      createdAt: now,
    },
    site: {
      siteName: 'MindAtelier Demo',
      allowRegistration: false,
      sharedAiEnabled: false,
    },
    folders: [
      { id: 'fld-starter', parentId: null, name: 'スターター', sortOrder: 0, createdAt: now, updatedAt: now },
      { id: 'fld-ideas', parentId: null, name: '企画・プロジェクト', sortOrder: 1, createdAt: now, updatedAt: now },
    ],
    tags: [
      { id: 'tag-1', name: '重要', color: '#e11d48', createdAt: now },
      { id: 'tag-2', name: 'ガイド', color: '#4f46e5', createdAt: now },
      { id: 'tag-3', name: '進行中', color: '#059669', createdAt: now },
    ],
    maps,
    templates: [],
    snapshots: {
      'demo-welcome': [
        {
          id: 'snap-welcome-init',
          authorName: 'デモユーザー',
          summary: '初期サンプル状態',
          isManual: true,
          nodeCount: Object.keys(welcomeDoc.nodes).length,
          createdAt: now - 600,
          document: clone(welcomeDoc),
        },
      ],
    },
    comments: {
      'demo-welcome': [
        {
          id: 'cm-demo-1',
          mapId: 'demo-welcome',
          nodeId: 'd-3',
          authorId: 'demo-user',
          authorName: 'デモユーザー',
          authorColor: '#4f46e5',
          body: 'ここをクリックするとスレッド形式のコメント機能もローカルで体験できます！',
          resolved: false,
          createdAt: now - 300,
        },
      ],
    },
    shares: {},
    attachments: {},
    monitors: [],
    admin: {
      embedFrameAncestors: '*',
      maxUploadMb: 10,
    },
  };
}

function loadStore(): DemoStore {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as DemoStore;
    }
  } catch {
    // Re-seed if storage corrupted
  }
  const initial = createInitialDemoStore();
  saveStore(initial);
  return initial;
}

function saveStore(store: DemoStore): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage quota overflow
  }
}

export function resetDemoData(): void {
  localStorage.removeItem(STORAGE_KEY);
  saveStore(createInitialDemoStore());
}

export function getDefaultDemoMapId(): string | null {
  const st = loadStore();
  const active = st.maps.filter((m) => m.deletedAt === null);
  const welcome = active.find((m) => m.id === 'demo-welcome');
  if (welcome) return welcome.id;
  return active[0]?.id ?? null;
}

export const demoApi: RealApi = {
  async getMe() {
    const st = loadStore();
    return {
      installed: true,
      user: st.user,
      csrfToken: 'demo-csrf',
      site: st.site,
    };
  },

  async getSetupStatus() {
    const st = loadStore();
    return {
      installed: true,
      checks: [{ key: 'local_storage', label: 'ブラウザローカルデモストレージ', ok: true, required: true }],
      siteName: st.site.siteName,
    };
  },

  async completeSetup() {
    const st = loadStore();
    return { user: st.user, csrfToken: 'demo-csrf', welcomeMapId: st.maps[0]?.id ?? 'demo-welcome', site: st.site };
  },

  async login() {
    const st = loadStore();
    return { user: st.user, csrfToken: 'demo-csrf', site: st.site };
  },

  async register() {
    const st = loadStore();
    return { user: st.user, csrfToken: 'demo-csrf', site: st.site };
  },

  async logout() {
    // No-op in demo mode
  },

  async updatePreferences(prefs: Partial<UserPreferences>) {
    const st = loadStore();
    st.user.preferences = { ...st.user.preferences, ...prefs };
    saveStore(st);
    return { preferences: st.user.preferences };
  },

  async listFolders() {
    return { folders: loadStore().folders };
  },

  async createFolder(name: string, parentId: string | null = null) {
    const st = loadStore();
    const now = Math.floor(Date.now() / 1000);
    const folder: FolderItem = {
      id: uid('fld'),
      parentId,
      name,
      sortOrder: st.folders.length,
      createdAt: now,
      updatedAt: now,
    };
    st.folders.push(folder);
    saveStore(st);
    return { folder };
  },

  async updateFolder(id: string, payload: { name?: string; parentId?: string | null }) {
    const st = loadStore();
    const target = st.folders.find((f) => f.id === id);
    if (!target) throw new ApiError('フォルダが見つかりません。', 404);
    if (payload.name !== undefined) target.name = payload.name;
    if (payload.parentId !== undefined) target.parentId = payload.parentId;
    target.updatedAt = Math.floor(Date.now() / 1000);
    saveStore(st);
    return { folder: target };
  },

  async deleteFolder(id: string) {
    const st = loadStore();
    st.folders = st.folders.filter((f) => f.id !== id);
    st.maps.forEach((m) => {
      if (m.folderId === id) m.folderId = null;
    });
    saveStore(st);
  },

  async listTags() {
    return { tags: loadStore().tags };
  },

  async createTag(name: string, color: string) {
    const st = loadStore();
    const tag: TagItem = { id: uid('tag'), name, color, createdAt: Math.floor(Date.now() / 1000) };
    st.tags.push(tag);
    saveStore(st);
    return { tag };
  },

  async deleteTag(id: string) {
    const st = loadStore();
    st.tags = st.tags.filter((t) => t.id !== id);
    st.maps.forEach((m) => {
      m.tagIds = m.tagIds.filter((tid) => tid !== id);
    });
    saveStore(st);
  },

  async listMaps(params = {}) {
    const st = loadStore();
    const q = (params.q ?? '').trim().toLowerCase();
    let list = st.maps.filter((m) => {
      if (params.view === 'trash') return m.deletedAt !== null;
      if (m.deletedAt !== null) return false;
      if (params.view === 'favorites') return m.isFavorite;
      if (params.view === 'shared') return (st.shares[m.id] ?? []).some((s) => s.isActive);
      return true;
    });

    if (params.folderId) {
      list = list.filter((m) => (params.folderId === 'unfiled' ? !m.folderId : m.folderId === params.folderId));
    }
    if (params.tagId) {
      list = list.filter((m) => m.tagIds.includes(params.tagId!));
    }
    if (q) {
      list = list.filter(
        (m) => m.title.toLowerCase().includes(q) || extractPlainText(m.document).includes(q)
      );
    }

    list = [...list].sort((a, b) => b.updatedAt - a.updatedAt);
    if (params.view === 'recent') list = list.slice(0, 12);

    const summaries: MapSummary[] = list.map((m) => ({
      id: m.id,
      folderId: m.folderId,
      title: m.title,
      thumbnailSvg: m.thumbnailSvg,
      isFavorite: m.isFavorite,
      deletedAt: m.deletedAt,
      createdAt: m.createdAt,
      updatedAt: m.updatedAt,
      tagIds: m.tagIds,
      hasActiveShares: (st.shares[m.id] ?? []).some((s) => s.isActive),
    }));
    return { maps: summaries };
  },

  async createMap(payload) {
    const st = loadStore();
    const now = Math.floor(Date.now() / 1000);
    const title = (payload.title ?? '新しいプロジェクト').trim() || '新しいプロジェクト';
    const doc = payload.document ? clone(payload.document) : starterDocument(title, payload.template ?? 'blank');
    syncDocRootTitle(doc, title);
    const id = uid('map');
    const detail: MapDetail = {
      id,
      folderId: payload.folderId ?? null,
      title,
      document: doc,
      thumbnailSvg: generateThumbnailSvg(doc),
      isFavorite: false,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
      tagIds: payload.tagIds ?? [],
      hasActiveShares: false,
      latestSeq: 0,
      yjsState: null,
    };
    st.maps.unshift(detail);
    st.snapshots[id] = [
      {
        id: uid('snap'),
        authorName: st.user.name,
        summary: 'プロジェクト作成',
        isManual: true,
        nodeCount: Object.keys(doc.nodes).length,
        createdAt: now,
        document: clone(doc),
      },
    ];
    saveStore(st);
    return { map: clone(detail) };
  },

  async getMap(id: string) {
    const st = loadStore();
    const found = st.maps.find((m) => m.id === id && m.deletedAt === null);
    if (!found) throw new ApiError('プロジェクトが見つかりません。', 404);
    return { map: clone(found) };
  },

  async updateMap(id: string, payload) {
    const st = loadStore();
    const found = st.maps.find((m) => m.id === id && m.deletedAt === null);
    if (!found) throw new ApiError('プロジェクトが見つかりません。', 404);
    const now = Math.floor(Date.now() / 1000);

    if (payload.title !== undefined) {
      found.title = payload.title.trim() || found.title;
    }
    if (payload.folderId !== undefined) found.folderId = payload.folderId;
    if (payload.isFavorite !== undefined) found.isFavorite = payload.isFavorite;
    if (payload.tagIds !== undefined) found.tagIds = payload.tagIds;
    if (payload.thumbnailSvg !== undefined) found.thumbnailSvg = payload.thumbnailSvg;
    if (payload.document !== undefined) {
      found.document = clone(payload.document);
      if (payload.title === undefined) {
        found.title = extractRootTitle(found.document, found.title);
      }
      syncDocRootTitle(found.document, found.title);
      const list = st.snapshots[id] ?? [];
      const last = list[0];
      const count = Object.keys(found.document.nodes).length;
      if (!last || now - last.createdAt >= 60 || Math.abs(count - last.nodeCount) >= 3) {
        list.unshift({
          id: uid('snap'),
          authorName: st.user.name,
          summary: '自動保存',
          isManual: false,
          nodeCount: count,
          createdAt: now,
          document: clone(found.document),
        });
        st.snapshots[id] = list.slice(0, 40);
      }
    } else if (payload.title !== undefined) {
      syncDocRootTitle(found.document, found.title);
      found.thumbnailSvg = generateThumbnailSvg(found.document);
    }
    found.updatedAt = now;
    saveStore(st);
    return {
      map: {
        id: found.id,
        folderId: found.folderId,
        title: found.title,
        thumbnailSvg: found.thumbnailSvg,
        isFavorite: found.isFavorite,
        deletedAt: found.deletedAt,
        createdAt: found.createdAt,
        updatedAt: found.updatedAt,
        tagIds: found.tagIds,
      },
    };
  },

  async duplicateMap(id: string) {
    const st = loadStore();
    const src = st.maps.find((m) => m.id === id);
    if (!src) throw new ApiError('プロジェクトが見つかりません。', 404);
    const clonedDoc = clone(src.document);
    const newTitle = `${src.title} (コピー)`;
    syncDocRootTitle(clonedDoc, newTitle);
    const res = await demoApi.createMap({
      title: newTitle,
      folderId: src.folderId,
      document: clonedDoc,
      tagIds: src.tagIds,
    });
    return { map: res.map };
  },

  async deleteMap(id: string, permanent = false) {
    const st = loadStore();
    if (permanent) {
      st.maps = st.maps.filter((m) => m.id !== id);
      delete st.snapshots[id];
      delete st.comments[id];
      delete st.shares[id];
    } else {
      const m = st.maps.find((x) => x.id === id);
      if (m) m.deletedAt = Math.floor(Date.now() / 1000);
    }
    saveStore(st);
  },

  async restoreMap(id: string) {
    const st = loadStore();
    const m = st.maps.find((x) => x.id === id);
    if (m) m.deletedAt = null;
    saveStore(st);
  },

  async getBacklinks(id: string) {
    const st = loadStore();
    const backlinks: BacklinkItem[] = [];
    for (const m of st.maps) {
      if (m.id === id || m.deletedAt !== null) continue;
      for (const n of Object.values(m.document.nodes)) {
        if (n.portalLink?.targetMapId === id) {
          backlinks.push({ sourceMapId: m.id, sourceNodeId: n.id, title: m.title, updatedAt: m.updatedAt });
          break;
        }
      }
    }
    return { backlinks };
  },

  async syncMap(): Promise<SyncResponse> {
    return { latestSeq: 0, updates: [], peers: [], hostCamera: null, voteSession: null };
  },

  async signalMap(): Promise<{ signals: WebRtcSignalItem[] }> {
    return { signals: [] };
  },

  async listShares(mapId: string) {
    return { shares: loadStore().shares[mapId] ?? [] };
  },

  async createShare(
    mapId: string,
    payload: {
      mode?: ShareMode;
      permission?: SharePermission;
      observerMode?: ObserverMode;
      password?: string;
      expiresInHours?: number | null;
      allowCopy?: boolean;
    }
  ) {
    const st = loadStore();
    const now = Math.floor(Date.now() / 1000);
    const share: StoredShare = {
      id: uid('sh'),
      mapId,
      token: `${uid('')}${uid('')}`.replace(/-/g, ''),
      mode: payload.mode ?? 'share',
      permission: payload.mode === 'observer' || payload.mode === 'embed' ? 'observer' : payload.permission ?? 'viewer',
      observerMode: payload.observerMode ?? 'guided',
      hasPassword: Boolean(payload.password?.trim()),
      password: payload.password?.trim() || undefined,
      expiresAt: payload.expiresInHours ? now + payload.expiresInHours * 3600 : null,
      allowCopy: payload.mode === 'observer' ? false : payload.allowCopy ?? true,
      isActive: true,
      createdAt: now,
    };
    if (!st.shares[mapId]) st.shares[mapId] = [];
    st.shares[mapId].unshift(share);
    saveStore(st);
    return { share };
  },

  async updateShare(mapId: string, shareId: string, payload) {
    const st = loadStore();
    const list = st.shares[mapId] ?? [];
    const sh = list.find((s) => s.id === shareId);
    if (!sh) throw new ApiError('共有リンクが見つかりません。', 404);
    if (payload.isActive !== undefined) sh.isActive = payload.isActive;
    if (payload.permission !== undefined) sh.permission = payload.permission;
    if (payload.observerMode !== undefined) sh.observerMode = payload.observerMode;
    if (payload.allowCopy !== undefined) sh.allowCopy = payload.allowCopy;
    if (payload.regenerateToken) sh.token = `${uid('')}${uid('')}`.replace(/-/g, '');
    saveStore(st);
    return { share: sh };
  },

  async deleteShare(mapId: string, shareId: string) {
    const st = loadStore();
    st.shares[mapId] = (st.shares[mapId] ?? []).filter((s) => s.id !== shareId);
    saveStore(st);
  },

  async getPublicMap(token: string, password?: string): Promise<PublicMapResponse> {
    const st = loadStore();
    for (const [mapId, list] of Object.entries(st.shares)) {
      const sh = list.find((s) => s.token === token && s.isActive);
      if (sh) {
        if (sh.hasPassword && sh.password !== password) {
          throw new ApiError('パスワードが必要です。', 401, true);
        }
        const m = st.maps.find((x) => x.id === mapId && x.deletedAt === null);
        if (!m) break;
        return {
          map: {
            id: m.id,
            title: m.title,
            document: clone(m.document),
            yjsState: null,
            latestSeq: 0,
            updatedAt: m.updatedAt,
          },
          share: {
            id: sh.id,
            mode: sh.mode,
            permission: sh.permission,
            observerMode: sh.observerMode,
            allowCopy: sh.allowCopy,
            expiresAt: sh.expiresAt,
          },
          hostCamera: null,
        };
      }
    }
    throw new ApiError('共有リンクが見つかりません（デモでは同じブラウザで作成したリンクのみ開けます）。', 404);
  },

  async unlockPublicMap(token: string, password: string) {
    return demoApi.getPublicMap(token, password);
  },

  async syncPublicMap(): Promise<SyncResponse> {
    return { latestSeq: 0, updates: [], peers: [], hostCamera: null, voteSession: null };
  },

  async signalPublicMap(): Promise<{ signals: WebRtcSignalItem[] }> {
    return { signals: [] };
  },

  async votePublicMap(): Promise<{ voteSession: VoteSession }> {
    throw new ApiError('デモモードではブラウザ内セッションでのみ投票できます。', 400);
  },

  publicAttachmentUrl(_token: string, attId: string) {
    return loadStore().attachments[attId]?.dataUrl ?? '';
  },

  async listComments(mapId: string) {
    return { comments: loadStore().comments[mapId] ?? [] };
  },

  async createComment(mapId: string, payload) {
    const st = loadStore();
    const comment: NodeComment = {
      id: uid('cm'),
      mapId,
      nodeId: payload.nodeId,
      authorId: st.user.id,
      authorName: payload.authorName || st.user.name,
      authorColor: payload.authorColor || st.user.avatarColor,
      body: payload.body,
      resolved: false,
      createdAt: Math.floor(Date.now() / 1000),
    };
    if (!st.comments[mapId]) st.comments[mapId] = [];
    st.comments[mapId].push(comment);
    saveStore(st);
    return { comment };
  },

  async updateComment(mapId: string, commentId: string, payload) {
    const st = loadStore();
    const c = (st.comments[mapId] ?? []).find((x) => x.id === commentId);
    if (!c) throw new ApiError('コメントが見つかりません。', 404);
    if (payload.resolved !== undefined) c.resolved = payload.resolved;
    if (payload.body !== undefined) c.body = payload.body;
    saveStore(st);
    return { comment: c };
  },

  async deleteComment(mapId: string, commentId: string) {
    const st = loadStore();
    st.comments[mapId] = (st.comments[mapId] ?? []).filter((x) => x.id !== commentId);
    saveStore(st);
  },

  async registerMonitor() {
    const st = loadStore();
    const num = String(Math.floor(100000 + Math.random() * 900000));
    const code = `${num.slice(0, 3)}-${num.slice(3, 6)}`;
    const now = Math.floor(Date.now() / 1000);
    const mon: StoredMonitor = {
      id: uid('mon'),
      code,
      monitorToken: uid('mtok'),
      mapId: null,
      status: 'waiting',
      projectionMode: 'follow',
      spotlightNodeId: null,
      cleanView: true,
      frozen: false,
      blackout: false,
      allowMapSwitch: false,
      camera: null,
      pairedAt: null,
      lastHeartbeat: now,
    };
    st.monitors = [mon, ...st.monitors.slice(0, 5)];
    saveStore(st);
    return { sessionId: mon.id, code: mon.code, monitorToken: mon.monitorToken };
  },

  async streamMonitor(sessionId: string) {
    const st = loadStore();
    const mon = st.monitors.find((m) => m.id === sessionId);
    if (!mon || mon.status === 'closed') {
      return { status: 'closed' as const, code: mon?.code ?? '', map: null };
    }
    mon.lastHeartbeat = Math.floor(Date.now() / 1000);
    saveStore(st);
    if (mon.status !== 'paired' || !mon.mapId) {
      return { status: 'waiting' as const, code: mon.code, map: null };
    }
    const map = st.maps.find((m) => m.id === mon.mapId);
    return {
      status: 'paired' as const,
      code: mon.code,
      projectionMode: mon.projectionMode,
      spotlightNodeId: mon.spotlightNodeId,
      cleanView: mon.cleanView,
      frozen: mon.frozen,
      blackout: mon.blackout,
      allowMapSwitch: mon.allowMapSwitch,
      camera: mon.camera,
      latestSeq: 0,
      updates: [],
      map: map
        ? { id: map.id, title: map.title, document: clone(map.document), updatedAt: map.updatedAt }
        : null,
    };
  },

  monitorAttachmentUrl(_sessionId: string, _monitorToken: string, attId: string) {
    return loadStore().attachments[attId]?.dataUrl ?? '';
  },

  async pairMonitor(payload: {
    code: string;
    mapId: string;
    projectionMode?: ProjectionMode;
    spotlightNodeId?: string | null;
    cleanView?: boolean;
    allowMapSwitch?: boolean;
  }) {
    const st = loadStore();
    const digits = payload.code.replace(/\D+/g, '');
    const formatted = digits.length === 6 ? `${digits.slice(0, 3)}-${digits.slice(3, 6)}` : payload.code;
    const mon = st.monitors.find((m) => m.code === formatted && m.status !== 'closed');
    if (!mon) {
      throw new ApiError('モニターコードが見つかりません（同一ブラウザの別タブで /monitor を開いてお試しください）。', 404);
    }
    mon.status = 'paired';
    mon.mapId = payload.mapId;
    mon.projectionMode = payload.projectionMode ?? 'follow';
    mon.spotlightNodeId = payload.spotlightNodeId ?? null;
    mon.cleanView = payload.cleanView ?? true;
    mon.allowMapSwitch = payload.allowMapSwitch ?? false;
    mon.pairedAt = Math.floor(Date.now() / 1000);
    saveStore(st);
    return { monitor: mon };
  },

  async listActiveMonitors(mapId?: string) {
    const st = loadStore();
    const monitors = st.monitors.filter(
      (m) => m.status === 'paired' && (!mapId || m.mapId === mapId)
    );
    return { monitors };
  },

  async controlMonitor(sessionId: string, payload) {
    const st = loadStore();
    const mon = st.monitors.find((m) => m.id === sessionId);
    if (!mon) throw new ApiError('モニターが見つかりません。', 404);
    if (payload.projectionMode !== undefined) mon.projectionMode = payload.projectionMode;
    if (payload.spotlightNodeId !== undefined) mon.spotlightNodeId = payload.spotlightNodeId;
    if (payload.cleanView !== undefined) mon.cleanView = payload.cleanView;
    if (payload.frozen !== undefined) mon.frozen = payload.frozen;
    if (payload.blackout !== undefined) mon.blackout = payload.blackout;
    if (payload.allowMapSwitch !== undefined) mon.allowMapSwitch = payload.allowMapSwitch;
    if (payload.camera !== undefined) mon.camera = payload.camera;
    saveStore(st);
    return { monitor: mon };
  },

  async disconnectMonitor(sessionId: string) {
    const st = loadStore();
    const mon = st.monitors.find((m) => m.id === sessionId);
    if (mon) mon.status = 'closed';
    saveStore(st);
  },

  async uploadAttachment(mapId: string, _nodeId: string, file: File) {
    if (file.size > 2 * 1024 * 1024) {
      throw new ApiError('デモモードの添付サイズ上限は2MBです。', 422);
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('ファイルの読み込みに失敗しました。'));
      reader.readAsDataURL(file);
    });
    const st = loadStore();
    const attId = uid('att');
    const att: NodeAttachment = {
      id: attId,
      name: file.name,
      mime: file.type || 'application/octet-stream',
      size: file.size,
      isImage: file.type.startsWith('image/'),
    };
    st.attachments[attId] = { mapId, dataUrl, meta: att };
    saveStore(st);
    return { attachment: att };
  },

  attachmentUrl(_mapId: string, attId: string) {
    return loadStore().attachments[attId]?.dataUrl ?? '';
  },

  async deleteAttachment(_mapId: string, attId: string) {
    const st = loadStore();
    delete st.attachments[attId];
    saveStore(st);
  },

  async listTemplates() {
    return { templates: loadStore().templates };
  },

  async createTemplate(payload) {
    const st = loadStore();
    const tpl: TemplateItem = {
      id: uid('tpl'),
      ownerId: st.user.id,
      scope: payload.scope ?? 'personal',
      category: payload.category ?? 'カスタム',
      title: payload.title,
      description: payload.description ?? '',
      document: clone(payload.document),
      thumbnailSvg: payload.thumbnailSvg ?? null,
      createdAt: Math.floor(Date.now() / 1000),
    };
    st.templates.unshift(tpl);
    saveStore(st);
    return { template: tpl };
  },

  async deleteTemplate(id: string) {
    const st = loadStore();
    st.templates = st.templates.filter((t) => t.id !== id);
    saveStore(st);
  },

  async listHistory(mapId: string): Promise<{ snapshots: SnapshotSummary[] }> {
    const st = loadStore();
    const list = st.snapshots[mapId] ?? [];
    return {
      snapshots: list.map(({ document: _d, ...rest }) => rest),
    };
  },

  async getSnapshot(mapId: string, snapId: string) {
    const st = loadStore();
    const snap = (st.snapshots[mapId] ?? []).find((s) => s.id === snapId);
    if (!snap) throw new ApiError('スナップショットが見つかりません。', 404);
    return { snapshot: clone(snap) };
  },

  async createCheckpoint(mapId: string, summary = '手動チェックポイント') {
    const st = loadStore();
    const m = st.maps.find((x) => x.id === mapId);
    if (!m) throw new ApiError('プロジェクトが見つかりません。', 404);
    const now = Math.floor(Date.now() / 1000);
    const snap: StoredSnapshot = {
      id: uid('snap'),
      authorName: st.user.name,
      summary: summary || '手動チェックポイント',
      isManual: true,
      nodeCount: Object.keys(m.document.nodes).length,
      createdAt: now,
      document: clone(m.document),
    };
    if (!st.snapshots[mapId]) st.snapshots[mapId] = [];
    st.snapshots[mapId].unshift(snap);
    saveStore(st);
    const { document: _d, ...rest } = snap;
    return { snapshot: rest };
  },

  async restoreSnapshot(mapId: string, snapId: string) {
    const st = loadStore();
    const m = st.maps.find((x) => x.id === mapId);
    const list = st.snapshots[mapId] ?? [];
    const target = list.find((s) => s.id === snapId);
    if (!m || !target) throw new ApiError('スナップショットが見つかりません。', 404);

    const now = Math.floor(Date.now() / 1000);
    list.unshift({
      id: uid('snap'),
      authorName: st.user.name,
      summary: '復元前の自動バックアップ',
      isManual: true,
      nodeCount: Object.keys(m.document.nodes).length,
      createdAt: now,
      document: clone(m.document),
    });

    m.document = clone(target.document);
    m.title = m.document.meta.title;
    m.thumbnailSvg = generateThumbnailSvg(m.document);
    m.updatedAt = now;
    saveStore(st);
    return { ok: true, document: clone(m.document) };
  },

  async cloneSnapshot(mapId: string, snapId: string) {
    const st = loadStore();
    const snap = (st.snapshots[mapId] ?? []).find((s) => s.id === snapId);
    if (!snap) throw new ApiError('スナップショットが見つかりません。', 404);
    const res = await demoApi.createMap({
      title: `${snap.document.meta.title} (履歴コピー)`,
      document: snap.document,
    });
    return { map: { id: res.map.id, title: res.map.title } };
  },

  async getAiStatus(): Promise<AiStatusInfo> {
    return {
      sharedAiEnabled: false,
      defaultModel: 'gemini-2.5-flash',
      dailyLimit: 0,
      usedToday: 0,
      remainingToday: 0,
    };
  },

  async aiProxy() {
    throw new ApiError('デモモードではブラウザローカルの Google AI Studio APIキーをご利用ください。', 400);
  },

  async getAdminSettings(): Promise<AdminSettingsResponse> {
    const st = loadStore();
    return {
      settings: {
        siteName: st.site.siteName,
        allowRegistration: false,
        embedFrameAncestors: st.admin.embedFrameAncestors,
        maxUploadMb: st.admin.maxUploadMb,
        sharedAiConfigured: false,
        sharedAiDailyLimit: 50,
        sharedAiModel: 'gemini-2.5-flash',
      },
      stats: {
        users: 1,
        maps: st.maps.filter((m) => m.deletedAt === null).length,
        snapshots: Object.values(st.snapshots).reduce((a, b) => a + b.length, 0),
        attachments: Object.keys(st.attachments).length,
        shares: Object.values(st.shares).reduce((a, b) => a + b.length, 0),
        dbBytes: new Blob([localStorage.getItem(STORAGE_KEY) ?? '']).size,
        uploadsBytes: 0,
      },
      checks: [
        { key: 'demo_local', label: 'ブラウザローカル完結デモモード (サーバー通信なし)', ok: true, required: true },
      ],
      zipSupported: false,
    };
  },

  async updateAdminSettings(payload) {
    const st = loadStore();
    if (payload.siteName) st.site.siteName = payload.siteName;
    if (payload.embedFrameAncestors) st.admin.embedFrameAncestors = payload.embedFrameAncestors;
    if (payload.maxUploadMb) st.admin.maxUploadMb = payload.maxUploadMb;
    saveStore(st);
    return demoApi.getAdminSettings();
  },

  adminBackupUrl() {
    return '#';
  },

  async restoreAdminBackup() {
    throw new ApiError('デモモードではバックアップ復元は無効です（セルフホストPHP版で利用可能）。', 400);
  },
};
