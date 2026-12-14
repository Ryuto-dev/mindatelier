import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  List,
  Maximize,
  Minimize,
  Pause,
  Play,
  Plus,
  Presentation,
  Sparkles,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { computeLayout, sortNodes } from '../engine/layout';
import { useEditorStore, type CameraState } from '../store/useEditorStore';
import type { MindMapDocument, PresentationSlide } from '../types/mindmap';
import { MindCanvas } from './MindCanvas';

function buildQuickSlides(doc: MindMapDocument): PresentationSlide[] {
  const rootId = doc.nodes['node-root'] ? 'node-root' : Object.keys(doc.nodes)[0];
  if (!rootId) return [];
  const root = doc.nodes[rootId];
  const l1 = sortNodes(Object.values(doc.nodes).filter((n) => n.parentId === rootId));

  const slides: PresentationSlide[] = [
    {
      id: 'quick-root',
      title: root.text || doc.meta.title,
      nodeIds: [rootId],
      speakerNote: root.noteMarkdown || `全体のテーマ「${root.text}」の概要を紹介します。`,
    },
  ];

  l1.forEach((child) => {
    const subIds = [child.id];
    Object.values(doc.nodes)
      .filter((n) => n.parentId === child.id)
      .forEach((gc) => subIds.push(gc.id));
    slides.push({
      id: `quick-${child.id}`,
      title: child.text,
      nodeIds: subIds,
      speakerNote: child.noteMarkdown || '',
    });
  });

  return slides;
}

export const PresentationOverlay: React.FC = () => {
  const open = useEditorStore((s) => s.presentationOpen);
  const setOpen = useEditorStore((s) => s.setPresentationOpen);
  const doc = useEditorStore((s) => s.doc);
  const permission = useEditorStore((s) => s.permission);
  const selectedNodeId = useEditorStore((s) => s.selectedNodeId);
  const activeMonitors = useEditorStore((s) => s.activeMonitors);
  const setSlides = useEditorStore((s) => s.setSlides);
  const addSlide = useEditorStore((s) => s.addSlide);
  const updateSlide = useEditorStore((s) => s.updateSlide);
  const deleteSlide = useEditorStore((s) => s.deleteSlide);
  const moveSlide = useEditorStore((s) => s.moveSlide);

  const [index, setIndex] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(true);
  const [autoPlay, setAutoPlay] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [renderCamera, setRenderCamera] = useState<CameraState>({ x: 520, y: 360, zoom: 1 });
  const currentCamRef = useRef<CameraState>({ x: 520, y: 360, zoom: 1 });
  const targetCamRef = useRef<CameraState>({ x: 520, y: 360, zoom: 1 });

  const canEdit = permission === 'owner' || permission === 'editor';
  const customSlides = doc?.slides ?? [];
  const quickSlides = useMemo(() => (doc ? buildQuickSlides(doc) : []), [doc]);
  const slides = customSlides.length > 0 ? customSlides : quickSlides;
  const usingCustom = customSlides.length > 0;
  const safeIndex = Math.max(0, Math.min(slides.length - 1, index));
  const currentSlide = slides[safeIndex] ?? null;

  const layout = useMemo(() => (doc ? computeLayout(doc, new Map()) : null), [doc]);

  useEffect(() => {
    if (open) {
      setIndex(0);
      setAutoPlay(false);
    }
  }, [open]);

  // Compute target camera for active slide
  const slideTargetCamera = useMemo<CameraState>(() => {
    if (!layout || !currentSlide) return { x: 520, y: 360, zoom: 1 };
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    currentSlide.nodeIds.forEach((nid) => {
      const ln = layout.nodes.get(nid);
      if (!ln) return;
      minX = Math.min(minX, ln.x - ln.width / 2);
      maxX = Math.max(maxX, ln.x + ln.width / 2);
      minY = Math.min(minY, ln.y - ln.height / 2);
      maxY = Math.max(maxY, ln.y + ln.height / 2);
    });

    if (!Number.isFinite(minX)) {
      return { x: window.innerWidth / 2, y: window.innerHeight / 2, zoom: 1 };
    }

    const boxW = Math.max(220, maxX - minX);
    const boxH = Math.max(120, maxY - minY);
    const availW = window.innerWidth - (sidebarOpen ? 280 : 120);
    const availH = window.innerHeight - (notesOpen ? 200 : 140);
    const zoom = Math.max(0.45, Math.min(1.35, Math.min(availW / (boxW + 120), availH / (boxH + 100))));
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const offsetX = sidebarOpen ? 120 : 0;

    return {
      x: window.innerWidth / 2 + offsetX - cx * zoom,
      y: window.innerHeight / 2 - 20 - cy * zoom,
      zoom,
    };
  }, [layout, currentSlide, sidebarOpen, notesOpen]);

  useEffect(() => {
    targetCamRef.current = slideTargetCamera;
  }, [slideTargetCamera]);

  // Sync paired Monitor screens in presentation mode
  useEffect(() => {
    if (!open || !currentSlide || activeMonitors.length === 0) return;
    for (const m of activeMonitors) {
      void api
        .controlMonitor(m.id, {
          projectionMode: 'presentation',
          spotlightNodeId: currentSlide.nodeIds[0] ?? null,
          camera: slideTargetCamera,
        })
        .catch(() => {});
    }
  }, [open, currentSlide, slideTargetCamera, activeMonitors]);

  // Smooth camera transition
  useEffect(() => {
    if (!open) return;
    let rafId = 0;
    const tick = () => {
      const cur = currentCamRef.current;
      const tgt = targetCamRef.current;
      const dx = tgt.x - cur.x;
      const dy = tgt.y - cur.y;
      const dz = tgt.zoom - cur.zoom;
      if (Math.abs(dx) > 0.35 || Math.abs(dy) > 0.35 || Math.abs(dz) > 0.002) {
        const next = {
          x: cur.x + dx * 0.14,
          y: cur.y + dy * 0.14,
          zoom: cur.zoom + dz * 0.14,
        };
        currentCamRef.current = next;
        setRenderCamera(next);
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [open]);

  // Auto-play timer
  useEffect(() => {
    if (!open || !autoPlay || slides.length <= 1) return;
    const iv = window.setInterval(() => {
      setIndex((i) => (i + 1) % slides.length);
    }, 5000);
    return () => window.clearInterval(iv);
  }, [open, autoPlay, slides.length]);

  // Keyboard navigation
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName.toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpen(false);
      } else if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        setIndex((i) => Math.min(slides.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, slides.length, setOpen]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  if (!open || !doc) return null;

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void containerRef.current?.requestFullscreen?.();
    }
  };

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-50 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 overflow-hidden select-none"
    >
      <MindCanvas
        wheelMode="trackpad"
        externalDoc={doc}
        externalCamera={renderCamera}
        readOnly
        canVote={false}
        cleanView
        disablePanZoom
      />

      {/* Top Controls Bar */}
      <div className="fixed top-4 left-4 right-4 z-50 flex items-center justify-between pointer-events-none">
        <div className="pointer-events-auto ma-pill rounded-2xl px-3.5 py-2 flex items-center gap-2.5 text-xs font-semibold shadow-xl">
          <Presentation className="w-4 h-4 text-indigo-500" />
          <span className="max-w-[200px] truncate">{currentSlide?.title || doc.meta.title}</span>
          <span className="px-2 py-0.5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 text-[10px]">
            {slides.length > 0 ? `${safeIndex + 1} / ${slides.length}` : '0 / 0'}
          </span>
          <span className="text-[10px] text-slate-400">
            {usingCustom ? 'カスタム' : 'クイック自動'}
          </span>
        </div>

        <div className="pointer-events-auto ma-pill rounded-2xl p-1.5 flex items-center gap-1 text-xs shadow-xl">
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            className={`px-2.5 py-1.5 rounded-xl font-semibold flex items-center gap-1 cursor-pointer ${
              sidebarOpen ? 'bg-blue-600 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <List className="w-3.5 h-3.5" /> スライド構成
          </button>
          <button
            type="button"
            onClick={() => setNotesOpen((v) => !v)}
            className={`px-2.5 py-1.5 rounded-xl font-semibold flex items-center gap-1 cursor-pointer ${
              notesOpen ? 'bg-indigo-500/15 text-indigo-600 dark:text-indigo-300' : 'hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <StickyNote className="w-3.5 h-3.5" /> ノート
          </button>
          <button
            type="button"
            onClick={() => setAutoPlay((v) => !v)}
            className={`p-1.5 rounded-xl cursor-pointer ${
              autoPlay ? 'bg-emerald-500 text-white' : 'hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
            title="自動再生（5秒間隔）"
          >
            {autoPlay ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-1.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            title="フルスクリーン切替"
          >
            {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="px-3 py-1.5 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-semibold flex items-center gap-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" /> 終了
          </button>
        </div>
      </div>

      {/* Left Slide Editor Sidebar */}
      {sidebarOpen && (
        <div className="fixed top-20 left-4 bottom-20 w-72 z-50 ma-pill rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden text-xs">
          <div className="p-3.5 border-b border-slate-100 dark:border-slate-800 space-y-2">
            <div className="font-bold flex items-center justify-between">
              <span>スライド一覧</span>
              {canEdit && !usingCustom && (
                <button
                  type="button"
                  onClick={() => setSlides(quickSlides)}
                  className="px-2 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" /> カスタム化
                </button>
              )}
            </div>
            {canEdit && (
              <button
                type="button"
                onClick={() => {
                  const target = selectedNodeId && doc.nodes[selectedNodeId] ? selectedNodeId : 'node-root';
                  const title = doc.nodes[target]?.text || '新規スライド';
                  if (!usingCustom) {
                    setSlides([
                      ...quickSlides,
                      { id: `sl-${Date.now()}`, title, nodeIds: [target], speakerNote: '' },
                    ]);
                  } else {
                    addSlide([target], title);
                  }
                  setIndex(slides.length);
                }}
                className="w-full py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold flex items-center justify-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> 選択ノードをスライド追加
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5">
            {slides.map((sl, i) => (
              <div
                key={sl.id}
                onClick={() => setIndex(i)}
                className={`p-2.5 rounded-xl border cursor-pointer transition ${
                  i === safeIndex
                    ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40'
                    : 'border-slate-200/80 dark:border-slate-700/80 hover:bg-slate-50 dark:hover:bg-slate-800/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold truncate">
                    {i + 1}. {sl.title || '無題スライド'}
                  </span>
                  {canEdit && usingCustom && (
                    <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => moveSlide(sl.id, -1)}
                        className="px-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        onClick={() => moveSlide(sl.id, 1)}
                        className="px-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteSlide(sl.id)}
                        className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </div>
                {canEdit && usingCustom && i === safeIndex && (
                  <textarea
                    value={sl.speakerNote ?? ''}
                    onChange={(e) => updateSlide(sl.id, { speakerNote: e.target.value })}
                    onClick={(e) => e.stopPropagation()}
                    rows={2}
                    placeholder="スピーカーノート..."
                    className="mt-2 w-full px-2 py-1 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[11px] resize-none"
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Bottom Navigation & Speaker Notes */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 flex flex-col items-center gap-2.5 max-w-xl w-[calc(100vw-32px)]">
        {notesOpen && currentSlide?.speakerNote && (
          <div className="w-full ma-pill rounded-2xl px-4 py-2.5 text-xs text-slate-700 dark:text-slate-200 shadow-xl text-center leading-relaxed">
            {currentSlide.speakerNote}
          </div>
        )}

        <div className="ma-pill rounded-full px-3 py-1.5 flex items-center gap-3 text-xs font-semibold shadow-2xl">
          <button
            type="button"
            disabled={safeIndex <= 0}
            onClick={() => setIndex((i) => Math.max(0, i - 1))}
            className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 flex items-center justify-center cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="tabular-nums min-w-[54px] text-center">
            {safeIndex + 1} / {Math.max(1, slides.length)}
          </span>
          <button
            type="button"
            disabled={safeIndex >= slides.length - 1}
            onClick={() => setIndex((i) => Math.min(slides.length - 1, i + 1))}
            className="w-8 h-8 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 flex items-center justify-center cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
