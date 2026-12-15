import React from 'react';
import { Plus, CornerDownRight, Undo2, Redo2, ChevronRight, Trash2 } from 'lucide-react';
import { useEditorStore } from '../store/useEditorStore';

export const MobileQuickBar: React.FC = () => {
  const doc = useEditorStore((s) => s.doc);
  const selectedNodeId = useEditorStore((s) => s.selectedNodeId);
  const addChild = useEditorStore((s) => s.addChild);
  const addSibling = useEditorStore((s) => s.addSibling);
  const toggleCollapse = useEditorStore((s) => s.toggleCollapse);
  const deleteNode = useEditorStore((s) => s.deleteNode);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);
  const undoLen = useEditorStore((s) => s.undoStack.length);
  const redoLen = useEditorStore((s) => s.redoStack.length);
  const canUndo = useEditorStore((s) => s.canUndo);
  const canRedo = useEditorStore((s) => s.canRedo);

  if (!doc) return null;
  const node = selectedNodeId ? doc.nodes[selectedNodeId] : null;
  const isPrimaryRoot = node ? node.parentId === null && !node.isFloating : true;

  return (
    <div className="sm:hidden fixed bottom-4 left-1/2 -translate-x-1/2 z-30 ma-glass rounded-2xl shadow-xl px-2 py-1.5 flex items-center gap-1">
      <button
        type="button"
        disabled={!node}
        onClick={() => node && addChild(node.id, true)}
        className="px-2.5 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold flex items-center gap-1 disabled:opacity-40"
      >
        <Plus className="w-3.5 h-3.5" />
        子
      </button>
      <button
        type="button"
        disabled={!node || isPrimaryRoot}
        onClick={() => node && addSibling(node.id, true)}
        className="px-2.5 py-2 rounded-xl hover:bg-slate-200/60 dark:hover:bg-slate-700/60 text-xs font-semibold flex items-center gap-1 disabled:opacity-40"
      >
        <CornerDownRight className="w-3.5 h-3.5" />
        兄弟
      </button>
      <button
        type="button"
        disabled={!node}
        onClick={() => node && toggleCollapse(node.id)}
        className="p-2 rounded-xl hover:bg-slate-200/60 dark:hover:bg-slate-700/60 disabled:opacity-40"
        title="開閉"
      >
        <ChevronRight className="w-4 h-4" />
      </button>
      <button
        type="button"
        disabled={!canUndo && undoLen === 0}
        onClick={undo}
        className="p-2 rounded-xl hover:bg-slate-200/60 dark:hover:bg-slate-700/60 disabled:opacity-30"
        title="元に戻す"
      >
        <Undo2 className="w-4 h-4" />
      </button>
      <button
        type="button"
        disabled={!canRedo && redoLen === 0}
        onClick={redo}
        className="p-2 rounded-xl hover:bg-slate-200/60 dark:hover:bg-slate-700/60 disabled:opacity-30"
        title="やり直す"
      >
        <Redo2 className="w-4 h-4" />
      </button>
      {!isPrimaryRoot && node && (
        <button
          type="button"
          onClick={() => deleteNode(node.id)}
          className="p-2 rounded-xl text-rose-500 hover:bg-rose-500/10"
          title="削除"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      )}
    </div>
  );
};
