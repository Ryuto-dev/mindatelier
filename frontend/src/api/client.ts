import type {
  AdminSettingsResponse,
  AiStatusInfo,
  BacklinkItem,
  EnvCheck,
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
import { demoApi, getDefaultDemoMapId, resetDemoData } from './demoApi';
import { ApiError } from './errors';

export { ApiError, getDefaultDemoMapId, resetDemoData };

export function isDemoMode(): boolean {
  return import.meta.env.VITE_DEMO_MODE === 'true';
}

declare global {
  interface Window {
    __MINDATELIER_BASE__?: string;
  }
}

let csrfToken = '';

export function setCsrfToken(token: string): void {
  if (token) {
    csrfToken = token;
  }
}

export function appBasePath(): string {
  const base = typeof window !== 'undefined' ? window.__MINDATELIER_BASE__ ?? '' : '';
  return base.replace(/\/$/, '');
}

export function apiBase(): string {
  return `${appBasePath()}/api`;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method ?? 'GET').toUpperCase();
  const headers = new Headers(init.headers);
  const isFormData = typeof FormData !== 'undefined' && init.body instanceof FormData;
  if (!headers.has('Content-Type') && init.body !== undefined && !isFormData) {
    headers.set('Content-Type', 'application/json');
  }
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && csrfToken) {
    headers.set('X-CSRF-Token', csrfToken);
  }

  const res = await fetch(`${apiBase()}${path}`, {
    ...init,
    method,
    headers,
    credentials: 'same-origin',
  });

  const text = await res.text();
  let data: Record<string, unknown> = {};
  if (text) {
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw new ApiError('サーバー応答の解析に失敗しました。', res.status);
    }
  }

  if (!res.ok) {
    throw new ApiError(
      (data.error as string) || `Request failed (${res.status})`,
      res.status,
      Boolean(data.passwordRequired)
    );
  }

  return data as T;
}

const realApi = {
  async getMe(): Promise<{
    installed: boolean;
    user: UserProfile | null;
    csrfToken: string;
    site: SiteInfo;
  }> {
    const res = await request<{
      installed: boolean;
      user: UserProfile | null;
      csrfToken: string;
      site: SiteInfo;
    }>('/auth/me');
    setCsrfToken(res.csrfToken);
    return res;
  },

  async getSetupStatus(): Promise<{
    installed: boolean;
    checks: EnvCheck[];
    siteName: string;
  }> {
    return request('/setup/status');
  },

  async completeSetup(payload: {
    siteName: string;
    name: string;
    email: string;
    password: string;
    allowRegistration: boolean;
  }): Promise<{
    user: UserProfile;
    csrfToken: string;
    welcomeMapId: string;
    site: SiteInfo;
  }> {
    const res = await request<{
      user: UserProfile;
      csrfToken: string;
      welcomeMapId: string;
      site: SiteInfo;
    }>('/setup/complete', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setCsrfToken(res.csrfToken);
    return res;
  },

  async login(email: string, password: string): Promise<{
    user: UserProfile;
    csrfToken: string;
    site: SiteInfo;
  }> {
    const res = await request<{
      user: UserProfile;
      csrfToken: string;
      site: SiteInfo;
    }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setCsrfToken(res.csrfToken);
    return res;
  },

  async register(name: string, email: string, password: string): Promise<{
    user: UserProfile;
    csrfToken: string;
    site: SiteInfo;
  }> {
    const res = await request<{
      user: UserProfile;
      csrfToken: string;
      site: SiteInfo;
    }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password }),
    });
    setCsrfToken(res.csrfToken);
    return res;
  },

  async logout(): Promise<void> {
    const res = await request<{ ok: boolean; csrfToken: string }>('/auth/logout', {
      method: 'POST',
    });
    setCsrfToken(res.csrfToken);
  },

  async updatePreferences(prefs: Partial<UserPreferences>): Promise<{ preferences: UserPreferences }> {
    return request('/auth/preferences', {
      method: 'PATCH',
      body: JSON.stringify(prefs),
    });
  },

  async listFolders(): Promise<{ folders: FolderItem[] }> {
    return request('/folders');
  },

  async createFolder(name: string, parentId: string | null = null): Promise<{ folder: FolderItem }> {
    return request('/folders', {
      method: 'POST',
      body: JSON.stringify({ name, parentId }),
    });
  },

  async updateFolder(id: string, payload: { name?: string; parentId?: string | null }): Promise<{ folder: FolderItem }> {
    return request(`/folders/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async deleteFolder(id: string): Promise<void> {
    await request(`/folders/${id}`, { method: 'DELETE' });
  },

  async listTags(): Promise<{ tags: TagItem[] }> {
    return request('/tags');
  },

  async createTag(name: string, color: string): Promise<{ tag: TagItem }> {
    return request('/tags', {
      method: 'POST',
      body: JSON.stringify({ name, color }),
    });
  },

  async deleteTag(id: string): Promise<void> {
    await request(`/tags/${id}`, { method: 'DELETE' });
  },

  async listMaps(params: {
    view?: 'all' | 'recent' | 'favorites' | 'shared' | 'trash';
    folderId?: string;
    tagId?: string;
    q?: string;
  } = {}): Promise<{ maps: MapSummary[] }> {
    const search = new URLSearchParams();
    if (params.view) search.set('view', params.view);
    if (params.folderId) search.set('folderId', params.folderId);
    if (params.tagId) search.set('tagId', params.tagId);
    if (params.q) search.set('q', params.q);
    const qs = search.toString();
    return request(`/maps${qs ? `?${qs}` : ''}`);
  },

  async createMap(payload: {
    title?: string;
    folderId?: string | null;
    template?: 'blank' | 'brainstorm' | 'meeting' | 'wbs' | 'kpt' | 'swot';
    document?: MindMapDocument;
    tagIds?: string[];
  }): Promise<{ map: MapDetail }> {
    return request('/maps', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async getMap(id: string): Promise<{ map: MapDetail }> {
    return request(`/maps/${id}`);
  },

  async updateMap(
    id: string,
    payload: {
      title?: string;
      folderId?: string | null;
      isFavorite?: boolean;
      tagIds?: string[];
      document?: MindMapDocument;
      thumbnailSvg?: string;
    }
  ): Promise<{ map: MapSummary }> {
    return request(`/maps/${id}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async duplicateMap(id: string): Promise<{ map: MapSummary }> {
    return request(`/maps/${id}/duplicate`, { method: 'POST' });
  },

  async deleteMap(id: string, permanent = false): Promise<void> {
    await request(`/maps/${id}${permanent ? '?permanent=1' : ''}`, { method: 'DELETE' });
  },

  async restoreMap(id: string): Promise<void> {
    await request(`/maps/${id}/restore`, { method: 'POST' });
  },

  async getBacklinks(id: string): Promise<{ backlinks: BacklinkItem[] }> {
    return request(`/maps/${id}/backlinks`);
  },

  // Real-time Yjs Sync & WebRTC Signaling
  async syncMap(
    mapId: string,
    payload: {
      sinceSeq: number;
      clientId: string;
      userName: string;
      avatarColor: string;
      updates?: string[];
      fullDocument?: MindMapDocument;
      yjsState?: string;
      thumbnailSvg?: string;
      presence?: {
        cursorX: number | null;
        cursorY: number | null;
        selectedNodeId: string | null;
        camera?: { x: number; y: number; zoom: number };
      };
    }
  ): Promise<SyncResponse> {
    return request(`/maps/${mapId}/sync`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async signalMap(
    mapId: string,
    payload: {
      clientId: string;
      toClientId?: string;
      type?: 'offer' | 'answer' | 'ice';
      payload?: unknown;
    }
  ): Promise<{ signals: WebRtcSignalItem[] }> {
    return request(`/maps/${mapId}/signal`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Shares CRUD
  async listShares(mapId: string): Promise<{ shares: MapShareItem[] }> {
    return request(`/maps/${mapId}/shares`);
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
  ): Promise<{ share: MapShareItem }> {
    return request(`/maps/${mapId}/shares`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateShare(
    mapId: string,
    shareId: string,
    payload: {
      permission?: SharePermission;
      observerMode?: ObserverMode;
      password?: string | null;
      expiresInHours?: number | null;
      allowCopy?: boolean;
      isActive?: boolean;
      regenerateToken?: boolean;
    }
  ): Promise<{ share: MapShareItem }> {
    return request(`/maps/${mapId}/shares/${shareId}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async deleteShare(mapId: string, shareId: string): Promise<void> {
    await request(`/maps/${mapId}/shares/${shareId}`, { method: 'DELETE' });
  },

  // Public Share / Observer / Embed endpoints
  async getPublicMap(token: string, password?: string): Promise<PublicMapResponse> {
    const headers: Record<string, string> = {};
    if (password) headers['X-Share-Password'] = password;
    return request(`/public/${token}`, { headers });
  },

  async unlockPublicMap(token: string, password: string): Promise<PublicMapResponse> {
    return request(`/public/${token}/unlock`, {
      method: 'POST',
      body: JSON.stringify({ password }),
    });
  },

  async syncPublicMap(
    token: string,
    payload: {
      sinceSeq: number;
      clientId: string;
      userName: string;
      avatarColor: string;
      updates?: string[];
      fullDocument?: MindMapDocument;
      yjsState?: string;
      thumbnailSvg?: string;
      presence?: {
        cursorX: number | null;
        cursorY: number | null;
        selectedNodeId: string | null;
        camera?: { x: number; y: number; zoom: number };
      };
    }
  ): Promise<SyncResponse> {
    return request(`/public/${token}/sync`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async signalPublicMap(
    token: string,
    payload: {
      clientId: string;
      toClientId?: string;
      type?: 'offer' | 'answer' | 'ice';
      payload?: unknown;
    }
  ): Promise<{ signals: WebRtcSignalItem[] }> {
    return request(`/public/${token}/signal`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async votePublicMap(
    token: string,
    payload: { nodeId: string; voterKey: string; delta: 1 | -1 }
  ): Promise<{ voteSession: VoteSession }> {
    return request(`/public/${token}/vote`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  publicAttachmentUrl(token: string, attId: string): string {
    return `${apiBase()}/public/${token}/attachments/${attId}`;
  },

  // Comments CRUD
  async listComments(mapId: string, shareToken?: string | null): Promise<{ comments: NodeComment[] }> {
    const path = shareToken ? `/public/${shareToken}/comments` : `/maps/${mapId}/comments`;
    return request(path);
  },

  async createComment(
    mapId: string,
    payload: { nodeId: string; body: string; authorName?: string; authorColor?: string },
    shareToken?: string | null
  ): Promise<{ comment: NodeComment }> {
    const path = shareToken ? `/public/${shareToken}/comments` : `/maps/${mapId}/comments`;
    return request(path, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateComment(
    mapId: string,
    commentId: string,
    payload: { resolved?: boolean; body?: string },
    shareToken?: string | null
  ): Promise<{ comment: NodeComment }> {
    const path = shareToken
      ? `/public/${shareToken}/comments/${commentId}`
      : `/maps/${mapId}/comments/${commentId}`;
    return request(path, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async deleteComment(
    mapId: string,
    commentId: string,
    shareToken?: string | null
  ): Promise<void> {
    const path = shareToken
      ? `/public/${shareToken}/comments/${commentId}`
      : `/maps/${mapId}/comments/${commentId}`;
    await request(path, { method: 'DELETE' });
  },

  // Monitor mode endpoints
  async registerMonitor(): Promise<{ sessionId: string; code: string; monitorToken: string }> {
    return request('/monitor/register', { method: 'POST' });
  },

  async streamMonitor(
    sessionId: string,
    monitorToken: string,
    sinceSeq = 0
  ): Promise<{
    status: 'waiting' | 'paired' | 'closed';
    code: string;
    projectionMode?: ProjectionMode;
    spotlightNodeId?: string | null;
    cleanView?: boolean;
    frozen?: boolean;
    blackout?: boolean;
    allowMapSwitch?: boolean;
    camera?: { x: number; y: number; zoom: number } | null;
    latestSeq?: number;
    updates?: Array<{ seq: number; clientId: string; userName: string; data: string }>;
    map: {
      id: string;
      title: string;
      document: MindMapDocument;
      updatedAt: number;
    } | null;
  }> {
    return request(`/monitor/${sessionId}/stream?sinceSeq=${sinceSeq}&token=${encodeURIComponent(monitorToken)}`);
  },

  monitorAttachmentUrl(sessionId: string, monitorToken: string, attId: string): string {
    return `${apiBase()}/monitor/${sessionId}/attachments/${attId}?token=${encodeURIComponent(monitorToken)}`;
  },

  async pairMonitor(payload: {
    code: string;
    mapId: string;
    clientId?: string;
    projectionMode?: ProjectionMode;
    spotlightNodeId?: string | null;
    cleanView?: boolean;
    allowMapSwitch?: boolean;
  }): Promise<{ monitor: MonitorSessionInfo }> {
    return request('/monitor/pair', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async listActiveMonitors(mapId?: string): Promise<{ monitors: MonitorSessionInfo[] }> {
    const qs = mapId ? `?mapId=${encodeURIComponent(mapId)}` : '';
    return request(`/monitor/active${qs}`);
  },

  async controlMonitor(
    sessionId: string,
    payload: {
      projectionMode?: ProjectionMode;
      spotlightNodeId?: string | null;
      cleanView?: boolean;
      frozen?: boolean;
      blackout?: boolean;
      allowMapSwitch?: boolean;
      mapId?: string;
      camera?: { x: number; y: number; zoom: number };
    }
  ): Promise<{ monitor: MonitorSessionInfo }> {
    return request(`/monitor/${sessionId}/control`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async disconnectMonitor(sessionId: string): Promise<void> {
    await request(`/monitor/${sessionId}`, { method: 'DELETE' });
  },

  // Attachments
  async uploadAttachment(mapId: string, nodeId: string, file: File): Promise<{ attachment: NodeAttachment }> {
    const fd = new FormData();
    fd.append('nodeId', nodeId);
    fd.append('file', file);
    return request(`/maps/${mapId}/attachments`, {
      method: 'POST',
      body: fd,
    });
  },

  attachmentUrl(mapId: string, attId: string): string {
    return `${apiBase()}/maps/${mapId}/attachments/${attId}`;
  },

  async deleteAttachment(mapId: string, attId: string): Promise<void> {
    await request(`/maps/${mapId}/attachments/${attId}`, { method: 'DELETE' });
  },

  async listTemplates(): Promise<{ templates: TemplateItem[] }> {
    return request('/templates');
  },

  async createTemplate(payload: {
    title: string;
    category?: string;
    description?: string;
    document: MindMapDocument;
    thumbnailSvg?: string;
    scope?: 'personal' | 'global';
  }): Promise<{ template: TemplateItem }> {
    return request('/templates', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async deleteTemplate(id: string): Promise<void> {
    await request(`/templates/${id}`, { method: 'DELETE' });
  },

  // Version History (Snapshots & Time Machine)
  async listHistory(mapId: string): Promise<{ snapshots: SnapshotSummary[] }> {
    return request(`/maps/${mapId}/history`);
  },

  async getSnapshot(mapId: string, snapId: string): Promise<{ snapshot: SnapshotDetail }> {
    return request(`/maps/${mapId}/history/${snapId}`);
  },

  async createCheckpoint(mapId: string, summary?: string): Promise<{ snapshot: SnapshotSummary }> {
    return request(`/maps/${mapId}/history`, {
      method: 'POST',
      body: JSON.stringify({ summary }),
    });
  },

  async restoreSnapshot(mapId: string, snapId: string): Promise<{ ok: boolean; document: MindMapDocument }> {
    return request(`/maps/${mapId}/history/${snapId}/restore`, {
      method: 'POST',
    });
  },

  async cloneSnapshot(mapId: string, snapId: string): Promise<{ map: { id: string; title: string } }> {
    return request(`/maps/${mapId}/history/${snapId}/clone`, {
      method: 'POST',
    });
  },

  // Server Shared AI Proxy
  async getAiStatus(): Promise<AiStatusInfo> {
    return request('/ai/status');
  },

  async aiProxy(payload: {
    prompt: string;
    model?: string;
    jsonMode?: boolean;
    action?: string;
  }): Promise<{ text: string; model: string; remainingToday: number }> {
    return request('/ai/proxy', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Admin Settings & Backup
  async getAdminSettings(): Promise<AdminSettingsResponse> {
    return request('/admin/settings');
  },

  async updateAdminSettings(payload: {
    siteName?: string;
    allowRegistration?: boolean;
    embedFrameAncestors?: string;
    maxUploadMb?: number;
    sharedGeminiApiKey?: string;
    sharedAiDailyLimit?: number;
    sharedAiModel?: string;
  }): Promise<AdminSettingsResponse> {
    return request('/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  adminBackupUrl(): string {
    return `${apiBase()}/admin/backup`;
  },

  async restoreAdminBackup(file: File): Promise<{ ok: boolean; restoredFiles: number }> {
    const fd = new FormData();
    fd.append('file', file);
    return request('/admin/restore', {
      method: 'POST',
      body: fd,
    });
  },
};

export type RealApi = typeof realApi;
export const api: RealApi = isDemoMode() ? demoApi : realApi;
