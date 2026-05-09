"use client";

import {
  ChevronDown,
  ChevronRight,
  Combine,
  Eye,
  EyeOff,
  Folder,
  Frame,
  Group,
  ImageIcon,
  Layers,
  Lock,
  Music,
  Square,
  Type,
  Unlock,
  Video,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { buildLayerTreeRows, getLayerDisplayName, getSelectedAncestorIds } from "@/lib/editor/layers";
import { isContainerItem } from "@/lib/editor/project";
import { useEditorStore } from "@/lib/editor/store";
import { cn } from "@/lib/utils";
import type { CanvasItem } from "@/lib/editor/types";

function LayerIcon({ item }: { item: CanvasItem }) {
  const className = "shrink-0 text-zinc-400";
  if (item.kind === "frame") return <Frame size={14} className={className} />;
  if (item.kind === "group") return <Group size={14} className={className} />;
  if (item.kind === "section") return <Folder size={14} className={className} />;
  if (item.kind === "boolean") return <Combine size={14} className={className} />;
  if (item.kind === "text") return <Type size={14} className={className} />;
  if (item.kind === "image") return <ImageIcon size={14} className={className} />;
  if (item.kind === "video") return <Video size={14} className={className} />;
  if (item.kind === "audio") return <Music size={14} className={className} />;
  return <Square size={14} className={className} />;
}

function containerIds(items: CanvasItem[]) {
  return new Set(items.filter(isContainerItem).map((item) => item.id));
}

export function LayerTree() {
  const project = useEditorStore((state) => state.project);
  const selectedItemIds = useEditorStore((state) => state.selectedItemIds);
  const select = useEditorStore((state) => state.select);
  const setSelectedFrame = useEditorStore((state) => state.setSelectedFrame);
  const renameItem = useEditorStore((state) => state.renameItem);
  const toggleItemVisible = useEditorStore((state) => state.toggleItemVisible);
  const toggleItemLocked = useEditorStore((state) => state.toggleItemLocked);
  const selectedIds = useMemo(() => new Set(selectedItemIds), [selectedItemIds]);
  const selectedAncestorIds = useMemo(
    () => getSelectedAncestorIds(project, selectedItemIds),
    [project, selectedItemIds],
  );
  const [collapsedIds, setCollapsedIds] = useState<Set<string>>(new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const effectiveCollapsedIds = useMemo(() => {
    const next = new Set(collapsedIds);
    for (const id of selectedAncestorIds) next.delete(id);
    return next;
  }, [collapsedIds, selectedAncestorIds]);

  const rows = useMemo(
    () => buildLayerTreeRows(project, effectiveCollapsedIds),
    [project, effectiveCollapsedIds],
  );
  const allContainerIds = useMemo(() => containerIds(project.items), [project.items]);

  useEffect(() => {
    if (editingId) inputRef.current?.select();
  }, [editingId]);

  function selectLayer(item: CanvasItem) {
    if (item.kind === "frame") setSelectedFrame(item.id);
    select([item.id]);
  }

  function startRename(item: CanvasItem) {
    setEditingId(item.id);
    setDraftName(getLayerDisplayName(item));
  }

  function commitRename() {
    if (!editingId) return;
    renameItem(editingId, draftName);
    setEditingId(null);
  }

  function onRowKeyDown(event: KeyboardEvent<HTMLButtonElement>, item: CanvasItem) {
    if (event.key === "Enter") {
      event.preventDefault();
      startRename(item);
    }
  }

  function collapseLayers() {
    const next = new Set(allContainerIds);
    for (const id of selectedAncestorIds) next.delete(id);
    setCollapsedIds(next);
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-[#1d1d1d] text-zinc-100">
      <div className="flex h-9 shrink-0 items-center justify-between border-b border-zinc-800 px-3">
        <div className="flex min-w-0 items-center gap-2">
          <Layers size={14} className="text-zinc-400" />
          <h2 className="truncate text-xs font-semibold">Layers</h2>
          <span className="rounded bg-[#2a2a2a] px-1.5 py-0.5 text-[10px] text-zinc-500">
            {project.items.length}
          </span>
        </div>
        <button
          type="button"
          className="h-6 rounded px-1.5 text-[10px] font-medium text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          title="Collapse layers"
          onClick={collapseLayers}
        >
          Collapse
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto py-1">
        {rows.map(({ item, depth, hasChildren, ancestorIds }) => {
          const selected = selectedIds.has(item.id);
          const collapsed = effectiveCollapsedIds.has(item.id);
          const hidden = item.visible === false;
          const locked = item.locked || ancestorIds.some((id) => project.items.find((candidate) => candidate.id === id)?.locked);

          return (
            <div
              key={item.id}
              className={cn(
                "group grid h-7 grid-cols-[auto_1fr_auto] items-center gap-1 px-1 text-[11px]",
                selected ? "bg-sky-500/18 text-sky-100" : "text-zinc-300 hover:bg-zinc-800/80",
                hidden && !selected && "text-zinc-600",
                locked && !selected && "text-zinc-500",
              )}
              data-testid={`layer-row-${item.id}`}
            >
              <span className="flex size-4 items-center justify-center" style={{ marginLeft: 4 + depth * 14 }}>
                {hasChildren ? (
                  <button
                    type="button"
                    className="flex size-4 items-center justify-center rounded text-zinc-500 hover:bg-zinc-700 hover:text-zinc-100"
                    title={collapsed ? "Expand layer" : "Collapse layer"}
                    onClick={() => {
                      setCollapsedIds((current) => {
                        const next = new Set(current);
                        if (next.has(item.id)) next.delete(item.id);
                        else next.add(item.id);
                        return next;
                      });
                    }}
                  >
                    {collapsed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
                  </button>
                ) : null}
              </span>
              <button
                type="button"
                className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-1.5 text-left"
                title={getLayerDisplayName(item)}
                onClick={() => selectLayer(item)}
                onDoubleClick={() => startRename(item)}
                onKeyDown={(event) => onRowKeyDown(event, item)}
              >
                <LayerIcon item={item} />
                {editingId === item.id ? (
                  <input
                    ref={inputRef}
                    className="h-5 min-w-0 rounded-sm border border-sky-500 bg-[#2b2b2b] px-1 text-[11px] text-zinc-100 outline-none"
                    value={draftName}
                    onChange={(event) => setDraftName(event.target.value)}
                    onBlur={commitRename}
                    onClick={(event) => event.stopPropagation()}
                    onKeyDown={(event) => {
                      event.stopPropagation();
                      if (event.key === "Enter") commitRename();
                      if (event.key === "Escape") setEditingId(null);
                    }}
                  />
                ) : (
                  <span className="min-w-0 truncate">{getLayerDisplayName(item)}</span>
                )}
              </button>

              <div className="flex items-center gap-0.5 pr-1 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 data-[active=true]:opacity-100" data-active={hidden || locked || selected}>
                <button
                  type="button"
                  className="flex size-6 items-center justify-center rounded text-zinc-500 hover:bg-zinc-700 hover:text-zinc-100"
                  title={hidden ? "Show layer" : "Hide layer"}
                  onClick={() => toggleItemVisible(item.id)}
                >
                  {hidden ? <EyeOff size={13} /> : <Eye size={13} />}
                </button>
                <button
                  type="button"
                  className="flex size-6 items-center justify-center rounded text-zinc-500 hover:bg-zinc-700 hover:text-zinc-100"
                  title={item.locked ? "Unlock layer" : "Lock layer"}
                  onClick={() => toggleItemLocked(item.id)}
                >
                  {locked ? <Lock size={13} /> : <Unlock size={13} />}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
