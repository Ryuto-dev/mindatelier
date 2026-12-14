import React, { useEffect, useState } from 'react';
import { CheckCircle2, AlertCircle, Sparkles, ArrowRight, Server } from 'lucide-react';
import { api } from '../api/client';
import type { EnvCheck, SiteInfo, UserProfile } from '../types/mindmap';

interface SetupWizardProps {
  onComplete: (result: {
    user: UserProfile;
    site: SiteInfo;
    welcomeMapId: string;
  }) => void;
}

export const SetupWizard: React.FC<SetupWizardProps> = ({ onComplete }) => {
  const [checks, setChecks] = useState<EnvCheck[]>([]);
  const [loadingChecks, setLoadingChecks] = useState(true);
  const [siteName, setSiteName] = useState('MindAtelier');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [allowRegistration, setAllowRegistration] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .getSetupStatus()
      .then((res) => {
        setChecks(res.checks);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : '環境チェックに失敗しました。');
      })
      .finally(() => setLoadingChecks(false));
  }, []);

  const hasMissingRequired = checks.some((c) => c.required && !c.ok);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await api.completeSetup({
        siteName: siteName.trim() || 'MindAtelier',
        name: name.trim(),
        email: email.trim(),
        password,
        allowRegistration,
      });
      onComplete({
        user: res.user,
        site: res.site,
        welcomeMapId: res.welcomeMapId,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'セットアップに失敗しました。');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 sm:p-8 bg-gradient-to-br from-slate-50 via-indigo-50/40 to-violet-50/40 dark:from-slate-950 dark:via-slate-900 dark:to-indigo-950/30">
      <div className="w-full max-w-4xl grid grid-cols-1 md:grid-cols-5 bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-200/80 dark:border-slate-800 overflow-hidden">
        {/* Left Info Panel */}
        <div className="md:col-span-2 bg-gradient-to-br from-indigo-600 to-violet-700 text-white p-7 sm:p-8 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 text-xs font-medium mb-6">
              <Sparkles className="w-3.5 h-3.5" />
              Zero-Config Setup
            </div>
            <h1 className="text-2xl font-bold tracking-tight mb-3">MindAtelier へようこそ</h1>
            <p className="text-indigo-100 text-sm leading-relaxed">
              Zipを解凍して設置するだけのセルフホスト型マインドマップ。外部DB不要（SQLite内蔵）で30秒で使い始められます。
            </p>
          </div>

          <div className="mt-8 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-200">
              <Server className="w-3.5 h-3.5" />
              サーバー環境チェック
            </div>
            {loadingChecks ? (
              <div className="text-xs text-indigo-100 animate-pulse">チェック中...</div>
            ) : (
              <ul className="space-y-2">
                {checks.map((c) => (
                  <li key={c.key} className="flex items-start gap-2 text-xs">
                    {c.ok ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle
                        className={`w-4 h-4 shrink-0 mt-0.5 ${
                          c.required ? 'text-rose-300' : 'text-amber-300'
                        }`}
                      />
                    )}
                    <span className={c.ok ? 'text-white/95' : 'text-rose-100'}>{c.label}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Right Form Panel */}
        <div className="md:col-span-3 p-7 sm:p-9">
          <h2 className="text-xl font-bold text-slate-900 dark:text-white mb-1">
            初期セットアップ
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
            管理者アカウントを作成して、最初のワークスペースを初期化します。
          </p>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-sm">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                サイト名
              </label>
              <input
                type="text"
                value={siteName}
                onChange={(e) => setSiteName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/60 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                placeholder="MindAtelier"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                管理者表示名 <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/60 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                placeholder="例: 山田 太郎"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                メールアドレス <span className="text-rose-500">*</span>
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/60 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                placeholder="admin@example.com"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                パスワード（8文字以上） <span className="text-rose-500">*</span>
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/60 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                placeholder="••••••••"
              />
            </div>

            <label className="flex items-center gap-2.5 pt-1 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={allowRegistration}
                onChange={(e) => setAllowRegistration(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span className="text-xs text-slate-600 dark:text-slate-300">
                新規ユーザーのセルフ登録を許可する（プライベート運用の場合はオフ推奨）
              </span>
            </label>

            <button
              type="submit"
              disabled={submitting || loadingChecks || hasMissingRequired}
              className="w-full mt-2 py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-semibold text-sm flex items-center justify-center gap-2 transition shadow-lg shadow-indigo-600/20 cursor-pointer"
            >
              {submitting ? '初期化しています...' : 'セットアップを完了して開始'}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
