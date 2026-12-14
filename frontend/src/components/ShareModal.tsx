import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Code2,
  Copy,
  Eye,
  Link2,
  Lock,
  Monitor,
  Power,
  RefreshCw,
  Shield,
  Trash2,
  Tv,
  X,
} from 'lucide-react';
import { api, appBasePath } from '../api/client';
import { useEditorStore } from '../store/useEditorStore';
import type {
  MapShareItem,
  ObserverMode,
  ProjectionMode,
  SharePermission,
} from '../types/mindmap';

type ShareTab = 'share' | 'observer' | 'embed' | 'monitor';

interface ShareModalProps {
  mapId: string;
  open: boolean;
  initialTab?: ShareTab;
  initialMonitorCode?: string;
  onClose: () => void;
}

const PERM_LABELS: Record<SharePermission, string> = {
  owner: '所有者 (Owner)',
  editor: '編集可 (Editor)',
  commenter: 'コメント・投票可 (Commenter)',
  viewer: '閲覧のみ (Viewer)',
  observer: '観戦専用 (Observer)',
};

export const ShareModal: React.FC<ShareModalProps> = ({
  mapId,
  open,
  initialTab = 'share',
  initialMonitorCode = '',
  onClose,
}) => {
  const [tab, setTab] = useState<ShareTab>(initialTab);
  const [shares, setShares] = useState<MapShareItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  // Create Share / Observer / Embed state
  const [perm, setPerm] = useState<SharePermission>('editor');
  const [observerMode, setObserverMode] = useState<ObserverMode>('guided');
  const [password, setPassword] = useState('');
  const [expiresHours, setExpiresHours] = useState<string>('');
  const [allowCopy, setAllowCopy] = useState(true);
  const [embedHeight, setEmbedHeight] = useState('520');

  // Monitor pair state
  const [pairCode, setPairCode] = useState(initialMonitorCode);
  const [projMode, setProjMode] = useState<ProjectionMode>('follow');
  const [cleanView, setCleanView] = useState(true);
  const [allowMapSwitch, setAllowMapSwitch] = useState(false);
  const [pairing, setPairing] = useState(false);

  const selectedNodeId = useEditorStore((s) => s.selectedNodeId);
  const clientId = useEditorStore((s) => s.clientId);
  const activeMonitors = useEditorStore((s) => s.activeMonitors);
  const setActiveMonitors = useEditorStore((s) => s.setActiveMonitors);

  useEffect(() => {
    if (open) {
      setTab(initialTab);
      if (initialMonitorCode) setPairCode(initialMonitorCode);
    }
  }, [open, initialTab, initialMonitorCode]);

  const reloadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const [sRes, mRes] = await Promise.all([
        api.listShares(mapId),
        api.listActiveMonitors(mapId),
      ]);
      setShares(sRes.shares);
      setActiveMonitors(mRes.monitors);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '読み込みに失敗しました。');
    } finally {
      setLoading(false);
    }
  }, [mapId, setActiveMonitors]);

  useEffect(() => {
    if (open) {
      void reloadData();
    }
  }, [open, reloadData]);

  if (!open) return null;

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const base = appBasePath();
  const buildLink = (share: MapShareItem): string => {
    if (share.mode === 'observer') return `${origin}${base}/observe/${share.token}`;
    if (share.mode === 'embed') return `${origin}${base}/embed/${share.token}`;
    return `${origin}${base}/share/${share.token}`;
  };

  const copyText = (id: string, value: string) => {
    void navigator.clipboard?.writeText(value);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 2000);
  };

  const handleCreate = async (mode: 'share' | 'observer' | 'embed') => {
    setErrorMsg('');
    try {
      await api.createShare(mapId, {
        mode,
        permission: mode === 'share' ? perm : 'observer',
        observerMode,
        password: password.trim() || undefined,
        expiresInHours: expiresHours ? Number(expiresHours) : null,
        allowCopy: mode === 'observer' ? false : allowCopy,
      });
      setPassword('');
      await reloadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '作成に失敗しました。');
    }
  };

  const handlePairMonitor = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setPairing(true);
    try {
      const res = await api.pairMonitor({
        code: pairCode,
        mapId,
        clientId,
        projectionMode: projMode,
        spotlightNodeId: projMode === 'spotlight' ? selectedNodeId : null,
        cleanView,
        allowMapSwitch,
      });
      setPairCode('');
      setActiveMonitors([res.monitor, ...activeMonitors.filter((m) => m.id !== res.monitor.id)]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ペアリングに失敗しました。');
    } finally {
      setPairing(false);
    }
  };

  const filteredShares = shares.filter((s) => s.mode === tab);

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[88vh]"
      >
        {/* Header & Tabs */}
        <div className="px-6 pt-5 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold">共有・投影・外部埋め込み</h2>
              <p className="text-xs text-slate-400">
                リアルタイム共同編集リンク、観戦専用、モニター投影を管理します
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-4 gap-1.5 bg-slate-100 dark:bg-slate-800/80 p-1 rounded-xl text-xs font-semibold">
            {(
              [
                { id: 'share', label: 'リンク共有', icon: <Link2 className="w-3.5 h-3.5" /> },
                { id: 'observer', label: 'Observer 観戦', icon: <Eye className="w-3.5 h-3.5" /> },
                { id: 'embed', label: 'Embed 埋め込み', icon: <Code2 className="w-3.5 h-3.5" /> },
                { id: 'monitor', label: 'Monitor 投影', icon: <Monitor className="w-3.5 h-3.5" /> },
              ] as Array<{ id: ShareTab; label: string; icon: React.ReactNode }>
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setErrorMsg('');
                }}
                className={`py-2 px-2 rounded-lg flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  tab === item.id
                    ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {item.icon}
                <span className="truncate">{item.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto space-y-5 text-xs">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-300 font-medium">
              {errorMsg}
            </div>
          )}

          {tab === 'share' && (
            <>
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 space-y-3">
                <div className="font-bold flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5 text-blue-500" /> 新しい共有リンクを発行
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">権限レベル</label>
                    <select
                      value={perm}
                      onChange={(e) => setPerm(e.target.value as SharePermission)}
                      className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                    >
                      <option value="editor">編集可 (Editor)</option>
                      <option value="commenter">コメント・投票可 (Commenter)</option>
                      <option value="viewer">閲覧のみ (Viewer)</option>
                      <option value="observer">観戦専用 (Observer)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">有効期限</label>
                    <select
                      value={expiresHours}
                      onChange={(e) => setExpiresHours(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                    >
                      <option value="">無期限</option>
                      <option value="24">24時間</option>
                      <option value="168">7日間</option>
                      <option value="720">30日間</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">パスワード保護（任意）</label>
                    <input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="空欄でパスワードなし"
                      className="w-full px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between pt-1">
                  <label className="inline-flex items-center gap-2 cursor-pointer text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={allowCopy}
                      onChange={(e) => setAllowCopy(e.target.checked)}
                      className="rounded"
                    />
                    検索・複製/エクスポートを許可
                  </label>
                  <button
                    type="button"
                    onClick={() => void handleCreate('share')}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer"
                  >
                    共有リンクを発行
                  </button>
                </div>
              </div>
            </>
          )}

          {tab === 'observer' && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 space-y-3">
              <div className="font-bold flex items-center gap-1.5">
                <Eye className="w-3.5 h-3.5 text-indigo-500" /> Observer 観戦専用リンクを発行
              </div>
              <p className="text-[11px] text-slate-500">
                ウェビナー視聴者・受講生・クライアント向け。編集ツールバーやコメント書き込みを一切排除して表示します。
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setObserverMode('guided')}
                  className={`p-3 rounded-xl border text-left cursor-pointer ${
                    observerMode === 'guided'
                      ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                  }`}
                >
                  <div className="font-bold">Guided（追従モード）</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    操作者の視点にリアルタイム追従（手動パン無効）
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setObserverMode('free')}
                  className={`p-3 rounded-xl border text-left cursor-pointer ${
                    observerMode === 'free'
                      ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/40'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                  }`}
                >
                  <div className="font-bold">Free（自由閲覧）</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    視聴者が自由にパン＆ズーム＋ホスト視点へ復帰ボタン
                  </div>
                </button>
              </div>
              <div className="flex items-center justify-between gap-3 pt-1">
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="パスワード保護（任意）"
                  className="flex-1 px-2.5 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                />
                <button
                  type="button"
                  onClick={() => void handleCreate('observer')}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer"
                >
                  Observerリンクを発行
                </button>
              </div>
            </div>
          )}

          {tab === 'embed' && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 space-y-3">
              <div className="font-bold flex items-center gap-1.5">
                <Code2 className="w-3.5 h-3.5 text-emerald-500" /> 外部サイト埋め込み（iframe）
              </div>
              <p className="text-[11px] text-slate-500">
                WordPress・Notion・社内Wikiへ、ズーム/フィット操作を備えたミニマルなインタラクティブマップを埋め込みます。
              </p>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-slate-500">高さ(px):</span>
                  <input
                    type="number"
                    min={240}
                    max={1200}
                    value={embedHeight}
                    onChange={(e) => setEmbedHeight(e.target.value)}
                    className="w-24 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void handleCreate('embed')}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold cursor-pointer"
                >
                  埋め込みコードを発行
                </button>
              </div>
            </div>
          )}

          {tab === 'monitor' && (
            <div className="space-y-4">
              <form
                onSubmit={handlePairMonitor}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="font-bold flex items-center gap-1.5">
                    <Tv className="w-4 h-4 text-blue-500" /> 6桁ペアリングコードでモニターに接続
                  </div>
                  <a
                    href={`${base}/monitor`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-blue-600 dark:text-blue-400 hover:underline font-semibold"
                  >
                    モニター待機画面を開く (/monitor) ↗
                  </a>
                </div>
                <p className="text-[11px] text-slate-500">
                  大型モニター・プロジェクター側で <code>{origin}{base}/monitor</code> を開き、表示された6桁コードを入力します。
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">6桁ペアリングコード</label>
                    <input
                      type="text"
                      value={pairCode}
                      onChange={(e) => setPairCode(e.target.value)}
                      placeholder="例: 482-917"
                      className="w-full px-3 py-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-base tracking-widest font-bold"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-1">初期投影モード</label>
                    <select
                      value={projMode}
                      onChange={(e) => setProjMode(e.target.value as ProjectionMode)}
                      className="w-full px-2.5 py-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700"
                    >
                      <option value="follow">Follow（編集・視点を自動追従）</option>
                      <option value="spotlight">Spotlight（選択ノードを固定映写）</option>
                      <option value="presentation">Presentation（スライド同期）</option>
                    </select>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex items-center gap-4">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={cleanView}
                        onChange={(e) => setCleanView(e.target.checked)}
                      />
                      Clean View（UI・非公開ノートを隠す）
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={allowMapSwitch}
                        onChange={(e) => setAllowMapSwitch(e.target.checked)}
                      />
                      別マップ切替も自動投影
                    </label>
                  </div>
                  <button
                    type="submit"
                    disabled={pairing}
                    className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-semibold cursor-pointer"
                  >
                    {pairing ? '接続中...' : 'モニターへ投影開始'}
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                <div className="font-bold text-slate-500">接続中のモニター ({activeMonitors.length})</div>
                {activeMonitors.length === 0 ? (
                  <div className="p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-center text-slate-400">
                    現在ペアリング中のモニターはありません
                  </div>
                ) : (
                  activeMonitors.map((m) => (
                    <div
                      key={m.id}
                      className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-between"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                        <span className="font-mono font-bold text-sm">{m.code}</span>
                        <span className="px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-300 text-[10px] font-semibold">
                          {m.projectionMode}
                        </span>
                        {m.cleanView && (
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[10px]">
                            Clean
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await api.disconnectMonitor(m.id);
                          setActiveMonitors(activeMonitors.filter((x) => x.id !== m.id));
                        }}
                        className="px-2.5 py-1 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center gap-1 cursor-pointer"
                      >
                        <Power className="w-3.5 h-3.5" /> 切断
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* Share List for share/observer/embed */}
          {tab !== 'monitor' && (
            <div className="space-y-2">
              <div className="font-bold text-slate-500">
                発行済みリンク ({filteredShares.length})
              </div>
              {loading ? (
                <div className="py-6 text-center text-slate-400">読み込み中...</div>
              ) : filteredShares.length === 0 ? (
                <div className="p-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 text-center text-slate-400">
                  発行済みのリンクはありません
                </div>
              ) : (
                filteredShares.map((sh) => {
                  const url = buildLink(sh);
                  const iframeSnippet = `<iframe src="${url}" width="100%" height="${embedHeight || '520'}" style="border:0;border-radius:12px;" allowfullscreen loading="lazy"></iframe>`;
                  return (
                    <div
                      key={sh.id}
                      className={`p-3 rounded-xl border ${
                        sh.isActive
                          ? 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                          : 'border-slate-200/60 dark:border-slate-800 opacity-60'
                      } space-y-2`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 font-semibold text-[11px]">
                            {sh.mode === 'observer'
                              ? `Observer (${sh.observerMode === 'guided' ? '追従' : '自由'})`
                              : sh.mode === 'embed'
                              ? 'Embed'
                              : PERM_LABELS[sh.permission]}
                          </span>
                          {sh.hasPassword && (
                            <span className="inline-flex items-center gap-0.5 text-amber-600 text-[11px]">
                              <Lock className="w-3 h-3" /> PW保護
                            </span>
                          )}
                          {sh.expiresAt && (
                            <span className="text-slate-400 text-[11px]">
                              期限: {new Date(sh.expiresAt * 1000).toLocaleDateString()}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={async () => {
                              await api.updateShare(mapId, sh.id, { isActive: !sh.isActive });
                              await reloadData();
                            }}
                            className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            {sh.isActive ? '有効' : '停止中'}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await api.updateShare(mapId, sh.id, { regenerateToken: true });
                              await reloadData();
                            }}
                            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            title="リンク再発行（旧リンク即時失効）"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await api.deleteShare(mapId, sh.id);
                              await reloadData();
                            }}
                            className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            title="リンク削除"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          readOnly
                          value={sh.mode === 'embed' ? iframeSnippet : url}
                          className="flex-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-mono text-[11px] truncate"
                        />
                        <button
                          type="button"
                          onClick={() => copyText(sh.id, sh.mode === 'embed' ? iframeSnippet : url)}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          {copiedId === sh.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-400" /> コピー済み
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" /> コピー
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
