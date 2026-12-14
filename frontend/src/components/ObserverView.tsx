import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Compass, Eye, Lock, Maximize2 } from 'lucide-react';
import { ApiError, api } from '../api/client';
import { CollabSyncEngine } from '../engine/collabSync';
import { MindYjsSession } from '../engine/yjsBridge';
import type { CameraState } from '../store/useEditorStore';
import type { MindMapDocument, ObserverMode } from '../types/mindmap';
import { MindCanvas } from './MindCanvas';
import { WorkshopBar } from './WorkshopBar';

interface ObserverViewProps {
  token: string;
}

export const ObserverView: React.FC<ObserverViewProps> = ({ token }) => {
  const [loading, setLoading] = useState(true);
  const [passwordRequired, setPasswordRequired] = useState(false);
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const [doc, setDoc] = useState<MindMapDocument | null>(null);
  const [observerMode, setObserverMode] = useState<ObserverMode>('guided');
  const [hostCamera, setHostCamera] = useState<CameraState | null>(null);
  const [freeCamera, setFreeCamera] = useState<CameraState>({ x: 520, y: 360, zoom: 1 });
  const [followingHost, setFollowingHost] = useState(true);

  const yjsRef = useRef<MindYjsSession | null>(null);
  const syncRef = useRef<CollabSyncEngine | null>(null);
  const controlsRef = useRef<{ fitView: () => void } | null>(null);
  const didInitialFitRef = useRef(false);
  const docRef = useRef<MindMapDocument | null>(null);
  docRef.current = doc;

  const handleLayoutReady = useCallback(
    (c: { fitView: () => void }) => {
      controlsRef.current = c;
      if (!hostCamera && !didInitialFitRef.current) {
        didInitialFitRef.current = true;
        c.fitView();
      }
    },
    [hostCamera]
  );

  const initPayload = useCallback((res: Awaited<ReturnType<typeof api.getPublicMap>>) => {
    setPasswordRequired(false);
    setErrorMsg('');
    setObserverMode(res.share.observerMode);
    setFollowingHost(res.share.observerMode === 'guided');
    if (res.hostCamera) setHostCamera(res.hostCamera);

    yjsRef.current?.destroy();
    const yjs = new MindYjsSession({
      onRemoteDocChange: (next) => setDoc(next),
    });
    const initialized = yjs.initFromState(res.map.document, res.map.yjsState);
    yjsRef.current = yjs;
    setDoc(initialized);

    syncRef.current?.destroy();
    syncRef.current = new CollabSyncEngine({
      mapId: res.map.id,
      shareToken: token,
      clientId: `obs-${Math.random().toString(36).slice(2, 10)}`,
      userName: 'Observer',
      avatarColor: '#6366f1',
      initialSeq: res.map.latestSeq,
      readOnly: true,
      getState: () => ({
        doc: docRef.current,
        selectedNodeId: null,
        camera: freeCamera,
      }),
      onRemoteUpdates: (updates) => {
        for (const u of updates) yjs.applyRemoteUpdateB64(u);
      },
      onPeersChange: () => {},
      onHostCamera: (cam) => {
        if (cam) setHostCamera(cam);
      },
      onVoteSession: (vs) => {
        if (!vs || !docRef.current) return;
        const next = JSON.parse(JSON.stringify(docRef.current)) as MindMapDocument;
        if (!next.session) next.session = {};
        next.session.voteSession = vs;
        setDoc(next);
      },
    });
  }, [token]);

  useEffect(() => {
    setLoading(true);
    api
      .getPublicMap(token)
      .then((res) => initPayload(res))
      .catch((err) => {
        if (err instanceof ApiError && err.passwordRequired) {
          setPasswordRequired(true);
        } else {
          setErrorMsg(err instanceof Error ? err.message : 'リンクを開けませんでした。');
        }
      })
      .finally(() => setLoading(false));

    return () => {
      syncRef.current?.destroy();
      yjsRef.current?.destroy();
    };
  }, [token, initPayload]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      const res = await api.unlockPublicMap(token, password);
      initPayload(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'パスワードが正しくありません。');
    }
  };

  if (loading) {
    return (
      <div className="h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-500 text-sm">
        観戦画面を読み込んでいます...
      </div>
    );
  }

  if (passwordRequired) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4">
        <form
          onSubmit={handleUnlock}
          className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-6 shadow-xl space-y-4 text-xs"
        >
          <div className="flex items-center gap-2 font-bold text-sm">
            <Lock className="w-4 h-4 text-indigo-500" /> Observer 観戦パスワード
          </div>
          {errorMsg && <div className="text-rose-500">{errorMsg}</div>}
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="パスワードを入力"
            className="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800"
            required
          />
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-indigo-600 text-white font-semibold cursor-pointer"
          >
            観戦を開始
          </button>
        </form>
      </div>
    );
  }

  if (errorMsg || !doc) {
    return (
      <div className="h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-rose-500 text-sm p-6">
        {errorMsg || 'マップを表示できませんでした。'}
      </div>
    );
  }

  const isGuided = observerMode === 'guided' || followingHost;

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-white dark:bg-slate-950">
      <MindCanvas
        wheelMode="trackpad"
        externalDoc={doc}
        externalCamera={isGuided && hostCamera ? hostCamera : observerMode === 'guided' ? freeCamera : null}
        readOnly
        canVote={false}
        cleanView
        disablePanZoom={observerMode === 'guided'}
        attachmentUrlResolver={(attId) => api.publicAttachmentUrl(token, attId)}
        onLayoutReady={handleLayoutReady}
      />
      <WorkshopBar doc={doc} readOnly />

      <div className="fixed top-3.5 left-3.5 z-40 ma-pill rounded-full px-3.5 py-1.5 flex items-center gap-2 text-xs font-semibold">
        <Eye className="w-3.5 h-3.5 text-indigo-500" />
        <span className="max-w-[180px] truncate">{doc.meta.title}</span>
        <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-[10px]">
          Observer ({observerMode === 'guided' ? 'ホスト追従' : '自由閲覧'})
        </span>
      </div>

      {observerMode === 'free' && (
        <div className="fixed bottom-4 right-4 z-40 ma-pill rounded-2xl p-1.5 flex items-center gap-1 text-xs">
          {hostCamera && (
            <button
              type="button"
              onClick={() => setFollowingHost((v) => !v)}
              className={`px-3 py-1.5 rounded-xl font-semibold flex items-center gap-1.5 cursor-pointer ${
                followingHost
                  ? 'bg-indigo-600 text-white'
                  : 'hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              {followingHost ? '追従中' : 'ホスト視点へ'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setFollowingHost(false);
              controlsRef.current?.fitView();
              setFreeCamera((c) => ({ ...c }));
            }}
            className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            title="全体フィット"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};
