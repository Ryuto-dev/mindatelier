import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api, appBasePath, getDefaultDemoMapId, isDemoMode } from './api/client';
import { AuthScreen } from './components/AuthScreen';
import { Dashboard } from './components/Dashboard';
import { Editor } from './components/Editor';
import { EmbedView } from './components/EmbedView';
import { MonitorView } from './components/MonitorView';
import { ObserverView } from './components/ObserverView';
import { SetupWizard } from './components/SetupWizard';
import { SharedMapView } from './components/SharedMapView';
import { useEditorStore } from './store/useEditorStore';
import type { SiteInfo, UserProfile } from './types/mindmap';

type AppRoute =
  | { kind: 'home' }
  | { kind: 'map'; mapId: string; pairCode?: string }
  | { kind: 'monitor' }
  | { kind: 'observe'; token: string }
  | { kind: 'embed'; token: string }
  | { kind: 'share'; token: string }
  | { kind: 'pair'; code: string };

function parseRoute(): AppRoute {
  const base = appBasePath();
  let path = window.location.pathname || '/';
  if (base && path.startsWith(base)) {
    path = path.slice(base.length) || '/';
  }

  if (path === '/monitor' || path === '/monitor/') {
    return { kind: 'monitor' };
  }
  const obsMatch = path.match(/^\/observe\/([a-fA-F0-9]+)\/?$/);
  if (obsMatch) {
    return { kind: 'observe', token: obsMatch[1] };
  }
  const embedMatch = path.match(/^\/embed\/([a-fA-F0-9]+)\/?$/);
  if (embedMatch) {
    return { kind: 'embed', token: embedMatch[1] };
  }
  const shareMatch = path.match(/^\/share\/([a-fA-F0-9]+)\/?$/);
  if (shareMatch) {
    return { kind: 'share', token: shareMatch[1] };
  }
  const pairMatch = path.match(/^\/pair\/([0-9-]+)\/?$/);
  if (pairMatch) {
    return { kind: 'pair', code: pairMatch[1] };
  }

  const hashMatch = window.location.hash.match(/^#\/map\/([a-zA-Z0-9-]+)$/);
  if (hashMatch) {
    return { kind: 'map', mapId: hashMatch[1] };
  }
  const pathMapMatch = path.match(/^\/map\/([a-zA-Z0-9-]+)\/?$/);
  if (pathMapMatch) {
    return { kind: 'map', mapId: pathMapMatch[1] };
  }

  if (
    isDemoMode() &&
    (window.location.hash === '' || window.location.hash === '#') &&
    (path === '/' || path === '')
  ) {
    const defaultId = getDefaultDemoMapId();
    if (defaultId) {
      return { kind: 'map', mapId: defaultId };
    }
    return { kind: 'home' };
  }

  return { kind: 'home' };
}

export const App: React.FC = () => {
  const [booting, setBooting] = useState(true);
  const [installed, setInstalled] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [site, setSite] = useState<SiteInfo>({ siteName: 'MindAtelier', allowRegistration: false });
  const [route, setRoute] = useState<AppRoute>(() => parseRoute());
  const [pendingPairCode, setPendingPairCode] = useState<string>('');

  const [appTheme, setAppTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem('mindatelier_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  const [wheelMode, setWheelMode] = useState<'trackpad' | 'mouse'>(() => {
    const saved = localStorage.getItem('mindatelier_wheel');
    return saved === 'mouse' ? 'mouse' : 'trackpad';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', appTheme === 'dark');
    localStorage.setItem('mindatelier_theme', appTheme);
  }, [appTheme]);

  useEffect(() => {
    localStorage.setItem('mindatelier_wheel', wheelMode);
  }, [wheelMode]);

  useEffect(() => {
    const onRouteChange = () => setRoute(parseRoute());
    window.addEventListener('hashchange', onRouteChange);
    window.addEventListener('popstate', onRouteChange);
    return () => {
      window.removeEventListener('hashchange', onRouteChange);
      window.removeEventListener('popstate', onRouteChange);
    };
  }, []);

  useEffect(() => {
    if (route.kind === 'pair') {
      setPendingPairCode(route.code);
    }
  }, [route]);

  useEffect(() => {
    api
      .getMe()
      .then((res) => {
        setInstalled(res.installed);
        setUser(res.user);
        setSite(res.site);
        if (res.user?.preferences?.appTheme === 'dark' || res.user?.preferences?.appTheme === 'light') {
          setAppTheme(res.user.preferences.appTheme);
        }
        if (res.user?.preferences?.wheelMode === 'trackpad' || res.user?.preferences?.wheelMode === 'mouse') {
          setWheelMode(res.user.preferences.wheelMode);
        }
      })
      .finally(() => setBooting(false));
  }, []);

  const openMap = (id: string) => {
    const base = appBasePath();
    if (window.location.pathname !== `${base}/` && window.location.pathname !== `${base}`) {
      window.history.pushState({}, '', `${base}/#/map/${id}`);
    } else {
      window.location.hash = `#/map/${id}`;
    }
    setRoute({ kind: 'map', mapId: id, pairCode: pendingPairCode || undefined });
    setPendingPairCode('');
  };

  const closeMap = () => {
    const base = appBasePath();
    window.history.pushState({}, '', `${base}/#/`);
    setRoute({ kind: 'home' });
  };

  const handleSetAppTheme = (theme: 'light' | 'dark') => {
    setAppTheme(theme);
    if (user) {
      void api.updatePreferences({ appTheme: theme });
    }
  };

  const handleToggleWheelMode = () => {
    const next = wheelMode === 'trackpad' ? 'mouse' : 'trackpad';
    setWheelMode(next);
    if (user) {
      void api.updatePreferences({ wheelMode: next });
    }
  };

  const handleLogout = async () => {
    await api.logout();
    setUser(null);
    closeMap();
  };

  // Public routes that never require user login
  if (route.kind === 'monitor') {
    return <MonitorView />;
  }
  if (route.kind === 'observe') {
    return <ObserverView token={route.token} />;
  }
  if (route.kind === 'embed') {
    return <EmbedView token={route.token} />;
  }
  if (route.kind === 'share') {
    return (
      <SharedMapView
        token={route.token}
        currentUser={user}
        site={site}
        appTheme={appTheme}
        wheelMode={wheelMode}
        onSetAppTheme={handleSetAppTheme}
        onToggleWheelMode={handleToggleWheelMode}
        onBackHome={closeMap}
      />
    );
  }

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-500">
        <Loader2 className="w-6 h-6 animate-spin mr-2" />
        MindAtelier を起動しています...
      </div>
    );
  }

  if (!installed) {
    return (
      <SetupWizard
        onComplete={(res) => {
          setInstalled(true);
          setUser(res.user);
          setSite(res.site);
          openMap(res.welcomeMapId);
          useEditorStore.getState().startTutorial();
        }}
      />
    );
  }

  if (!user) {
    return (
      <AuthScreen
        site={site}
        onAuthenticated={(u, s) => {
          setUser(u);
          setSite(s);
        }}
      />
    );
  }

  if (route.kind === 'map') {
    return (
      <Editor
        mapId={route.mapId}
        user={user}
        site={site}
        appTheme={appTheme}
        wheelMode={wheelMode}
        onSetAppTheme={handleSetAppTheme}
        onToggleWheelMode={handleToggleWheelMode}
        onOpenMap={openMap}
        onBackHome={closeMap}
        initialMonitorCode={route.pairCode || undefined}
      />
    );
  }

  return (
    <div className="relative">
      {pendingPairCode && (
        <div className="bg-indigo-600 text-white text-xs font-semibold px-4 py-2 text-center">
          モニター接続コード <span className="font-mono font-bold">{pendingPairCode}</span> が指定されています。投影するプロジェクトを開いてください。
        </div>
      )}
      <Dashboard
        user={user}
        site={site}
        appTheme={appTheme}
        onToggleAppTheme={() => handleSetAppTheme(appTheme === 'dark' ? 'light' : 'dark')}
        onOpenMap={openMap}
        onSiteUpdated={(patch) => setSite((s) => ({ ...s, ...patch }))}
        onLogout={() => void handleLogout()}
      />
    </div>
  );
};

export default App;
