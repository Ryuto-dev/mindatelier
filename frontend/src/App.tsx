import React, { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api } from './api/client';
import { AuthScreen } from './components/AuthScreen';
import { Dashboard } from './components/Dashboard';
import { Editor } from './components/Editor';
import { SetupWizard } from './components/SetupWizard';
import { useEditorStore } from './store/useEditorStore';
import type { SiteInfo, UserProfile } from './types/mindmap';

export const App: React.FC = () => {
  const [booting, setBooting] = useState(true);
  const [installed, setInstalled] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [site, setSite] = useState<SiteInfo>({ siteName: 'MindAtelier', allowRegistration: false });
  const [activeMapId, setActiveMapId] = useState<string | null>(() => {
    const m = window.location.hash.match(/^#\/map\/([a-zA-Z0-9-]+)$/);
    return m ? m[1] : null;
  });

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
    const onHashChange = () => {
      const m = window.location.hash.match(/^#\/map\/([a-zA-Z0-9-]+)$/);
      setActiveMapId(m ? m[1] : null);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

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
    window.location.hash = `#/map/${id}`;
    setActiveMapId(id);
  };

  const closeMap = () => {
    window.location.hash = '#/';
    setActiveMapId(null);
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

  if (activeMapId) {
    return (
      <Editor
        mapId={activeMapId}
        user={user}
        appTheme={appTheme}
        wheelMode={wheelMode}
        onSetAppTheme={handleSetAppTheme}
        onToggleWheelMode={handleToggleWheelMode}
        onOpenMap={openMap}
        onBackHome={closeMap}
      />
    );
  }

  return (
    <Dashboard
      user={user}
      site={site}
      appTheme={appTheme}
      onToggleAppTheme={() => handleSetAppTheme(appTheme === 'dark' ? 'light' : 'dark')}
      onOpenMap={openMap}
      onLogout={() => void handleLogout()}
    />
  );
};

export default App;
