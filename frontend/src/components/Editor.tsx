import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Archive,
  ArrowUpRight,
  BookmarkPlus,
  Check,
  ChevronDown,
  Cloud,
  CloudDownload,
  CloudOff,
  Command,
  Crosshair,
  Eye,
  FileCode2,
  FileImage,
  FileText,
  GraduationCap,
  HelpCircle,
  History,
  Home,
  Layers,
  Loader2,
  Maximize2,
  MessageSquare,
  Minus,
  Moon,
  MoreHorizontal,
  Mouse,
  Network,
  Palette,
  Plus,
  Presentation,
  Printer,
  Redo2,
  RotateCcw,
  Search,
  Share2,
  Sparkles,
  Sun,
  Timer,
  Trash2,
  Undo2,
  Vote,
  Workflow,
  X,
  Zap,
} from 'lucide-react';
import { api, isDemoMode, resetDemoData } from '../api/client';
import { CollabSyncEngine } from '../engine/collabSync';
import {
  exportToMarkdown,
  exportToMermaid,
  exportToPngBlob,
  exportToPortableZip,
  exportToSvgString,
  triggerBlobDownload,
} from '../engine/exporters';
import { generateThumbnailSvg } from '../engine/layout';
import { isAiReady, loadAiConfig } from '../engine/geminiAi';
import { getCachedMap, getDirtyMaps, markMapClean } from '../engine/offlineCache';
import {
  getActiveYjsSession,
  registerYjsUpdateListener,
  useEditorStore,
} from '../store/useEditorStore';
import type {
  BacklinkItem,
  LayoutType,
  PublicMapResponse,
  SharePermission,
  SiteInfo,
  UserProfile,
  ViewMode,
} from '../types/mindmap';
import { AiDrawer } from './AiDrawer';
import { AppearanceModal } from './AppearanceModal';
import { CommandPalette } from './CommandPalette';
import { CommentDrawer } from './CommentDrawer';
import { HistoryModal } from './HistoryModal';
import { MindCanvas } from './MindCanvas';
import { MobileQuickBar } from './MobileQuickBar';
import { MonitorHostBar } from './MonitorHostBar';
import { OutlineView } from './OutlineView';
import { PresentationOverlay } from './PresentationOverlay';
import { PrintModal } from './PrintModal';
import { SearchBar } from './SearchBar';
import { ShareModal } from './ShareModal';
import { TutorialOverlay } from './TutorialOverlay';
import { WorkshopBar } from './WorkshopBar';

interface EditorProps {
  mapId: string;
  user: UserProfile;
  site: SiteInfo;
  appTheme: 'light' | 'dark';
  wheelMode: 'trackpad' | 'mouse';
  onSetAppTheme: (theme: 'light' | 'dark') => void;
  onToggleWheelMode: () => void;
  onOpenMap: (mapId: string) => void;
  onBackHome: () => void;
  shareContext?: {
    token: string;
    permission: SharePermission;
    allowCopy: boolean;
    initialPayload: PublicMapResponse;
  };
  initialMonitorCode?: string;
}

type ChromePopover =
  | 'leftMenu'
  | 'export'
  | 'avatar'
  | 'viewSelect'
  | 'layers'
  | 'workshop'
  | 'help'
  | 'backlinks'
  | null;

export const Editor: React.FC<EditorProps> = ({
  mapId,
  user,
  site,
  appTheme,
  wheelMode,
  onSetAppTheme,
  onToggleWheelMode,
  onOpenMap,
  onBackHome,
  shareContext,
  initialMonitorCode,
}) => {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [chromePopover, setChromePopover] = useState<ChromePopover>(null);
  const [shareTab, setShareTab] = useState<'share' | 'observer' | 'embed' | 'monitor'>(
    initialMonitorCode ? 'monitor' : 'share'
  );
  const [backlinks, setBacklinks] = useState<BacklinkItem[]>([]);
  const [toastMsg, setToastMsg] = useState('');
  const [initialSeq, setInitialSeq] = useState(0);
  const [readyForSync, setReadyForSync] = useState(false);

  const doc = useEditorStore((s) => s.doc);
  const permission = useEditorStore((s) => s.permission);
  const clientId = useEditorStore((s) => s.clientId);
  const peers = useEditorStore((s) => s.peers);
  const comments = useEditorStore((s) => s.comments);
  const commentDrawerOpen = useEditorStore((s) => s.commentDrawerOpen);
  const shareModalOpen = useEditorStore((s) => s.shareModalOpen);
  const presentationOpen = useEditorStore((s) => s.presentationOpen);
  const historyOpen = useEditorStore((s) => s.historyOpen);
  const aiDrawerOpen = useEditorStore((s) => s.aiDrawerOpen);
  const webrtcActive = useEditorStore((s) => s.webrtcActive);
  const canUndo = useEditorStore((s) => s.canUndo);
  const canRedo = useEditorStore((s) => s.canRedo);
  const viewMode = useEditorStore((s) => s.viewMode);
  const focusMode = useEditorStore((s) => s.focusMode);
  const saveStatus = useEditorStore((s) => s.saveStatus);
  const camera = useEditorStore((s) => s.camera);
  const lightboxUrl = useEditorStore((s) => s.lightboxUrl);
  const undoLen = useEditorStore((s) => s.undoStack.length);
  const redoLen = useEditorStore((s) => s.redoStack.length);

  const loadDocument = useEditorStore((s) => s.loadDocument);
  const resetStore = useEditorStore((s) => s.resetStore);
  const flushSave = useEditorStore((s) => s.flushSave);
  const applyRemoteUpdates = useEditorStore((s) => s.applyRemoteUpdates);
  const mergeServerVoteSession = useEditorStore((s) => s.mergeServerVoteSession);
  const setPeers = useEditorStore((s) => s.setPeers);
  const setComments = useEditorStore((s) => s.setComments);
  const setCommentDrawerOpen = useEditorStore((s) => s.setCommentDrawerOpen);
  const setShareModalOpen = useEditorStore((s) => s.setShareModalOpen);
  const setPresentationOpen = useEditorStore((s) => s.setPresentationOpen);
  const setHistoryOpen = useEditorStore((s) => s.setHistoryOpen);
  const setAiDrawerOpen = useEditorStore((s) => s.setAiDrawerOpen);
  const setActiveMonitors = useEditorStore((s) => s.setActiveMonitors);
  const setWebrtcActive = useEditorStore((s) => s.setWebrtcActive);
  const startTimer = useEditorStore((s) => s.startTimer);
  const startVoteSession = useEditorStore((s) => s.startVoteSession);
  const setTitle = useEditorStore((s) => s.setTitle);
  const setViewMode = useEditorStore((s) => s.setViewMode);
  const setLayoutType = useEditorStore((s) => s.setLayoutType);
  const toggleFocusMode = useEditorStore((s) => s.toggleFocusMode);
  const setSearchOpen = useEditorStore((s) => s.setSearchOpen);
  const setCommandPaletteOpen = useEditorStore((s) => s.setCommandPaletteOpen);
  const setAppearanceOpen = useEditorStore((s) => s.setAppearanceOpen);
  const setPrintOpen = useEditorStore((s) => s.setPrintOpen);
  const setLightboxUrl = useEditorStore((s) => s.setLightboxUrl);
  const startTutorial = useEditorStore((s) => s.startTutorial);
  const setCamera = useEditorStore((s) => s.setCamera);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const resetAllManualLayouts = useEditorStore((s) => s.resetAllManualLayouts);

  const syncEngineRef = useRef<CollabSyncEngine | null>(null);
  const lastCursorSentAtRef = useRef(0);

  const canvasControlsRef = useRef<{
    fitView: () => void;
    centerRoot: () => void;
    focusNode: (nodeId: string) => void;
  } | null>(null);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(''), 2400);
  }, []);

  useEffect(() => {
    if (doc?.meta.title) {
      document.title = `${doc.meta.title} — ${site.siteName || 'MindAtelier'}`;
    }
    return () => {
      document.title = site.siteName || 'MindAtelier';
    };
  }, [doc?.meta.title, site.siteName]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    setBacklinks([]);
    setReadyForSync(false);

    if (shareContext) {
      const p = shareContext.initialPayload;
      loadDocument(p.map.id, p.map.document, {
        yjsState: p.map.yjsState,
        permission: shareContext.permission,
        shareToken: shareContext.token,
      });
      setInitialSeq(p.map.latestSeq ?? 0);
      setReadyForSync(true);
      setLoading(false);
      api
        .listComments(p.map.id, shareContext.token)
        .then((res) => {
          if (active) setComments(res.comments);
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }

    api
      .getMap(mapId)
      .then(async (res) => {
        if (!active) return;
        const cached = await getCachedMap(mapId);
        if (cached && cached.dirty && cached.updatedAt > res.map.updatedAt * 1000) {
          loadDocument(res.map.id, cached.document, {
            yjsState: res.map.yjsState,
            permission: 'owner',
          });
          void flushSave();
          showToast('オフライン編集内容を同期しました');
        } else {
          loadDocument(res.map.id, res.map.document, {
            yjsState: res.map.yjsState,
            permission: 'owner',
          });
        }
        setInitialSeq(res.map.latestSeq ?? 0);
        setReadyForSync(true);

        if (initialMonitorCode) {
          setShareTab('monitor');
          setShareModalOpen(true);
        }

        api
          .getBacklinks(mapId)
          .then((bl) => {
            if (active) setBacklinks(bl.backlinks);
          })
          .catch(() => {});

        api
          .listComments(mapId)
          .then((cm) => {
            if (active) setComments(cm.comments);
          })
          .catch(() => {});

        api
          .listActiveMonitors(mapId)
          .then((ms) => {
            if (active) setActiveMonitors(ms.monitors);
          })
          .catch(() => {});
      })
      .catch(async (err) => {
        if (!active) return;
        const cached = await getCachedMap(mapId);
        if (cached) {
          loadDocument(cached.mapId, cached.document);
          showToast('オフラインキャッシュから開きました');
        } else {
          setLoadError(err instanceof Error ? err.message : 'プロジェクトの読み込みに失敗しました。');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    mapId,
    shareContext,
    initialMonitorCode,
    loadDocument,
    flushSave,
    setComments,
    setActiveMonitors,
    setShareModalOpen,
    showToast,
  ]);

  // Mount Yjs + Adaptive HTTP Delta + WebRTC P2P CollabSyncEngine
  useEffect(() => {
    if (!readyForSync) return;
    const isReadOnly = permission !== 'owner' && permission !== 'editor';
    const engine = new CollabSyncEngine({
      mapId,
      shareToken: shareContext?.token ?? null,
      clientId,
      userName: user.name,
      avatarColor: user.avatarColor || '#4f46e5',
      initialSeq,
      readOnly: isReadOnly,
      getState: () => {
        const st = useEditorStore.getState();
        const yjs = getActiveYjsSession();
        return {
          doc: st.doc,
          yjsState: yjs ? yjs.encodeFullStateB64() : undefined,
          thumbnailSvg: st.doc ? generateThumbnailSvg(st.doc) : undefined,
          selectedNodeId: st.selectedNodeId,
          camera: st.camera,
        };
      },
      onRemoteUpdates: (updates) => applyRemoteUpdates(updates),
      onPeersChange: (nextPeers) => setPeers(nextPeers),
      onVoteSession: (vs) => mergeServerVoteSession(vs),
      onWebRtcStatus: (active) => setWebrtcActive(active),
    });

    syncEngineRef.current = engine;
    registerYjsUpdateListener((u) => engine.queueLocalUpdate(u));

    return () => {
      registerYjsUpdateListener(null);
      engine.destroy();
      syncEngineRef.current = null;
    };
  }, [
    readyForSync,
    mapId,
    shareContext?.token,
    clientId,
    user.name,
    user.avatarColor,
    initialSeq,
    permission,
    applyRemoteUpdates,
    setPeers,
    mergeServerVoteSession,
    setWebrtcActive,
  ]);

  // Refresh comments periodically when collaborating
  useEffect(() => {
    if (!readyForSync || (peers.length === 0 && !commentDrawerOpen)) return;
    const iv = window.setInterval(() => {
      void api
        .listComments(mapId, shareContext?.token ?? null)
        .then((res) => setComments(res.comments))
        .catch(() => {});
    }, 5500);
    return () => window.clearInterval(iv);
  }, [readyForSync, mapId, shareContext?.token, peers.length, commentDrawerOpen, setComments]);

  // Auto-flush dirty offline maps when returning online
  useEffect(() => {
    const onOnline = async () => {
      const dirty = await getDirtyMaps();
      for (const rec of dirty) {
        try {
          await api.updateMap(rec.mapId, {
            title: rec.title,
            document: rec.document,
            thumbnailSvg: rec.thumbnailSvg,
          });
          await markMapClean(rec.mapId);
        } catch {
          // Ignore and retry later
        }
      }
      if (dirty.length > 0) {
        void flushSave();
        showToast('オンライン復帰により変更を同期しました');
      }
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [flushSave, showToast]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      if (e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setChromePopover(null);
        setCommandPaletteOpen(!useEditorStore.getState().commandPaletteOpen);
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setChromePopover(null);
        setSearchOpen(true);
      } else if (e.key === '\\') {
        e.preventDefault();
        const cur = useEditorStore.getState().viewMode;
        setViewMode(cur === 'map' ? 'outline' : 'map');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setCommandPaletteOpen, setSearchOpen, setViewMode]);

  const handleGoHome = useCallback(async () => {
    await flushSave();
    resetStore();
    onBackHome();
  }, [flushSave, resetStore, onBackHome]);

  const handleJumpMap = useCallback(
    async (targetId: string) => {
      await flushSave();
      onOpenMap(targetId);
    },
    [flushSave, onOpenMap]
  );

  const handleSaveAsTemplate = async () => {
    if (!doc) return;
    setChromePopover(null);
    const tplTitle = window.prompt('テンプレート名を入力してください', doc.meta.title);
    if (!tplTitle || !tplTitle.trim()) return;
    try {
      await api.createTemplate({
        title: tplTitle.trim(),
        category: 'カスタム',
        document: doc,
        thumbnailSvg: generateThumbnailSvg(doc),
      });
      showToast(`テンプレート「${tplTitle.trim()}」を保存しました`);
    } catch (err) {
      window.alert(err instanceof Error ? err.message : 'テンプレート保存に失敗しました。');
    }
  };

  const handleSetAppThemeWithMapSync = useCallback(
    (nextTheme: 'light' | 'dark') => {
      onSetAppTheme(nextTheme);
      const curMapTheme = useEditorStore.getState().doc?.meta.themeId;
      if (nextTheme === 'dark' && curMapTheme === 'atelier-light') {
        useEditorStore.getState().setTheme('midnight-dark');
      } else if (nextTheme === 'light' && curMapTheme === 'midnight-dark') {
        useEditorStore.getState().setTheme('atelier-light');
      }
    },
    [onSetAppTheme]
  );

  const togglePopover = (p: ChromePopover) => {
    setChromePopover((cur) => (cur === p ? null : p));
  };

  const handleTrashCurrentMap = useCallback(async () => {
    if (!doc) return;
    if (!window.confirm(`「${doc.meta.title}」をゴミ箱へ移動しますか？`)) return;
    setChromePopover(null);
    await api.deleteMap(mapId, false);
    resetStore();
    onBackHome();
  }, [doc, mapId, resetStore, onBackHome]);

  if (loading) {
    return (
      <div className="fixed inset-0 h-[100dvh] w-full flex items-center justify-center bg-white dark:bg-slate-950 text-slate-500">
        <Loader2 className="w-6 h-6 animate-spin mr-2" />
        マップを読み込んでいます...
      </div>
    );
  }

  if (loadError || !doc) {
    return (
      <div className="fixed inset-0 h-[100dvh] w-full flex flex-col items-center justify-center bg-white dark:bg-slate-950 p-6">
        <p className="text-sm text-rose-600 mb-4">{loadError || 'ドキュメントを開けませんでした。'}</p>
        <button
          type="button"
          onClick={onBackHome}
          className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold cursor-pointer"
        >
          ホームに戻る
        </button>
      </div>
    );
  }

  const viewLabel =
    viewMode === 'outline' ? 'アウトライン' : viewMode === 'split' ? '分割表示' : 'マップ表示';

  const safeFileBase = (doc.meta.title || 'mindatelier').replace(/[\\/:*?"<>|]/g, '_');
  const isOwner = permission === 'owner';
  const canEdit = permission === 'owner' || permission === 'editor';
  const canExport = isOwner || (shareContext?.allowCopy ?? true);
  const voterKey = shareContext ? `guest-${clientId}` : `user-${user.id}`;
  const openCommentCount = comments.filter((c) => !c.resolved).length;
  const aiCfg = loadAiConfig(Boolean(site.sharedAiEnabled));
  const showAiButton =
    canEdit && (!aiCfg.hideAiWhenUnconfigured || isAiReady(aiCfg, site.sharedAiEnabled));

  return (
    <div
      className="fixed inset-0 h-[100dvh] w-full overflow-hidden bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
      onClick={() => setChromePopover(null)}
    >
      {/* Main Workspace */}
      <div className="w-full h-full flex">
        {(viewMode === 'map' || viewMode === 'split') && (
          <div
            className={
              viewMode === 'split'
                ? 'w-1/2 h-full border-r border-slate-200 dark:border-slate-800'
                : 'w-full h-full'
            }
          >
            <MindCanvas
              wheelMode={wheelMode}
              readOnly={!canEdit}
              voterKey={voterKey}
              attachmentUrlResolver={
                shareContext
                  ? (attId) => api.publicAttachmentUrl(shareContext.token, attId)
                  : undefined
              }
              onCursorMove={(wx, wy) => {
                const now = Date.now();
                if (now - lastCursorSentAtRef.current > 90) {
                  lastCursorSentAtRef.current = now;
                  syncEngineRef.current?.updateCursor(wx, wy);
                }
              }}
              onOpenPortalMap={(id) => void handleJumpMap(id)}
              onLayoutReady={(controls) => {
                canvasControlsRef.current = controls;
              }}
            />
          </div>
        )}
        {(viewMode === 'outline' || viewMode === 'split') && (
          <div className={viewMode === 'split' ? 'w-1/2 h-full' : 'w-full h-full'}>
            <OutlineView />
          </div>
        )}
      </div>

      {/* Responsive Top Chrome Bar (prevents overlap & stays pinned on tablet landscape) */}
      <header className="fixed top-0 left-0 right-0 z-30 pointer-events-none flex items-start justify-between gap-2 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        {/* Island 1: Top-Left Pill */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="pointer-events-auto ma-pill rounded-2xl px-1.5 lg:px-2 py-1 lg:py-1.5 flex items-center gap-0.5 lg:gap-1 min-w-0 shrink"
        >
          {/* Original MindAtelier Emblem (Home) */}
          <button
            type="button"
            onClick={() => void handleGoHome()}
            className="w-7 h-7 lg:w-8 lg:h-8 rounded-xl bg-gradient-to-br from-indigo-500 via-violet-500 to-fuchsia-500 flex items-center justify-center text-white shadow-sm hover:opacity-90 transition cursor-pointer shrink-0"
            title="ホーム（プロジェクト一覧）へ戻る"
          >
            <svg viewBox="0 0 24 24" className="w-4 h-4 lg:w-4.5 lg:h-4.5" fill="none">
              <circle cx="12" cy="12" r="3" fill="currentColor" />
              <circle cx="5" cy="7" r="1.8" fill="currentColor" opacity="0.9" />
              <circle cx="19" cy="7" r="1.8" fill="currentColor" opacity="0.9" />
              <circle cx="5" cy="17" r="1.8" fill="currentColor" opacity="0.9" />
              <circle cx="19" cy="17" r="1.8" fill="currentColor" opacity="0.9" />
              <path
                d="M9.6 10.5L6.5 8.2M14.4 10.5L17.5 8.2M9.6 13.5L6.5 15.8M14.4 13.5L17.5 15.8"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </svg>
          </button>

          {/* Left Menu (...) */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => togglePopover('leftMenu')}
              className="w-7 h-7 lg:w-7 lg:h-8 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
              title="プロジェクトメニュー"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>

            {chromePopover === 'leftMenu' && (
              <div className="absolute left-0 top-full mt-2 w-56 py-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl z-40 text-xs">
                <button
                  type="button"
                  onClick={() => void handleGoHome()}
                  className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                >
                  <Home className="w-3.5 h-3.5" /> ホームへ戻る
                </button>
                <button
                  type="button"
                  onClick={() => void handleSaveAsTemplate()}
                  className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                >
                  <BookmarkPlus className="w-3.5 h-3.5 text-indigo-500" /> テンプレートとして保存
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setChromePopover(null);
                    startTutorial();
                  }}
                  className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                >
                  <GraduationCap className="w-3.5 h-3.5 text-blue-500" /> チュートリアルを開始
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setChromePopover(null);
                    resetAllManualLayouts();
                  }}
                  className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> すべて自動整列に戻す
                </button>
                <button
                  type="button"
                  onClick={() => setChromePopover('help')}
                  className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                >
                  <HelpCircle className="w-3.5 h-3.5" /> ショートカット一覧
                </button>
                {isDemoMode() && (
                  <button
                    type="button"
                    onClick={() => {
                      resetDemoData();
                      window.location.href = '/';
                    }}
                    className="w-full px-3.5 py-2 text-left text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40 flex items-center gap-2.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" /> デモデータをリセット
                  </button>
                )}
                {isOwner && (
                  <>
                    <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                    <button
                      type="button"
                      onClick={() => void handleTrashCurrentMap()}
                      className="w-full px-3.5 py-2 text-left text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> ゴミ箱へ移動
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          {/* Editable Map Title */}
          <input
            type="text"
            readOnly={!canEdit}
            value={doc.meta.title}
            onChange={(e) => setTitle(e.target.value)}
            className="bg-transparent text-xs lg:text-sm font-bold px-1.5 py-1 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 w-24 sm:w-32 lg:w-44 min-w-0 truncate"
          />

          {/* Backlinks Pill */}
          {backlinks.length > 0 && (
            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => togglePopover('backlinks')}
                className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 text-[11px] font-semibold cursor-pointer"
                title="このマップを参照している他マップ"
              >
                <ArrowUpRight className="w-3 h-3" />
                {backlinks.length}
              </button>
              {chromePopover === 'backlinks' && (
                <div className="absolute left-0 top-full mt-2 w-56 py-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl z-40 text-xs">
                  <div className="px-3.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    被リンク ({backlinks.length})
                  </div>
                  {backlinks.map((bl) => (
                    <button
                      key={`${bl.sourceMapId}-${bl.sourceNodeId}`}
                      type="button"
                      onClick={() => {
                        setChromePopover(null);
                        void handleJumpMap(bl.sourceMapId);
                      }}
                      className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="truncate font-medium">{bl.title}</span>
                      <ArrowUpRight className="w-3.5 h-3.5 shrink-0 text-indigo-500" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Cloud Saved / Offline Indicator */}
          <span
            className="hidden sm:inline-flex items-center justify-center w-6 h-7 lg:w-7 text-slate-400 shrink-0"
            title={
              saveStatus === 'saving'
                ? '保存中...'
                : saveStatus === 'offline'
                ? 'オフライン保存済み（接続時に自動同期）'
                : saveStatus === 'error'
                ? '保存に失敗しました'
                : 'クラウド保存済み'
            }
          >
            {saveStatus === 'saving' ? (
              <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
            ) : saveStatus === 'offline' ? (
              <CloudOff className="w-4 h-4 text-amber-500" />
            ) : saveStatus === 'error' ? (
              <Cloud className="w-4 h-4 text-rose-500" />
            ) : (
              <span className="relative flex items-center justify-center">
                <Cloud className="w-4 h-4 text-slate-400 dark:text-slate-500" />
                <Check className="w-2 h-2 text-emerald-500 absolute" />
              </span>
            )}
          </span>

          {/* Theme / Appearance Icon */}
          <button
            type="button"
            onClick={() => {
              setChromePopover(null);
              setAppearanceOpen(true);
            }}
            className="w-7 h-7 lg:w-8 lg:h-8 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-indigo-500 dark:text-indigo-400 cursor-pointer shrink-0"
            title="テーマ・アピアランス"
          >
            <Palette className="w-4 h-4" />
          </button>

          {/* Search Icon */}
          <button
            type="button"
            onClick={() => {
              setChromePopover(null);
              setSearchOpen(true);
            }}
            className="w-7 h-7 lg:w-8 lg:h-8 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer shrink-0"
            title="マップ内検索 (Ctrl/⌘ + F)"
          >
            <Search className="w-4 h-4" />
          </button>

          {/* Command Palette Icon */}
          <button
            type="button"
            onClick={() => {
              setChromePopover(null);
              setCommandPaletteOpen(true);
            }}
            className="hidden sm:flex w-7 h-7 lg:w-8 lg:h-8 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 items-center justify-center text-slate-500 dark:text-slate-400 cursor-pointer shrink-0"
            title="コマンドパレット (Ctrl/⌘ + K)"
          >
            <Command className="w-4 h-4" />
          </button>

          {isDemoMode() && (
            <div className="hidden lg:flex items-center gap-1.5 pl-1.5 ml-0.5 border-l border-slate-200 dark:border-slate-700 shrink-0">
              <span className="xl:hidden px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold whitespace-nowrap">
                デモ
              </span>
              <span className="hidden xl:inline px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[10px] font-bold whitespace-nowrap">
                デモ（ブラウザ内のみ保存）
              </span>
              <button
                type="button"
                onClick={() => {
                  resetDemoData();
                  window.location.href = '/';
                }}
                className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-[10px] font-semibold cursor-pointer whitespace-nowrap"
                title="デモデータを初期状態へ戻す"
              >
                リセット
              </button>
            </div>
          )}
        </div>

        {/* Island 2 & 3: Top-Right Dual Pills */}
        <div
          onClick={(e) => e.stopPropagation()}
          className="pointer-events-auto shrink-0 flex items-center gap-1.5 lg:gap-2.5"
        >
          {/* Top-Right Pill A: Presence / Undo / Redo / Workshop / Comments / Focus */}
          <div className="hidden sm:flex ma-pill rounded-2xl px-1 lg:px-1.5 py-1 lg:py-1.5 items-center gap-0.5">
            {peers.length > 0 && (
              <div className="flex items-center gap-1 pr-1.5 mr-1 border-r border-slate-200 dark:border-slate-700">
                <div className="flex -space-x-1.5">
                  {peers.slice(0, 4).map((p) => (
                    <span
                      key={p.clientId}
                      style={{ backgroundColor: p.avatarColor }}
                      title={`${p.userName} (${p.role})`}
                      className="w-6 h-6 rounded-full text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-white dark:ring-slate-900"
                    >
                      {p.userName.slice(0, 1).toUpperCase()}
                    </span>
                  ))}
                </div>
                {webrtcActive && (
                  <span title="WebRTC P2P 直接同期中" className="text-emerald-500">
                    <Zap className="w-3.5 h-3.5" />
                  </span>
                )}
              </div>
            )}

            {canEdit && (
              <>
                <button
                  type="button"
                  disabled={!canUndo && undoLen === 0}
                  onClick={undo}
                  className="w-7 h-7 lg:w-8 lg:h-8 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
                  title="元に戻す (Ctrl/⌘ + Z)"
                >
                  <Undo2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={!canRedo && redoLen === 0}
                  onClick={redo}
                  className="w-7 h-7 lg:w-8 lg:h-8 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
                  title="やり直す (Ctrl/⌘ + Shift + Z)"
                >
                  <Redo2 className="w-4 h-4" />
                </button>

                {/* Workshop Timer & Live Voting */}
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => togglePopover('workshop')}
                    className={`w-7 h-7 lg:w-8 lg:h-8 rounded-xl flex items-center justify-center cursor-pointer ${
                      chromePopover === 'workshop' || doc.session?.timer || doc.session?.voteSession
                        ? 'bg-violet-500/15 text-violet-600 dark:text-violet-400'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
                    }`}
                    title="ワークショップ（タイマー・ライブ投票）"
                  >
                    <Timer className="w-4 h-4" />
                  </button>

                  {chromePopover === 'workshop' && (
                    <div className="absolute right-0 top-full mt-2 w-60 p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl z-40 text-xs space-y-3">
                      <div>
                        <div className="font-bold text-[10px] uppercase tracking-wider text-slate-400 mb-1.5 flex items-center gap-1">
                          <Timer className="w-3 h-3" /> ブレストタイマー
                        </div>
                        <div className="grid grid-cols-4 gap-1">
                          {[1, 3, 5, 10].map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => {
                                startTimer(m * 60, 'ブレインストーミング');
                                setChromePopover(null);
                              }}
                              className="py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-blue-500 hover:text-white font-semibold cursor-pointer"
                            >
                              {m}分
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="border-t border-slate-100 dark:border-slate-800 pt-2.5 space-y-1.5">
                        <div className="font-bold text-[10px] uppercase tracking-wider text-slate-400 flex items-center gap-1">
                          <Vote className="w-3 h-3" /> ライブ投票 (ドットボーティング)
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            startVoteSession(3, true);
                            setChromePopover(null);
                          }}
                          className="w-full py-1.5 px-2.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white font-semibold text-left cursor-pointer"
                        >
                          匿名投票を開始（1人 3票）
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            startVoteSession(5, false);
                            setChromePopover(null);
                          }}
                          className="w-full py-1.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold text-left cursor-pointer"
                        >
                          記名投票を開始（1人 5票）
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}

            {/* Comments Drawer Toggle */}
            <button
              type="button"
              onClick={() => setCommentDrawerOpen(!commentDrawerOpen)}
              className={`relative w-7 h-7 lg:w-8 lg:h-8 rounded-xl flex items-center justify-center cursor-pointer ${
                commentDrawerOpen
                  ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
                  : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
              }`}
              title="コメント"
            >
              <MessageSquare className="w-4 h-4" />
              {openCommentCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[15px] h-[15px] px-1 rounded-full bg-blue-600 text-white text-[9px] font-bold flex items-center justify-center">
                  {openCommentCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setPresentationOpen(!presentationOpen)}
              className={`w-7 h-7 lg:w-8 lg:h-8 rounded-xl flex items-center justify-center cursor-pointer ${
                presentationOpen
                  ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'
                  : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
              }`}
              title="プレゼンテーション"
            >
              <Presentation className="w-4 h-4" />
            </button>

            {isOwner && (
              <button
                type="button"
                onClick={() => setHistoryOpen(!historyOpen)}
                className={`w-7 h-7 lg:w-8 lg:h-8 rounded-xl flex items-center justify-center cursor-pointer ${
                  historyOpen
                    ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'
                    : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
                }`}
                title="バージョン履歴・タイムマシン"
              >
                <History className="w-4 h-4" />
              </button>
            )}

            {showAiButton && (
              <button
                type="button"
                onClick={() => setAiDrawerOpen(!aiDrawerOpen)}
                className={`w-7 h-7 lg:w-8 lg:h-8 rounded-xl flex items-center justify-center cursor-pointer ${
                  aiDrawerOpen
                    ? 'bg-violet-500/15 text-violet-600 dark:text-violet-400'
                    : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-violet-600 dark:text-violet-400'
                }`}
                title="Gemini AI アシスタント"
              >
                <Sparkles className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={toggleFocusMode}
              className={`w-7 h-7 lg:w-8 lg:h-8 rounded-xl flex items-center justify-center cursor-pointer ${
                focusMode
                  ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
                  : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
              }`}
              title="ディープフォーカスモード (F)"
            >
              <Eye className="w-4 h-4" />
            </button>
          </div>

          {/* Top-Right Pill B: Export / Fit / Share / Avatar */}
          <div className="ma-pill rounded-2xl px-1 lg:px-1.5 py-1 lg:py-1.5 flex items-center gap-0.5 lg:gap-1">
            {/* Rich Export & Print Popover */}
            {canExport && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => togglePopover('export')}
                  className="w-7 h-7 lg:w-8 lg:h-8 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
                  title="エクスポート・印刷"
                >
                  <CloudDownload className="w-4 h-4" />
                </button>

                {chromePopover === 'export' && (
                  <div className="absolute right-0 top-full mt-2 w-60 py-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl z-40 text-xs">
                    <div className="px-3.5 py-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      画像・印刷
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        setChromePopover(null);
                        const blob = await exportToPngBlob(doc, { scale: 2 });
                        triggerBlobDownload(`${safeFileBase}.png`, blob);
                      }}
                      className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                    >
                      <FileImage className="w-3.5 h-3.5 text-indigo-500" /> PNG 画像 (高解像度 2x)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setChromePopover(null);
                        const svg = exportToSvgString(doc);
                        triggerBlobDownload(
                          `${safeFileBase}.svg`,
                          new Blob([svg], { type: 'image/svg+xml' })
                        );
                      }}
                      className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                    >
                      <FileCode2 className="w-3.5 h-3.5 text-sky-500" /> SVG ベクター (.svg)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setChromePopover(null);
                        setPrintOpen(true);
                      }}
                      className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5 text-slate-600 dark:text-slate-300" /> 印刷 / PDF 保存
                    </button>

                    <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                    <div className="px-3.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      テキスト・アーカイブ
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setChromePopover(null);
                        triggerBlobDownload(
                          `${safeFileBase}.md`,
                          new Blob([exportToMarkdown(doc)], { type: 'text/markdown' })
                        );
                      }}
                      className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                    >
                      <FileText className="w-3.5 h-3.5 text-blue-500" /> Markdown (.md)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setChromePopover(null);
                        triggerBlobDownload(
                          `${safeFileBase}.mmd`,
                          new Blob([exportToMermaid(doc)], { type: 'text/plain' })
                        );
                      }}
                      className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Workflow className="w-3.5 h-3.5 text-pink-500" /> Mermaid 記法 (.mmd)
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        setChromePopover(null);
                        const blob = await exportToPortableZip(doc, mapId);
                        triggerBlobDownload(`${safeFileBase}.matelier.zip`, blob);
                      }}
                      className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Archive className="w-3.5 h-3.5 text-amber-500" /> パッケージ (.matelier.zip)
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setChromePopover(null);
                        triggerBlobDownload(
                          `${safeFileBase}.matelier.json`,
                          new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' })
                        );
                      }}
                      className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                    >
                      <FileCode2 className="w-3.5 h-3.5 text-emerald-500" /> JSON (.matelier.json)
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Quick Fit View */}
            <button
              type="button"
              onClick={() => canvasControlsRef.current?.fitView()}
              className="hidden sm:flex w-7 h-7 lg:w-8 lg:h-8 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 items-center justify-center text-slate-700 dark:text-slate-200 cursor-pointer"
              title="全体フィット (Ctrl/⌘ + Shift + H)"
            >
              <Maximize2 className="w-4 h-4" />
            </button>

            {/* Primary Blue Share Button or Shared Role Badge */}
            {isOwner ? (
              <button
                type="button"
                onClick={() => {
                  setChromePopover(null);
                  setShareTab('share');
                  setShareModalOpen(true);
                }}
                className="h-7 lg:h-8 px-2.5 lg:px-3 rounded-xl bg-[#2563eb] hover:bg-[#1d4ed8] text-white text-xs font-semibold flex items-center gap-1 shadow-sm transition cursor-pointer whitespace-nowrap"
              >
                <Share2 className="w-3.5 h-3.5 lg:hidden" />
                <span>共有する</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-80 hidden lg:inline" />
              </button>
            ) : (
              <span className="h-7 lg:h-8 px-2.5 lg:px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold flex items-center text-slate-600 dark:text-slate-300 whitespace-nowrap">
                {permission === 'editor'
                  ? '共同編集'
                  : permission === 'commenter'
                  ? 'コメント・投票'
                  : '閲覧専用'}
              </span>
            )}

            {/* User Avatar Circle */}
            <div className="relative">
              <button
                type="button"
                onClick={() => togglePopover('avatar')}
                style={{ backgroundColor: user.avatarColor || '#334155' }}
                className="w-7 h-7 lg:w-8 lg:h-8 rounded-full text-white text-xs font-bold flex items-center justify-center shadow-sm hover:opacity-90 cursor-pointer ml-0.5"
                title={user.name}
              >
                {user.name.slice(0, 1).toUpperCase()}
              </button>

              {chromePopover === 'avatar' && (
                <div className="absolute right-0 top-full mt-2 w-52 py-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl z-40 text-xs">
                  <div className="px-3.5 py-1.5 border-b border-slate-100 dark:border-slate-800">
                    <div className="font-bold truncate">{user.name}</div>
                    <div className="text-[11px] text-slate-400 truncate">{user.email}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      handleSetAppThemeWithMapSync(appTheme === 'dark' ? 'light' : 'dark');
                      setChromePopover(null);
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 mt-1 cursor-pointer"
                  >
                    {appTheme === 'dark' ? (
                      <>
                        <Sun className="w-3.5 h-3.5" /> ライトモードに切替
                      </>
                    ) : (
                      <>
                        <Moon className="w-3.5 h-3.5" /> ダークモードに切替
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleGoHome()}
                    className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
                  >
                    <Home className="w-3.5 h-3.5" /> ダッシュボードへ
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Island 4: Bottom-Right Floating Pill */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="hidden sm:flex absolute bottom-4 right-4 z-30 ma-pill rounded-2xl px-2 py-1.5 items-center gap-1 text-slate-700 dark:text-slate-200"
      >
        <div className="relative">
          <button
            type="button"
            onClick={() => togglePopover('viewSelect')}
            className="h-8 px-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <Network className="w-4 h-4 text-slate-600 dark:text-slate-300" />
            <span>{viewLabel}</span>
            <ChevronDown className="w-3.5 h-3.5 opacity-60" />
          </button>

          {chromePopover === 'viewSelect' && (
            <div className="absolute left-0 bottom-full mb-2.5 w-52 p-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl z-40 text-xs space-y-2">
              <div>
                <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  表示モード
                </div>
                {(
                  [
                    { id: 'map', label: 'マップ表示' },
                    { id: 'outline', label: 'アウトライン表示' },
                    { id: 'split', label: '分割表示（同時）' },
                  ] as Array<{ id: ViewMode; label: string }>
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setViewMode(m.id);
                      setChromePopover(null);
                    }}
                    className={`w-full px-2.5 py-1.5 rounded-xl text-left flex items-center justify-between cursor-pointer ${
                      viewMode === m.id
                        ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-300 font-semibold'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>{m.label}</span>
                    {viewMode === m.id && <Check className="w-3.5 h-3.5" />}
                  </button>
                ))}
              </div>
              <div className="border-t border-slate-100 dark:border-slate-800 pt-2">
                <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  レイアウト構造
                </div>
                {(
                  [
                    { id: 'mindmap', label: 'マインドマップ（放射）' },
                    { id: 'org', label: '組織図（上下）' },
                    { id: 'tree', label: '右展開ツリー' },
                  ] as Array<{ id: LayoutType; label: string }>
                ).map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => {
                      setLayoutType(l.id);
                      setChromePopover(null);
                    }}
                    className={`w-full px-2.5 py-1.5 rounded-xl text-left flex items-center justify-between cursor-pointer ${
                      doc.meta.layoutType === l.id
                        ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-300 font-semibold'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span>{l.label}</span>
                    {doc.meta.layoutType === l.id && <Check className="w-3.5 h-3.5" />}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />

        <button
          type="button"
          onClick={() =>
            setCamera((c) => ({ ...c, zoom: Math.max(0.15, +(c.zoom / 1.15).toFixed(2)) }))
          }
          className="w-7 h-8 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
          title="ズームアウト (-)"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setCamera((c) => ({ ...c, zoom: 1 }))}
          className="px-1.5 h-8 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold tabular-nums cursor-pointer"
          title="100%にリセット (0)"
        >
          {Math.round(camera.zoom * 100)}%
        </button>
        <button
          type="button"
          onClick={() =>
            setCamera((c) => ({ ...c, zoom: Math.min(3.5, +(c.zoom * 1.15).toFixed(2)) }))
          }
          className="w-7 h-8 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
          title="ズームイン (+)"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>

        <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />

        <div className="relative">
          <button
            type="button"
            onClick={() => togglePopover('layers')}
            className="w-8 h-8 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer"
            title="キャンバス操作・ツール"
          >
            <Layers className="w-4 h-4" />
          </button>

          {chromePopover === 'layers' && (
            <div className="absolute right-0 bottom-full mb-2.5 w-56 py-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl z-40 text-xs">
              <button
                type="button"
                onClick={() => {
                  canvasControlsRef.current?.fitView();
                  setChromePopover(null);
                }}
                className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Maximize2 className="w-3.5 h-3.5" /> 全体フィット
                </span>
                <kbd className="text-[10px] text-slate-400">⌘⇧H</kbd>
              </button>
              <button
                type="button"
                onClick={() => {
                  canvasControlsRef.current?.centerRoot();
                  setChromePopover(null);
                }}
                className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Crosshair className="w-3.5 h-3.5" /> 中心トピックへ戻る
                </span>
                <kbd className="text-[10px] text-slate-400">F6</kbd>
              </button>
              <button
                type="button"
                onClick={() => {
                  onToggleWheelMode();
                }}
                className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Mouse className="w-3.5 h-3.5" /> ホイール設定
                </span>
                <span className="text-[10px] font-semibold text-blue-600">
                  {wheelMode === 'trackpad' ? 'Trackpad' : 'Mouse'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setChromePopover(null);
                  startTutorial();
                }}
                className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
              >
                <GraduationCap className="w-3.5 h-3.5" /> チュートリアル
              </button>
              <button
                type="button"
                onClick={() => setChromePopover('help')}
                className="w-full px-3.5 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
              >
                <HelpCircle className="w-3.5 h-3.5" /> ショートカット一覧
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed bottom-16 left-1/2 -translate-x-1/2 z-50 ma-pill rounded-full px-4 py-1.5 text-xs font-semibold shadow-xl">
          {toastMsg}
        </div>
      )}

      {/* Share / Observer / Embed / Monitor Modal */}
      {isOwner && (
        <ShareModal
          mapId={mapId}
          open={shareModalOpen}
          initialTab={shareTab}
          initialMonitorCode={initialMonitorCode}
          onClose={() => setShareModalOpen(false)}
        />
      )}

      {/* Shortcuts Help Modal */}
      {chromePopover === 'help' && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/35 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setChromePopover(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl p-5 text-xs space-y-2"
          >
            <div className="flex items-center justify-between mb-2">
              <span className="font-bold text-sm">キーボードショートカット</span>
              <button
                type="button"
                onClick={() => setChromePopover(null)}
                className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex justify-between"><span>子トピック追加</span><kbd className="font-mono">Tab</kbd></div>
            <div className="flex justify-between"><span>兄弟トピック追加</span><kbd className="font-mono">Enter</kbd></div>
            <div className="flex justify-between"><span>ノード内改行</span><kbd className="font-mono">Shift+Enter</kbd></div>
            <div className="flex justify-between"><span>サブツリー開閉</span><kbd className="font-mono">Space</kbd></div>
            <div className="flex justify-between"><span>空間ナビ移動</span><kbd className="font-mono">↑ ↓ ← →</kbd></div>
            <div className="flex justify-between"><span>フローティング追加</span><kbd className="font-mono">余白ダブルクリック</kbd></div>
            <div className="flex justify-between"><span>自由位置へ移動</span><kbd className="font-mono">「...」→ 自動整列OFF後にD&amp;D</kbd></div>
            <div className="flex justify-between"><span>複数ノード選択</span><kbd className="font-mono">Shift+クリック / Shift+D&amp;D</kbd></div>
            <div className="flex justify-between"><span>関連線に中継点追加</span><kbd className="font-mono">線上をダブルクリック</kbd></div>
            <div className="flex justify-between"><span>コマンドパレット</span><kbd className="font-mono">Ctrl/⌘ + K</kbd></div>
            <div className="flex justify-between"><span>アウトライン切替</span><kbd className="font-mono">Ctrl/⌘ + \</kbd></div>
            <div className="flex justify-between"><span>中心へ戻る / 全体表示</span><kbd className="font-mono">F6 / ⌘⇧H</kbd></div>
          </div>
        </div>
      )}

      {/* Image Lightbox Modal */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-sm flex items-center justify-center p-6"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute top-5 right-5 p-2 rounded-full bg-white/10 text-white hover:bg-white/20 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="Preview"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-full rounded-xl shadow-2xl object-contain"
          />
        </div>
      )}

      <WorkshopBar voterKey={voterKey} />
      {isOwner && <MonitorHostBar />}
      <CommentDrawer authorName={user.name} authorColor={user.avatarColor || '#4f46e5'} />
      <PresentationOverlay />
      {isOwner && <HistoryModal onOpenClonedMap={(id) => void handleJumpMap(id)} />}
      {canEdit && <AiDrawer site={site} />}
      <TutorialOverlay />
      <PrintModal />
      <SearchBar onFocusNode={(id) => canvasControlsRef.current?.focusNode(id)} />
      {canEdit && <MobileQuickBar />}
      <CommandPalette
        appTheme={appTheme}
        onToggleAppTheme={() =>
          handleSetAppThemeWithMapSync(appTheme === 'dark' ? 'light' : 'dark')
        }
        onFitView={() => canvasControlsRef.current?.fitView()}
        onCenterRoot={() => canvasControlsRef.current?.centerRoot()}
        onFocusNode={(id) => canvasControlsRef.current?.focusNode(id)}
        onGoHome={() => void handleGoHome()}
      />
      <AppearanceModal appTheme={appTheme} onSetAppTheme={handleSetAppThemeWithMapSync} />
    </div>
  );
};
