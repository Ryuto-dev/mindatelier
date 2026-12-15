import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  Search,
  Star,
  Trash2,
  Folder,
  FolderPlus,
  Tag,
  Clock,
  Layers,
  LayoutGrid,
  List,
  LogOut,
  MoreVertical,
  Copy,
  RotateCcw,
  Sparkles,
  Sun,
  Moon,
  ChevronRight,
  X,
  Upload,
  Share2,
  Monitor,
  ShieldCheck,
  Menu,
} from 'lucide-react';
import { api, appBasePath, isDemoMode, resetDemoData } from '../api/client';
import { importFileToDocument } from '../engine/importers';
import type {
  FolderItem,
  MapSummary,
  SiteInfo,
  TagItem,
  TemplateItem,
  UserProfile,
} from '../types/mindmap';
import { AdminModal } from './AdminModal';

interface DashboardProps {
  user: UserProfile;
  site: SiteInfo;
  appTheme: 'light' | 'dark';
  onToggleAppTheme: () => void;
  onOpenMap: (mapId: string) => void;
  onSiteUpdated: (patch: Partial<SiteInfo>) => void;
  onLogout: () => void;
}

const TAG_COLORS = ['#4f46e5', '#0284c7', '#059669', '#d97706', '#e11d48', '#7c3aed', '#0d9488'];

type BuiltInTemplate = 'blank' | 'brainstorm' | 'meeting' | 'wbs' | 'kpt' | 'swot';

export const Dashboard: React.FC<DashboardProps> = ({
  user,
  site,
  appTheme,
  onToggleAppTheme,
  onOpenMap,
  onSiteUpdated,
  onLogout,
}) => {
  const [view, setView] = useState<'all' | 'recent' | 'favorites' | 'shared' | 'trash'>('all');
  const [selectedFolderId, setSelectedFolderId] = useState<string>('');
  const [selectedTagId, setSelectedTagId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');
  const [displayMode, setDisplayMode] = useState<'grid' | 'list'>('grid');

  const [maps, setMaps] = useState<MapSummary[]>([]);
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [tags, setTags] = useState<TagItem[]>([]);
  const [customTemplates, setCustomTemplates] = useState<TemplateItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [menuMapId, setMenuMapId] = useState<string | null>(null);
  const [newMapModal, setNewMapModal] = useState(false);
  const [newMapTitle, setNewMapTitle] = useState('');
  const [newMapTemplate, setNewMapTemplate] = useState<BuiltInTemplate>('blank');
  const [selectedCustomTemplateId, setSelectedCustomTemplateId] = useState<string | null>(null);

  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  const [newTagOpen, setNewTagOpen] = useState(false);
  const [newTagName, setNewTagName] = useState('');
  const [newTagColor, setNewTagColor] = useState(TAG_COLORS[0]);

  const [tagModalMap, setTagModalMap] = useState<MapSummary | null>(null);
  const [importing, setImporting] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [dashToast, setDashToast] = useState('');
  const importInputRef = useRef<HTMLInputElement | null>(null);

  const showDashToast = (msg: string) => {
    setDashToast(msg);
    window.setTimeout(() => setDashToast(''), 2400);
  };

  const loadSidebar = useCallback(async () => {
    const [fRes, tRes, tplRes] = await Promise.all([
      api.listFolders(),
      api.listTags(),
      api.listTemplates().catch(() => ({ templates: [] })),
    ]);
    setFolders(fRes.folders);
    setTags(tRes.tags);
    setCustomTemplates(tplRes.templates);
  }, []);

  const loadMaps = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listMaps({
        view,
        folderId: selectedFolderId || undefined,
        tagId: selectedTagId || undefined,
        q: searchQuery.trim() || undefined,
      });
      setMaps(res.maps);
    } finally {
      setLoading(false);
    }
  }, [view, selectedFolderId, selectedTagId, searchQuery]);

  useEffect(() => {
    void loadSidebar();
  }, [loadSidebar]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadMaps();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [loadMaps]);

  const tagById = useMemo(() => {
    const map = new Map<string, TagItem>();
    tags.forEach((t) => map.set(t.id, t));
    return map;
  }, [tags]);

  const folderById = useMemo(() => {
    const map = new Map<string, FolderItem>();
    folders.forEach((f) => map.set(f.id, f));
    return map;
  }, [folders]);

  const handleCreateMap = async (e: React.FormEvent) => {
    e.preventDefault();
    const customTpl = selectedCustomTemplateId
      ? customTemplates.find((t) => t.id === selectedCustomTemplateId)
      : undefined;

    const res = await api.createMap({
      title: newMapTitle.trim() || customTpl?.title || '無題のプロジェクト',
      folderId: selectedFolderId && selectedFolderId !== 'unfiled' ? selectedFolderId : null,
      template: customTpl ? undefined : newMapTemplate,
      document: customTpl?.document ?? undefined,
      tagIds: selectedTagId ? [selectedTagId] : [],
    });
    setNewMapModal(false);
    setNewMapTitle('');
    setSelectedCustomTemplateId(null);
    onOpenMap(res.map.id);
  };

  const handleQuickCreate = async () => {
    const res = await api.createMap({
      title: '新しいプロジェクト',
      folderId: selectedFolderId && selectedFolderId !== 'unfiled' ? selectedFolderId : null,
      template: 'blank',
      tagIds: selectedTagId ? [selectedTagId] : [],
    });
    onOpenMap(res.map.id);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const parsed = await importFileToDocument(file);
      const res = await api.createMap({
        title: parsed.title,
        folderId: selectedFolderId && selectedFolderId !== 'unfiled' ? selectedFolderId : null,
        document: parsed.document,
        tagIds: selectedTagId ? [selectedTagId] : [],
      });
      onOpenMap(res.map.id);
    } catch (err) {
      window.alert(err instanceof Error ? err.message : 'インポートに失敗しました。');
    } finally {
      setImporting(false);
      e.target.value = '';
    }
  };

  const handleDeleteCustomTemplate = async (id: string) => {
    await api.deleteTemplate(id);
    if (selectedCustomTemplateId === id) setSelectedCustomTemplateId(null);
    await loadSidebar();
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    await api.createFolder(newFolderName.trim());
    setNewFolderName('');
    setNewFolderOpen(false);
    await loadSidebar();
  };

  const handleDeleteFolder = async (id: string) => {
    await api.deleteFolder(id);
    if (selectedFolderId === id) setSelectedFolderId('');
    await Promise.all([loadSidebar(), loadMaps()]);
  };

  const handleCreateTag = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTagName.trim()) return;
    await api.createTag(newTagName.trim(), newTagColor);
    setNewTagName('');
    setNewTagOpen(false);
    await loadSidebar();
  };

  const handleDeleteTag = async (id: string) => {
    await api.deleteTag(id);
    if (selectedTagId === id) setSelectedTagId('');
    await Promise.all([loadSidebar(), loadMaps()]);
  };

  const toggleFavorite = async (m: MapSummary) => {
    await api.updateMap(m.id, { isFavorite: !m.isFavorite });
    await loadMaps();
  };

  const handleDuplicate = async (m: MapSummary) => {
    setMenuMapId(null);
    await api.duplicateMap(m.id);
    await loadMaps();
  };

  const handleMoveToTrash = async (m: MapSummary) => {
    setMenuMapId(null);
    await api.deleteMap(m.id, false);
    showDashToast(`「${m.title}」をゴミ箱へ移動しました`);
    await loadMaps();
  };

  const handleRestore = async (m: MapSummary) => {
    setMenuMapId(null);
    await api.restoreMap(m.id);
    showDashToast(`「${m.title}」を復元しました`);
    await loadMaps();
  };

  const handlePermanentDelete = async (m: MapSummary) => {
    setMenuMapId(null);
    if (!window.confirm(`「${m.title}」を完全に削除しますか？この操作は取り消せません。`)) {
      return;
    }
    await api.deleteMap(m.id, true);
    showDashToast(`「${m.title}」を完全に削除しました`);
    await loadMaps();
  };

  const handleEmptyTrash = async () => {
    if (maps.length === 0) return;
    if (!window.confirm(`ゴミ箱内の ${maps.length} 件のプロジェクトを完全に削除しますか？`)) {
      return;
    }
    await Promise.all(maps.map((m) => api.deleteMap(m.id, true)));
    showDashToast('ゴミ箱を空にしました');
    await loadMaps();
  };

  const handleRenameMap = async (m: MapSummary) => {
    setMenuMapId(null);
    const next = window.prompt('新しいプロジェクト名を入力してください', m.title);
    if (next && next.trim()) {
      await api.updateMap(m.id, { title: next.trim() });
      await loadMaps();
    }
  };

  const handleMoveMapFolder = async (mapId: string, folderId: string | null) => {
    await api.updateMap(mapId, { folderId });
    await loadMaps();
  };

  const handleToggleMapTag = async (m: MapSummary, tagId: string) => {
    const exists = m.tagIds.includes(tagId);
    const nextTags = exists ? m.tagIds.filter((t) => t !== tagId) : [...m.tagIds, tagId];
    await api.updateMap(m.id, { tagIds: nextTags });
    setTagModalMap({ ...m, tagIds: nextTags });
    await loadMaps();
  };

  const formatDate = (ts: number) => {
    return new Date(ts * 1000).toLocaleString('ja-JP', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const activeHeading = useMemo(() => {
    if (searchQuery.trim()) return `検索結果: "${searchQuery.trim()}"`;
    if (selectedFolderId && folderById.has(selectedFolderId)) {
      return folderById.get(selectedFolderId)!.name;
    }
    if (selectedTagId && tagById.has(selectedTagId)) {
      return `# ${tagById.get(selectedTagId)!.name}`;
    }
    if (view === 'recent') return '最近使ったプロジェクト';
    if (view === 'favorites') return 'お気に入り';
    if (view === 'shared') return '共有中のプロジェクト';
    if (view === 'trash') return 'ゴミ箱';
    return 'すべてのプロジェクト';
  }, [searchQuery, selectedFolderId, selectedTagId, view, folderById, tagById]);

  return (
    <div
      className="h-[100dvh] flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden relative"
      onClick={() => setMenuMapId(null)}
    >
      {/* Mobile/Narrow Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-950/40 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 md:static md:flex w-60 lg:w-64 shrink-0 border-r border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div className="p-4 flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 flex items-center justify-center text-white shadow-md shadow-indigo-500/20 shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <span className="font-bold text-base tracking-tight truncate">
              {site.siteName || 'MindAtelier'}
            </span>
          </div>
          {isDemoMode() && (
            <button
              type="button"
              onClick={() => {
                resetDemoData();
                window.location.href = '/';
              }}
              className="px-2 py-1 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25 text-[10px] font-bold shrink-0 cursor-pointer"
              title="デモデータを初期状態へリセット"
            >
              リセット
            </button>
          )}
        </div>

        <div className="p-3">
          <button
            type="button"
            onClick={() => setNewMapModal(true)}
            className="w-full py-2.5 px-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition shadow-md shadow-indigo-600/20 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            新規プロジェクト
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto ma-scrollbar px-2.5 pb-4 space-y-5">
          <div className="space-y-0.5">
            {(
              [
                { id: 'all', label: 'すべて', icon: Layers },
                { id: 'recent', label: '最近使った', icon: Clock },
                { id: 'favorites', label: 'お気に入り', icon: Star },
                { id: 'shared', label: '共有中', icon: Share2 },
                { id: 'trash', label: 'ゴミ箱', icon: Trash2 },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = view === item.id && !selectedFolderId && !selectedTagId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setView(item.id);
                    setSelectedFolderId('');
                    setSelectedTagId('');
                  }}
                  className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium transition cursor-pointer ${
                    active
                      ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="space-y-2 border-t border-slate-100 dark:border-slate-800 pt-4">
            <a
              href={`${appBasePath()}/monitor`}
              target="_blank"
              rel="noreferrer"
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-indigo-600 dark:text-indigo-400 bg-indigo-50/70 dark:bg-indigo-950/40 hover:bg-indigo-100/80 dark:hover:bg-indigo-950/70 transition"
            >
              <Monitor className="w-4 h-4" />
              Monitor 待機画面を開く
            </a>
            {user.role === 'admin' && (
              <button
                type="button"
                onClick={() => setAdminOpen(true)}
                className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
                管理者設定・バックアップ
              </button>
            )}
          </div>

          {/* Folders */}
          <div>
            <div className="px-3 mb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                フォルダ
              </span>
              <button
                type="button"
                onClick={() => setNewFolderOpen((v) => !v)}
                className="p-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                title="フォルダを作成"
              >
                <FolderPlus className="w-3.5 h-3.5" />
              </button>
            </div>

            {newFolderOpen && (
              <form onSubmit={handleCreateFolder} className="px-2 mb-2 flex gap-1">
                <input
                  type="text"
                  autoFocus
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder="フォルダ名"
                  className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="submit"
                  className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-indigo-600 text-white cursor-pointer"
                >
                  追加
                </button>
              </form>
            )}

            <div className="space-y-0.5">
              {folders.map((folder) => {
                const active = selectedFolderId === folder.id;
                return (
                  <div
                    key={folder.id}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const mapId = e.dataTransfer.getData('text/mindatelier-map-id');
                      if (mapId) {
                        void handleMoveMapFolder(mapId, folder.id);
                      }
                    }}
                    className={`group flex items-center justify-between px-3 py-1.5 rounded-xl text-sm transition cursor-pointer ${
                      active
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-medium'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                    }`}
                    onClick={() => {
                      setView('all');
                      setSelectedTagId('');
                      setSelectedFolderId(active ? '' : folder.id);
                    }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Folder className="w-4 h-4 shrink-0" />
                      <span className="truncate">{folder.name}</span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeleteFolder(folder.id);
                      }}
                      className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-rose-100 dark:hover:bg-rose-950 text-slate-400 hover:text-rose-600 cursor-pointer"
                      title="フォルダ削除"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Tags */}
          <div>
            <div className="px-3 mb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                タグ
              </span>
              <button
                type="button"
                onClick={() => setNewTagOpen((v) => !v)}
                className="p-1 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                title="タグを作成"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            {newTagOpen && (
              <form onSubmit={handleCreateTag} className="px-2 mb-2 space-y-2">
                <input
                  type="text"
                  autoFocus
                  value={newTagName}
                  onChange={(e) => setNewTagName(e.target.value)}
                  placeholder="タグ名"
                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <div className="flex items-center justify-between">
                  <div className="flex gap-1">
                    {TAG_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setNewTagColor(c)}
                        className={`w-4 h-4 rounded-full cursor-pointer ${
                          newTagColor === c ? 'ring-2 ring-offset-1 ring-slate-400' : ''
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                  <button
                    type="submit"
                    className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-indigo-600 text-white cursor-pointer"
                  >
                    追加
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-0.5">
              {tags.map((tag) => {
                const active = selectedTagId === tag.id;
                return (
                  <div
                    key={tag.id}
                    className={`group flex items-center justify-between px-3 py-1.5 rounded-xl text-sm transition cursor-pointer ${
                      active
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-medium'
                        : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                    }`}
                    onClick={() => {
                      setView('all');
                      setSelectedFolderId('');
                      setSelectedTagId(active ? '' : tag.id);
                    }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: tag.color }}
                      />
                      <span className="truncate">{tag.name}</span>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void handleDeleteTag(tag.id);
                      }}
                      className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-rose-100 dark:hover:bg-rose-950 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </nav>

        {/* User Footer */}
        <div className="p-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div
              className="w-8 h-8 rounded-full flex items-center justify-center text-white text-xs font-bold shrink-0"
              style={{ backgroundColor: user.avatarColor }}
            >
              {user.name.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="text-xs font-semibold truncate">{user.name}</div>
              <div className="text-[11px] text-slate-400 truncate">{user.email}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            title="ログアウト"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header className="h-16 px-4 sm:px-6 border-b border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            className="md:hidden p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer shrink-0"
            title="メニュー"
          >
            <Menu className="w-4 h-4" />
          </button>
          <div className="relative flex-1 max-w-md min-w-0">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="プロジェクト名・ノード本文を横断検索..."
              className="w-full pl-10 pr-4 py-2 rounded-xl bg-slate-100/80 dark:bg-slate-800/80 text-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={importInputRef}
              type="file"
              accept=".zip,.json,.md,.txt,.mm,.xmind"
              className="hidden"
              onChange={handleImportFile}
            />
            <button
              type="button"
              disabled={importing}
              onClick={() => importInputRef.current?.click()}
              className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              title="FreeMind (.mm), XMind (.xmind), Markdown (.md), .matelier.zip / .json を読み込み"
            >
              <Upload className="w-3.5 h-3.5" />
              {importing ? '読込中...' : 'インポート'}
            </button>

            <button
              type="button"
              onClick={onToggleAppTheme}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer"
              title="ライト / ダーク切替"
            >
              {appTheme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <div className="flex p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setDisplayMode('grid')}
                className={`p-1.5 rounded-lg cursor-pointer ${
                  displayMode === 'grid'
                    ? 'bg-white dark:bg-slate-700 shadow-sm text-indigo-600 dark:text-indigo-300'
                    : 'text-slate-400'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setDisplayMode('list')}
                className={`p-1.5 rounded-lg cursor-pointer ${
                  displayMode === 'list'
                    ? 'bg-white dark:bg-slate-700 shadow-sm text-indigo-600 dark:text-indigo-300'
                    : 'text-slate-400'
                }`}
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Project List / Grid */}
        <div className="flex-1 overflow-y-auto ma-scrollbar p-6">
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-lg font-bold">{activeHeading}</h2>
            {view === 'trash' ? (
              maps.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleEmptyTrash()}
                  className="px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  ゴミ箱を空にする
                </button>
              )
            ) : (
              <button
                type="button"
                onClick={handleQuickCreate}
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                新しいマップを作成
              </button>
            )}
          </div>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-52 rounded-2xl bg-slate-200/60 dark:bg-slate-800/50 animate-pulse"
                />
              ))}
            </div>
          ) : maps.length === 0 ? (
            <div className="py-20 text-center">
              <div className="inline-flex w-14 h-14 rounded-2xl bg-indigo-50 dark:bg-indigo-950/50 items-center justify-center text-indigo-500 mb-3">
                <Sparkles className="w-7 h-7" />
              </div>
              <p className="text-sm font-medium text-slate-600 dark:text-slate-300 mb-1">
                プロジェクトが見つかりません
              </p>
              <p className="text-xs text-slate-400 mb-5">
                左上の「新規プロジェクト」や「インポート」から思考を広げましょう
              </p>
              {view !== 'trash' && (
                <button
                  type="button"
                  onClick={() => setNewMapModal(true)}
                  className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 cursor-pointer"
                >
                  プロジェクトを作成
                </button>
              )}
            </div>
          ) : displayMode === 'grid' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
              {maps.map((m) => (
                <div
                  key={m.id}
                  draggable={view !== 'trash'}
                  onDragStart={(e) => e.dataTransfer.setData('text/mindatelier-map-id', m.id)}
                  onClick={() => {
                    if (view !== 'trash') onOpenMap(m.id);
                  }}
                  className={`group relative bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 hover:border-indigo-400 dark:hover:border-indigo-500 shadow-sm hover:shadow-xl transition-all duration-200 cursor-pointer flex flex-col ${
                    menuMapId === m.id ? 'z-30' : 'z-0'
                  }`}
                >
                  <div className="h-36 rounded-t-2xl bg-slate-50 dark:bg-slate-800/60 border-b border-slate-100 dark:border-slate-800 flex items-center justify-center p-3 overflow-hidden">
                    {m.thumbnailSvg ? (
                      <div
                        className="w-full h-full flex items-center justify-center [&>svg]:w-full [&>svg]:h-full"
                        dangerouslySetInnerHTML={{ __html: m.thumbnailSvg }}
                      />
                    ) : (
                      <div className="flex items-center gap-2 text-xs text-slate-400">
                        <span className="w-2.5 h-2.5 rounded-full bg-indigo-400" />
                        <span className="w-8 h-0.5 bg-slate-300 dark:bg-slate-600" />
                        <span className="px-2.5 py-1 rounded-full bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 text-[11px] font-medium">
                          {m.title}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="p-3.5 flex-1 flex flex-col justify-between">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex items-center gap-1.5">
                        <h3 className="font-semibold text-sm text-slate-900 dark:text-slate-100 line-clamp-1">
                          {m.title}
                        </h3>
                        {m.hasActiveShares && (
                          <span
                            title="共有リンク有効中"
                            className="inline-flex items-center px-1.5 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-300 text-[10px] font-semibold shrink-0"
                          >
                            <Share2 className="w-2.5 h-2.5" />
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0 relative">
                        {view !== 'trash' && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void toggleFavorite(m);
                            }}
                            className={`p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer ${
                              m.isFavorite ? 'text-amber-400' : 'text-slate-300 dark:text-slate-600'
                            }`}
                          >
                            <Star className="w-4 h-4" fill={m.isFavorite ? 'currentColor' : 'none'} />
                          </button>
                        )}
                        <button
                          type="button"
                          aria-label="プロジェクト操作メニュー"
                          onClick={(e) => {
                            e.stopPropagation();
                            setMenuMapId(menuMapId === m.id ? null : m.id);
                          }}
                          className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <MoreVertical className="w-4 h-4" />
                        </button>

                        {menuMapId === m.id && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="absolute right-0 top-full mt-1 z-40 w-44 py-1.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-2xl text-xs"
                          >
                            {view !== 'trash' ? (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleRenameMap(m)}
                                  className="w-full px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-2 cursor-pointer"
                                >
                                  <ChevronRight className="w-3.5 h-3.5" />
                                  名前を変更
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setMenuMapId(null);
                                    setTagModalMap(m);
                                  }}
                                  className="w-full px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-2 cursor-pointer"
                                >
                                  <Tag className="w-3.5 h-3.5" />
                                  タグ設定
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleDuplicate(m)}
                                  className="w-full px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-2 cursor-pointer"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                  複製する
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleMoveToTrash(m)}
                                  className="w-full px-3 py-2 text-left text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 flex items-center gap-2 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  ゴミ箱へ移動
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => void handleRestore(m)}
                                  className="w-full px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center gap-2 cursor-pointer"
                                >
                                  <RotateCcw className="w-3.5 h-3.5" />
                                  元に戻す
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handlePermanentDelete(m)}
                                  className="w-full px-3 py-2 text-left text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 flex items-center gap-2 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  完全に削除
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="mt-2.5 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1 flex-wrap">
                        {m.tagIds.map((tid) => {
                          const t = tagById.get(tid);
                          if (!t) return null;
                          return (
                            <span
                              key={tid}
                              className="px-1.5 py-0.5 rounded-md text-[10px] font-medium text-white"
                              style={{ backgroundColor: t.color }}
                            >
                              {t.name}
                            </span>
                          );
                        })}
                      </div>
                      <span className="text-[11px] text-slate-400 shrink-0">
                        {formatDate(m.updatedAt)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
              {maps.map((m) => (
                <div
                  key={m.id}
                  onClick={() => {
                    if (view !== 'trash') onOpenMap(m.id);
                  }}
                  className="px-4 py-3 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/50 cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void toggleFavorite(m);
                      }}
                      className={m.isFavorite ? 'text-amber-400' : 'text-slate-300'}
                    >
                      <Star className="w-4 h-4" fill={m.isFavorite ? 'currentColor' : 'none'} />
                    </button>
                    <span className="font-medium text-sm truncate">{m.title}</span>
                    {m.folderId && folderById.has(m.folderId) && (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500">
                        {folderById.get(m.folderId)!.name}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-xs text-slate-400">
                    <span>{formatDate(m.updatedAt)}</span>
                    {view === 'trash' ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleRestore(m);
                          }}
                          className="text-indigo-600 hover:underline cursor-pointer"
                        >
                          復元
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handlePermanentDelete(m);
                          }}
                          className="text-rose-600 hover:underline cursor-pointer"
                        >
                          完全に削除
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleMoveToTrash(m);
                        }}
                        className="text-slate-400 hover:text-rose-600 cursor-pointer"
                        title="ゴミ箱へ移動"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </main>

      {/* New Project Modal (Built-in + Custom Templates) */}
      {newMapModal && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setNewMapModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-6"
          >
            <h3 className="text-base font-bold mb-4">新しいプロジェクトを作成</h3>
            <form onSubmit={handleCreateMap} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1.5">
                  プロジェクト名
                </label>
                <input
                  type="text"
                  autoFocus
                  value={newMapTitle}
                  onChange={(e) => setNewMapTitle(e.target.value)}
                  placeholder="例: 新規プロダクト構想"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1.5">
                  内蔵テンプレート
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'blank', label: 'シンプル' },
                      { id: 'brainstorm', label: 'ブレスト' },
                      { id: 'meeting', label: '会議議事録' },
                      { id: 'wbs', label: 'WBS' },
                      { id: 'kpt', label: 'KPT振り返り' },
                      { id: 'swot', label: 'SWOT分析' },
                    ] as Array<{ id: BuiltInTemplate; label: string }>
                  ).map((tpl) => {
                    const active = !selectedCustomTemplateId && newMapTemplate === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => {
                          setSelectedCustomTemplateId(null);
                          setNewMapTemplate(tpl.id);
                        }}
                        className={`py-2.5 px-2 rounded-xl border text-xs font-semibold transition cursor-pointer ${
                          active
                            ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {tpl.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {customTemplates.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1.5">
                    カスタムテンプレート
                  </label>
                  <div className="grid grid-cols-2 gap-2 max-h-32 overflow-y-auto">
                    {customTemplates.map((ct) => {
                      const active = selectedCustomTemplateId === ct.id;
                      return (
                        <div
                          key={ct.id}
                          onClick={() => setSelectedCustomTemplateId(ct.id)}
                          className={`group px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-between cursor-pointer ${
                            active
                              ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                              : 'border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <span className="truncate">{ct.title}</span>
                          {ct.ownerId === user.id && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleDeleteCustomTemplate(ct.id);
                              }}
                              className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-rose-500 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setNewMapModal(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                >
                  作成して開く
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Tag Assignment Modal */}
      {tagModalMap && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setTagModalMap(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-5"
          >
            <h3 className="text-sm font-bold mb-3">タグ設定: {tagModalMap.title}</h3>
            {tags.length === 0 ? (
              <p className="text-xs text-slate-400 py-4">
                左側のサイドバーから先にタグを作成してください。
              </p>
            ) : (
              <div className="space-y-1.5">
                {tags.map((t) => {
                  const selected = tagModalMap.tagIds.includes(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => void handleToggleMapTag(tagModalMap, t.id)}
                      className={`w-full px-3 py-2 rounded-xl border text-xs font-medium flex items-center justify-between cursor-pointer ${
                        selected
                          ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50'
                          : 'border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <span
                          className="w-3 h-3 rounded-full"
                          style={{ backgroundColor: t.color }}
                        />
                        {t.name}
                      </span>
                      {selected && <span className="text-indigo-600 font-bold">✓</span>}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {user.role === 'admin' && (
        <AdminModal
          open={adminOpen}
          onClose={() => setAdminOpen(false)}
          onSiteUpdated={onSiteUpdated}
        />
      )}

      {dashToast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-full bg-slate-900 text-white text-xs font-semibold shadow-xl">
          {dashToast}
        </div>
      )}
    </div>
  );
};
