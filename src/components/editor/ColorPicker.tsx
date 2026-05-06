"use client";

import { Check, Copy, Pipette, Plus, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  colorsEqual,
  hsvToRgba,
  normalizeColorKey,
  normalizeRgba,
  parseColorString,
  rgbaToCss,
  rgbaToHex,
  rgbaToHslString,
  rgbaToHsv,
  rgbaToRgbString,
  type HsvColor,
  type RgbaColor,
} from "@/lib/editor/color";
import type { EditorProject } from "@/lib/editor/types";

type ColorFormat = "hex" | "rgb" | "hsl";

type ColorPickerProps = {
  label: string;
  value: string | undefined;
  project: EditorProject;
  disabled?: boolean;
  mixed?: boolean;
  onPreview: (value: string) => void;
  onCommitStart: () => void;
  onCommitEnd: (value: string) => void;
  onRemove?: () => void;
};

const defaultColor: RgbaColor = { r: 56, g: 189, b: 248, a: 1 };
const recentStorageKey = "vidlt.recentColors";

function checkerboard(size = 8) {
  return {
    backgroundColor: "#f4f4f5",
    backgroundImage:
      "linear-gradient(45deg, #c9c9cf 25%, transparent 25%), linear-gradient(-45deg, #c9c9cf 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #c9c9cf 75%), linear-gradient(-45deg, transparent 75%, #c9c9cf 75%)",
    backgroundPosition: `0 0, 0 ${size / 2}px, ${size / 2}px -${size / 2}px, -${size / 2}px 0px`,
    backgroundSize: `${size}px ${size}px`,
  };
}

function displayValue(color: RgbaColor, format: ColorFormat) {
  if (format === "rgb") return rgbaToRgbString(color);
  if (format === "hsl") return rgbaToHslString(color);
  return rgbaToHex(color);
}

function colorFromPointer(event: React.PointerEvent, element: HTMLElement, resolve: (ratioX: number, ratioY: number) => RgbaColor) {
  const rect = element.getBoundingClientRect();
  const x = Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width));
  const y = Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height));
  return resolve(x, y);
}

function pageColors(project: EditorProject) {
  const counts = new Map<string, number>();
  const collect = (value: string | undefined) => {
    const key = normalizeColorKey(value);
    if (key) counts.set(key, (counts.get(key) ?? 0) + 1);
  };

  for (const item of project.items) {
    collect(item.fill);
    collect(item.color);
    collect(item.backgroundColor);
    collect(item.stroke?.enabled ? item.stroke.color : undefined);
  }

  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 18)
    .map(([value, count]) => ({ value, count }));
}

export function ColorSwatch({
  value,
  title,
  selected,
  onClick,
}: {
  value: string;
  title?: string;
  selected?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      className={`relative h-5 w-5 rounded border ${selected ? "border-sky-300 ring-1 ring-sky-300" : "border-zinc-700 hover:border-zinc-400"}`}
      title={title ?? value}
      onClick={onClick}
      style={checkerboard(8)}
    >
      <span className="absolute inset-0 rounded-[3px]" style={{ background: value }} />
    </button>
  );
}

export function ColorPicker({
  label,
  value,
  project,
  disabled,
  mixed,
  onPreview,
  onCommitStart,
  onCommitEnd,
  onRemove,
}: ColorPickerProps) {
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState<ColorFormat>("hex");
  const [input, setInput] = useState<string | null>(null);
  const [error, setError] = useState(false);
  const [copied, setCopied] = useState(false);
  const [recent, setRecent] = useState<string[]>(() => {
    if (typeof window === "undefined") return [];
    try {
      const stored = JSON.parse(localStorage.getItem(recentStorageKey) ?? "[]") as string[];
      return Array.isArray(stored) ? stored.filter((entry) => parseColorString(entry)).slice(0, 16) : [];
    } catch {
      return [];
    }
  });
  const [activeDrag, setActiveDrag] = useState<number | null>(null);
  const triggerRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [panelPosition, setPanelPosition] = useState<{ left: number; top: number } | null>(null);
  const parsed = parseColorString(value) ?? defaultColor;
  const color = normalizeRgba(parsed);
  const hsv = rgbaToHsv(color);
  const solidHue = rgbaToCss(hsvToRgba({ h: hsv.h, s: 1, v: 1 }, 1));
  const currentCss = rgbaToCss(color);
  const colorsOnPage = useMemo(() => pageColors(project), [project]);
  const displayInput = input ?? displayValue(color, format);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;

    function updatePanelPosition() {
      const trigger = triggerRef.current;
      if (!trigger) return;

      const rect = trigger.getBoundingClientRect();
      const width = panelRef.current?.offsetWidth ?? 264;
      const height = panelRef.current?.offsetHeight ?? 480;
      const left = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
      const spaceBelow = window.innerHeight - rect.bottom - 8;
      const preferredTop = spaceBelow >= height ? rect.bottom + 8 : rect.top - height - 8;
      const top = Math.max(8, Math.min(preferredTop, window.innerHeight - height - 8));
      setPanelPosition({ left, top });
    }

    updatePanelPosition();
    window.addEventListener("resize", updatePanelPosition);
    window.addEventListener("scroll", updatePanelPosition, true);
    return () => {
      window.removeEventListener("resize", updatePanelPosition);
      window.removeEventListener("scroll", updatePanelPosition, true);
    };
  }, [open]);

  function remember(nextValue: string) {
    const normalized = normalizeColorKey(nextValue);
    if (!normalized) return;
    setRecent((items) => {
      const next = [normalized, ...items.filter((item) => normalizeColorKey(item) !== normalized)].slice(0, 16);
      localStorage.setItem(recentStorageKey, JSON.stringify(next));
      return next;
    });
  }

  function commitColor(nextColor: RgbaColor) {
    const nextValue = rgbaToCss(nextColor);
    onCommitStart();
    onPreview(nextValue);
    onCommitEnd(nextValue);
    remember(nextValue);
  }

  function previewColor(nextColor: RgbaColor) {
    onPreview(rgbaToCss(nextColor));
  }

  function beginDrag(event: React.PointerEvent, resolve: (ratioX: number, ratioY: number) => RgbaColor) {
    if (disabled) return;
    onCommitStart();
    setActiveDrag(event.pointerId);
    event.currentTarget.setPointerCapture(event.pointerId);
    previewColor(colorFromPointer(event, event.currentTarget as HTMLElement, resolve));
  }

  function moveDrag(event: React.PointerEvent, resolve: (ratioX: number, ratioY: number) => RgbaColor) {
    if (activeDrag !== event.pointerId) return;
    previewColor(colorFromPointer(event, event.currentTarget as HTMLElement, resolve));
  }

  function endDrag(event: React.PointerEvent) {
    if (activeDrag !== event.pointerId) return;
    setActiveDrag(null);
    event.currentTarget.releasePointerCapture(event.pointerId);
    onCommitEnd(rgbaToCss(parseColorString(value) ?? color));
    remember(rgbaToCss(parseColorString(value) ?? color));
  }

  function applyInput() {
    const parsedInput = parseColorString(displayInput);
    if (!parsedInput) {
      setError(true);
      return;
    }
    setError(false);
    commitColor(parsedInput);
    setInput(null);
  }

  function applySwatch(nextValue: string) {
    const parsedValue = parseColorString(nextValue);
    if (parsedValue) {
      setInput(null);
      setError(false);
      commitColor(parsedValue);
    }
  }

  async function copyValue() {
    const text = displayValue(color, format);
    await navigator.clipboard?.writeText(text).catch(() => undefined);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 900);
  }

  async function pickFromScreen() {
    const EyeDropperCtor = (window as typeof window & { EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper;
    if (!EyeDropperCtor) return;
    try {
      const result = await new EyeDropperCtor().open();
      applySwatch(result.sRGBHex);
    } catch {
      // The browser reports cancellation here; no user-visible error needed.
    }
  }

  return (
    <div className="relative" ref={triggerRef}>
      <button
        type="button"
        className="flex h-7 w-full min-w-0 items-center gap-2 overflow-hidden rounded-md bg-[#2b2b2b] px-2 text-left text-[11px] text-zinc-400 disabled:opacity-45"
        disabled={disabled}
        onClick={() => setOpen((next) => !next)}
      >
        <span className="min-w-0 max-w-12 shrink-0 truncate">{label}</span>
        <span className="relative h-4 min-w-0 flex-1 rounded border border-zinc-700" style={checkerboard(8)}>
          <span className="absolute inset-0 rounded-[3px]" style={{ background: mixed ? "linear-gradient(135deg, #f8fafc 0 45%, #52525b 45% 55%, #18181b 55%)" : currentCss }} />
        </span>
        <span className="min-w-0 max-w-14 shrink-0 truncate text-right font-mono text-[10px] text-zinc-100">{mixed ? "Mixed" : rgbaToHex(color, color.a < 1)}</span>
      </button>

      {open
        ? createPortal(
            <div
              ref={panelRef}
              className={`fixed z-[1000] w-[264px] rounded-lg border border-zinc-700 bg-[#202020] p-3 shadow-2xl ${panelPosition ? "" : "opacity-0"}`}
              style={panelPosition ? { left: panelPosition.left, top: panelPosition.top } : undefined}
            >
          <div className="mb-3 flex items-center gap-2">
            <div className="h-7 w-7 rounded-md border border-zinc-700" style={checkerboard(8)}>
              <div className="h-full w-full rounded-[5px]" style={{ background: currentCss }} />
            </div>
            <select
              className="h-7 flex-1 rounded-md border border-zinc-700 bg-[#2b2b2b] px-2 text-[11px] text-zinc-100 outline-none"
              value={format}
              onChange={(event) => {
                setFormat(event.target.value as ColorFormat);
                setInput(null);
                setError(false);
              }}
            >
              <option value="hex">HEX</option>
              <option value="rgb">RGB</option>
              <option value="hsl">HSL</option>
            </select>
            {onRemove ? (
              <button type="button" className="tool-button" title="Remove color" onClick={onRemove}>
                <X size={14} />
              </button>
            ) : null}
          </div>

          <div
            className="relative h-32 rounded-md border border-zinc-700"
            style={{
              backgroundColor: solidHue,
              backgroundImage: "linear-gradient(0deg, #000, transparent), linear-gradient(90deg, #fff, transparent)",
            }}
            onPointerDown={(event) => beginDrag(event, (x, y) => hsvToRgba({ h: hsv.h, s: x, v: 1 - y }, color.a))}
            onPointerMove={(event) => moveDrag(event, (x, y) => hsvToRgba({ h: hsv.h, s: x, v: 1 - y }, color.a))}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            <span
              className="absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,.7),0_2px_8px_rgba(0,0,0,.55)]"
              style={{ left: `${hsv.s * 100}%`, top: `${(1 - hsv.v) * 100}%` }}
            />
          </div>

          <div className="mt-3 grid gap-2">
            <Slider
              title="Hue"
              hsv={hsv}
              color={color}
              gradient="linear-gradient(90deg, red, yellow, lime, cyan, blue, magenta, red)"
              value={hsv.h / 360}
              activeDrag={activeDrag}
              beginDrag={beginDrag}
              moveDrag={moveDrag}
              endDrag={endDrag}
              resolve={(x) => hsvToRgba({ ...hsv, h: x * 360 }, color.a)}
            />
            <Slider
              title="Opacity"
              hsv={hsv}
              color={color}
              checker
              gradient={`linear-gradient(90deg, rgba(${color.r}, ${color.g}, ${color.b}, 0), rgb(${color.r}, ${color.g}, ${color.b}))`}
              value={color.a}
              activeDrag={activeDrag}
              beginDrag={beginDrag}
              moveDrag={moveDrag}
              endDrag={endDrag}
              resolve={(x) => hsvToRgba(hsv, x)}
            />
          </div>

          <div className="mt-3 grid grid-cols-[1fr_30px_30px] gap-1">
            <input
              className={`h-8 rounded-md border bg-[#2b2b2b] px-2 font-mono text-[11px] text-zinc-100 outline-none ${error ? "border-red-400" : "border-zinc-700 focus:border-sky-500"}`}
              value={displayInput}
              onChange={(event) => {
                setInput(event.target.value);
                setError(false);
              }}
              onBlur={applyInput}
              onKeyDown={(event) => {
                if (event.key === "Enter") applyInput();
              }}
            />
            <button type="button" className="tool-button h-8 w-8 bg-[#2b2b2b]" title="Copy color" onClick={copyValue}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
            </button>
            <button type="button" className="tool-button h-8 w-8 bg-[#2b2b2b]" title="Eyedropper" onClick={pickFromScreen}>
              <Pipette size={14} />
            </button>
          </div>

          <SwatchSection title="Recent" emptyAction={<Plus size={12} />} colors={recent.map((entry) => ({ value: entry }))} current={color} onPick={applySwatch} />
          <SwatchSection title="On this page" colors={colorsOnPage} current={color} onPick={applySwatch} />
        </div>,
            document.body,
          )
        : null}
    </div>
  );
}

function Slider({
  title,
  gradient,
  value,
  checker,
  beginDrag,
  moveDrag,
  endDrag,
  resolve,
}: {
  title: string;
  hsv: HsvColor;
  color: RgbaColor;
  gradient: string;
  value: number;
  checker?: boolean;
  activeDrag: number | null;
  beginDrag: (event: React.PointerEvent, resolve: (ratioX: number, ratioY: number) => RgbaColor) => void;
  moveDrag: (event: React.PointerEvent, resolve: (ratioX: number, ratioY: number) => RgbaColor) => void;
  endDrag: (event: React.PointerEvent) => void;
  resolve: (ratioX: number) => RgbaColor;
}) {
  return (
    <div
      className="relative h-4 rounded-full border border-zinc-700"
      title={title}
      style={checker ? checkerboard(8) : undefined}
      onPointerDown={(event) => beginDrag(event, (x) => resolve(x))}
      onPointerMove={(event) => moveDrag(event, (x) => resolve(x))}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
    >
      <div className="absolute inset-0 rounded-full" style={{ background: gradient }} />
      <span
        className="absolute top-1/2 h-5 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white bg-transparent shadow-[0_0_0_1px_rgba(0,0,0,.65)]"
        style={{ left: `${value * 100}%` }}
      />
    </div>
  );
}

function SwatchSection({
  title,
  colors,
  current,
  emptyAction,
  onPick,
}: {
  title: string;
  colors: Array<{ value: string; count?: number }>;
  current: RgbaColor;
  emptyAction?: React.ReactNode;
  onPick: (value: string) => void;
}) {
  if (!colors.length && !emptyAction) return null;
  return (
    <div className="mt-3">
      <div className="mb-2 flex items-center justify-between text-[10px] font-medium uppercase tracking-[0.08em] text-zinc-500">
        <span>{title}</span>
        {!colors.length ? emptyAction : null}
      </div>
      <div className="grid grid-cols-9 gap-1">
        {colors.map((entry) => {
          const parsed = parseColorString(entry.value);
          return (
            <ColorSwatch
              key={`${entry.value}-${entry.count ?? 0}`}
              value={entry.value}
              selected={colorsEqual(parsed, current)}
              title={`${rgbaToHex(parsed ?? current)}${entry.count ? `\nUsed ${entry.count} times` : ""}`}
              onClick={() => onPick(entry.value)}
            />
          );
        })}
      </div>
    </div>
  );
}
