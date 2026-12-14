import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  DatabaseBackup,
  Download,
  KeyRound,
  Loader2,
  ShieldCheck,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../api/client';
import type { AdminSettingsResponse, SiteInfo } from '../types/mindmap';

interface AdminModalProps {
  open: boolean;
  onClose: () => void;
  onSiteUpdated: (patch: Partial<SiteInfo>) => void;
}

type AdminTab = 'general' | 'ai' | 'backup';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const AdminModal: React.FC<AdminModalProps> = ({ open, onClose, onSiteUpdated }) => {
  const [tab, setTab] = useState<AdminTab>('general');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [data, setData] = useState<AdminSettingsResponse | null>(null);
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  // Editable form state
  const [siteName, setSiteName] = useState('MindAtelier');
  const [allowRegistration, setAllowRegistration] = useState(false);
  const [embedFrameAncestors, setEmbedFrameAncestors] = useState('*');
  const [maxUploadMb, setMaxUploadMb] = useState(10);
  const [sharedGeminiKey, setSharedGeminiKey] = useState('');
  const [sharedAiDailyLimit, setSharedAiDailyLimit] = useState(50);
  const [sharedAiModel, setSharedAiModel] = useState('gemini-2.5-flash');

  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setErrMsg('');
    try {
      const res = await api.getAdminSettings();
      setData(res);
      setSiteName(res.settings.siteName);
      setAllowRegistration(res.settings.allowRegistration);
      setEmbedFrameAncestors(res.settings.embedFrameAncestors);
      setMaxUploadMb(res.settings.maxUploadMb);
      setSharedAiDailyLimit(res.settings.sharedAiDailyLimit);
      setSharedAiModel(res.settings.sharedAiModel);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : '管理者設定の取得に失敗しました。');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      setMsg('');
      void load();
    }
  }, [open, load]);

  if (!open) return null;

  const handleSaveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMsg('');
    setErrMsg('');
    try {
      const res = await api.updateAdminSettings({
        siteName,
        allowRegistration,
        embedFrameAncestors,
        maxUploadMb,
      });
      setData(res);
      onSiteUpdated({
        siteName: res.settings.siteName,
        allowRegistration: res.settings.allowRegistration,
        sharedAiEnabled: res.settings.sharedAiConfigured,
        sharedAiModel: res.settings.sharedAiModel,
      });
      setMsg('設定を保存しました。');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : '保存に失敗しました。');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAi = async (clearKey = false) => {
    setSaving(true);
    setMsg('');
    setErrMsg('');
    try {
      const payload: Parameters<typeof api.updateAdminSettings>[0] = {
        sharedAiDailyLimit,
        sharedAiModel,
      };
      if (clearKey) {
        payload.sharedGeminiApiKey = '';
      } else if (sharedGeminiKey.trim() !== '') {
        payload.sharedGeminiApiKey = sharedGeminiKey.trim();
      }
      const res = await api.updateAdminSettings(payload);
      setData(res);
      setSharedGeminiKey('');
      onSiteUpdated({
        sharedAiEnabled: res.settings.sharedAiConfigured,
        sharedAiModel: res.settings.sharedAiModel,
      });
      setMsg(clearKey ? '共有APIキーを削除しました。' : '共有AI設定を暗号化保存しました。');
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : '保存に失敗しました。');
    } finally {
      setSaving(false);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!window.confirm('バックアップZipからデータベースと添付ファイルを復元します。現在のデータは上書きされます。よろしいですか？')) {
      return;
    }
    setSaving(true);
    setErrMsg('');
    try {
      const res = await api.restoreAdminBackup(file);
      setMsg(`復元が完了しました（添付 ${res.restoredFiles} 件）。再読み込みします...`);
      window.setTimeout(() => window.location.reload(), 1200);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : '復元に失敗しました。');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden flex flex-col max-h-[88vh] text-xs"
      >
        {/* Header & Tabs */}
        <div className="px-6 pt-5 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-indigo-500" />
              <div>
                <h2 className="text-base font-bold">管理者設定 ＆ バックアップ</h2>
                <p className="text-[11px] text-slate-400">サイト設定・セキュリティ・共有AI・Zipバックアップ</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1.5 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl font-semibold">
            {(
              [
                { id: 'general', label: '一般・セキュリティ', icon: <ShieldCheck className="w-3.5 h-3.5" /> },
                { id: 'ai', label: 'チーム共有 AI', icon: <KeyRound className="w-3.5 h-3.5" /> },
                { id: 'backup', label: 'バックアップ / 復元', icon: <DatabaseBackup className="w-3.5 h-3.5" /> },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setMsg('');
                  setErrMsg('');
                }}
                className={`py-2 px-2 rounded-lg flex items-center justify-center gap-1.5 cursor-pointer ${
                  tab === t.id
                    ? 'bg-white dark:bg-slate-900 text-indigo-600 dark:text-indigo-400 shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {msg && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 font-semibold">
              {msg}
            </div>
          )}
          {errMsg && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-300 font-semibold">
              {errMsg}
            </div>
          )}

          {loading ? (
            <div className="py-12 flex items-center justify-center text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin mr-2" /> 読み込み中...
            </div>
          ) : (
            <>
              {tab === 'general' && data && (
                <form onSubmit={handleSaveGeneral} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-500 mb-1">サイト名</label>
                      <input
                        type="text"
                        value={siteName}
                        onChange={(e) => setSiteName(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-500 mb-1">
                        添付ファイル上限 (MB)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={maxUploadMb}
                        onChange={(e) => setMaxUploadMb(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-500 mb-1">
                      Embed iframe 許可オリジン (CSP frame-ancestors)
                    </label>
                    <input
                      type="text"
                      value={embedFrameAncestors}
                      onChange={(e) => setEmbedFrameAncestors(e.target.value)}
                      placeholder="* または https://example.com https://wiki.local"
                      className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono"
                    />
                  </div>

                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allowRegistration}
                      onChange={(e) => setAllowRegistration(e.target.checked)}
                    />
                    ログイン画面での新規ユーザー自己登録を許可する
                  </label>

                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-1.5">
                    <div className="font-bold text-slate-600 dark:text-slate-300 mb-1">サーバー環境セルフチェック</div>
                    {data.checks.map((chk) => (
                      <div key={chk.key} className="flex items-center justify-between">
                        <span>{chk.label}</span>
                        {chk.ok ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                        ) : (
                          <XCircle className="w-4 h-4 text-amber-500" />
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer"
                    >
                      {saving ? '保存中...' : '設定を保存'}
                    </button>
                  </div>
                </form>
              )}

              {tab === 'ai' && data && (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-800 space-y-1">
                    <div className="font-bold">AES-256-GCM サーバー暗号化共有キー</div>
                    <p className="text-slate-500">
                      ここに設定された Gemini API キーは `data/config.php` の鍵で AES-256-GCM 暗号化保存され、登録ユーザーへ日次回数制限付きで提供されます。
                    </p>
                    <div className="text-[11px] font-bold">
                      現在の状態:{' '}
                      {data.settings.sharedAiConfigured ? (
                        <span className="text-emerald-600">設定済み（暗号化保存中）</span>
                      ) : (
                        <span className="text-slate-400">未設定</span>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-500 mb-1">
                      共有 Gemini API キー（新規設定・上書き）
                    </label>
                    <input
                      type="password"
                      value={sharedGeminiKey}
                      onChange={(e) => setSharedGeminiKey(e.target.value)}
                      placeholder={data.settings.sharedAiConfigured ? '変更する場合のみ入力' : 'AIza...'}
                      className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-500 mb-1">デフォルトモデル</label>
                      <input
                        type="text"
                        value={sharedAiModel}
                        onChange={(e) => setSharedAiModel(e.target.value)}
                        className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-500 mb-1">1人あたり日次上限</label>
                      <input
                        type="number"
                        min={1}
                        max={10000}
                        value={sharedAiDailyLimit}
                        onChange={(e) => setSharedAiDailyLimit(Number(e.target.value))}
                        className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    {data.settings.sharedAiConfigured ? (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleSaveAi(true)}
                        className="px-3 py-2 rounded-xl text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-semibold cursor-pointer"
                      >
                        共有キーを削除
                      </button>
                    ) : (
                      <span />
                    )}
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSaveAi(false)}
                      className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold cursor-pointer"
                    >
                      {saving ? '保存中...' : '暗号化して保存'}
                    </button>
                  </div>
                </div>
              )}

              {tab === 'backup' && data && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                      <div className="text-[10px] text-slate-400">ユーザー / マップ</div>
                      <div className="text-base font-bold mt-0.5">
                        {data.stats.users} / {data.stats.maps}
                      </div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                      <div className="text-[10px] text-slate-400">履歴スナップショット</div>
                      <div className="text-base font-bold mt-0.5">{data.stats.snapshots}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                      <div className="text-[10px] text-slate-400">SQLite DB サイズ</div>
                      <div className="text-base font-bold mt-0.5">{formatBytes(data.stats.dbBytes)}</div>
                    </div>
                    <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                      <div className="text-[10px] text-slate-400">添付ファイル容量</div>
                      <div className="text-base font-bold mt-0.5">{formatBytes(data.stats.uploadsBytes)}</div>
                    </div>
                  </div>

                  <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-4">
                    <div>
                      <div className="font-bold">ワンクリック・丸ごと Zip バックアップ</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        SQLite データベース整合性スナップショットと全添付ファイルを1つの Zip にまとめます。
                      </div>
                    </div>
                    <a
                      href={api.adminBackupUrl()}
                      download
                      className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold flex items-center gap-1.5 shrink-0"
                    >
                      <Download className="w-4 h-4" /> Zip を保存
                    </a>
                  </div>

                  <div className="p-4 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/40 dark:bg-amber-950/20 flex items-center justify-between gap-4">
                    <div>
                      <div className="font-bold text-amber-800 dark:text-amber-300">バックアップ Zip からリストア</div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        MindAtelier が出力したバックアップ Zip をアップロードしてサーバー状態を復元します。
                      </div>
                    </div>
                    <input
                      ref={restoreInputRef}
                      type="file"
                      accept=".zip,application/zip"
                      onChange={handleRestoreFile}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={saving || !data.zipSupported}
                      onClick={() => restoreInputRef.current?.click()}
                      className="px-4 py-2.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 hover:bg-amber-50 font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer"
                    >
                      <Upload className="w-4 h-4" /> リストア実行
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};
