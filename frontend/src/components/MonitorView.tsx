import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Monitor, Pause, Wifi, WifiOff } from 'lucide-react';
import QRCode from 'qrcode';
import { api, appBasePath } from '../api/client';
import type { LayoutResult } from '../engine/layout';
import type { CameraState } from '../store/useEditorStore';
import type { MindMapDocument, ProjectionMode } from '../types/mindmap';
import { MindCanvas } from './MindCanvas';
import { WorkshopBar } from './WorkshopBar';

export const MonitorView: React.FC = () => {
  const [sessionId, setSessionId] = useState('');
  const [monitorToken, setMonitorToken] = useState('');
  const [code, setCode] = useState('');
  const [qrSvg, setQrSvg] = useState('');
  const [status, setStatus] = useState<'registering' | 'waiting' | 'paired' | 'error'>('registering');
  const [errorMsg, setErrorMsg] = useState('');

  const [doc, setDoc] = useState<MindMapDocument | null>(null);
  const [projectionMode, setProjectionMode] = useState<ProjectionMode>('follow');
  const [spotlightNodeId, setSpotlightNodeId] = useState<string | null>(null);
  const [cleanView, setCleanView] = useState(true);
  const [frozen, setFrozen] = useState(false);
  const [blackout, setBlackout] = useState(false);

  const [renderCamera, setRenderCamera] = useState<CameraState>({ x: 520, y: 360, zoom: 1 });
  const targetCameraRef = useRef<CameraState>({ x: 520, y: 360, zoom: 1 });
  const currentCameraRef = useRef<CameraState>({ x: 520, y: 360, zoom: 1 });
  const layoutGetterRef = useRef<(() => LayoutResult) | null>(null);
  const sinceSeqRef = useRef(0);

  const registerSession = useCallback(async () => {
    setStatus('registering');
    setDoc(null);
    sinceSeqRef.current = 0;
    try {
      const res = await api.registerMonitor();
      setSessionId(res.sessionId);
      setMonitorToken(res.monitorToken);
      setCode(res.code);
      setStatus('waiting');

      const pairUrl = `${window.location.origin}${appBasePath()}/pair/${res.code}`;
      try {
        const svg = await QRCode.toString(pairUrl, {
          type: 'svg',
          width: 180,
          margin: 1,
          color: { dark: '#0f172a', light: '#ffffff' },
        });
        setQrSvg(svg);
      } catch {
        setQrSvg('');
      }
    } catch (err) {
      setStatus('error');
      setErrorMsg(err instanceof Error ? err.message : 'モニター登録に失敗しました。');
    }
  }, []);

  useEffect(() => {
    void registerSession();
  }, [registerSession]);

  // Stream polling loop
  useEffect(() => {
    if (!sessionId || !monitorToken) return;
    let active = true;
    let timer: number | null = null;

    const poll = async () => {
      if (!active) return;
      try {
        const res = await api.streamMonitor(sessionId, monitorToken, sinceSeqRef.current);
        if (!active) return;

        if (res.status === 'closed') {
          void registerSession();
          return;
        }

        if (res.status === 'waiting') {
          setStatus('waiting');
          timer = window.setTimeout(poll, 1200);
          return;
        }

        setStatus('paired');
        if (typeof res.latestSeq === 'number' && res.latestSeq > sinceSeqRef.current) {
          sinceSeqRef.current = res.latestSeq;
        }

        const isFrozen = Boolean(res.frozen);
        setFrozen(isFrozen);
        setBlackout(Boolean(res.blackout));
        setCleanView(Boolean(res.cleanView ?? true));

        if (!isFrozen) {
          if (res.projectionMode) setProjectionMode(res.projectionMode);
          setSpotlightNodeId(res.spotlightNodeId ?? null);
          if (res.map?.document) {
            setDoc(res.map.document);
          }
          if ((res.projectionMode === 'follow' || res.projectionMode === 'presentation') && res.camera) {
            targetCameraRef.current = res.camera;
          } else if (res.projectionMode === 'spotlight' && res.spotlightNodeId && layoutGetterRef.current) {
            const ln = layoutGetterRef.current().nodes.get(res.spotlightNodeId);
            if (ln) {
              const zoom = 1.08;
              targetCameraRef.current = {
                x: window.innerWidth / 2 - ln.x * zoom,
                y: window.innerHeight / 2 - ln.y * zoom,
                zoom,
              };
            }
          }
        }
        timer = window.setTimeout(poll, 450);
      } catch {
        if (active) {
          timer = window.setTimeout(poll, 1600);
        }
      }
    };

    timer = window.setTimeout(poll, 500);
    return () => {
      active = false;
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [sessionId, monitorToken, registerSession]);

  // Smooth 60fps camera interpolation
  useEffect(() => {
    if (status !== 'paired') return;
    let rafId = 0;
    const step = () => {
      const cur = currentCameraRef.current;
      const tgt = targetCameraRef.current;
      const dx = tgt.x - cur.x;
      const dy = tgt.y - cur.y;
      const dz = tgt.zoom - cur.zoom;
      if (Math.abs(dx) > 0.35 || Math.abs(dy) > 0.35 || Math.abs(dz) > 0.002) {
        const next = {
          x: cur.x + dx * 0.16,
          y: cur.y + dy * 0.16,
          zoom: cur.zoom + dz * 0.16,
        };
        currentCameraRef.current = next;
        setRenderCamera(next);
      }
      rafId = window.requestAnimationFrame(step);
    };
    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [status]);

  // Recompute spotlight camera when node moves or spotlight changes
  useEffect(() => {
    if (frozen || projectionMode !== 'spotlight' || !spotlightNodeId || !layoutGetterRef.current) return;
    const ln = layoutGetterRef.current().nodes.get(spotlightNodeId);
    if (ln) {
      const zoom = 1.08;
      targetCameraRef.current = {
        x: window.innerWidth / 2 - ln.x * zoom,
        y: window.innerHeight / 2 - ln.y * zoom,
        zoom,
      };
    }
  }, [doc, projectionMode, spotlightNodeId, frozen]);

  if (blackout && status === 'paired') {
    return (
      <div className="h-screen w-screen bg-slate-950 text-slate-600 flex flex-col items-center justify-center select-none">
        <div className="w-12 h-12 rounded-2xl bg-slate-900 border border-slate-800 flex items-center justify-center mb-3">
          <Monitor className="w-6 h-6 text-slate-500" />
        </div>
        <div className="text-sm font-semibold tracking-wider text-slate-500">
          MindAtelier Monitor
        </div>
      </div>
    );
  }

  if (status === 'paired' && doc) {
    return (
      <div className="relative h-screen w-screen overflow-hidden bg-white dark:bg-slate-950 select-none">
        <MindCanvas
          wheelMode="trackpad"
          externalDoc={doc}
          externalCamera={renderCamera}
          readOnly
          canVote={false}
          cleanView={cleanView}
          disablePanZoom
          attachmentUrlResolver={(attId) =>
            api.monitorAttachmentUrl(sessionId, monitorToken, attId)
          }
          onLayoutReady={(controls) => {
            layoutGetterRef.current = controls.getLayout;
          }}
        />
        <WorkshopBar doc={doc} readOnly />

        {/* Subtle Top-Right Status Badge */}
        <div className="fixed top-3.5 right-3.5 z-40 ma-pill rounded-full px-3 py-1 flex items-center gap-2 text-[11px] font-semibold opacity-80">
          <Wifi className="w-3.5 h-3.5 text-emerald-500" />
          <span className="font-mono">{code}</span>
          {frozen && (
            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-amber-500 text-white text-[10px]">
              <Pause className="w-2.5 h-2.5" /> FREEZE
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-screen bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 text-white flex items-center justify-center p-6">
      <div className="max-w-lg w-full bg-white/10 backdrop-blur-xl border border-white/15 rounded-3xl p-8 text-center shadow-2xl space-y-6">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-200 text-xs font-semibold">
          <Monitor className="w-3.5 h-3.5" />
          MindAtelier Monitor 待機画面
        </div>

        <div className="space-y-2">
          <h1 className="text-xl font-bold">手元の端末からモニターへ接続</h1>
          <p className="text-xs text-slate-300 leading-relaxed">
            編集画面の「共有する → Monitor 投影」を開き、下の6桁コードを入力またはQRコードをスキャンしてください。
          </p>
        </div>

        {status === 'error' ? (
          <div className="p-4 rounded-2xl bg-rose-500/20 border border-rose-400/30 text-rose-200 text-xs flex flex-col items-center gap-2">
            <WifiOff className="w-5 h-5" />
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => void registerSession()}
              className="mt-1 px-4 py-1.5 rounded-xl bg-white text-slate-900 font-bold cursor-pointer"
            >
              再接続
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-5">
            <div className="px-8 py-4 rounded-2xl bg-slate-950/70 border border-white/15 font-mono text-4xl sm:text-5xl font-extrabold tracking-[0.18em] text-white shadow-inner">
              {code || '--- ---'}
            </div>

            {qrSvg && (
              <div
                className="p-3 rounded-2xl bg-white shadow-lg"
                dangerouslySetInnerHTML={{ __html: qrSvg }}
              />
            )}

            <div className="text-[11px] text-slate-400 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              接続待機中（ログイン不要・自動投影）
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
