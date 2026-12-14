import React, { useEffect, useState } from 'react';
import {
  Check,
  FileText,
  FolderKanban,
  KeyRound,
  Lightbulb,
  Loader2,
  Presentation,
  Settings,
  Sparkles,
  Wand2,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import {
  aiBrainstormIdeas,
  aiClusterChildren,
  aiGeneratePresentation,
  aiSummarizeBranch,
  aiTextToMindMap,
  isAiReady,
  loadAiConfig,
  saveAiConfig,
  type AiTreeNode,
} from '../engine/geminiAi';
import { useEditorStore } from '../store/useEditorStore';
import type { AiConfig, AiStatusInfo, PresentationSlide, SiteInfo } from '../types/mindmap';

interface AiDrawerProps {
  site: SiteInfo;
}

type AiTab = 'brainstorm' | 'text2map' | 'summarize' | 'cluster' | 'presentation';

export const AiDrawer: React.FC<AiDrawerProps> = ({ site }) => {
  const open = useEditorStore((s) => s.aiDrawerOpen);
  const setOpen = useEditorStore((s) => s.setAiDrawerOpen);
  const doc = useEditorStore((s) => s.doc);
  const selectedNodeId = useEditorStore((s) => s.selectedNodeId);
  const applyAiBrainstorm = useEditorStore((s) => s.applyAiBrainstorm);
  const applyAiMindMapTree = useEditorStore((s) => s.applyAiMindMapTree);
  const updateNodeNote = useEditorStore((s) => s.updateNodeNote);
  const applyAiCluster = useEditorStore((s) => s.applyAiCluster);
  const setSlides = useEditorStore((s) => s.setSlides);
  const setPresentationOpen = useEditorStore((s) => s.setPresentationOpen);

  const [config, setConfig] = useState<AiConfig>(() => loadAiConfig(Boolean(site.sharedAiEnabled)));
  const [settingsView, setSettingsView] = useState(false);
  const [serverStatus, setServerStatus] = useState<AiStatusInfo | null>(null);
  const [tab, setTab] = useState<AiTab>('brainstorm');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Outputs
  const [ideas, setIdeas] = useState<string[]>([]);
  const [selectedIdeas, setSelectedIdeas] = useState<Record<number, boolean>>({});
  const [sourceText, setSourceText] = useState('');
  const [treeResult, setTreeResult] = useState<AiTreeNode[] | null>(null);
  const [summaryText, setSummaryText] = useState('');
  const [clusters, setClusters] = useState<Array<{ title: string; childIds: string[]; color: string }>>([]);
  const [slideProposal, setSlideProposal] = useState<PresentationSlide[]>([]);

  useEffect(() => {
    if (open) {
      void api.getAiStatus().then(setServerStatus).catch(() => {});
    }
  }, [open]);

  if (!open || !doc) return null;

  const targetNodeId = selectedNodeId && doc.nodes[selectedNodeId] ? selectedNodeId : 'node-root';
  const targetNode = doc.nodes[targetNodeId] ?? Object.values(doc.nodes)[0];
  const configured = isAiReady(config, serverStatus?.sharedAiEnabled ?? site.sharedAiEnabled);

  const updateCfg = (patch: Partial<AiConfig>) => {
    const next = { ...config, ...patch };
    setConfig(next);
    saveAiConfig(next);
  };

  const runBrainstorm = async () => {
    setBusy(true);
    setErrorMsg('');
    try {
      const list = await aiBrainstormIdeas(doc, targetNode.id, config);
      setIdeas(list);
      const sel: Record<number, boolean> = {};
      list.forEach((_, idx) => {
        sel[idx] = true;
      });
      setSelectedIdeas(sel);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'アイデア生成に失敗しました。');
    } finally {
      setBusy(false);
    }
  };

  const runTextToMap = async () => {
    if (!sourceText.trim()) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const tree = await aiTextToMindMap(sourceText, targetNode.text, config);
      setTreeResult(tree);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '構造化生成に失敗しました。');
    } finally {
      setBusy(false);
    }
  };

  const runSummarize = async () => {
    setBusy(true);
    setErrorMsg('');
    try {
      const md = await aiSummarizeBranch(doc, targetNode.id, config);
      setSummaryText(md);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '要約に失敗しました。');
    } finally {
      setBusy(false);
    }
  };

  const runCluster = async () => {
    setBusy(true);
    setErrorMsg('');
    try {
      const list = await aiClusterChildren(doc, targetNode.id, config);
      setClusters(list);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'クラスタリングに失敗しました。');
    } finally {
      setBusy(false);
    }
  };

  const runPresentationGen = async () => {
    setBusy(true);
    setErrorMsg('');
    try {
      const slides = await aiGeneratePresentation(doc, config);
      setSlideProposal(slides);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'スライド構成の生成に失敗しました。');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="fixed top-16 right-3.5 bottom-16 w-96 max-w-[calc(100vw-28px)] z-30 ma-pill rounded-2xl border border-slate-200/80 dark:border-slate-700/80 shadow-2xl flex flex-col overflow-hidden text-xs"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2 font-bold">
          <Sparkles className="w-4 h-4 text-violet-500" />
          <span>Gemini AI アシスタント</span>
          <span
            className={`px-1.5 py-0.5 rounded-full text-[10px] font-semibold ${
              configured
                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                : 'bg-amber-500/15 text-amber-600 dark:text-amber-300'
            }`}
          >
            {config.mode === 'server' ? '共有キー' : configured ? 'ローカル鍵' : '未設定'}
          </span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSettingsView((v) => !v)}
            className={`p-1.5 rounded-lg cursor-pointer ${
              settingsView
                ? 'bg-violet-500/15 text-violet-600 dark:text-violet-300'
                : 'hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
            title="AI設定（APIキー・モデル）"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Key Settings View */}
      {settingsView || !configured ? (
        <div className="p-4 overflow-y-auto space-y-4">
          <div className="p-3 rounded-xl bg-violet-50/70 dark:bg-violet-950/30 border border-violet-200/70 dark:border-violet-800/60 space-y-2">
            <div className="font-bold flex items-center gap-1.5 text-violet-700 dark:text-violet-300">
              <KeyRound className="w-3.5 h-3.5" /> Google AI Studio（BYOK）設定
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
              自分の Gemini API キーを入力するだけで AI 機能が使えます。ローカル保存モードではキーはサーバーへ一切送信されません。
            </p>
          </div>

          <div className="space-y-2">
            <label className="block font-semibold text-slate-500">キー利用モード</label>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => updateCfg({ mode: 'local' })}
                className={`py-2 px-2.5 rounded-xl border text-left cursor-pointer ${
                  config.mode === 'local'
                    ? 'border-violet-500 bg-violet-50 dark:bg-violet-950/50 font-bold'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                <div>ブラウザ保存</div>
                <div className="text-[10px] text-slate-400">個人・高プライバシー</div>
              </button>
              <button
                type="button"
                onClick={() => updateCfg({ mode: 'server' })}
                className={`py-2 px-2.5 rounded-xl border text-left cursor-pointer ${
                  config.mode === 'server'
                    ? 'border-violet-500 bg-violet-50 dark:bg-violet-950/50 font-bold'
                    : 'border-slate-200 dark:border-slate-700'
                }`}
              >
                <div>サーバー共有</div>
                <div className="text-[10px] text-slate-400">
                  {serverStatus?.sharedAiEnabled
                    ? `残 ${serverStatus.remainingToday}/${serverStatus.dailyLimit}回`
                    : '管理者設定が必要'}
                </div>
              </button>
            </div>
          </div>

          {config.mode === 'local' && (
            <div className="space-y-1.5">
              <label className="block font-semibold text-slate-500">
                Google AI Studio API キー
              </label>
              <input
                type="password"
                value={config.apiKey}
                onChange={(e) => updateCfg({ apiKey: e.target.value })}
                placeholder="AIza..."
                className="w-full px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono"
              />
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-semibold text-slate-500 mb-1">高速モデル</label>
              <input
                type="text"
                value={config.fastModel}
                onChange={(e) => updateCfg({ fastModel: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-mono text-[11px]"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-500 mb-1">構造化モデル</label>
              <input
                type="text"
                value={config.proModel}
                onChange={(e) => updateCfg({ proModel: e.target.value })}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 font-mono text-[11px]"
              />
            </div>
          </div>

          <label className="flex items-center gap-2 cursor-pointer text-slate-600 dark:text-slate-300">
            <input
              type="checkbox"
              checked={config.hideAiWhenUnconfigured}
              onChange={(e) => updateCfg({ hideAiWhenUnconfigured: e.target.checked })}
            />
            キー未設定時はツールバーのAIボタンを隠す
          </label>

          {configured && (
            <button
              type="button"
              onClick={() => setSettingsView(false)}
              className="w-full py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white font-semibold cursor-pointer"
            >
              AIツール画面へ戻る
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Feature Tabs */}
          <div className="grid grid-cols-5 gap-1 p-2 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40">
            {(
              [
                { id: 'brainstorm', label: '展開', icon: <Lightbulb className="w-3.5 h-3.5" /> },
                { id: 'text2map', label: '文書化', icon: <Wand2 className="w-3.5 h-3.5" /> },
                { id: 'summarize', label: '要約', icon: <FileText className="w-3.5 h-3.5" /> },
                { id: 'cluster', label: '整理', icon: <FolderKanban className="w-3.5 h-3.5" /> },
                { id: 'presentation', label: '発表', icon: <Presentation className="w-3.5 h-3.5" /> },
              ] as Array<{ id: AiTab; label: string; icon: React.ReactNode }>
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setErrorMsg('');
                }}
                className={`py-1.5 px-1 rounded-xl flex flex-col items-center gap-0.5 text-[10px] font-semibold cursor-pointer ${
                  tab === item.id
                    ? 'bg-white dark:bg-slate-900 text-violet-600 dark:text-violet-300 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </button>
            ))}
          </div>

          <div className="px-4 py-2 bg-slate-50/80 dark:bg-slate-800/40 border-b border-slate-100 dark:border-slate-800 text-[11px] truncate text-slate-500">
            対象ノード: <span className="font-bold text-slate-800 dark:text-slate-200">{targetNode?.text}</span>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {errorMsg && (
              <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-300">
                {errorMsg}
              </div>
            )}

            {tab === 'brainstorm' && (
              <div className="space-y-3">
                <p className="text-slate-500">選択中ノードの周囲文脈から子アイデア候補を提案します。</p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runBrainstorm()}
                  className="w-full py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lightbulb className="w-4 h-4" />}
                  アイデア候補を生成
                </button>
                {ideas.length > 0 && (
                  <div className="space-y-1.5">
                    {ideas.map((idea, idx) => (
                      <label
                        key={idx}
                        className="flex items-center gap-2 p-2 rounded-xl border border-slate-200 dark:border-slate-700 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(selectedIdeas[idx])}
                          onChange={(e) =>
                            setSelectedIdeas((s) => ({ ...s, [idx]: e.target.checked }))
                          }
                        />
                        <span className="flex-1">{idea}</span>
                      </label>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        const chosen = ideas.filter((_, i) => selectedIdeas[i]);
                        applyAiBrainstorm(targetNode.id, chosen);
                        setIdeas([]);
                      }}
                      className="w-full py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-semibold flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" /> 選択候補を追加 (1手Undo可)
                    </button>
                  </div>
                )}
              </div>
            )}

            {tab === 'text2map' && (
              <div className="space-y-3">
                <p className="text-slate-500">議事録や長文を構造化して選択ノード配下に展開します。</p>
                <textarea
                  value={sourceText}
                  onChange={(e) => setSourceText(e.target.value)}
                  rows={6}
                  placeholder="会議メモや記事のテキストを貼り付け..."
                  className="w-full p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 resize-none"
                />
                <button
                  type="button"
                  disabled={busy || !sourceText.trim()}
                  onClick={() => void runTextToMap()}
                  className="w-full py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
                  マインドマップ構造を生成
                </button>
                {treeResult && (
                  <div className="space-y-2 p-3 rounded-xl border border-slate-200 dark:border-slate-700">
                    <div className="font-bold">{treeResult.length} 個の主要ブランチを生成</div>
                    <ul className="list-disc pl-4 space-y-1 text-slate-600 dark:text-slate-300">
                      {treeResult.map((n, i) => (
                        <li key={i}>{n.text}</li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      onClick={() => {
                        applyAiMindMapTree(targetNode.id, treeResult);
                        setTreeResult(null);
                        setSourceText('');
                      }}
                      className="w-full py-2 rounded-xl bg-blue-600 text-white font-semibold cursor-pointer"
                    >
                      マップへ一括追加 (1手Undo可)
                    </button>
                  </div>
                )}
              </div>
            )}

            {tab === 'summarize' && (
              <div className="space-y-3">
                <p className="text-slate-500">選択ブランチ配下を分析し、要約＆アクションをMarkdownノート化します。</p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runSummarize()}
                  className="w-full py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
                  ブランチを要約
                </button>
                {summaryText && (
                  <div className="space-y-2">
                    <textarea
                      value={summaryText}
                      onChange={(e) => setSummaryText(e.target.value)}
                      rows={8}
                      className="w-full p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 font-mono text-[11px]"
                    />
                    <button
                      type="button"
                      onClick={() => updateNodeNote(targetNode.id, summaryText)}
                      className="w-full py-2 rounded-xl bg-blue-600 text-white font-semibold cursor-pointer"
                    >
                      選択ノードのノートへ保存 (1手Undo可)
                    </button>
                  </div>
                )}
              </div>
            )}

            {tab === 'cluster' && (
              <div className="space-y-3">
                <p className="text-slate-500">選択ノード直下の子トピック群を意味別に自動グルーピングします。</p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runCluster()}
                  className="w-full py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <FolderKanban className="w-4 h-4" />}
                  子トピックを自動分類
                </button>
                {clusters.length > 0 && (
                  <div className="space-y-2">
                    {clusters.map((cl, idx) => (
                      <div key={idx} className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700">
                        <div className="font-bold flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: cl.color }} />
                          {cl.title} ({cl.childIds.length}件)
                        </div>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        applyAiCluster(targetNode.id, clusters);
                        setClusters([]);
                      }}
                      className="w-full py-2 rounded-xl bg-blue-600 text-white font-semibold cursor-pointer"
                    >
                      カテゴリ親＆境界線を適用 (1手Undo可)
                    </button>
                  </div>
                )}
              </div>
            )}

            {tab === 'presentation' && (
              <div className="space-y-3">
                <p className="text-slate-500">マップ全体からプレゼンスライド構成とスピーカーノートを自動生成します。</p>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runPresentationGen()}
                  className="w-full py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Presentation className="w-4 h-4" />}
                  プレゼン台本を生成
                </button>
                {slideProposal.length > 0 && (
                  <div className="space-y-2">
                    {slideProposal.map((s, idx) => (
                      <div key={s.id} className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 space-y-1">
                        <div className="font-bold">
                          {idx + 1}. {s.title}
                        </div>
                        <div className="text-[11px] text-slate-500">{s.speakerNote}</div>
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        setSlides(slideProposal);
                        setOpen(false);
                        setPresentationOpen(true);
                      }}
                      className="w-full py-2.5 rounded-xl bg-blue-600 text-white font-semibold cursor-pointer"
                    >
                      適用してプレゼンを開始
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
