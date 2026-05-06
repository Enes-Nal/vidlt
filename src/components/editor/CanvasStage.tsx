"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Crop, Frame, Grid3X3, MousePointer2, Scissors, Square, Type, WandSparkles } from "lucide-react";
import { MenuItem, Popover, ToolButton } from "./EditorControls";
import { Waveform } from "./Waveform";
import { getBooleanChildren, getBooleanPathParts, itemRectPath } from "@/lib/editor/boolean-geometry";
import { createFrameItem, createShapeItem, createTextItem, findFrameAtPoint, getEffectiveAudioVolume, getItemGlobalBounds, getSelectedFrame } from "@/lib/editor/project";
import { fontFamilyStack, loadGoogleFonts } from "@/lib/editor/fonts";
import { snapMove, snapResize, type SnapGuide } from "@/lib/editor/snapping";
import { useEditorStore } from "@/lib/editor/store";
import type { CanvasItem } from "@/lib/editor/types";
import { fileToAsset } from "@/lib/media/probe";
import { cn } from "@/lib/utils";

type DragState =
  | { mode: "pan"; startX: number; startY: number; viewportX: number; viewportY: number }
  | { mode: "move"; itemId: string; startX: number; startY: number; itemX: number; itemY: number }
  | {
      mode: "resize";
      itemId: string;
      handle: ResizeHandle;
      startX: number;
      startY: number;
      itemX: number;
      itemY: number;
      width: number;
      height: number;
    }
  | {
      mode: "select";
      startX: number;
      startY: number;
      currentX: number;
      currentY: number;
      additive: boolean;
      initialIds: string[];
      clickIds: string[];
      hasMoved: boolean;
      stageLeft: number;
      stageTop: number;
    };

type ResizeHandle = "nw" | "n" | "ne" | "w" | "e" | "sw" | "s" | "se";

const resizeHandles: Array<{
  handle: ResizeHandle;
  label: string;
  className: string;
  cursor: string;
}> = [
  {
    handle: "nw",
    label: "Resize from top left",
    className: "left-0 top-0 -translate-x-1/2 -translate-y-1/2",
    cursor: "cursor-nwse-resize",
  },
  {
    handle: "n",
    label: "Resize from top",
    className: "left-1/2 top-0 -translate-x-1/2 -translate-y-1/2",
    cursor: "cursor-ns-resize",
  },
  {
    handle: "ne",
    label: "Resize from top right",
    className: "right-0 top-0 translate-x-1/2 -translate-y-1/2",
    cursor: "cursor-nesw-resize",
  },
  {
    handle: "w",
    label: "Resize from left",
    className: "left-0 top-1/2 -translate-x-1/2 -translate-y-1/2",
    cursor: "cursor-ew-resize",
  },
  {
    handle: "e",
    label: "Resize from right",
    className: "right-0 top-1/2 translate-x-1/2 -translate-y-1/2",
    cursor: "cursor-ew-resize",
  },
  {
    handle: "sw",
    label: "Resize from bottom left",
    className: "bottom-0 left-0 -translate-x-1/2 translate-y-1/2",
    cursor: "cursor-nesw-resize",
  },
  {
    handle: "s",
    label: "Resize from bottom",
    className: "bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2",
    cursor: "cursor-ns-resize",
  },
  {
    handle: "se",
    label: "Resize from bottom right",
    className: "bottom-0 right-0 translate-x-1/2 translate-y-1/2",
    cursor: "cursor-nwse-resize",
  },
];

function getResizePatch(
  drag: Extract<DragState, { mode: "resize" }>,
  dx: number,
  dy: number,
  options: { constrainProportions?: boolean; fromCenter?: boolean } = {},
): Partial<CanvasItem> {
  const minWidth = 48;
  const minHeight = 36;
  const horizontalDirection = drag.handle.includes("e") ? 1 : drag.handle.includes("w") ? -1 : 0;
  const verticalDirection = drag.handle.includes("s") ? 1 : drag.handle.includes("n") ? -1 : 0;

  if (options.constrainProportions) {
    const proposedWidth = horizontalDirection ? drag.width + dx * horizontalDirection * (options.fromCenter ? 2 : 1) : drag.width;
    const proposedHeight = verticalDirection ? drag.height + dy * verticalDirection * (options.fromCenter ? 2 : 1) : drag.height;
    const widthScale = proposedWidth / Math.max(1, drag.width);
    const heightScale = proposedHeight / Math.max(1, drag.height);
    const scaleSource =
      horizontalDirection && verticalDirection
        ? Math.abs(widthScale - 1) >= Math.abs(heightScale - 1)
          ? widthScale
          : heightScale
        : horizontalDirection
          ? widthScale
          : heightScale;
    const minScale = Math.max(minWidth / Math.max(1, drag.width), minHeight / Math.max(1, drag.height));
    const scale = Math.max(minScale, scaleSource || 1);
    const width = drag.width * scale;
    const height = drag.height * scale;

    if (options.fromCenter) {
      return {
        x: drag.itemX + (drag.width - width) / 2,
        y: drag.itemY + (drag.height - height) / 2,
        width,
        height,
      };
    }

    return {
      x: drag.handle.includes("w") ? drag.itemX + drag.width - width : drag.itemX,
      y: drag.handle.includes("n") ? drag.itemY + drag.height - height : drag.itemY,
      width,
      height,
    };
  }

  const patch: Partial<CanvasItem> = {};

  if (options.fromCenter) {
    const width = Math.max(minWidth, drag.width + dx * horizontalDirection * 2);
    const height = Math.max(minHeight, drag.height + dy * verticalDirection * 2);
    if (horizontalDirection) {
      patch.x = drag.itemX + (drag.width - width) / 2;
      patch.width = width;
    }
    if (verticalDirection) {
      patch.y = drag.itemY + (drag.height - height) / 2;
      patch.height = height;
    }
    return patch;
  }

  if (drag.handle.includes("e")) {
    patch.width = Math.max(minWidth, drag.width + dx);
  }
  if (drag.handle.includes("s")) {
    patch.height = Math.max(minHeight, drag.height + dy);
  }
  if (drag.handle.includes("w")) {
    const width = Math.max(minWidth, drag.width - dx);
    patch.x = drag.itemX + drag.width - width;
    patch.width = width;
  }
  if (drag.handle.includes("n")) {
    const height = Math.max(minHeight, drag.height - dy);
    patch.y = drag.itemY + drag.height - height;
    patch.height = height;
  }

  return patch;
}

function intersectionPath(items: CanvasItem[]) {
  if (!items.length) return "";
  const left = Math.max(...items.map((item) => item.x));
  const top = Math.max(...items.map((item) => item.y));
  const right = Math.min(...items.map((item) => item.x + item.width));
  const bottom = Math.min(...items.map((item) => item.y + item.height));
  if (right <= left || bottom <= top) return "";
  return `M ${left} ${top} H ${right} V ${bottom} H ${left} Z`;
}

function SmartGuideLine({ guide }: { guide: SnapGuide }) {
  const start = Math.min(guide.start, guide.end) - 24;
  const length = Math.abs(guide.end - guide.start) + 48;

  return (
    <div
      className="pointer-events-none absolute z-[999] bg-fuchsia-400 shadow-[0_0_0_1px_rgba(244,114,182,0.25)]"
      data-testid={`smart-guide-${guide.axis}`}
      style={
        guide.axis === "x"
          ? { left: guide.position, top: start, width: 1, height: length }
          : { top: guide.position, left: start, height: 1, width: length }
      }
    />
  );
}

function CanvasNode({
  item,
  selected,
  children,
  contentHidden,
  onPointerDown,
  onResizePointerDown,
}: {
  item: CanvasItem;
  selected: boolean;
  children?: React.ReactNode;
  contentHidden?: boolean;
  onPointerDown: (event: React.PointerEvent, item: CanvasItem) => void;
  onResizePointerDown: (event: React.PointerEvent, item: CanvasItem, handle: ResizeHandle) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const textEditorRef = useRef<HTMLDivElement>(null);
  const [editingText, setEditingText] = useState(false);
  const project = useEditorStore((state) => state.project);
  const playhead = useEditorStore((state) => state.playhead);
  const playing = useEditorStore((state) => state.playing);
  const updateItem = useEditorStore((state) => state.updateItem);
  const setSelectedFrame = useEditorStore((state) => state.setSelectedFrame);
  const asset = project.assets.find((candidate) => candidate.id === item.assetId);
  const track = project.tracks.find((candidate) => candidate.itemIds.includes(item.id));
  const active = playhead >= item.start && playhead <= item.start + item.duration;
  const muted = Boolean(item.muted || track?.muted);
  const volume = getEffectiveAudioVolume(project, item);
  const booleanChildren = item.kind === "boolean" ? getBooleanChildren(project, item) : [];
  const booleanPaths = item.kind === "boolean" ? getBooleanPathParts(project, item) : [];

  useEffect(() => {
    if (!editingText) return;
    const editor = textEditorRef.current;
    if (!editor) return;

    editor.focus();
    const selection = window.getSelection();
    const range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
    selection?.removeAllRanges();
    selection?.addRange(range);
  }, [editingText]);

  useEffect(() => {
    const media = item.kind === "audio" ? audioRef.current : videoRef.current;
    if (!media || (item.kind !== "audio" && item.kind !== "video")) return;

    const localTime = Math.max(0, playhead - item.start + item.trimStart);
    const drift = Math.abs(media.currentTime - localTime);

    media.muted = muted;
    media.volume = volume;

    if (!active || !playing || (item.kind === "audio" && muted)) {
      media.pause();
      if (drift > 0.035) media.currentTime = localTime;
      return;
    }

    if (drift > 0.12) media.currentTime = localTime;
    if (media.paused) {
      void media.play().catch(() => {
        useEditorStore.getState().setPlaying(false);
      });
    }
  }, [active, item.kind, item.start, item.trimStart, muted, playhead, playing, volume]);

  const style: React.CSSProperties = {
    left: item.x,
    top: item.y,
    width: item.width,
    height: item.height,
    transform: `rotate(${item.rotation}deg)`,
    zIndex: item.zIndex,
    opacity: item.opacity,
    borderRadius: item.radius ?? 0,
  };

  function commitText() {
    const nextText = textEditorRef.current?.textContent ?? "";
    if (nextText !== item.text) updateItem(item.id, { text: nextText });
    setEditingText(false);
  }

  function cancelTextEdit() {
    if (textEditorRef.current) textEditorRef.current.textContent = item.text ?? "";
    setEditingText(false);
  }

  function startTextEdit() {
    setEditingText(true);
  }

  const textStyle: React.CSSProperties = {
    alignItems: "center",
    background: item.backgroundColor && item.backgroundColor !== "transparent" ? item.backgroundColor : undefined,
    color: item.color,
    fontFamily: fontFamilyStack(item.fontFamily),
    fontSize: item.fontSize,
    fontStyle: item.fontStyle ?? "normal",
    fontWeight: item.fontWeight,
    justifyContent:
      item.textAlign === "center"
        ? "center"
        : item.textAlign === "right"
          ? "flex-end"
          : undefined,
    letterSpacing: item.letterSpacing,
    lineHeight: item.lineHeight ?? 1.05,
    textAlign: item.textAlign ?? "left",
    textDecoration: item.textDecoration ?? "none",
    textShadow: item.textShadow === "soft" ? "0 6px 18px rgba(0,0,0,.38)" : item.textShadow ?? "none",
    textTransform: item.textTransform ?? "none",
  };

  return (
    <div
      data-testid={`canvas-node-${item.id}`}
      className={cn(
        "absolute select-none border",
        item.kind !== "text" && "bg-zinc-900 shadow-[0_18px_50px_rgba(0,0,0,0.35)]",
        item.kind === "text"
          ? selected
            ? "border-sky-400 ring-1 ring-sky-400"
            : "border-transparent"
          : selected
            ? "border-sky-400 ring-1 ring-sky-400"
            : "border-zinc-700 hover:border-zinc-500",
        item.kind === "frame" && "bg-transparent shadow-none",
        item.kind === "section" && "bg-transparent shadow-none border-dashed",
        item.kind === "section" && !selected && "border-transparent hover:border-zinc-600/70",
        item.kind === "group" && "bg-transparent shadow-none border-dashed",
        item.kind === "group" && !selected && "border-transparent hover:border-sky-500/50",
        item.kind === "shape" && "border-sky-500/40",
        item.kind === "boolean" && "border-cyan-400/50 bg-transparent",
        !active && item.kind !== "frame" && "opacity-45",
      )}
      style={style}
      onPointerDown={(event) => onPointerDown(event, item)}
      onDoubleClick={() => {
        if (item.kind === "text") {
          startTextEdit();
        }
        if (item.kind === "frame") setSelectedFrame(item.id);
      }}
    >
      <div
        className={cn(
          "absolute inset-0",
          item.kind === "frame" && item.clipContent !== false ? "overflow-hidden" : "overflow-visible",
          item.kind !== "frame" && item.kind !== "section" && item.kind !== "group" && "overflow-hidden",
        )}
        style={{ borderRadius: item.radius ?? 0 }}
      >
      {item.kind === "frame" ? (
        <>
          <div
            className="absolute inset-0"
            style={{
              background: item.fill,
              borderRadius: item.radius ?? 0,
              border: item.stroke?.enabled
                ? `${item.stroke.width}px ${item.stroke.style ?? "solid"} ${item.stroke.color}`
                : undefined,
            }}
          />
          <div className="pointer-events-none absolute left-2 top-1 z-10 flex max-w-[calc(100%-1rem)] items-center justify-between gap-3 bg-zinc-900/90 px-2 py-1 text-[11px] font-medium text-zinc-400">
            <span className="truncate pr-3">{project.selectedFrameId === item.id ? "ACTIVE SCENE" : item.name ?? "Scene"}</span>
            <span>
                {Math.round(item.width)} x {Math.round(item.height)}
              </span>
            </div>
        </>
        ) : null}

        {item.kind === "section" ? (
          <div className="pointer-events-none absolute left-2 top-1 z-10 bg-zinc-900/90 px-2 py-1 text-[11px] font-medium text-zinc-500">
            {item.name ?? "Section"}
          </div>
        ) : null}

        {item.kind === "group" && selected ? (
          <div className="pointer-events-none absolute left-2 top-1 z-10 bg-zinc-900/90 px-2 py-1 text-[11px] font-medium text-sky-300">
            {item.name ?? "Group"}
          </div>
        ) : null}

        {item.kind === "image" && asset?.objectUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={asset.objectUrl}
            alt={asset.name}
            className="h-full w-full"
            style={{ objectFit: item.fit ?? "cover" }}
            draggable={false}
          />
        ) : null}

        {item.kind === "video" && asset?.objectUrl ? (
          <video
            ref={videoRef}
            data-video-item={item.id}
            src={asset.objectUrl}
            poster={asset.poster}
            muted={muted}
            playsInline
            preload="auto"
            className="h-full w-full"
            style={{ objectFit: item.fit ?? "cover" }}
          />
        ) : null}

        {item.kind === "shape" ? (
          item.vectorPath ? (
            <svg className="h-full w-full overflow-visible" viewBox={`0 0 ${item.width} ${item.height}`}>
              <path d={item.vectorPath} fill={contentHidden ? "transparent" : item.fill ?? "#38bdf8"} />
            </svg>
          ) : (
            <div
              className="h-full w-full"
              style={{ background: contentHidden ? "transparent" : item.fill ?? "#38bdf8", borderRadius: item.radius ?? 0 }}
            />
          )
        ) : null}

        {item.kind === "boolean" ? (
          <svg className="h-full w-full overflow-visible" viewBox={`0 0 ${item.width} ${item.height}`}>
            <defs>
              <mask id={`bool-mask-${item.id}`}>
                <rect width={item.width} height={item.height} fill="black" />
                {item.booleanOperation === "subtract" ? (
                  <>
                    <path d={booleanPaths[0] ?? ""} fill="white" />
                    {booleanPaths.slice(1).map((path, index) => (
                      <path key={index} d={path} fill="black" />
                    ))}
                  </>
                ) : null}
                {item.booleanOperation === "intersect" ? (
                  <>
                    <rect width={item.width} height={item.height} fill="white" />
                    {booleanPaths.map((path, index) => (
                      <path key={index} d={path} fill="black" fillRule="evenodd" />
                    ))}
                  </>
                ) : null}
              </mask>
            </defs>
            {item.booleanOperation === "subtract" ? (
              <rect width={item.width} height={item.height} fill={item.fill ?? "#38bdf8"} mask={`url(#bool-mask-${item.id})`} />
            ) : item.booleanOperation === "exclude" ? (
              <path d={booleanPaths.join(" ")} fill={item.fill ?? "#38bdf8"} fillRule="evenodd" />
            ) : item.booleanOperation === "intersect" ? (
              <path d={intersectionPath(booleanChildren)} fill={item.fill ?? "#38bdf8"} />
            ) : (
              booleanChildren.map((child) => (
                <path key={child.id} d={itemRectPath(child)} fill={item.fill ?? child.fill ?? "#38bdf8"} />
              ))
            )}
          </svg>
        ) : null}

        {item.kind === "audio" ? (
          <div className="flex h-full flex-col bg-zinc-950">
            {asset?.objectUrl ? (
              <audio ref={audioRef} src={asset.objectUrl} preload="auto" muted={muted} />
            ) : null}
            <div className="flex items-center justify-between border-b border-zinc-800 px-3 py-2 text-xs text-zinc-300">
              <span className="truncate">{asset?.name ?? "Audio"}</span>
            <span>{muted ? "Muted" : `${Math.round(volume * 100)}%`}</span>
            </div>
            <Waveform values={asset?.waveform} seed={asset?.id ?? item.id} className="px-3" barClassName="bg-sky-400" />
          </div>
        ) : null}

        {item.kind === "text" ? (
          editingText ? (
            <div
              ref={textEditorRef}
              role="textbox"
              aria-label="Canvas text"
              contentEditable
              suppressContentEditableWarning
              className="flex h-full w-full items-center whitespace-pre-wrap break-words p-3 leading-none outline-none caret-sky-300"
              style={textStyle}
              onBlur={commitText}
              onKeyDown={(event) => {
                event.stopPropagation();
                if (event.key === "Escape") {
                  event.preventDefault();
                  cancelTextEdit();
                }
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault();
                  commitText();
                }
              }}
              onPointerDown={(event) => event.stopPropagation()}
              onDoubleClick={(event) => event.stopPropagation()}
            >
              {item.text}
            </div>
          ) : (
            <div
              className="flex h-full items-center whitespace-pre-wrap break-words p-3 leading-none"
              style={textStyle}
            >
              {item.text}
            </div>
          )
        ) : null}

        {selected && item.kind !== "text" ? <div className="pointer-events-none absolute inset-0 bg-sky-500/10" /> : null}
        {children}
      </div>

      {selected ? (
        <>
          {resizeHandles.map(({ handle, label, className, cursor }) => (
            <button
              key={handle}
              type="button"
              data-testid={`resize-handle-${handle}`}
              aria-label={label}
              className={cn(
                "absolute z-20 h-4 w-4 rounded-full border-2 border-zinc-950 bg-sky-400 shadow-[0_0_0_1px_rgba(125,211,252,0.75)] transition-transform hover:scale-125",
                className,
                cursor,
              )}
              title={label}
              onPointerDown={(event) => onResizePointerDown(event, item, handle)}
            />
          ))}
        </>
      ) : null}
    </div>
  );
}

export function CanvasStage() {
  const stageRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef(useEditorStore.getState().viewport);
  const [drag, setDrag] = useState<DragState | null>(null);
  const [snapGuides, setSnapGuides] = useState<SnapGuide[]>([]);
  const [cropMenuOpen, setCropMenuOpen] = useState(false);
  const project = useEditorStore((state) => state.project);
  const viewport = useEditorStore((state) => state.viewport);
  const gridVisible = useEditorStore((state) => state.gridVisible);
  const selectedItemIds = useEditorStore((state) => state.selectedItemIds);
  const playhead = useEditorStore((state) => state.playhead);
  const setViewport = useEditorStore((state) => state.setViewport);
  const select = useEditorStore((state) => state.select);
  const updateItem = useEditorStore((state) => state.updateItem);
  const reparentItem = useEditorStore((state) => state.reparentItem);
  const addAssetWithItem = useEditorStore((state) => state.addAssetWithItem);
  const addItem = useEditorStore((state) => state.addItem);
  const setGridVisible = useEditorStore((state) => state.setGridVisible);
  const setSelectedFrame = useEditorStore((state) => state.setSelectedFrame);
  const splitSelected = useEditorStore((state) => state.splitSelected);
  const setSelectedFit = useEditorStore((state) => state.setSelectedFit);
  const upscaleSelected = useEditorStore((state) => state.upscaleSelected);
  const selectedItem = project.items.find((item) => item.id === selectedItemIds[0]);
  const hiddenTrackItemIds = useMemo(
    () => new Set(project.tracks.flatMap((track) => (track.visible === false ? track.itemIds : []))),
    [project.tracks],
  );
  const lockedTrackItemIds = useMemo(
    () => new Set(project.tracks.flatMap((track) => (track.locked ? track.itemIds : []))),
    [project.tracks],
  );
  const canSplit =
    Boolean(selectedItem && selectedItem.kind !== "frame" && selectedItem.kind !== "section") &&
    selectedItem !== undefined &&
    playhead > selectedItem.start + 0.1 &&
    playhead < selectedItem.start + selectedItem.duration - 0.1 &&
    !lockedTrackItemIds.has(selectedItem.id);
  const canCrop = selectedItem?.kind === "image" || selectedItem?.kind === "video";
  const canUpscale = Boolean(selectedItem && !["audio", "frame"].includes(selectedItem.kind));
  const activeFrame = getSelectedFrame(project);

  const sortedItems = useMemo(
    () =>
      project.items
        .filter((item) => item.visible !== false && !hiddenTrackItemIds.has(item.id))
        .sort((a, b) => a.zIndex - b.zIndex),
    [hiddenTrackItemIds, project.items],
  );
  const itemsByParent = useMemo(() => {
    const map = new Map<string, CanvasItem[]>();
    for (const item of sortedItems) {
      const key = item.parentFrameId ?? "__root__";
      map.set(key, [...(map.get(key) ?? []), item]);
    }
    return map;
  }, [sortedItems]);

  function itemInsideActiveScene(kind: "shape" | "text") {
    if (!activeFrame) return kind === "shape" ? createShapeItem({ start: playhead }) : createTextItem({ start: playhead });
    const width = kind === "shape" ? Math.min(360, activeFrame.width * 0.45) : Math.min(560, activeFrame.width * 0.62);
    const height = kind === "shape" ? Math.min(220, activeFrame.height * 0.28) : Math.min(150, activeFrame.height * 0.2);
    const x = (activeFrame.width - width) / 2;
    const y = (activeFrame.height - height) / 2;
    return kind === "shape"
      ? createShapeItem({ parentFrameId: activeFrame.id, x, y, width, height, start: playhead })
      : createTextItem({ parentFrameId: activeFrame.id, x, y, width, height, start: playhead });
  }

  function frameInsideActiveScene() {
    if (!activeFrame) return createFrameItem({ width: 360, height: 240, start: playhead, duration: project.duration });
    const width = Math.min(420, activeFrame.width * 0.5);
    const height = Math.min(280, activeFrame.height * 0.32);
    return createFrameItem({
      name: "Nested frame",
      parentFrameId: activeFrame.id,
      x: (activeFrame.width - width) / 2,
      y: (activeFrame.height - height) / 2,
      width,
      height,
      start: playhead,
      duration: project.duration,
      fill: "transparent",
      zIndex: Math.max(1, ...project.items.map((item) => item.zIndex)) + 1,
    });
  }

  function renderCanvasItem(item: CanvasItem): React.ReactNode {
    const parent = item.parentFrameId ? project.items.find((candidate) => candidate.id === item.parentFrameId) : undefined;
    return (
      <CanvasNode
        key={item.id}
        item={item}
        selected={selectedItemIds.includes(item.id)}
        contentHidden={parent?.kind === "boolean"}
        onPointerDown={(event, node) => {
          if (event.button !== 0) return;
          event.stopPropagation();
          if (node.locked || lockedTrackItemIds.has(node.id)) return;
          if (node.kind === "frame") setSelectedFrame(node.id);
          select(event.shiftKey ? Array.from(new Set([...selectedItemIds, node.id])) : [node.id]);
          setDrag({ mode: "move", itemId: node.id, startX: event.clientX, startY: event.clientY, itemX: node.x, itemY: node.y });
        }}
        onResizePointerDown={(event, node, handle) => {
          if (event.button !== 0) return;
          event.stopPropagation();
          setDrag({
            mode: "resize",
            itemId: node.id,
            handle,
            startX: event.clientX,
            startY: event.clientY,
            itemX: node.x,
            itemY: node.y,
            width: node.width,
            height: node.height,
          });
        }}
      >
        {(itemsByParent.get(item.id) ?? []).map(renderCanvasItem)}
      </CanvasNode>
    );
  }

  useEffect(() => {
    viewportRef.current = viewport;
  }, [viewport]);

  useEffect(() => {
    loadGoogleFonts(project.items.filter((item) => item.kind === "text").map((item) => item.fontFamily));
  }, [project.items]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const currentViewport = viewportRef.current;
      if (event.ctrlKey) {
        const rect = stage.getBoundingClientRect();
        const pointerX = event.clientX - rect.left;
        const pointerY = event.clientY - rect.top;
        const nextZoom = Math.max(0.1, Math.min(2, currentViewport.zoom * Math.exp(-event.deltaY * 0.001)));
        const worldX = (pointerX - currentViewport.x) / currentViewport.zoom;
        const worldY = (pointerY - currentViewport.y) / currentViewport.zoom;

        setViewport({
          ...currentViewport,
          x: pointerX - worldX * nextZoom,
          y: pointerY - worldY * nextZoom,
          zoom: nextZoom,
        });
        return;
      }

      setViewport({
        ...currentViewport,
        x: currentViewport.x - event.deltaX,
        y: currentViewport.y - event.deltaY,
      });
    };

    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, [setViewport]);

  function clientPointToWorld(clientX: number, clientY: number) {
    const rect = stageRef.current?.getBoundingClientRect();
    return {
      x: ((clientX - (rect?.left ?? 0)) - viewport.x) / viewport.zoom,
      y: ((clientY - (rect?.top ?? 0)) - viewport.y) / viewport.zoom,
    };
  }

  function startMarqueeSelection(event: React.PointerEvent, clickIds: string[] = []) {
    event.preventDefault();
    const rect = stageRef.current?.getBoundingClientRect() ?? event.currentTarget.getBoundingClientRect();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({
      mode: "select",
      startX: event.clientX,
      startY: event.clientY,
      currentX: event.clientX,
      currentY: event.clientY,
      additive: event.shiftKey,
      initialIds: selectedItemIds,
      clickIds,
      hasMoved: false,
      stageLeft: rect.left,
      stageTop: rect.top,
    });
  }

  const marqueeBounds =
    drag?.mode === "select" && drag.hasMoved
      ? {
          left: Math.min(drag.startX, drag.currentX) - drag.stageLeft,
          top: Math.min(drag.startY, drag.currentY) - drag.stageTop,
          width: Math.abs(drag.currentX - drag.startX),
          height: Math.abs(drag.currentY - drag.startY),
        }
      : null;

  return (
    <div
      ref={stageRef}
      data-testid="canvas-stage"
      className={cn(
        "relative h-full min-h-0 overflow-hidden bg-[#191919]",
        drag?.mode === "pan" ? "cursor-grabbing" : drag?.mode === "select" ? "cursor-crosshair" : "cursor-default",
      )}
      onPointerDown={(event) => {
        if (event.button === 1) {
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          setDrag({ mode: "pan", startX: event.clientX, startY: event.clientY, viewportX: viewport.x, viewportY: viewport.y });
          return;
        }

        if (event.button === 0 && event.target === event.currentTarget) {
          startMarqueeSelection(event);
        }
      }}
      onPointerMove={(event) => {
        if (!drag) return;
        if (drag.mode === "pan") {
          setViewport({
            ...viewport,
            x: drag.viewportX + event.clientX - drag.startX,
            y: drag.viewportY + event.clientY - drag.startY,
          });
        }
        if (drag.mode === "move") {
          const item = project.items.find((candidate) => candidate.id === drag.itemId);
          if (!item) return;
          const snapped = snapMove(
            project,
            item,
            {
              x: drag.itemX + (event.clientX - drag.startX) / viewport.zoom,
              y: drag.itemY + (event.clientY - drag.startY) / viewport.zoom,
            },
            { gridEnabled: gridVisible, disabled: event.ctrlKey || event.metaKey },
          );
          setSnapGuides(snapped.guides);
          updateItem(
            drag.itemId,
            {
              x: snapped.x,
              y: snapped.y,
            },
            false,
          );
        }
        if (drag.mode === "resize") {
          const item = project.items.find((candidate) => candidate.id === drag.itemId);
          if (!item) return;
          const dx = (event.clientX - drag.startX) / viewport.zoom;
          const dy = (event.clientY - drag.startY) / viewport.zoom;
          const resizeFromCenter = event.shiftKey;
          const patch = getResizePatch(drag, dx, dy, {
            constrainProportions: event.shiftKey,
            fromCenter: resizeFromCenter,
          });
          const snapped = snapResize(
            project,
            item,
            {
              x: patch.x ?? drag.itemX,
              y: patch.y ?? drag.itemY,
              width: patch.width ?? drag.width,
              height: patch.height ?? drag.height,
            },
            { gridEnabled: gridVisible, disabled: event.ctrlKey || event.metaKey || event.shiftKey, handle: drag.handle },
          );
          const { guides, ...snappedPatch } = snapped;
          setSnapGuides(guides);
          updateItem(
            drag.itemId,
            {
              ...snappedPatch,
              ...(resizeFromCenter
                ? {
                    x: drag.itemX + (drag.width - snappedPatch.width) / 2,
                    y: drag.itemY + (drag.height - snappedPatch.height) / 2,
                  }
                : null),
              ...(event.altKey && (item.kind === "image" || item.kind === "video") ? { fit: "cover" as const } : null),
            },
            false,
          );
        }
        if (drag.mode === "select") {
          const hasMoved =
            drag.hasMoved || Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 3;
          if (!hasMoved) return;
          const start = clientPointToWorld(drag.startX, drag.startY);
          const current = clientPointToWorld(event.clientX, event.clientY);
          const selection = {
            left: Math.min(start.x, current.x),
            right: Math.max(start.x, current.x),
            top: Math.min(start.y, current.y),
            bottom: Math.max(start.y, current.y),
          };
          const nextIds = sortedItems
            .filter((item) => {
              if (item.kind === "frame" || item.locked || lockedTrackItemIds.has(item.id)) return false;
              const bounds = getItemGlobalBounds(project, item);
              return (
                bounds.x < selection.right &&
                bounds.x + bounds.width > selection.left &&
                bounds.y < selection.bottom &&
                bounds.y + bounds.height > selection.top
              );
            })
            .map((item) => item.id);
          select(drag.additive ? Array.from(new Set([...drag.initialIds, ...nextIds])) : nextIds);
          setDrag({ ...drag, currentX: event.clientX, currentY: event.clientY, hasMoved });
        }
      }}
      onPointerUp={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
        if (drag?.mode === "move") {
          const item = project.items.find((candidate) => candidate.id === drag.itemId);
          if (item) {
            const parent = item.parentFrameId ? project.items.find((candidate) => candidate.id === item.parentFrameId) : undefined;
            if (parent?.kind === "boolean" || parent?.kind === "section") {
              setDrag(null);
              return;
            }
            const bounds = getItemGlobalBounds(project, item);
            const targetFrame = findFrameAtPoint(
              project,
              { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 },
              { excludeItemId: item.id },
            );
            reparentItem(item.id, targetFrame?.id, false);
          }
        }
        if (drag?.mode === "select" && !drag.hasMoved) {
          select(drag.additive ? Array.from(new Set([...drag.initialIds, ...drag.clickIds])) : drag.clickIds);
        }
        setSnapGuides([]);
        setDrag(null);
      }}
      onAuxClick={(event) => {
        if (event.button === 1) event.preventDefault();
      }}
      onDragOver={(event) => event.preventDefault()}
      onDrop={async (event) => {
        event.preventDefault();
        for (const file of Array.from(event.dataTransfer.files)) {
          const asset = await fileToAsset(file);
          if (asset) addAssetWithItem(asset);
        }
      }}
    >
      {marqueeBounds ? (
        <div
          className="pointer-events-none absolute z-30 border border-sky-300 bg-sky-400/15"
          style={marqueeBounds}
        />
      ) : null}
      <div className="pointer-events-none absolute left-1/2 top-0 flex -translate-x-1/2 items-center gap-2 text-[11px] text-zinc-500">
        <span className="bg-[#242424] px-2 py-0.5">{activeFrame?.name ?? "Scene"}</span>
        <span className="bg-[#333] px-1.5 py-0.5 text-zinc-300">Active</span>
      </div>
      <div className="pointer-events-none absolute right-4 top-2 font-mono text-[10px] text-zinc-600">
        {playhead.toFixed(2)}
      </div>
      {gridVisible ? (
        <div
          className="pointer-events-none absolute inset-0 opacity-25"
          style={{
            backgroundImage:
              "linear-gradient(rgba(125,211,252,.35) 1px, transparent 1px), linear-gradient(90deg, rgba(125,211,252,.35) 1px, transparent 1px)",
            backgroundSize: `${32 * viewport.zoom}px ${32 * viewport.zoom}px`,
            backgroundPosition: `${viewport.x}px ${viewport.y}px`,
          }}
        />
      ) : null}

      <div
        data-testid="canvas-world"
        className="absolute left-0 top-0 origin-top-left"
        style={{ transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})` }}
      >
        {(itemsByParent.get("__root__") ?? []).map(renderCanvasItem)}
        {snapGuides.map((guide, index) => (
          <SmartGuideLine key={`${guide.axis}-${guide.position}-${index}`} guide={guide} />
        ))}
      </div>

      <div className="absolute bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-2">
        <div className="flex items-center gap-1 rounded-xl border border-zinc-800 bg-[#202020]/95 p-1 shadow-2xl">
          <ToolButton active title="Select" onClick={() => select(selectedItemIds)}>
            <MousePointer2 size={16} />
          </ToolButton>
          <div className="relative">
            <ToolButton title="Crop" disabled={!canCrop} onClick={() => setCropMenuOpen((open) => !open)}>
              <Crop size={15} />
            </ToolButton>
            {cropMenuOpen ? (
              <Popover onClose={() => setCropMenuOpen(false)}>
                {(["cover", "contain", "fill"] as const).map((fit) => (
                  <MenuItem
                    key={fit}
                    active={selectedItem?.fit === fit || (!selectedItem?.fit && fit === "cover")}
                    onClick={() => {
                      setSelectedFit(fit);
                      setCropMenuOpen(false);
                    }}
                  >
                    <span className="capitalize">{fit}</span>
                  </MenuItem>
                ))}
              </Popover>
            ) : null}
          </div>
          <ToolButton title="Grid" active={gridVisible} onClick={() => setGridVisible(!gridVisible)}>
            <Grid3X3 size={15} />
          </ToolButton>
          <ToolButton title="Shape" onClick={() => addItem(itemInsideActiveScene("shape"))}>
            <Square size={15} />
          </ToolButton>
          <ToolButton title="Text" onClick={() => addItem(itemInsideActiveScene("text"))}>
            <Type size={15} />
          </ToolButton>
          <ToolButton title="Frame" onClick={() => addItem(frameInsideActiveScene())}>
            <Frame size={15} />
          </ToolButton>
          <ToolButton title="Split" disabled={!canSplit} onClick={splitSelected}>
            <Scissors size={15} />
          </ToolButton>
        </div>
        <button
          type="button"
          className="flex h-9 items-center gap-2 rounded-xl border border-zinc-800 bg-[#202020]/95 px-3 text-xs text-zinc-300 shadow-2xl disabled:cursor-not-allowed disabled:opacity-35"
          disabled={!canUpscale}
          onClick={upscaleSelected}
        >
          <WandSparkles size={14} />
          Upscale
        </button>
      </div>
    </div>
  );
}
