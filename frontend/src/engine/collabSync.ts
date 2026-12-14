import { api } from '../api/client';
import type { MindMapDocument, PeerPresence, VoteSession } from '../types/mindmap';
import { base64ToUint8, uint8ToBase64 } from './yjsBridge';

export interface CollabSyncOptions {
  mapId: string;
  shareToken?: string | null;
  clientId: string;
  userName: string;
  avatarColor: string;
  initialSeq?: number;
  readOnly?: boolean;
  getState: () => {
    doc: MindMapDocument | null;
    yjsState?: string;
    thumbnailSvg?: string;
    selectedNodeId: string | null;
    camera: { x: number; y: number; zoom: number };
  };
  onRemoteUpdates: (updatesB64: string[]) => void;
  onPeersChange: (peers: PeerPresence[]) => void;
  onHostCamera?: (camera: { x: number; y: number; zoom: number } | null) => void;
  onVoteSession?: (voteSession: VoteSession | null | undefined) => void;
  onWebRtcStatus?: (active: boolean) => void;
  onPeerBroadcastUpdate?: (bytes: Uint8Array) => void;
}

interface WebRtcPeerConn {
  pc: RTCPeerConnection;
  dc: RTCDataChannel | null;
  remoteClientId: string;
  initiated: boolean;
}

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
};

export class CollabSyncEngine {
  private opts: CollabSyncOptions;
  private sinceSeq: number;
  private pendingUpdates: string[] = [];
  private cursor: { x: number | null; y: number | null } = { x: null, y: null };
  private timerId: number | null = null;
  private signalTimerId: number | null = null;
  private destroyed = false;
  private syncing = false;
  private lastActivityAt = Date.now();
  private lastFullPushAt = 0;
  private dirtyFull = false;
  private peerCount = 0;
  private rtcPeers = new Map<string, WebRtcPeerConn>();

  constructor(opts: CollabSyncOptions) {
    this.opts = opts;
    this.sinceSeq = opts.initialSeq ?? 0;

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.onVisibilityChange);
    }
    this.scheduleNext(450);
    this.signalTimerId = window.setInterval(() => {
      void this.pollSignals();
    }, 1500);
  }

  queueLocalUpdate(updateB64: string): void {
    if (this.destroyed || this.opts.readOnly) return;
    this.pendingUpdates.push(updateB64);
    this.dirtyFull = true;
    this.lastActivityAt = Date.now();

    // Send immediately over open WebRTC DataChannels for <50ms peer sync
    const payload = JSON.stringify({ kind: 'yjs', data: updateB64 });
    for (const entry of this.rtcPeers.values()) {
      if (entry.dc && entry.dc.readyState === 'open') {
        try {
          entry.dc.send(payload);
        } catch {
          // Ignore transient send failure
        }
      }
    }

    // Trigger faster HTTP flush if active
    this.scheduleNext(180);
  }

  updateCursor(x: number | null, y: number | null): void {
    this.cursor = { x, y };
    this.lastActivityAt = Date.now();

    const payload = JSON.stringify({
      kind: 'cursor',
      clientId: this.opts.clientId,
      x,
      y,
      selectedNodeId: this.opts.getState().selectedNodeId,
    });
    for (const entry of this.rtcPeers.values()) {
      if (entry.dc && entry.dc.readyState === 'open') {
        try {
          entry.dc.send(payload);
        } catch {
          // Ignore
        }
      }
    }
  }

  async syncNow(forceFullDoc = false): Promise<void> {
    if (this.destroyed || this.syncing) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    this.syncing = true;

    try {
      const st = this.opts.getState();
      const batch = this.pendingUpdates.splice(0, 50);
      const shouldPushFull =
        !this.opts.readOnly &&
        st.doc !== null &&
        (forceFullDoc || (this.dirtyFull && Date.now() - this.lastFullPushAt > 1800));

      const body = {
        sinceSeq: this.sinceSeq,
        clientId: this.opts.clientId,
        userName: this.opts.userName,
        avatarColor: this.opts.avatarColor,
        updates: !this.opts.readOnly && batch.length > 0 ? batch : undefined,
        fullDocument: shouldPushFull ? st.doc! : undefined,
        yjsState: shouldPushFull ? st.yjsState : undefined,
        thumbnailSvg: shouldPushFull ? st.thumbnailSvg : undefined,
        presence: {
          cursorX: this.cursor.x,
          cursorY: this.cursor.y,
          selectedNodeId: st.selectedNodeId,
          camera: st.camera,
        },
      };

      if (shouldPushFull) {
        this.dirtyFull = false;
        this.lastFullPushAt = Date.now();
      }

      const res = this.opts.shareToken
        ? await api.syncPublicMap(this.opts.shareToken, body)
        : await api.syncMap(this.opts.mapId, body);

      if (this.destroyed) return;

      if (res.latestSeq > this.sinceSeq) {
        this.sinceSeq = res.latestSeq;
      }

      if (res.updates.length > 0) {
        const list: string[] = [];
        for (const u of res.updates) {
          if (u.seq > this.sinceSeq) this.sinceSeq = u.seq;
          list.push(u.data);
        }
        this.opts.onRemoteUpdates(list);
      }

      this.peerCount = res.peers.length;
      this.opts.onPeersChange(res.peers);
      this.opts.onHostCamera?.(res.hostCamera);
      this.opts.onVoteSession?.(res.voteSession);

      this.reconcileWebRtcPeers(res.peers);
    } catch {
      // Layer 1 silently recovers on next interval
    } finally {
      this.syncing = false;
      this.scheduleNext();
    }
  }

  destroy(): void {
    this.destroyed = true;
    if (this.timerId !== null) {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
    if (this.signalTimerId !== null) {
      window.clearInterval(this.signalTimerId);
      this.signalTimerId = null;
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.onVisibilityChange);
    }
    for (const entry of this.rtcPeers.values()) {
      try {
        entry.dc?.close();
        entry.pc.close();
      } catch {
        // Ignore
      }
    }
    this.rtcPeers.clear();
  }

  private onVisibilityChange = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      void this.syncNow();
    }
  };

  private scheduleNext(overrideMs?: number): void {
    if (this.destroyed) return;
    if (this.timerId !== null) {
      window.clearTimeout(this.timerId);
      this.timerId = null;
    }
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      return;
    }

    let delay = 2000;
    if (overrideMs !== undefined) {
      delay = overrideMs;
    } else if (this.peerCount > 0 || this.opts.readOnly) {
      delay = 550;
    } else if (Date.now() - this.lastActivityAt > 15000) {
      delay = 5000;
    }

    this.timerId = window.setTimeout(() => {
      void this.syncNow();
    }, delay);
  }

  private sendSignal(toClientId: string, type: 'offer' | 'answer' | 'ice', payload: unknown): void {
    const req = {
      clientId: this.opts.clientId,
      toClientId,
      type,
      payload,
    };
    const p = this.opts.shareToken
      ? api.signalPublicMap(this.opts.shareToken, req)
      : api.signalMap(this.opts.mapId, req);
    void p.catch(() => {});
  }

  private createRtcEntry(remoteClientId: string, initiator: boolean): WebRtcPeerConn | null {
    if (typeof RTCPeerConnection === 'undefined') return null;
    try {
      const pc = new RTCPeerConnection(RTC_CONFIG);
      const entry: WebRtcPeerConn = { pc, dc: null, remoteClientId, initiated: initiator };

      const setupChannel = (dc: RTCDataChannel) => {
        entry.dc = dc;
        dc.onopen = () => this.refreshWebRtcStatus();
        dc.onclose = () => this.refreshWebRtcStatus();
        dc.onmessage = (ev) => {
          try {
            const msg = JSON.parse(String(ev.data)) as {
              kind: string;
              data?: string;
              bytesB64?: string;
            };
            if (msg.kind === 'yjs' && msg.data) {
              this.opts.onRemoteUpdates([msg.data]);
              this.opts.onPeerBroadcastUpdate?.(base64ToUint8(msg.data));
            } else if (msg.kind === 'yjs-bin' && msg.bytesB64) {
              this.opts.onRemoteUpdates([msg.bytesB64]);
            }
          } catch {
            // Ignore malformed P2P packet
          }
        };
      };

      pc.onicecandidate = (ev) => {
        if (ev.candidate) {
          this.sendSignal(remoteClientId, 'ice', ev.candidate.toJSON());
        }
      };

      pc.ondatachannel = (ev) => {
        setupChannel(ev.channel);
      };

      pc.onconnectionstatechange = () => {
        this.refreshWebRtcStatus();
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          this.rtcPeers.delete(remoteClientId);
          this.refreshWebRtcStatus();
        }
      };

      if (initiator) {
        const dc = pc.createDataChannel('mindatelier-sync', { ordered: true });
        setupChannel(dc);
        void pc
          .createOffer()
          .then((offer) => pc.setLocalDescription(offer).then(() => offer))
          .then((offer) => {
            this.sendSignal(remoteClientId, 'offer', offer);
          })
          .catch(() => {});
      }

      this.rtcPeers.set(remoteClientId, entry);
      return entry;
    } catch {
      return null;
    }
  }

  private reconcileWebRtcPeers(peers: PeerPresence[]): void {
    if (typeof RTCPeerConnection === 'undefined') return;
    const activeIds = new Set(peers.map((p) => p.clientId));

    for (const [id, entry] of this.rtcPeers.entries()) {
      if (!activeIds.has(id)) {
        try {
          entry.dc?.close();
          entry.pc.close();
        } catch {
          // Ignore
        }
        this.rtcPeers.delete(id);
      }
    }

    for (const p of peers) {
      if (!this.rtcPeers.has(p.clientId) && this.opts.clientId < p.clientId) {
        this.createRtcEntry(p.clientId, true);
      }
    }
    this.refreshWebRtcStatus();
  }

  private async pollSignals(): Promise<void> {
    if (this.destroyed || typeof RTCPeerConnection === 'undefined') return;
    if (this.peerCount === 0) return;

    try {
      const res = this.opts.shareToken
        ? await api.signalPublicMap(this.opts.shareToken, { clientId: this.opts.clientId })
        : await api.signalMap(this.opts.mapId, { clientId: this.opts.clientId });

      for (const sig of res.signals) {
        let entry = this.rtcPeers.get(sig.fromClientId);
        if (sig.type === 'offer') {
          if (!entry) {
            entry = this.createRtcEntry(sig.fromClientId, false) ?? undefined;
          }
          if (entry) {
            await entry.pc.setRemoteDescription(new RTCSessionDescription(sig.payload as RTCSessionDescriptionInit));
            const answer = await entry.pc.createAnswer();
            await entry.pc.setLocalDescription(answer);
            this.sendSignal(sig.fromClientId, 'answer', answer);
          }
        } else if (sig.type === 'answer' && entry) {
          await entry.pc.setRemoteDescription(new RTCSessionDescription(sig.payload as RTCSessionDescriptionInit));
        } else if (sig.type === 'ice' && entry) {
          await entry.pc.addIceCandidate(new RTCIceCandidate(sig.payload as RTCIceCandidateInit));
        }
      }
    } catch {
      // Ignore signaling poll failures; Layer 1 HTTP Delta continues unaffected
    }
  }

  private refreshWebRtcStatus(): void {
    let anyOpen = false;
    for (const entry of this.rtcPeers.values()) {
      if (entry.dc && entry.dc.readyState === 'open') {
        anyOpen = true;
        break;
      }
    }
    this.opts.onWebRtcStatus?.(anyOpen);
  }
}

export { uint8ToBase64 };
