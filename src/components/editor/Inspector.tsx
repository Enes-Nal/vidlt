"use client";

import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  Italic,
  Layers,
  Lock,
  Minus,
  Plus,
  RotateCw,
  Strikethrough,
  Underline,
  Unlock,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type MouseEvent, type PointerEvent } from "react";
import { ColorPicker } from "./ColorPicker";
import { MenuItem, Popover } from "./EditorControls";
import { FALLBACK_GOOGLE_FONTS, type GoogleFont, loadGoogleFont } from "@/lib/editor/fonts";
import { snapRotation } from "@/lib/editor/snapping";
import { useEditorStore } from "@/lib/editor/store";
import type { CanvasItem } from "@/lib/editor/types";

function NumberPill({
  label,
  value,
  step = 1,
  onChange,
}: {
  label: string;
  value: number;
  step?: number;
  onChange: (value: number, event?: PointerEvent | ChangeEvent | MouseEvent) => void;
}) {
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; startValue: number; lastValue: number } | null>(
    null,
  );
  const displayValue = Number.isFinite(value) ? Math.round(value * 100) / 100 : 0;
  const decimalPlaces = step.toString().split(".")[1]?.length ?? 0;
  const normalize = (nextValue: number) => Number(nextValue.toFixed(Math.max(2, decimalPlaces)));
  const adjust = (direction: 1 | -1, event: MouseEvent) => onChange(normalize(displayValue + step * direction), event);

  return (
    <label
      className="group flex h-7 min-w-0 items-center gap-1 overflow-hidden rounded-md bg-[#2b2b2b] pl-2 text-[10px] text-zinc-400"
      onPointerDown={(event) => {
        if (event.button !== 0 || (event.target as HTMLElement).closest("[data-number-stepper]")) return;
        dragRef.current = {
          pointerId: event.pointerId,
          startX: event.clientX,
          startY: event.clientY,
          startValue: displayValue,
          lastValue: displayValue,
        };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const drag = dragRef.current;
        if (!drag || drag.pointerId !== event.pointerId) return;

        const horizontalDelta = event.clientX - drag.startX;
        const verticalDelta = drag.startY - event.clientY;
        const delta = Math.abs(horizontalDelta) >= Math.abs(verticalDelta) ? horizontalDelta : verticalDelta;
        const steps = Math.trunc(delta / 8);
        const nextValue = normalize(drag.startValue + steps * step);

        if (nextValue !== drag.lastValue) {
          drag.lastValue = nextValue;
          onChange(nextValue, event);
        }
      }}
      onPointerUp={(event) => {
        if (dragRef.current?.pointerId === event.pointerId) {
          dragRef.current = null;
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      }}
      onPointerCancel={(event) => {
        if (dragRef.current?.pointerId === event.pointerId) {
          dragRef.current = null;
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
      }}
    >
      <span className="shrink-0 select-none">{label}</span>
      <input
        className="number-pill-input min-w-0 flex-1 cursor-ew-resize bg-transparent text-right font-mono text-[11px] text-zinc-100 outline-none"
        type="number"
        step={step}
        value={displayValue}
        onChange={(event) => onChange(Number(event.target.value), event)}
      />
      <span className="flex h-full w-4 shrink-0 flex-col border-l border-zinc-700/70" data-number-stepper>
        <button
          type="button"
          className="flex min-h-0 flex-1 items-center justify-center text-zinc-500 hover:bg-zinc-700/70 hover:text-zinc-100"
          title={`${label || "Value"} up`}
          onClick={(event) => adjust(1, event)}
        >
          <ChevronUp size={10} strokeWidth={2.4} />
        </button>
        <button
          type="button"
          className="flex min-h-0 flex-1 items-center justify-center border-t border-zinc-700/70 text-zinc-500 hover:bg-zinc-700/70 hover:text-zinc-100"
          title={`${label || "Value"} down`}
          onClick={(event) => adjust(-1, event)}
        >
          <ChevronDown size={10} strokeWidth={2.4} />
        </button>
      </span>
    </label>
  );
}

function hasShiftKey(event: PointerEvent | ChangeEvent | MouseEvent | undefined) {
  return Boolean(event && "shiftKey" in event && (event as PointerEvent | MouseEvent).shiftKey);
}

function SelectPill({
  label,
  value,
  children,
  onChange,
}: {
  label: string;
  value: string | number;
  children: React.ReactNode;
  onChange: (value: string) => void;
}) {
  return (
    <label className="flex h-7 min-w-0 items-center gap-1 overflow-hidden rounded-md bg-[#2b2b2b] px-2 text-[10px] text-zinc-400">
      <span className="min-w-0 shrink-0 truncate">{label}</span>
      <select
        className="min-w-0 flex-1 truncate bg-transparent text-right text-[11px] text-zinc-100 outline-none"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {children}
      </select>
    </label>
  );
}

function IconToggle({
  active,
  title,
  children,
  onClick,
}: {
  active?: boolean;
  title: string;
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={title}
      className={`flex h-7 min-w-7 items-center justify-center rounded-md border border-zinc-700 text-[11px] ${
        active ? "bg-sky-500 text-white" : "bg-[#2b2b2b] text-zinc-300 hover:bg-zinc-700"
      }`}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function FontPicker({
  value,
  fonts,
  onChange,
}: {
  value: string;
  fonts: GoogleFont[];
  onChange: (value: string) => void;
}) {
  const [query, setQuery] = useState("");
  const normalized = query.trim().toLowerCase();
  const options = useMemo(() => {
    const matches = normalized
      ? fonts.filter((font) => font.family.toLowerCase().includes(normalized))
      : fonts;
    const hasValue = matches.some((font) => font.family === value);
    return (hasValue ? matches : [{ family: value }, ...matches]).slice(0, 180);
  }, [fonts, normalized, value]);

  return (
    <div className="grid min-w-0 gap-1">
      <input
        className="h-7 min-w-0 rounded-md border border-zinc-700 bg-[#2b2b2b] px-2 text-[11px] text-zinc-100 outline-none placeholder:text-zinc-500 focus:border-sky-500"
        placeholder="Search Google Fonts"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <select
        className="h-7 min-w-0 truncate rounded-md border border-zinc-700 bg-[#2b2b2b] px-2 text-[11px] text-zinc-100 outline-none focus:border-sky-500"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((font) => (
          <option key={font.family} value={font.family}>
            {font.family}
            {font.category ? ` - ${font.category}` : ""}
          </option>
        ))}
      </select>
    </div>
  );
}

function Section({
  title,
  children,
  action = false,
}: {
  title: string;
  children?: React.ReactNode;
  action?: boolean;
}) {
  return (
    <section className="border-t border-zinc-800 px-3 py-3">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-xs font-semibold text-zinc-100">{title}</h3>
        {action ? <Plus size={14} className="text-zinc-500" /> : null}
      </div>
      {children}
    </section>
  );
}

export function ZoomMenu({
  zoom,
  open,
  setOpen,
  setViewportZoom,
}: {
  zoom: number;
  open: boolean;
  setOpen: (open: boolean) => void;
  setViewportZoom: (zoom: number) => void;
}) {
  const options = [0.25, 0.5, 0.75, 1, 1.5, 2];
  return (
    <div className="relative">
      <button
        type="button"
        className="flex items-center gap-1 text-[11px] text-sky-300"
        title="Canvas zoom"
        onClick={() => setOpen(!open)}
      >
        {Math.round(zoom * 100)}% <ChevronDown size={12} />
      </button>
      {open ? (
        <Popover align="right" onClose={() => setOpen(false)}>
          {options.map((option) => (
            <MenuItem
              key={option}
              active={Math.abs(option - zoom) < 0.01}
              onClick={() => {
                setViewportZoom(option);
                setOpen(false);
              }}
            >
              {Math.round(option * 100)}%
            </MenuItem>
          ))}
        </Popover>
      ) : null}
    </div>
  );
}

export function Inspector({ showHeader = true }: { showHeader?: boolean }) {
  const [zoomOpen, setZoomOpen] = useState(false);
  const [googleFonts, setGoogleFonts] = useState<GoogleFont[]>(FALLBACK_GOOGLE_FONTS);
  const project = useEditorStore((state) => state.project);
  const selectedItemIds = useEditorStore((state) => state.selectedItemIds);
  const viewport = useEditorStore((state) => state.viewport);
  const updateItem = useEditorStore((state) => state.updateItem);
  const pushHistory = useEditorStore((state) => state.pushHistory);
  const setSelectedFrame = useEditorStore((state) => state.setSelectedFrame);
  const setViewportZoom = useEditorStore((state) => state.setViewportZoom);
  const setSelectedRadius = useEditorStore((state) => state.setSelectedRadius);
  const toggleSelectedAspectLock = useEditorStore((state) => state.toggleSelectedAspectLock);
  const adjustSelectedSpeed = useEditorStore((state) => state.adjustSelectedSpeed);
  const reorderSelectedLayer = useEditorStore((state) => state.reorderSelectedLayer);

  const item = useMemo(
    () => project.items.find((candidate) => candidate.id === selectedItemIds[0]),
    [project.items, selectedItemIds],
  );
  const selectedItems = useMemo(
    () => project.items.filter((candidate) => selectedItemIds.includes(candidate.id)),
    [project.items, selectedItemIds],
  );

  useEffect(() => {
    let alive = true;
    fetch("/api/google-fonts")
      .then((response) => response.json() as Promise<{ fonts?: GoogleFont[] }>)
      .then((data) => {
        if (alive && data.fonts?.length) setGoogleFonts(data.fonts);
      })
      .catch(() => {
        if (alive) setGoogleFonts(FALLBACK_GOOGLE_FONTS);
      });
    return () => {
      alive = false;
    };
  }, []);

  if (!item) {
    return (
      <aside className="flex h-full min-h-0 flex-col overflow-visible border-l border-zinc-800 bg-[#1d1d1d] text-sm text-zinc-500">
        {showHeader ? (
          <div className="relative z-20 flex h-10 shrink-0 items-center justify-between px-3">
            <h2 className="text-xs font-semibold text-zinc-100">Editor</h2>
            <ZoomMenu zoom={viewport.zoom} open={zoomOpen} setOpen={setZoomOpen} setViewportZoom={setViewportZoom} />
          </div>
        ) : null}
        <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
          <Section title="Selection" action={false}>
            <p className="text-xs leading-5">Select a clip, text block, or export frame to edit its timing and layout.</p>
          </Section>
        </div>
      </aside>
    );
  }

  const patch = (value: Partial<CanvasItem>) => updateItem(item.id, value);
  const asset = project.assets.find((candidate) => candidate.id === item.assetId);
  const canAdjustAudio = item.kind === "video" || item.kind === "audio" || item.kind === "frame";
  const canLayer = item.kind !== "frame" && item.kind !== "section";
  const volumePercent = Math.round((item.volume ?? 1) * 100);
  const patchVolumePercent = (volume: number) => patch({ volume: volume / 100 });
  const fillItems = selectedItems.filter((candidate) => candidate.kind === "frame" || candidate.kind === "shape" || candidate.kind === "boolean");
  const textItems = selectedItems.filter((candidate) => candidate.kind === "text");
  const strokeItems = selectedItems.filter((candidate) => candidate.kind === "frame");

  const colorState = (items: CanvasItem[], read: (target: CanvasItem) => string | undefined) => {
    const values = items.map(read);
    const first = values[0];
    return {
      value: first,
      mixed: values.length > 1 && values.some((value) => value !== first),
    };
  };

  const applyColor = (
    items: CanvasItem[],
    value: string,
    patchFor: (target: CanvasItem, value: string) => Partial<CanvasItem>,
  ) => {
    for (const target of items) updateItem(target.id, patchFor(target, value), false);
  };

  const removeFill = () => {
    pushHistory();
    applyColor(fillItems, "transparent", () => ({ fill: "transparent" }));
  };

  const fillColor = colorState(fillItems, (target) => target.fill);
  const textColor = colorState(textItems, (target) => target.color);
  const textBackgroundColor = colorState(textItems, (target) => target.backgroundColor);
  const strokeColor = colorState(strokeItems, (target) => target.stroke?.color);

  return (
    <aside className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden border-l border-zinc-800 bg-[#1d1d1d] text-zinc-100">
      {showHeader ? (
        <div className="relative z-20 flex h-10 shrink-0 items-center justify-between px-3">
          <h2 className="text-xs font-semibold">Editor</h2>
          <ZoomMenu zoom={viewport.zoom} open={zoomOpen} setOpen={setZoomOpen} setViewportZoom={setViewportZoom} />
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
        <Section title="Time">
          <div className="grid grid-cols-[52px_1fr] items-center gap-2 text-[11px] text-zinc-400">
            <span>Speed</span>
            <div className="grid grid-cols-[1fr_34px_34px] gap-1">
              <div className="flex h-7 items-center justify-center rounded-md bg-[#2b2b2b] font-mono text-[11px] text-zinc-100">100%</div>
              <button
                className="flex h-7 items-center justify-center rounded-md bg-[#2b2b2b] disabled:opacity-35"
                title="Slower"
                disabled={item.kind === "frame"}
                onClick={() => adjustSelectedSpeed(0.8)}
              >
                <Minus size={13} />
              </button>
              <button
                className="flex h-7 items-center justify-center rounded-md bg-[#2b2b2b] disabled:opacity-35"
                title="Faster"
                disabled={item.kind === "frame"}
                onClick={() => adjustSelectedSpeed(1.25)}
              >
                <Plus size={13} />
              </button>
            </div>
          </div>
        </Section>

        <Section title="Transform">
          <div className="grid gap-2">
            <div className="grid grid-cols-[56px_1fr_1fr] items-center gap-2">
              <span className="text-[11px] text-zinc-400">Position</span>
              <NumberPill label="X" value={item.x} onChange={(x) => patch({ x })} />
              <NumberPill label="Y" value={item.y} onChange={(y) => patch({ y })} />
            </div>
            <div className="grid grid-cols-[56px_1fr] items-center gap-2">
              <span className="flex items-center gap-1 text-[11px] text-zinc-400">
                <RotateCw size={11} />
                Angle
              </span>
              <NumberPill
                label="R"
                value={item.rotation}
                onChange={(rotation, event) => patch({ rotation: hasShiftKey(event) ? snapRotation(rotation) : rotation })}
              />
            </div>
            <div className="grid grid-cols-[56px_1fr_1fr] items-center gap-2">
              <span className="text-[11px] text-zinc-400">Timing</span>
              <NumberPill label="S" value={item.start} step={0.1} onChange={(start) => patch({ start })} />
              <NumberPill label="D" value={item.duration} step={0.1} onChange={(duration) => patch({ duration })} />
            </div>
          </div>
        </Section>

        <Section title="Layout" action={false}>
          <div className="grid gap-2">
            <div className="grid grid-cols-[56px_1fr_66px] items-center gap-2">
              <span className="text-[11px] text-zinc-400">Width</span>
              <NumberPill label="W" value={item.width} onChange={(width) => patch({ width })} />
              <button
                className={`h-7 rounded-md text-[11px] ${item.aspectLocked ? "bg-sky-500 text-white" : "bg-[#2b2b2b] text-zinc-200"}`}
                onClick={toggleSelectedAspectLock}
              >
                Fixed
              </button>
            </div>
            <div className="grid grid-cols-[56px_1fr_66px] items-center gap-2">
              <span className="text-[11px] text-zinc-400">Height</span>
              <NumberPill label="H" value={item.height} onChange={(height) => patch({ height })} />
              <button
                className={`h-7 rounded-md text-[11px] ${item.aspectLocked ? "bg-sky-500 text-white" : "bg-[#2b2b2b] text-zinc-200"}`}
                onClick={toggleSelectedAspectLock}
              >
                Fixed
              </button>
            </div>
          </div>
        </Section>

        <Section title="Appearance">
          <div className="grid gap-3">
            <label className="grid grid-cols-[56px_1fr] items-center gap-2 text-[11px] text-zinc-400">
              Opacity
              <input
                className="accent-sky-500"
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={item.opacity}
                onChange={(event) => patch({ opacity: Number(event.target.value) })}
              />
            </label>
            <div className="grid grid-cols-[56px_1fr] items-center gap-2 text-[11px] text-zinc-400">
              <span>Radius</span>
              <NumberPill label="" value={item.radius ?? 0} onChange={setSelectedRadius} />
            </div>
          </div>
        </Section>

        <Section title="Fill">
          <div className="grid grid-cols-[56px_1fr] items-center gap-2 text-[11px] text-zinc-400">
            <span>{item.kind === "frame" || item.kind === "shape" || item.kind === "boolean" ? "Color" : item.kind}</span>
            {item.kind === "frame" || item.kind === "shape" || item.kind === "boolean" ? (
              <ColorPicker
                label="Fill"
                value={fillColor.value ?? "#111214"}
                mixed={fillColor.mixed}
                project={project}
                disabled={!fillItems.length || fillItems.some((candidate) => candidate.locked)}
                onCommitStart={pushHistory}
                onPreview={(fill) => applyColor(fillItems, fill, () => ({ fill }))}
                onCommitEnd={() => undefined}
                onRemove={removeFill}
              />
            ) : (
              <div className="flex h-7 min-w-0 items-center gap-2 rounded-md bg-[#2b2b2b] px-2">
                <span className="h-4 w-4 rounded-sm bg-black" />
                <span className="truncate text-[11px] text-zinc-100">{asset?.name ?? item.text ?? item.kind}</span>
                <span className="ml-auto text-zinc-100">100%</span>
              </div>
            )}
          </div>
        </Section>

        {canLayer ? (
          <Section title="Layer">
            <div className="grid grid-cols-2 gap-1">
              <button className="tool-button justify-center gap-1" title="Bring forward" onClick={() => reorderSelectedLayer("forward")}>
                <ChevronUp size={14} />
                <span className="text-[11px]">Forward</span>
              </button>
              <button className="tool-button justify-center gap-1" title="Bring to front" onClick={() => reorderSelectedLayer("front")}>
                <Layers size={14} />
                <span className="text-[11px]">Front</span>
              </button>
              <button className="tool-button justify-center gap-1" title="Send backward" onClick={() => reorderSelectedLayer("backward")}>
                <ChevronDown size={14} />
                <span className="text-[11px]">Backward</span>
              </button>
              <button className="tool-button justify-center gap-1" title="Send to back" onClick={() => reorderSelectedLayer("back")}>
                <Layers size={14} />
                <span className="text-[11px]">Back</span>
              </button>
            </div>
          </Section>
        ) : null}

        {canAdjustAudio ? (
          <Section title="Audio">
            <div className="grid gap-3">
              <label className="grid grid-cols-[56px_1fr] items-center gap-2 text-[11px] text-zinc-400">
                {item.kind === "frame" ? "Scene" : "Clip"}
                <input
                  className="accent-sky-500"
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={volumePercent}
                  onChange={(event) => patchVolumePercent(Number(event.target.value))}
                />
              </label>
              <div className="grid grid-cols-[56px_1fr] items-center gap-2 text-[11px] text-zinc-400">
                <span>Volume</span>
                <NumberPill label="%" value={volumePercent} onChange={patchVolumePercent} />
              </div>
            </div>
          </Section>
        ) : null}

        {item.kind === "text" ? (
          <Section title="Text">
            <textarea
              aria-label="Text"
              className="min-h-24 w-full resize-none rounded-md border border-zinc-700 bg-[#2b2b2b] p-2 text-sm text-zinc-100 outline-none focus:border-sky-500"
              value={item.text}
              onChange={(event) => patch({ text: event.target.value })}
            />
            <div className="mt-2 grid gap-2">
              <FontPicker
                value={item.fontFamily ?? "Inter"}
                fonts={googleFonts}
                onChange={(fontFamily) => {
                  loadGoogleFont(fontFamily);
                  patch({ fontFamily });
                }}
              />
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
                <NumberPill label="Size" value={item.fontSize ?? 54} onChange={(fontSize) => patch({ fontSize })} />
                <SelectPill label="Weight" value={item.fontWeight ?? 700} onChange={(fontWeight) => patch({ fontWeight: Number(fontWeight) })}>
                  {[100, 200, 300, 400, 500, 600, 700, 800, 900].map((weight) => (
                    <option key={weight} value={weight}>
                      {weight}
                    </option>
                  ))}
                </SelectPill>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
                <ColorPicker
                  label="Text"
                  value={textColor.value ?? "#f8f1df"}
                  mixed={textColor.mixed}
                  project={project}
                  disabled={!textItems.length || textItems.some((candidate) => candidate.locked)}
                  onCommitStart={pushHistory}
                  onPreview={(color) => applyColor(textItems, color, () => ({ color }))}
                  onCommitEnd={() => undefined}
                />
                <ColorPicker
                  label="Bg"
                  value={textBackgroundColor.value ?? "transparent"}
                  mixed={textBackgroundColor.mixed}
                  project={project}
                  disabled={!textItems.length || textItems.some((candidate) => candidate.locked)}
                  onCommitStart={pushHistory}
                  onPreview={(backgroundColor) => applyColor(textItems, backgroundColor, () => ({ backgroundColor }))}
                  onCommitEnd={() => undefined}
                  onRemove={() => {
                    pushHistory();
                    applyColor(textItems, "transparent", () => ({ backgroundColor: "transparent" }));
                  }}
                />
              </div>
              <div className="grid grid-cols-4 gap-1">
                {([
                  ["left", AlignLeft, "Align left"],
                  ["center", AlignCenter, "Align center"],
                  ["right", AlignRight, "Align right"],
                  ["justify", AlignJustify, "Justify"],
                ] as const).map(([align, Icon, title]) => (
                  <IconToggle key={align} title={title} active={(item.textAlign ?? "left") === align} onClick={() => patch({ textAlign: align })}>
                    <Icon size={14} />
                  </IconToggle>
                ))}
              </div>
              <div className="grid grid-cols-4 gap-1">
                <IconToggle
                  title="Bold"
                  active={(item.fontWeight ?? 700) >= 700}
                  onClick={() => patch({ fontWeight: (item.fontWeight ?? 700) >= 700 ? 400 : 700 })}
                >
                  <Bold size={14} />
                </IconToggle>
                <IconToggle
                  title="Italic"
                  active={(item.fontStyle ?? "normal") === "italic"}
                  onClick={() => patch({ fontStyle: (item.fontStyle ?? "normal") === "italic" ? "normal" : "italic" })}
                >
                  <Italic size={14} />
                </IconToggle>
                <IconToggle
                  title="Underline"
                  active={item.textDecoration === "underline"}
                  onClick={() => patch({ textDecoration: item.textDecoration === "underline" ? "none" : "underline" })}
                >
                  <Underline size={14} />
                </IconToggle>
                <IconToggle
                  title="Strikethrough"
                  active={item.textDecoration === "line-through"}
                  onClick={() => patch({ textDecoration: item.textDecoration === "line-through" ? "none" : "line-through" })}
                >
                  <Strikethrough size={14} />
                </IconToggle>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
                <SelectPill label="Case" value={item.textTransform ?? "none"} onChange={(textTransform) => patch({ textTransform: textTransform as CanvasItem["textTransform"] })}>
                  <option value="none">As typed</option>
                  <option value="uppercase">Upper</option>
                  <option value="lowercase">Lower</option>
                  <option value="capitalize">Title</option>
                </SelectPill>
                <SelectPill label="Shadow" value={item.textShadow ?? "none"} onChange={(textShadow) => patch({ textShadow })}>
                  <option value="none">None</option>
                  <option value="soft">Soft</option>
                </SelectPill>
              </div>
              <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-2">
                <NumberPill label="Line" value={item.lineHeight ?? 1.05} step={0.05} onChange={(lineHeight) => patch({ lineHeight })} />
                <NumberPill label="Track" value={item.letterSpacing ?? 0} step={0.5} onChange={(letterSpacing) => patch({ letterSpacing })} />
              </div>
            </div>
          </Section>
        ) : null}

        {item.kind === "frame" ? (
          <Section title="Scene">
            <label className="mb-2 grid gap-1 text-[11px] text-zinc-400">
              Name
              <input
                className="h-7 rounded-md border border-zinc-700 bg-[#2b2b2b] px-2 text-[11px] text-zinc-100 outline-none focus:border-sky-500"
                value={item.name ?? ""}
                onChange={(event) => patch({ name: event.target.value })}
              />
            </label>
            <label className="mb-2 flex h-7 items-center justify-between rounded-md bg-[#2b2b2b] px-2 text-[11px] text-zinc-300">
              Clip content
              <input
                className="accent-sky-500"
                type="checkbox"
                checked={item.clipContent !== false}
                onChange={(event) => patch({ clipContent: event.target.checked })}
              />
            </label>
            <div className="mb-2 grid grid-cols-[1fr_72px] gap-2">
              <ColorPicker
                label="Stroke"
                value={strokeColor.value ?? "#3f3f46"}
                mixed={strokeColor.mixed}
                project={project}
                disabled={!strokeItems.length || strokeItems.some((candidate) => candidate.locked)}
                onCommitStart={pushHistory}
                onPreview={(color) =>
                  applyColor(strokeItems, color, (target) => ({
                    stroke: {
                      enabled: true,
                      color,
                      width: target.stroke?.width ?? 1,
                      style: target.stroke?.style ?? "solid",
                    },
                  }))
                }
                onCommitEnd={() => undefined}
              />
              <NumberPill
                label="W"
                value={item.stroke?.enabled === false ? 0 : item.stroke?.width ?? 1}
                onChange={(width) => patch({ stroke: { enabled: width > 0, color: item.stroke?.color ?? "#3f3f46", width: Math.max(0, width), style: item.stroke?.style ?? "solid" } })}
              />
            </div>
            <button
              className="h-8 w-full rounded-md bg-sky-500 text-xs font-semibold text-white hover:bg-sky-400"
              onClick={() => setSelectedFrame(item.id)}
            >
              Use for export
            </button>
          </Section>
        ) : null}

        <Section title="Controls">
          <div className="flex gap-1">
            <button className="tool-button" title="Toggle visible" onClick={() => patch({ visible: item.visible === false })}>
              {item.visible === false ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
            <button className="tool-button" title="Toggle lock" onClick={() => patch({ locked: !item.locked })}>
              {item.locked ? <Lock size={15} /> : <Unlock size={15} />}
            </button>
            {item.kind === "video" || item.kind === "audio" ? (
              <button className="tool-button" title="Toggle mute" onClick={() => patch({ muted: !item.muted })}>
                {item.muted ? <VolumeX size={15} /> : <Volume2 size={15} />}
              </button>
            ) : null}
          </div>
        </Section>
      </div>
    </aside>
  );
}
