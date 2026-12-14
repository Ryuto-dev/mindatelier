import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FileText, Plus } from 'lucide-react';
import {
  computeLayout,
  findSpatialNeighbor,
  type LayoutResult,
  type MeasuredSize,
} from '../engine/layout';
import { getThemeById } from '../engine/themes';
import { isGlobalImeComposing, useImeGuard } from '../engine/ime';
import { useEditorStore } from '../store/useEditorStore';
import { FloatingToolbar } from './FloatingToolbar';

interface MindCanvasProps {
  wheelMode: 'trackpad' | 'mouse';
  onLayoutReady?: (controls: {
    fitView: () => void;
    centerRoot: () => void;
    focusNode: (nodeId: string) => void;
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

export const MindCanvas: React.FC<MindCanvasProps> = ({ wheelMode, onLayoutReady }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [viewportRect, setViewportRect] = useState<DOMRect>(() => new DOMRect(0, 0, 1200, 800));
  const [measuredSizes, setMeasuredSizes] = useState<Map<string, MeasuredSize>>(() => new Map());

  const doc = useEditorStore((s) => s.doc);
  const selectedNodeId = useEditorStore((s) => s.selectedNodeId);
  const editingNodeId = useEditorStore((s) => s.editingNodeId);
  const initialEditText = useEditorStore((s) => s.initialEditText);
  const focusMode = useEditorStore((s) => s.focusMode);
  const searchQuery = useEditorStore((s) => s.searchQuery);
  const camera = useEditorStore((s) => s.camera);

  const selectNode = useEditorStore((s) => s.selectNode);
  const startEditing = useEditorStore((s) => s.startEditing);
  const stopEditing = useEditorStore((s) => s.stopEditing);
  const setCamera = useEditorStore((s) => s.setCamera);
  const addChild = useEditorStore((s) => s.addChild);
  const addSibling = useEditorStore((s) => s.addSibling);
  const addFloatingTopic = useEditorStore((s) => s.addFloatingTopic);
  const updateNodeText = useEditorStore((s) => s.updateNodeText);
  const updateNodeStyle = useEditorStore((s) => s.updateNodeStyle);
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

  useEffect(() => {
    onLayoutReady?.({
      fitView: () => fitView(1.15),
      centerRoot,
      focusNode,
    });
  }, [onLayoutReady, fitView, centerRoot, focusNode]);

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

  // Global keyboard shortcuts (when NOT typing in input/textarea)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spacePressedRef.current = true;
      }
      if (isGlobalImeComposing(e)) return;

      const activeTag = document.activeElement?.tagName.toLowerCase();
      const isInputFocused =
        activeTag === 'input' ||
        activeTag === 'textarea' ||
        (document.activeElement as HTMLElement | null)?.isContentEditable;

      if (isInputFocused || editingNodeId) return;
      const state = useEditorStore.getState();
      if (state.commandPaletteOpen || state.appearanceOpen || !state.doc) return;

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
    editingNodeId,
    addChild,
    addSibling,
    toggleCollapse,
    deleteNode,
    startEditing,
    selectNode,
    updateNodeStyle,
    undo,
    redo,
    fitView,
    centerRoot,
    setCamera,
  ]);

  // Wheel zoom & trackpad pan
  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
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
    if (editingNodeId) {
      commitEdit(true);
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

  // Touch pinch zoom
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
    if (e.target !== containerRef.current && (e.target as HTMLElement).dataset.canvasBg !== '1') {
      return;
    }
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const worldX = (e.clientX - rect.left - camera.x) / camera.zoom;
    const worldY = (e.clientY - rect.top - camera.y) / camera.zoom;
    addFloatingTopic(Math.round(worldX), Math.round(worldY), true);
  };

  // Focus mode active chain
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

  // Viewport culling bounds in world space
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

  // Grid background CSS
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

  return (
    <div
      ref={containerRef}
      data-canvas-bg="1"
      style={bgStyle}
      onWheel={handleWheel}
      onPointerDown={handleCanvasPointerDown}
      onDoubleClick={handleDoubleClickCanvas}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onContextMenu={(e) => e.preventDefault()}
      className={`relative w-full h-full overflow-hidden select-none touch-none ${
        isPanning ? 'cursor-grabbing' : 'cursor-default'
      }`}
    >
      {/* Transformed World Layer */}
      <div
        data-canvas-bg="1"
        style={{
          transform: `translate3d(${camera.x}px, ${camera.y}px, 0) scale(${camera.zoom})`,
          transformOrigin: '0 0',
        }}
        className="absolute inset-0 pointer-events-none"
      >
        {/* SVG Edges & Junction Rings Layer */}
        <svg
          className="overflow-visible absolute top-0 left-0 pointer-events-none"
          width="1"
          height="1"
        >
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

          {/* Hollow circular junction rings (click to collapse / expand) */}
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
          const isDraggingSelf = dragNode?.active && dragNode.nodeId === node.id;
          const isMatched = q !== '' && node.text.toLowerCase().includes(q);
          const dimmed = focusChain !== null && !focusChain.has(node.id);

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
          const borderColor = isHoverTarget
            ? '#10b981'
            : isSelected
            ? focusRingColor
            : node.style.borderColor ?? (isRoot ? theme.rootBorder : ln.branchColor);

          const borderStyleCss: React.CSSProperties =
            isSelected || isHoverTarget
              ? {
                  border: `2px solid ${borderColor}`,
                  boxShadow: isHoverTarget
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

          return (
            <div
              key={node.id}
              ref={nodeMeasureRef(node.id)}
              data-node-id={node.id}
              onPointerDown={(e) => handleNodePointerDown(e, node.id, ln)}
              onDoubleClick={(e) => {
                e.stopPropagation();
                startEditing(node.id, null);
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
              }}
              className={`pointer-events-auto absolute max-w-[340px] min-w-[52px] px-2.5 py-1 transition-colors cursor-pointer ${
                isBorderless && !isSelected
                  ? theme.isDark
                    ? 'hover:bg-white/[0.06]'
                    : 'hover:bg-slate-900/[0.04]'
                  : ''
              } ${isMatched ? 'ring-4 ring-amber-400/75' : ''}`}
            >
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
                  <span>{node.text || ' '}</span>
                  {node.noteMarkdown && (
                    <FileText
                      className="w-3.5 h-3.5 shrink-0 opacity-60"
                      aria-label="ノートあり"
                    />
                  )}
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

        {/* Direct Circular Blue '+' Quick-Add Buttons on Selected Node */}
        {selectedLayoutNode &&
          selectedMindNode &&
          !editingNodeId &&
          !dragNode?.active &&
          !isPanning && (() => {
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

      {/* Floating Context Toolbar */}
      {selectedLayoutNode && !editingNodeId && !dragNode?.active && !isPanning && (
        <FloatingToolbar
          layoutNode={selectedLayoutNode}
          viewportRect={viewportRect}
          camera={camera}
        />
      )}
    </div>
  );
};
