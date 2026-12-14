import React, { useState } from 'react';
import { Check, CheckCircle2, MessageSquare, Send, Trash2, X } from 'lucide-react';
import { api } from '../api/client';
import { useEditorStore } from '../store/useEditorStore';

interface CommentDrawerProps {
  authorName: string;
  authorColor: string;
}

export const CommentDrawer: React.FC<CommentDrawerProps> = ({ authorName, authorColor }) => {
  const open = useEditorStore((s) => s.commentDrawerOpen);
  const setOpen = useEditorStore((s) => s.setCommentDrawerOpen);
  const mapId = useEditorStore((s) => s.mapId);
  const shareToken = useEditorStore((s) => s.shareToken);
  const permission = useEditorStore((s) => s.permission);
  const doc = useEditorStore((s) => s.doc);
  const selectedNodeId = useEditorStore((s) => s.selectedNodeId);
  const comments = useEditorStore((s) => s.comments);
  const addCommentItem = useEditorStore((s) => s.addCommentItem);
  const updateCommentItem = useEditorStore((s) => s.updateCommentItem);
  const removeCommentItem = useEditorStore((s) => s.removeCommentItem);

  const [draft, setDraft] = useState('');
  const [showResolved, setShowResolved] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (!open || !doc || !mapId) return null;

  const canComment =
    permission === 'owner' || permission === 'editor' || permission === 'commenter';
  const targetNodeId = selectedNodeId && doc.nodes[selectedNodeId] ? selectedNodeId : null;
  const targetNode = targetNodeId ? doc.nodes[targetNodeId] : null;

  const nodeComments = comments.filter((c) => {
    if (targetNodeId && c.nodeId !== targetNodeId) return false;
    if (!showResolved && c.resolved) return false;
    return true;
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetNodeId || !draft.trim() || !canComment) return;
    setSubmitting(true);
    try {
      const res = await api.createComment(
        mapId,
        {
          nodeId: targetNodeId,
          body: draft.trim(),
          authorName,
          authorColor,
        },
        shareToken
      );
      addCommentItem(res.comment);
      setDraft('');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="fixed top-16 right-3.5 bottom-16 w-80 z-30 ma-pill rounded-2xl border border-slate-200/80 dark:border-slate-700/80 shadow-2xl flex flex-col overflow-hidden text-xs"
    >
      <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2 font-bold">
          <MessageSquare className="w-4 h-4 text-blue-500" />
          <span>コメント</span>
          <span className="px-1.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[10px]">
            {nodeComments.length}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowResolved((v) => !v)}
            className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold cursor-pointer ${
              showResolved
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            解決済み表示
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {targetNode && (
        <div className="px-4 py-2 bg-slate-50/80 dark:bg-slate-800/50 border-b border-slate-100 dark:border-slate-800 text-[11px] truncate text-slate-500">
          対象ノード: <span className="font-semibold text-slate-800 dark:text-slate-200">{targetNode.text}</span>
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
        {!targetNodeId ? (
          <div className="text-center text-slate-400 py-8">ノードを選択するとコメントを表示します</div>
        ) : nodeComments.length === 0 ? (
          <div className="text-center text-slate-400 py-8">このノードへのコメントはまだありません</div>
        ) : (
          nodeComments.map((c) => (
            <div
              key={c.id}
              className={`p-3 rounded-xl border ${
                c.resolved
                  ? 'border-emerald-200/70 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20 opacity-75'
                  : 'border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900'
              } space-y-1.5`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    style={{ backgroundColor: c.authorColor }}
                    className="w-5 h-5 rounded-full text-white text-[10px] font-bold flex items-center justify-center shrink-0"
                  >
                    {c.authorName.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="font-bold truncate">{c.authorName}</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {canComment && (
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await api.updateComment(
                          mapId,
                          c.id,
                          { resolved: !c.resolved },
                          shareToken
                        );
                        updateCommentItem(res.comment);
                      }}
                      className={`p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer ${
                        c.resolved ? 'text-emerald-500' : 'text-slate-400'
                      }`}
                      title={c.resolved ? '未解決に戻す' : '解決済みにする'}
                    >
                      {c.resolved ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Check className="w-3.5 h-3.5" />}
                    </button>
                  )}
                  {(permission === 'owner' || permission === 'editor') && (
                    <button
                      type="button"
                      onClick={async () => {
                        await api.deleteComment(mapId, c.id, shareToken);
                        removeCommentItem(c.id);
                      }}
                      className="p-1 rounded text-slate-400 hover:text-rose-500 cursor-pointer"
                      title="削除"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
              <p className="whitespace-pre-wrap break-words leading-relaxed text-slate-700 dark:text-slate-200">
                {c.body}
              </p>
              <div className="text-[10px] text-slate-400">
                {new Date(c.createdAt * 1000).toLocaleString()}
              </div>
            </div>
          ))
        )}
      </div>

      {canComment && targetNodeId && (
        <form
          onSubmit={handleSubmit}
          className="p-3 border-t border-slate-100 dark:border-slate-800 flex items-end gap-2"
        >
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={2}
            placeholder="コメントを追加..."
            className="flex-1 px-2.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                void handleSubmit(e);
              }
            }}
          />
          <button
            type="submit"
            disabled={submitting || !draft.trim()}
            className="p-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white cursor-pointer shrink-0"
            title="送信 (Ctrl/⌘ + Enter)"
          >
            <Send className="w-3.5 h-3.5" />
          </button>
        </form>
      )}
    </div>
  );
};
