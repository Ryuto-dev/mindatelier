import React, { useState } from 'react';
import {
  Plus,
  CornerDownRight,
  Bold,
  Italic,
  Trash2,
  Palette,
  RotateCcw,
  ChevronRight,
  Minus,
  Type,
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
  { bg: '', text: '', label: 'デフォルト' },
  { bg: '#eef2ff', text: '#312e81', label: 'インディゴ' },
  { bg: '#e0f2fe', text: '#0c4a6e', label: 'スカイ' },
  { bg: '#dcfce7', text: '#14532d', label: 'エメラルド' },
  { bg: '#fef3c7', text: '#78350f', label: 'アンバー' },
  { bg: '#ffe4e6', text: '#881337', label: 'ローズ' },
  { bg: '#f3e8ff', text: '#581c87', label: 'バイオレット' },
  { bg: '#1e293b', text: '#f8fafc', label: 'スレート' },
];

const SHAPES: Array<{ id: NodeShape; label: string }> = [
  { id: 'rounded', label: '角丸' },
  { id: 'pill', label: 'ピル' },
  { id: 'rect', label: '矩形' },
  { id: 'underline', label: '下線' },
];

export const FloatingToolbar: React.FC<FloatingToolbarProps> = ({
  layoutNode,
  viewportRect,
  camera,
}) => {
  const doc = useEditorStore((s) => s.doc);
  const addChild = useEditorStore((s) => s.addChild);
  const addSibling = useEditorStore((s) => s.addSibling);
  const updateNodeStyle = useEditorStore((s) => s.updateNodeStyle);
  const toggleCollapse = useEditorStore((s) => s.toggleCollapse);
  const resetNodeLayout = useEditorStore((s) => s.resetNodeLayout);
  const deleteNode = useEditorStore((s) => s.deleteNode);

  const [paletteOpen, setPaletteOpen] = useState(false);

  if (!doc) return null;
  const node = doc.nodes[layoutNode.id];
  if (!node) return null;

  const isPrimaryRoot = node.parentId === null && !node.isFloating;
  const hasChildren = Object.values(doc.nodes).some((n) => n.parentId === node.id);

  // Convert node top-center world coords to screen coords relative to canvas container
  const screenX = layoutNode.x * camera.zoom + camera.x;
  const screenTopY = (layoutNode.y - layoutNode.height / 2) * camera.zoom + camera.y;
  const screenBottomY = (layoutNode.y + layoutNode.height / 2) * camera.zoom + camera.y;

  const toolbarHalfW = 190;
  const clampedX = Math.max(
    toolbarHalfW + 12,
    Math.min(viewportRect.width - toolbarHalfW - 12, screenX)
  );
  const placeBelow = screenTopY < 96;
  const top = placeBelow ? screenBottomY + 12 : screenTopY - 52;

  const currentFontSize = node.style.fontSize ?? (layoutNode.depth === 0 ? 18 : 14);

  return (
    <div
      style={{
        left: `${clampedX}px`,
        top: `${Math.max(58, Math.min(viewportRect.height - 64, top))}px`,
        transform: 'translateX(-50%)',
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="absolute z-30 ma-glass rounded-2xl shadow-xl px-1.5 py-1 flex items-center gap-0.5 text-slate-700 dark:text-slate-200 select-none animate-in fade-in duration-100"
    >
      <button
        type="button"
        onClick={() => addChild(node.id, true)}
        className="px-2 py-1.5 rounded-xl hover:bg-indigo-500/15 hover:text-indigo-600 dark:hover:text-indigo-300 text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
        title="子トピックを追加 (Tab)"
      >
        <Plus className="w-3.5 h-3.5 shrink-0" />
        <span className="hidden sm:inline">子</span>
      </button>

      {!isPrimaryRoot && (
        <button
          type="button"
          onClick={() => addSibling(node.id, true)}
          className="px-2 py-1.5 rounded-xl hover:bg-indigo-500/15 hover:text-indigo-600 dark:hover:text-indigo-300 text-xs font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          title="兄弟トピックを追加 (Enter)"
        >
          <CornerDownRight className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">兄弟</span>
        </button>
      )}

      <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />

      <button
        type="button"
        onClick={() => updateNodeStyle(node.id, { bold: !node.style.bold })}
        className={`p-1.5 rounded-lg cursor-pointer ${
          node.style.bold
            ? 'bg-indigo-500/20 text-indigo-600 dark:text-indigo-300'
            : 'hover:bg-slate-200/60 dark:hover:bg-slate-700/60'
        }`}
        title="太字 (Ctrl/⌘ + B)"
      >
        <Bold className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onClick={() => updateNodeStyle(node.id, { italic: !node.style.italic })}
        className={`p-1.5 rounded-lg cursor-pointer ${
          node.style.italic
            ? 'bg-indigo-500/20 text-indigo-600 dark:text-indigo-300'
            : 'hover:bg-slate-200/60 dark:hover:bg-slate-700/60'
        }`}
        title="斜体 (Ctrl/⌘ + I)"
      >
        <Italic className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onClick={() => updateNodeStyle(node.id, { fontSize: Math.max(11, currentFontSize - 2) })}
        className="p-1.5 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-700/60 cursor-pointer"
        title="文字を小さく"
      >
        <Minus className="w-3 h-3" />
      </button>
      <span className="text-[11px] font-mono w-5 text-center opacity-70">{currentFontSize}</span>
      <button
        type="button"
        onClick={() => updateNodeStyle(node.id, { fontSize: Math.min(32, currentFontSize + 2) })}
        className="p-1.5 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-700/60 cursor-pointer"
        title="文字を大きく"
      >
        <Type className="w-3 h-3" />
      </button>

      <div className="relative">
        <button
          type="button"
          onClick={() => setPaletteOpen((v) => !v)}
          className={`p-1.5 rounded-lg cursor-pointer ${
            paletteOpen
              ? 'bg-indigo-500/20 text-indigo-600'
              : 'hover:bg-slate-200/60 dark:hover:bg-slate-700/60'
          }`}
          title="色・形状スタイル"
        >
          <Palette className="w-3.5 h-3.5" />
        </button>

        {paletteOpen && (
          <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 w-56 p-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl z-40 space-y-3">
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                カラー
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {NODE_COLORS.map((c) => (
                  <button
                    key={c.label}
                    type="button"
                    onClick={() => {
                      updateNodeStyle(node.id, {
                        bgColor: c.bg || undefined,
                        textColor: c.text || undefined,
                      });
                    }}
                    className="h-6 rounded-lg border border-slate-200 dark:border-slate-700 text-[10px] font-bold cursor-pointer flex items-center justify-center"
                    style={{
                      backgroundColor: c.bg || 'var(--ma-surface)',
                      color: c.text || 'var(--ma-text)',
                    }}
                    title={c.label}
                  >
                    A
                  </button>
                ))}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1.5">
                形状
              </div>
              <div className="grid grid-cols-4 gap-1">
                {SHAPES.map((sh) => (
                  <button
                    key={sh.id}
                    type="button"
                    onClick={() => updateNodeStyle(node.id, { shape: sh.id })}
                    className={`py-1 rounded-lg text-[11px] font-medium border cursor-pointer ${
                      (node.style.shape ?? (layoutNode.depth === 0 ? 'pill' : 'rounded')) === sh.id
                        ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300'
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

      {hasChildren && (
        <button
          type="button"
          onClick={() => toggleCollapse(node.id)}
          className="p-1.5 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-700/60 cursor-pointer"
          title="サブツリー開閉 (Space)"
        >
          <ChevronRight
            className={`w-3.5 h-3.5 transition-transform ${node.collapsed ? '' : 'rotate-90'}`}
          />
        </button>
      )}

      {node.positionMode === 'manual' && !node.isFloating && (
        <button
          type="button"
          onClick={() => resetNodeLayout(node.id)}
          className="p-1.5 rounded-lg text-amber-600 hover:bg-amber-500/15 cursor-pointer"
          title="自動整列に戻す"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      )}

      {!isPrimaryRoot && (
        <>
          <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />
          <button
            type="button"
            onClick={() => deleteNode(node.id)}
            className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/15 cursor-pointer"
            title="削除 (Delete)"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </>
      )}
    </div>
  );
};
