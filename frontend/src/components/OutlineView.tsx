import React, { useMemo } from 'react';
import { ChevronRight, Plus, Trash2, Sparkles } from 'lucide-react';
import { buildSafeHierarchy } from '../engine/layout';
import { useImeGuard } from '../engine/ime';
import { findPrimaryRootId, useEditorStore } from '../store/useEditorStore';
import type { MindNode } from '../types/mindmap';

interface FlatOutlineItem {
  node: MindNode;
  depth: number;
  hasChildren: boolean;
  isFloatingRoot: boolean;
}

export const OutlineView: React.FC = () => {
  const doc = useEditorStore((s) => s.doc);
  const permission = useEditorStore((s) => s.permission);
  const selectedNodeId = useEditorStore((s) => s.selectedNodeId);
  const searchQuery = useEditorStore((s) => s.searchQuery);
  const selectNode = useEditorStore((s) => s.selectNode);
  const updateNodeText = useEditorStore((s) => s.updateNodeText);
  const addChild = useEditorStore((s) => s.addChild);
  const addSibling = useEditorStore((s) => s.addSibling);
  const indentNode = useEditorStore((s) => s.indentNode);
  const outdentNode = useEditorStore((s) => s.outdentNode);
  const deleteNode = useEditorStore((s) => s.deleteNode);
  const toggleCollapse = useEditorStore((s) => s.toggleCollapse);

  const canEdit = permission === 'owner' || permission === 'editor';

  const ime = useImeGuard();

  const items = useMemo<FlatOutlineItem[]>(() => {
    if (!doc) return [];
    const { rootId, floatingRoots, childrenMap } = buildSafeHierarchy(doc);
    const list: FlatOutlineItem[] = [];

    const walk = (nodeId: string, depth: number, isFloatingRoot: boolean) => {
      const node = doc.nodes[nodeId];
      if (!node) return;
      const kids = childrenMap.get(nodeId) ?? [];
      list.push({
        node,
        depth,
        hasChildren: kids.length > 0,
        isFloatingRoot,
      });
      if (!node.collapsed) {
        kids.forEach((k) => walk(k.id, depth + 1, false));
      }
    };

    if (rootId) walk(rootId, 0, false);
    floatingRoots.forEach((f) => walk(f.id, 0, true));
    return list;
  }, [doc]);

  if (!doc) return null;

  const q = searchQuery.trim().toLowerCase();
  const primaryRootId = findPrimaryRootId(doc);

  const focusInputById = (id: string) => {
    window.requestAnimationFrame(() => {
      const el = document.querySelector<HTMLInputElement>(`[data-outline-input="${id}"]`);
      if (el) {
        el.focus();
        el.setSelectionRange(el.value.length, el.value.length);
      }
    });
  };

  const handleKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    item: FlatOutlineItem,
    index: number
  ) => {
    if (ime.isImeEvent(e)) return;

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prev = items[index - 1];
      if (prev) {
        selectNode(prev.node.id);
        focusInputById(prev.node.id);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const next = items[index + 1];
      if (next) {
        selectNode(next.node.id);
        focusInputById(next.node.id);
      }
      return;
    }

    if (!canEdit) return;

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (item.node.id !== primaryRootId && item.node.text.trim() === '') {
        deleteNode(item.node.id);
        return;
      }
      const createdId = addSibling(item.node.id, false);
      if (createdId) focusInputById(createdId);
      return;
    }

    if (e.key === 'Tab') {
      e.preventDefault();
      if (e.shiftKey) {
        outdentNode(item.node.id);
      } else if (item.node.parentId !== null) {
        indentNode(item.node.id);
      } else {
        const createdId = addChild(item.node.id, false);
        if (createdId) focusInputById(createdId);
      }
      return;
    }

    if (e.key === 'Backspace' && item.node.text === '' && item.node.id !== primaryRootId) {
      e.preventDefault();
      const prev = items[index - 1];
      deleteNode(item.node.id);
      if (prev) focusInputById(prev.node.id);
    }
  };

  return (
    <div className="h-full overflow-y-auto ma-scrollbar bg-white dark:bg-slate-900 pt-20 pb-24 px-4 sm:px-8">
      <div className="max-w-3xl mx-auto">
        <div className="mb-4 flex items-center justify-between text-xs text-slate-400">
          <span>アウトライン表示（マップとリアルタイム同期）</span>
          <span>Enter: 兄弟追加 / Tab: インデント / Shift+Tab: 階層を上げる</span>
        </div>

        <div className="space-y-1">
          {items.map((item, index) => {
            const selected = selectedNodeId === item.node.id;
            const matched = q !== '' && item.node.text.toLowerCase().includes(q);
            const isPrimaryRoot = item.node.parentId === null && !item.node.isFloating;

            return (
              <div
                key={item.node.id}
                onClick={() => selectNode(item.node.id)}
                style={{ paddingLeft: `${item.depth * 24 + 8}px` }}
                className={`group flex items-center gap-2 pr-2 py-1.5 rounded-xl transition ${
                  selected
                    ? 'bg-indigo-50/90 dark:bg-indigo-950/50 ring-1 ring-indigo-400/40'
                    : matched
                    ? 'bg-amber-50 dark:bg-amber-950/30'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                }`}
              >
                {item.hasChildren ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleCollapse(item.node.id);
                    }}
                    className="w-5 h-5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center text-slate-400 cursor-pointer shrink-0"
                  >
                    <ChevronRight
                      className={`w-3.5 h-3.5 transition-transform ${
                        item.node.collapsed ? '' : 'rotate-90'
                      }`}
                    />
                  </button>
                ) : (
                  <span className="w-5 h-5 flex items-center justify-center shrink-0">
                    {isPrimaryRoot ? (
                      <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                    ) : (
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          item.isFloatingRoot ? 'bg-amber-500' : 'bg-slate-300 dark:bg-slate-600'
                        }`}
                      />
                    )}
                  </span>
                )}

                <input
                  type="text"
                  readOnly={!canEdit}
                  data-outline-input={item.node.id}
                  value={item.node.text}
                  onFocus={() => selectNode(item.node.id)}
                  onChange={(e) => {
                    if (canEdit) updateNodeText(item.node.id, e.target.value);
                  }}
                  onBlur={() => {
                    if (!canEdit) return;
                    if (item.node.id !== primaryRootId && item.node.text.trim() === '') {
                      deleteNode(item.node.id);
                    }
                  }}
                  onCompositionStart={ime.onCompositionStart}
                  onCompositionEnd={ime.onCompositionEnd}
                  onKeyDown={(e) => handleKeyDown(e, item, index)}
                  className={`flex-1 bg-transparent border-0 focus:outline-none text-sm ${
                    isPrimaryRoot
                      ? 'text-lg font-bold text-indigo-700 dark:text-indigo-300'
                      : item.node.style.bold
                      ? 'font-semibold text-slate-900 dark:text-slate-100'
                      : 'text-slate-700 dark:text-slate-200'
                  }`}
                />

                {canEdit && (
                  <div className="opacity-0 group-hover:opacity-100 flex items-center gap-0.5 transition">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const createdId = addChild(item.node.id, false);
                        if (createdId) focusInputById(createdId);
                      }}
                      className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 hover:text-indigo-600 cursor-pointer"
                      title="子トピックを追加"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                    {!isPrimaryRoot && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteNode(item.node.id);
                        }}
                        className="p-1 rounded hover:bg-rose-100 dark:hover:bg-rose-950 text-slate-400 hover:text-rose-600 cursor-pointer"
                        title="削除"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
