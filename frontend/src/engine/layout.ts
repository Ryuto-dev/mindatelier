import type { MindMapDocument, MindNode } from '../types/mindmap';
import { getThemeById } from './themes';

export interface MeasuredSize {
  width: number;
  height: number;
}

export interface LayoutNode {
  id: string;
  x: number; // center x in world coordinates
  y: number; // center y in world coordinates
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

export interface LayoutResult {
  nodes: Map<string, LayoutNode>;
  edges: LayoutEdge[];
  childrenMap: Map<string, MindNode[]>;
  rootId: string | null;
  floatingRoots: MindNode[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
}

const H_GAP = 56;
const V_GAP = 18;
const ORG_H_GAP = 26;
const ORG_V_GAP = 54;

function estimateSize(node: MindNode, isRoot: boolean): MeasuredSize {
  const lines = (node.text || ' ').split('\n');
  const maxChars = Math.max(4, ...lines.map((l) => l.length));
  const fontSize = node.style.fontSize ?? (isRoot ? 18 : 14);
  const estWidth = Math.min(340, Math.max(isRoot ? 140 : 96, maxChars * (fontSize * 0.85) + 34));
  const estHeight = Math.max(isRoot ? 46 : 34, lines.length * (fontSize * 1.45) + 18);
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

  let primaryRoot =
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

  // Deterministic cycle breaking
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

  if (!rootId) {
    return {
      nodes: layoutNodes,
      edges,
      childrenMap,
      rootId: null,
      floatingRoots: [],
      bounds: { minX: -200, minY: -200, maxX: 200, maxY: 200 },
    };
  }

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
    anchorX: number, // parent edge x or center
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

  // Layout Primary Root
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
      branchColor: theme.rootBg,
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
          dir === 'right' ? rootSize.width / 2 + H_GAP + 14 : -rootSize.width / 2 - H_GAP - 14;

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

  // Layout Floating Topics
  floatingRoots.forEach((fRoot, idx) => {
    const fx = fRoot.x ?? 260;
    const fy = fRoot.y ?? -180 + idx * 90;
    const color = theme.branchPalette[(idx + 3) % theme.branchPalette.length];
    placeHorizontalSubtree(fRoot, fx, fy, 'right', 0, color, true, 0, 0);
  });

  // Build smooth Bezier Edges
  for (const [parentId, kids] of childrenMap.entries()) {
    const parentLayout = layoutNodes.get(parentId);
    const parentNode = doc.nodes[parentId];
    if (!parentLayout || !parentNode || parentNode.collapsed) continue;

    for (const child of kids) {
      const childLayout = layoutNodes.get(child.id);
      if (!childLayout) continue;

      let d = '';
      if (childLayout.side === 'down') {
        const x1 = parentLayout.x;
        const y1 = parentLayout.y + parentLayout.height / 2;
        const x2 = childLayout.x;
        const y2 = childLayout.y - childLayout.height / 2;
        const midY = (y1 + y2) / 2;
        d = `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;
      } else {
        const toRight = childLayout.x >= parentLayout.x;
        const x1 =
          parentLayout.depth === 0
            ? parentLayout.x + (toRight ? parentLayout.width * 0.35 : -parentLayout.width * 0.35)
            : parentLayout.x + (toRight ? parentLayout.width / 2 : -parentLayout.width / 2);
        const y1 = parentLayout.y;
        const x2 = childLayout.x + (toRight ? -childLayout.width / 2 : childLayout.width / 2);
        const y2 = childLayout.y;
        const dx = Math.max(24, Math.abs(x2 - x1) * 0.52);
        const cx1 = x1 + (toRight ? dx : -dx);
        const cx2 = x2 + (toRight ? -dx : dx);
        d = `M ${x1} ${y1} C ${cx1} ${y1}, ${cx2} ${y2}, ${x2} ${y2}`;
      }

      edges.push({
        id: `${parentId}->${child.id}`,
        fromId: parentId,
        toId: child.id,
        d,
        color: childLayout.branchColor,
        strokeWidth: parentLayout.depth === 0 ? 2.8 : 2,
      });
    }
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
  if (!Number.isFinite(minX)) {
    minX = -200;
    minY = -200;
    maxX = 200;
    maxY = 200;
  }

  return {
    nodes: layoutNodes,
    edges,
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
  const pad = 40;
  const minX = layout.bounds.minX - pad;
  const minY = layout.bounds.minY - pad;
  const w = Math.max(200, layout.bounds.maxX - layout.bounds.minX + pad * 2);
  const h = Math.max(140, layout.bounds.maxY - layout.bounds.minY + pad * 2);

  const edgePaths = layout.edges
    .map(
      (e) =>
        `<path d="${e.d}" fill="none" stroke="${e.color}" stroke-width="${e.strokeWidth}" stroke-linecap="round" opacity="0.85"/>`
    )
    .join('');

  const nodeRects = Array.from(layout.nodes.values())
    .slice(0, 120)
    .map((n) => {
      const rx = n.depth === 0 ? n.height / 2 : 8;
      const fill = n.depth === 0 ? theme.rootBg : theme.nodeBg;
      const stroke = n.depth === 0 ? theme.rootBorder : n.branchColor;
      return `<rect x="${(n.x - n.width / 2).toFixed(1)}" y="${(n.y - n.height / 2).toFixed(
        1
      )}" width="${n.width.toFixed(1)}" height="${n.height.toFixed(
        1
      )}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="2"/>`;
    })
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX.toFixed(0)} ${minY.toFixed(
    0
  )} ${w.toFixed(0)} ${h.toFixed(0)}" preserveAspectRatio="xMidYMid meet">${edgePaths}${nodeRects}</svg>`;
}
