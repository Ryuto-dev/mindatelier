import { api } from '../api/client';
import type { AiConfig, MindMapDocument, PresentationSlide } from '../types/mindmap';

const STORAGE_KEY = 'mindatelier_ai_config';

export interface AiTreeNode {
  text: string;
  children?: AiTreeNode[];
}

export function loadAiConfig(sharedAiAvailable = false): AiConfig {
  const defaults: AiConfig = {
    mode: sharedAiAvailable ? 'server' : 'local',
    apiKey: '',
    fastModel: 'gemini-2.5-flash',
    proModel: 'gemini-2.5-pro',
    hideAiWhenUnconfigured: false,
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AiConfig>;
    return {
      mode: parsed.mode === 'server' || parsed.mode === 'local' ? parsed.mode : defaults.mode,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
      fastModel:
        typeof parsed.fastModel === 'string' && parsed.fastModel.trim()
          ? parsed.fastModel.trim()
          : defaults.fastModel,
      proModel:
        typeof parsed.proModel === 'string' && parsed.proModel.trim()
          ? parsed.proModel.trim()
          : defaults.proModel,
      hideAiWhenUnconfigured: Boolean(parsed.hideAiWhenUnconfigured),
    };
  } catch {
    return defaults;
  }
}

export function saveAiConfig(cfg: AiConfig): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(cfg));
}

export function isAiReady(cfg: AiConfig, sharedAiEnabled?: boolean): boolean {
  if (cfg.mode === 'server') {
    return Boolean(sharedAiEnabled);
  }
  return cfg.apiKey.trim().length > 0;
}

export async function callGemini(
  prompt: string,
  opts: { config: AiConfig; usePro?: boolean; jsonMode?: boolean; action: string }
): Promise<string> {
  const cfg = opts.config;
  const model = (opts.usePro ? cfg.proModel : cfg.fastModel) || 'gemini-2.5-flash';

  if (cfg.mode === 'server') {
    const res = await api.aiProxy({
      prompt,
      model,
      jsonMode: opts.jsonMode,
      action: opts.action,
    });
    return res.text;
  }

  const key = cfg.apiKey.trim();
  if (!key) {
    throw new Error('Google AI Studio (Gemini) APIキーを設定してください。');
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(key)}`;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: opts.jsonMode
        ? { responseMimeType: 'application/json', temperature: 0.7 }
        : { temperature: 0.7 },
    }),
  });

  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    error?: { message?: string };
  };

  if (!res.ok) {
    throw new Error(data.error?.message || `Gemini API エラー (HTTP ${res.status})`);
  }

  const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  if (!text.trim()) {
    throw new Error('AIから有効な応答が得られませんでした。');
  }
  return text;
}

function parseJsonLoose<T>(raw: string): T {
  let cleaned = raw.trim();
  const fence = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) {
    cleaned = fence[1].trim();
  }
  return JSON.parse(cleaned) as T;
}

function serializeBranchText(doc: MindMapDocument, nodeId: string, maxDepth = 4): string {
  const lines: string[] = [];
  const walk = (id: string, depth: number) => {
    const n = doc.nodes[id];
    if (!n || depth > maxDepth) return;
    const indent = '  '.repeat(depth);
    lines.push(`${indent}- [${n.id}] ${n.text}`);
    if (n.noteMarkdown) {
      lines.push(`${indent}  (Note: ${n.noteMarkdown.slice(0, 120)})`);
    }
    const kids = Object.values(doc.nodes)
      .filter((k) => k.parentId === id)
      .sort((a, b) => a.order.localeCompare(b.order));
    kids.forEach((k) => walk(k.id, depth + 1));
  };
  walk(nodeId, 0);
  return lines.join('\n');
}

export async function aiBrainstormIdeas(
  doc: MindMapDocument,
  nodeId: string,
  config: AiConfig
): Promise<string[]> {
  const node = doc.nodes[nodeId];
  if (!node) throw new Error('ノードが見つかりません。');
  const parent = node.parentId ? doc.nodes[node.parentId] : null;
  const existingKids = Object.values(doc.nodes)
    .filter((n) => n.parentId === nodeId)
    .map((n) => n.text);

  const prompt = `あなたは優秀な発想支援パートナーです。以下のマインドマップ文脈を踏まえ、選択ノードから展開できる具体的で多様性のあるアイデア・視点の子トピック候補を6個、簡潔な日本語フレーズで提案してください。

マップタイトル: ${doc.meta.title}
親トピック: ${parent ? parent.text : '(ルート)'}
選択トピック: ${node.text}
既存の子トピック: ${existingKids.length > 0 ? existingKids.join(' / ') : '(なし)'}

出力形式 (JSON配列のみ):
["候補1", "候補2", "候補3", "候補4", "候補5", "候補6"]`;

  const raw = await callGemini(prompt, { config, jsonMode: true, action: 'brainstorm' });
  const list = parseJsonLoose<unknown>(raw);
  if (!Array.isArray(list)) throw new Error('候補リストの解析に失敗しました。');
  return list.map((x) => String(x).trim()).filter(Boolean).slice(0, 10);
}

export async function aiTextToMindMap(
  sourceText: string,
  rootLabel: string,
  config: AiConfig
): Promise<AiTreeNode[]> {
  const prompt = `以下の文章・議事録を構造化し、マインドマップの階層ツリーに変換してください。
中心トピック「${rootLabel}」の直下に配置する主要ブランチ配列をJSON形式で出力してください（深さは2〜3階層、各ノードは短く明確に）。

入力テキスト:
"""
${sourceText.slice(0, 15000)}
"""

出力形式 (JSON配列のみ):
[
  {
    "text": "主要テーマ1",
    "children": [
      { "text": "サブ項目A", "children": [{ "text": "詳細" }] },
      { "text": "サブ項目B" }
    ]
  }
]`;

  const raw = await callGemini(prompt, { config, usePro: true, jsonMode: true, action: 'text_to_map' });
  const arr = parseJsonLoose<unknown>(raw);
  if (!Array.isArray(arr)) throw new Error('ツリー構造の解析に失敗しました。');
  return arr as AiTreeNode[];
}

export async function aiSummarizeBranch(
  doc: MindMapDocument,
  nodeId: string,
  config: AiConfig
): Promise<string> {
  const tree = serializeBranchText(doc, nodeId, 5);
  const prompt = `以下のマインドマップのブランチ内容を分析し、Markdown形式で簡潔かつ実用的に要約してください。
含める項目:
- ## 概要
- ## ポイント・課題
- ## アクションアイテム（チェックリスト \`- [ ]\`）

対象ブランチ:
${tree}`;

  return callGemini(prompt, { config, jsonMode: false, action: 'summarize' });
}

export async function aiClusterChildren(
  doc: MindMapDocument,
  parentId: string,
  config: AiConfig
): Promise<Array<{ title: string; childIds: string[]; color: string }>> {
  const kids = Object.values(doc.nodes)
    .filter((n) => n.parentId === parentId)
    .sort((a, b) => a.order.localeCompare(b.order));

  if (kids.length < 3) {
    throw new Error('クラスタリングには選択ノード直下に3個以上の子トピックが必要です。');
  }

  const listText = kids.map((k) => `- id: "${k.id}", text: "${k.text}"`).join('\n');
  const prompt = `以下の子トピック群を意味の近い2〜4個のグループ（カテゴリ）に分類してください。
元の id は一字一句変えずに出力してください。

親トピック: ${doc.nodes[parentId]?.text ?? ''}
子トピック一覧:
${listText}

出力形式 (JSON配列のみ):
[
  { "title": "カテゴリ名", "childIds": ["id1", "id2"], "color": "#2563eb" }
]`;

  const raw = await callGemini(prompt, { config, usePro: true, jsonMode: true, action: 'cluster' });
  const clusters = parseJsonLoose<Array<{ title: string; childIds: string[]; color?: string }>>(raw);
  if (!Array.isArray(clusters)) throw new Error('クラスタ案の解析に失敗しました。');
  const validIds = new Set(kids.map((k) => k.id));
  const palette = ['#2563eb', '#059669', '#d97706', '#7c3aed', '#e11d48'];
  return clusters
    .map((c, idx) => ({
      title: String(c.title || `グループ ${idx + 1}`).trim(),
      childIds: Array.isArray(c.childIds) ? c.childIds.filter((id) => validIds.has(id)) : [],
      color: c.color || palette[idx % palette.length],
    }))
    .filter((c) => c.childIds.length > 0);
}

export async function aiGeneratePresentation(
  doc: MindMapDocument,
  config: AiConfig
): Promise<PresentationSlide[]> {
  const rootId = doc.nodes['node-root'] ? 'node-root' : Object.keys(doc.nodes)[0];
  if (!rootId) throw new Error('ノードが存在しません。');
  const mapOutline = serializeBranchText(doc, rootId, 4);

  const prompt = `以下のマインドマップ全体から、わかりやすいプレゼンテーション構成（4〜8枚のスライド）とスピーカーノートを作成してください。
各スライドの \`nodeIds\` には、上記アウトラインに \`[node-id]\` として書かれている有効なIDを1つ以上含めてください。

マップ内容:
${mapOutline}

出力形式 (JSON配列のみ):
[
  {
    "title": "スライド見出し",
    "nodeIds": ["node-root"],
    "speakerNote": "発表時の話す内容（2〜3文）"
  }
]`;

  const raw = await callGemini(prompt, { config, usePro: true, jsonMode: true, action: 'presentation' });
  const slides = parseJsonLoose<Array<{ title?: string; nodeIds?: string[]; speakerNote?: string }>>(raw);
  if (!Array.isArray(slides)) throw new Error('スライド構成の解析に失敗しました。');

  return slides
    .map((s, idx) => {
      const validIds = Array.isArray(s.nodeIds) ? s.nodeIds.filter((id) => Boolean(doc.nodes[id])) : [];
      return {
        id: `slide-ai-${Date.now()}-${idx}`,
        title: String(s.title || `スライド ${idx + 1}`).trim(),
        nodeIds: validIds.length > 0 ? validIds : [rootId],
        speakerNote: String(s.speakerNote || '').trim(),
      };
    })
    .filter((s) => s.nodeIds.length > 0);
}
