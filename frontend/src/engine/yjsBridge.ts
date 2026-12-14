import * as Y from 'yjs';
import type {
  MindBoundary,
  MindConnection,
  MindMapDocument,
  MindMapMeta,
  MindNode,
  PresentationSlide,
  WorkshopSession,
} from '../types/mindmap';

export function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

export function base64ToUint8(b64: string): Uint8Array {
  const binary = atob(b64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function deepClone<T>(val: T): T {
  return JSON.parse(JSON.stringify(val)) as T;
}

function syncPlainMap(ymap: Y.Map<unknown>, nextObj: Record<string, unknown>): void {
  for (const key of Array.from(ymap.keys())) {
    if (!(key in nextObj) || nextObj[key] === undefined) {
      ymap.delete(key);
    }
  }
  for (const [key, val] of Object.entries(nextObj)) {
    if (val === undefined) continue;
    const prevSerialized = JSON.stringify(ymap.get(key) ?? null);
    const nextSerialized = JSON.stringify(val);
    if (prevSerialized !== nextSerialized) {
      ymap.set(key, deepClone(val));
    }
  }
}

export class MindYjsSession {
  readonly ydoc: Y.Doc;
  readonly yMeta: Y.Map<unknown>;
  readonly yNodes: Y.Map<Y.Map<unknown>>;
  readonly yConnections: Y.Map<unknown>;
  readonly yBoundaries: Y.Map<unknown>;
  readonly ySession: Y.Map<unknown>;
  readonly undoManager: Y.UndoManager;

  private onLocalUpdate?: (updateB64: string) => void;
  private onRemoteDocChange?: (doc: MindMapDocument) => void;
  private onStackChange?: (canUndo: boolean, canRedo: boolean) => void;

  constructor(callbacks?: {
    onLocalUpdate?: (updateB64: string) => void;
    onRemoteDocChange?: (doc: MindMapDocument) => void;
    onStackChange?: (canUndo: boolean, canRedo: boolean) => void;
  }) {
    this.ydoc = new Y.Doc();
    this.yMeta = this.ydoc.getMap('meta');
    this.yNodes = this.ydoc.getMap('nodes');
    this.yConnections = this.ydoc.getMap('connections');
    this.yBoundaries = this.ydoc.getMap('boundaries');
    this.ySession = this.ydoc.getMap('session');

    this.onLocalUpdate = callbacks?.onLocalUpdate;
    this.onRemoteDocChange = callbacks?.onRemoteDocChange;
    this.onStackChange = callbacks?.onStackChange;

    this.undoManager = new Y.UndoManager(
      [this.yMeta, this.yNodes, this.yConnections, this.yBoundaries],
      {
        trackedOrigins: new Set(['local']),
        captureTimeout: 450,
      }
    );

    const emitStack = () => {
      this.onStackChange?.(this.undoManager.canUndo(), this.undoManager.canRedo());
    };
    this.undoManager.on('stack-item-added', emitStack);
    this.undoManager.on('stack-item-popped', emitStack);
    this.undoManager.on('stack-cleared', emitStack);

    this.ydoc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin === 'local' || origin === 'local-session' || origin === this.undoManager) {
        this.onLocalUpdate?.(uint8ToBase64(update));
      } else if (origin === 'remote') {
        this.onRemoteDocChange?.(this.toDocument());
      }
      emitStack();
    });
  }

  initFromState(fallbackDoc: MindMapDocument, yjsStateB64?: string | null): MindMapDocument {
    if (yjsStateB64) {
      try {
        Y.applyUpdate(this.ydoc, base64ToUint8(yjsStateB64), 'init');
      } catch {
        // Corrupted Yjs snapshot falls back cleanly to JSON document
      }
    }

    if (this.yNodes.size === 0) {
      this.applyDocInternal(fallbackDoc, 'init');
    } else if (fallbackDoc.session?.voteSession) {
      // Preserve commenter votes merged in document_json
      this.ydoc.transact(() => {
        this.ySession.set('voteSession', deepClone(fallbackDoc.session!.voteSession));
      }, 'init');
    }

    this.undoManager.clear();
    return this.toDocument();
  }

  applyLocalDoc(nextDoc: MindMapDocument, trackInUndo = true): void {
    this.applyDocInternal(nextDoc, trackInUndo ? 'local' : 'local-session');
  }

  applyRemoteUpdateB64(b64: string): boolean {
    try {
      Y.applyUpdate(this.ydoc, base64ToUint8(b64), 'remote');
      return true;
    } catch {
      return false;
    }
  }

  applyRemoteUpdateBytes(bytes: Uint8Array): boolean {
    try {
      Y.applyUpdate(this.ydoc, bytes, 'remote');
      return true;
    } catch {
      return false;
    }
  }

  undo(): MindMapDocument | null {
    if (!this.undoManager.canUndo()) return null;
    this.undoManager.undo();
    return this.toDocument();
  }

  redo(): MindMapDocument | null {
    if (!this.undoManager.canRedo()) return null;
    this.undoManager.redo();
    return this.toDocument();
  }

  canUndo(): boolean {
    return this.undoManager.canUndo();
  }

  canRedo(): boolean {
    return this.undoManager.canRedo();
  }

  encodeFullStateB64(): string {
    return uint8ToBase64(Y.encodeStateAsUpdate(this.ydoc));
  }

  toDocument(): MindMapDocument {
    const metaObj = this.yMeta.toJSON() as Partial<MindMapMeta>;
    const meta: MindMapMeta = {
      title: metaObj.title || '無題のプロジェクト',
      themeId: metaObj.themeId || 'atelier-light',
      layoutType: metaObj.layoutType || 'mindmap',
      canvasGrid: metaObj.canvasGrid || 'none',
    };

    const nodes: Record<string, MindNode> = {};
    this.yNodes.forEach((nodeVal, nodeId) => {
      if (nodeVal instanceof Y.Map) {
        nodes[nodeId] = nodeVal.toJSON() as MindNode;
      } else if (nodeVal && typeof nodeVal === 'object') {
        nodes[nodeId] = deepClone(nodeVal as unknown as MindNode);
      }
    });

    const connections = this.yConnections.toJSON() as Record<string, MindConnection>;
    const boundaries = this.yBoundaries.toJSON() as Record<string, MindBoundary>;
    const session = this.ySession.toJSON() as WorkshopSession;
    const rawSlides = this.yMeta.get('slides');
    const slides = Array.isArray(rawSlides) ? (deepClone(rawSlides) as PresentationSlide[]) : undefined;

    return {
      meta,
      nodes,
      connections,
      boundaries,
      slides: slides && slides.length > 0 ? slides : undefined,
      session: Object.keys(session).length > 0 ? session : undefined,
    };
  }

  destroy(): void {
    this.undoManager.destroy();
    this.ydoc.destroy();
  }

  private applyDocInternal(nextDoc: MindMapDocument, origin: string): void {
    this.ydoc.transact(() => {
      const metaPayload: Record<string, unknown> = {
        ...(nextDoc.meta as unknown as Record<string, unknown>),
      };
      if (nextDoc.slides && nextDoc.slides.length > 0) {
        metaPayload.slides = nextDoc.slides;
      }
      syncPlainMap(this.yMeta, metaPayload);

      // Sync nodes (nested Y.Map per node for field-level CRDT merge)
      const nextNodes = nextDoc.nodes ?? {};
      for (const nodeId of Array.from(this.yNodes.keys())) {
        if (!(nodeId in nextNodes)) {
          this.yNodes.delete(nodeId);
        }
      }
      for (const [nodeId, nodeObj] of Object.entries(nextNodes)) {
        let nodeMap = this.yNodes.get(nodeId);
        if (!(nodeMap instanceof Y.Map)) {
          nodeMap = new Y.Map<unknown>();
          this.yNodes.set(nodeId, nodeMap);
        }
        syncPlainMap(nodeMap, nodeObj as unknown as Record<string, unknown>);
      }

      syncPlainMap(this.yConnections, (nextDoc.connections ?? {}) as unknown as Record<string, unknown>);
      syncPlainMap(this.yBoundaries, (nextDoc.boundaries ?? {}) as unknown as Record<string, unknown>);
      syncPlainMap(this.ySession, (nextDoc.session ?? {}) as unknown as Record<string, unknown>);
    }, origin);
  }
}
