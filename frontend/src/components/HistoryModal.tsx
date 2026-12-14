import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BookmarkPlus, Clock, Copy, History, Loader2, Pause, Play, RotateCcw, X } from 'lucide-react';
import { api } from '../api/client';
import { useEditorStore } from '../store/useEditorStore';
import type { MindMapDocument, SnapshotSummary } from '../types/mindmap';
import { MindCanvas } from './MindCanvas';

interface HistoryModalProps {
  onOpenClonedMap: (mapId: string) => void;
}

export const HistoryModal: React.FC<HistoryModalProps> = ({ onOpenClonedMap }) => {
  const open = useEditorStore((s) => s.historyOpen);
  const setOpen = useEditorStore((s) => s.setHistoryOpen);
  const mapId = useEditorStore((s) => s.mapId);
  const replaceDocumentFromRestore = useEditorStore((s) => s.replaceDocumentFromRestore);
  const flushSave = useEditorStore((s) => s.flushSave);

  const [snapshots, setSnapshots] = useState<SnapshotSummary[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(0); // 0 = newest
  const [previewDoc, setPreviewDoc] = useState<MindMapDocument | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [checkpointSummary, setCheckpointSummary] = useState('');
  const [busyAction, setBusyAction] = useState(false);
  const fitRef = useRef<(() => void) | null>(null);
  const docCacheRef = useRef<Map<string, MindMapDocument>>(new Map());

  const loadList = useCallback(async () => {
    if (!mapId) return;
    setLoading(true);
    try {
      const res = await api.listHistory(mapId);
      setSnapshots(res.snapshots);
      setSelectedIdx(0);
    } finally {
      setLoading(false);
    }
  }, [mapId]);

  useEffect(() => {
    if (open && mapId) {
      docCacheRef.current.clear();
      setPlaying(false);
      void flushSave().then(() => loadList());
    }
  }, [open, mapId, flushSave, loadList]);

  const activeSnap = snapshots[selectedIdx] ?? null;

  useEffect(() => {
    if (!open || !mapId || !activeSnap) {
      setPreviewDoc(null);
      return;
    }
    const cached = docCacheRef.current.get(activeSnap.id);
    if (cached) {
      setPreviewDoc(cached);
      return;
    }
    let active = true;
    setLoadingPreview(true);
    api
      .getSnapshot(mapId, activeSnap.id)
      .then((res) => {
        if (!active) return;
        docCacheRef.current.set(activeSnap.id, res.snapshot.document);
        setPreviewDoc(res.snapshot.document);
      })
      .finally(() => {
        if (active) setLoadingPreview(false);
      });
    return () => {
      active = false;
    };
  }, [open, mapId, activeSnap]);

  // Chronological playback (oldest -> newest)
  useEffect(() => {
    if (!playing || snapshots.length <= 1) return;
    const iv = window.setInterval(() => {
      setSelectedIdx((cur) => {
        if (cur <= 0) {
          setPlaying(false);
          return 0;
        }
        return cur - 1;
      });
    }, 1200);
    return () => window.clearInterval(iv);
  }, [playing, snapshots.length]);

  const handleLayoutReady = useCallback((c: { fitView: () => void }) => {
    fitRef.current = c.fitView;
    c.fitView();
  }, []);

  if (!open || !mapId) return null;

  const handleCreateCheckpoint = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusyAction(true);
    try {
      await flushSave();
      await api.createCheckpoint(mapId, checkpointSummary.trim() || '手動チェックポイント');
      setCheckpointSummary('');
      await loadList();
    } finally {
      setBusyAction(false);
    }
  };

  const handleRestore = async () => {
    if (!activeSnap) return;
    if (!window.confirm('この時点の状態を復元しますか？（現在の状態もバックアップ履歴に自動保存されます）')) {
      return;
    }
    setBusyAction(true);
    try {
      const res = await api.restoreSnapshot(mapId, activeSnap.id);
      replaceDocumentFromRestore(res.document);
      setOpen(false);
    } finally {
      setBusyAction(false);
    }
  };

  const handleClone = async () => {
    if (!activeSnap) return;
    setBusyAction(true);
    try {
      const res = await api.cloneSnapshot(mapId, activeSnap.id);
      setOpen(false);
      onOpenClonedMap(res.map.id);
    } finally {
      setBusyAction(false);
    }
  };

  // Slider value: 0 = oldest, max = newest
  const sliderVal = snapshots.length > 1 ? snapshots.length - 1 - selectedIdx : 0;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={() => setOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-6xl h-[86vh] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden text-xs"
      >
        {/* Top Bar */}
        <div className="px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <History className="w-4 h-4 text-indigo-500" />
            <h2 className="text-sm font-bold">バージョン履歴 ＆ タイムマシン</h2>
            <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold">
              {snapshots.length} 件のスナップショット
            </span>
          </div>

          <div className="flex items-center gap-2">
            {activeSnap && (
              <>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handleClone()}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" /> 別マップとして複製
                </button>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handleRestore()}
                  className="px-3.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> この時点へ復元
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Main Split */}
        <div className="flex-1 min-h-0 flex flex-col sm:flex-row">
          {/* Left Timeline List */}
          <div className="w-full sm:w-72 border-r border-slate-100 dark:border-slate-800 flex flex-col shrink-0">
            <form
              onSubmit={handleCreateCheckpoint}
              className="p-3 border-b border-slate-100 dark:border-slate-800 flex gap-1.5"
            >
              <input
                type="text"
                value={checkpointSummary}
                onChange={(e) => setCheckpointSummary(e.target.value)}
                placeholder="チェックポイント名..."
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800"
              />
              <button
                type="submit"
                disabled={busyAction}
                className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold flex items-center gap-1 cursor-pointer shrink-0"
                title="現在の状態を履歴に保存"
              >
                <BookmarkPlus className="w-3.5 h-3.5" /> 保存
              </button>
            </form>

            <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
              {loading ? (
                <div className="py-10 text-center text-slate-400">読み込み中...</div>
              ) : (
                snapshots.map((snap, i) => (
                  <button
                    key={snap.id}
                    type="button"
                    onClick={() => {
                      setPlaying(false);
                      setSelectedIdx(i);
                    }}
                    className={`w-full p-2.5 rounded-xl border text-left transition cursor-pointer ${
                      i === selectedIdx
                        ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40'
                        : 'border-slate-200/70 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold truncate">{snap.summary}</span>
                      {snap.isManual && (
                        <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-[10px] font-semibold shrink-0">
                          手動
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                      <span className="flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {new Date(snap.createdAt * 1000).toLocaleString('ja-JP', {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      <span>{snap.nodeCount} ノード</span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Right Live Preview & Timeline Scrubber */}
          <div className="flex-1 relative flex flex-col min-h-0 bg-slate-50 dark:bg-slate-950">
            <div className="flex-1 relative overflow-hidden">
              {previewDoc ? (
                <MindCanvas
                  wheelMode="trackpad"
                  externalDoc={previewDoc}
                  readOnly
                  canVote={false}
                  cleanView
                  onLayoutReady={handleLayoutReady}
                />
              ) : (
                <div className="h-full flex items-center justify-center text-slate-400">
                  {loadingPreview ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin mr-2" /> プレビュー読込中...
                    </>
                  ) : (
                    'スナップショットを選択してください'
                  )}
                </div>
              )}
            </div>

            {snapshots.length > 1 && (
              <div className="px-5 py-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    if (!playing && selectedIdx === 0) {
                      setSelectedIdx(snapshots.length - 1);
                    }
                    setPlaying((v) => !v);
                  }}
                  className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  {playing ? '一時停止' : 'タイムライン再生'}
                </button>
                <span className="text-[11px] text-slate-400 shrink-0">過去</span>
                <input
                  type="range"
                  min={0}
                  max={snapshots.length - 1}
                  value={sliderVal}
                  onChange={(e) => {
                    setPlaying(false);
                    setSelectedIdx(snapshots.length - 1 - Number(e.target.value));
                  }}
                  className="flex-1 accent-indigo-600 cursor-pointer"
                />
                <span className="text-[11px] text-slate-400 shrink-0">最新</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
