import { create } from 'zustand';
import { api } from '../api/client';
import { generateThumbnailSvg, sortNodes } from '../engine/layout';
import { cacheMap, markMapClean } from '../engine/offlineCache';
import type {
  CanvasGridType,
  LayoutType,
  MindBoundary,
  MindConnection,
  MindMapDocument,
  MindNode,
  NodeAttachment,
  NodePortalLink,
  NodeStyle,
  ViewMode,
} from '../types/mindmap';

function cloneDoc(doc: MindMapDocument): MindMapDocument {
  return JSON.parse(JSON.stringify(doc)) as MindMapDocument;
}

function makeOrderAfter(nodes: MindNode[]): string {
  if (nodes.length === 0) return 'a0';
  const sorted = sortNodes(nodes);
  const last = sorted[sorted.length - 1].order;
  return `${last}a`;
}

function makeOrderBetween(prev?: string, next?: string): string {
  if (!prev && !next) return 'a0';
  if (!prev) return `0${next}`;
  if (!next) return `${prev}a`;
  return `${prev}m`;
}

function uid(prefix = 'n'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

const EMOJI_SHORTCODES: Record<string, string> = {
  ':fire:': '🔥',
  ':star:': '⭐',
  ':check:': '✅',
  ':bulb:': '💡',
  ':idea:': '💡',
  ':rocket:': '🚀',
  ':heart:': '❤️',
  ':warn:': '⚠️',
  ':flag:': '🚩',
  ':ok:': '👌',
  ':memo:': '📝',
  ':pin:': '📌',
  ':sparkles:': '✨',
  ':tada:': '🎉',
  ':question:': '❓',
  ':smile:': '😊',
  ':thumbsup:': '👍',
  ':clock:': '⏰',
  ':bug:': '🐛',
  ':target:': '🎯',
};

export function applyEmojiShortcodes(text: string): string {
  let out = text;
  for (const [code, emoji] of Object.entries(EMOJI_SHORTCODES)) {
    if (out.includes(code)) {
      out = out.split(code).join(emoji);
    }
  }
  return out;
}

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

interface EditorState {
  mapId: string | null;
  doc: MindMapDocument | null;
  selectedNodeId: string | null;
  selectedConnectionId: string | null;
  connectingFromId: string | null;
  editingNodeId: string | null;
  initialEditText: string | null;
  viewMode: ViewMode;
  focusMode: boolean;
  searchOpen: boolean;
  searchQuery: string;
  commandPaletteOpen: boolean;
  appearanceOpen: boolean;
  printOpen: boolean;
  lightboxUrl: string | null;
  tutorialOpen: boolean;
  tutorialStep: number;
  saveStatus: 'saved' | 'saving' | 'dirty' | 'offline' | 'error';
  camera: CameraState;
  undoStack: MindMapDocument[];
  redoStack: MindMapDocument[];

  loadDocument: (mapId: string, doc: MindMapDocument) => void;
  resetStore: () => void;
  selectNode: (nodeId: string | null) => void;
  selectConnection: (connId: string | null) => void;
  startEditing: (nodeId: string, initialText?: string | null) => void;
  stopEditing: () => void;
  setViewMode: (mode: ViewMode) => void;
  toggleFocusMode: () => void;
  setSearchOpen: (open: boolean) => void;
  setSearchQuery: (q: string) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  setAppearanceOpen: (open: boolean) => void;
  setPrintOpen: (open: boolean) => void;
  setLightboxUrl: (url: string | null) => void;
  startTutorial: () => void;
  setTutorialStep: (step: number) => void;
  closeTutorial: () => void;
  setCamera: (updater: CameraState | ((prev: CameraState) => CameraState)) => void;

  mutateDoc: (mutator: (draft: MindMapDocument) => void, recordHistory?: boolean) => void;
  addChild: (parentId: string, enterEdit?: boolean) => string | null;
  addSibling: (nodeId: string, enterEdit?: boolean) => string | null;
  addFloatingTopic: (x: number, y: number, enterEdit?: boolean) => string;
  updateNodeText: (nodeId: string, text: string) => void;
  updateNodeNote: (nodeId: string, noteMarkdown: string) => void;
  updateNodeStyle: (nodeId: string, style: Partial<NodeStyle>) => void;
  toggleNodeIcon: (nodeId: string, icon: string) => void;
  toggleNodeTask: (nodeId: string) => void;
  toggleTaskChecked: (nodeId: string) => void;
  setTaskDueDate: (nodeId: string, dueDate: string) => void;
  addAttachment: (nodeId: string, att: NodeAttachment) => void;
  removeAttachment: (nodeId: string, attId: string) => void;
  setPortalLink: (nodeId: string, link: NodePortalLink | null) => void;
  startConnecting: (fromId: string) => void;
  completeConnection: (toId: string) => void;
  cancelConnecting: () => void;
  updateConnection: (connId: string, patch: Partial<MindConnection>) => void;
  deleteConnection: (connId: string) => void;
  toggleBoundary: (rootNodeId: string) => void;
  updateBoundary: (boundaryId: string, patch: Partial<MindBoundary>) => void;
  deleteBoundary: (boundaryId: string) => void;

  deleteNode: (nodeId: string) => void;
  toggleCollapse: (nodeId: string) => void;
  reparentNode: (nodeId: string, newParentId: string) => void;
  indentNode: (nodeId: string) => void;
  outdentNode: (nodeId: string) => void;
  setManualOffset: (nodeId: string, dx: number, dy: number) => void;
  setFloatingPosition: (nodeId: string, x: number, y: number) => void;
  detachToFloating: (nodeId: string, x: number, y: number) => void;
  resetNodeLayout: (nodeId: string) => void;
  resetAllManualLayouts: () => void;
  setTitle: (title: string) => void;
  setLayoutType: (layout: LayoutType) => void;
  setTheme: (themeId: string) => void;
  setCanvasGrid: (grid: CanvasGridType) => void;

  undo: () => void;
  redo: () => void;
  flushSave: () => Promise<void>;
}

let saveTimer: number | null = null;

function scheduleSave(get: () => EditorState, set: (partial: Partial<EditorState>) => void) {
  if (saveTimer !== null) {
    window.clearTimeout(saveTimer);
  }
  const { mapId, doc } = get();
  if (mapId && doc) {
    void cacheMap(mapId, doc.meta.title, doc, true);
  }
  saveTimer = window.setTimeout(() => {
    void get().flushSave();
  }, 700);
  set({ saveStatus: 'dirty' });
}

export const useEditorStore = create<EditorState>((set, get) => ({
  mapId: null,
  doc: null,
  selectedNodeId: null,
  selectedConnectionId: null,
  connectingFromId: null,
  editingNodeId: null,
  initialEditText: null,
  viewMode: 'map',
  focusMode: false,
  searchOpen: false,
  searchQuery: '',
  commandPaletteOpen: false,
  appearanceOpen: false,
  printOpen: false,
  lightboxUrl: null,
  tutorialOpen: false,
  tutorialStep: 0,
  saveStatus: 'saved',
  camera: { x: 0, y: 0, zoom: 1 },
  undoStack: [],
  redoStack: [],

  loadDocument: (mapId, doc) => {
    if (saveTimer !== null) {
      window.clearTimeout(saveTimer);
      saveTimer = null;
    }
    const rootId = doc.nodes['node-root'] ? 'node-root' : Object.keys(doc.nodes)[0] ?? null;
    const normalized = cloneDoc(doc);
    if (!normalized.connections) normalized.connections = {};
    if (!normalized.boundaries) normalized.boundaries = {};
    void cacheMap(mapId, normalized.meta.title, normalized, false);
    set({
      mapId,
      doc: normalized,
      selectedNodeId: rootId,
      selectedConnectionId: null,
      connectingFromId: null,
      editingNodeId: null,
      initialEditText: null,
      saveStatus: 'saved',
      undoStack: [],
      redoStack: [],
      searchOpen: false,
      searchQuery: '',
      commandPaletteOpen: false,
      appearanceOpen: false,
      printOpen: false,
      lightboxUrl: null,
    });
  },

  resetStore: () => {
    if (saveTimer !== null) {
      window.clearTimeout(saveTimer);
      saveTimer = null;
    }
    set({
      mapId: null,
      doc: null,
      selectedNodeId: null,
      selectedConnectionId: null,
      connectingFromId: null,
      editingNodeId: null,
      undoStack: [],
      redoStack: [],
      printOpen: false,
      lightboxUrl: null,
    });
  },

  selectNode: (nodeId) => set({ selectedNodeId: nodeId, selectedConnectionId: null }),
  selectConnection: (connId) => set({ selectedConnectionId: connId, selectedNodeId: null }),

  startEditing: (nodeId, initialText = null) =>
    set({
      selectedNodeId: nodeId,
      selectedConnectionId: null,
      editingNodeId: nodeId,
      initialEditText: initialText,
    }),

  stopEditing: () => set({ editingNodeId: null, initialEditText: null }),

  setViewMode: (viewMode) => set({ viewMode }),
  toggleFocusMode: () => set((s) => ({ focusMode: !s.focusMode })),
  setSearchOpen: (searchOpen) =>
    set((s) => ({ searchOpen, searchQuery: searchOpen ? s.searchQuery : '' })),
  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setCommandPaletteOpen: (commandPaletteOpen) => set({ commandPaletteOpen }),
  setAppearanceOpen: (appearanceOpen) => set({ appearanceOpen }),
  setPrintOpen: (printOpen) => set({ printOpen }),
  setLightboxUrl: (lightboxUrl) => set({ lightboxUrl }),
  startTutorial: () => set({ tutorialOpen: true, tutorialStep: 0 }),
  setTutorialStep: (tutorialStep) => set({ tutorialStep }),
  closeTutorial: () => set({ tutorialOpen: false }),

  setCamera: (updater) =>
    set((s) => ({
      camera: typeof updater === 'function' ? updater(s.camera) : updater,
    })),

  mutateDoc: (mutator, recordHistory = true) => {
    const { doc, undoStack } = get();
    if (!doc) return;
    const prevSnapshot = cloneDoc(doc);
    const nextDoc = cloneDoc(doc);
    mutator(nextDoc);

    set({
      doc: nextDoc,
      undoStack: recordHistory ? [...undoStack.slice(-99), prevSnapshot] : undoStack,
      redoStack: recordHistory ? [] : get().redoStack,
    });
    scheduleSave(get, set);
  },

  addChild: (parentId, enterEdit = true) => {
    const { doc } = get();
    if (!doc || !doc.nodes[parentId]) return null;

    const newId = uid('n');
    get().mutateDoc((draft) => {
      const parent = draft.nodes[parentId];
      parent.collapsed = false;
      const existingKids = Object.values(draft.nodes).filter((n) => n.parentId === parentId);

      let side: 'left' | 'right' | undefined = parent.side;
      if (parent.parentId === null && !parent.isFloating) {
        const rightCount = existingKids.filter((k) => k.side !== 'left').length;
        const leftCount = existingKids.filter((k) => k.side === 'left').length;
        side = rightCount <= leftCount ? 'right' : 'left';
      }

      draft.nodes[newId] = {
        id: newId,
        parentId,
        side,
        positionMode: 'auto',
        order: makeOrderAfter(existingKids),
        text: '新しいトピック',
        collapsed: false,
        style: {},
      };
    });

    set({
      selectedNodeId: newId,
      selectedConnectionId: null,
      editingNodeId: enterEdit ? newId : null,
      initialEditText: enterEdit ? '' : null,
    });
    return newId;
  },

  addSibling: (nodeId, enterEdit = true) => {
    const { doc } = get();
    if (!doc || !doc.nodes[nodeId]) return null;
    const target = doc.nodes[nodeId];

    if (target.parentId === null) {
      return get().addChild(nodeId, enterEdit);
    }

    const parentId = target.parentId;
    const newId = uid('n');

    get().mutateDoc((draft) => {
      const siblings = sortNodes(
        Object.values(draft.nodes).filter((n) => n.parentId === parentId)
      );
      const idx = siblings.findIndex((s) => s.id === nodeId);
      const prevOrder = siblings[idx]?.order;
      const nextOrder = siblings[idx + 1]?.order;

      draft.nodes[newId] = {
        id: newId,
        parentId,
        side: target.side,
        positionMode: 'auto',
        order: makeOrderBetween(prevOrder, nextOrder),
        text: '新しいトピック',
        collapsed: false,
        style: {},
      };
    });

    set({
      selectedNodeId: newId,
      selectedConnectionId: null,
      editingNodeId: enterEdit ? newId : null,
      initialEditText: enterEdit ? '' : null,
    });
    return newId;
  },

  addFloatingTopic: (x, y, enterEdit = true) => {
    const newId = uid('n');
    get().mutateDoc((draft) => {
      draft.nodes[newId] = {
        id: newId,
        parentId: null,
        isFloating: true,
        positionMode: 'manual',
        x,
        y,
        order: `z${Date.now()}`,
        text: 'フローティングトピック',
        collapsed: false,
        style: { shape: 'rounded' },
      };
    });
    set({
      selectedNodeId: newId,
      selectedConnectionId: null,
      editingNodeId: enterEdit ? newId : null,
      initialEditText: enterEdit ? '' : null,
    });
    return newId;
  },

  updateNodeText: (nodeId, rawText) => {
    const text = applyEmojiShortcodes(rawText);
    const current = get().doc?.nodes[nodeId];
    if (!current || current.text === text) return;
    get().mutateDoc((draft) => {
      if (draft.nodes[nodeId]) {
        draft.nodes[nodeId].text = text;
        if (draft.nodes[nodeId].parentId === null && !draft.nodes[nodeId].isFloating) {
          draft.meta.title = text.trim() || draft.meta.title;
        }
      }
    });
  },

  updateNodeNote: (nodeId, noteMarkdown) => {
    const current = get().doc?.nodes[nodeId];
    if (!current || (current.noteMarkdown ?? '') === noteMarkdown) return;
    get().mutateDoc((draft) => {
      if (draft.nodes[nodeId]) {
        draft.nodes[nodeId].noteMarkdown = noteMarkdown || undefined;
      }
    });
  },

  updateNodeStyle: (nodeId, stylePatch) => {
    get().mutateDoc((draft) => {
      if (draft.nodes[nodeId]) {
        draft.nodes[nodeId].style = {
          ...draft.nodes[nodeId].style,
          ...stylePatch,
        };
      }
    });
  },

  toggleNodeIcon: (nodeId, icon) => {
    get().mutateDoc((draft) => {
      const node = draft.nodes[nodeId];
      if (!node) return;
      const cur = node.icons ?? [];
      if (cur.includes(icon)) {
        const next = cur.filter((i) => i !== icon);
        node.icons = next.length > 0 ? next : undefined;
      } else {
        node.icons = [...cur, icon];
      }
    });
  },

  toggleNodeTask: (nodeId) => {
    get().mutateDoc((draft) => {
      const node = draft.nodes[nodeId];
      if (!node) return;
      if (node.task) {
        delete node.task;
      } else {
        node.task = { checked: false };
      }
    });
  },

  toggleTaskChecked: (nodeId) => {
    get().mutateDoc((draft) => {
      const node = draft.nodes[nodeId];
      if (!node) return;
      node.task = {
        ...node.task,
        checked: !(node.task?.checked ?? false),
      };
    });
  },

  setTaskDueDate: (nodeId, dueDate) => {
    get().mutateDoc((draft) => {
      const node = draft.nodes[nodeId];
      if (!node) return;
      node.task = {
        checked: node.task?.checked ?? false,
        dueDate: dueDate || undefined,
      };
    });
  },

  addAttachment: (nodeId, att) => {
    get().mutateDoc((draft) => {
      const node = draft.nodes[nodeId];
      if (!node) return;
      const list = node.attachments ?? [];
      node.attachments = [...list, att];
    });
  },

  removeAttachment: (nodeId, attId) => {
    get().mutateDoc((draft) => {
      const node = draft.nodes[nodeId];
      if (!node || !node.attachments) return;
      const next = node.attachments.filter((a) => a.id !== attId);
      node.attachments = next.length > 0 ? next : undefined;
    });
  },

  setPortalLink: (nodeId, link) => {
    get().mutateDoc((draft) => {
      const node = draft.nodes[nodeId];
      if (!node) return;
      if (link) {
        node.portalLink = link;
      } else {
        delete node.portalLink;
      }
    });
  },

  startConnecting: (fromId) => set({ connectingFromId: fromId }),

  completeConnection: (toId) => {
    const { connectingFromId, doc } = get();
    if (!connectingFromId || !doc || connectingFromId === toId || !doc.nodes[toId]) {
      set({ connectingFromId: null });
      return;
    }
    const connId = uid('conn');
    get().mutateDoc((draft) => {
      if (!draft.connections) draft.connections = {};
      draft.connections[connId] = {
        id: connId,
        fromId: connectingFromId,
        toId,
        color: '#6366f1',
        dashed: true,
      };
    });
    set({ connectingFromId: null, selectedConnectionId: connId, selectedNodeId: null });
  },

  cancelConnecting: () => set({ connectingFromId: null }),

  updateConnection: (connId, patch) => {
    get().mutateDoc((draft) => {
      if (draft.connections?.[connId]) {
        draft.connections[connId] = { ...draft.connections[connId], ...patch };
      }
    });
  },

  deleteConnection: (connId) => {
    get().mutateDoc((draft) => {
      if (draft.connections?.[connId]) {
        delete draft.connections[connId];
      }
    });
    if (get().selectedConnectionId === connId) {
      set({ selectedConnectionId: null });
    }
  },

  toggleBoundary: (rootNodeId) => {
    const { doc } = get();
    if (!doc || !doc.nodes[rootNodeId]) return;
    const existing = Object.values(doc.boundaries ?? {}).find((b) => b.rootNodeId === rootNodeId);
    if (existing) {
      get().deleteBoundary(existing.id);
      return;
    }
    const bId = uid('bnd');
    get().mutateDoc((draft) => {
      if (!draft.boundaries) draft.boundaries = {};
      draft.boundaries[bId] = {
        id: bId,
        rootNodeId,
        shape: 'rounded',
        color: '#6366f1',
      };
    });
  },

  updateBoundary: (boundaryId, patch) => {
    get().mutateDoc((draft) => {
      if (draft.boundaries?.[boundaryId]) {
        draft.boundaries[boundaryId] = { ...draft.boundaries[boundaryId], ...patch };
      }
    });
  },

  deleteBoundary: (boundaryId) => {
    get().mutateDoc((draft) => {
      if (draft.boundaries?.[boundaryId]) {
        delete draft.boundaries[boundaryId];
      }
    });
  },

  deleteNode: (nodeId) => {
    const { doc } = get();
    if (!doc || !doc.nodes[nodeId]) return;
    const node = doc.nodes[nodeId];
    if (node.parentId === null && !node.isFloating) return;

    const toDelete = new Set<string>();
    const collect = (id: string) => {
      if (toDelete.has(id)) return;
      toDelete.add(id);
      Object.values(doc.nodes)
        .filter((n) => n.parentId === id)
        .forEach((child) => collect(child.id));
    };
    collect(nodeId);

    const fallbackSelection = node.parentId ?? 'node-root';

    get().mutateDoc((draft) => {
      toDelete.forEach((id) => {
        delete draft.nodes[id];
      });
      if (draft.connections) {
        Object.values(draft.connections).forEach((c) => {
          if (toDelete.has(c.fromId) || toDelete.has(c.toId)) {
            delete draft.connections![c.id];
          }
        });
      }
      if (draft.boundaries) {
        Object.values(draft.boundaries).forEach((b) => {
          if (toDelete.has(b.rootNodeId)) {
            delete draft.boundaries![b.id];
          }
        });
      }
    });

    set({
      selectedNodeId: get().doc?.nodes[fallbackSelection] ? fallbackSelection : null,
      editingNodeId: null,
    });
  },

  toggleCollapse: (nodeId) => {
    get().mutateDoc((draft) => {
      if (draft.nodes[nodeId]) {
        draft.nodes[nodeId].collapsed = !draft.nodes[nodeId].collapsed;
      }
    });
  },

  reparentNode: (nodeId, newParentId) => {
    const { doc } = get();
    if (!doc || !doc.nodes[nodeId] || !doc.nodes[newParentId]) return;
    if (nodeId === newParentId) return;
    if (doc.nodes[nodeId].parentId === null && !doc.nodes[nodeId].isFloating) return;

    let cursor: string | null = newParentId;
    while (cursor) {
      if (cursor === nodeId) return;
      cursor = doc.nodes[cursor]?.parentId ?? null;
    }

    get().mutateDoc((draft) => {
      const target = draft.nodes[nodeId];
      const newParent = draft.nodes[newParentId];
      const siblings = Object.values(draft.nodes).filter(
        (n) => n.parentId === newParentId && n.id !== nodeId
      );
      target.parentId = newParentId;
      target.isFloating = false;
      target.positionMode = 'auto';
      delete target.manualOffset;
      delete target.x;
      delete target.y;
      target.order = makeOrderAfter(siblings);
      if (newParent.parentId !== null) {
        target.side = newParent.side;
      }
      newParent.collapsed = false;
    });
  },

  indentNode: (nodeId) => {
    const { doc } = get();
    if (!doc || !doc.nodes[nodeId]) return;
    const node = doc.nodes[nodeId];
    if (!node.parentId) return;
    const siblings = sortNodes(
      Object.values(doc.nodes).filter((n) => n.parentId === node.parentId)
    );
    const idx = siblings.findIndex((s) => s.id === nodeId);
    if (idx > 0) {
      get().reparentNode(nodeId, siblings[idx - 1].id);
    }
  },

  outdentNode: (nodeId) => {
    const { doc } = get();
    if (!doc || !doc.nodes[nodeId]) return;
    const node = doc.nodes[nodeId];
    if (!node.parentId) return;
    const parent = doc.nodes[node.parentId];
    if (!parent || !parent.parentId) return;
    get().reparentNode(nodeId, parent.parentId);
  },

  setManualOffset: (nodeId, dx, dy) => {
    get().mutateDoc((draft) => {
      const node = draft.nodes[nodeId];
      if (!node) return;
      node.positionMode = 'manual';
      node.manualOffset = { dx: Math.round(dx), dy: Math.round(dy) };
    });
  },

  setFloatingPosition: (nodeId, x, y) => {
    get().mutateDoc((draft) => {
      const node = draft.nodes[nodeId];
      if (!node) return;
      node.x = Math.round(x);
      node.y = Math.round(y);
    });
  },

  detachToFloating: (nodeId, x, y) => {
    const { doc } = get();
    if (!doc || !doc.nodes[nodeId]) return;
    if (doc.nodes[nodeId].parentId === null && !doc.nodes[nodeId].isFloating) return;
    get().mutateDoc((draft) => {
      const node = draft.nodes[nodeId];
      node.parentId = null;
      node.isFloating = true;
      node.positionMode = 'manual';
      node.x = Math.round(x);
      node.y = Math.round(y);
      delete node.manualOffset;
    });
  },

  resetNodeLayout: (nodeId) => {
    get().mutateDoc((draft) => {
      const node = draft.nodes[nodeId];
      if (!node) return;
      node.positionMode = 'auto';
      delete node.manualOffset;
    });
  },

  resetAllManualLayouts: () => {
    get().mutateDoc((draft) => {
      Object.values(draft.nodes).forEach((n) => {
        if (!n.isFloating) {
          n.positionMode = 'auto';
          delete n.manualOffset;
        }
      });
    });
  },

  setTitle: (title) => {
    get().mutateDoc((draft) => {
      draft.meta.title = title;
      if (draft.nodes['node-root']) {
        draft.nodes['node-root'].text = title;
      }
    });
  },

  setLayoutType: (layoutType) => {
    get().mutateDoc((draft) => {
      draft.meta.layoutType = layoutType;
    });
  },

  setTheme: (themeId) => {
    get().mutateDoc((draft) => {
      draft.meta.themeId = themeId;
    });
  },

  setCanvasGrid: (canvasGrid) => {
    get().mutateDoc((draft) => {
      draft.meta.canvasGrid = canvasGrid;
    });
  },

  undo: () => {
    const { doc, undoStack, redoStack } = get();
    if (!doc || undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    set({
      doc: prev,
      undoStack: undoStack.slice(0, -1),
      redoStack: [...redoStack.slice(-99), cloneDoc(doc)],
      editingNodeId: null,
    });
    scheduleSave(get, set);
  },

  redo: () => {
    const { doc, undoStack, redoStack } = get();
    if (!doc || redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    set({
      doc: next,
      undoStack: [...undoStack.slice(-99), cloneDoc(doc)],
      redoStack: redoStack.slice(0, -1),
      editingNodeId: null,
    });
    scheduleSave(get, set);
  },

  flushSave: async () => {
    const { mapId, doc } = get();
    if (!mapId || !doc) return;
    if (saveTimer !== null) {
      window.clearTimeout(saveTimer);
      saveTimer = null;
    }
    const thumbnailSvg = generateThumbnailSvg(doc);
    await cacheMap(mapId, doc.meta.title, doc, true, thumbnailSvg);

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      set({ saveStatus: 'offline' });
      return;
    }

    set({ saveStatus: 'saving' });
    try {
      await api.updateMap(mapId, {
        title: doc.meta.title,
        document: doc,
        thumbnailSvg,
      });
      await markMapClean(mapId);
      set({ saveStatus: 'saved' });
    } catch {
      set({ saveStatus: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error' });
    }
  },
}));
