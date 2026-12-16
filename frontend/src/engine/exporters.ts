import { strToU8, zipSync } from 'fflate';
import { api } from '../api/client';
import type { ConnectionMarkerShape, MindMapDocument } from '../types/mindmap';
import { buildSafeHierarchy, computeLayout } from './layout';
import { getThemeById } from './themes';

function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function exportToMarkdown(doc: MindMapDocument): string {
  const { rootId, floatingRoots, childrenMap } = buildSafeHierarchy(doc);
  const lines: string[] = [];
  const walk = (id: string, depth: number) => {
    const n = doc.nodes[id];
    if (!n) return;
    const prefixIcons = n.icons?.length ? `${n.icons.join(' ')} ` : '';
    const taskPrefix = n.task ? (n.task.checked ? '[x] ' : '[ ] ') : '';
    const label = `${taskPrefix}${prefixIcons}${n.text}`;
    if (depth === 0) {
      lines.push(`# ${label}`);
    } else {
      lines.push(`${'  '.repeat(depth - 1)}- ${label}`);
    }
    if (n.noteMarkdown?.trim()) {
      const noteIndent = '  '.repeat(depth);
      n.noteMarkdown
        .trim()
        .split('\n')
        .forEach((nl) => lines.push(`${noteIndent}> ${nl}`));
    }
    (childrenMap.get(id) ?? []).forEach((k) => walk(k.id, depth + 1));
  };
  if (rootId) walk(rootId, 0);
  floatingRoots.forEach((f) => walk(f.id, 1));
  return lines.join('\n');
}

export function exportToMermaid(doc: MindMapDocument): string {
  const { rootId, childrenMap } = buildSafeHierarchy(doc);
  if (!rootId) return 'mindmap\n  root((MindAtelier))';
  const lines: string[] = ['mindmap'];
  const sanitize = (s: string) => s.replace(/[\r\n]+/g, ' ').replace(/[()[\]{}]/g, '');
  const walk = (id: string, depth: number) => {
    const n = doc.nodes[id];
    if (!n) return;
    const txt = sanitize(n.text || 'Topic');
    if (depth === 0) {
      lines.push(`  root((${txt}))`);
    } else {
      lines.push(`${'  '.repeat(depth + 1)}${txt}`);
    }
    (childrenMap.get(id) ?? []).forEach((k) => walk(k.id, depth + 1));
  };
  walk(rootId, 0);
  return lines.join('\n');
}

export function exportToSvgString(
  doc: MindMapDocument,
  options: { transparent?: boolean } = {}
): string {
  const layout = computeLayout(doc, new Map());
  const theme = getThemeById(doc.meta.themeId);
  const pad = 64;
  const minX = layout.bounds.minX - pad;
  const minY = layout.bounds.minY - pad;
  const w = Math.max(400, layout.bounds.maxX - layout.bounds.minX + pad * 2);
  const h = Math.max(280, layout.bounds.maxY - layout.bounds.minY + pad * 2);

  const bgRect = options.transparent
    ? ''
    : `<rect x="${minX.toFixed(1)}" y="${minY.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(
        1
      )}" fill="${theme.canvasBg}"/>`;

  const boundaryParts = layout.boundaries
    .map((b) => {
      const labelEl = b.label
        ? `<text x="${(b.x + 14).toFixed(1)}" y="${(b.y + 16).toFixed(
            1
          )}" fill="${b.color}" font-size="11" font-weight="700">${escapeXml(b.label)}</text>`
        : '';
      return `<rect x="${b.x.toFixed(1)}" y="${b.y.toFixed(1)}" width="${b.width.toFixed(
        1
      )}" height="${b.height.toFixed(1)}" rx="18" fill="${b.color}" fill-opacity="0.08" stroke="${
        b.color
      }" stroke-width="1.8" stroke-dasharray="${b.shape === 'cloud' ? '6 4' : 'none'}"/>${labelEl}`;
    })
    .join('');

  const edgeParts = layout.edges
    .map(
      (e) =>
        `<path d="${e.d}" fill="none" stroke="${e.color}" stroke-width="${e.strokeWidth}" stroke-linecap="round"/>`
    )
    .join('');

  const junctionParts = layout.junctions
    .map((j) =>
      j.collapsed
        ? `<g><rect x="${(j.x - 13).toFixed(1)}" y="${(j.y - 9).toFixed(
            1
          )}" width="26" height="18" rx="9" fill="${j.color}"/><text x="${j.x.toFixed(
            1
          )}" y="${(j.y + 3.5).toFixed(
            1
          )}" text-anchor="middle" fill="#ffffff" font-size="10" font-weight="700">+${
            j.hiddenChildCount
          }</text></g>`
        : `<circle cx="${j.x.toFixed(1)}" cy="${j.y.toFixed(1)}" r="4.6" fill="${
            options.transparent ? '#ffffff' : theme.canvasBg
          }" stroke="${j.color}" stroke-width="2.2"/>`
    )
    .join('');

  const markerDefs: string[] = [];
  const seenMarkerKeys = new Set<string>();
  const ensureMarker = (shape: ConnectionMarkerShape, color: string): string | null => {
    if (shape === 'none') return null;
    const safeColor = color.replace(/[^#a-zA-Z0-9]/g, '') || '#94a3b8';
    const key = `ma-mk-${shape}-${safeColor.replace('#', '')}`;
    if (seenMarkerKeys.has(key)) return key;
    seenMarkerKeys.add(key);

    let inner = '';
    if (shape === 'arrow') {
      inner = `<path d="M 1 1.5 L 9 5 L 1 8.5 z" fill="${safeColor}"/>`;
    } else if (shape === 'open-arrow') {
      inner = `<path d="M 1.5 1.5 L 8.5 5 L 1.5 8.5" fill="none" stroke="${safeColor}" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`;
    } else if (shape === 'circle') {
      inner = `<circle cx="5" cy="5" r="3.1" fill="${safeColor}"/>`;
    } else if (shape === 'diamond') {
      inner = `<path d="M 5 1 L 9 5 L 5 9 L 1 5 z" fill="${safeColor}"/>`;
    } else if (shape === 'bar') {
      inner = `<line x1="7" y1="1.5" x2="7" y2="8.5" stroke="${safeColor}" stroke-width="1.8" stroke-linecap="round"/>`;
    }
    const refX = shape === 'circle' || shape === 'diamond' ? '5' : shape === 'bar' ? '7' : '8.5';
    markerDefs.push(
      `<marker id="${key}" viewBox="0 0 10 10" refX="${refX}" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto-start-reverse">${inner}</marker>`
    );
    return key;
  };

  const connectionParts = layout.connections
    .map((c) => {
      const mStart = ensureMarker(c.startMarker, c.color);
      const mEnd = ensureMarker(c.endMarker, c.color);
      const lbl = c.label
        ? `<text x="${c.midX.toFixed(1)}" y="${(c.midY - 6).toFixed(
            1
          )}" text-anchor="middle" fill="${c.color}" font-size="10.5" font-weight="600">${escapeXml(
            c.label
          )}</text>`
        : '';
      return `<path d="${c.d}" fill="none" stroke="${c.color}" stroke-width="1.35" stroke-opacity="0.78" ${
        c.dashed ? 'stroke-dasharray="4 3"' : ''
      } ${mStart ? `marker-start="url(#${mStart})"` : ''} ${
        mEnd ? `marker-end="url(#${mEnd})"` : ''
      }/>${lbl}`;
    })
    .join('');

  const hasConnections = layout.connections.length > 0;
  const nodeParts = Array.from(layout.nodes.values())
    .map((ln) => {
      const n = doc.nodes[ln.id];
      if (!n) return '';
      const isRoot = ln.depth === 0 && !n.isFloating;
      const shape = n.style.shape ?? (isRoot ? theme.rootShape : theme.defaultNodeShape);
      const hasCustomBg = Boolean(n.style.bgColor);
      const isBorderless = shape === 'none' && !hasCustomBg;

      const x = ln.x - ln.width / 2;
      const y = ln.y - ln.height / 2;
      const rx = shape === 'pill' ? ln.height / 2 : shape === 'rect' ? 4 : 10;

      let rectEl = '';
      if (!isBorderless && shape !== 'underline') {
        const fill = n.style.bgColor ?? (isRoot ? theme.rootBg : theme.nodeBg);
        const stroke = n.style.borderColor ?? (isRoot ? theme.rootBorder : ln.branchColor);
        rectEl = `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${ln.width.toFixed(
          1
        )}" height="${ln.height.toFixed(1)}" rx="${rx}" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`;
      } else if (shape === 'underline') {
        const stroke = n.style.borderColor ?? ln.branchColor;
        const backing =
          !options.transparent && hasConnections
            ? `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${ln.width.toFixed(
                1
              )}" height="${ln.height.toFixed(1)}" rx="4" fill="${theme.canvasBg}" fill-opacity="0.92"/>`
            : '';
        rectEl = `${backing}<line x1="${x.toFixed(1)}" y1="${(y + ln.height).toFixed(
          1
        )}" x2="${(x + ln.width).toFixed(1)}" y2="${(y + ln.height).toFixed(
          1
        )}" stroke="${stroke}" stroke-width="2.2"/>`;
      } else if (isBorderless && !options.transparent && hasConnections) {
        rectEl = `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${ln.width.toFixed(
          1
        )}" height="${ln.height.toFixed(1)}" rx="8" fill="${theme.canvasBg}" fill-opacity="0.92"/>`;
      }

      const textColor = n.style.textColor ?? (isRoot ? theme.rootText : theme.nodeText);
      const fontSize = n.style.fontSize ?? (isRoot ? 19 : 13.5);
      const fontWeight = n.style.bold || isRoot ? '700' : '500';
      const prefix = `${n.task ? (n.task.checked ? '☑ ' : '☐ ') : ''}${
        n.icons?.length ? `${n.icons.join('')} ` : ''
      }`;
      const fullText = prefix + (n.text || '');
      const rawLines = fullText.split('\n');
      const wrappedLines: string[] = [];
      if (typeof n.style.width === 'number' && n.style.width > 0) {
        const charsPerLine = Math.max(3, Math.floor((n.style.width - 22) / (fontSize * 0.9)));
        for (const rl of rawLines) {
          if (rl.length <= charsPerLine) {
            wrappedLines.push(rl);
          } else {
            for (let i = 0; i < rl.length; i += charsPerLine) {
              wrappedLines.push(rl.slice(i, i + charsPerLine));
            }
          }
        }
      } else {
        wrappedLines.push(...rawLines);
      }
      const lineHeight = fontSize * 1.38;
      const startY = ln.y - ((wrappedLines.length - 1) * lineHeight) / 2 + fontSize * 0.35;
      const tspans = wrappedLines
        .map(
          (line, idx) =>
            `<tspan x="${ln.x.toFixed(1)}" dy="${idx === 0 ? '0' : lineHeight.toFixed(1)}">${escapeXml(
              line || ' '
            )}</tspan>`
        )
        .join('');
      return `${rectEl}<text x="${ln.x.toFixed(1)}" y="${startY.toFixed(
        1
      )}" text-anchor="middle" fill="${textColor}" font-size="${fontSize}" font-weight="${fontWeight}">${tspans}</text>`;
    })
    .join('');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX.toFixed(0)} ${minY.toFixed(
    0
  )} ${w.toFixed(0)} ${h.toFixed(0)}" width="${Math.round(w)}" height="${Math.round(
    h
  )}" font-family="Inter, 'Noto Sans JP', -apple-system, sans-serif">
  <defs>
    ${markerDefs.join('')}
  </defs>
  ${bgRect}
  ${boundaryParts}
  ${connectionParts}
  ${edgeParts}
  ${junctionParts}
  ${nodeParts}
</svg>`;
}

export async function exportToPngBlob(
  doc: MindMapDocument,
  options: { scale?: number; transparent?: boolean } = {}
): Promise<Blob> {
  const scale = options.scale ?? 2;
  const svgStr = exportToSvgString(doc, { transparent: options.transparent });
  const parser = new DOMParser();
  const svgDoc = parser.parseFromString(svgStr, 'image/svg+xml');
  const svgEl = svgDoc.documentElement;
  const width = Number(svgEl.getAttribute('width') || 1200);
  const height = Number(svgEl.getAttribute('height') || 800);

  const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('PNGレンダリングに失敗しました。'));
      image.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable');
    ctx.scale(scale, scale);
    ctx.drawImage(img, 0, 0, width, height);

    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('PNG生成に失敗しました。'));
      }, 'image/png');
    });
    return pngBlob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function exportToPortableZip(doc: MindMapDocument, mapId: string): Promise<Blob> {
  const files: Record<string, Uint8Array> = {
    'map.json': strToU8(JSON.stringify(doc, null, 2)),
    'outline.md': strToU8(exportToMarkdown(doc)),
  };

  for (const node of Object.values(doc.nodes)) {
    for (const att of node.attachments ?? []) {
      try {
        const res = await fetch(api.attachmentUrl(mapId, att.id), { credentials: 'same-origin' });
        if (res.ok) {
          const buf = new Uint8Array(await res.arrayBuffer());
          files[`attachments/${att.id}_${att.name}`] = buf;
        }
      } catch {
        // Skip attachment if unreachable offline
      }
    }
  }

  const zipped = zipSync(files, { level: 6 });
  const bytes = new Uint8Array(zipped.byteLength);
  bytes.set(zipped);
  return new Blob([bytes.buffer], { type: 'application/zip' });
}

export function triggerBlobDownload(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
