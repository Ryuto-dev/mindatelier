import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  Paintbrush,
  Type,
  FileText,
  GitBranch,
  RotateCcw,
  MoreHorizontal,
  Plus,
  CornerDownRight,
  Trash2,
  Bold,
  Italic,
  Minus,
} from 'lucide-react';
import { useEditorStore } from '../store/useEditorStore';
import type { LayoutNode } from '../engine/layout';
import type { NodeShape } from '../types/mindmap';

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

const SHAPES: Array<{ id: NodeShape; label: string }> = [
  { id: 'none', label: '枠なし' },
  { id: 'rounded', label: '角丸' },
  { id: 'pill', label: 'ピル' },
  { id: 'underline', label: '下線' },
];

type ActivePopover = 'style' | 'text' | 'note' | 'more' | null;

export const FloatingToolbar: React.FC<FloatingToolbarProps> = ({
  layoutNode,
  viewportRect,
  camera,
}) => {
  const doc = useEditorStore((s) => s.doc);
  const addChild = useEditorStore((s) => s.addChild);
  const addSibling = useEditorStore((s) => s.addSibling);
  const updateNodeStyle = useEditorStore((s) => s.updateNodeStyle);
  const updateNodeNote = useEditorStore((s) => s.updateNodeNote);
  const toggleCollapse = useEditorStore((s) => s.toggleCollapse);
  const resetNodeLayout = useEditorStore((s) => s.resetNodeLayout);
  const deleteNode = useEditorStore((s) => s.deleteNode);
  const setCommandPaletteOpen = useEditorStore((s) => s.setCommandPaletteOpen);

  const [popover, setPopover] = useState<ActivePopover>(null);
  const [noteDraft, setNoteDraft] = useState('');

  const node = doc?.nodes[layoutNode.id];
  useEffect(() => {
    setPopover(null);
    setNoteDraft(node?.noteMarkdown ?? '');
  }, [layoutNode.id]);

  if (!doc || !node) return null;

  const isPrimaryRoot = node.parentId === null && !node.isFloating;
  const hasChildren = Object.values(doc.nodes).some((n) => n.parentId === node.id);

  const screenX = layoutNode.x * camera.zoom + camera.x;
  const screenTopY = (layoutNode.y - layoutNode.height / 2) * camera.zoom + camera.y;
  const screenBottomY = (layoutNode.y + layoutNode.height / 2) * camera.zoom + camera.y;

  const toolbarHalfW = Math.min(148, Math.max(96, viewportRect.width / 2 - 12));
  const clampedX = Math.max(
    toolbarHalfW + 8,
    Math.min(viewportRect.width - toolbarHalfW - 8, screenX)
  );
  const placeBelow = screenTopY < 118;
  const top = placeBelow ? screenBottomY + 46 : screenTopY - 60;

  const currentFontSize = node.style.fontSize ?? (layoutNode.depth === 0 ? 19 : 13.5);
  const hasNote = Boolean(node.noteMarkdown?.trim());

  const togglePopover = (next: ActivePopover) => {
    setPopover((cur) => (cur === next ? null : next));
  };

  return (
    <div
      style={{
        left: `${clampedX}px`,
        top: `${Math.max(66, Math.min(viewportRect.height - 70, top))}px`,
        transform: 'translateX(-50%)',
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="absolute z-30 ma-pill rounded-2xl px-1.5 py-1 flex items-center gap-0.5 text-slate-600 dark:text-slate-300 select-none"
    >
      {/* Quick Command / AI Sparkles */}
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

      {/* Style (Background & Shape) */}
      <div className="relative">
        <button
          type="button"
          onClick={() => togglePopover('style')}
          className={`w-8 h-8 rounded-xl flex items-center justify-center cursor-pointer shrink-0 ${
            popover === 'style'
              ? 'bg-blue-500/15 text-blue-600 dark:text-blue-400'
              : 'hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
          title="塗りつぶし・ノード形状"
        >
          <Paintbrush className="w-4 h-4" />
        </button>

        {popover === 'style' && (
          <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2.5 w-60 p-3.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl z-40 space-y-3">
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
          <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2.5 w-56 p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl z-40 space-y-3">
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
          <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2.5 w-72 p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl z-40">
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

      {hasChildren && (
        <button
          type="button"
          onClick={() => toggleCollapse(node.id)}
          className="w-8 h-8 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer shrink-0"
          title="サブツリー開閉 (Space)"
        >
          <GitBranch className="w-4 h-4" />
        </button>
      )}

      {node.positionMode === 'manual' && !node.isFloating && (
        <button
          type="button"
          onClick={() => resetNodeLayout(node.id)}
          className="w-8 h-8 rounded-xl text-amber-600 hover:bg-amber-500/15 flex items-center justify-center cursor-pointer shrink-0"
          title="自動整列に戻す"
        >
          <RotateCcw className="w-4 h-4" />
        </button>
      )}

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
          <div className="absolute right-0 bottom-full mb-2.5 w-48 py-1.5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl z-40 text-xs">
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

            {node.positionMode === 'manual' && !node.isFloating && (
              <button
                type="button"
                onClick={() => {
                  setPopover(null);
                  resetNodeLayout(node.id);
                }}
                className="w-full px-3 py-2 text-left hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> 自動整列に戻す
              </button>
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
