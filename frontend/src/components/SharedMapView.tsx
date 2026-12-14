import React, { useCallback, useEffect, useState } from 'react';
import { Loader2, Lock } from 'lucide-react';
import { ApiError, api } from '../api/client';
import type { PublicMapResponse, SiteInfo, UserProfile } from '../types/mindmap';
import { Editor } from './Editor';
import { ObserverView } from './ObserverView';

interface SharedMapViewProps {
  token: string;
  currentUser: UserProfile | null;
  site: SiteInfo;
  appTheme: 'light' | 'dark';
  wheelMode: 'trackpad' | 'mouse';
  onSetAppTheme: (theme: 'light' | 'dark') => void;
  onToggleWheelMode: () => void;
  onBackHome: () => void;
}

export const SharedMapView: React.FC<SharedMapViewProps> = ({
  token,
  currentUser,
  site,
  appTheme,
  wheelMode,
  onSetAppTheme,
  onToggleWheelMode,
  onBackHome,
}) => {
  const [loading, setLoading] = useState(true);
  const [passwordRequired, setPasswordRequired] = useState(false);
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [payload, setPayload] = useState<PublicMapResponse | null>(null);
  const [guestName, setGuestName] = useState(
    () => localStorage.getItem('mindatelier_guest_name') || ''
  );
  const [guestPromptOpen, setGuestPromptOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState('');

  const loadShare = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const res = await api.getPublicMap(token);
      setPayload(res);
      setPasswordRequired(false);
      if (
        !currentUser &&
        (res.share.permission === 'editor' || res.share.permission === 'commenter') &&
        !localStorage.getItem('mindatelier_guest_name')
      ) {
        setGuestPromptOpen(true);
      }
    } catch (err) {
      if (err instanceof ApiError && err.passwordRequired) {
        setPasswordRequired(true);
      } else {
        setErrorMsg(err instanceof Error ? err.message : '共有マップを開けませんでした。');
      }
    } finally {
      setLoading(false);
    }
  }, [token, currentUser]);

  useEffect(() => {
    void loadShare();
  }, [loadShare]);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    try {
      const res = await api.unlockPublicMap(token, password);
      setPasswordRequired(false);
      setPayload(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'パスワードが正しくありません。');
    }
  };

  if (loading) {
    return (
      <div className="h-screen flex items-center justify-center bg-white dark:bg-slate-950 text-slate-500 text-sm">
        <Loader2 className="w-5 h-5 animate-spin mr-2" />
        共有マップを読み込んでいます...
      </div>
    );
  }

  if (passwordRequired) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 p-4">
        <form
          onSubmit={handleUnlock}
          className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-6 shadow-xl space-y-4 text-xs"
        >
          <div className="flex items-center gap-2 font-bold text-sm">
            <Lock className="w-4 h-4 text-blue-500" /> パスワード保護されたマップ
          </div>
          {errorMsg && <div className="text-rose-500">{errorMsg}</div>}
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="共有パスワードを入力"
            className="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800"
            required
          />
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-blue-600 text-white font-semibold cursor-pointer"
          >
            開く
          </button>
        </form>
      </div>
    );
  }

  if (errorMsg || !payload) {
    return (
      <div className="h-screen flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-950 p-6 gap-4 text-sm">
        <p className="text-rose-500">{errorMsg || 'リンクが無効です。'}</p>
        <button
          type="button"
          onClick={onBackHome}
          className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-semibold cursor-pointer"
        >
          トップへ戻る
        </button>
      </div>
    );
  }

  if (payload.share.permission === 'observer' || payload.share.mode === 'observer') {
    return <ObserverView token={token} />;
  }

  const effectiveUser: UserProfile = currentUser ?? {
    id: 'guest',
    email: '',
    name: guestName || 'ゲスト参加者',
    role: 'member',
    avatarColor: '#0284c7',
    preferences: {},
    createdAt: Date.now(),
  };

  return (
    <>
      <Editor
        mapId={payload.map.id}
        user={effectiveUser}
        site={site}
        appTheme={appTheme}
        wheelMode={wheelMode}
        onSetAppTheme={onSetAppTheme}
        onToggleWheelMode={onToggleWheelMode}
        onOpenMap={() => {}}
        onBackHome={onBackHome}
        shareContext={{
          token,
          permission: payload.share.permission,
          allowCopy: payload.share.allowCopy,
          initialPayload: payload,
        }}
      />

      {guestPromptOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/45 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = nameDraft.trim() || 'ゲスト参加者';
              localStorage.setItem('mindatelier_guest_name', clean);
              setGuestName(clean);
              setGuestPromptOpen(false);
            }}
            className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-6 shadow-2xl space-y-4 text-xs"
          >
            <h3 className="text-base font-bold">参加者の表示名</h3>
            <p className="text-slate-500">
              ライブカーソルやコメントで他のメンバーに表示される名前を入力してください。
            </p>
            <input
              type="text"
              value={nameDraft}
              onChange={(e) => setNameDraft(e.target.value)}
              placeholder="例: 佐藤 / Guest"
              className="w-full px-3 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800"
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setGuestPromptOpen(false)}
                className="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer"
              >
                スキップ
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-blue-600 text-white font-semibold cursor-pointer"
              >
                参加する
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};
