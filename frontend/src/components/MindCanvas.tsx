import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Check,
  ExternalLink,
  FileText,
  MessageSquare,
  Paperclip,
  Plus,
  ThumbsUp,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import {
  computeLayout,
  findSpatialNeighbor,
  type LayoutResult,
  type MeasuredSize,
} from '../engine/layout';
import { getThemeById } from '../engine/themes';
import { isGlobalImeComposing, useImeGuard } from '../engine/ime';
import { findPrimaryRootId, useEditorStore, type CameraState } from '../store/useEditorStore';
import type {
  ConnectionMarkerShape,
  ConnectionPoint,
  MindMapDocument,
  PeerPresence,
} from '../types/mindmap';
import { FloatingToolbar } from './FloatingToolbar';

interface MindCanvasProps {
  wheelMode: 'trackpad' | 'mouse';
  externalDoc?: MindMapDocument | null;
  externalCamera?: CameraState | null;
  readOnly?: boolean;
  canVote?: boolean;
  cleanView?: boolean;
  disablePanZoom?: boolean;
  voterKey?: string;
  attachmentUrlResolver?: (attId: string) => string;
  onCursorMove?: (worldX: number, worldY: number) => void;
  onOpenPortalMap?: (mapId: string) => void;
  onLayoutReady?: (controls: {
    fitView: () => void;
    centerRoot: () => void;
    focusNode: (nodeId: string) => void;
    getLayout: () => LayoutResult;
  }) => void;
}

interface DragNodeState {
  nodeId: string;
  startClientX: number;
  startClientY: number;
  curClientX: number;
  curClientY: number;
  active: boolean;
  hoverTargetId: string | null;
  origLayoutX: number;
  origLayoutY: number;
  origManualDx: number;
  origManualDy: number;
  origFloatingX: number;
  origFloatingY: number;
  isFloatingRoot: boolean;
  positionMode: 'auto' | 'manual';
}

interface MarqueeState {
  startX: number;
  startY: number;
  curX: number;
  curY: number;
}

interface DragWaypointState {
  connId: string;
  index: number;
  curX: number;
  curY: number;
}

interface ResizeNodeState {
  nodeId: string;
  startClientX: number;
  origWidth: number;
  curWidth: number;
}

const CONN_COLORS = [
  '#94a3b8',
  '#64748b',
  '#6366f1',
  '#2563eb',
  '#0ea5e9',
  '#14b8a6',
  '#10b981',
  '#84cc16',
  '#f59e0b',
  '#f97316',
  '#f43f5e',
  '#a855f7',
];

const BOUNDARY_COLORS = [
  '#6366f1',
  '#2563eb',
  '#0ea5e9',
  '#10b981',
  '#84cc16',
  '#f59e0b',
  '#f97316',
  '#ef4444',
  '#ec4899',
  '#8b5cf6',
];

const MARKER_SHAPES: Array<{ id: ConnectionMarkerShape; label: string }> = [
  { id: 'none', label: 'なし' },
  { id: 'arrow', label: '矢印' },
  { id: 'open-arrow', label: '開矢印' },
  { id: 'circle', label: '丸 ●' },
  { id: 'diamond', label: 'ひし形 ◆' },
  { id: 'bar', label: '縦線 |' },
];

function distToSegmentSq(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq < 0.0001) return wx * wx + wy * wy;
  const t = Math.max(0, Math.min(1, (wx * vx + wy * vy) / lenSq));
  const projX = ax + t * vx;
  const projY = ay + t * vy;
  const dx = px - projX;
  const dy = py - projY;
  return dx * dx + dy * dy;
}

export const MindCanvas: React.FC<MindCanvasProps> = ({
  wheelMode,
  externalDoc,
  externalCamera,
  readOnly = false,
  canVote = true,
  cleanView = false,
  disablePanZoom = false,
  voterKey = 'local',
  attachmentUrlResolver,
  onCursorMove,
  onOpenPortalMap,
  onLayoutReady,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [viewportRect, setViewportRect] = useState<DOMRect>(() => new DOMRect(0, 0, 1200, 800));
  const [measuredSizes, setMeasuredSizes] = useState<Map<string, MeasuredSize>>(() => new Map());
  const [dropFileNodeId, setDropFileNodeId] = useState<string | null>(null);

  const mapId = useEditorStore((s) => s.mapId);
  const storeDoc = useEditorStore((s) => s.doc);
  const permission = useEditorStore((s) => s.permission);
  const peers = useEditorStore((s) => s.peers);
  const comments = useEditorStore((s) => s.comments);
  const selectedNodeId = useEditorStore((s) => s.selectedNodeId);
  const selectedNodeIds = useEditorStore((s) => s.selectedNodeIds);
  const selectedConnectionId = useEditorStore((s) => s.selectedConnectionId);
  const selectedBoundaryId = useEditorStore((s) => s.selectedBoundaryId);
  const boundaryPickMode = useEditorStore((s) => s.boundaryPickMode);
  const connectingFromId = useEditorStore((s) => s.connectingFromId);
  const editingNodeId = useEditorStore((s) => s.editingNodeId);
  const initialEditText = useEditorStore((s) => s.initialEditText);
  const focusMode = useEditorStore((s) => s.focusMode);
  const searchQuery = useEditorStore((s) => s.searchQuery);
  const storeCamera = useEditorStore((s) => s.camera);

  const doc = externalDoc ?? storeDoc;
  const camera = externalCamera ?? storeCamera;
  const isViewerOnly = readOnly || (permission !== 'owner' && permission !== 'editor');
  const effectiveCanVote =
    !readOnly && canVote && (permission === 'owner' || permission === 'editor' || permission === 'commenter');

  const selectNode = useEditorStore((s) => s.selectNode);
  const toggleNodeSelection = useEditorStore((s) => s.toggleNodeSelection);
  const setSelectedNodes = useEditorStore((s) => s.setSelectedNodes);
  const selectConnection = useEditorStore((s) => s.selectConnection);
  const selectBoundary = useEditorStore((s) => s.selectBoundary);
  const cancelBoundaryPickMode = useEditorStore((s) => s.cancelBoundaryPickMode);
  const createBoundaryForNodes = useEditorStore((s) => s.createBoundaryForNodes);
  const updateBoundary = useEditorStore((s) => s.updateBoundary);
  const deleteBoundary = useEditorStore((s) => s.deleteBoundary);
  const deleteSelectedNodes = useEditorStore((s) => s.deleteSelectedNodes);
  const completeConnection = useEditorStore((s) => s.completeConnection);
  const cancelConnecting = useEditorStore((s) => s.cancelConnecting);
  const updateConnection = useEditorStore((s) => s.updateConnection);
  const deleteConnection = useEditorStore((s) => s.deleteConnection);
  const startEditing = useEditorStore((s) => s.startEditing);
  const stopEditing = useEditorStore((s) => s.stopEditing);
  const setCamera = useEditorStore((s) => s.setCamera);
  const setCommentDrawerOpen = useEditorStore((s) => s.setCommentDrawerOpen);
  const castVote = useEditorStore((s) => s.castVote);
  const addChild = useEditorStore((s) => s.addChild);
  const addSibling = useEditorStore((s) => s.addSibling);
  const addFloatingTopic = useEditorStore((s) => s.addFloatingTopic);
  const updateNodeText = useEditorStore((s) => s.updateNodeText);
  const updateNodeStyle = useEditorStore((s) => s.updateNodeStyle);
  const toggleTaskChecked = useEditorStore((s) => s.toggleTaskChecked);
  const addAttachment = useEditorStore((s) => s.addAttachment);
  const removeAttachment = useEditorStore((s) => s.removeAttachment);
  const setLightboxUrl = useEditorStore((s) => s.setLightboxUrl);
  const deleteNode = useEditorStore((s) => s.deleteNode);
  const toggleCollapse = useEditorStore((s) => s.toggleCollapse);
  const reparentNode = useEditorStore((s) => s.reparentNode);
  const setManualOffset = useEditorStore((s) => s.setManualOffset);
  const setFloatingPosition = useEditorStore((s) => s.setFloatingPosition);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);

  const ime = useImeGuard();
  const [editDraft, setEditDraft] = useState('');
  const editTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{ x: number; y: number; camX: number; camY: number } | null>(null);
  const spacePressedRef = useRef(false);
  const pinchStartRef = useRef<{ dist: number; zoom: number; midX: number; midY: number } | null>(
    null
  );
  const [dragNode, setDragNode] = useState<DragNodeState | null>(null);
  const [marquee, setMarquee] = useState<MarqueeState | null>(null);
  const [dragWaypoint, setDragWaypoint] = useState<DragWaypointState | null>(null);
  const [resizeNode, setResizeNode] = useState<ResizeNodeState | null>(null);
  const hasCenteredInitiallyRef = useRef(false);

  const wheelModeRef = useRef(wheelMode);
  wheelModeRef.current = wheelMode;
  const disablePanZoomRef = useRef(disablePanZoom);
  disablePanZoomRef.current = disablePanZoom;
  const cameraRef = useRef(camera);
  cameraRef.current = camera;

  // Track viewport size
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => setViewportRect(el.getBoundingClientRect());
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const layout: LayoutResult = useMemo(() => {
    if (!doc) {
      return {
        nodes: new Map(),
        edges: [],
        junctions: [],
        boundaries: [],
        connections: [],
        taskRollups: new Map(),
        childrenMap: new Map(),
        rootId: null,
        floatingRoots: [],
        bounds: { minX: -200, minY: -200, maxX: 200, maxY: 200 },
      };
    }
    return computeLayout(doc, measuredSizes);
  }, [doc, measuredSizes]);

  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  const centerRoot = useCallback(() => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    setCamera({
      x: rect.width / 2,
      y: rect.height / 2,
      zoom: 1,
    });
  }, [setCamera]);

  const fitView = useCallback(
    (maxZoom = 1.15) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const b = layoutRef.current.bounds;
      const contentW = Math.max(240, b.maxX - b.minX);
      const contentH = Math.max(180, b.maxY - b.minY);
      const pad = 120;
      const zoom = Math.max(
        0.2,
        Math.min(maxZoom, Math.min((rect.width - pad) / contentW, (rect.height - pad) / contentH))
      );
      const cx = (b.minX + b.maxX) / 2;
      const cy = (b.minY + b.maxY) / 2;
      setCamera({
        x: rect.width / 2 - cx * zoom,
        y: rect.height / 2 - cy * zoom,
        zoom,
      });
    },
    [setCamera]
  );

  const focusNode = useCallback(
    (nodeId: string) => {
      selectNode(nodeId);
      const ln = layoutRef.current.nodes.get(nodeId);
      const rect = containerRef.current?.getBoundingClientRect();
      if (!ln || !rect) return;
      setCamera((prev) => ({
        ...prev,
        x: rect.width / 2 - ln.x * prev.zoom,
        y: rect.height / 2 - ln.y * prev.zoom,
      }));
    },
    [selectNode, setCamera]
  );

  const onLayoutReadyRef = useRef(onLayoutReady);
  onLayoutReadyRef.current = onLayoutReady;

  useEffect(() => {
    onLayoutReadyRef.current?.({
      fitView: () => fitView(1.15),
      centerRoot,
      focusNode,
      getLayout: () => layoutRef.current,
    });
  }, [fitView, centerRoot, focusNode]);

  // Initial centering/fitting when map first loads
  useEffect(() => {
    if (!doc) {
      hasCenteredInitiallyRef.current = false;
      return;
    }
    if (!hasCenteredInitiallyRef.current && viewportRect.width > 100) {
      hasCenteredInitiallyRef.current = true;
      const b = layoutRef.current.bounds;
      const contentW = b.maxX - b.minX;
      const contentH = b.maxY - b.minY;
      if (contentW > viewportRect.width * 0.86 || contentH > viewportRect.height * 0.8) {
        fitView(1.0);
      } else {
        centerRoot();
      }
    }
  }, [doc, viewportRect.width, viewportRect.height, centerRoot, fitView]);

  // Sync draft text & focus textarea when entering edit mode
  useEffect(() => {
    if (!editingNodeId || !doc) return;
    const node = doc.nodes[editingNodeId];
    if (!node) return;
    const draft = initialEditText !== null ? initialEditText : node.text;
    setEditDraft(draft);
    window.requestAnimationFrame(() => {
      const ta = editTextareaRef.current;
      if (ta) {
        ta.focus();
        ta.setSelectionRange(ta.value.length, ta.value.length);
      }
    });
  }, [editingNodeId, initialEditText]);

  const commitEdit = useCallback(
    (exitEdit = true): boolean => {
      if (!editingNodeId) return false;
      const currentDoc = useEditorStore.getState().doc;
      const editingNode = currentDoc?.nodes[editingNodeId];
      if (!currentDoc || !editingNode) {
        stopEditing();
        return false;
      }

      const isPrimaryRoot = editingNodeId === findPrimaryRootId(currentDoc);
      if (editDraft.trim() === '') {
        if (!isPrimaryRoot) {
          deleteNode(editingNodeId);
          return false;
        }
        const fallback = editingNode.text.trim() || currentDoc.meta.title || '無題のプロジェクト';
        updateNodeText(editingNodeId, fallback);
        if (exitEdit) stopEditing();
        return true;
      }

      updateNodeText(editingNodeId, editDraft);
      if (exitEdit) stopEditing();
      return true;
    },
    [editingNodeId, editDraft, updateNodeText, deleteNode, stopEditing]
  );

  const handleUploadFilesForNode = useCallback(
    async (nodeId: string, files: FileList | File[]) => {
      if (!mapId) return;
      for (const file of Array.from(files)) {
        try {
          const res = await api.uploadAttachment(mapId, nodeId, file);
          addAttachment(nodeId, res.attachment);
        } catch (err) {
          window.alert(err instanceof Error ? err.message : 'アップロードに失敗しました。');
        }
      }
    },
    [mapId, addAttachment]
  );

  // Clipboard image paste onto selected node
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const state = useEditorStore.getState();
      if (!state.selectedNodeId || state.editingNodeId || !state.mapId) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      const files: File[] = [];
      for (const item of Array.from(items)) {
        if (item.kind === 'file') {
          const f = item.getAsFile();
          if (f) files.push(f);
        }
      }
      if (files.length > 0) {
        e.preventDefault();
        void handleUploadFilesForNode(state.selectedNodeId, files);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleUploadFilesForNode]);

  // Node size measurement observer
  const nodeMeasureRef = useCallback(
    (nodeId: string) => (el: HTMLDivElement | null) => {
      if (!el) return;
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      if (w <= 0 || h <= 0) return;
      setMeasuredSizes((prev) => {
        const cur = prev.get(nodeId);
        if (cur && Math.abs(cur.width - w) < 2 && Math.abs(cur.height - h) < 2) {
          return prev;
        }
        const next = new Map(prev);
        next.set(nodeId, { width: w, height: h });
        return next;
      });
    },
    []
  );

  // Global keyboard shortcuts
  useEffect(() => {
    if (readOnly) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spacePressedRef.current = true;
      }
      if (e.key === 'Escape') {
        const st = useEditorStore.getState();
        if (st.connectingFromId) {
          e.preventDefault();
          cancelConnecting();
          return;
        }
        if (st.boundaryPickMode) {
          e.preventDefault();
          cancelBoundaryPickMode();
          return;
        }
        if (st.selectedNodeIds.length > 1) {
          e.preventDefault();
          selectNode(st.selectedNodeId);
          return;
        }
      }
      if (isGlobalImeComposing(e)) return;

      const activeTag = document.activeElement?.tagName.toLowerCase();
      const isInputFocused =
        activeTag === 'input' ||
        activeTag === 'textarea' ||
        (document.activeElement as HTMLElement | null)?.isContentEditable;

      if (isInputFocused || editingNodeId) return;
      const state = useEditorStore.getState();
      if (state.commandPaletteOpen || state.appearanceOpen || state.printOpen || !state.doc) return;

      const mod = e.ctrlKey || e.metaKey;

      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
        return;
      }
      if (mod && e.shiftKey && e.key.toLowerCase() === 'h') {
        e.preventDefault();
        fitView(1.15);
        return;
      }
      if (e.key === 'F6') {
        e.preventDefault();
        centerRoot();
        return;
      }
      if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setCamera((c) => ({ ...c, zoom: Math.min(3.5, +(c.zoom * 1.15).toFixed(2)) }));
        return;
      }
      if (e.key === '-') {
        e.preventDefault();
        setCamera((c) => ({ ...c, zoom: Math.max(0.15, +(c.zoom / 1.15).toFixed(2)) }));
        return;
      }
      if (e.key === '0') {
        e.preventDefault();
        setCamera((c) => ({ ...c, zoom: 1 }));
        return;
      }

      if (state.selectedConnectionId && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        deleteConnection(state.selectedConnectionId);
        return;
      }
      if (state.selectedBoundaryId && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        deleteBoundary(state.selectedBoundaryId);
        return;
      }
      if (state.selectedNodeIds.length > 1 && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault();
        deleteSelectedNodes();
        return;
      }

      const sel = state.selectedNodeId;
      if (!sel || !state.doc.nodes[sel]) return;

      if (e.key === 'Tab') {
        e.preventDefault();
        addChild(sel, true);
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        addSibling(sel, true);
        return;
      }
      if (e.key === ' ') {
        e.preventDefault();
        toggleCollapse(sel);
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        deleteNode(sel);
        return;
      }
      if (e.key === 'F2') {
        e.preventDefault();
        startEditing(sel, null);
        return;
      }
      if (e.key.toLowerCase() === 'f' && !mod) {
        e.preventDefault();
        state.toggleFocusMode();
        return;
      }
      if (mod && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        const cur = state.doc.nodes[sel];
        updateNodeStyle(sel, { bold: !cur.style.bold });
        return;
      }
      if (mod && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        const cur = state.doc.nodes[sel];
        updateNodeStyle(sel, { italic: !cur.style.italic });
        return;
      }

      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        const dir = e.key.replace('Arrow', '').toLowerCase() as 'up' | 'down' | 'left' | 'right';
        const nextId = findSpatialNeighbor(layoutRef.current, sel, dir);
        if (nextId) {
          selectNode(nextId);
        }
        return;
      }

      if (isViewerOnly) return;

      if (!mod && !e.altKey && e.key.length === 1) {
        e.preventDefault();
        startEditing(sel, e.key);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spacePressedRef.current = false;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    readOnly,
    isViewerOnly,
    editingNodeId,
    addChild,
    addSibling,
    toggleCollapse,
    deleteNode,
    deleteSelectedNodes,
    deleteConnection,
    deleteBoundary,
    cancelConnecting,
    cancelBoundaryPickMode,
    startEditing,
    selectNode,
    updateNodeStyle,
    undo,
    redo,
    fitView,
    centerRoot,
    setCamera,
  ]);

  // Non-passive native wheel & Safari gesture listeners so trackpad pinch never zooms the whole browser page
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onContainerWheel = (e: WheelEvent) => {
      if (disablePanZoomRef.current) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const pointerX = e.clientX - rect.left;
      const pointerY = e.clientY - rect.top;

      const shouldZoom = e.ctrlKey || e.metaKey || wheelModeRef.current === 'mouse';
      if (shouldZoom) {
        const modeScale = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
        const normalizedDelta = Math.max(-120, Math.min(120, e.deltaY * modeScale));
        const sensitivity = e.ctrlKey || e.metaKey ? 0.011 : 0.0038;
        const factor = Math.exp(-normalizedDelta * sensitivity);
        setCamera((prev) => {
          const nextZoom = Math.max(0.15, Math.min(3.5, prev.zoom * factor));
          const worldX = (pointerX - prev.x) / prev.zoom;
          const worldY = (pointerY - prev.y) / prev.zoom;
          return {
            zoom: nextZoom,
            x: pointerX - worldX * nextZoom,
            y: pointerY - worldY * nextZoom,
          };
        });
      } else {
        setCamera((prev) => ({
          ...prev,
          x: prev.x - e.deltaX,
          y: prev.y - e.deltaY,
        }));
      }
    };

    const onWindowWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
      }
    };

    let gestureBaseZoom = 1;
    let gestureCenterX = 0;
    let gestureCenterY = 0;

    const onGestureStart = (e: Event) => {
      e.preventDefault();
      const ge = e as unknown as { clientX?: number; clientY?: number };
      const rect = el.getBoundingClientRect();
      gestureBaseZoom = cameraRef.current.zoom;
      gestureCenterX = (typeof ge.clientX === 'number' ? ge.clientX : rect.left + rect.width / 2) - rect.left;
      gestureCenterY = (typeof ge.clientY === 'number' ? ge.clientY : rect.top + rect.height / 2) - rect.top;
    };

    const onGestureChange = (e: Event) => {
      e.preventDefault();
      if (disablePanZoomRef.current) return;
      const ge = e as unknown as { scale?: number };
      const scale = typeof ge.scale === 'number' ? ge.scale : 1;
      const nextZoom = Math.max(0.15, Math.min(3.5, gestureBaseZoom * scale));
      setCamera((prev) => {
        const wx = (gestureCenterX - prev.x) / prev.zoom;
        const wy = (gestureCenterY - prev.y) / prev.zoom;
        return {
          zoom: nextZoom,
          x: gestureCenterX - wx * nextZoom,
          y: gestureCenterY - wy * nextZoom,
        };
      });
    };

    const onGestureEnd = (e: Event) => {
      e.preventDefault();
    };

    el.addEventListener('wheel', onContainerWheel, { passive: false });
    window.addEventListener('wheel', onWindowWheel, { passive: false });
    window.addEventListener('gesturestart', onGestureStart, { passive: false });
    window.addEventListener('gesturechange', onGestureChange, { passive: false });
    window.addEventListener('gestureend', onGestureEnd, { passive: false });

    return () => {
      el.removeEventListener('wheel', onContainerWheel);
      window.removeEventListener('wheel', onWindowWheel);
      window.removeEventListener('gesturestart', onGestureStart);
      window.removeEventListener('gesturechange', onGestureChange);
      window.removeEventListener('gestureend', onGestureEnd);
    };
  }, [setCamera]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disablePanZoom) return;
    if (editingNodeId) {
      commitEdit(true);
    }
    if (connectingFromId) {
      cancelConnecting();
      return;
    }
    if (e.button === 0 && e.shiftKey && !isViewerOnly) {
      const rect = containerRef.current?.getBoundingClientRect();
      if (rect) {
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        setMarquee({ startX: x, startY: y, curX: x, curY: y });
        return;
      }
    }
    if (e.button === 0 || e.button === 1 || e.button === 2) {
      setIsPanning(true);
      panStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        camX: camera.x,
        camY: camera.y,
      };
      if (e.button === 0 && !spacePressedRef.current && !boundaryPickMode) {
        selectNode(null);
      }
    }
  };

  const handleNodePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    nodeId: string,
    ln: { x: number; y: number }
  ) => {
    e.stopPropagation();
    if (connectingFromId) {
      completeConnection(nodeId);
      return;
    }
    if (editingNodeId === nodeId) return;
    if (editingNodeId) commitEdit(true);

    if (e.button === 1 || spacePressedRef.current) {
      setIsPanning(true);
      panStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        camX: camera.x,
        camY: camera.y,
      };
      return;
    }

    if (e.button !== 0 || !doc) return;
    if (boundaryPickMode || e.shiftKey || e.metaKey || e.ctrlKey) {
      toggleNodeSelection(nodeId);
      return;
    }

    selectNode(nodeId);
    if (isViewerOnly) return;

    const node = doc.nodes[nodeId];
    const isPrimaryRoot = nodeId === findPrimaryRootId(doc);
    if (isPrimaryRoot) return;

    setDragNode({
      nodeId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      curClientX: e.clientX,
      curClientY: e.clientY,
      active: false,
      hoverTargetId: null,
      origLayoutX: ln.x,
      origLayoutY: ln.y,
      origManualDx: node.manualOffset?.dx ?? 0,
      origManualDy: node.manualOffset?.dy ?? 0,
      origFloatingX: node.x ?? ln.x,
      origFloatingY: node.y ?? ln.y,
      isFloatingRoot: Boolean(node.isFloating),
      positionMode: node.positionMode ?? 'auto',
    });
  };

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (isPanning && panStartRef.current) {
        const dx = e.clientX - panStartRef.current.x;
        const dy = e.clientY - panStartRef.current.y;
        setCamera((prev) => ({
          ...prev,
          x: panStartRef.current!.camX + dx,
          y: panStartRef.current!.camY + dy,
        }));
        return;
      }

      if (marquee) {
        const rect = containerRef.current?.getBoundingClientRect();
        if (rect) {
          setMarquee((prev) =>
            prev
              ? {
                  ...prev,
                  curX: e.clientX - rect.left,
                  curY: e.clientY - rect.top,
                }
              : null
          );
        }
        return;
      }

      if (dragWaypoint) {
        const rect = containerRef.current?.getBoundingClientRect();
        if (rect) {
          const wx = Math.round((e.clientX - rect.left - camera.x) / camera.zoom);
          const wy = Math.round((e.clientY - rect.top - camera.y) / camera.zoom);
          setDragWaypoint((prev) => (prev ? { ...prev, curX: wx, curY: wy } : null));
        }
        return;
      }

      if (resizeNode) {
        const dxWorld = (e.clientX - resizeNode.startClientX) / camera.zoom;
        const curWidth = Math.max(64, Math.min(960, Math.round(resizeNode.origWidth + dxWorld)));
        setResizeNode((prev) => (prev ? { ...prev, curWidth } : null));
        return;
      }

      if (dragNode && doc) {
        const dist = Math.hypot(
          e.clientX - dragNode.startClientX,
          e.clientY - dragNode.startClientY
        );
        const active = dragNode.active || dist > 6;
        const rect = containerRef.current?.getBoundingClientRect();
        let hoverTargetId: string | null = null;

        if (active && rect) {
          const worldX = (e.clientX - rect.left - camera.x) / camera.zoom;
          const worldY = (e.clientY - rect.top - camera.y) / camera.zoom;

          const isDescendant = (candidateId: string): boolean => {
            let cur: string | null = candidateId;
            while (cur) {
              if (cur === dragNode.nodeId) return true;
              cur = doc.nodes[cur]?.parentId ?? null;
            }
            return false;
          };

          for (const ln of layoutRef.current.nodes.values()) {
            if (ln.id === dragNode.nodeId || isDescendant(ln.id)) continue;
            if (
              Math.abs(worldX - ln.x) <= ln.width / 2 + 12 &&
              Math.abs(worldY - ln.y) <= ln.height / 2 + 10
            ) {
              hoverTargetId = ln.id;
              break;
            }
          }
        }

        setDragNode((prev) =>
          prev
            ? {
                ...prev,
                curClientX: e.clientX,
                curClientY: e.clientY,
                active,
                hoverTargetId,
              }
            : null
        );
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (isPanning) {
        setIsPanning(false);
        panStartRef.current = null;
      }

      if (marquee) {
        const minSX = Math.min(marquee.startX, marquee.curX);
        const maxSX = Math.max(marquee.startX, marquee.curX);
        const minSY = Math.min(marquee.startY, marquee.curY);
        const maxSY = Math.max(marquee.startY, marquee.curY);
        if (maxSX - minSX > 8 || maxSY - minSY > 8) {
          const wMinX = (minSX - camera.x) / camera.zoom;
          const wMaxX = (maxSX - camera.x) / camera.zoom;
          const wMinY = (minSY - camera.y) / camera.zoom;
          const wMaxY = (maxSY - camera.y) / camera.zoom;
          const hitIds: string[] = [];
          for (const ln of layoutRef.current.nodes.values()) {
            if (
              ln.x + ln.width / 2 >= wMinX &&
              ln.x - ln.width / 2 <= wMaxX &&
              ln.y + ln.height / 2 >= wMinY &&
              ln.y - ln.height / 2 <= wMaxY
            ) {
              hitIds.push(ln.id);
            }
          }
          setSelectedNodes(hitIds);
        }
        setMarquee(null);
      }

      if (dragWaypoint && doc) {
        const conn = doc.connections?.[dragWaypoint.connId];
        if (conn?.waypoints && conn.waypoints[dragWaypoint.index]) {
          const next = conn.waypoints.map((pt, idx) =>
            idx === dragWaypoint.index ? { x: dragWaypoint.curX, y: dragWaypoint.curY } : pt
          );
          updateConnection(dragWaypoint.connId, { waypoints: next });
        }
        setDragWaypoint(null);
      }

      if (resizeNode) {
        updateNodeStyle(resizeNode.nodeId, { width: resizeNode.curWidth });
        setResizeNode(null);
      }

      if (dragNode) {
        if (dragNode.active) {
          const dxWorld = (e.clientX - dragNode.startClientX) / camera.zoom;
          const dyWorld = (e.clientY - dragNode.startClientY) / camera.zoom;

          if (dragNode.hoverTargetId) {
            let preferredSide: 'left' | 'right' | undefined;
            if (
              doc &&
              dragNode.hoverTargetId === layoutRef.current.rootId &&
              doc.meta.layoutType === 'mindmap'
            ) {
              const rect = containerRef.current?.getBoundingClientRect();
              const rootLn = layoutRef.current.nodes.get(dragNode.hoverTargetId);
              if (rect && rootLn) {
                const worldX = (e.clientX - rect.left - camera.x) / camera.zoom;
                preferredSide = worldX < rootLn.x ? 'left' : 'right';
              }
            }
            reparentNode(dragNode.nodeId, dragNode.hoverTargetId, preferredSide);
          } else if (dragNode.isFloatingRoot) {
            setFloatingPosition(
              dragNode.nodeId,
              dragNode.origFloatingX + dxWorld,
              dragNode.origFloatingY + dyWorld
            );
          } else if (dragNode.positionMode === 'manual') {
            setManualOffset(
              dragNode.nodeId,
              dragNode.origManualDx + dxWorld,
              dragNode.origManualDy + dyWorld
            );
          }
        }
        setDragNode(null);
      }
    };

    const onPointerCancel = () => {
      setIsPanning(false);
      panStartRef.current = null;
      setMarquee(null);
      setDragWaypoint(null);
      setResizeNode(null);
      setDragNode(null);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
    };
  }, [
    isPanning,
    marquee,
    dragWaypoint,
    resizeNode,
    dragNode,
    doc,
    camera,
    setCamera,
    setSelectedNodes,
    updateConnection,
    updateNodeStyle,
    reparentNode,
    setFloatingPosition,
    setManualOffset,
  ]);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length >= 2) {
      setIsPanning(false);
      panStartRef.current = null;
      setDragNode(null);
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      pinchStartRef.current = {
        dist,
        zoom: camera.zoom,
        midX: (t1.clientX + t2.clientX) / 2,
        midY: (t1.clientY + t2.clientY) / 2,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchStartRef.current) {
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const ratio = dist / Math.max(1, pinchStartRef.current.dist);
      const nextZoom = Math.max(0.2, Math.min(3.5, pinchStartRef.current.zoom * ratio));
      const localMidX = pinchStartRef.current.midX - rect.left;
      const localMidY = pinchStartRef.current.midY - rect.top;
      setCamera((prev) => {
        const wx = (localMidX - prev.x) / prev.zoom;
        const wy = (localMidY - prev.y) / prev.zoom;
        return {
          zoom: nextZoom,
          x: localMidX - wx * nextZoom,
          y: localMidY - wy * nextZoom,
        };
      });
    }
  };

  const handleTouchEnd = () => {
    pinchStartRef.current = null;
  };

  const handleDoubleClickCanvas = (e: React.MouseEvent<HTMLDivElement>) => {
    if (isViewerOnly) return;
    if (e.target !== containerRef.current && (e.target as HTMLElement).dataset.canvasBg !== '1') {
      return;
    }
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const worldX = (e.clientX - rect.left - camera.x) / camera.zoom;
    const worldY = (e.clientY - rect.top - camera.y) / camera.zoom;
    addFloatingTopic(Math.round(worldX), Math.round(worldY), true);
  };

  const focusChain = useMemo(() => {
    if (!focusMode || !selectedNodeId || !doc) return null;
    const set = new Set<string>();
    let cur: string | null = selectedNodeId;
    while (cur && !set.has(cur)) {
      set.add(cur);
      cur = doc.nodes[cur]?.parentId ?? null;
    }
    const collectDown = (id: string) => {
      set.add(id);
      (layout.childrenMap.get(id) ?? []).forEach((c) => {
        if (!set.has(c.id)) collectDown(c.id);
      });
    };
    collectDown(selectedNodeId);
    return set;
  }, [focusMode, selectedNodeId, doc, layout.childrenMap]);

  if (!doc) return null;

  const theme = getThemeById(doc.meta.themeId);
  const q = searchQuery.trim().toLowerCase();

  const cullPad = 240;
  const viewMinX = -camera.x / camera.zoom - cullPad;
  const viewMinY = -camera.y / camera.zoom - cullPad;
  const viewMaxX = (viewportRect.width - camera.x) / camera.zoom + cullPad;
  const viewMaxY = (viewportRect.height - camera.y) / camera.zoom + cullPad;

  const visibleNodes = Array.from(layout.nodes.values()).filter((ln) => {
    if (ln.id === selectedNodeId || ln.id === editingNodeId) return true;
    return (
      ln.x + ln.width / 2 >= viewMinX &&
      ln.x - ln.width / 2 <= viewMaxX &&
      ln.y + ln.height / 2 >= viewMinY &&
      ln.y - ln.height / 2 <= viewMaxY
    );
  });

  const visibleEdges = layout.edges.filter((edge) => {
    const a = layout.nodes.get(edge.fromId);
    const b = layout.nodes.get(edge.toId);
    if (!a || !b) return true;
    const minX = Math.min(a.x, b.x);
    const maxX = Math.max(a.x, b.x);
    const minY = Math.min(a.y, b.y);
    const maxY = Math.max(a.y, b.y);
    return maxX >= viewMinX && minX <= viewMaxX && maxY >= viewMinY && minY <= viewMaxY;
  });

  const visibleJunctions = layout.junctions.filter(
    (j) => j.x >= viewMinX && j.x <= viewMaxX && j.y >= viewMinY && j.y <= viewMaxY
  );

  let bgStyle: React.CSSProperties = { backgroundColor: theme.canvasBg };
  const gridStep = Math.max(12, 24 * camera.zoom);
  const bgPos = `${camera.x}px ${camera.y}px`;
  if (doc.meta.canvasGrid === 'dots') {
    bgStyle = {
      ...bgStyle,
      backgroundImage: `radial-gradient(${theme.gridColor} 1.25px, transparent 1.25px)`,
      backgroundSize: `${gridStep}px ${gridStep}px`,
      backgroundPosition: bgPos,
    };
  } else if (doc.meta.canvasGrid === 'grid') {
    bgStyle = {
      ...bgStyle,
      backgroundImage: `linear-gradient(to right, ${theme.gridColor} 1px, transparent 1px), linear-gradient(to bottom, ${theme.gridColor} 1px, transparent 1px)`,
      backgroundSize: `${gridStep}px ${gridStep}px`,
      backgroundPosition: bgPos,
    };
  }

  const primaryRootId = findPrimaryRootId(doc);
  const selectedLayoutNode =
    selectedNodeIds.length <= 1 && selectedNodeId ? layout.nodes.get(selectedNodeId) ?? null : null;
  const selectedMindNode =
    selectedNodeIds.length <= 1 && selectedNodeId ? doc.nodes[selectedNodeId] ?? null : null;
  const selectedIsPrimaryRoot = selectedNodeId !== null && selectedNodeId === primaryRootId;

  const selectedConnectionLayout = selectedConnectionId
    ? layout.connections.find((c) => c.id === selectedConnectionId) ?? null
    : null;
  const selectedConnectionData =
    selectedConnectionId && doc.connections ? doc.connections[selectedConnectionId] ?? null : null;

  const selectedBoundaryLayout = selectedBoundaryId
    ? layout.boundaries.find((b) => b.id === selectedBoundaryId) ?? null
    : null;
  const selectedBoundaryData =
    selectedBoundaryId && doc.boundaries ? doc.boundaries[selectedBoundaryId] ?? null : null;

  const nodesInBoundarySet = new Set<string>();
  layout.boundaries.forEach((b) => {
    b.nodeIds.forEach((id) => nodesInBoundarySet.add(id));
  });

  const allConnectionColors = Array.from(
    new Set([
      ...CONN_COLORS,
      ...layout.connections.map((c) => c.color).filter((c): c is string => Boolean(c)),
    ])
  );

  // Live preview helper for smooth waypoint dragging before pointerup commit
  const effectiveConnections = layout.connections.map((conn) => {
    if (!dragWaypoint || dragWaypoint.connId !== conn.id || conn.waypoints.length === 0) {
      return conn;
    }
    const a = layout.nodes.get(conn.fromId);
    const b = layout.nodes.get(conn.toId);
    if (!a || !b) return conn;
    const nextWps = conn.waypoints.map((wp, idx) =>
      idx === dragWaypoint.index ? { x: dragWaypoint.curX, y: dragWaypoint.curY } : wp
    );
    const anchorEdge = (
      node: { x: number; y: number; width: number; height: number },
      tx: number,
      ty: number
    ): ConnectionPoint => {
      const dx = tx - node.x;
      const dy = ty - node.y;
      const hw = node.width / 2 + 6;
      const hh = node.height / 2 + 6;
      if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) return { x: node.x + hw, y: node.y };
      const t = Math.min(
        Math.abs(dx) > 0.001 ? hw / Math.abs(dx) : Infinity,
        Math.abs(dy) > 0.001 ? hh / Math.abs(dy) : Infinity
      );
      return { x: node.x + dx * t, y: node.y + dy * t };
    };
    const start = anchorEdge(a, nextWps[0].x, nextWps[0].y);
    const end = anchorEdge(b, nextWps[nextWps.length - 1].x, nextWps[nextWps.length - 1].y);
    const pts = [start, ...nextWps, end];
    let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(pts.length - 1, i + 2)];
      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;
      d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
    const mid = nextWps[Math.floor(nextWps.length / 2)];
    return {
      ...conn,
      d,
      waypoints: nextWps,
      anchorPoints: pts,
      midX: mid.x,
      midY: mid.y,
    };
  });

  const multiSelectedIds = selectedNodeIds.filter((id) => layout.nodes.has(id));
  const multiSelectedNonRootCount = multiSelectedIds.filter((id) => id !== primaryRootId).length;
  let multiPillPos: { x: number; y: number } | null = null;
  if (!boundaryPickMode && !isViewerOnly && multiSelectedIds.length >= 2 && !editingNodeId && !dragNode?.active) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    for (const id of multiSelectedIds) {
      const ln = layout.nodes.get(id)!;
      minX = Math.min(minX, ln.x - ln.width / 2);
      maxX = Math.max(maxX, ln.x + ln.width / 2);
      minY = Math.min(minY, ln.y - ln.height / 2);
    }
    const sx = ((minX + maxX) / 2) * camera.zoom + camera.x;
    const sy = minY * camera.zoom + camera.y - 54;
    multiPillPos = {
      x: Math.max(150, Math.min(viewportRect.width - 150, sx)),
      y: Math.max(70, Math.min(viewportRect.height - 80, sy)),
    };
  }

  const peerBySelectedNode = new Map<string, PeerPresence>();
  if (!cleanView) {
    peers.forEach((p) => {
      if (p.selectedNodeId) peerBySelectedNode.set(p.selectedNodeId, p);
    });
  }

  const openCommentCountByNode = new Map<string, number>();
  if (!cleanView && !readOnly) {
    comments.forEach((c) => {
      if (!c.resolved) {
        openCommentCountByNode.set(c.nodeId, (openCommentCountByNode.get(c.nodeId) ?? 0) + 1);
      }
    });
  }

  const voteSession = doc.session?.voteSession;
  const nodeTotalVotes = new Map<string, number>();
  const myNodeVotes = new Map<string, number>();
  let topVoteCount = 0;
  if (voteSession?.active) {
    for (const [vk, counts] of Object.entries(voteSession.votes ?? {})) {
      for (const [nid, cnt] of Object.entries(counts ?? {})) {
        const nextTotal = (nodeTotalVotes.get(nid) ?? 0) + cnt;
        nodeTotalVotes.set(nid, nextTotal);
        if (nextTotal > topVoteCount) topVoteCount = nextTotal;
        if (vk === voterKey) {
          myNodeVotes.set(nid, (myNodeVotes.get(nid) ?? 0) + cnt);
        }
      }
    }
  }

  return (
    <div
      ref={containerRef}
      data-canvas-bg="1"
      style={bgStyle}
      onPointerDown={handleCanvasPointerDown}
      onPointerMove={(e) => {
        if (!onCursorMove || cleanView || readOnly) return;
        const rect = containerRef.current?.getBoundingClientRect();
        if (!rect) return;
        const wx = Math.round((e.clientX - rect.left - camera.x) / camera.zoom);
        const wy = Math.round((e.clientY - rect.top - camera.y) / camera.zoom);
        onCursorMove(wx, wy);
      }}
      onDoubleClick={handleDoubleClickCanvas}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onContextMenu={(e) => e.preventDefault()}
      className={`relative w-full h-full overflow-hidden select-none touch-none ${
        connectingFromId || boundaryPickMode
          ? 'cursor-crosshair'
          : isPanning
          ? 'cursor-grabbing'
          : 'cursor-default'
      }`}
    >
      {/* Marquee Selection Box */}
      {marquee && (
        <div
          style={{
            left: `${Math.min(marquee.startX, marquee.curX)}px`,
            top: `${Math.min(marquee.startY, marquee.curY)}px`,
            width: `${Math.abs(marquee.curX - marquee.startX)}px`,
            height: `${Math.abs(marquee.curY - marquee.startY)}px`,
          }}
          className="pointer-events-none absolute z-40 border-2 border-indigo-500 bg-indigo-500/10 rounded-lg"
        />
      )}

      {/* Connection Mode Banner */}
      {connectingFromId && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute top-16 left-1/2 -translate-x-1/2 z-40 ma-pill rounded-full px-4 py-1.5 text-xs font-semibold text-blue-600 dark:text-blue-400 flex items-center gap-2 shadow-xl"
        >
          <span>接続先のノードをクリックしてください</span>
          <button
            type="button"
            onClick={cancelConnecting}
            className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 text-[11px] cursor-pointer"
          >
            キャンセル (Esc)
          </button>
        </div>
      )}

      {/* Boundary Multi-Node Pick Banner */}
      {boundaryPickMode && (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="absolute top-16 left-1/2 -translate-x-1/2 z-40 ma-pill rounded-2xl px-4 py-2 text-xs font-semibold text-indigo-700 dark:text-indigo-300 flex flex-wrap items-center justify-center gap-2 shadow-xl max-w-[calc(100vw-24px)]"
        >
          <span>
            境界線で囲むノードをタップ/クリックで選択（{selectedNodeIds.length}個選択中）
          </span>
          <button
            type="button"
            disabled={selectedNodeIds.length === 0}
            onClick={() => createBoundaryForNodes(selectedNodeIds)}
            className="px-3 py-1 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-[11px] font-bold cursor-pointer"
          >
            選択した{selectedNodeIds.length}個を囲む
          </button>
          <button
            type="button"
            onClick={cancelBoundaryPickMode}
            className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 text-[11px] cursor-pointer"
          >
            キャンセル
          </button>
        </div>
      )}

      {/* Transformed World Layer */}
      <div
        data-canvas-bg="1"
        style={{
          transform: `translate3d(${camera.x}px, ${camera.y}px, 0) scale(${camera.zoom})`,
          transformOrigin: '0 0',
          willChange: 'transform',
        }}
        className="absolute inset-0 pointer-events-none"
      >
        {/* SVG Layer: Boundaries -> Cross Connections (behind!) -> Branch Edges -> Junctions */}
        <svg
          style={{ zIndex: 1 }}
          className="overflow-visible absolute top-0 left-0 pointer-events-none"
          width="1"
          height="1"
        >
          <defs>
            {allConnectionColors.flatMap((c) => {
              const cid = c.replace('#', '');
              return MARKER_SHAPES.filter((m) => m.id !== 'none').map((m) => {
                const refX = m.id === 'circle' || m.id === 'diamond' ? '5' : m.id === 'bar' ? '7' : '8.5';
                return (
                  <marker
                    key={`${m.id}-${cid}`}
                    id={`mk-${m.id}-${cid}`}
                    viewBox="0 0 10 10"
                    refX={refX}
                    refY="5"
                    markerWidth="5.5"
                    markerHeight="5.5"
                    orient="auto-start-reverse"
                  >
                    {m.id === 'arrow' && <path d="M 1 1.5 L 9 5 L 1 8.5 z" fill={c} />}
                    {m.id === 'open-arrow' && (
                      <path
                        d="M 1.5 1.5 L 8.5 5 L 1.5 8.5"
                        fill="none"
                        stroke={c}
                        strokeWidth="1.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    )}
                    {m.id === 'circle' && <circle cx="5" cy="5" r="3.1" fill={c} />}
                    {m.id === 'diamond' && <path d="M 5 1 L 9 5 L 5 9 L 1 5 z" fill={c} />}
                    {m.id === 'bar' && (
                      <line
                        x1="7"
                        y1="1.5"
                        x2="7"
                        y2="8.5"
                        stroke={c}
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      />
                    )}
                  </marker>
                );
              });
            })}
          </defs>

          {/* 1. Subtree / Multi-Node Boundaries */}
          {layout.boundaries.map((b) => {
            const dimmed =
              focusChain !== null && !b.nodeIds.some((nid) => focusChain.has(nid));
            const isSelBnd = selectedBoundaryId === b.id;
            return (
              <g
                key={b.id}
                opacity={dimmed ? 0.14 : 1}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  if (isViewerOnly) return;
                  e.stopPropagation();
                  selectBoundary(b.id);
                }}
                className="pointer-events-auto cursor-pointer"
              >
                <rect
                  x={b.x}
                  y={b.y}
                  width={b.width}
                  height={b.height}
                  rx={18}
                  fill={b.color}
                  fillOpacity={isSelBnd ? 0.11 : 0.06}
                  stroke={b.color}
                  strokeWidth={isSelBnd ? 2.4 : 1.6}
                  strokeDasharray={b.shape === 'cloud' ? '6 4' : undefined}
                />
                {b.label && (
                  <g transform={`translate(${b.x + 12}, ${b.y - 9})`}>
                    <rect
                      x={0}
                      y={0}
                      width={Math.max(46, b.label.length * 10 + 16)}
                      height={18}
                      rx={9}
                      fill={b.color}
                    />
                    <text
                      x={8}
                      y={12.5}
                      fill="#ffffff"
                      fontSize="10"
                      fontWeight="700"
                    >
                      {b.label}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* 2. Cross-Branch Connections (rendered subtly BEHIND branches & nodes) */}
          {effectiveConnections.map((conn) => {
            const isSel = selectedConnectionId === conn.id;
            const colorHex = conn.color.replace('#', '');
            const startUrl =
              conn.startMarker !== 'none' ? `url(#mk-${conn.startMarker}-${colorHex})` : undefined;
            const endUrl =
              conn.endMarker !== 'none' ? `url(#mk-${conn.endMarker}-${colorHex})` : undefined;
            return (
              <g
                key={conn.id}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  if (isViewerOnly) return;
                  e.stopPropagation();
                  selectConnection(conn.id);
                }}
                onDoubleClick={(e) => {
                  if (isViewerOnly) return;
                  e.stopPropagation();
                  const rect = containerRef.current?.getBoundingClientRect();
                  const dataConn = doc.connections?.[conn.id];
                  if (!rect || !dataConn) return;
                  const wx = (e.clientX - rect.left - camera.x) / camera.zoom;
                  const wy = (e.clientY - rect.top - camera.y) / camera.zoom;
                  const anchors = conn.anchorPoints;
                  let bestSegIdx = 0;
                  let bestDist = Infinity;
                  for (let i = 0; i < anchors.length - 1; i++) {
                    const dSq = distToSegmentSq(
                      wx,
                      wy,
                      anchors[i].x,
                      anchors[i].y,
                      anchors[i + 1].x,
                      anchors[i + 1].y
                    );
                    if (dSq < bestDist) {
                      bestDist = dSq;
                      bestSegIdx = i;
                    }
                  }
                  const curWps = [...(dataConn.waypoints ?? [])];
                  curWps.splice(bestSegIdx, 0, { x: Math.round(wx), y: Math.round(wy) });
                  updateConnection(conn.id, { waypoints: curWps });
                  selectConnection(conn.id);
                }}
                className="pointer-events-auto cursor-pointer"
              >
                <path d={conn.d} fill="none" stroke="transparent" strokeWidth={14} />
                <path
                  d={conn.d}
                  fill="none"
                  stroke={conn.color}
                  strokeWidth={isSel ? 2.1 : 1.35}
                  strokeOpacity={isSel ? 0.95 : 0.72}
                  strokeDasharray={conn.dashed ? '4 3' : undefined}
                  markerStart={startUrl}
                  markerEnd={endUrl}
                />
                {conn.label && (
                  <g transform={`translate(${conn.midX}, ${conn.midY})`}>
                    <rect
                      x={-(conn.label.length * 5.5 + 9)}
                      y={-9}
                      width={conn.label.length * 11 + 18}
                      height={18}
                      rx={9}
                      fill={theme.canvasBg}
                      stroke={conn.color}
                      strokeWidth={1}
                      strokeOpacity={0.75}
                    />
                    <text
                      x={0}
                      y={3.2}
                      textAnchor="middle"
                      fill={conn.color}
                      fontSize="10.5"
                      fontWeight="600"
                    >
                      {conn.label}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* 3. Branch Edges */}
          {visibleEdges.map((edge) => {
            const dimmed =
              focusChain !== null &&
              (!focusChain.has(edge.fromId) || !focusChain.has(edge.toId));
            return (
              <path
                key={edge.id}
                d={edge.d}
                fill="none"
                stroke={edge.color}
                strokeWidth={edge.strokeWidth}
                strokeLinecap="round"
                opacity={dimmed ? 0.14 : 0.92}
                className="transition-opacity duration-200"
              />
            );
          })}

          {/* 4. Hollow circular junction rings */}
          {visibleJunctions.map((j) => {
            const dimmed = focusChain !== null && !focusChain.has(j.nodeId);
            return (
              <g
                key={`j-${j.nodeId}`}
                opacity={dimmed ? 0.16 : 1}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  toggleCollapse(j.nodeId);
                }}
                className="pointer-events-auto cursor-pointer"
              >
                <circle cx={j.x} cy={j.y} r={12} fill="transparent" />
                {j.collapsed ? (
                  <>
                    <rect
                      x={j.x - 13}
                      y={j.y - 9}
                      width={26}
                      height={18}
                      rx={9}
                      fill={j.color}
                    />
                    <text
                      x={j.x}
                      y={j.y + 3.5}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize="10"
                      fontWeight="700"
                    >
                      +{j.hiddenChildCount}
                    </text>
                  </>
                ) : (
                  <circle
                    cx={j.x}
                    cy={j.y}
                    r={4.8}
                    fill={theme.canvasBg}
                    stroke={j.color}
                    strokeWidth={2.2}
                  />
                )}
              </g>
            );
          })}

          {/* 5. Drag-to-reparent preview line */}
          {dragNode?.active && dragNode.hoverTargetId && (() => {
            const target = layout.nodes.get(dragNode.hoverTargetId);
            if (!target) return null;
            const dxWorld = (dragNode.curClientX - dragNode.startClientX) / camera.zoom;
            const dyWorld = (dragNode.curClientY - dragNode.startClientY) / camera.zoom;
            const curX = dragNode.origLayoutX + dxWorld;
            const curY = dragNode.origLayoutY + dyWorld;
            return (
              <line
                x1={target.x}
                y1={target.y}
                x2={curX}
                y2={curY}
                stroke="#2563eb"
                strokeWidth={2.5}
                strokeDasharray="6 4"
              />
            );
          })()}
        </svg>

        {/* HTML Nodes Layer */}
        {visibleNodes.map((ln) => {
          const node = doc.nodes[ln.id];
          if (!node) return null;

          const isRoot = ln.depth === 0 && !node.isFloating;
          const isSelected = selectedNodeId === node.id || selectedNodeIds.includes(node.id);
          const isEditing = editingNodeId === node.id;
          const isHoverTarget = dragNode?.active && dragNode.hoverTargetId === node.id;
          const isDropTarget = dropFileNodeId === node.id;
          const isDraggingSelf = dragNode?.active && dragNode.nodeId === node.id;
          const isMatched =
            q !== '' &&
            (node.text.toLowerCase().includes(q) ||
              (node.noteMarkdown ?? '').toLowerCase().includes(q));
          const dimmed = focusChain !== null && !focusChain.has(node.id);
          const rollup = layout.taskRollups.get(node.id);

          const dragDx = isDraggingSelf
            ? (dragNode.curClientX - dragNode.startClientX) / camera.zoom
            : 0;
          const dragDy = isDraggingSelf
            ? (dragNode.curClientY - dragNode.startClientY) / camera.zoom
            : 0;

          const shape = node.style.shape ?? (isRoot ? theme.rootShape : theme.defaultNodeShape);
          const hasCustomBg = Boolean(node.style.bgColor);
          const isBorderless = shape === 'none' && !hasCustomBg;

          let borderRadius = '10px';
          if (shape === 'pill') borderRadius = '9999px';
          else if (shape === 'rect') borderRadius = '4px';
          else if (shape === 'underline') borderRadius = '4px';

          const plainCanvasBacking =
            doc.meta.canvasGrid === 'none' && !nodesInBoundarySet.has(node.id)
              ? theme.canvasBg
              : 'transparent';

          const bgColor = isBorderless
            ? isSelected
              ? theme.isDark
                ? 'rgba(56, 189, 248, 0.14)'
                : 'rgba(37, 99, 235, 0.06)'
              : plainCanvasBacking
            : shape === 'underline'
            ? plainCanvasBacking
            : node.style.bgColor ?? (isRoot ? theme.rootBg : theme.nodeBg);

          const textColor = node.style.textColor ?? (isRoot ? theme.rootText : theme.nodeText);
          const focusRingColor = theme.isDark ? '#38bdf8' : '#2563eb';
          const borderColor = isHoverTarget || isDropTarget
            ? '#10b981'
            : isSelected
            ? focusRingColor
            : node.style.borderColor ?? (isRoot ? theme.rootBorder : ln.branchColor);

          const borderStyleCss: React.CSSProperties =
            isSelected || isHoverTarget || isDropTarget
              ? {
                  border: `2px solid ${borderColor}`,
                  boxShadow:
                    isHoverTarget || isDropTarget
                      ? '0 0 0 4px rgba(16, 185, 129, 0.22)'
                      : '0 2px 10px rgba(37, 99, 235, 0.12)',
                }
              : shape === 'underline'
              ? {
                  borderBottom: `2.5px solid ${borderColor}`,
                  boxShadow: 'none',
                }
              : isBorderless
              ? {
                  border: '2px solid transparent',
                  boxShadow: 'none',
                }
              : {
                  border: `1.5px solid ${borderColor}`,
                };

          const imageAttachments = (node.attachments ?? []).filter((a) => a.isImage);
          const docAttachments = (node.attachments ?? []).filter((a) => !a.isImage);
          const remotePeerSel = peerBySelectedNode.get(node.id);
          const openComments = openCommentCountByNode.get(node.id) ?? 0;
          const totalVotesForNode = nodeTotalVotes.get(node.id) ?? 0;
          const myVotesForNode = myNodeVotes.get(node.id) ?? 0;
          const showPublicVotes = Boolean(voteSession?.active && (voteSession.revealed || !cleanView));
          const isTopVoted = Boolean(voteSession?.revealed && topVoteCount > 0 && totalVotesForNode === topVoteCount);

          const activeResizeWidth = resizeNode?.nodeId === node.id ? resizeNode.curWidth : undefined;
          const customWidth =
            activeResizeWidth ??
            (typeof node.style.width === 'number' && node.style.width > 0
              ? node.style.width
              : undefined);
          const hasManualWidth = customWidth !== undefined;

          return (
            <div
              key={node.id}
              ref={nodeMeasureRef(node.id)}
              data-node-id={node.id}
              onPointerDown={(e) => handleNodePointerDown(e, node.id, ln)}
              onDoubleClick={(e) => {
                if (isViewerOnly) return;
                e.stopPropagation();
                startEditing(node.id, null);
              }}
              onDragOver={(e) => {
                if (!isViewerOnly && e.dataTransfer.types.includes('Files')) {
                  e.preventDefault();
                  setDropFileNodeId(node.id);
                }
              }}
              onDragLeave={() => {
                if (dropFileNodeId === node.id) setDropFileNodeId(null);
              }}
              onDrop={(e) => {
                if (!isViewerOnly && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                  e.preventDefault();
                  e.stopPropagation();
                  setDropFileNodeId(null);
                  void handleUploadFilesForNode(node.id, e.dataTransfer.files);
                }
              }}
              style={{
                left: `${ln.x + dragDx}px`,
                top: `${ln.y + dragDy}px`,
                transform: 'translate(-50%, -50%)',
                width: hasManualWidth ? `${customWidth}px` : undefined,
                maxWidth: hasManualWidth ? `${customWidth}px` : 'none',
                backgroundColor: bgColor,
                color: textColor,
                borderRadius,
                fontSize: `${node.style.fontSize ?? (isRoot ? 19 : 13.5)}px`,
                fontWeight: node.style.bold ? 700 : isRoot ? 700 : 500,
                fontStyle: node.style.italic ? 'italic' : 'normal',
                opacity: dimmed ? 0.16 : isDraggingSelf ? 0.85 : 1,
                zIndex: isEditing ? 40 : isSelected ? 20 : 10,
                ...borderStyleCss,
                boxShadow:
                  !isSelected && remotePeerSel
                    ? `0 0 0 2.5px ${remotePeerSel.avatarColor}`
                    : borderStyleCss.boxShadow,
              }}
              className={`pointer-events-auto absolute min-w-[52px] px-2.5 py-1 transition-colors cursor-pointer ${
                isBorderless && !isSelected
                  ? theme.isDark
                    ? 'hover:bg-white/[0.06]'
                    : 'hover:bg-slate-900/[0.04]'
                  : ''
              } ${isMatched ? 'ring-4 ring-amber-400/75' : ''} ${
                isTopVoted ? 'ring-2 ring-amber-400 shadow-lg shadow-amber-500/15' : ''
              }`}
            >
              {/* Remote Collaborator Selection Tag */}
              {remotePeerSel && (
                <span
                  style={{ backgroundColor: remotePeerSel.avatarColor }}
                  className="absolute -top-5 left-1 px-1.5 py-0.5 rounded-full text-[9px] font-bold text-white whitespace-nowrap shadow-xs pointer-events-none"
                >
                  {remotePeerSel.userName}
                </span>
              )}

              {/* Image Attachments Preview */}
              {imageAttachments.length > 0 && (
                <div className="mb-1.5 flex flex-wrap gap-1 justify-center">
                  {imageAttachments.map((att) => {
                    const url = attachmentUrlResolver
                      ? attachmentUrlResolver(att.id)
                      : mapId
                      ? api.attachmentUrl(mapId, att.id)
                      : '';
                    return (
                      <div key={att.id} className="relative group/att">
                        <img
                          src={url}
                          alt={att.name}
                          onClick={(e) => {
                            if (readOnly) return;
                            e.stopPropagation();
                            setLightboxUrl(url);
                          }}
                          className="max-h-24 max-w-[180px] rounded-lg object-cover border border-slate-200/80 dark:border-slate-700/80 shadow-xs"
                        />
                        {!isViewerOnly && (
                          <button
                            type="button"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              if (mapId) void api.deleteAttachment(mapId, att.id);
                              removeAttachment(node.id, att.id);
                            }}
                            className="opacity-0 group-hover/att:opacity-100 absolute top-1 right-1 w-5 h-5 rounded-full bg-slate-900/70 text-white flex items-center justify-center text-[10px] cursor-pointer"
                            title="添付を削除"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {isEditing ? (
                <textarea
                  ref={editTextareaRef}
                  value={editDraft}
                  rows={Math.max(1, editDraft.split('\n').length)}
                  onChange={(e) => setEditDraft(e.target.value)}
                  onCompositionStart={ime.onCompositionStart}
                  onCompositionEnd={ime.onCompositionEnd}
                  onBlur={() => commitEdit(true)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (ime.isImeEvent(e)) return;

                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      commitEdit(true);
                    } else if (e.key === 'Tab') {
                      e.preventDefault();
                      if (commitEdit(false)) {
                        addChild(node.id, true);
                      }
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      commitEdit(true);
                    }
                  }}
                  className={`bg-transparent border-0 focus:outline-none resize-none w-full min-w-[100px] leading-snug text-center ${
                    hasManualWidth ? 'whitespace-pre-wrap' : 'whitespace-pre'
                  }`}
                  style={{ color: textColor, fontSize: 'inherit', fontWeight: 'inherit' }}
                />
              ) : (
                <div
                  className={`flex items-center justify-center gap-1.5 leading-snug text-center ${
                    hasManualWidth ? 'whitespace-pre-wrap break-words' : 'whitespace-pre'
                  }`}
                >
                  {/* Task Checkbox */}
                  {node.task && (
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleTaskChecked(node.id);
                      }}
                      className={`w-4 h-4 rounded-md border flex items-center justify-center shrink-0 transition cursor-pointer ${
                        node.task.checked
                          ? 'bg-emerald-500 border-emerald-500 text-white'
                          : 'border-slate-400/70 hover:border-blue-500'
                      }`}
                      title="タスク完了切替"
                    >
                      {node.task.checked && <Check className="w-3 h-3 stroke-[3]" />}
                    </button>
                  )}

                  {/* Icons / Emojis */}
                  {node.icons && node.icons.length > 0 && (
                    <span className="inline-flex items-center gap-0.5 text-[0.95em] shrink-0">
                      {node.icons.map((ic, idx) => (
                        <span key={`${ic}-${idx}`}>{ic}</span>
                      ))}
                    </span>
                  )}

                  {/* Text */}
                  <span
                    className={`${hasManualWidth ? 'min-w-0' : ''} ${
                      node.task?.checked ? 'line-through opacity-55' : ''
                    }`}
                  >
                    {node.text || ' '}
                  </span>

                  {/* Due Date Badge */}
                  {node.task?.dueDate && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-300 text-[10px] font-medium shrink-0">
                      {node.task.dueDate}
                    </span>
                  )}

                  {/* Descendant Task Rollup Progress Ring */}
                  {rollup && rollup.total > 0 && (
                    <span
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-emerald-500/12 text-emerald-600 dark:text-emerald-300 text-[10px] font-bold shrink-0"
                      title={`サブタスク進捗: ${rollup.done}/${rollup.total}`}
                    >
                      <svg viewBox="0 0 16 16" className="w-3 h-3 -rotate-90">
                        <circle
                          cx="8"
                          cy="8"
                          r="6"
                          fill="none"
                          stroke="currentColor"
                          strokeOpacity="0.25"
                          strokeWidth="2.4"
                        />
                        <circle
                          cx="8"
                          cy="8"
                          r="6"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.4"
                          strokeDasharray={`${(rollup.done / rollup.total) * 37.7} 37.7`}
                        />
                      </svg>
                      {rollup.done}/{rollup.total}
                    </span>
                  )}

                  {/* Comment Count Badge */}
                  {openComments > 0 && (
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        selectNode(node.id);
                        setCommentDrawerOpen(true);
                      }}
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-blue-500/15 text-blue-600 dark:text-blue-300 hover:bg-blue-500/25 text-[10px] font-bold shrink-0 cursor-pointer"
                      title="コメントを開く"
                    >
                      <MessageSquare className="w-2.5 h-2.5" />
                      {openComments}
                    </button>
                  )}

                  {/* Live Vote Controls & Tallies */}
                  {voteSession?.active && (showPublicVotes || effectiveCanVote) && (
                    <span
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                        isTopVoted
                          ? 'bg-amber-400 text-slate-950'
                          : 'bg-violet-500/15 text-violet-600 dark:text-violet-300'
                      }`}
                    >
                      {isTopVoted ? <Award className="w-2.5 h-2.5" /> : <ThumbsUp className="w-2.5 h-2.5" />}
                      {voteSession.revealed ? (
                        <span>{totalVotesForNode}</span>
                      ) : myVotesForNode > 0 ? (
                        <span>{myVotesForNode}</span>
                      ) : null}
                      {effectiveCanVote && (
                        <>
                          <button
                            type="button"
                            onClick={() => castVote(node.id, voterKey, 1)}
                            className="px-1 rounded hover:bg-violet-500/25 cursor-pointer"
                            title="+1 投票"
                          >
                            +
                          </button>
                          {myVotesForNode > 0 && (
                            <button
                              type="button"
                              onClick={() => castVote(node.id, voterKey, -1)}
                              className="px-1 rounded hover:bg-violet-500/25 cursor-pointer"
                              title="投票取消"
                            >
                              -
                            </button>
                          )}
                        </>
                      )}
                    </span>
                  )}

                  {/* Note Indicator */}
                  {node.noteMarkdown && !cleanView && (
                    <FileText
                      className="w-3.5 h-3.5 shrink-0 opacity-60"
                      aria-label="ノートあり"
                    />
                  )}

                  {/* Portal Link Jump Badge */}
                  {node.portalLink && (
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenPortalMap?.(node.portalLink!.targetMapId);
                      }}
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-600 dark:text-indigo-300 hover:bg-indigo-500/25 text-[10px] font-semibold shrink-0 cursor-pointer"
                      title={`マップへ移動: ${node.portalLink.targetMapTitle || 'リンク先'}`}
                    >
                      <ExternalLink className="w-2.5 h-2.5" />
                      {node.portalLink.targetMapTitle ? (
                        <span className="max-w-[70px] truncate">{node.portalLink.targetMapTitle}</span>
                      ) : null}
                    </button>
                  )}
                </div>
              )}

              {/* Document Attachment Chips */}
              {docAttachments.length > 0 && (
                <div className="mt-1 flex flex-wrap gap-1 justify-center">
                  {docAttachments.map((att) => (
                    <div
                      key={att.id}
                      onPointerDown={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[10px] text-slate-600 dark:text-slate-300"
                    >
                      <Paperclip className="w-2.5 h-2.5 shrink-0" />
                      <a
                        href={
                          attachmentUrlResolver
                            ? attachmentUrlResolver(att.id)
                            : mapId
                            ? api.attachmentUrl(mapId, att.id)
                            : '#'
                        }
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="max-w-[110px] truncate hover:underline"
                      >
                        {att.name}
                      </a>
                      {!isViewerOnly && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (mapId) void api.deleteAttachment(mapId, att.id);
                            removeAttachment(node.id, att.id);
                          }}
                          className="text-slate-400 hover:text-rose-500 cursor-pointer"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Corner width-resize dot handle (bottom-right) */}
              {isSelected && !isEditing && (
                isViewerOnly ? (
                  <span
                    style={{ borderColor: focusRingColor, backgroundColor: theme.canvasBg }}
                    className="absolute -bottom-1 -right-1 w-2 h-2 rounded-full border-[1.5px]"
                  />
                ) : (
                  <button
                    type="button"
                    data-resize-handle="1"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      const el = e.currentTarget.parentElement;
                      const measuredW = el ? el.offsetWidth : ln.width;
                      const origWidth =
                        typeof node.style.width === 'number' && node.style.width > 0
                          ? node.style.width
                          : measuredW;
                      setResizeNode({
                        nodeId: node.id,
                        startClientX: e.clientX,
                        origWidth,
                        curWidth: origWidth,
                      });
                    }}
                    onClick={(e) => e.stopPropagation()}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      updateNodeStyle(node.id, { width: undefined });
                    }}
                    style={{ borderColor: focusRingColor, backgroundColor: theme.canvasBg }}
                    className="absolute -bottom-1 -right-1 w-2.5 h-2.5 rounded-full border-[1.8px] cursor-ew-resize hover:scale-125 transition-transform"
                    title="ドラッグで幅変更（折り返し） / ダブルクリックで1行表示に戻す"
                  />
                )
              )}

              {/* Manual position dot indicator */}
              {node.positionMode === 'manual' && !node.isFloating && (
                <span
                  title="手動配置中"
                  className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-amber-400 border border-white dark:border-slate-900"
                />
              )}
            </div>
          );
        })}

        {/* Live Remote Cursors Overlay */}
        {!cleanView &&
          !readOnly &&
          peers.map((peer) => {
            if (peer.cursorX === null || peer.cursorY === null) return null;
            return (
              <div
                key={`cursor-${peer.clientId}`}
                style={{
                  left: `${peer.cursorX}px`,
                  top: `${peer.cursorY}px`,
                  transform: `scale(${1 / camera.zoom})`,
                  transformOrigin: '0 0',
                }}
                className="pointer-events-none absolute z-50 transition-all duration-75"
              >
                <svg viewBox="0 0 18 18" className="w-4 h-4 drop-shadow">
                  <path
                    d="M2 2 L15 7 L9 10 L7 16 Z"
                    fill={peer.avatarColor}
                    stroke="#ffffff"
                    strokeWidth="1.5"
                    strokeLinejoin="round"
                  />
                </svg>
                <span
                  style={{ backgroundColor: peer.avatarColor }}
                  className="ml-3 -mt-1 inline-block px-1.5 py-0.5 rounded-full text-[10px] font-bold text-white whitespace-nowrap shadow"
                >
                  {peer.userName}
                </span>
              </div>
            );
          })}

        {/* Selected Connection Waypoint Handles (above nodes for easy dragging) */}
        {!isViewerOnly &&
          selectedConnectionId &&
          (() => {
            const activeConn = effectiveConnections.find((c) => c.id === selectedConnectionId);
            if (!activeConn || activeConn.waypoints.length === 0) return null;
            return activeConn.waypoints.map((wp, idx) => (
              <button
                key={`wp-${activeConn.id}-${idx}`}
                type="button"
                data-waypoint-handle={idx}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setDragWaypoint({
                    connId: activeConn.id,
                    index: idx,
                    curX: wp.x,
                    curY: wp.y,
                  });
                }}
                onClick={(e) => e.stopPropagation()}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  const nextWps = activeConn.waypoints.filter((_, i) => i !== idx);
                  updateConnection(activeConn.id, {
                    waypoints: nextWps.length > 0 ? nextWps : undefined,
                  });
                }}
                style={{
                  left: `${wp.x}px`,
                  top: `${wp.y}px`,
                  transform: 'translate(-50%, -50%)',
                  borderColor: activeConn.color,
                  zIndex: 25,
                }}
                className="pointer-events-auto absolute w-3.5 h-3.5 rounded-full bg-white dark:bg-slate-900 border-2 shadow-md hover:scale-125 transition-transform cursor-grab active:cursor-grabbing"
                title="ドラッグで変形 / ダブルクリックで中継点削除"
              />
            ));
          })()}

        {/* Direct Circular Blue '+' Quick-Add Buttons on Selected Node */}
        {!isViewerOnly &&
          !boundaryPickMode &&
          selectedNodeIds.length === 1 &&
          selectedLayoutNode &&
          selectedMindNode &&
          !editingNodeId &&
          !dragNode?.active &&
          !isPanning &&
          !connectingFromId && (() => {
            const isLeft = selectedLayoutNode.side === 'left';
            const isDown = selectedLayoutNode.side === 'down';
            const childBtnX = isDown
              ? selectedLayoutNode.x
              : isLeft
              ? selectedLayoutNode.x - selectedLayoutNode.width / 2 - 22
              : selectedLayoutNode.x + selectedLayoutNode.width / 2 + 22;
            const childBtnY = isDown
              ? selectedLayoutNode.y + selectedLayoutNode.height / 2 + 20
              : selectedLayoutNode.y;

            const sibBtnX = isDown
              ? selectedLayoutNode.x + selectedLayoutNode.width / 2 + 22
              : selectedLayoutNode.x;
            const sibBtnY = isDown
              ? selectedLayoutNode.y
              : selectedLayoutNode.y + selectedLayoutNode.height / 2 + 20;

            return (
              <>
                <button
                  type="button"
                  data-quick-add="child"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    addChild(selectedLayoutNode.id, true);
                  }}
                  style={{
                    left: `${childBtnX}px`,
                    top: `${childBtnY}px`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className="pointer-events-auto absolute z-30 w-6 h-6 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-white shadow-md hover:scale-110 transition-transform flex items-center justify-center cursor-pointer"
                  title="子トピックを追加 (Tab)"
                >
                  <Plus className="w-3.5 h-3.5 stroke-[2.6]" />
                </button>

                {!selectedIsPrimaryRoot && (
                  <button
                    type="button"
                    data-quick-add="sibling"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => {
                      e.stopPropagation();
                      addSibling(selectedLayoutNode.id, true);
                    }}
                    style={{
                      left: `${sibBtnX}px`,
                      top: `${sibBtnY}px`,
                      transform: 'translate(-50%, -50%)',
                    }}
                    className="pointer-events-auto absolute z-30 w-6 h-6 rounded-full bg-[#2563eb] hover:bg-[#1d4ed8] text-white shadow-md hover:scale-110 transition-transform flex items-center justify-center cursor-pointer"
                    title="兄弟トピックを追加 (Enter)"
                  >
                    <Plus className="w-3.5 h-3.5 stroke-[2.6]" />
                  </button>
                )}
              </>
            );
          })()}
      </div>

      {/* Multi-Node Selection Floating Bar */}
      {multiPillPos && (
        <div
          style={{
            left: `${multiPillPos.x}px`,
            top: `${multiPillPos.y}px`,
            transform: 'translateX(-50%)',
          }}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="absolute z-40 ma-pill rounded-2xl px-2.5 py-1.5 flex items-center gap-2 text-xs shadow-xl"
        >
          <span className="font-bold text-slate-700 dark:text-slate-200 whitespace-nowrap">
            {multiSelectedIds.length}個選択中
          </span>
          <button
            type="button"
            onClick={() => createBoundaryForNodes(multiSelectedIds)}
            className="px-2.5 py-1 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold whitespace-nowrap cursor-pointer"
          >
            境界線で囲む
          </button>
          {multiSelectedNonRootCount > 0 && (
            <button
              type="button"
              onClick={deleteSelectedNodes}
              className="px-2 py-1 rounded-xl text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/50 font-semibold whitespace-nowrap cursor-pointer"
            >
              削除
            </button>
          )}
          <button
            type="button"
            onClick={() => selectNode(null)}
            className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
            title="選択解除"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Boundary Inline Editor Popover */}
      {!isViewerOnly && selectedBoundaryLayout && selectedBoundaryData && (
        <div
          style={{
            left: `${Math.max(
              165,
              Math.min(
                viewportRect.width - 165,
                (selectedBoundaryLayout.x + selectedBoundaryLayout.width / 2) * camera.zoom + camera.x
              )
            )}px`,
            top: `${Math.max(
              70,
              Math.min(
                viewportRect.height - 110,
                selectedBoundaryLayout.y * camera.zoom + camera.y - 54
              )
            )}px`,
            transform: 'translateX(-50%)',
          }}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="absolute z-40 ma-pill rounded-2xl p-2 flex flex-wrap items-center gap-1.5 text-xs shadow-xl max-w-[92vw]"
        >
          <input
            type="text"
            value={selectedBoundaryData.label ?? ''}
            onChange={(e) => updateBoundary(selectedBoundaryData.id, { label: e.target.value })}
            placeholder="境界ラベル..."
            className="w-24 px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <div className="flex items-center gap-1">
            {BOUNDARY_COLORS.map((bc) => (
              <button
                key={bc}
                type="button"
                onClick={() => updateBoundary(selectedBoundaryData.id, { color: bc })}
                className={`w-4 h-4 rounded-full cursor-pointer ${
                  selectedBoundaryData.color === bc ? 'ring-2 ring-offset-1 ring-slate-400' : ''
                }`}
                style={{ backgroundColor: bc }}
              />
            ))}
          </div>
          <button
            type="button"
            onClick={() =>
              updateBoundary(selectedBoundaryData.id, {
                shape: selectedBoundaryData.shape === 'cloud' ? 'rounded' : 'cloud',
              })
            }
            className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[10px] font-semibold cursor-pointer"
          >
            {selectedBoundaryData.shape === 'cloud' ? '破線' : '実線'}
          </button>
          <button
            type="button"
            onClick={() => deleteBoundary(selectedBoundaryData.id)}
            className="p-1 rounded-lg text-rose-500 hover:bg-rose-500/15 cursor-pointer"
            title="境界線を削除"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Connection Inline Editor Popover */}
      {!isViewerOnly && selectedConnectionLayout && selectedConnectionData && (() => {
        const midScreenY = selectedConnectionLayout.midY * camera.zoom + camera.y;
        const connTop =
          midScreenY > 215
            ? Math.max(72, Math.min(viewportRect.height - 135, midScreenY - 136))
            : Math.min(viewportRect.height - 135, Math.max(72, midScreenY + 26));
        return (
        <div
          style={{
            left: `${Math.max(
              175,
              Math.min(
                viewportRect.width - 175,
                selectedConnectionLayout.midX * camera.zoom + camera.x
              )
            )}px`,
            top: `${connTop}px`,
            transform: 'translateX(-50%)',
          }}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="absolute z-40 ma-pill rounded-2xl p-2.5 flex flex-col gap-2 text-xs shadow-xl max-w-[94vw]"
        >
          <div className="flex items-center gap-1.5 flex-wrap">
            <input
              type="text"
              value={selectedConnectionData.label ?? ''}
              onChange={(e) => updateConnection(selectedConnectionData.id, { label: e.target.value })}
              placeholder="ラベル..."
              className="w-24 px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="button"
              onClick={() =>
                updateConnection(selectedConnectionData.id, {
                  dashed: !(selectedConnectionData.dashed ?? true),
                })
              }
              className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[10px] font-semibold cursor-pointer"
            >
              {selectedConnectionData.dashed ?? true ? '破線' : '実線'}
            </button>
            {(selectedConnectionData.waypoints?.length ?? 0) > 0 && (
              <button
                type="button"
                onClick={() =>
                  updateConnection(selectedConnectionData.id, { waypoints: undefined })
                }
                className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[10px] font-semibold cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                中継点リセット
              </button>
            )}
            <button
              type="button"
              onClick={() => deleteConnection(selectedConnectionData.id)}
              className="ml-auto p-1 rounded-lg text-rose-500 hover:bg-rose-500/15 cursor-pointer"
              title="関連線を削除"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <div className="flex items-center gap-1 pr-1.5 border-r border-slate-200 dark:border-slate-700">
              {CONN_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => updateConnection(selectedConnectionData.id, { color: c })}
                  className={`w-3.5 h-3.5 rounded-full cursor-pointer ${
                    (selectedConnectionData.color ?? '#94a3b8') === c
                      ? 'ring-2 ring-offset-1 ring-slate-400'
                      : ''
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
            <label className="flex items-center gap-1 text-[10px] text-slate-500">
              <span>始点</span>
              <select
                value={selectedConnectionData.startMarker ?? 'none'}
                onChange={(e) =>
                  updateConnection(selectedConnectionData.id, {
                    startMarker: e.target.value as ConnectionMarkerShape,
                  })
                }
                className="px-1.5 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                {MARKER_SHAPES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex items-center gap-1 text-[10px] text-slate-500">
              <span>終点</span>
              <select
                value={selectedConnectionData.endMarker ?? 'arrow'}
                onChange={(e) =>
                  updateConnection(selectedConnectionData.id, {
                    endMarker: e.target.value as ConnectionMarkerShape,
                  })
                }
                className="px-1.5 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[10px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                {MARKER_SHAPES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="text-[10px] text-slate-400">
            線上をダブルクリックで中継点追加 / 中継点ダブルクリックで削除
          </div>
        </div>
        );
      })()}

      {/* Floating Context Toolbar */}
      {!isViewerOnly &&
        !boundaryPickMode &&
        selectedNodeIds.length === 1 &&
        selectedLayoutNode &&
        !editingNodeId &&
        !dragNode?.active &&
        !isPanning &&
        !connectingFromId && (
          <FloatingToolbar
            layoutNode={selectedLayoutNode}
            viewportRect={viewportRect}
            camera={camera}
          />
        )}
    </div>
  );
};
