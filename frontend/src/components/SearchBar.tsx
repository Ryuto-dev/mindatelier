import React, { useMemo, useState } from 'react';
import { Search, ChevronUp, ChevronDown, X } from 'lucide-react';
import { useEditorStore } from '../store/useEditorStore';

interface SearchBarProps {
  onFocusNode: (nodeId: string) => void;
}

export const SearchBar: React.FC<SearchBarProps> = ({ onFocusNode }) => {
  const open = useEditorStore((s) => s.searchOpen);
  const query = useEditorStore((s) => s.searchQuery);
  const doc = useEditorStore((s) => s.doc);
  const setSearchOpen = useEditorStore((s) => s.setSearchOpen);
  const setSearchQuery = useEditorStore((s) => s.setSearchQuery);

  const [matchIndex, setMatchIndex] = useState(0);

  const matches = useMemo(() => {
    if (!doc || !query.trim()) return [];
    const q = query.trim().toLowerCase();
    return Object.values(doc.nodes).filter(
      (n) =>
        n.text.toLowerCase().includes(q) ||
        (n.noteMarkdown ?? '').toLowerCase().includes(q)
    );
  }, [doc, query]);

  if (!open) return null;

  const jumpTo = (nextIdx: number) => {
    if (matches.length === 0) return;
    const wrapped = (nextIdx + matches.length) % matches.length;
    setMatchIndex(wrapped);
    onFocusNode(matches[wrapped].id);
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      className="absolute top-16 right-4 z-30 ma-glass rounded-2xl shadow-xl px-3 py-2 flex items-center gap-2 w-72 sm:w-80"
    >
      <Search className="w-4 h-4 text-slate-400 shrink-0" />
      <input
        type="text"
        autoFocus
        value={query}
        onChange={(e) => {
          setSearchQuery(e.target.value);
          setMatchIndex(0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setSearchOpen(false);
          } else if (e.key === 'Enter') {
            jumpTo(e.shiftKey ? matchIndex - 1 : matchIndex + 1);
          }
        }}
        placeholder="マップ内ノードを検索..."
        className="flex-1 bg-transparent text-xs focus:outline-none"
      />
      {query.trim() !== '' && (
        <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
          {matches.length === 0 ? '0件' : `${(matchIndex % matches.length) + 1}/${matches.length}`}
        </span>
      )}
      <button
        type="button"
        onClick={() => jumpTo(matchIndex - 1)}
        className="p-1 rounded hover:bg-slate-200/60 dark:hover:bg-slate-700/60 cursor-pointer"
      >
        <ChevronUp className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => jumpTo(matchIndex + 1)}
        className="p-1 rounded hover:bg-slate-200/60 dark:hover:bg-slate-700/60 cursor-pointer"
      >
        <ChevronDown className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => setSearchOpen(false)}
        className="p-1 rounded hover:bg-slate-200/60 dark:hover:bg-slate-700/60 cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
