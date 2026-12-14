import type {
  BacklinkItem,
  EnvCheck,
  FolderItem,
  MapDetail,
  MapSummary,
  MindMapDocument,
  NodeAttachment,
  SiteInfo,
  TagItem,
  TemplateItem,
  UserPreferences,
  UserProfile,
} from '../types/mindmap';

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

export function apiBase(): string {
  const base = typeof window !== 'undefined' ? window.__MINDATELIER_BASE__ ?? '' : '';
  return `${base.replace(/\/$/, '')}/api`;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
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
    throw new ApiError((data.error as string) || `Request failed (${res.status})`, res.status);
  }

  return data as T;
}

export const api = {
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
    view?: 'all' | 'recent' | 'favorites' | 'trash';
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
};
