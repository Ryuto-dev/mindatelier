import { create } from 'zustand';
import { api } from '../api/client';
import { generateThumbnailSvg, sortNodes } from '../engine/layout';
import { cacheMap, markMapClean } from '../engine/offlineCache';
import { MindYjsSession } from '../engine/yjsBridge';
import type {
  CanvasGridType,
  LayoutType,
  MindBoundary,
  MindConnection,
  MindMapDocument,
  MindNode,
  MonitorSessionInfo,
  NodeAttachment,
  NodeComment,
  NodePortalLink,
  NodeStyle,
  PeerPresence,
  PresentationSlide,
  SharePermission,
  ViewMode,
  VoteSession,
} from '../types/mindmap';
import type { AiTreeNode } from '../engine/geminiAi';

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

export function findPrimaryRootId(doc: MindMapDocument): string | null {
  if (doc.nodes['node-root']) return 'node-root';
  const nonFloatingRoot = Object.values(doc.nodes).find(
    (n) => n.parentId === null && !n.isFloating
  );
  if (nonFloatingRoot) return nonFloatingRoot.id;
  return Object.keys(doc.nodes)[0] ?? null;
}

export function normalizeTitleFromText(text: string): string {
  return text.replace(/[\r\n\s]+/g, ' ').trim();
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

let yjsSession: MindYjsSession | null = null;
let localUpdateCallback: ((updateB64: string) => void) | null = null;

export function registerYjsUpdateListener(cb: ((updateB64: string) => void) | null): void {
  localUpdateCallback = cb;
}

export function getActiveYjsSession(): MindYjsSession | null {
  return yjsSession;
}

interface EditorState {
  mapId: string | null;
  doc: MindMapDocument | null;
  permission: SharePermission;
  shareToken: string | null;
  clientId: string;
  peers: PeerPresence[];
  comments: NodeComment[];
  commentDrawerOpen: boolean;
  shareModalOpen: boolean;
  presentationOpen: boolean;
  historyOpen: boolean;
  aiDrawerOpen: boolean;
  activeMonitors: MonitorSessionInfo[];
  webrtcActive: boolean;
  canUndo: boolean;
  canRedo: boolean;

  selectedNodeId: string | null;
  selectedNodeIds: string[];
  selectedConnectionId: string | null;
  selectedBoundaryId: string | null;
  boundaryPickMode: boolean;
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

  loadDocument: (
    mapId: string,
    doc: MindMapDocument,
    opts?: { yjsState?: string | null; permission?: SharePermission; shareToken?: string | null }
  ) => void;
  resetStore: () => void;
  applyRemoteUpdates: (updatesB64: string[]) => void;
  mergeServerVoteSession: (voteSession: VoteSession | null | undefined) => void;
  setPeers: (peers: PeerPresence[]) => void;
  setComments: (comments: NodeComment[]) => void;
  addCommentItem: (comment: NodeComment) => void;
  updateCommentItem: (comment: NodeComment) => void;
  removeCommentItem: (commentId: string) => void;
  setCommentDrawerOpen: (open: boolean) => void;
  setShareModalOpen: (open: boolean) => void;
  setPresentationOpen: (open: boolean) => void;
  setHistoryOpen: (open: boolean) => void;
  setAiDrawerOpen: (open: boolean) => void;
  setActiveMonitors: (monitors: MonitorSessionInfo[]) => void;
  setWebrtcActive: (active: boolean) => void;

  selectNode: (nodeId: string | null) => void;
  toggleNodeSelection: (nodeId: string) => void;
  setSelectedNodes: (nodeIds: string[]) => void;
  selectConnection: (connId: string | null) => void;
  selectBoundary: (boundaryId: string | null) => void;
  startBoundaryPickMode: (initialNodeId?: string) => void;
  cancelBoundaryPickMode: () => void;
  createBoundaryForNodes: (nodeIds: string[]) => string | null;
  deleteSelectedNodes: () => void;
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
  reparentNode: (nodeId: string, newParentId: string, preferredSide?: 'left' | 'right') => void;
  indentNode: (nodeId: string) => void;
  outdentNode: (nodeId: string) => void;
  setNodePositionMode: (nodeId: string, mode: 'auto' | 'manual') => void;
  setManualOffset: (nodeId: string, dx: number, dy: number) => void;
  setFloatingPosition: (nodeId: string, x: number, y: number) => void;
  detachToFloating: (nodeId: string, x: number, y: number) => void;
  resetNodeLayout: (nodeId: string) => void;
  resetAllManualLayouts: () => void;
  setTitle: (title: string) => void;
  setLayoutType: (layout: LayoutType) => void;
  setTheme: (themeId: string) => void;
  setCanvasGrid: (grid: CanvasGridType) => void;

  // Slides & AI & History actions
  setSlides: (slides: PresentationSlide[]) => void;
  addSlide: (nodeIds: string[], title?: string, speakerNote?: string) => void;
  updateSlide: (slideId: string, patch: Partial<PresentationSlide>) => void;
  deleteSlide: (slideId: string) => void;
  moveSlide: (slideId: string, dir: -1 | 1) => void;
  applyAiBrainstorm: (parentId: string, items: string[]) => void;
  applyAiMindMapTree: (parentId: string, tree: AiTreeNode[]) => void;
  applyAiCluster: (
    parentId: string,
    clusters: Array<{ title: string; childIds: string[]; color?: string }>
  ) => void;
  replaceDocumentFromRestore: (doc: MindMapDocument) => void;

  // Workshop controls (synced across peers & monitor)
  startTimer: (durationSec: number, label?: string) => void;
  pauseTimer: () => void;
  resumeTimer: () => void;
  resetTimer: () => void;
  startVoteSession: (maxVotesPerUser: number, anonymous: boolean) => void;
  castVote: (nodeId: string, voterKey: string, delta: 1 | -1) => void;
  toggleRevealVotes: () => void;
  endVoteSession: () => void;

  undo: () => void;
  redo: () => void;
  flushSave: () => Promise<void>;
}

let saveTimer: number | null = null;

function canEditPermission(p: SharePermission): boolean {
  return p === 'owner' || p === 'editor';
}

function scheduleSave(get: () => EditorState, set: (partial: Partial<EditorState>) => void) {
  if (saveTimer !== null) {
    window.clearTimeout(saveTimer);
  }
  const { mapId, doc, permission, shareToken } = get();
  if (!canEditPermission(permission)) return;
  if (mapId && doc && !shareToken) {
    void cacheMap(mapId, doc.meta.title, doc, true);
  }
  if (shareToken) {
    // Shared editors persist via CollabSyncEngine fullDocument sync
    set({ saveStatus: 'saved' });
    return;
  }
  saveTimer = window.setTimeout(() => {
    void get().flushSave();
  }, 900);
  set({ saveStatus: 'dirty' });
}

export const useEditorStore = create<EditorState>((set, get) => ({
  mapId: null,
  doc: null,
  permission: 'owner',
  shareToken: null,
  clientId: uid('c'),
  peers: [],
  comments: [],
  commentDrawerOpen: false,
  shareModalOpen: false,
  presentationOpen: false,
  historyOpen: false,
  aiDrawerOpen: false,
  activeMonitors: [],
  webrtcActive: false,
  canUndo: false,
  canRedo: false,

  selectedNodeId: null,
  selectedNodeIds: [],
  selectedConnectionId: null,
  selectedBoundaryId: null,
  boundaryPickMode: false,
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

  loadDocument: (mapId, doc, opts) => {
    if (saveTimer !== null) {
      window.clearTimeout(saveTimer);
      saveTimer = null;
    }
    if (yjsSession) {
      yjsSession.destroy();
      yjsSession = null;
    }

    const permission = opts?.permission ?? 'owner';
    const shareToken = opts?.shareToken ?? null;
    const normalizedInput = cloneDoc(doc);
    if (!normalizedInput.connections) normalizedInput.connections = {};
    if (!normalizedInput.boundaries) normalizedInput.boundaries = {};

    yjsSession = new MindYjsSession({
      onLocalUpdate: (b64) => {
        localUpdateCallback?.(b64);
      },
      onRemoteDocChange: (nextDoc) => {
        set({
          doc: nextDoc,
          canUndo: yjsSession?.canUndo() ?? false,
          canRedo: yjsSession?.canRedo() ?? false,
        });
      },
      onStackChange: (canUndo, canRedo) => {
        set({ canUndo, canRedo });
      },
    });

    const normalized = yjsSession.initFromState(normalizedInput, opts?.yjsState);
    if (!normalized.connections) normalized.connections = {};
    if (!normalized.boundaries) normalized.boundaries = {};

    const rootId = findPrimaryRootId(normalized);
    if (rootId && normalized.nodes[rootId]) {
      const rootTitle = normalizeTitleFromText(normalized.nodes[rootId].text);
      if (rootTitle) {
        normalized.meta.title = rootTitle;
      } else if (normalized.meta.title) {
        normalized.nodes[rootId].text = normalized.meta.title;
      }
    }

    if (!shareToken && canEditPermission(permission)) {
      void cacheMap(mapId, normalized.meta.title, normalized, false);
    }

    set({
      mapId,
      doc: normalized,
      permission,
      shareToken,
      peers: [],
      comments: [],
      commentDrawerOpen: false,
      shareModalOpen: false,
      presentationOpen: false,
      historyOpen: false,
      aiDrawerOpen: false,
      activeMonitors: [],
      webrtcActive: false,
      canUndo: false,
      canRedo: false,
      selectedNodeId: rootId,
      selectedNodeIds: rootId ? [rootId] : [],
      selectedConnectionId: null,
      selectedBoundaryId: null,
      boundaryPickMode: false,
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
    if (yjsSession) {
      yjsSession.destroy();
      yjsSession = null;
    }
    set({
      mapId: null,
      doc: null,
      permission: 'owner',
      shareToken: null,
      peers: [],
      comments: [],
      commentDrawerOpen: false,
      shareModalOpen: false,
      presentationOpen: false,
      historyOpen: false,
      aiDrawerOpen: false,
      activeMonitors: [],
      webrtcActive: false,
      canUndo: false,
      canRedo: false,
      selectedNodeId: null,
      selectedNodeIds: [],
      selectedConnectionId: null,
      selectedBoundaryId: null,
      boundaryPickMode: false,
      connectingFromId: null,
      editingNodeId: null,
      undoStack: [],
      redoStack: [],
      printOpen: false,
      lightboxUrl: null,
    });
  },

  applyRemoteUpdates: (updatesB64) => {
    if (!yjsSession || updatesB64.length === 0) return;
    let changed = false;
    for (const u of updatesB64) {
      if (yjsSession.applyRemoteUpdateB64(u)) {
        changed = true;
      }
    }
    if (changed) {
      const nextDoc = yjsSession.toDocument();
      set({
        doc: nextDoc,
        canUndo: yjsSession.canUndo(),
        canRedo: yjsSession.canRedo(),
      });
    }
  },

  mergeServerVoteSession: (voteSession) => {
    if (!voteSession) return;
    const { doc } = get();
    if (!doc) return;
    const curStr = JSON.stringify(doc.session?.voteSession ?? null);
    const nextStr = JSON.stringify(voteSession);
    if (curStr === nextStr) return;

    const nextDoc = cloneDoc(doc);
    if (!nextDoc.session) nextDoc.session = {};
    nextDoc.session.voteSession = voteSession;
    yjsSession?.applyLocalDoc(nextDoc, false);
    set({ doc: nextDoc });
  },

  setPeers: (peers) => set({ peers }),
  setComments: (comments) => set({ comments }),
  addCommentItem: (comment) => set((s) => ({ comments: [...s.comments, comment] })),
  updateCommentItem: (comment) =>
    set((s) => ({
      comments: s.comments.map((c) => (c.id === comment.id ? comment : c)),
    })),
  removeCommentItem: (commentId) =>
    set((s) => ({
      comments: s.comments.filter((c) => c.id !== commentId),
    })),
  setCommentDrawerOpen: (commentDrawerOpen) => set({ commentDrawerOpen }),
  setShareModalOpen: (shareModalOpen) => set({ shareModalOpen }),
  setPresentationOpen: (presentationOpen) => set({ presentationOpen }),
  setHistoryOpen: (historyOpen) => set({ historyOpen }),
  setAiDrawerOpen: (aiDrawerOpen) => set({ aiDrawerOpen }),
  setActiveMonitors: (activeMonitors) => set({ activeMonitors }),
  setWebrtcActive: (webrtcActive) => set({ webrtcActive }),

  selectNode: (nodeId) =>
    set({
      selectedNodeId: nodeId,
      selectedNodeIds: nodeId ? [nodeId] : [],
      selectedConnectionId: null,
      selectedBoundaryId: null,
    }),

  toggleNodeSelection: (nodeId) => {
    const doc = get().doc;
    if (!doc || !doc.nodes[nodeId]) return;
    const cur = get().selectedNodeIds;
    const next = cur.includes(nodeId)
      ? cur.filter((id) => id !== nodeId)
      : [...cur, nodeId];
    set({
      selectedNodeIds: next,
      selectedNodeId: next.length > 0 ? next[next.length - 1] : null,
      selectedConnectionId: null,
      selectedBoundaryId: null,
    });
  },

  setSelectedNodes: (nodeIds) => {
    const doc = get().doc;
    if (!doc) return;
    const unique = Array.from(new Set(nodeIds)).filter((id) => Boolean(doc.nodes[id]));
    set({
      selectedNodeIds: unique,
      selectedNodeId: unique.length > 0 ? unique[unique.length - 1] : null,
      selectedConnectionId: null,
      selectedBoundaryId: null,
    });
  },

  selectConnection: (connId) =>
    set({
      selectedConnectionId: connId,
      selectedNodeId: null,
      selectedNodeIds: [],
      selectedBoundaryId: null,
      boundaryPickMode: false,
    }),

  selectBoundary: (boundaryId) =>
    set({
      selectedBoundaryId: boundaryId,
      selectedNodeId: null,
      selectedNodeIds: [],
      selectedConnectionId: null,
      boundaryPickMode: false,
    }),

  startBoundaryPickMode: (initialNodeId) => {
    if (!canEditPermission(get().permission)) return;
    const doc = get().doc;
    const initial =
      initialNodeId && doc?.nodes[initialNodeId] ? [initialNodeId] : [];
    set({
      boundaryPickMode: true,
      connectingFromId: null,
      editingNodeId: null,
      selectedConnectionId: null,
      selectedBoundaryId: null,
      selectedNodeIds: initial,
      selectedNodeId: initial[0] ?? null,
    });
  },

  cancelBoundaryPickMode: () => set({ boundaryPickMode: false }),

  startEditing: (nodeId, initialText = null) => {
    if (!canEditPermission(get().permission)) return;
    set({
      selectedNodeId: nodeId,
      selectedNodeIds: [nodeId],
      selectedConnectionId: null,
      selectedBoundaryId: null,
      boundaryPickMode: false,
      editingNodeId: nodeId,
      initialEditText: initialText,
    });
  },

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
    const { doc, permission, undoStack } = get();
    if (!doc || !canEditPermission(permission)) return;
    const prevSnapshot = cloneDoc(doc);
    const nextDoc = cloneDoc(doc);
    mutator(nextDoc);

    if (yjsSession) {
      yjsSession.applyLocalDoc(nextDoc, recordHistory);
    }

    set({
      doc: nextDoc,
      canUndo: yjsSession ? yjsSession.canUndo() : undoStack.length > 0,
      canRedo: yjsSession ? yjsSession.canRedo() : false,
      undoStack: recordHistory ? [...undoStack.slice(-99), prevSnapshot] : undoStack,
      redoStack: recordHistory ? [] : get().redoStack,
    });
    scheduleSave(get, set);
  },

  addChild: (parentId, enterEdit = true) => {
    const { doc, permission } = get();
    if (!doc || !doc.nodes[parentId] || !canEditPermission(permission)) return null;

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
      selectedNodeIds: [newId],
      selectedConnectionId: null,
      selectedBoundaryId: null,
      editingNodeId: enterEdit ? newId : null,
      initialEditText: enterEdit ? '' : null,
    });
    return newId;
  },

  addSibling: (nodeId, enterEdit = true) => {
    const { doc, permission } = get();
    if (!doc || !doc.nodes[nodeId] || !canEditPermission(permission)) return null;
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
      selectedNodeIds: [newId],
      selectedConnectionId: null,
      selectedBoundaryId: null,
      editingNodeId: enterEdit ? newId : null,
      initialEditText: enterEdit ? '' : null,
    });
    return newId;
  },

  addFloatingTopic: (x, y, enterEdit = true) => {
    if (!canEditPermission(get().permission)) return '';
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
      selectedNodeIds: [newId],
      selectedConnectionId: null,
      selectedBoundaryId: null,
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
        if (nodeId === findPrimaryRootId(draft)) {
          const normalizedTitle = normalizeTitleFromText(text);
          if (normalizedTitle) {
            draft.meta.title = normalizedTitle;
          }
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

  startConnecting: (fromId) => {
    if (!canEditPermission(get().permission)) return;
    set({ connectingFromId: fromId });
  },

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
        color: '#94a3b8',
        dashed: true,
        startMarker: 'none',
        endMarker: 'arrow',
      };
    });
    set({
      connectingFromId: null,
      selectedConnectionId: connId,
      selectedNodeId: null,
      selectedNodeIds: [],
      selectedBoundaryId: null,
    });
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
    const existing = Object.values(doc.boundaries ?? {}).find(
      (b) => b.rootNodeId === rootNodeId || b.nodeIds?.includes(rootNodeId)
    );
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
    set({
      selectedBoundaryId: bId,
      selectedNodeId: null,
      selectedNodeIds: [],
      selectedConnectionId: null,
      boundaryPickMode: false,
    });
  },

  createBoundaryForNodes: (nodeIds) => {
    const { doc, permission } = get();
    if (!doc || !canEditPermission(permission)) return null;
    const valid = Array.from(new Set(nodeIds)).filter((id) => Boolean(doc.nodes[id]));
    if (valid.length === 0) return null;
    const bId = uid('bnd');
    get().mutateDoc((draft) => {
      if (!draft.boundaries) draft.boundaries = {};
      draft.boundaries[bId] = {
        id: bId,
        rootNodeId: valid[0],
        nodeIds: valid.length > 1 ? valid : undefined,
        shape: 'rounded',
        color: '#6366f1',
      };
    });
    set({
      boundaryPickMode: false,
      selectedBoundaryId: bId,
      selectedNodeId: null,
      selectedNodeIds: [],
      selectedConnectionId: null,
    });
    return bId;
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
    if (get().selectedBoundaryId === boundaryId) {
      set({ selectedBoundaryId: null });
    }
  },

  deleteNode: (nodeId) => {
    const { doc, permission } = get();
    if (!doc || !doc.nodes[nodeId] || !canEditPermission(permission)) return;
    const rootId = findPrimaryRootId(doc);
    if (nodeId === rootId) return;

    const toDelete = new Set<string>();
    const collect = (id: string) => {
      if (toDelete.has(id)) return;
      toDelete.add(id);
      Object.values(doc.nodes)
        .filter((n) => n.parentId === id)
        .forEach((child) => collect(child.id));
    };
    collect(nodeId);

    const node = doc.nodes[nodeId];
    const fallbackSelection = node.parentId ?? rootId;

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
          if (b.nodeIds && b.nodeIds.length > 0) {
            const remaining = b.nodeIds.filter((id) => !toDelete.has(id));
            if (remaining.length === 0) {
              delete draft.boundaries![b.id];
            } else {
              b.nodeIds = remaining.length > 1 ? remaining : undefined;
              b.rootNodeId = remaining[0];
            }
          } else if (toDelete.has(b.rootNodeId)) {
            delete draft.boundaries![b.id];
          }
        });
      }
    });

    const nextDoc = get().doc;
    const validFallback =
      fallbackSelection && nextDoc?.nodes[fallbackSelection] ? fallbackSelection : null;
    const nextSelectedIds = get().selectedNodeIds.filter(
      (id) => !toDelete.has(id) && Boolean(nextDoc?.nodes[id])
    );
    const finalSel =
      nextSelectedIds.length > 0
        ? nextSelectedIds
        : validFallback
        ? [validFallback]
        : [];
    set({
      selectedNodeIds: finalSel,
      selectedNodeId: finalSel[0] ?? null,
      editingNodeId: null,
      selectedBoundaryId:
        get().selectedBoundaryId && nextDoc?.boundaries?.[get().selectedBoundaryId!]
          ? get().selectedBoundaryId
          : null,
    });
  },

  deleteSelectedNodes: () => {
    const { doc, permission, selectedNodeIds } = get();
    if (!doc || !canEditPermission(permission)) return;
    const rootId = findPrimaryRootId(doc);
    const seeds = selectedNodeIds.filter((id) => id !== rootId && Boolean(doc.nodes[id]));
    if (seeds.length === 0) return;

    const toDelete = new Set<string>();
    const collect = (id: string) => {
      if (toDelete.has(id)) return;
      toDelete.add(id);
      Object.values(doc.nodes)
        .filter((n) => n.parentId === id)
        .forEach((child) => collect(child.id));
    };
    seeds.forEach(collect);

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
          if (b.nodeIds && b.nodeIds.length > 0) {
            const remaining = b.nodeIds.filter((id) => !toDelete.has(id));
            if (remaining.length === 0) {
              delete draft.boundaries![b.id];
            } else {
              b.nodeIds = remaining.length > 1 ? remaining : undefined;
              b.rootNodeId = remaining[0];
            }
          } else if (toDelete.has(b.rootNodeId)) {
            delete draft.boundaries![b.id];
          }
        });
      }
    });

    const nextDoc = get().doc;
    const nextSel = rootId && nextDoc?.nodes[rootId] ? rootId : null;
    set({
      selectedNodeId: nextSel,
      selectedNodeIds: nextSel ? [nextSel] : [],
      editingNodeId: null,
      selectedBoundaryId: null,
    });
  },

  toggleCollapse: (nodeId) => {
    get().mutateDoc((draft) => {
      if (draft.nodes[nodeId]) {
        draft.nodes[nodeId].collapsed = !draft.nodes[nodeId].collapsed;
      }
    });
  },

  reparentNode: (nodeId, newParentId, preferredSide) => {
    const { doc } = get();
    if (!doc || !doc.nodes[nodeId] || !doc.nodes[newParentId]) return;
    if (nodeId === newParentId) return;
    if (nodeId === findPrimaryRootId(doc)) return;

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
      } else if (preferredSide && draft.meta.layoutType === 'mindmap') {
        target.side = preferredSide;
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

  setNodePositionMode: (nodeId, mode) => {
    get().mutateDoc((draft) => {
      const node = draft.nodes[nodeId];
      if (!node || nodeId === findPrimaryRootId(draft)) return;
      if (mode === 'manual') {
        node.positionMode = 'manual';
        node.manualOffset = node.manualOffset ?? { dx: 0, dy: 0 };
      } else {
        node.positionMode = 'auto';
        delete node.manualOffset;
      }
    });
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
      const rootId = findPrimaryRootId(draft);
      if (rootId && draft.nodes[rootId]) {
        draft.nodes[rootId].text = title;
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

  // Slides & AI & History actions
  setSlides: (slides) => {
    get().mutateDoc((draft) => {
      draft.slides = slides;
    });
  },

  addSlide: (nodeIds, title, speakerNote) => {
    get().mutateDoc((draft) => {
      const list = draft.slides ? [...draft.slides] : [];
      list.push({
        id: uid('sl'),
        title: title || `スライド ${list.length + 1}`,
        nodeIds,
        speakerNote: speakerNote || '',
      });
      draft.slides = list;
    });
  },

  updateSlide: (slideId, patch) => {
    get().mutateDoc((draft) => {
      if (!draft.slides) return;
      draft.slides = draft.slides.map((s) => (s.id === slideId ? { ...s, ...patch } : s));
    });
  },

  deleteSlide: (slideId) => {
    get().mutateDoc((draft) => {
      if (!draft.slides) return;
      draft.slides = draft.slides.filter((s) => s.id !== slideId);
    });
  },

  moveSlide: (slideId, dir) => {
    get().mutateDoc((draft) => {
      if (!draft.slides) return;
      const idx = draft.slides.findIndex((s) => s.id === slideId);
      const nextIdx = idx + dir;
      if (idx < 0 || nextIdx < 0 || nextIdx >= draft.slides.length) return;
      const arr = [...draft.slides];
      const [item] = arr.splice(idx, 1);
      arr.splice(nextIdx, 0, item);
      draft.slides = arr;
    });
  },

  applyAiBrainstorm: (parentId, items) => {
    const clean = items.map((t) => t.trim()).filter(Boolean);
    if (clean.length === 0) return;
    get().mutateDoc((draft) => {
      const parent = draft.nodes[parentId];
      if (!parent) return;
      parent.collapsed = false;
      const kids = Object.values(draft.nodes).filter((n) => n.parentId === parentId);
      let nextOrder = makeOrderAfter(kids);
      let rightCount = kids.filter((k) => k.side !== 'left').length;
      let leftCount = kids.filter((k) => k.side === 'left').length;

      for (const text of clean) {
        let side: 'left' | 'right' | undefined = parent.side;
        if (parent.parentId === null && !parent.isFloating) {
          if (rightCount <= leftCount) {
            side = 'right';
            rightCount++;
          } else {
            side = 'left';
            leftCount++;
          }
        }
        const id = uid('n');
        draft.nodes[id] = {
          id,
          parentId,
          side,
          positionMode: 'auto',
          order: nextOrder,
          text,
          collapsed: false,
          style: {},
        };
        nextOrder = `${nextOrder}a`;
      }
    });
  },

  applyAiMindMapTree: (parentId, tree) => {
    if (!tree || tree.length === 0) return;
    get().mutateDoc((draft) => {
      const rootTarget = draft.nodes[parentId];
      if (!rootTarget) return;
      rootTarget.collapsed = false;

      const insertLevel = (pId: string, items: AiTreeNode[], depth: number) => {
        const pNode = draft.nodes[pId];
        if (!pNode) return;
        const existing = Object.values(draft.nodes).filter((n) => n.parentId === pId);
        let order = makeOrderAfter(existing);
        let rightCount = existing.filter((k) => k.side !== 'left').length;
        let leftCount = existing.filter((k) => k.side === 'left').length;

        for (const item of items) {
          const text = String(item.text || '').trim();
          if (!text) continue;
          let side: 'left' | 'right' | undefined = pNode.side;
          if (pNode.parentId === null && !pNode.isFloating) {
            if (rightCount <= leftCount) {
              side = 'right';
              rightCount++;
            } else {
              side = 'left';
              leftCount++;
            }
          }
          const nid = uid('n');
          draft.nodes[nid] = {
            id: nid,
            parentId: pId,
            side,
            positionMode: 'auto',
            order,
            text,
            collapsed: false,
            style: depth === 0 ? { bold: true } : {},
          };
          order = `${order}a`;
          if (Array.isArray(item.children) && item.children.length > 0 && depth < 4) {
            insertLevel(nid, item.children, depth + 1);
          }
        }
      };

      insertLevel(parentId, tree, 0);
    });
  },

  applyAiCluster: (parentId, clusters) => {
    if (clusters.length === 0) return;
    get().mutateDoc((draft) => {
      const parent = draft.nodes[parentId];
      if (!parent) return;
      parent.collapsed = false;
      if (!draft.boundaries) draft.boundaries = {};
      const existingKids = Object.values(draft.nodes).filter((n) => n.parentId === parentId);
      let catOrder = makeOrderAfter(existingKids);
      let rightCount = existingKids.filter((k) => k.side !== 'left').length;
      let leftCount = existingKids.filter((k) => k.side === 'left').length;

      for (const cl of clusters) {
        let side: 'left' | 'right' | undefined = parent.side;
        if (parent.parentId === null && !parent.isFloating) {
          if (rightCount <= leftCount) {
            side = 'right';
            rightCount++;
          } else {
            side = 'left';
            leftCount++;
          }
        }
        const catId = uid('n');
        draft.nodes[catId] = {
          id: catId,
          parentId,
          side,
          positionMode: 'auto',
          order: catOrder,
          text: cl.title,
          collapsed: false,
          style: { bold: true },
        };
        catOrder = `${catOrder}a`;

        let kidOrder = 'a0';
        for (const cid of cl.childIds) {
          const child = draft.nodes[cid];
          if (!child || cid === parentId || cid === catId) continue;
          child.parentId = catId;
          child.side = side;
          child.positionMode = 'auto';
          delete child.manualOffset;
          child.order = kidOrder;
          kidOrder = `${kidOrder}a`;
        }

        const bId = uid('bnd');
        draft.boundaries[bId] = {
          id: bId,
          rootNodeId: catId,
          shape: 'rounded',
          color: cl.color || '#6366f1',
          label: cl.title,
        };
      }
    });
  },

  replaceDocumentFromRestore: (restoredDoc) => {
    const mapId = get().mapId;
    if (!mapId) return;
    get().loadDocument(mapId, restoredDoc, {
      permission: get().permission,
      shareToken: get().shareToken,
    });
  },

  // Workshop controls (recordHistory = false so Ctrl+Z never drops live session/votes)
  startTimer: (durationSec, label) => {
    const now = Date.now();
    get().mutateDoc((draft) => {
      if (!draft.session) draft.session = {};
      draft.session.timer = {
        id: uid('tm'),
        running: true,
        durationSec,
        remainingSec: durationSec,
        endsAt: now + durationSec * 1000,
        label: label || 'ブレインストーミング',
        updatedAt: now,
      };
    }, false);
  },

  pauseTimer: () => {
    const now = Date.now();
    get().mutateDoc((draft) => {
      const t = draft.session?.timer;
      if (!t || !t.running) return;
      const rem = t.endsAt ? Math.max(0, Math.ceil((t.endsAt - now) / 1000)) : t.remainingSec;
      t.running = false;
      t.remainingSec = rem;
      t.endsAt = null;
      t.updatedAt = now;
    }, false);
  },

  resumeTimer: () => {
    const now = Date.now();
    get().mutateDoc((draft) => {
      const t = draft.session?.timer;
      if (!t || t.running || t.remainingSec <= 0) return;
      t.running = true;
      t.endsAt = now + t.remainingSec * 1000;
      t.updatedAt = now;
    }, false);
  },

  resetTimer: () => {
    get().mutateDoc((draft) => {
      if (draft.session) {
        delete draft.session.timer;
      }
    }, false);
  },

  startVoteSession: (maxVotesPerUser, anonymous) => {
    const now = Date.now();
    get().mutateDoc((draft) => {
      if (!draft.session) draft.session = {};
      draft.session.voteSession = {
        id: uid('vote'),
        active: true,
        revealed: false,
        maxVotesPerUser: Math.max(1, maxVotesPerUser),
        anonymous,
        votes: {},
        updatedAt: now,
      };
    }, false);
  },

  castVote: (nodeId, voterKey, delta) => {
    const { shareToken, permission, doc } = get();
    if (!doc?.session?.voteSession?.active) return;

    if (permission === 'commenter' && shareToken) {
      void api
        .votePublicMap(shareToken, { nodeId, voterKey, delta })
        .then((res) => {
          get().mergeServerVoteSession(res.voteSession);
        })
        .catch(() => {});
      return;
    }

    if (!canEditPermission(permission)) return;
    get().mutateDoc((draft) => {
      const vs = draft.session?.voteSession;
      if (!vs || !vs.active) return;
      const userVotes = { ...(vs.votes[voterKey] ?? {}) };
      const total = Object.values(userVotes).reduce((acc, v) => acc + v, 0);
      const cur = userVotes[nodeId] ?? 0;

      if (delta > 0) {
        if (total >= vs.maxVotesPerUser) return;
        userVotes[nodeId] = cur + 1;
      } else {
        if (cur <= 0) return;
        if (cur === 1) delete userVotes[nodeId];
        else userVotes[nodeId] = cur - 1;
      }
      if (Object.keys(userVotes).length === 0) {
        delete vs.votes[voterKey];
      } else {
        vs.votes[voterKey] = userVotes;
      }
      vs.updatedAt = Date.now();
    }, false);
  },

  toggleRevealVotes: () => {
    get().mutateDoc((draft) => {
      if (draft.session?.voteSession) {
        draft.session.voteSession.revealed = !draft.session.voteSession.revealed;
        draft.session.voteSession.updatedAt = Date.now();
      }
    }, false);
  },

  endVoteSession: () => {
    get().mutateDoc((draft) => {
      if (draft.session) {
        delete draft.session.voteSession;
      }
    }, false);
  },

  undo: () => {
    if (!canEditPermission(get().permission)) return;
    if (yjsSession && yjsSession.canUndo()) {
      const nextDoc = yjsSession.undo();
      if (nextDoc) {
        set({
          doc: nextDoc,
          canUndo: yjsSession.canUndo(),
          canRedo: yjsSession.canRedo(),
          editingNodeId: null,
        });
        scheduleSave(get, set);
      }
      return;
    }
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
    if (!canEditPermission(get().permission)) return;
    if (yjsSession && yjsSession.canRedo()) {
      const nextDoc = yjsSession.redo();
      if (nextDoc) {
        set({
          doc: nextDoc,
          canUndo: yjsSession.canUndo(),
          canRedo: yjsSession.canRedo(),
          editingNodeId: null,
        });
        scheduleSave(get, set);
      }
      return;
    }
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
    const { mapId, doc, permission, shareToken } = get();
    if (!mapId || !doc || !canEditPermission(permission)) return;
    if (saveTimer !== null) {
      window.clearTimeout(saveTimer);
      saveTimer = null;
    }
    if (shareToken) {
      set({ saveStatus: 'saved' });
      return;
    }
    const rootId = findPrimaryRootId(doc);
    const syncedTitle =
      (rootId && normalizeTitleFromText(doc.nodes[rootId]?.text ?? '')) || doc.meta.title;
    const docToSave =
      syncedTitle !== doc.meta.title
        ? { ...doc, meta: { ...doc.meta, title: syncedTitle } }
        : doc;

    const thumbnailSvg = generateThumbnailSvg(docToSave);
    await cacheMap(mapId, syncedTitle, docToSave, true, thumbnailSvg);

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      set({ saveStatus: 'offline' });
      return;
    }

    set({ saveStatus: 'saving' });
    try {
      await api.updateMap(mapId, {
        title: syncedTitle,
        document: docToSave,
        thumbnailSvg,
      });
      await markMapClean(mapId);
      set({ saveStatus: 'saved' });
    } catch {
      set({ saveStatus: typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error' });
    }
  },
}));
