import React from 'react';
import { X, Sun, Moon, Check } from 'lucide-react';
import { MINDMAP_THEMES } from '../engine/themes';
import { useEditorStore } from '../store/useEditorStore';
import type { CanvasGridType } from '../types/mindmap';

interface AppearanceModalProps {
  appTheme: 'light' | 'dark';
  onSetAppTheme: (theme: 'light' | 'dark') => void;
}

export const AppearanceModal: React.FC<AppearanceModalProps> = ({ appTheme, onSetAppTheme }) => {
  const open = useEditorStore((s) => s.appearanceOpen);
  const setOpen = useEditorStore((s) => s.setAppearanceOpen);
  const doc = useEditorStore((s) => s.doc);
  const setTheme = useEditorStore((s) => s.setTheme);
  const setCanvasGrid = useEditorStore((s) => s.setCanvasGrid);

  if (!open || !doc) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/40 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => setOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl p-6 space-y-6"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold">アピアランス設定</h3>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* App UI Theme */}
        <div>
          <div className="text-xs font-bold text-slate-500 mb-2">アプリ全体の外観</div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onSetAppTheme('light')}
              className={`py-2.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer ${
                appTheme === 'light'
                  ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-300'
                  : 'border-slate-200 dark:border-slate-700'
              }`}
            >
              <Sun className="w-4 h-4" />
              ライトモード
            </button>
            <button
              type="button"
              onClick={() => onSetAppTheme('dark')}
              className={`py-2.5 px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer ${
                appTheme === 'dark'
                  ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-300'
                  : 'border-slate-200 dark:border-slate-700'
              }`}
            >
              <Moon className="w-4 h-4" />
              ダークモード
            </button>
          </div>
        </div>

        {/* Map Theme Presets */}
        <div>
          <div className="text-xs font-bold text-slate-500 mb-2">マインドマップ テーマ</div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {MINDMAP_THEMES.map((t) => {
              const active = doc.meta.themeId === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTheme(t.id)}
                  className={`p-2.5 rounded-xl border text-left transition cursor-pointer relative ${
                    active
                      ? 'border-indigo-500 ring-2 ring-indigo-500/30'
                      : 'border-slate-200 dark:border-slate-700 hover:border-slate-400'
                  }`}
                  style={{ backgroundColor: t.canvasBg }}
                >
                  <div className="flex items-center gap-1 mb-2">
                    <span
                      className="w-4 h-4 rounded-full"
                      style={{ backgroundColor: t.rootBg }}
                    />
                    {t.branchPalette.slice(0, 3).map((c) => (
                      <span
                        key={c}
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                  <div
                    className="text-[11px] font-semibold truncate"
                    style={{ color: t.isDark ? '#f8fafc' : '#0f172a' }}
                  >
                    {t.name}
                  </div>
                  {active && (
                    <Check className="w-3.5 h-3.5 text-indigo-500 absolute top-2 right-2" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Canvas Grid */}
        <div>
          <div className="text-xs font-bold text-slate-500 mb-2">キャンバス背景グリッド</div>
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'dots', label: 'ドット' },
                { id: 'grid', label: '方眼' },
                { id: 'none', label: '無地' },
              ] as Array<{ id: CanvasGridType; label: string }>
            ).map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => setCanvasGrid(g.id)}
                className={`py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                  doc.meta.canvasGrid === g.id
                    ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-300'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
