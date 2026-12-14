import React, { useEffect, useRef } from 'react';
import { CheckCircle2, Sparkles, X, ArrowRight } from 'lucide-react';
import { api } from '../api/client';
import { useEditorStore } from '../store/useEditorStore';

interface TutorialStepDef {
  title: string;
  description: string;
  hint: string;
}

const STEPS: TutorialStepDef[] = [
  {
    title: '1. トピックを選択してみよう',
    description: 'キャンバス上の任意のトピックをクリックして選択します。周囲に青い枠と操作アイコンが表示されます。',
    hint: '任意のノードをクリック',
  },
  {
    title: '2. 子トピックを追加しよう',
    description: 'ノードを選択した状態で Tab キーを押すか、右横の青い「+」ボタンをクリックすると枝が伸びます。',
    hint: 'Tab キー または 横の + ボタン',
  },
  {
    title: '3. 兄弟トピックを追加しよう',
    description: 'Enter キー（または下側の青い「+」ボタン）を押すと、同じ階層に新しいトピックが増えます。',
    hint: 'Enter キー または 下の + ボタン',
  },
  {
    title: '4. 枝を折りたたもう',
    description: '親トピック横の中空リング「○」をクリック（または Space キー）で、配下をスッキリ折りたたみます。',
    hint: '○ リングをクリック または Space',
  },
  {
    title: '5. コマンドパレットを開こう',
    description: 'Ctrl / ⌘ + K を押すか左上の「⌘」を押すと、テーマ変更やノード検索をキーボードだけで即実行できます。',
    hint: 'Ctrl/⌘ + K または 左上の ⌘ ボタン',
  },
];

export const TutorialOverlay: React.FC<{ onCompleted?: () => void }> = ({ onCompleted }) => {
  const open = useEditorStore((s) => s.tutorialOpen);
  const step = useEditorStore((s) => s.tutorialStep);
  const doc = useEditorStore((s) => s.doc);
  const selectedNodeId = useEditorStore((s) => s.selectedNodeId);
  const commandPaletteOpen = useEditorStore((s) => s.commandPaletteOpen);
  const setStep = useEditorStore((s) => s.setTutorialStep);
  const closeTutorial = useEditorStore((s) => s.closeTutorial);

  const initialNodeCountRef = useRef<number>(0);

  useEffect(() => {
    if (open && doc) {
      initialNodeCountRef.current = Object.keys(doc.nodes).length;
    }
  }, [open]);

  // Auto-advance based on live editor actions
  useEffect(() => {
    if (!open || !doc) return;
    const nodeList = Object.values(doc.nodes);
    if (step === 0 && selectedNodeId && selectedNodeId !== 'node-root') {
      setStep(1);
    } else if (step === 1 && nodeList.length > initialNodeCountRef.current) {
      initialNodeCountRef.current = nodeList.length;
      setStep(2);
    } else if (step === 2 && nodeList.length > initialNodeCountRef.current) {
      initialNodeCountRef.current = nodeList.length;
      setStep(3);
    } else if (step === 3 && nodeList.some((n) => n.collapsed)) {
      setStep(4);
    } else if (step === 4 && commandPaletteOpen) {
      finish();
    }
  }, [open, step, doc, selectedNodeId, commandPaletteOpen]);

  const finish = () => {
    closeTutorial();
    localStorage.setItem('mindatelier_tutorial_done', '1');
    void api.updatePreferences({ tutorialCompleted: true });
    onCompleted?.();
  };

  if (!open) return null;

  const current = STEPS[Math.min(step, STEPS.length - 1)];
  const progress = Math.round(((step + 1) / STEPS.length) * 100);

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="fixed bottom-16 sm:bottom-4 left-4 z-40 w-80 ma-pill rounded-2xl p-4 shadow-2xl text-slate-800 dark:text-slate-100"
    >
      <div className="flex items-center justify-between mb-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
          <Sparkles className="w-3.5 h-3.5" />
          クイックチュートリアル ({step + 1}/{STEPS.length})
        </span>
        <button
          type="button"
          onClick={finish}
          className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          title="チュートリアルを閉じる"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden mb-3">
        <div
          className="h-full bg-gradient-to-r from-indigo-500 to-blue-500 transition-all duration-300"
          style={{ width: `${progress}%` }}
        />
      </div>

      <h4 className="text-sm font-bold mb-1">{current.title}</h4>
      <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed mb-3">
        {current.description}
      </p>

      <div className="flex items-center justify-between pt-1">
        <span className="px-2 py-1 rounded-lg bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300 text-[11px] font-semibold">
          {current.hint}
        </span>

        <div className="flex items-center gap-1.5">
          {step < STEPS.length - 1 ? (
            <button
              type="button"
              onClick={() => setStep(step + 1)}
              className="px-2.5 py-1 rounded-lg text-[11px] font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1 cursor-pointer"
            >
              次へ <ArrowRight className="w-3 h-3" />
            </button>
          ) : (
            <button
              type="button"
              onClick={finish}
              className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
            >
              <CheckCircle2 className="w-3.5 h-3.5" /> 完了
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
