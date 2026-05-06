"use client";

import { Eye, EyeOff, Lock, MoreVertical, Pause, Play, SkipBack, SkipForward, SlidersHorizontal, Unlock, Volume2, VolumeX } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent } from "react";
import { MenuItem, Popover, ToolButton } from "./EditorControls";
import { Waveform } from "./Waveform";
import { useEditorStore } from "@/lib/editor/store";
import type { CanvasItemKind, TimelineTrack } from "@/lib/editor/types";
import { cn } from "@/lib/utils";

const PIXELS_PER_SECOND = 116;
const TRACK_ROW_HEIGHT = 56;
const TRACK_ROW_GAP = 8;

const KIND_LABELS: Record<CanvasItemKind, string> = {
  video: "Video",
  image: "Image",
  audio: "Audio",
  text: "Text",
  frame: "Canvas",
  shape: "Shape",
  boolean: "Boolean",
  section: "Section",
  group: "Group",
};

type TimelineRow = {
  id: string;
  label: string;
  track: TimelineTrack;
  itemIds: string[];
};

type ClipDragState = {
  pointerId: number;
  startX: number;
  itemIds: string[];
  originStarts: Map<string, number>;
  hasMoved: boolean;
  duplicateOnMove: boolean;
  historyPushed: boolean;
};

type ResizeDragState = {
  pointerId: number;
  startY: number;
  startHeight: number;
};

type TimelineProps = {
  height: number;
  onResizeHeight: (height: number) => void;
};

const MIN_TIMELINE_HEIGHT = 180;
const MAX_TIMELINE_HEIGHT = 460;

export function Timeline({ height, onResizeHeight }: TimelineProps) {
  const [timelineMenuOpen, setTimelineMenuOpen] = useState(false);
  const [trackMenuId, setTrackMenuId] = useState<string | null>(null);
  const [scrubbing, setScrubbing] = useState(false);
  const [clipDrag, setClipDrag] = useState<ClipDragState | null>(null);
  const [resizeDrag, setResizeDrag] = useState<ResizeDragState | null>(null);
  const timelineScaleRef = useRef<HTMLDivElement>(null);
  const suppressClipClickRef = useRef(false);
  const scrubFrameRef = useRef<number | null>(null);
  const pendingPlayheadRef = useRef(0);
  const project = useEditorStore((state) => state.project);
  const playhead = useEditorStore((state) => state.playhead);
  const playing = useEditorStore((state) => state.playing);
  const setPlayhead = useEditorStore((state) => state.setPlayhead);
  const setPlaying = useEditorStore((state) => state.setPlaying);
  const select = useEditorStore((state) => state.select);
  const selectAllItems = useEditorStore((state) => state.selectAllItems);
  const setSelectedTrack = useEditorStore((state) => state.setSelectedTrack);
  const selectedTrackId = useEditorStore((state) => state.selectedTrackId);
  const selectedItemIds = useEditorStore((state) => state.selectedItemIds);
  const duplicateItems = useEditorStore((state) => state.duplicateItems);
  const pushHistory = useEditorStore((state) => state.pushHistory);
  const updateItem = useEditorStore((state) => state.updateItem);
  const updateTrack = useEditorStore((state) => state.updateTrack);
  const itemsById = useMemo(
    () => new Map(project.items.map((item) => [item.id, item])),
    [project.items],
  );
  const timelineRows = useMemo<TimelineRow[]>(
    () =>
      project.tracks.flatMap((track, trackIndex) => {
        const itemIdsByKind = new Map<CanvasItemKind, string[]>();
        const kindOrder: CanvasItemKind[] = [];

        for (const itemId of track.itemIds) {
          const item = itemsById.get(itemId);
          if (!item) continue;
          const existingIds = itemIdsByKind.get(item.kind);
          if (existingIds) {
            existingIds.push(item.id);
          } else {
            kindOrder.push(item.kind);
            itemIdsByKind.set(item.kind, [item.id]);
          }
        }

        if (kindOrder.length <= 1) {
          return [{
            id: `${track.id}:main`,
            label: track.name || `Track ${trackIndex + 1}`,
            track,
            itemIds: track.itemIds,
          }];
        }

        return kindOrder.map((kind) => ({
          id: `${track.id}:${kind}`,
          label: KIND_LABELS[kind],
          track,
          itemIds: itemIdsByKind.get(kind) ?? [],
        }));
      }),
    [itemsById, project.tracks],
  );
  const timelineContentHeight = Math.max(
    0,
    timelineRows.length * TRACK_ROW_HEIGHT + Math.max(0, timelineRows.length - 1) * TRACK_ROW_GAP,
  );
  const timelineWidth = Math.max(980, project.duration * PIXELS_PER_SECOND);
  const clampTimelineHeight = useCallback((nextHeight: number) => {
    const viewportLimit = typeof window === "undefined" ? MAX_TIMELINE_HEIGHT : window.innerHeight - 180;
    return Math.min(Math.max(nextHeight, MIN_TIMELINE_HEIGHT), Math.max(MIN_TIMELINE_HEIGHT, Math.min(MAX_TIMELINE_HEIGHT, viewportLimit)));
  }, []);

  const startTimelineResize = useCallback((event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setResizeDrag({
      pointerId: event.pointerId,
      startY: event.clientY,
      startHeight: height,
    });
  }, [height]);

  const moveTimelineResize = useCallback((event: PointerEvent<HTMLDivElement>) => {
    if (!resizeDrag || resizeDrag.pointerId !== event.pointerId) return;
    event.preventDefault();
    onResizeHeight(clampTimelineHeight(resizeDrag.startHeight + resizeDrag.startY - event.clientY));
  }, [clampTimelineHeight, onResizeHeight, resizeDrag]);

  const stopTimelineResize = useCallback((event: PointerEvent<HTMLDivElement>) => {
    if (!resizeDrag || resizeDrag.pointerId !== event.pointerId) return;
    event.preventDefault();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    setResizeDrag(null);
  }, [resizeDrag]);

  const queuePlayheadUpdate = useCallback((seconds: number) => {
    pendingPlayheadRef.current = seconds;
    if (scrubFrameRef.current !== null) return;
    scrubFrameRef.current = requestAnimationFrame(() => {
      scrubFrameRef.current = null;
      setPlayhead(pendingPlayheadRef.current);
    });
  }, [setPlayhead]);

  const seekFromClientX = useCallback((clientX: number) => {
    const scale = timelineScaleRef.current;
    if (!scale) return;
    const rect = scale.getBoundingClientRect();
    const x = Math.max(0, Math.min(timelineWidth, clientX - rect.left));
    queuePlayheadUpdate(x / PIXELS_PER_SECOND);
  }, [queuePlayheadUpdate, timelineWidth]);

  const startScrub = useCallback((event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setPlaying(false);
    setScrubbing(true);
    seekFromClientX(event.clientX);
  }, [seekFromClientX, setPlaying]);

  const moveScrub = useCallback((event: PointerEvent<HTMLElement>) => {
    if (!scrubbing) return;
    event.preventDefault();
    seekFromClientX(event.clientX);
  }, [scrubbing, seekFromClientX]);

  const stopScrub = useCallback((event: PointerEvent<HTMLElement>) => {
    if (!scrubbing) return;
    event.preventDefault();
    setScrubbing(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    seekFromClientX(event.clientX);
  }, [scrubbing, seekFromClientX]);

  const startClipDrag = useCallback((event: PointerEvent<HTMLButtonElement>, itemId: string) => {
    if (event.button !== 0) return;
    const item = itemsById.get(itemId);
    if (!item || item.kind === "frame" || item.kind === "section" || item.kind === "group") return;

    event.preventDefault();
    event.stopPropagation();

    const selectedIds = selectedItemIds.includes(itemId)
      ? selectedItemIds.filter((id) => {
        const selectedItem = itemsById.get(id);
        return selectedItem && selectedItem.kind !== "frame" && selectedItem.kind !== "section" && selectedItem.kind !== "group";
      })
      : [itemId];
    select(selectedIds);

    const originItemsById = new Map(project.items.map((candidate) => [candidate.id, candidate]));
    const originStarts = new Map(
      selectedIds
        .map((id) => {
          const dragItem = originItemsById.get(id);
          return dragItem ? ([id, dragItem.start] as const) : null;
        })
        .filter((entry): entry is readonly [string, number] => Boolean(entry)),
    );
    if (!originStarts.size) return;

    event.currentTarget.setPointerCapture(event.pointerId);
    setClipDrag({
      pointerId: event.pointerId,
      startX: event.clientX,
      itemIds: selectedIds,
      originStarts,
      hasMoved: false,
      duplicateOnMove: event.altKey,
      historyPushed: false,
    });
  }, [itemsById, project.items, select, selectedItemIds]);

  const moveClipDrag = useCallback((event: PointerEvent<HTMLButtonElement>) => {
    if (!clipDrag || clipDrag.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();

    const hasMoved = clipDrag.hasMoved || Math.abs(event.clientX - clipDrag.startX) > 3;
    if (!hasMoved) return;

    let drag = clipDrag;
    if (drag.duplicateOnMove) {
      const clonedIds = duplicateItems(drag.itemIds, 0);
      const clonedItemsById = new Map(useEditorStore.getState().project.items.map((candidate) => [candidate.id, candidate]));
      const originStarts = new Map(
        clonedIds
          .map((id) => {
            const dragItem = clonedItemsById.get(id);
            return dragItem ? ([id, dragItem.start] as const) : null;
          })
          .filter((entry): entry is readonly [string, number] => Boolean(entry)),
      );
      if (!originStarts.size) {
        setClipDrag(null);
        return;
      }
      drag = {
        ...drag,
        itemIds: clonedIds,
        originStarts,
        duplicateOnMove: false,
        historyPushed: true,
      };
    } else if (!drag.historyPushed) {
      pushHistory();
      drag = { ...drag, historyPushed: true };
    }

    const rawDeltaSeconds = (event.clientX - drag.startX) / PIXELS_PER_SECOND;
    const earliestStart = Math.min(...Array.from(drag.originStarts.values()));
    const deltaSeconds = Math.max(rawDeltaSeconds, -earliestStart);

    for (const [id, originStart] of drag.originStarts) {
      updateItem(id, { start: Math.max(0, originStart + deltaSeconds) }, false);
    }
    setClipDrag({ ...drag, hasMoved });
  }, [clipDrag, duplicateItems, pushHistory, updateItem]);

  const stopClipDrag = useCallback((event: PointerEvent<HTMLButtonElement>) => {
    if (!clipDrag || clipDrag.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    suppressClipClickRef.current = clipDrag.hasMoved;
    if (!clipDrag.hasMoved) {
      select(clipDrag.itemIds);
    }
    setClipDrag(null);
  }, [clipDrag, select]);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const startedAt = performance.now();
    const initialPlayhead = useEditorStore.getState().playhead;
    const tick = (now: number) => {
      const next = initialPlayhead + (now - startedAt) / 1000;
      if (next >= project.duration) {
        setPlayhead(project.duration);
        setPlaying(false);
        return;
      }
      setPlayhead(next);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, project.duration, setPlayhead, setPlaying]);

  useEffect(() => () => {
    if (scrubFrameRef.current !== null) {
      cancelAnimationFrame(scrubFrameRef.current);
    }
  }, []);

  return (
    <section
      className={cn(
        "relative grid shrink-0 grid-cols-[1fr] border-t border-zinc-800 bg-[#1a1a1a]",
        resizeDrag && "select-none cursor-ns-resize",
      )}
      style={{ height }}
    >
      <div
        className="absolute inset-x-0 top-0 z-50 h-2 -translate-y-1 cursor-ns-resize touch-none"
        title="Resize timeline"
        aria-label="Resize timeline"
        role="separator"
        aria-orientation="horizontal"
        data-testid="timeline-resize-handle"
        onPointerDown={startTimelineResize}
        onPointerMove={moveTimelineResize}
        onPointerUp={stopTimelineResize}
        onPointerCancel={stopTimelineResize}
      >
        <div className="mx-auto mt-[3px] h-px w-16 rounded-full bg-zinc-600 opacity-0 transition-opacity hover:opacity-100" />
      </div>
      <div className="grid min-h-0 grid-cols-[240px_minmax(0,1fr)]">
        <div className="border-r border-zinc-800">
          <div className="flex h-9 items-center gap-1 border-b border-zinc-800 px-3">
            <ToolButton title="Start" onClick={() => setPlayhead(0)}>
              <SkipBack size={14} />
            </ToolButton>
            <ToolButton title={playing ? "Pause" : "Play"} onClick={() => setPlaying(!playing)}>
              {playing ? <Pause size={14} /> : <Play size={14} />}
            </ToolButton>
            <ToolButton title="End" onClick={() => setPlayhead(project.duration)}>
              <SkipForward size={14} />
            </ToolButton>
            <div className="relative ml-auto">
              <ToolButton title="Timeline menu" onClick={() => setTimelineMenuOpen((open) => !open)}>
                <MoreVertical size={14} />
              </ToolButton>
              {timelineMenuOpen ? (
                <Popover align="right" onClose={() => setTimelineMenuOpen(false)}>
                  <MenuItem onClick={() => { setPlayhead(0); setTimelineMenuOpen(false); }}>Jump to start</MenuItem>
                  <MenuItem onClick={() => { setPlayhead(project.duration); setTimelineMenuOpen(false); }}>Jump to end</MenuItem>
                  <MenuItem onClick={() => { selectAllItems(); setTimelineMenuOpen(false); }}>Select all clips</MenuItem>
                  <MenuItem onClick={() => { select([]); setTimelineMenuOpen(false); }}>Clear selection</MenuItem>
                </Popover>
              ) : null}
            </div>
          </div>
          <div className="scrollbar-hidden h-[calc(100%-2.25rem)] overflow-y-auto px-3 py-3 text-xs text-zinc-400">
            <div style={{ height: timelineContentHeight }}>
              {timelineRows.map((row) => (
              <div
                key={row.id}
                className={cn(
                  "mb-2 flex items-center justify-between gap-2 rounded px-1 text-left last:mb-0",
                  selectedTrackId === row.track.id && "bg-zinc-800/60 text-zinc-100",
                  row.track.visible === false && "opacity-45",
                )}
                style={{ height: TRACK_ROW_HEIGHT }}
              >
                <button type="button" className="min-w-0 flex-1 truncate text-left" onClick={() => setSelectedTrack(row.track.id)}>
                  {row.label}
                </button>
                <div className="relative">
                  <ToolButton title="Track settings" onClick={() => setTrackMenuId(trackMenuId === row.id ? null : row.id)}>
                    <SlidersHorizontal size={13} />
                  </ToolButton>
                  {trackMenuId === row.id ? (
                    <Popover align="right" onClose={() => setTrackMenuId(null)}>
                      <MenuItem onClick={() => updateTrack(row.track.id, { visible: row.track.visible === false })}>
                        <span>Visible</span>
                        {row.track.visible === false ? <EyeOff size={13} /> : <Eye size={13} />}
                      </MenuItem>
                      <MenuItem onClick={() => updateTrack(row.track.id, { locked: !row.track.locked })}>
                        <span>Locked</span>
                        {row.track.locked ? <Lock size={13} /> : <Unlock size={13} />}
                      </MenuItem>
                      <MenuItem onClick={() => updateTrack(row.track.id, { muted: !row.track.muted })}>
                        <span>Muted</span>
                        {row.track.muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
                      </MenuItem>
                    </Popover>
                  ) : null}
                </div>
              </div>
            ))}
            </div>
          </div>
        </div>

        <div className={cn("scrollbar-hidden relative min-w-0 overflow-auto", scrubbing && "select-none cursor-ew-resize")}>
          <div ref={timelineScaleRef} className="relative min-w-[980px]" style={{ width: `${timelineWidth}px` }}>
            <div
              className="sticky top-0 z-10 flex h-9 touch-none select-none border-b border-zinc-800 bg-[#1a1a1a] text-[10px] text-zinc-600"
              onPointerDown={startScrub}
              onPointerMove={moveScrub}
              onPointerUp={stopScrub}
              onPointerCancel={stopScrub}
              data-testid="timeline-ruler"
            >
              {Array.from({ length: Math.ceil(project.duration) + 1 }, (_, second) => (
                <button
                  key={second}
                  className="relative h-9 cursor-ew-resize border-l border-zinc-800/80 text-left"
                  style={{ width: PIXELS_PER_SECOND }}
                  tabIndex={-1}
                >
                  <span className="absolute left-1 top-1 font-mono">
                    00:{String(second).padStart(2, "0")}
                  </span>
                  <span className="absolute bottom-0 left-1/2 h-2 w-px bg-zinc-700" />
                </button>
              ))}
            </div>

            <div
              className="absolute bottom-0 top-0 z-30 w-5 -translate-x-1/2 touch-none cursor-ew-resize select-none"
              style={{ left: `${playhead * PIXELS_PER_SECOND}px` }}
              onPointerDown={startScrub}
              onPointerMove={moveScrub}
              onPointerUp={stopScrub}
              onPointerCancel={stopScrub}
              data-testid="timeline-playhead"
            >
              <span className="pointer-events-none absolute bottom-0 left-1/2 top-0 w-px -translate-x-1/2 bg-sky-400" />
              <span className="pointer-events-none absolute left-1/2 top-0 h-2 w-2 -translate-x-1/2 rotate-45 bg-sky-400" />
            </div>

            <div className="px-0 py-3" style={{ height: timelineContentHeight + 24 }}>
              {timelineRows.map((row) => (
                <div key={row.id} className="relative mb-2 border-y border-zinc-900/80 last:mb-0" style={{ height: TRACK_ROW_HEIGHT }}>
                  {row.itemIds
                    .map((id) => project.items.find((item) => item.id === id))
                    .filter(Boolean)
                    .map((item) => {
                      if (!item) return null;
                      const asset = project.assets.find((candidate) => candidate.id === item.assetId);
                      return (
                        <button
                          key={item.id}
                          className={cn(
                            "absolute top-1 h-11 overflow-hidden rounded-[3px] border px-2 text-left text-[11px] font-medium",
                            selectedItemIds.includes(item.id)
                              ? "border-sky-400 bg-sky-600 text-white"
                              : "border-blue-500/50 bg-blue-600/75 text-blue-50",
                            item.kind === "frame" && "border-dashed border-zinc-700 bg-zinc-900 text-zinc-500",
                            item.kind === "shape" && "border-cyan-400/70 bg-cyan-600/70 text-white",
                            item.kind === "boolean" && "border-cyan-300/70 bg-cyan-800/80 text-cyan-50",
                            item.kind === "section" && "border-dashed border-zinc-700 bg-transparent text-zinc-500",
                            item.kind === "group" && "border-dashed border-sky-600/70 bg-sky-950/40 text-sky-200",
                            (item.visible === false || row.track.visible === false) && "opacity-40",
                            row.track.locked && "cursor-not-allowed",
                          )}
                          style={{
                            left: `${item.start * PIXELS_PER_SECOND}px`,
                            width: `${Math.max(32, item.duration * PIXELS_PER_SECOND)}px`,
                          }}
                          data-testid={`timeline-clip-${item.id}`}
                          disabled={row.track.locked}
                          onClick={() => {
                            if (suppressClipClickRef.current) {
                              suppressClipClickRef.current = false;
                              return;
                            }
                            select([item.id]);
                          }}
                          onPointerDown={(event) => startClipDrag(event, item.id)}
                          onPointerMove={moveClipDrag}
                          onPointerUp={stopClipDrag}
                          onPointerCancel={stopClipDrag}
                          onDoubleClick={() => {
                            const duration = window.prompt("Duration in seconds", String(item.duration));
                            if (duration) updateItem(item.id, { duration: Math.max(0.2, Number(duration)) });
                          }}
                        >
                          <span className="relative z-10 block truncate drop-shadow-sm">
                            {item.kind === "text" ? item.text : asset?.name ?? item.kind}
                          </span>
                          {(item.kind === "audio" || item.kind === "video") && asset ? (
                            <Waveform
                              values={asset.waveform}
                              seed={asset.id}
                              bars={64}
                              className="absolute inset-x-2 bottom-1 top-[18px] opacity-95"
                              barClassName={selectedItemIds.includes(item.id) ? "bg-white" : "bg-sky-100"}
                            />
                          ) : item.kind !== "frame" && item.kind !== "section" && item.kind !== "group" ? (
                            <span className="absolute inset-x-2 bottom-2 h-4 opacity-70 [background:linear-gradient(90deg,rgba(255,255,255,.15)_20%,transparent_20%,transparent_40%,rgba(255,255,255,.2)_40%,rgba(255,255,255,.2)_60%,transparent_60%)] [background-size:18px_100%]" />
                          ) : null}
                        </button>
                      );
                    })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
