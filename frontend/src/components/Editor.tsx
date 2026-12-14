import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Cloud,
  Command,
  Crosshair,
  Eye,
  HelpCircle,
  Layout,
  Loader2,
  Maximize2,
  Minus,
  Mouse,
  Palette,
  Plus,
  Redo2,
  RotateCcw,
  Search,
  Undo2,
} from 'lucide-react';
import { api } from '../api/client';
import { useEditorStore } from '../store/useEditorStore';
import type { LayoutType, ViewMode } from '../types/mindmap';
import { AppearanceModal } from './AppearanceModal';
import { CommandPalette } from './CommandPalette';
import { MindCanvas } from './MindCanvas';
import { MobileQuickBar } from './MobileQuickBar';
import { OutlineView } from './OutlineView';
import { SearchBar } from './SearchBar';

interface EditorProps {
  mapId: string;
  appTheme: 'light' | 'dark';
  wheelMode: 'trackpad' | 'mouse';
  onSetAppTheme: (theme: 'light' | 'dark') => void;
  onToggleWheelMode: () => void;
  onBackHome: () => void;
}

export const Editor: React.FC<EditorProps> = ({
  mapId,
  appTheme,
  wheelMode,
  onSetAppTheme,
  onToggleWheelMode,
  onBackHome,
}) => {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [helpOpen, setHelpOpen] = useState(false);

  const doc = useEditorStore((s) => s.doc);
  const viewMode = useEditorStore((s) => s.viewMode);
  const focusMode = useEditorStore((s) => s.focusMode);
  const saveStatus = useEditorStore((s) => s.saveStatus);
  const camera = useEditorStore((s) => s.camera);
  const undoLen = useEditorStore((s) => s.undoStack.length);
  const redoLen = useEditorStore((s) => s.redoStack.length);

  const loadDocument = useEditorStore((s) => s.loadDocument);
  const resetStore = useEditorStore((s) => s.resetStore);
  const flushSave = useEditorStore((s) => s.flushSave);
  const setTitle = useEditorStore((s) => s.setTitle);
  const setViewMode = useEditorStore((s) => s.setViewMode);
  const setLayoutType = useEditorStore((s) => s.setLayoutType);
  const toggleFocusMode = useEditorStore((s) => s.toggleFocusMode);
  const setSearchOpen = useEditorStore((s) => s.setSearchOpen);
  const setCommandPaletteOpen = useEditorStore((s) => s.setCommandPaletteOpen);
  const setAppearanceOpen = useEditorStore((s) => s.setAppearanceOpen);
  const setCamera = useEditorStore((s) => s.setCamera);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const resetAllManualLayouts = useEditorStore((s) => s.resetAllManualLayouts);

  const canvasControlsRef = useRef<{
    fitView: () => void;
    centerRoot: () => void;
    focusNode: (nodeId: string) => void;
  } | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError('');
    api
      .getMap(mapId)
      .then((res) => {
        if (!active) return;
        loadDocument(res.map.id, res.map.document);
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'プロジェクトの読み込みに失敗しました。');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [mapId, loadDocument]);

  // Global Cmd+K / Cmd+F / Cmd+\ shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      if (e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(!useEditorStore.getState().commandPaletteOpen);
      } else if (e.key.toLowerCase() === 'f') {
        e.preventDefault();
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

  if (loading) {
    return (
      <div className="h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-500">
        <Loader2 className="w-6 h-6 animate-spin mr-2" />
        マップを読み込んでいます...
      </div>
    );
  }

  if (loadError || !doc) {
    return (
      <div className="h-screen flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 p-6">
        <p className="text-sm text-rose-600 mb-4">{loadError || 'ドキュメントを開けませんでした。'}</p>
        <button
          type="button"
          onClick={onBackHome}
          className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold cursor-pointer"
        >
          ホームに戻る
        </button>
      </div>
    );
  }

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Main Workspace */}
      <div className="w-full h-full flex">
        {(viewMode === 'map' || viewMode === 'split') && (
          <div className={viewMode === 'split' ? 'w-1/2 h-full border-r border-slate-200 dark:border-slate-800' : 'w-full h-full'}>
            <MindCanvas
              wheelMode={wheelMode}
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

      {/* Top-Left Minimal Bar */}
      <div className="absolute top-3.5 left-3.5 z-30 flex items-center gap-2 max-w-[calc(100vw-28px)]">
        <div className="ma-glass rounded-2xl shadow-lg px-2 py-1.5 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void handleGoHome()}
            className="p-1.5 rounded-xl hover:bg-slate-200/60 dark:hover:bg-slate-700/60 cursor-pointer"
            title="ホームへ戻る"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <input
            type="text"
            value={doc.meta.title}
            onChange={(e) => setTitle(e.target.value)}
            className="bg-transparent text-sm font-bold px-1.5 py-0.5 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 w-36 sm:w-52 truncate"
          />

          <span className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] text-slate-500 dark:text-slate-400">
            {saveStatus === 'saving' ? (
              <>
                <Loader2 className="w-3 h-3 animate-spin" /> 保存中
              </>
            ) : saveStatus === 'error' ? (
              <span className="text-rose-500">保存失敗</span>
            ) : (
              <>
                <Cloud className="w-3 h-3 text-emerald-500" />
                <Check className="w-2.5 h-2.5 text-emerald-500 -ml-1" />
              </>
            )}
          </span>
        </div>

        {/* View Mode Switcher */}
        <div className="hidden md:flex ma-glass rounded-2xl shadow-lg p-1 gap-0.5">
          {(
            [
              { id: 'map', label: 'マップ' },
              { id: 'outline', label: 'アウトライン' },
              { id: 'split', label: '分割' },
            ] as Array<{ id: ViewMode; label: string }>
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => setViewMode(m.id)}
              className={`px-2.5 py-1 rounded-xl text-xs font-semibold transition cursor-pointer ${
                viewMode === m.id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-700/50'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>

        {/* Layout Selector */}
        <div className="hidden lg:flex ma-glass rounded-2xl shadow-lg px-2 py-1 items-center gap-1">
          <Layout className="w-3.5 h-3.5 text-slate-400 ml-1" />
          <select
            value={doc.meta.layoutType}
            onChange={(e) => setLayoutType(e.target.value as LayoutType)}
            className="bg-transparent text-xs font-semibold py-1 pr-1 focus:outline-none cursor-pointer"
          >
            <option value="mindmap">マインドマップ</option>
            <option value="org">組織図</option>
            <option value="tree">ツリー</option>
          </select>
          <button
            type="button"
            onClick={resetAllManualLayouts}
            className="p-1 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-700/60 text-slate-500 cursor-pointer"
            title="手動位置をリセットして自動整列"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Top-Right Minimal Bar */}
      <div className="absolute top-3.5 right-3.5 z-30 flex items-center gap-1.5">
        <div className="ma-glass rounded-2xl shadow-lg px-1.5 py-1 flex items-center gap-0.5">
          <button
            type="button"
            onClick={toggleFocusMode}
            className={`p-1.5 rounded-xl text-xs font-semibold flex items-center gap-1 cursor-pointer ${
              focusMode
                ? 'bg-indigo-600 text-white'
                : 'hover:bg-slate-200/60 dark:hover:bg-slate-700/60'
            }`}
            title="ディープフォーカスモード (F)"
          >
            <Eye className="w-4 h-4" />
            <span className="hidden sm:inline">集中</span>
          </button>

          <button
            type="button"
            onClick={() => setAppearanceOpen(true)}
            className="p-1.5 rounded-xl hover:bg-slate-200/60 dark:hover:bg-slate-700/60 cursor-pointer"
            title="アピアランス・テーマ設定"
          >
            <Palette className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="p-1.5 rounded-xl hover:bg-slate-200/60 dark:hover:bg-slate-700/60 cursor-pointer"
            title="マップ内検索 (Ctrl/⌘ + F)"
          >
            <Search className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            className="px-2 py-1.5 rounded-xl hover:bg-slate-200/60 dark:hover:bg-slate-700/60 text-xs font-semibold flex items-center gap-1 cursor-pointer"
            title="コマンドパレット (Ctrl/⌘ + K)"
          >
            <Command className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">K</span>
          </button>
        </div>
      </div>

      {/* Bottom-Left Controls (Desktop) */}
      <div className="hidden sm:flex absolute bottom-4 left-4 z-30 ma-glass rounded-2xl shadow-lg px-1.5 py-1 items-center gap-0.5">
        <button
          type="button"
          disabled={undoLen === 0}
          onClick={undo}
          className="p-1.5 rounded-xl hover:bg-slate-200/60 dark:hover:bg-slate-700/60 disabled:opacity-30 cursor-pointer"
          title="元に戻す (Ctrl/⌘ + Z)"
        >
          <Undo2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          disabled={redoLen === 0}
          onClick={redo}
          className="p-1.5 rounded-xl hover:bg-slate-200/60 dark:hover:bg-slate-700/60 disabled:opacity-30 cursor-pointer"
          title="やり直す (Ctrl/⌘ + Shift + Z)"
        >
          <Redo2 className="w-4 h-4" />
        </button>
        <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />
        <button
          type="button"
          onClick={() => setHelpOpen((v) => !v)}
          className="p-1.5 rounded-xl hover:bg-slate-200/60 dark:hover:bg-slate-700/60 cursor-pointer"
          title="ショートカット一覧"
        >
          <HelpCircle className="w-4 h-4" />
        </button>
      </div>

      {/* Bottom-Right Zoom & Camera Controls (Desktop) */}
      <div className="hidden sm:flex absolute bottom-4 right-4 z-30 ma-glass rounded-2xl shadow-lg px-1.5 py-1 items-center gap-0.5">
        <button
          type="button"
          onClick={onToggleWheelMode}
          className="px-2 py-1 rounded-xl hover:bg-slate-200/60 dark:hover:bg-slate-700/60 text-[11px] font-medium flex items-center gap-1 cursor-pointer"
          title="ホイール操作切替（トラックパッドパン / マウスズーム）"
        >
          <Mouse className="w-3.5 h-3.5" />
          {wheelMode === 'trackpad' ? 'Trackpad' : 'Mouse'}
        </button>
        <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />
        <button
          type="button"
          onClick={() =>
            setCamera((c) => ({ ...c, zoom: Math.max(0.15, +(c.zoom / 1.15).toFixed(2)) }))
          }
          className="p-1.5 rounded-xl hover:bg-slate-200/60 dark:hover:bg-slate-700/60 cursor-pointer"
          title="ズームアウト (-)"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => setCamera((c) => ({ ...c, zoom: 1 }))}
          className="px-1.5 py-1 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-700/60 text-xs font-mono tabular-nums cursor-pointer"
          title="100%にリセット (0)"
        >
          {Math.round(camera.zoom * 100)}%
        </button>
        <button
          type="button"
          onClick={() =>
            setCamera((c) => ({ ...c, zoom: Math.min(3.5, +(c.zoom * 1.15).toFixed(2)) }))
          }
          className="p-1.5 rounded-xl hover:bg-slate-200/60 dark:hover:bg-slate-700/60 cursor-pointer"
          title="ズームイン (+)"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => canvasControlsRef.current?.fitView()}
          className="p-1.5 rounded-xl hover:bg-slate-200/60 dark:hover:bg-slate-700/60 cursor-pointer"
          title="全体フィット (Ctrl/⌘ + Shift + H)"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => canvasControlsRef.current?.centerRoot()}
          className="p-1.5 rounded-xl hover:bg-slate-200/60 dark:hover:bg-slate-700/60 cursor-pointer"
          title="中心トピックへ戻る (F6)"
        >
          <Crosshair className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Help Popover */}
      {helpOpen && (
        <div
          onClick={() => setHelpOpen(false)}
          className="absolute bottom-16 left-4 z-40 w-72 ma-glass rounded-2xl shadow-2xl p-4 text-xs space-y-1.5"
        >
          <div className="font-bold text-sm mb-2">キーボードショートカット</div>
          <div className="flex justify-between"><span>子トピック追加</span><kbd className="font-mono">Tab</kbd></div>
          <div className="flex justify-between"><span>兄弟トピック追加</span><kbd className="font-mono">Enter</kbd></div>
          <div className="flex justify-between"><span>ノード内改行</span><kbd className="font-mono">Shift+Enter</kbd></div>
          <div className="flex justify-between"><span>サブツリー開閉</span><kbd className="font-mono">Space</kbd></div>
          <div className="flex justify-between"><span>空間ナビ移動</span><kbd className="font-mono">↑ ↓ ← →</kbd></div>
          <div className="flex justify-between"><span>フローティング追加</span><kbd className="font-mono">余白ダブルクリック</kbd></div>
          <div className="flex justify-between"><span>自由位置へ移動</span><kbd className="font-mono">ノードを空白へD&D</kbd></div>
          <div className="flex justify-between"><span>コマンドパレット</span><kbd className="font-mono">Ctrl/⌘ + K</kbd></div>
          <div className="flex justify-between"><span>アウトライン切替</span><kbd className="font-mono">Ctrl/⌘ + \</kbd></div>
          <div className="flex justify-between"><span>中心へ戻る / 全体表示</span><kbd className="font-mono">F6 / ⌘⇧H</kbd></div>
        </div>
      )}

      <SearchBar onFocusNode={(id) => canvasControlsRef.current?.focusNode(id)} />
      <MobileQuickBar />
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
