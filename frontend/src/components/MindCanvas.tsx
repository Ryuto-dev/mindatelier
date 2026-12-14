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
import { useEditorStore, type CameraState } from '../store/useEditorStore';
import type { MindMapDocument, PeerPresence } from '../types/mindmap';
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
  shiftKey: boolean;
}

const CONN_COLORS = ['#6366f1', '#2563eb', '#059669', '#d97706', '#e11d48', '#64748b'];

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
  const selectedConnectionId = useEditorStore((s) => s.selectedConnectionId);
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
  const selectConnection = useEditorStore((s) => s.selectConnection);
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
  const detachToFloating = useEditorStore((s) => s.detachToFloating);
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
  const hasCenteredInitiallyRef = useRef(false);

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
    (exitEdit = true) => {
      if (!editingNodeId) return;
      updateNodeText(editingNodeId, editDraft);
      if (exitEdit) stopEditing();
    },
    [editingNodeId, editDraft, updateNodeText, stopEditing]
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
      if (e.key === 'Escape' && useEditorStore.getState().connectingFromId) {
        e.preventDefault();
        cancelConnecting();
        return;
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
    deleteConnection,
    cancelConnecting,
    startEditing,
    selectNode,
    updateNodeStyle,
    undo,
    redo,
    fitView,
    centerRoot,
    setCamera,
  ]);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (disablePanZoom) return;
    e.preventDefault();
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const pointerX = e.clientX - rect.left;
    const pointerY = e.clientY - rect.top;

    const shouldZoom = e.ctrlKey || e.metaKey || wheelMode === 'mouse';
    if (shouldZoom) {
      const factor = Math.exp(-e.deltaY * 0.0022);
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

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disablePanZoom) return;
    if (editingNodeId) {
      commitEdit(true);
    }
    if (connectingFromId) {
      cancelConnecting();
      return;
    }
    if (e.button === 0 || e.button === 1 || e.button === 2) {
      setIsPanning(true);
      panStartRef.current = {
        x: e.clientX,
        y: e.clientY,
        camX: camera.x,
        camY: camera.y,
      };
      if (e.button === 0 && !spacePressedRef.current) {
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
    selectNode(nodeId);
    if (isViewerOnly) return;

    const node = doc.nodes[nodeId];
    const isPrimaryRoot = node.parentId === null && !node.isFloating;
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
      shiftKey: e.shiftKey,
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

      if (dragNode && doc) {
        const dist = Math.hypot(
          e.clientX - dragNode.startClientX,
          e.clientY - dragNode.startClientY
        );
        const active = dragNode.active || dist > 6;
        const rect = containerRef.current?.getBoundingClientRect();
        let hoverTargetId: string | null = null;

        if (active && rect && !e.shiftKey) {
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
                shiftKey: e.shiftKey,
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

      if (dragNode) {
        if (dragNode.active) {
          const dxWorld = (e.clientX - dragNode.startClientX) / camera.zoom;
          const dyWorld = (e.clientY - dragNode.startClientY) / camera.zoom;

          if (dragNode.hoverTargetId) {
            reparentNode(dragNode.nodeId, dragNode.hoverTargetId);
          } else if (e.shiftKey && !dragNode.isFloatingRoot) {
            detachToFloating(
              dragNode.nodeId,
              dragNode.origLayoutX + dxWorld,
              dragNode.origLayoutY + dyWorld
            );
          } else if (dragNode.isFloatingRoot) {
            setFloatingPosition(
              dragNode.nodeId,
              dragNode.origFloatingX + dxWorld,
              dragNode.origFloatingY + dyWorld
            );
          } else {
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

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [
    isPanning,
    dragNode,
    doc,
    camera,
    setCamera,
    reparentNode,
    detachToFloating,
    setFloatingPosition,
    setManualOffset,
  ]);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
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

  const selectedLayoutNode = selectedNodeId ? layout.nodes.get(selectedNodeId) ?? null : null;
  const selectedMindNode = selectedNodeId ? doc.nodes[selectedNodeId] ?? null : null;
  const selectedIsPrimaryRoot =
    selectedMindNode !== null && selectedMindNode.parentId === null && !selectedMindNode.isFloating;

  const selectedConnectionLayout = selectedConnectionId
    ? layout.connections.find((c) => c.id === selectedConnectionId) ?? null
    : null;
  const selectedConnectionData =
    selectedConnectionId && doc.connections ? doc.connections[selectedConnectionId] ?? null : null;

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
      onWheel={handleWheel}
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
        connectingFromId ? 'cursor-crosshair' : isPanning ? 'cursor-grabbing' : 'cursor-default'
      }`}
    >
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

      {/* Transformed World Layer */}
      <div
        data-canvas-bg="1"
        style={{
          transform: `translate3d(${camera.x}px, ${camera.y}px, 0) scale(${camera.zoom})`,
          transformOrigin: '0 0',
        }}
        className="absolute inset-0 pointer-events-none"
      >
        {/* SVG Layer: Boundaries -> Branch Edges -> Junctions -> Cross Connections */}
        <svg
          className="overflow-visible absolute top-0 left-0 pointer-events-none"
          width="1"
          height="1"
        >
          <defs>
            {CONN_COLORS.map((c) => (
              <marker
                key={c}
                id={`arrow-${c.slice(1)}`}
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill={c} />
              </marker>
            ))}
          </defs>

          {/* Subtree Boundaries */}
          {layout.boundaries.map((b) => {
            const dimmed = focusChain !== null && !focusChain.has(b.rootNodeId);
            return (
              <g key={b.id} opacity={dimmed ? 0.14 : 1}>
                <rect
                  x={b.x}
                  y={b.y}
                  width={b.width}
                  height={b.height}
                  rx={18}
                  fill={b.color}
                  fillOpacity={0.07}
                  stroke={b.color}
                  strokeWidth={1.8}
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

          {/* Branch Edges */}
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

          {/* Hollow circular junction rings */}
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

          {/* Cross-Branch Connections */}
          {layout.connections.map((conn) => {
            const isSel = selectedConnectionId === conn.id;
            const markerColor = CONN_COLORS.includes(conn.color) ? conn.color.slice(1) : '6366f1';
            return (
              <g
                key={conn.id}
                onPointerDown={(e) => e.stopPropagation()}
              onClick={(e) => {
                  if (readOnly) return;
                  e.stopPropagation();
                  selectConnection(conn.id);
                }}
                className="pointer-events-auto cursor-pointer"
              >
                <path d={conn.d} fill="none" stroke="transparent" strokeWidth={14} />
                <path
                  d={conn.d}
                  fill="none"
                  stroke={conn.color}
                  strokeWidth={isSel ? 3 : 2}
                  strokeDasharray={conn.dashed ? '6 4' : undefined}
                  markerEnd={`url(#arrow-${markerColor})`}
                />
                {conn.label && (
                  <g transform={`translate(${conn.midX}, ${conn.midY})`}>
                    <rect
                      x={-(conn.label.length * 6 + 10)}
                      y={-10}
                      width={conn.label.length * 12 + 20}
                      height={20}
                      rx={10}
                      fill={theme.canvasBg}
                      stroke={conn.color}
                      strokeWidth={1.2}
                    />
                    <text
                      x={0}
                      y={3.5}
                      textAnchor="middle"
                      fill={conn.color}
                      fontSize="11"
                      fontWeight="600"
                    >
                      {conn.label}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

          {/* Drag-to-reparent preview line */}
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
          const isSelected = selectedNodeId === node.id;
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

          const bgColor = isBorderless
            ? isSelected
              ? theme.isDark
                ? 'rgba(56, 189, 248, 0.1)'
                : 'rgba(37, 99, 235, 0.04)'
              : 'transparent'
            : shape === 'underline'
            ? 'transparent'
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
              className={`pointer-events-auto absolute max-w-[360px] min-w-[52px] px-2.5 py-1 transition-colors cursor-pointer ${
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
                      commitEdit(false);
                      addChild(node.id, true);
                    } else if (e.key === 'Escape') {
                      e.preventDefault();
                      commitEdit(true);
                    }
                  }}
                  className="bg-transparent border-0 focus:outline-none resize-none w-full min-w-[100px] leading-snug text-center"
                  style={{ color: textColor, fontSize: 'inherit', fontWeight: 'inherit' }}
                />
              ) : (
                <div className="flex items-center justify-center gap-1.5 whitespace-pre-wrap break-words leading-snug text-center">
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
                  <span className={node.task?.checked ? 'line-through opacity-55' : ''}>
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

              {/* Subtle selected corner anchor dot */}
              {isSelected && !isEditing && (
                <span
                  style={{ borderColor: focusRingColor, backgroundColor: theme.canvasBg }}
                  className="absolute -bottom-1 -right-1 w-2 h-2 rounded-full border-[1.5px]"
                />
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

        {/* Direct Circular Blue '+' Quick-Add Buttons on Selected Node */}
        {!isViewerOnly &&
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

      {/* Connection Inline Editor Popover */}
      {!isViewerOnly && selectedConnectionLayout && selectedConnectionData && (
        <div
          style={{
            left: `${Math.max(
              150,
              Math.min(
                viewportRect.width - 150,
                selectedConnectionLayout.midX * camera.zoom + camera.x
              )
            )}px`,
            top: `${Math.max(
              72,
              Math.min(
                viewportRect.height - 90,
                selectedConnectionLayout.midY * camera.zoom + camera.y - 44
              )
            )}px`,
            transform: 'translateX(-50%)',
          }}
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          className="absolute z-40 ma-pill rounded-2xl p-2 flex items-center gap-1.5 text-xs shadow-xl"
        >
          <input
            type="text"
            value={selectedConnectionData.label ?? ''}
            onChange={(e) => updateConnection(selectedConnectionData.id, { label: e.target.value })}
            placeholder="ラベル..."
            className="w-24 px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          {CONN_COLORS.slice(0, 4).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => updateConnection(selectedConnectionData.id, { color: c })}
              className={`w-4 h-4 rounded-full cursor-pointer ${
                selectedConnectionData.color === c ? 'ring-2 ring-offset-1 ring-slate-400' : ''
              }`}
              style={{ backgroundColor: c }}
            />
          ))}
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
          <button
            type="button"
            onClick={() => deleteConnection(selectedConnectionData.id)}
            className="p-1 rounded-lg text-rose-500 hover:bg-rose-500/15 cursor-pointer"
            title="関連線を削除"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Floating Context Toolbar */}
      {!isViewerOnly &&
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
