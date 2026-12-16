import type { ConnectionMarkerShape, ConnectionPoint, MindMapDocument, MindNode } from '../types/mindmap';
import { getThemeById } from './themes';

export interface MeasuredSize {
  width: number;
  height: number;
}

export interface LayoutNode {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  depth: number;
  side: 'center' | 'left' | 'right' | 'down';
  branchColor: string;
  hiddenChildCount: number;
}

export interface LayoutEdge {
  id: string;
  fromId: string;
  toId: string;
  d: string;
  color: string;
  strokeWidth: number;
}

export interface LayoutJunction {
  nodeId: string;
  x: number;
  y: number;
  color: string;
  collapsed: boolean;
  hiddenChildCount: number;
  side: 'left' | 'right' | 'down';
}

export interface LayoutBoundary {
  id: string;
  rootNodeId: string;
  nodeIds: string[];
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  shape: 'rounded' | 'cloud';
  label?: string;
}

export interface LayoutConnection {
  id: string;
  fromId: string;
  toId: string;
  d: string;
  midX: number;
  midY: number;
  color: string;
  dashed: boolean;
  startMarker: ConnectionMarkerShape;
  endMarker: ConnectionMarkerShape;
  waypoints: ConnectionPoint[];
  anchorPoints: ConnectionPoint[];
  label?: string;
}

export interface TaskRollup {
  done: number;
  total: number;
}

export interface LayoutResult {
  nodes: Map<string, LayoutNode>;
  edges: LayoutEdge[];
  junctions: LayoutJunction[];
  boundaries: LayoutBoundary[];
  connections: LayoutConnection[];
  taskRollups: Map<string, TaskRollup>;
  childrenMap: Map<string, MindNode[]>;
  rootId: string | null;
  floatingRoots: MindNode[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

const H_GAP = 54;
const ROOT_H_GAP = 74;
const V_GAP = 14;
const ORG_H_GAP = 26;
const ORG_V_GAP = 58;

function estimateSize(node: MindNode, isRoot: boolean): MeasuredSize {
  const lines = (node.text || ' ').split('\n');
  const maxChars = Math.max(3, ...lines.map((l) => l.length));
  const fontSize = node.style.fontSize ?? (isRoot ? 19 : 14);
  const iconExtra = (node.icons?.length ?? 0) * 18;
  const taskExtra = node.task ? 22 : 0;
  const portalExtra = node.portalLink ? 24 : 0;
  const hasImages = (node.attachments ?? []).some((a) => a.isImage);
  const hasDocs = (node.attachments ?? []).some((a) => !a.isImage);

  const manualWidth =
    typeof node.style.width === 'number' && node.style.width > 0 ? node.style.width : null;

  const estWidth = manualWidth
    ? Math.max(64, manualWidth)
    : Math.max(
        isRoot ? 132 : 76,
        maxChars * (fontSize * 0.92) + 28 + iconExtra + taskExtra + portalExtra,
        hasImages ? 156 : 0
      );

  let visualLineCount = lines.length;
  if (manualWidth) {
    const innerWidth = Math.max(32, estWidth - 24 - iconExtra - taskExtra - portalExtra);
    const charsPerLine = Math.max(2, Math.floor(innerWidth / (fontSize * 0.9)));
    visualLineCount = lines.reduce(
      (sum, l) => sum + Math.max(1, Math.ceil(Math.max(1, l.length) / charsPerLine)),
      0
    );
  }

  const estHeight =
    Math.max(isRoot ? 40 : 28, visualLineCount * (fontSize * 1.45) + 12) +
    (hasImages ? 88 : 0) +
    (hasDocs ? 26 : 0);
  return { width: estWidth, height: estHeight };
}

export function sortNodes(nodes: MindNode[]): MindNode[] {
  return [...nodes].sort((a, b) => {
    if (a.order < b.order) return -1;
    if (a.order > b.order) return 1;
    return a.id.localeCompare(b.id);
  });
}

export function countAllDescendants(
  nodeId: string,
  childrenMap: Map<string, MindNode[]>,
  visited = new Set<string>()
): number {
  if (visited.has(nodeId)) return 0;
  visited.add(nodeId);
  const kids = childrenMap.get(nodeId) ?? [];
  let total = kids.length;
  for (const k of kids) {
    total += countAllDescendants(k.id, childrenMap, visited);
  }
  return total;
}

export function buildSafeHierarchy(doc: MindMapDocument): {
  rootId: string | null;
  floatingRoots: MindNode[];
  childrenMap: Map<string, MindNode[]>;
  safeParentMap: Map<string, string | null>;
} {
  const allNodes = Object.values(doc.nodes);
  if (allNodes.length === 0) {
    return { rootId: null, floatingRoots: [], childrenMap: new Map(), safeParentMap: new Map() };
  }

  const primaryRoot =
    doc.nodes['node-root'] ??
    allNodes.find((n) => n.parentId === null && !n.isFloating) ??
    allNodes[0];

  const safeParentMap = new Map<string, string | null>();
  for (const n of allNodes) {
    if (n.id === primaryRoot.id || n.isFloating || !n.parentId || !doc.nodes[n.parentId]) {
      safeParentMap.set(n.id, null);
    } else {
      safeParentMap.set(n.id, n.parentId);
    }
  }

  for (const n of allNodes) {
    const chain = new Set<string>();
    let cur: string | null = n.id;
    while (cur) {
      if (chain.has(cur)) {
        safeParentMap.set(cur, primaryRoot.id);
        break;
      }
      chain.add(cur);
      cur = safeParentMap.get(cur) ?? null;
    }
  }

  const childrenMap = new Map<string, MindNode[]>();
  const floatingRoots: MindNode[] = [];

  for (const n of allNodes) {
    const p = safeParentMap.get(n.id) ?? null;
    if (p === null) {
      if (n.id !== primaryRoot.id) {
        floatingRoots.push(n);
      }
    } else {
      const list = childrenMap.get(p) ?? [];
      list.push(n);
      childrenMap.set(p, list);
    }
  }

  for (const [k, list] of childrenMap.entries()) {
    childrenMap.set(k, sortNodes(list));
  }

  return {
    rootId: primaryRoot.id,
    floatingRoots: sortNodes(floatingRoots),
    childrenMap,
    safeParentMap,
  };
}

export function computeLayout(
  doc: MindMapDocument,
  measuredSizes: Map<string, MeasuredSize>
): LayoutResult {
  const theme = getThemeById(doc.meta.themeId);
  const { rootId, floatingRoots, childrenMap } = buildSafeHierarchy(doc);
  const layoutNodes = new Map<string, LayoutNode>();
  const edges: LayoutEdge[] = [];
  const junctions: LayoutJunction[] = [];
  const boundaries: LayoutBoundary[] = [];
  const connections: LayoutConnection[] = [];
  const taskRollups = new Map<string, TaskRollup>();

  if (!rootId) {
    return {
      nodes: layoutNodes,
      edges,
      junctions,
      boundaries,
      connections,
      taskRollups,
      childrenMap,
      rootId: null,
      floatingRoots: [],
      bounds: { minX: -200, minY: -200, maxX: 200, maxY: 200 },
    };
  }

  // Bottom-up task rollup computation (across full hierarchy)
  const rollupVisited = new Set<string>();
  const computeTaskRollup = (nodeId: string): TaskRollup => {
    if (rollupVisited.has(nodeId)) return { done: 0, total: 0 };
    rollupVisited.add(nodeId);
    const kids = childrenMap.get(nodeId) ?? [];
    let done = 0;
    let total = 0;
    for (const k of kids) {
      if (k.task) {
        total += 1;
        if (k.task.checked) done += 1;
      }
      const sub = computeTaskRollup(k.id);
      done += sub.done;
      total += sub.total;
    }
    if (total > 0) {
      taskRollups.set(nodeId, { done, total });
    }
    return { done, total };
  };
  computeTaskRollup(rootId);
  floatingRoots.forEach((f) => computeTaskRollup(f.id));

  const getSize = (node: MindNode, isRoot: boolean): MeasuredSize => {
    return measuredSizes.get(node.id) ?? estimateSize(node, isRoot);
  };

  const spanCache = new Map<string, number>();

  const measureVerticalSpan = (nodeId: string): number => {
    if (spanCache.has(nodeId)) return spanCache.get(nodeId)!;
    const node = doc.nodes[nodeId];
    const sz = getSize(node, nodeId === rootId);
    const children = node.collapsed ? [] : childrenMap.get(nodeId) ?? [];
    if (children.length === 0) {
      spanCache.set(nodeId, sz.height);
      return sz.height;
    }
    let kidsTotal = 0;
    children.forEach((c, idx) => {
      kidsTotal += measureVerticalSpan(c.id);
      if (idx > 0) kidsTotal += V_GAP;
    });
    const span = Math.max(sz.height, kidsTotal);
    spanCache.set(nodeId, span);
    return span;
  };

  const measureOrgSpan = (nodeId: string): number => {
    if (spanCache.has(nodeId)) return spanCache.get(nodeId)!;
    const node = doc.nodes[nodeId];
    const sz = getSize(node, nodeId === rootId);
    const children = node.collapsed ? [] : childrenMap.get(nodeId) ?? [];
    if (children.length === 0) {
      spanCache.set(nodeId, sz.width);
      return sz.width;
    }
    let kidsTotal = 0;
    children.forEach((c, idx) => {
      kidsTotal += measureOrgSpan(c.id);
      if (idx > 0) kidsTotal += ORG_H_GAP;
    });
    const span = Math.max(sz.width, kidsTotal);
    spanCache.set(nodeId, span);
    return span;
  };

  const placeHorizontalSubtree = (
    node: MindNode,
    anchorX: number,
    centerY: number,
    direction: 'left' | 'right',
    depth: number,
    branchColor: string,
    isAnchorCenter: boolean,
    inheritedDx: number,
    inheritedDy: number
  ) => {
    const sz = getSize(node, depth === 0);
    let baseX = anchorX;
    if (!isAnchorCenter) {
      baseX = direction === 'right' ? anchorX + sz.width / 2 : anchorX - sz.width / 2;
    }

    const ownDx = node.positionMode === 'manual' && node.manualOffset ? node.manualOffset.dx : 0;
    const ownDy = node.positionMode === 'manual' && node.manualOffset ? node.manualOffset.dy : 0;
    const totalDx = inheritedDx + ownDx;
    const totalDy = inheritedDy + ownDy;

    const finalX = baseX + totalDx;
    const finalY = centerY + totalDy;

    const hiddenChildCount = node.collapsed ? countAllDescendants(node.id, childrenMap) : 0;

    layoutNodes.set(node.id, {
      id: node.id,
      x: finalX,
      y: finalY,
      width: sz.width,
      height: sz.height,
      depth,
      side: depth === 0 ? 'center' : direction,
      branchColor,
      hiddenChildCount,
    });

    if (node.collapsed) return;
    const children = childrenMap.get(node.id) ?? [];
    if (children.length === 0) return;

    let totalSpan = 0;
    children.forEach((c, idx) => {
      totalSpan += measureVerticalSpan(c.id);
      if (idx > 0) totalSpan += V_GAP;
    });

    let cursorY = centerY - totalSpan / 2;
    const nextAnchorX =
      direction === 'right' ? baseX + sz.width / 2 + H_GAP : baseX - sz.width / 2 - H_GAP;

    for (const child of children) {
      const childSpan = measureVerticalSpan(child.id);
      const childCenterY = cursorY + childSpan / 2;
      placeHorizontalSubtree(
        child,
        nextAnchorX,
        childCenterY,
        direction,
        depth + 1,
        branchColor,
        false,
        totalDx,
        totalDy
      );
      cursorY += childSpan + V_GAP;
    }
  };

  const placeOrgSubtree = (
    node: MindNode,
    centerX: number,
    centerY: number,
    depth: number,
    branchColor: string,
    inheritedDx: number,
    inheritedDy: number
  ) => {
    const sz = getSize(node, depth === 0);
    const ownDx = node.positionMode === 'manual' && node.manualOffset ? node.manualOffset.dx : 0;
    const ownDy = node.positionMode === 'manual' && node.manualOffset ? node.manualOffset.dy : 0;
    const totalDx = inheritedDx + ownDx;
    const totalDy = inheritedDy + ownDy;

    const finalX = centerX + totalDx;
    const finalY = centerY + totalDy;
    const hiddenChildCount = node.collapsed ? countAllDescendants(node.id, childrenMap) : 0;

    layoutNodes.set(node.id, {
      id: node.id,
      x: finalX,
      y: finalY,
      width: sz.width,
      height: sz.height,
      depth,
      side: depth === 0 ? 'center' : 'down',
      branchColor,
      hiddenChildCount,
    });

    if (node.collapsed) return;
    const children = childrenMap.get(node.id) ?? [];
    if (children.length === 0) return;

    let totalSpan = 0;
    children.forEach((c, idx) => {
      totalSpan += measureOrgSpan(c.id);
      if (idx > 0) totalSpan += ORG_H_GAP;
    });

    let cursorX = centerX - totalSpan / 2;
    const nextTopY = centerY + sz.height / 2 + ORG_V_GAP;

    children.forEach((child, idx) => {
      const childSpan = measureOrgSpan(child.id);
      const childSz = getSize(child, false);
      const childCenterX = cursorX + childSpan / 2;
      const childColor =
        depth === 0 ? theme.branchPalette[idx % theme.branchPalette.length] : branchColor;
      placeOrgSubtree(
        child,
        childCenterX,
        nextTopY + childSz.height / 2,
        depth + 1,
        childColor,
        totalDx,
        totalDy
      );
      cursorX += childSpan + ORG_H_GAP;
    });
  };

  const root = doc.nodes[rootId];
  const rootSize = getSize(root, true);
  const layoutType = doc.meta.layoutType ?? 'mindmap';

  if (layoutType === 'org') {
    placeOrgSubtree(root, 0, 0, 0, theme.rootBg, 0, 0);
  } else {
    const rootChildren = root.collapsed ? [] : childrenMap.get(rootId) ?? [];
    const hiddenRootCount = root.collapsed ? countAllDescendants(rootId, childrenMap) : 0;

    layoutNodes.set(root.id, {
      id: root.id,
      x: 0,
      y: 0,
      width: rootSize.width,
      height: rootSize.height,
      depth: 0,
      side: 'center',
      branchColor: theme.branchPalette[0],
      hiddenChildCount: hiddenRootCount,
    });

    if (!root.collapsed) {
      const rightChildren: MindNode[] = [];
      const leftChildren: MindNode[] = [];

      if (layoutType === 'tree') {
        rightChildren.push(...rootChildren);
      } else {
        rootChildren.forEach((c, idx) => {
          if (c.side === 'left') {
            leftChildren.push(c);
          } else if (c.side === 'right') {
            rightChildren.push(c);
          } else if (idx % 2 === 0) {
            rightChildren.push(c);
          } else {
            leftChildren.push(c);
          }
        });
      }

      const layoutSideGroup = (list: MindNode[], dir: 'left' | 'right', colorOffset: number) => {
        if (list.length === 0) return;
        let totalSpan = 0;
        list.forEach((c, i) => {
          totalSpan += measureVerticalSpan(c.id);
          if (i > 0) totalSpan += V_GAP;
        });

        let cursorY = -totalSpan / 2;
        const anchorX =
          dir === 'right'
            ? rootSize.width / 2 + ROOT_H_GAP
            : -rootSize.width / 2 - ROOT_H_GAP;

        list.forEach((c, idx) => {
          const span = measureVerticalSpan(c.id);
          const cy = cursorY + span / 2;
          const color = theme.branchPalette[(idx + colorOffset) % theme.branchPalette.length];
          placeHorizontalSubtree(c, anchorX, cy, dir, 1, color, false, 0, 0);
          cursorY += span + V_GAP;
        });
      };

      layoutSideGroup(rightChildren, 'right', 0);
      layoutSideGroup(leftChildren, 'left', rightChildren.length);
    }
  }

  floatingRoots.forEach((fRoot, idx) => {
    const fx = fRoot.x ?? 260;
    const fy = fRoot.y ?? -180 + idx * 90;
    const color = theme.branchPalette[(idx + 3) % theme.branchPalette.length];
    placeHorizontalSubtree(fRoot, fx, fy, 'right', 0, color, true, 0, 0);
  });

  // Edges & hollow circular junction rings
  for (const [parentId, kids] of childrenMap.entries()) {
    const parentLayout = layoutNodes.get(parentId);
    const parentNode = doc.nodes[parentId];
    if (!parentLayout || !parentNode || kids.length === 0) continue;

    const isPrimaryRoot = parentId === rootId;

    if (layoutType === 'org') {
      const jx = parentLayout.x;
      const jy = parentLayout.y + parentLayout.height / 2 + 18;
      const jColor = isPrimaryRoot ? theme.branchPalette[0] : parentLayout.branchColor;

      if (!isPrimaryRoot) {
        edges.push({
          id: `${parentId}-stem`,
          fromId: parentId,
          toId: parentId,
          d: `M ${parentLayout.x} ${parentLayout.y + parentLayout.height / 2} L ${jx} ${jy}`,
          color: jColor,
          strokeWidth: 2,
        });
        junctions.push({
          nodeId: parentId,
          x: jx,
          y: jy,
          color: jColor,
          collapsed: parentNode.collapsed,
          hiddenChildCount: parentLayout.hiddenChildCount,
          side: 'down',
        });
      }

      if (parentNode.collapsed) continue;
      for (const child of kids) {
        const childLayout = layoutNodes.get(child.id);
        if (!childLayout) continue;
        const x1 = isPrimaryRoot ? parentLayout.x : jx;
        const y1 = isPrimaryRoot ? parentLayout.y + parentLayout.height / 2 : jy;
        const x2 = childLayout.x;
        const y2 = childLayout.y - childLayout.height / 2;
        const midY = (y1 + y2) / 2;
        edges.push({
          id: `${parentId}->${child.id}`,
          fromId: parentId,
          toId: child.id,
          d: `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`,
          color: childLayout.branchColor,
          strokeWidth: isPrimaryRoot ? 2.4 : 2,
        });
      }
      continue;
    }

    if (isPrimaryRoot) {
      if (parentNode.collapsed) {
        junctions.push({
          nodeId: parentId,
          x: parentLayout.x + parentLayout.width / 2 + 18,
          y: parentLayout.y,
          color: theme.branchPalette[0],
          collapsed: true,
          hiddenChildCount: parentLayout.hiddenChildCount,
          side: 'right',
        });
        continue;
      }

      for (const child of kids) {
        const childLayout = layoutNodes.get(child.id);
        if (!childLayout) continue;
        const toRight = childLayout.x >= parentLayout.x;
        const dir = toRight ? 1 : -1;
        const x1 = parentLayout.x + dir * (parentLayout.width / 2 + 4);
        const yBias = Math.max(-10, Math.min(10, (childLayout.y - parentLayout.y) * 0.08));
        const y1 = parentLayout.y + yBias;
        const x2 = childLayout.x - dir * (childLayout.width / 2 + 2);
        const y2 = childLayout.y;
        const dx = Math.abs(x2 - x1);

        const cx1 = x1 + dir * Math.max(18, dx * 0.25);
        const cy1 = y2;
        const cx2 = x2 - dir * Math.max(20, dx * 0.48);
        const cy2 = y2;

        edges.push({
          id: `${parentId}->${child.id}`,
          fromId: parentId,
          toId: child.id,
          d: `M ${x1} ${y1} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${x2} ${y2}`,
          color: childLayout.branchColor,
          strokeWidth: 2.4,
        });
      }
    } else {
      const dir = parentLayout.side === 'left' ? -1 : 1;
      const stemStartX = parentLayout.x + dir * (parentLayout.width / 2 + 2);
      const jx = parentLayout.x + dir * (parentLayout.width / 2 + 18);
      const jy = parentLayout.y;
      const jColor = parentLayout.branchColor;

      edges.push({
        id: `${parentId}-stem`,
        fromId: parentId,
        toId: parentId,
        d: `M ${stemStartX} ${jy} L ${jx} ${jy}`,
        color: jColor,
        strokeWidth: 2,
      });

      junctions.push({
        nodeId: parentId,
        x: jx,
        y: jy,
        color: jColor,
        collapsed: parentNode.collapsed,
        hiddenChildCount: parentLayout.hiddenChildCount,
        side: dir === -1 ? 'left' : 'right',
      });

      if (parentNode.collapsed) continue;

      for (const child of kids) {
        const childLayout = layoutNodes.get(child.id);
        if (!childLayout) continue;
        const toRight = childLayout.x >= jx;
        const cDir = toRight ? 1 : -1;
        const x2 = childLayout.x - cDir * (childLayout.width / 2 + 2);
        const y2 = childLayout.y;

        let d = '';
        if (Math.abs(y2 - jy) < 3) {
          d = `M ${jx} ${jy} L ${x2} ${y2}`;
        } else {
          const dx = Math.max(16, Math.abs(x2 - jx));
          const cx1 = jx + cDir * Math.min(20, dx * 0.45);
          const cy1 = jy;
          const cx2 = jx + cDir * Math.min(22, dx * 0.5);
          const cy2 = y2;
          d = `M ${jx} ${jy} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${x2} ${y2}`;
        }

        edges.push({
          id: `${parentId}->${child.id}`,
          fromId: parentId,
          toId: child.id,
          d,
          color: childLayout.branchColor,
          strokeWidth: 2,
        });
      }
    }
  }

  // Subtree / Multi-Node Boundaries
  for (const b of Object.values(doc.boundaries ?? {})) {
    const seedIds = b.nodeIds && b.nodeIds.length > 0 ? b.nodeIds : [b.rootNodeId];
    const subtreeSet = new Set<string>();
    const walkVis = (id: string) => {
      if (subtreeSet.has(id) || !layoutNodes.has(id)) return;
      subtreeSet.add(id);
      const n = doc.nodes[id];
      if (n && !n.collapsed) {
        (childrenMap.get(id) ?? []).forEach((c) => walkVis(c.id));
      }
    };
    for (const seedId of seedIds) {
      walkVis(seedId);
    }
    if (subtreeSet.size === 0) continue;

    let bMinX = Infinity;
    let bMinY = Infinity;
    let bMaxX = -Infinity;
    let bMaxY = -Infinity;
    for (const sid of subtreeSet) {
      const ln = layoutNodes.get(sid)!;
      bMinX = Math.min(bMinX, ln.x - ln.width / 2);
      bMinY = Math.min(bMinY, ln.y - ln.height / 2);
      bMaxX = Math.max(bMaxX, ln.x + ln.width / 2);
      bMaxY = Math.max(bMaxY, ln.y + ln.height / 2);
    }
    const padX = 22;
    const padY = 16;
    const resolvedIds = Array.from(subtreeSet);
    boundaries.push({
      id: b.id,
      rootNodeId: b.rootNodeId,
      nodeIds: resolvedIds,
      x: bMinX - padX,
      y: bMinY - padY,
      width: bMaxX - bMinX + padX * 2,
      height: bMaxY - bMinY + padY * 2,
      color: b.color || '#6366f1',
      shape: b.shape || 'rounded',
      label: b.label,
    });
  }

  // Cross-Branch Connections
  const rectEdgeAnchor = (
    node: LayoutNode,
    towardX: number,
    towardY: number,
    pad = 6
  ): ConnectionPoint => {
    const dx = towardX - node.x;
    const dy = towardY - node.y;
    const hw = node.width / 2 + pad;
    const hh = node.height / 2 + pad;
    if (Math.abs(dx) < 0.001 && Math.abs(dy) < 0.001) {
      return { x: node.x + hw, y: node.y };
    }
    const tx = Math.abs(dx) > 0.001 ? hw / Math.abs(dx) : Infinity;
    const ty = Math.abs(dy) > 0.001 ? hh / Math.abs(dy) : Infinity;
    const t = Math.min(tx, ty);
    return {
      x: node.x + dx * t,
      y: node.y + dy * t,
    };
  };

  const buildSmoothConnectionPath = (pts: ConnectionPoint[]): string => {
    if (pts.length < 2) return '';
    if (pts.length === 2) {
      return `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)} L ${pts[1].x.toFixed(1)} ${pts[1].y.toFixed(1)}`;
    }
    let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
    const tension = 6;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(pts.length - 1, i + 2)];
      const cp1x = p1.x + (p2.x - p0.x) / tension;
      const cp1y = p1.y + (p2.y - p0.y) / tension;
      const cp2x = p2.x - (p3.x - p1.x) / tension;
      const cp2y = p2.y - (p3.y - p1.y) / tension;
      d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
    }
    return d;
  };

  for (const conn of Object.values(doc.connections ?? {})) {
    const a = layoutNodes.get(conn.fromId);
    const b = layoutNodes.get(conn.toId);
    if (!a || !b) continue;

    const waypoints: ConnectionPoint[] = (conn.waypoints ?? []).map((p) => ({ x: p.x, y: p.y }));
    const startMarker: ConnectionMarkerShape = conn.startMarker ?? 'none';
    const endMarker: ConnectionMarkerShape = conn.endMarker ?? 'arrow';

    let d = '';
    let midX = (a.x + b.x) / 2;
    let midY = (a.y + b.y) / 2;
    let anchorPoints: ConnectionPoint[] = [];

    if (waypoints.length === 0) {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.max(1, Math.hypot(dx, dy));
      const nx = -dy / dist;
      const ny = dx / dist;
      const bow = Math.min(64, Math.max(24, dist * 0.16));
      const ctrlX = (a.x + b.x) / 2 + nx * bow;
      const ctrlY = (a.y + b.y) / 2 + ny * bow;

      const start = rectEdgeAnchor(a, ctrlX, ctrlY);
      const end = rectEdgeAnchor(b, ctrlX, ctrlY);

      midX = 0.25 * start.x + 0.5 * ctrlX + 0.25 * end.x;
      midY = 0.25 * start.y + 0.5 * ctrlY + 0.25 * end.y;
      d = `M ${start.x.toFixed(1)} ${start.y.toFixed(1)} Q ${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
      anchorPoints = [start, end];
    } else {
      const start = rectEdgeAnchor(a, waypoints[0].x, waypoints[0].y);
      const end = rectEdgeAnchor(b, waypoints[waypoints.length - 1].x, waypoints[waypoints.length - 1].y);
      anchorPoints = [start, ...waypoints, end];
      d = buildSmoothConnectionPath(anchorPoints);
      if (waypoints.length % 2 === 1) {
        const midWp = waypoints[(waypoints.length - 1) / 2];
        midX = midWp.x;
        midY = midWp.y;
      } else {
        const w1 = waypoints[waypoints.length / 2 - 1];
        const w2 = waypoints[waypoints.length / 2];
        midX = (w1.x + w2.x) / 2;
        midY = (w1.y + w2.y) / 2;
      }
    }

    connections.push({
      id: conn.id,
      fromId: conn.fromId,
      toId: conn.toId,
      d,
      midX,
      midY,
      color: conn.color || '#94a3b8',
      dashed: conn.dashed ?? true,
      startMarker,
      endMarker,
      waypoints,
      anchorPoints,
      label: conn.label,
    });
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const ln of layoutNodes.values()) {
    minX = Math.min(minX, ln.x - ln.width / 2);
    minY = Math.min(minY, ln.y - ln.height / 2);
    maxX = Math.max(maxX, ln.x + ln.width / 2);
    maxY = Math.max(maxY, ln.y + ln.height / 2);
  }
  for (const b of boundaries) {
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.height + b.y);
  }
  for (const c of connections) {
    for (const wp of c.waypoints) {
      minX = Math.min(minX, wp.x - 16);
      minY = Math.min(minY, wp.y - 16);
      maxX = Math.max(maxX, wp.x + 16);
      maxY = Math.max(maxY, wp.y + 16);
    }
  }
  if (!Number.isFinite(minX)) {
    minX = -200;
    minY = -200;
    maxX = 200;
    maxY = 200;
  }

  return {
    nodes: layoutNodes,
    edges,
    junctions,
    boundaries,
    connections,
    taskRollups,
    childrenMap,
    rootId,
    floatingRoots,
    bounds: { minX, minY, maxX, maxY },
  };
}

export function findSpatialNeighbor(
  layout: LayoutResult,
  currentId: string,
  direction: 'up' | 'down' | 'left' | 'right'
): string | null {
  const cur = layout.nodes.get(currentId);
  if (!cur) return null;

  let bestId: string | null = null;
  let bestScore = Infinity;

  for (const candidate of layout.nodes.values()) {
    if (candidate.id === currentId) continue;
    const dx = candidate.x - cur.x;
    const dy = candidate.y - cur.y;

    let valid = false;
    let primary = 0;
    let secondary = 0;

    if (direction === 'right' && dx > 12) {
      valid = true;
      primary = dx;
      secondary = Math.abs(dy);
    } else if (direction === 'left' && dx < -12) {
      valid = true;
      primary = -dx;
      secondary = Math.abs(dy);
    } else if (direction === 'down' && dy > 10) {
      valid = true;
      primary = dy;
      secondary = Math.abs(dx);
    } else if (direction === 'up' && dy < -10) {
      valid = true;
      primary = -dy;
      secondary = Math.abs(dx);
    }

    if (!valid) continue;
    const score = primary + secondary * 2.2;
    if (score < bestScore) {
      bestScore = score;
      bestId = candidate.id;
    }
  }

  return bestId;
}

export function generateThumbnailSvg(doc: MindMapDocument): string {
  const layout = computeLayout(doc, new Map());
  const theme = getThemeById(doc.meta.themeId);
  const pad = 44;
  const minX = layout.bounds.minX - pad;
  const minY = layout.bounds.minY - pad;
  const w = Math.max(220, layout.bounds.maxX - layout.bounds.minX + pad * 2);
  const h = Math.max(150, layout.bounds.maxY - layout.bounds.minY + pad * 2);

  const edgePaths = layout.edges
    .map(
      (e) =>
        `<path d="${e.d}" fill="none" stroke="${e.color}" stroke-width="${e.strokeWidth}" stroke-linecap="round" opacity="0.9"/>`
    )
    .join('');

  const junctionCircles = layout.junctions
    .slice(0, 60)
    .map(
      (j) =>
        `<circle cx="${j.x.toFixed(1)}" cy="${j.y.toFixed(1)}" r="4" fill="${
          theme.canvasBg
        }" stroke="${j.color}" stroke-width="2"/>`
    )
    .join('');

  const nodeShapes = Array.from(layout.nodes.values())
    .slice(0, 120)
    .map((n) => {
      const rx = n.depth === 0 ? 12 : 6;
      const fill = n.depth === 0 ? (theme.isDark ? '#1e293b' : '#f1f5f9') : theme.isDark ? '#1e293b' : '#f8fafc';
      const stroke = n.depth === 0 ? (theme.isDark ? '#64748b' : '#cbd5e1') : n.branchColor;
      return `<rect x="${(n.x - n.width / 2).toFixed(1)}" y="${(n.y - n.height / 2 + 4).toFixed(
        1
      )}" width="${n.width.toFixed(1)}" height="${Math.max(12, n.height - 8).toFixed(
        1
      )}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="1.5" opacity="0.85"/>`;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX.toFixed(0)} ${minY.toFixed(
    0
  )} ${w.toFixed(0)} ${h.toFixed(0)}" preserveAspectRatio="xMidYMid meet">${edgePaths}${junctionCircles}${nodeShapes}</svg>`;
}
