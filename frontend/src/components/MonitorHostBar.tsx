import React, { useEffect } from 'react';
import { EyeOff, Monitor, Pause, Pin, Play, Power, Radio } from 'lucide-react';
import { api } from '../api/client';
import { useEditorStore } from '../store/useEditorStore';
import type { ProjectionMode } from '../types/mindmap';

export const MonitorHostBar: React.FC = () => {
  const activeMonitors = useEditorStore((s) => s.activeMonitors);
  const setActiveMonitors = useEditorStore((s) => s.setActiveMonitors);
  const selectedNodeId = useEditorStore((s) => s.selectedNodeId);
  const camera = useEditorStore((s) => s.camera);

  // Throttled camera broadcast to paired monitors in follow mode
  useEffect(() => {
    const followMonitors = activeMonitors.filter((m) => m.projectionMode === 'follow' && !m.frozen);
    if (followMonitors.length === 0) return;
    const t = window.setTimeout(() => {
      for (const m of followMonitors) {
        void api.controlMonitor(m.id, { camera }).catch(() => {});
      }
    }, 180);
    return () => window.clearTimeout(t);
  }, [camera, activeMonitors]);

  if (activeMonitors.length === 0) return null;

  const primary = activeMonitors[0];

  const updateAll = async (patch: {
    projectionMode?: ProjectionMode;
    spotlightNodeId?: string | null;
    cleanView?: boolean;
    frozen?: boolean;
    blackout?: boolean;
  }) => {
    const updated = await Promise.all(
      activeMonitors.map((m) => api.controlMonitor(m.id, patch).then((r) => r.monitor))
    );
    setActiveMonitors(updated);
  };

  const disconnectAll = async () => {
    await Promise.all(activeMonitors.map((m) => api.disconnectMonitor(m.id)));
    setActiveMonitors([]);
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="fixed bottom-4 left-1/2 -translate-x-1/2 z-30 ma-pill rounded-2xl px-3 py-1.5 flex items-center gap-2 text-xs shadow-2xl"
    >
      <div className="flex items-center gap-1.5 font-bold text-emerald-600 dark:text-emerald-400">
        <Monitor className="w-3.5 h-3.5" />
        <span>投影中 ({activeMonitors.map((m) => m.code).join(', ')})</span>
      </div>

      <div className="w-px h-4 bg-slate-200 dark:bg-slate-700" />

      <button
        type="button"
        onClick={() => void updateAll({ projectionMode: 'follow', spotlightNodeId: null })}
        className={`px-2 py-1 rounded-lg font-semibold flex items-center gap-1 cursor-pointer ${
          primary.projectionMode === 'follow'
            ? 'bg-blue-600 text-white'
            : 'hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
        title="操作者の視点に追従"
      >
        <Radio className="w-3 h-3" /> 追従
      </button>

      <button
        type="button"
        onClick={() =>
          void updateAll({
            projectionMode: 'spotlight',
            spotlightNodeId: selectedNodeId ?? primary.spotlightNodeId ?? 'node-root',
          })
        }
        className={`px-2 py-1 rounded-lg font-semibold flex items-center gap-1 cursor-pointer ${
          primary.projectionMode === 'spotlight'
            ? 'bg-blue-600 text-white'
            : 'hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
        title="選択中ノードにモニター視点を固定"
      >
        <Pin className="w-3 h-3" /> 選択固定
      </button>

      <button
        type="button"
        onClick={() => void updateAll({ cleanView: !primary.cleanView })}
        className={`px-2 py-1 rounded-lg font-semibold cursor-pointer ${
          primary.cleanView
            ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300'
            : 'hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
        title="Clean View（非公開ノートや編集カーソルを隠す）"
      >
        Clean
      </button>

      <button
        type="button"
        onClick={() => void updateAll({ frozen: !primary.frozen })}
        className={`px-2 py-1 rounded-lg font-semibold flex items-center gap-1 cursor-pointer ${
          primary.frozen
            ? 'bg-amber-500 text-white'
            : 'hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
        title="モニター画面を一時停止"
      >
        {primary.frozen ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
        {primary.frozen ? '再開' : '静止'}
      </button>

      <button
        type="button"
        onClick={() => void updateAll({ blackout: !primary.blackout })}
        className={`px-2 py-1 rounded-lg font-semibold flex items-center gap-1 cursor-pointer ${
          primary.blackout
            ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
            : 'hover:bg-slate-100 dark:hover:bg-slate-800'
        }`}
        title="モニターを一時暗転"
      >
        <EyeOff className="w-3 h-3" /> 暗転
      </button>

      <button
        type="button"
        onClick={() => void disconnectAll()}
        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/15 cursor-pointer"
        title="すべてのモニターを切断"
      >
        <Power className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
