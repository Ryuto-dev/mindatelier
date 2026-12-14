import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Lock, Maximize, Maximize2, Minus, Plus } from 'lucide-react';
import { ApiError, api } from '../api/client';
import { useEditorStore } from '../store/useEditorStore';
import type { MindMapDocument } from '../types/mindmap';
import { MindCanvas } from './MindCanvas';

interface EmbedViewProps {
  token: string;
}

export const EmbedView: React.FC<EmbedViewProps> = ({ token }) => {
  const [loading, setLoading] = useState(true);
  const [passwordRequired, setPasswordRequired] = useState(false);
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [doc, setDoc] = useState<MindMapDocument | null>(null);
  const camera = useEditorStore((s) => s.camera);
  const setCamera = useEditorStore((s) => s.setCamera);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controlsRef = useRef<{ fitView: () => void } | null>(null);
  const didInitialFitRef = useRef(false);

  const handleLayoutReady = useCallback((c: { fitView: () => void }) => {
    controlsRef.current = c;
    if (!didInitialFitRef.current) {
      didInitialFitRef.current = true;
      c.fitView();
    }
  }, []);

  useEffect(() => {
    setLoading(true);
    api
      .getPublicMap(token)
      .then((res) => {
        setDoc(res.map.document);
      })
      .catch((err) => {
        if (err instanceof ApiError && err.passwordRequired) {
          setPasswordRequired(true);
        } else {
          setErrorMsg(err instanceof Error ? err.message : '埋め込みマップを読み込めません。');
        }
      })
      .finally(() => setLoading(false));
  }, [token]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      const res = await api.unlockPublicMap(token, password);
      setPasswordRequired(false);
      setDoc(res.map.document);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'パスワードが正しくありません。');
    }
  };

  if (loading) {
    return (
      <div className="h-screen flex items-center justify-center bg-white text-slate-400 text-xs">
        読み込み中...
      </div>
    );
  }

  if (passwordRequired) {
    return (
      <div className="h-screen flex items-center justify-center bg-slate-50 p-4">
        <form
          onSubmit={handleUnlock}
          className="w-full max-w-xs bg-white rounded-2xl border border-slate-200 p-5 shadow-lg space-y-3 text-xs"
        >
          <div className="font-bold flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 text-emerald-500" /> 閲覧パスワード
          </div>
          {errorMsg && <div className="text-rose-500">{errorMsg}</div>}
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="パスワード"
            className="w-full px-3 py-2 rounded-lg bg-slate-100"
            required
          />
          <button
            type="submit"
            className="w-full py-2 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
          >
            表示する
          </button>
        </form>
      </div>
    );
  }

  if (errorMsg || !doc) {
    return (
      <div className="h-screen flex items-center justify-center bg-slate-50 text-rose-500 text-xs p-4">
        {errorMsg || 'マップを表示できません。'}
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative h-screen w-screen overflow-hidden bg-white">
      <MindCanvas
        wheelMode="trackpad"
        externalDoc={doc}
        readOnly
        canVote={false}
        cleanView
        attachmentUrlResolver={(attId) => api.publicAttachmentUrl(token, attId)}
        onLayoutReady={handleLayoutReady}
      />

      <div className="fixed top-2.5 left-2.5 z-30 ma-pill rounded-full px-3 py-1 text-[11px] font-bold text-slate-600">
        {doc.meta.title}
      </div>

      <div className="fixed bottom-3 right-3 z-30 ma-pill rounded-2xl p-1 flex items-center gap-0.5 text-xs">
        <button
          type="button"
          onClick={() =>
            setCamera((c) => ({ ...c, zoom: Math.max(0.2, +(c.zoom / 1.15).toFixed(2)) }))
          }
          className="w-7 h-7 rounded-xl hover:bg-slate-100 flex items-center justify-center cursor-pointer"
          title="縮小"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <span className="px-1.5 text-[11px] font-semibold tabular-nums">
          {Math.round(camera.zoom * 100)}%
        </span>
        <button
          type="button"
          onClick={() =>
            setCamera((c) => ({ ...c, zoom: Math.min(3, +(c.zoom * 1.15).toFixed(2)) }))
          }
          className="w-7 h-7 rounded-xl hover:bg-slate-100 flex items-center justify-center cursor-pointer"
          title="拡大"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => controlsRef.current?.fitView()}
          className="w-7 h-7 rounded-xl hover:bg-slate-100 flex items-center justify-center cursor-pointer"
          title="全体フィット"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => void containerRef.current?.requestFullscreen?.()}
          className="w-7 h-7 rounded-xl hover:bg-slate-100 flex items-center justify-center cursor-pointer"
          title="フルスクリーン"
        >
          <Maximize className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
