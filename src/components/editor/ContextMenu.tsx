"use client";

import { type ReactNode, useEffect, useMemo, useState } from "react";
import { Blend, Combine, Layers2, Minus, Section, SeparatorHorizontal, SquaresIntersect } from "lucide-react";
import { useEditorStore } from "@/lib/editor/store";

const MENU_WIDTH = 208;
const MENU_PADDING = 8;

type MenuPosition = {
  x: number;
  y: number;
};

type MenuItem =
  | {
      kind?: "item";
      label: string;
      shortcut: string;
      action: () => void;
      icon?: ReactNode;
      disabled?: boolean;
    }
  | { kind: "separator" };

function commandKey() {
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform) ? "Cmd" : "Ctrl";
}

function fitToViewport(position: MenuPosition, tall = false) {
  const menuHeight = tall ? 612 : 452;
  return {
    x: Math.min(position.x, window.innerWidth - MENU_WIDTH - MENU_PADDING),
    y: Math.min(position.y, window.innerHeight - menuHeight - MENU_PADDING),
  };
}

export function ContextMenu({ children }: { children: ReactNode }) {
  const [position, setPosition] = useState<MenuPosition | null>(null);
  const historyLength = useEditorStore((state) => state.history.length);
  const futureLength = useEditorStore((state) => state.future.length);
  const clipboardLength = useEditorStore((state) => state.clipboardItems.length);
  const selectedLength = useEditorStore((state) => state.selectedItemIds.length);
  const undo = useEditorStore((state) => state.undo);
  const redo = useEditorStore((state) => state.redo);
  const cutSelected = useEditorStore((state) => state.cutSelected);
  const copySelected = useEditorStore((state) => state.copySelected);
  const pasteClipboard = useEditorStore((state) => state.pasteClipboard);
  const selectAllItems = useEditorStore((state) => state.selectAllItems);
  const combineSelectedShapes = useEditorStore((state) => state.combineSelectedShapes);
  const flattenSelected = useEditorStore((state) => state.flattenSelected);
  const groupSelected = useEditorStore((state) => state.groupSelected);
  const wrapSelectionInSection = useEditorStore((state) => state.wrapSelectionInSection);
  const reorderSelectedLayer = useEditorStore((state) => state.reorderSelectedLayer);
  const modifier = typeof navigator === "undefined" ? "Ctrl" : commandKey();
  const showShapeActions = selectedLength >= 2;

  const items = useMemo<MenuItem[]>(
    () => {
      const baseItems: MenuItem[] = [
        { label: "Undo", shortcut: `${modifier} Z`, action: undo, disabled: historyLength === 0 },
        { label: "Redo", shortcut: `Shift ${modifier} Z`, action: redo, disabled: futureLength === 0 },
        { kind: "separator" },
        { label: "Cut", shortcut: `${modifier} X`, action: cutSelected, disabled: selectedLength === 0 },
        { label: "Copy", shortcut: `${modifier} C`, action: copySelected, disabled: selectedLength === 0 },
        { label: "Paste", shortcut: `${modifier} V`, action: pasteClipboard, disabled: clipboardLength === 0 },
        { label: "Select All", shortcut: `${modifier} A`, action: selectAllItems },
        { kind: "separator" },
        {
          label: "Bring to Front",
          shortcut: `Shift ${modifier} ]`,
          action: () => reorderSelectedLayer("front"),
          icon: <Layers2 size={14} />,
          disabled: selectedLength === 0,
        },
        {
          label: "Bring Forward",
          shortcut: `${modifier} ]`,
          action: () => reorderSelectedLayer("forward"),
          icon: <Layers2 size={14} />,
          disabled: selectedLength === 0,
        },
        {
          label: "Send Backward",
          shortcut: `${modifier} [`,
          action: () => reorderSelectedLayer("backward"),
          icon: <Layers2 size={14} />,
          disabled: selectedLength === 0,
        },
        {
          label: "Send to Back",
          shortcut: `Shift ${modifier} [`,
          action: () => reorderSelectedLayer("back"),
          icon: <Layers2 size={14} />,
          disabled: selectedLength === 0,
        },
      ];

      const shapeActionItems: MenuItem[] = showShapeActions
        ? [
            { kind: "separator" },
            {
              label: "Union",
              shortcut: "Alt Shift U",
              action: () => combineSelectedShapes("union"),
              icon: <Combine size={14} />,
            },
            {
              label: "Subtract",
              shortcut: "Alt Shift S",
              action: () => combineSelectedShapes("subtract"),
              icon: <Minus size={14} />,
            },
            {
              label: "Intersect",
              shortcut: "Alt Shift I",
              action: () => combineSelectedShapes("intersect"),
              icon: <SquaresIntersect size={14} />,
            },
            {
              label: "Exclude",
              shortcut: "Alt Shift E",
              action: () => combineSelectedShapes("exclude"),
              icon: <Blend size={14} />,
            },
            {
              label: "Flatten",
              shortcut: "Alt Shift F",
              action: flattenSelected,
              icon: <SeparatorHorizontal size={14} />,
            },
            { kind: "separator" },
            {
              label: "Group",
              shortcut: `${modifier} G`,
              action: groupSelected,
              icon: <Layers2 size={14} />,
            },
            {
              label: "Wrap in new section",
              shortcut: `${modifier} S`,
              action: wrapSelectionInSection,
              icon: <Section size={14} />,
            },
          ]
        : [];

      return [
        ...baseItems,
        ...shapeActionItems,
        { kind: "separator" },
        {
          label: "Fullscreen",
          shortcut: "F11",
          action: () => {
            if (document.fullscreenElement) void document.exitFullscreen();
            else void document.documentElement.requestFullscreen();
          },
        },
        { kind: "separator" },
        { label: "Reload", shortcut: `${modifier} R`, action: () => window.location.reload() },
      ];
    },
    [
      clipboardLength,
      combineSelectedShapes,
      copySelected,
      cutSelected,
      flattenSelected,
      futureLength,
      groupSelected,
      historyLength,
      modifier,
      pasteClipboard,
      redo,
      reorderSelectedLayer,
      selectAllItems,
      selectedLength,
      showShapeActions,
      undo,
      wrapSelectionInSection,
    ],
  );

  useEffect(() => {
    if (!position) return;

    function close() {
      setPosition(null);
    }

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") close();
    }

    window.addEventListener("click", close);
    window.addEventListener("contextmenu", close);
    window.addEventListener("resize", close);
    window.addEventListener("scroll", close, true);
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("click", close);
      window.removeEventListener("contextmenu", close);
      window.removeEventListener("resize", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [position]);

  return (
    <div
      className="contents"
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setPosition(fitToViewport({ x: event.clientX, y: event.clientY }, showShapeActions));
      }}
    >
      {children}
      {position ? (
        <div
          role="menu"
          aria-label="Editor context menu"
          className="fixed z-50 w-52 overflow-hidden rounded-md border border-white/10 bg-[#171717] py-1 text-[11px] font-semibold text-zinc-100 shadow-[0_18px_48px_rgba(0,0,0,0.5)]"
          style={{ left: position.x, top: position.y }}
          onClick={(event) => event.stopPropagation()}
          onContextMenu={(event) => event.preventDefault()}
        >
          {items.map((item, index) =>
            item.kind === "separator" ? (
              <div key={index} className="my-1 h-px bg-zinc-800" />
            ) : (
              <button
                key={item.label}
                role="menuitem"
                type="button"
                className="grid h-8 w-full grid-cols-[16px_1fr_auto] items-center gap-2 px-3 text-left text-zinc-100 hover:bg-zinc-800/80 disabled:text-zinc-600 disabled:hover:bg-transparent"
                disabled={item.disabled}
                onClick={() => {
                  item.action();
                  setPosition(null);
                }}
              >
                <span className="text-zinc-400">{item.icon ?? <Layers2 size={13} className="opacity-0" />}</span>
                <span>{item.label}</span>
                <span className="font-normal text-zinc-500">{item.shortcut}</span>
              </button>
            ),
          )}
        </div>
      ) : null}
    </div>
  );
}
