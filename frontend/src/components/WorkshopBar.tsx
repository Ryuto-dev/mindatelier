import React, { useEffect, useRef, useState } from 'react';
import { Award, Eye, Pause, Play, RotateCcw, Timer, Vote, X } from 'lucide-react';
import { useEditorStore } from '../store/useEditorStore';
import type { MindMapDocument, SharePermission } from '../types/mindmap';

interface WorkshopBarProps {
  doc?: MindMapDocument | null;
  readOnly?: boolean;
  permission?: SharePermission;
  voterKey?: string;
}

function playFinishChime(): void {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      osc.type = 'sine';
      gain.gain.setValueAtTime(0.001, ctx.currentTime + i * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.12, ctx.currentTime + i * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.14 + 0.45);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.14);
      osc.stop(ctx.currentTime + i * 0.14 + 0.5);
    });
  } catch {
    // Ignore audio restriction
  }
}

export const WorkshopBar: React.FC<WorkshopBarProps> = ({
  doc: propDoc,
  readOnly = false,
  permission: propPerm,
  voterKey = 'local',
}) => {
  const storeDoc = useEditorStore((s) => s.doc);
  const storePerm = useEditorStore((s) => s.permission);
  const pauseTimer = useEditorStore((s) => s.pauseTimer);
  const resumeTimer = useEditorStore((s) => s.resumeTimer);
  const resetTimer = useEditorStore((s) => s.resetTimer);
  const toggleRevealVotes = useEditorStore((s) => s.toggleRevealVotes);
  const endVoteSession = useEditorStore((s) => s.endVoteSession);

  const doc = propDoc ?? storeDoc;
  const perm = propPerm ?? storePerm;
  const canManage = !readOnly && (perm === 'owner' || perm === 'editor');

  const timer = doc?.session?.timer;
  const voteSession = doc?.session?.voteSession;

  const [nowMs, setNowMs] = useState(() => Date.now());
  const chimedIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!timer?.running) return;
    const iv = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(iv);
  }, [timer?.running]);

  const remainingSec = timer
    ? timer.running && timer.endsAt
      ? Math.max(0, Math.ceil((timer.endsAt - nowMs) / 1000))
      : timer.remainingSec
    : 0;

  useEffect(() => {
    if (timer?.running && remainingSec === 0 && chimedIdRef.current !== timer.id) {
      chimedIdRef.current = timer.id;
      playFinishChime();
    }
  }, [timer?.running, timer?.id, remainingSec]);

  if (!timer && !voteSession) return null;

  const mins = String(Math.floor(remainingSec / 60)).padStart(2, '0');
  const secs = String(remainingSec % 60).padStart(2, '0');

  // Compute vote summary
  let userUsedVotes = 0;
  let totalVotes = 0;
  if (voteSession) {
    for (const [vk, nodeCounts] of Object.entries(voteSession.votes ?? {})) {
      for (const cnt of Object.values(nodeCounts ?? {})) {
        totalVotes += cnt;
        if (vk === voterKey) userUsedVotes += cnt;
      }
    }
  }

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="fixed top-16 left-1/2 -translate-x-1/2 z-30 flex flex-wrap items-center justify-center gap-2 pointer-events-auto"
    >
      {timer && (
        <div
          className={`ma-pill rounded-full px-3.5 py-1.5 flex items-center gap-2.5 text-xs shadow-lg ${
            remainingSec === 0
              ? 'ring-2 ring-rose-500 text-rose-600 dark:text-rose-400'
              : remainingSec <= 10 && timer.running
              ? 'ring-2 ring-amber-500 text-amber-600 dark:text-amber-400'
              : ''
          }`}
        >
          <Timer className="w-3.5 h-3.5 text-blue-500" />
          <span className="font-medium text-slate-500 dark:text-slate-300">
            {timer.label || 'タイマー'}
          </span>
          <span className="font-mono font-bold text-sm tabular-nums">
            {mins}:{secs}
          </span>
          {canManage && (
            <>
              <button
                type="button"
                onClick={() => (timer.running ? pauseTimer() : resumeTimer())}
                className="p-1 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                title={timer.running ? '一時停止' : '再開'}
              >
                {timer.running ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              </button>
              <button
                type="button"
                onClick={resetTimer}
                className="p-1 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 cursor-pointer"
                title="タイマー終了"
              >
                <X className="w-3 h-3" />
              </button>
            </>
          )}
        </div>
      )}

      {voteSession && voteSession.active && (
        <div className="ma-pill rounded-full px-3.5 py-1.5 flex items-center gap-2.5 text-xs shadow-lg">
          <Vote className="w-3.5 h-3.5 text-violet-500" />
          <span className="font-bold">ライブ投票</span>
          {!readOnly && (
            <span className="px-2 py-0.5 rounded-full bg-violet-500/15 text-violet-600 dark:text-violet-300 font-semibold">
              残り {Math.max(0, voteSession.maxVotesPerUser - userUsedVotes)} / {voteSession.maxVotesPerUser} 票
            </span>
          )}
          <span className="text-slate-400">計 {totalVotes} 票</span>
          {canManage && (
            <>
              <button
                type="button"
                onClick={toggleRevealVotes}
                className={`px-2 py-0.5 rounded-full font-semibold flex items-center gap-1 cursor-pointer ${
                  voteSession.revealed
                    ? 'bg-emerald-500 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {voteSession.revealed ? <Award className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                {voteSession.revealed ? '開票中' : '開票する'}
              </button>
              <button
                type="button"
                onClick={endVoteSession}
                className="p-1 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 cursor-pointer"
                title="投票を終了"
              >
                <RotateCcw className="w-3 h-3" />
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
};
