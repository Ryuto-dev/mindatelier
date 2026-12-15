import React, { useEffect, useRef, useState } from 'react';
import {
  Bold,
  CheckSquare,
  CornerDownRight,
  FileText,
  GitBranch,
  Italic,
  Link2,
  MessageSquare,
  Minus,
  MoreHorizontal,
  Paintbrush,
  Paperclip,
  Plus,
  Smile,
  Sparkles,
  Spline,
  SquareDashed,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import { api } from '../api/client';
import type { LayoutNode } from '../engine/layout';
import { findPrimaryRootId, useEditorStore } from '../store/useEditorStore';
import type { MapSummary, NodeShape } from '../types/mindmap';

interface FloatingToolbarProps {
  layoutNode: LayoutNode;
  viewportRect: DOMRect;
  camera: { x: number; y: number; zoom: number };
}

const NODE_COLORS = [
  { bg: '', text: '', label: '透明' },
  { bg: '#eff6ff', text: '#1e3a8a', label: 'ブルー' },
  { bg: '#f5f3ff', text: '#4c1d95', label: 'バイオレット' },
  { bg: '#ecfdf5', text: '#064e3b', label: 'エメラルド' },
  { bg: '#fffbeb', text: '#78350f', label: 'アンバー' },
  { bg: '#fff1f2', text: '#881337', label: 'ローズ' },
  { bg: '#f1f5f9', text: '#0f172a', label: 'スレート' },
  { bg: '#1e293b', text: '#f8fafc', label: 'ダーク' },
];

const TEXT_COLORS = ['#0f172a', '#2563eb', '#7c3aed', '#059669', '#d97706', '#e11d48', '#ffffff'];

const BOUNDARY_COLORS = [
  '#6366f1',
  '#2563eb',
  '#0ea5e9',
  '#10b981',
  '#84cc16',
  '#f59e0b',
  '#f97316',
  '#ef4444',
  '#ec4899',
  '#8b5cf6',
];

const QUICK_ICONS = [
  '⭐', '🔥', '💡', '✅', '⚠️', '🚩', '📌', '📝',
  '🚀', '🎯', '❤️', '👍', '❓', '⏰', '1️⃣', '2️⃣',
  '3️⃣', '4️⃣', '5️⃣', '✨', '🎉', '🔍', '💬', '📊',
];

const SHAPES: Array<{ id: NodeShape; label: string }> = [
  { id: 'none', label: '枠なし' },
  { id: 'rounded', label: '角丸' },
  { id: 'pill', label: 'ピル' },
  { id: 'underline', label: '下線' },
];

type ActivePopover = 'style' | 'text' | 'icons' | 'task' | 'attach' | 'note' | 'portal' | 'more' | null;

export const FloatingToolbar: React.FC<FloatingToolbarProps> = ({
  layoutNode,
  viewportRect,
  camera,
}) => {
  const mapId = useEditorStore((s) => s.mapId);
  const doc = useEditorStore((s) => s.doc);
  const addChild = useEditorStore((s) => s.addChild);
  const addSibling = useEditorStore((s) => s.addSibling);
  const updateNodeStyle = useEditorStore((s) => s.updateNodeStyle);
  const updateNodeNote = useEditorStore((s) => s.updateNodeNote);
  const toggleNodeIcon = useEditorStore((s) => s.toggleNodeIcon);
  const toggleNodeTask = useEditorStore((s) => s.toggleNodeTask);
  const setTaskDueDate = useEditorStore((s) => s.setTaskDueDate);
  const addAttachment = useEditorStore((s) => s.addAttachment);
  const removeAttachment = useEditorStore((s) => s.removeAttachment);
  const setPortalLink = useEditorStore((s) => s.setPortalLink);
  const startConnecting = useEditorStore((s) => s.startConnecting);
  const toggleBoundary = useEditorStore((s) => s.toggleBoundary);
  const startBoundaryPickMode = useEditorStore((s) => s.startBoundaryPickMode);
  const updateBoundary = useEditorStore((s) => s.updateBoundary);
  const toggleCollapse = useEditorStore((s) => s.toggleCollapse);
  const setNodePositionMode = useEditorStore((s) => s.setNodePositionMode);
  const deleteNode = useEditorStore((s) => s.deleteNode);
  const setCommandPaletteOpen = useEditorStore((s) => s.setCommandPaletteOpen);
  const comments = useEditorStore((s) => s.comments);
  const setCommentDrawerOpen = useEditorStore((s) => s.setCommentDrawerOpen);
  const selectedNodeIds = useEditorStore((s) => s.selectedNodeIds);
  const boundaryPickMode = useEditorStore((s) => s.boundaryPickMode);

  const [popover, setPopover] = useState<ActivePopover>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [uploading, setUploading] = useState(false);
  const [otherMaps, setOtherMaps] = useState<MapSummary[]>([]);
  const [portalQuery, setPortalQuery] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const node = doc?.nodes[layoutNode.id];
  useEffect(() => {
    setPopover(null);
    setNoteDraft(node?.noteMarkdown ?? '');
  }, [layoutNode.id]);

  useEffect(() => {
    if (popover === 'portal') {
      void api.listMaps({ view: 'all' }).then((res) => {
        setOtherMaps(res.maps.filter((m) => m.id !== mapId));
      });
    }
  }, [popover, mapId]);

  if (!doc || !node || selectedNodeIds.length > 1 || boundaryPickMode) return null;

  const isPrimaryRoot = node.id === findPrimaryRootId(doc);
  const hasChildren = Object.values(doc.nodes).some((n) => n.parentId === node.id);
  const existingBoundary = Object.values(doc.boundaries ?? {}).find(
    (b) => b.rootNodeId === node.id || b.nodeIds?.includes(node.id)
  );

  const screenX = layoutNode.x * camera.zoom + camera.x;
  const screenTopY = (layoutNode.y - layoutNode.height / 2) * camera.zoom + camera.y;
  const screenBottomY = (layoutNode.y + layoutNode.height / 2) * camera.zoom + camera.y;

  const toolbarHalfW = Math.min(200, Math.max(120, viewportRect.width / 2 - 12));
  const clampedX = Math.max(
    toolbarHalfW + 8,
    Math.min(viewportRect.width - toolbarHalfW - 8, screenX)
  );
  const placeBelow = screenTopY < 118;
  const top = placeBelow ? screenBottomY + 46 : screenTopY - 60;
  const clampedTop = Math.max(66, Math.min(viewportRect.height - 70, top));
  const popoverPosClass = clampedTop < 280 ? 'top-full mt-2.5' : 'bottom-full mb-2.5';

  const currentFontSize = node.style.fontSize ?? (layoutNode.depth === 0 ? 19 : 13.5);
  const hasNote = Boolean(node.noteMarkdown?.trim());
  const isAutoLayout = node.positionMode !== 'manual';

  const togglePopover = (next: ActivePopover) => {
    setPopover((cur) => (cur === next ? null : next));
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !mapId) return;
    setUploading(true);
    try {
      const res = await api.uploadAttachment(mapId, node.id, file);
      addAttachment(node.id, res.attachment);
    } catch (err) {
      window.alert(err instanceof Error ? err.message : 'アップロードに失敗しました。');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  return (
    <div
      style={{
        left: `${clampedX}px`,
        top: `${clampedTop}px`,
        transform: 'translateX(-50%)',
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="absolute z-30 ma-pill rounded-2xl px-1.5 py-1 flex items-center gap-0.5 text-slate-600 dark:text-slate-300 select-none"
    >
      {/* Quick Command / Sparkles */}
      <button
        type="button"
        onClick={() => {
          setPopover(null);
          setCommandPaletteOpen(true);
        }}
        className="w-8 h-8 rounded-xl hover:bg-violet-500/10 text-violet-500 flex items-center justify-center cursor-pointer shrink-0"
        title="コマンドパレット (Ctrl/⌘ + K)"
      >
        <Sparkles className="w-4 h-4" />
      </button>

      {/* Style (Background, Shape & Boundary) */}
      <div className="relative">
        <button
          type="button"
          onClick={() => togglePopover('style')}
          className={`w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer shrink-0 ${
            popover === 'style'
              ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
              : 'hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
          title="塗りつぶし・形状・境界線"
        >
          <Paintbrush className="w-4 h-4" />
        </button>

        {popover === 'style' && (
          <div className={`absolute left-1/2 -translate-x-1/2 ${popoverPosClass} w-64 p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl z-40 space-y-3`}>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                背景カラー
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {NODE_COLORS.map((c) => (
                  <button
                    key={c.label}
                    type="button"
                    onClick={() =>
                      updateNodeStyle(node.id, {
                        bgColor: c.bg || undefined,
                        textColor: c.text || undefined,
                      })
                    }
                    className="h-7 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-bold cursor-pointer flex items-center justify-center"
                    style={{
                      backgroundColor: c.bg || 'transparent',
                      color: c.text || 'var(--ma-text)',
                    }}
                    title={c.label}
                  >
                    {c.bg ? 'A' : '×'}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                ノード枠
              </div>
              <div className="grid grid-cols-4 gap-1">
                {SHAPES.map((sh) => (
                  <button
                    key={sh.id}
                    type="button"
                    onClick={() => updateNodeStyle(node.id, { shape: sh.id })}
                    className={`py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer ${
                      (node.style.shape ?? 'none') === sh.id
                        ? 'border-blue-500 bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-300'
                        : 'border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {sh.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="border-t border-slate-100 dark:border-slate-800 pt-2.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  グループ境界線
                </span>
                <button
                  type="button"
                  onClick={() => toggleBoundary(node.id)}
                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold cursor-pointer ${
                    existingBoundary
                      ? 'bg-indigo-600 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {existingBoundary ? '解除' : 'この枝を囲む'}
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPopover(null);
                  startBoundaryPickMode(node.id);
                }}
                className="w-full py-1.5 px-2.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-950 text-[11px] font-semibold cursor-pointer"
              >
                複数ノードを選んで囲む...
              </button>
              <div className="text-[10px] text-slate-400 leading-tight">
                ※ Shift+クリック / Shift+ドラッグでも複数選択可
              </div>
              {existingBoundary && (
                <div className="space-y-2 pt-1">
                  <input
                    type="text"
                    value={existingBoundary.label ?? ''}
                    onChange={(e) => updateBoundary(existingBoundary.id, { label: e.target.value })}
                    placeholder="境界ラベル（任意）"
                    className="w-full px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                  />
                  <div className="flex items-center gap-1 flex-wrap">
                    {BOUNDARY_COLORS.map((bc) => (
                      <button
                        key={bc}
                        type="button"
                        onClick={() => updateBoundary(existingBoundary.id, { color: bc })}
                        className="w-4 h-4 rounded-full cursor-pointer"
                        style={{ backgroundColor: bc }}
                      />
                    ))}
                    <button
                      type="button"
                      onClick={() =>
                        updateBoundary(existingBoundary.id, {
                          shape: existingBoundary.shape === 'cloud' ? 'rounded' : 'cloud',
                        })
                      }
                      className="ml-auto px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-[10px] cursor-pointer"
                    >
                      {existingBoundary.shape === 'cloud' ? '破線' : '実線'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Text Format */}
      <div className="relative">
        <button
          type="button"
          onClick={() => togglePopover('text')}
          className={`w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer shrink-0 ${
            popover === 'text'
              ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
              : 'hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
          title="文字スタイル"
        >
          <Type className="w-4 h-4" />
        </button>

        {popover === 'text' && (
          <div className={`absolute left-1/2 -translate-x-1/2 ${popoverPosClass} w-56 p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl z-40 space-y-3`}>
            <div className="flex items-center justify-between gap-1">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => updateNodeStyle(node.id, { bold: !node.style.bold })}
                  className={`p-1.5 rounded-lg cursor-pointer ${
                    node.style.bold
                      ? 'bg-blue-500/15 text-blue-600 dark:text-blue-300'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Bold className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => updateNodeStyle(node.id, { italic: !node.style.italic })}
                  className={`p-1.5 rounded-lg cursor-pointer ${
                    node.style.italic
                      ? 'bg-blue-500/15 text-blue-600 dark:text-blue-300'
                      : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Italic className="w-3.5 h-3.5" />
                </button>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    updateNodeStyle(node.id, { fontSize: Math.max(11, currentFontSize - 1.5) })
                  }
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <span className="text-xs font-mono w-7 text-center">
                  {Math.round(currentFontSize)}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    updateNodeStyle(node.id, { fontSize: Math.min(32, currentFontSize + 1.5) })
                  }
                  className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                文字カラー
              </div>
              <div className="flex items-center gap-1.5">
                {TEXT_COLORS.map((tc) => (
                  <button
                    key={tc}
                    type="button"
                    onClick={() => updateNodeStyle(node.id, { textColor: tc })}
                    className="w-5 h-5 rounded-full border border-slate-300 dark:border-slate-600 cursor-pointer"
                    style={{ backgroundColor: tc }}
                  />
                ))}
                <button
                  type="button"
                  onClick={() => updateNodeStyle(node.id, { textColor: undefined })}
                  className="ml-auto text-[10px] text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  標準
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Icons & Emojis */}
      <div className="relative">
        <button
          type="button"
          onClick={() => togglePopover('icons')}
          className={`w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer shrink-0 ${
            popover === 'icons' || (node.icons?.length ?? 0) > 0
              ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
              : 'hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
          title="アイコン・絵文字"
        >
          <Smile className="w-4 h-4" />
        </button>

        {popover === 'icons' && (
          <div className={`absolute left-1/2 -translate-x-1/2 ${popoverPosClass} w-64 p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl z-40`}>
            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
              アイコン・絵文字（クリックで切替）
            </div>
            <div className="grid grid-cols-8 gap-1">
              {QUICK_ICONS.map((ic) => {
                const active = node.icons?.includes(ic);
                return (
                  <button
                    key={ic}
                    type="button"
                    onClick={() => toggleNodeIcon(node.id, ic)}
                    className={`h-7 rounded-lg text-sm flex items-center justify-center cursor-pointer ${
                      active
                        ? 'bg-blue-500/20 ring-1 ring-blue-500'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {ic}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Task Checkbox */}
      <div className="relative">
        <button
          type="button"
          onClick={() => {
            if (!node.task) {
              toggleNodeTask(node.id);
            } else {
              togglePopover('task');
            }
          }}
          className={`w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer shrink-0 ${
            node.task
              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
              : 'hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
          title="タスクチェックボックス"
        >
          <CheckSquare className="w-4 h-4" />
        </button>

        {popover === 'task' && node.task && (
          <div className={`absolute left-1/2 -translate-x-1/2 ${popoverPosClass} w-52 p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl z-40 space-y-2.5 text-xs`}>
            <div className="font-bold text-[11px] text-slate-500">タスク設定</div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-1">期限（任意）</label>
              <input
                type="date"
                value={node.task.dueDate ?? ''}
                onChange={(e) => setTaskDueDate(node.id, e.target.value)}
                className="w-full px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                toggleNodeTask(node.id);
                setPopover(null);
              }}
              className="w-full py-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-semibold cursor-pointer"
            >
              チェックボックスを解除
            </button>
          </div>
        )}
      </div>

      {/* Attachment Upload */}
      <div className="relative">
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          onChange={handleFileChange}
        />
        <button
          type="button"
          onClick={() => togglePopover('attach')}
          className={`w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer shrink-0 ${
            popover === 'attach' || (node.attachments?.length ?? 0) > 0
              ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
              : 'hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
          title="画像・ファイル添付"
        >
          <Paperclip className="w-4 h-4" />
        </button>

        {popover === 'attach' && (
          <div className={`absolute left-1/2 -translate-x-1/2 ${popoverPosClass} w-64 p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl z-40 space-y-2.5 text-xs`}>
            <button
              type="button"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="w-full py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-3.5 h-3.5" />
              {uploading ? 'アップロード中...' : 'ファイルを選択（10MBまで）'}
            </button>
            <div className="text-[10px] text-slate-400">
              ※ ノードへのファイルD&D・画像ペースト (⌘V) でも添付できます
            </div>
            {(node.attachments ?? []).length > 0 && (
              <div className="space-y-1 max-h-32 overflow-y-auto pt-1 border-t border-slate-100 dark:border-slate-800">
                {node.attachments!.map((att) => (
                  <div key={att.id} className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="truncate">{att.name}</span>
                    <button
                      type="button"
                      onClick={() => {
                        if (mapId) void api.deleteAttachment(mapId, att.id);
                        removeAttachment(node.id, att.id);
                      }}
                      className="text-rose-500 hover:underline shrink-0 cursor-pointer"
                    >
                      削除
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Markdown Note */}
      <div className="relative">
        <button
          type="button"
          onClick={() => {
            setNoteDraft(node.noteMarkdown ?? '');
            togglePopover('note');
          }}
          className={`w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer shrink-0 ${
            popover === 'note' || hasNote
              ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
              : 'hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
          title="ノート (Markdown)"
        >
          <FileText className="w-4 h-4" />
        </button>

        {popover === 'note' && (
          <div className={`absolute left-1/2 -translate-x-1/2 ${popoverPosClass} w-72 p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl z-40`}>
            <div className="text-[11px] font-bold text-slate-500 mb-1.5 flex items-center justify-between">
              <span>ノードノート</span>
              <span className="text-[10px] font-normal text-slate-400">Markdown対応</span>
            </div>
            <textarea
              autoFocus
              rows={4}
              value={noteDraft}
              onChange={(e) => {
                setNoteDraft(e.target.value);
                updateNodeNote(node.id, e.target.value);
              }}
              placeholder="メモや補足事項を入力..."
              className="w-full p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 resize-y"
            />
          </div>
        )}
      </div>

      {/* Cross-Branch Connection */}
      <button
        type="button"
        onClick={() => {
          setPopover(null);
          startConnecting(node.id);
        }}
        className="w-8 h-8 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer shrink-0"
        title="別ノードへ関連線を繋ぐ"
      >
        <Spline className="w-4 h-4" />
      </button>

      {/* Portal Link to Another Map */}
      <div className="relative">
        <button
          type="button"
          onClick={() => togglePopover('portal')}
          className={`w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer shrink-0 ${
            popover === 'portal' || node.portalLink
              ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-400'
              : 'hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
          title="別マップへリンク"
        >
          <Link2 className="w-4 h-4" />
        </button>

        {popover === 'portal' && (
          <div className={`absolute right-0 ${popoverPosClass} w-64 p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl z-40 space-y-2 text-xs`}>
            <div className="flex items-center justify-between">
              <span className="font-bold text-[11px] text-slate-500">マップ間リンク</span>
              {node.portalLink && (
                <button
                  type="button"
                  onClick={() => {
                    setPortalLink(node.id, null);
                    setPopover(null);
                  }}
                  className="text-[10px] text-rose-500 hover:underline cursor-pointer"
                >
                  リンク解除
                </button>
              )}
            </div>
            <input
              type="text"
              value={portalQuery}
              onChange={(e) => setPortalQuery(e.target.value)}
              placeholder="リンク先プロジェクトを検索..."
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
            />
            <div className="max-h-36 overflow-y-auto space-y-1">
              {otherMaps
                .filter((m) => m.title.toLowerCase().includes(portalQuery.trim().toLowerCase()))
                .map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setPortalLink(node.id, { targetMapId: m.id, targetMapTitle: m.title });
                      setPopover(null);
                    }}
                    className={`w-full px-2.5 py-1.5 rounded-lg text-left truncate cursor-pointer ${
                      node.portalLink?.targetMapId === m.id
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 font-semibold'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {m.title}
                  </button>
                ))}
              {otherMaps.length === 0 && (
                <div className="text-[11px] text-slate-400 py-2 text-center">
                  他のプロジェクトがまだありません
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Comments Trigger */}
      <button
        type="button"
        onClick={() => {
          setPopover(null);
          setCommentDrawerOpen(true);
        }}
        className="relative w-8 h-8 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer shrink-0"
        title="コメントを開く"
      >
        <MessageSquare className="w-4 h-4" />
        {comments.filter((c) => c.nodeId === node.id && !c.resolved).length > 0 && (
          <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-blue-500" />
        )}
      </button>

      <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />

      {/* Overflow Menu */}
      <div className="relative">
        <button
          type="button"
          onClick={() => togglePopover('more')}
          className={`w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer shrink-0 ${
            popover === 'more'
              ? 'bg-slate-100 dark:bg-slate-800'
              : 'hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
          title="その他の操作"
        >
          <MoreHorizontal className="w-4 h-4" />
        </button>

        {popover === 'more' && (
          <div className={`absolute right-0 ${popoverPosClass} w-56 py-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl z-40 text-xs`}>
            <button
              type="button"
              onClick={() => {
                setPopover(null);
                addChild(node.id, true);
              }}
              className="w-full px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <Plus className="w-3.5 h-3.5" /> 子トピック追加
              </span>
              <kbd className="text-[10px] text-slate-400">Tab</kbd>
            </button>

            {!isPrimaryRoot && (
              <button
                type="button"
                onClick={() => {
                  setPopover(null);
                  addSibling(node.id, true);
                }}
                className="w-full px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <CornerDownRight className="w-3.5 h-3.5" /> 兄弟トピック追加
                </span>
                <kbd className="text-[10px] text-slate-400">Enter</kbd>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setPopover(null);
                toggleBoundary(node.id);
              }}
              className="w-full px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
            >
              <SquareDashed className="w-3.5 h-3.5" />
              {existingBoundary ? '境界線を解除' : 'この枝を境界線で囲む'}
            </button>

            <button
              type="button"
              onClick={() => {
                setPopover(null);
                startBoundaryPickMode(node.id);
              }}
              className="w-full px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 text-indigo-600 dark:text-indigo-400 font-medium cursor-pointer"
            >
              <SquareDashed className="w-3.5 h-3.5" />
              複数ノードを選んで囲む...
            </button>

            {hasChildren && (
              <button
                type="button"
                onClick={() => {
                  setPopover(null);
                  toggleCollapse(node.id);
                }}
                className="w-full px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
              >
                <GitBranch className="w-3.5 h-3.5" /> サブツリー開閉
              </button>
            )}

            {!isPrimaryRoot && !node.isFloating && (
              <div className="px-3 py-2 flex items-center justify-between gap-2 border-t border-slate-100 dark:border-slate-800 mt-1 pt-2">
                <div>
                  <div className="font-semibold text-slate-700 dark:text-slate-200">自動整列</div>
                  <div className="text-[10px] text-slate-400">
                    {isAutoLayout ? 'ON（整列優先）' : 'OFF（自由ドラッグ配置）'}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={isAutoLayout}
                  aria-label="自動整列"
                  onClick={() => setNodePositionMode(node.id, isAutoLayout ? 'manual' : 'auto')}
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
                    isAutoLayout ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${
                      isAutoLayout ? 'translate-x-4.5' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            )}

            {!isPrimaryRoot && (
              <>
                <div className="my-1 border-t border-slate-100 dark:border-slate-800" />
                <button
                  type="button"
                  onClick={() => {
                    setPopover(null);
                    deleteNode(node.id);
                  }}
                  className="w-full px-3 py-2 text-left text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-between cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Trash2 className="w-3.5 h-3.5" /> 削除
                  </span>
                  <kbd className="text-[10px] text-rose-400">Del</kbd>
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
