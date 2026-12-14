import React, { useMemo, useState } from 'react';
import { Printer, X, Map as MapIcon, FileText } from 'lucide-react';
import { exportToSvgString } from '../engine/exporters';
import { buildSafeHierarchy } from '../engine/layout';
import { useEditorStore } from '../store/useEditorStore';

export const PrintModal: React.FC = () => {
  const open = useEditorStore((s) => s.printOpen);
  const setOpen = useEditorStore((s) => s.setPrintOpen);
  const doc = useEditorStore((s) => s.doc);

  const [mode, setMode] = useState<'map' | 'outline'>('map');
  const [orientation, setOrientation] = useState<'landscape' | 'portrait'>('landscape');

  const svgMarkup = useMemo(() => {
    if (!open || !doc || mode !== 'map') return '';
    return exportToSvgString(doc, { transparent: true });
  }, [open, doc, mode]);

  const outlineItems = useMemo(() => {
    if (!open || !doc || mode !== 'outline') return [];
    const { rootId, floatingRoots, childrenMap } = buildSafeHierarchy(doc);
    const items: Array<{ id: string; depth: number; text: string; note?: string; checked?: boolean }> = [];
    const walk = (id: string, depth: number) => {
      const n = doc.nodes[id];
      if (!n) return;
      items.push({
        id,
        depth,
        text: n.text,
        note: n.noteMarkdown,
        checked: n.task?.checked,
      });
      (childrenMap.get(id) ?? []).forEach((k) => walk(k.id, depth + 1));
    };
    if (rootId) walk(rootId, 0);
    floatingRoots.forEach((f) => walk(f.id, 1));
    return items;
  }, [open, doc, mode]);

  if (!open || !doc) return null;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={() => setOpen(false)}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[90vh] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 shrink-0">
            <Printer className="w-5 h-5 text-blue-600 shrink-0" />
            <h3 className="text-base font-bold whitespace-nowrap">印刷 / PDF プレビュー</h3>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex p-0.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs">
              <button
                type="button"
                onClick={() => setMode('map')}
                className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  mode === 'map'
                    ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-300 shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                <MapIcon className="w-3.5 h-3.5 shrink-0" /> マップ自動フィット
              </button>
              <button
                type="button"
                onClick={() => setMode('outline')}
                className={`px-3 py-1.5 rounded-lg font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer ${
                  mode === 'outline'
                    ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-300 shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                <FileText className="w-3.5 h-3.5 shrink-0" /> アウトライン議事録
              </button>
            </div>

            {mode === 'map' && (
              <select
                value={orientation}
                onChange={(e) => setOrientation(e.target.value as 'landscape' | 'portrait')}
                className="px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs font-semibold cursor-pointer"
              >
                <option value="landscape">横向き (A4/A3)</option>
                <option value="portrait">縦向き (A4/A3)</option>
              </select>
            )}

            <button
              type="button"
              onClick={handlePrint}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" /> 印刷 / PDF保存
            </button>

            <button
              type="button"
              onClick={() => setOpen(false)}
              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Paper Area */}
        <div className="flex-1 overflow-auto bg-slate-100 dark:bg-slate-950 p-6 flex justify-center">
          <div
            id="mindatelier-print-root"
            style={{
              width: orientation === 'landscape' ? '100%' : '680px',
              minHeight: orientation === 'landscape' ? '520px' : '820px',
            }}
            className="bg-white text-slate-900 rounded-xl shadow-lg p-8"
          >
            {mode === 'map' ? (
              <div className="w-full h-full flex flex-col">
                <div className="text-xs text-slate-400 mb-3 flex justify-between border-b border-slate-100 pb-2">
                  <span className="font-bold text-slate-700">{doc.meta.title}</span>
                  <span>MindAtelier</span>
                </div>
                <div
                  className="flex-1 flex items-center justify-center [&>svg]:w-full [&>svg]:h-auto [&>svg]:max-h-[65vh]"
                  dangerouslySetInnerHTML={{ __html: svgMarkup }}
                />
              </div>
            ) : (
              <div className="space-y-2">
                {outlineItems.map((it) => (
                  <div key={it.id} style={{ paddingLeft: `${it.depth * 20}px` }}>
                    <div
                      className={
                        it.depth === 0
                          ? 'text-xl font-bold pb-2 border-b border-slate-200 mb-3'
                          : it.depth === 1
                          ? 'text-sm font-bold text-slate-800 mt-2'
                          : 'text-xs text-slate-700'
                      }
                    >
                      {it.checked !== undefined ? (it.checked ? '☑ ' : '☐ ') : it.depth > 0 ? '• ' : ''}
                      {it.text}
                    </div>
                    {it.note?.trim() && (
                      <div className="ml-4 mt-0.5 pl-2.5 border-l-2 border-slate-200 text-[11px] text-slate-500 whitespace-pre-wrap">
                        {it.note}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
