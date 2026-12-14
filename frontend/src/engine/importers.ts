import { strFromU8, unzipSync } from 'fflate';
import type { MindMapDocument, MindNode } from '../types/mindmap';

function makeOrder(idx: number): string {
  return `a${idx.toString().padStart(4, '0')}`;
}

function createBaseDoc(title: string): MindMapDocument {
  return {
    meta: {
      title: title || 'インポートされたマップ',
      themeId: 'atelier-light',
      layoutType: 'mindmap',
      canvasGrid: 'none',
    },
    nodes: {},
    connections: {},
    boundaries: {},
  };
}

function normalizeJsonDoc(raw: unknown, fallbackTitle: string): { title: string; document: MindMapDocument } {
  if (!raw || typeof raw !== 'object') {
    throw new Error('有効な MindAtelier JSON データではありません。');
  }
  const obj = raw as Record<string, unknown>;
  const metaRaw = (obj.meta && typeof obj.meta === 'object' ? obj.meta : {}) as Record<string, unknown>;
  const nodesRaw = (obj.nodes && typeof obj.nodes === 'object' ? obj.nodes : null) as Record<
    string,
    MindNode
  > | null;
  if (!nodesRaw || Object.keys(nodesRaw).length === 0) {
    throw new Error('ノードデータが含まれていません。');
  }
  const title = typeof metaRaw.title === 'string' && metaRaw.title.trim() ? metaRaw.title.trim() : fallbackTitle;
  return {
    title,
    document: {
      meta: {
        title,
        themeId: typeof metaRaw.themeId === 'string' ? metaRaw.themeId : 'atelier-light',
        layoutType:
          metaRaw.layoutType === 'org' || metaRaw.layoutType === 'tree'
            ? metaRaw.layoutType
            : 'mindmap',
        canvasGrid:
          metaRaw.canvasGrid === 'dots' || metaRaw.canvasGrid === 'grid'
            ? metaRaw.canvasGrid
            : 'none',
      },
      nodes: nodesRaw,
      connections:
        obj.connections && typeof obj.connections === 'object'
          ? (obj.connections as MindMapDocument['connections'])
          : {},
      boundaries:
        obj.boundaries && typeof obj.boundaries === 'object'
          ? (obj.boundaries as MindMapDocument['boundaries'])
          : {},
    },
  };
}

export function parseMarkdownToDoc(mdText: string, fallbackTitle: string): {
  title: string;
  document: MindMapDocument;
} {
  const lines = mdText.replace(/\r\n/g, '\n').split('\n');
  let title = fallbackTitle;
  const rootId = 'node-root';
  const doc = createBaseDoc(title);
  doc.nodes[rootId] = {
    id: rootId,
    parentId: null,
    positionMode: 'auto',
    order: 'a0',
    text: title,
    collapsed: false,
    style: { bold: true, fontSize: 19 },
  };

  const stack: Array<{ indent: number; id: string }> = [{ indent: -1, id: rootId }];
  let counter = 0;

  for (const rawLine of lines) {
    const line = rawLine.replace(/\t/g, '  ');
    const trimmed = line.trim();
    if (!trimmed) continue;

    // Heading (#)
    const hMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      const text = hMatch[2].trim();
      if (level === 1 && counter === 0) {
        title = text;
        doc.meta.title = text;
        doc.nodes[rootId].text = text;
        continue;
      }
      const indent = level * 2 - 2;
      while (stack.length > 1 && stack[stack.length - 1].indent >= indent) {
        stack.pop();
      }
      const parentId = stack[stack.length - 1].id;
      const id = `imp-${++counter}`;
      doc.nodes[id] = {
        id,
        parentId,
        side: parentId === rootId ? (counter % 2 === 1 ? 'right' : 'left') : doc.nodes[parentId].side,
        positionMode: 'auto',
        order: makeOrder(counter),
        text,
        collapsed: false,
        style: parentId === rootId ? { bold: true } : {},
      };
      stack.push({ indent, id });
      continue;
    }

    // Bullet item (- / * / +) with optional task checkbox
    const bMatch = line.match(/^(\s*)[-*+]\s+(.+)$/);
    if (bMatch) {
      const indent = bMatch[1].length;
      let text = bMatch[2].trim();
      let task: MindNode['task'] | undefined;
      const taskMatch = text.match(/^\[(x|X|\s)\]\s+(.+)$/);
      if (taskMatch) {
        task = { checked: taskMatch[1].toLowerCase() === 'x' };
        text = taskMatch[2].trim();
      }
      while (stack.length > 1 && stack[stack.length - 1].indent >= indent) {
        stack.pop();
      }
      const parentId = stack[stack.length - 1].id;
      const id = `imp-${++counter}`;
      doc.nodes[id] = {
        id,
        parentId,
        side: parentId === rootId ? (counter % 2 === 1 ? 'right' : 'left') : doc.nodes[parentId].side,
        positionMode: 'auto',
        order: makeOrder(counter),
        text,
        collapsed: false,
        style: {},
        task,
      };
      stack.push({ indent, id });
    }
  }

  return { title, document: doc };
}

export function parseFreeMindXml(xmlText: string, fallbackTitle: string): {
  title: string;
  document: MindMapDocument;
} {
  const parser = new DOMParser();
  const xml = parser.parseFromString(xmlText, 'application/xml');
  const mapEl = xml.querySelector('map');
  const rootXmlNode = mapEl?.querySelector(':scope > node');
  if (!rootXmlNode) {
    throw new Error('FreeMind (.mm) ファイルの解析に失敗しました。');
  }

  const rootTitle = rootXmlNode.getAttribute('TEXT')?.trim() || fallbackTitle;
  const doc = createBaseDoc(rootTitle);
  const rootId = 'node-root';
  let counter = 0;

  const walkXml = (el: Element, nodeId: string, parentId: string | null, side?: 'left' | 'right') => {
    const text = el.getAttribute('TEXT')?.trim() || 'トピック';
    const folded = el.getAttribute('FOLDED') === 'true';
    const pos = el.getAttribute('POSITION');
    const resolvedSide: 'left' | 'right' | undefined =
      pos === 'left' || pos === 'right' ? pos : side;

    doc.nodes[nodeId] = {
      id: nodeId,
      parentId,
      side: resolvedSide,
      positionMode: 'auto',
      order: makeOrder(++counter),
      text,
      collapsed: folded,
      style: parentId === null ? { bold: true, fontSize: 19 } : {},
    };

    const childEls = Array.from(el.children).filter((c) => c.tagName.toLowerCase() === 'node');
    childEls.forEach((childEl, idx) => {
      const childId = `mm-${++counter}`;
      const childSide =
        parentId === null
          ? (childEl.getAttribute('POSITION') as 'left' | 'right' | null) ||
            (idx % 2 === 0 ? 'right' : 'left')
          : resolvedSide;
      walkXml(childEl, childId, nodeId, childSide);
    });
  };

  walkXml(rootXmlNode, rootId, null);
  return { title: rootTitle, document: doc };
}

interface XMindTopic {
  id?: string;
  title?: string;
  notes?: { plain?: { content?: string } };
  children?: { attached?: XMindTopic[] };
}

export function parseXMindBytes(bytes: Uint8Array, fallbackTitle: string): {
  title: string;
  document: MindMapDocument;
} {
  const unzipped = unzipSync(bytes);
  const contentJsonBytes = unzipped['content.json'];
  if (contentJsonBytes) {
    const sheets = JSON.parse(strFromU8(contentJsonBytes)) as Array<{ rootTopic?: XMindTopic }>;
    const rootTopic = Array.isArray(sheets) ? sheets[0]?.rootTopic : undefined;
    if (!rootTopic) {
      throw new Error('XMind content.json にルートトピックが見つかりません。');
    }
    const rootTitle = rootTopic.title?.trim() || fallbackTitle;
    const doc = createBaseDoc(rootTitle);
    let counter = 0;

    const walkTopic = (
      topic: XMindTopic,
      nodeId: string,
      parentId: string | null,
      side?: 'left' | 'right'
    ) => {
      doc.nodes[nodeId] = {
        id: nodeId,
        parentId,
        side,
        positionMode: 'auto',
        order: makeOrder(++counter),
        text: topic.title?.trim() || 'トピック',
        collapsed: false,
        style: parentId === null ? { bold: true, fontSize: 19 } : {},
        noteMarkdown: topic.notes?.plain?.content?.trim() || undefined,
      };
      const kids = topic.children?.attached ?? [];
      kids.forEach((kid, idx) => {
        const kidId = `xm-${++counter}`;
        const kidSide = parentId === null ? (idx % 2 === 0 ? 'right' : 'left') : side;
        walkTopic(kid, kidId, nodeId, kidSide);
      });
    };

    walkTopic(rootTopic, 'node-root', null);
    return { title: rootTitle, document: doc };
  }

  const contentXmlBytes = unzipped['content.xml'];
  if (contentXmlBytes) {
    const xml = new DOMParser().parseFromString(strFromU8(contentXmlBytes), 'application/xml');
    const rootTopicEl = xml.querySelector('sheet > topic');
    if (!rootTopicEl) throw new Error('XMind content.xml の解析に失敗しました。');
    const rootTitle =
      rootTopicEl.querySelector(':scope > title')?.textContent?.trim() || fallbackTitle;
    const doc = createBaseDoc(rootTitle);
    let counter = 0;

    const walkEl = (el: Element, nodeId: string, parentId: string | null, side?: 'left' | 'right') => {
      const title = el.querySelector(':scope > title')?.textContent?.trim() || 'トピック';
      doc.nodes[nodeId] = {
        id: nodeId,
        parentId,
        side,
        positionMode: 'auto',
        order: makeOrder(++counter),
        text: title,
        collapsed: false,
        style: parentId === null ? { bold: true, fontSize: 19 } : {},
      };
      const attached = el.querySelectorAll(':scope > children > topics[type="attached"] > topic');
      Array.from(attached).forEach((childEl, idx) => {
        const childId = `xm-${++counter}`;
        const childSide = parentId === null ? (idx % 2 === 0 ? 'right' : 'left') : side;
        walkEl(childEl, childId, nodeId, childSide);
      });
    };

    walkEl(rootTopicEl, 'node-root', null);
    return { title: rootTitle, document: doc };
  }

  throw new Error('対応していない XMind ファイル形式です。');
}

export async function importFileToDocument(
  file: File
): Promise<{ title: string; document: MindMapDocument }> {
  const name = file.name.toLowerCase();
  const baseTitle = file.name.replace(/\.(matelier\.zip|matelier\.json|json|md|txt|mm|xmind)$/i, '');

  if (name.endsWith('.xmind')) {
    const buf = new Uint8Array(await file.arrayBuffer());
    return parseXMindBytes(buf, baseTitle);
  }

  if (name.endsWith('.matelier.zip') || name.endsWith('.zip')) {
    const buf = new Uint8Array(await file.arrayBuffer());
    const unzipped = unzipSync(buf);
    const mapBytes = unzipped['map.json'];
    if (!mapBytes) {
      throw new Error('Zip 内に map.json が見つかりません。');
    }
    return normalizeJsonDoc(JSON.parse(strFromU8(mapBytes)), baseTitle);
  }

  const text = await file.text();
  if (name.endsWith('.mm')) {
    return parseFreeMindXml(text, baseTitle);
  }
  if (name.endsWith('.json')) {
    return normalizeJsonDoc(JSON.parse(text), baseTitle);
  }
  return parseMarkdownToDoc(text, baseTitle);
}
