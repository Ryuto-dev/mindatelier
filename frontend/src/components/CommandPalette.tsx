import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Plus,
  Layout,
  Maximize2,
  Crosshair,
  Eye,
  RotateCcw,
  Palette,
  Sun,
  Moon,
  Home,
  Columns,
  MapPin,
  Printer,
  GraduationCap,
  Share2,
  MessageSquare,
  Timer,
  Vote,
  Presentation,
  History,
  Sparkles,
} from 'lucide-react';
import { useEditorStore } from '../store/useEditorStore';

interface CommandPaletteProps {
  appTheme: 'light' | 'dark';
  onToggleAppTheme: () => void;
  onFitView: () => void;
  onCenterRoot: () => void;
  onFocusNode: (nodeId: string) => void;
  onGoHome: () => void;
}

interface PaletteEntry {
  id: string;
  group: string;
  label: string;
  shortcut?: string;
  icon: React.ReactNode;
  run: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  appTheme,
  onToggleAppTheme,
  onFitView,
  onCenterRoot,
  onFocusNode,
  onGoHome,
}) => {
  const open = useEditorStore((s) => s.commandPaletteOpen);
  const setOpen = useEditorStore((s) => s.setCommandPaletteOpen);
  const doc = useEditorStore((s) => s.doc);
  const permission = useEditorStore((s) => s.permission);
  const selectedNodeId = useEditorStore((s) => s.selectedNodeId);
  const addChild = useEditorStore((s) => s.addChild);
  const addSibling = useEditorStore((s) => s.addSibling);
  const addFloatingTopic = useEditorStore((s) => s.addFloatingTopic);
  const setViewMode = useEditorStore((s) => s.setViewMode);
  const setLayoutType = useEditorStore((s) => s.setLayoutType);
  const toggleFocusMode = useEditorStore((s) => s.toggleFocusMode);
  const resetAllManualLayouts = useEditorStore((s) => s.resetAllManualLayouts);
  const setAppearanceOpen = useEditorStore((s) => s.setAppearanceOpen);
  const setPrintOpen = useEditorStore((s) => s.setPrintOpen);
  const startTutorial = useEditorStore((s) => s.startTutorial);
  const setShareModalOpen = useEditorStore((s) => s.setShareModalOpen);
  const setCommentDrawerOpen = useEditorStore((s) => s.setCommentDrawerOpen);
  const startTimer = useEditorStore((s) => s.startTimer);
  const startVoteSession = useEditorStore((s) => s.startVoteSession);
  const setPresentationOpen = useEditorStore((s) => s.setPresentationOpen);
  const setHistoryOpen = useEditorStore((s) => s.setHistoryOpen);
  const setAiDrawerOpen = useEditorStore((s) => s.setAiDrawerOpen);

  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIndex(0);
    }
  }, [open]);

  const entries = useMemo<PaletteEntry[]>(() => {
    if (!doc) return [];
    const canEdit = permission === 'owner' || permission === 'editor';
    const isOwner = permission === 'owner';

    const editActions: PaletteEntry[] = canEdit
      ? [
          {
            id: 'add-child',
            group: 'ノード操作',
            label: '選択ノードに子トピックを追加',
            shortcut: 'Tab',
            icon: <Plus className="w-4 h-4" />,
            run: () => {
              if (selectedNodeId) addChild(selectedNodeId, true);
            },
          },
          {
            id: 'add-sibling',
            group: 'ノード操作',
            label: '兄弟トピックを追加',
            shortcut: 'Enter',
            icon: <Plus className="w-4 h-4" />,
            run: () => {
              if (selectedNodeId) addSibling(selectedNodeId, true);
            },
          },
          {
            id: 'add-floating',
            group: 'ノード操作',
            label: 'フローティングトピックを追加',
            icon: <MapPin className="w-4 h-4" />,
            run: () => {
              addFloatingTopic(260, -140, true);
            },
          },
        ]
      : [];

    const actions: PaletteEntry[] = [
      ...editActions,
      {
        id: 'view-map',
        group: '表示モード',
        label: 'マップ表示に切替',
        icon: <Layout className="w-4 h-4" />,
        run: () => setViewMode('map'),
      },
      {
        id: 'view-outline',
        group: '表示モード',
        label: 'アウトライン表示に切替',
        shortcut: 'Ctrl/⌘ + \\',
        icon: <Columns className="w-4 h-4" />,
        run: () => setViewMode('outline'),
      },
      {
        id: 'view-split',
        group: '表示モード',
        label: 'マップ＋アウトライン スプリット表示',
        icon: <Columns className="w-4 h-4" />,
        run: () => setViewMode('split'),
      },
      ...(canEdit
        ? [
            {
              id: 'layout-mindmap',
              group: 'レイアウト',
              label: 'レイアウト: マインドマップ（放射状）',
              icon: <Layout className="w-4 h-4" />,
              run: () => setLayoutType('mindmap'),
            },
            {
              id: 'layout-org',
              group: 'レイアウト',
              label: 'レイアウト: 組織図（トップダウン）',
              icon: <Layout className="w-4 h-4" />,
              run: () => setLayoutType('org'),
            },
            {
              id: 'layout-tree',
              group: 'レイアウト',
              label: 'レイアウト: 右展開ツリー',
              icon: <Layout className="w-4 h-4" />,
              run: () => setLayoutType('tree'),
            },
            {
              id: 'reset-layout',
              group: 'レイアウト',
              label: '手動配置をリセットして自動整列に戻す',
              icon: <RotateCcw className="w-4 h-4" />,
              run: () => resetAllManualLayouts(),
            },
          ]
        : []),
      {
        id: 'fit-view',
        group: 'カメラ・集中',
        label: 'マップ全体を画面にフィット',
        shortcut: 'Ctrl/⌘ + Shift + H',
        icon: <Maximize2 className="w-4 h-4" />,
        run: onFitView,
      },
      {
        id: 'center-root',
        group: 'カメラ・集中',
        label: '中心トピックへカメラを戻す',
        shortcut: 'F6',
        icon: <Crosshair className="w-4 h-4" />,
        run: onCenterRoot,
      },
      {
        id: 'focus-mode',
        group: 'カメラ・集中',
        label: 'ディープフォーカスモード切替',
        shortcut: 'F',
        icon: <Eye className="w-4 h-4" />,
        run: toggleFocusMode,
      },
      ...(canEdit
        ? [
            {
              id: 'appearance',
              group: '外観',
              label: 'テーマ・キャンバス背景を変更',
              icon: <Palette className="w-4 h-4" />,
              run: () => setAppearanceOpen(true),
            },
          ]
        : []),
      {
        id: 'toggle-dark',
        group: '外観',
        label: appTheme === 'dark' ? 'ライトモードへ切替' : 'ダークモードへ切替',
        icon: appTheme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />,
        run: onToggleAppTheme,
      },
      {
        id: 'print',
        group: '出力',
        label: '印刷 / PDFプレビュー',
        icon: <Printer className="w-4 h-4" />,
        run: () => setPrintOpen(true),
      },
      ...(isOwner
        ? [
            {
              id: 'share-modal',
              group: '共同編集・投影',
              label: '共有リンク・Observer・Monitor投影設定',
              icon: <Share2 className="w-4 h-4" />,
              run: () => setShareModalOpen(true),
            },
          ]
        : []),
      {
        id: 'open-comments',
        group: '共同編集・投影',
        label: 'コメントパネルを開く',
        icon: <MessageSquare className="w-4 h-4" />,
        run: () => setCommentDrawerOpen(true),
      },
      ...(canEdit
        ? [
            {
              id: 'start-timer-3m',
              group: 'ワークショップ',
              label: 'ブレストタイマー開始（3分）',
              icon: <Timer className="w-4 h-4" />,
              run: () => startTimer(180, 'ブレインストーミング'),
            },
            {
              id: 'start-vote',
              group: 'ワークショップ',
              label: 'ライブ投票を開始（1人3票）',
              icon: <Vote className="w-4 h-4" />,
              run: () => startVoteSession(3, true),
            },
          ]
        : []),
      {
        id: 'presentation',
        group: '発表・履歴・AI',
        label: 'プレゼンテーションモードを開始',
        icon: <Presentation className="w-4 h-4" />,
        run: () => setPresentationOpen(true),
      },
      ...(isOwner
        ? [
            {
              id: 'history',
              group: '発表・履歴・AI',
              label: 'バージョン履歴（タイムマシン）を開く',
              icon: <History className="w-4 h-4" />,
              run: () => setHistoryOpen(true),
            },
          ]
        : []),
      ...(canEdit
        ? [
            {
              id: 'ai-drawer',
              group: '発表・履歴・AI',
              label: 'Gemini AI アシスタントを開く',
              icon: <Sparkles className="w-4 h-4" />,
              run: () => setAiDrawerOpen(true),
            },
          ]
        : []),
      {
        id: 'tutorial',
        group: 'ヘルプ',
        label: 'クイックチュートリアルを開始',
        icon: <GraduationCap className="w-4 h-4" />,
        run: () => startTutorial(),
      },
      {
        id: 'go-home',
        group: 'ナビゲーション',
        label: 'ホーム（ダッシュボード）へ戻る',
        icon: <Home className="w-4 h-4" />,
        run: onGoHome,
      },
    ];

    const nodeEntries: PaletteEntry[] = Object.values(doc.nodes).map((n) => ({
      id: `jump-${n.id}`,
      group: 'ノードへジャンプ',
      label: n.text || '(無題ノード)',
      icon: <Search className="w-4 h-4 opacity-60" />,
      run: () => onFocusNode(n.id),
    }));

    return [...actions, ...nodeEntries];
  }, [
    doc,
    permission,
    selectedNodeId,
    appTheme,
    addChild,
    addSibling,
    addFloatingTopic,
    setViewMode,
    setLayoutType,
    toggleFocusMode,
    resetAllManualLayouts,
    setAppearanceOpen,
    setPrintOpen,
    setShareModalOpen,
    setCommentDrawerOpen,
    startTimer,
    startVoteSession,
    setPresentationOpen,
    setHistoryOpen,
    setAiDrawerOpen,
    startTutorial,
    onToggleAppTheme,
    onFitView,
    onCenterRoot,
    onFocusNode,
    onGoHome,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries.slice(0, 18);
    return entries.filter(
      (e) => e.label.toLowerCase().includes(q) || e.group.toLowerCase().includes(q)
    );
  }, [entries, query]);

  if (!open) return null;

  const execute = (entry: PaletteEntry | undefined) => {
    if (!entry) return;
    setOpen(false);
    entry.run();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-sm flex items-start justify-center pt-[14vh] p-4"
      onClick={() => setOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                setOpen(false);
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIndex((i) => Math.min(filtered.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIndex((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                execute(filtered[activeIndex]);
              }
            }}
            placeholder="コマンドやノードを検索..."
            className="flex-1 bg-transparent text-sm focus:outline-none text-slate-900 dark:text-slate-100"
          />
          <kbd className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[10px] text-slate-400">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto ma-scrollbar p-2 space-y-0.5">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">一致する項目がありません</div>
          ) : (
            filtered.map((entry, idx) => (
              <button
                key={entry.id}
                type="button"
                onMouseEnter={() => setActiveIndex(idx)}
                onClick={() => execute(entry)}
                className={`w-full px-3 py-2 rounded-xl flex items-center justify-between text-left text-xs transition cursor-pointer ${
                  idx === activeIndex
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="shrink-0">{entry.icon}</span>
                  <span className="truncate font-medium">{entry.label}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0 ml-2">
                  <span
                    className={`text-[10px] ${
                      idx === activeIndex ? 'text-indigo-200' : 'text-slate-400'
                    }`}
                  >
                    {entry.group}
                  </span>
                  {entry.shortcut && (
                    <kbd
                      className={`px-1.5 py-0.5 rounded text-[10px] ${
                        idx === activeIndex
                          ? 'bg-white/20 text-white'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                      }`}
                    >
                      {entry.shortcut}
                    </kbd>
                  )}
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
