"use client";

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { AssetBin } from "./AssetBin";
import { CanvasStage } from "./CanvasStage";
import { ContextMenu } from "./ContextMenu";
import { RightSidebar } from "./RightSidebar";
import { Timeline } from "./Timeline";
import { TopBar } from "./TopBar";
import { useEditorStore } from "@/lib/editor/store";
import { fileToAsset } from "@/lib/media/probe";

function isEditableElement(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return (
    ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
    target.isContentEditable ||
    Boolean(target.closest("[contenteditable='true']"))
  );
}

function getClipboardImageFiles(dataTransfer: DataTransfer | null) {
  if (!dataTransfer) return [];

  const itemFiles = Array.from(dataTransfer.items)
    .filter((item) => item.kind === "file" && item.type.startsWith("image/"))
    .map((item) => item.getAsFile())
    .filter((file): file is File => Boolean(file));

  if (itemFiles.length) return itemFiles;

  return Array.from(dataTransfer.files).filter((file) => file.type.startsWith("image/"));
}

export function EditorApp() {
  const [timelineHeight, setTimelineHeight] = useState(220);
  const [assetSidebarWidth, setAssetSidebarWidth] = useState(240);
  const sidebarDragRef = useRef<{ pointerId: number; startX: number; startWidth: number } | null>(null);
  const load = useEditorStore((state) => state.load);
  const hydrated = useEditorStore((state) => state.hydrated);
  const deleteSelected = useEditorStore((state) => state.deleteSelected);
  const copySelected = useEditorStore((state) => state.copySelected);
  const cutSelected = useEditorStore((state) => state.cutSelected);
  const pasteClipboard = useEditorStore((state) => state.pasteClipboard);
  const duplicateSelected = useEditorStore((state) => state.duplicateSelected);
  const rippleDeleteSelected = useEditorStore((state) => state.rippleDeleteSelected);
  const rippleDeleteLeft = useEditorStore((state) => state.rippleDeleteLeft);
  const rippleDeleteRight = useEditorStore((state) => state.rippleDeleteRight);
  const splitTargeted = useEditorStore((state) => state.splitTargeted);
  const nudgeSelected = useEditorStore((state) => state.nudgeSelected);
  const setTimelineTool = useEditorStore((state) => state.setTimelineTool);
  const setTimelineSnapping = useEditorStore((state) => state.setTimelineSnapping);
  const timelineSnapping = useEditorStore((state) => state.timelineSnapping);
  const addMarker = useEditorStore((state) => state.addMarker);
  const setInPoint = useEditorStore((state) => state.setInPoint);
  const setOutPoint = useEditorStore((state) => state.setOutPoint);
  const clearInOut = useEditorStore((state) => state.clearInOut);
  const goToNextEdit = useEditorStore((state) => state.goToNextEdit);
  const goToPreviousEdit = useEditorStore((state) => state.goToPreviousEdit);
  const selectAllItems = useEditorStore((state) => state.selectAllItems);
  const selectedItemCount = useEditorStore((state) => state.selectedItemIds.length);
  const clipboardItemCount = useEditorStore((state) => state.clipboardItems.length);
  const combineSelectedShapes = useEditorStore((state) => state.combineSelectedShapes);
  const flattenSelected = useEditorStore((state) => state.flattenSelected);
  const groupSelected = useEditorStore((state) => state.groupSelected);
  const wrapSelectionInSection = useEditorStore((state) => state.wrapSelectionInSection);
  const reorderSelectedLayer = useEditorStore((state) => state.reorderSelectedLayer);
  const select = useEditorStore((state) => state.select);
  const addAssetWithItem = useEditorStore((state) => state.addAssetWithItem);
  const undo = useEditorStore((state) => state.undo);
  const redo = useEditorStore((state) => state.redo);

  useEffect(() => {
    void load();
  }, [load]);

  function resizeAssetSidebar(width: number) {
    setAssetSidebarWidth(Math.min(360, Math.max(200, width)));
  }

  function onAssetSidebarResizeStart(event: PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    sidebarDragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startWidth: assetSidebarWidth,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function onAssetSidebarResize(event: PointerEvent<HTMLButtonElement>) {
    const drag = sidebarDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    resizeAssetSidebar(drag.startWidth + event.clientX - drag.startX);
  }

  function onAssetSidebarResizeEnd(event: PointerEvent<HTMLButtonElement>) {
    if (sidebarDragRef.current?.pointerId !== event.pointerId) return;
    sidebarDragRef.current = null;
    event.currentTarget.releasePointerCapture(event.pointerId);
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (isEditableElement(event.target)) return;

      const key = event.key.toLowerCase();
      const usesCommandKey = event.ctrlKey || event.metaKey;

      if (event.altKey && event.shiftKey && selectedItemCount >= 2) {
        if (key === "u") {
          event.preventDefault();
          combineSelectedShapes("union");
          return;
        }
        if (key === "s") {
          event.preventDefault();
          combineSelectedShapes("subtract");
          return;
        }
        if (key === "i") {
          event.preventDefault();
          combineSelectedShapes("intersect");
          return;
        }
        if (key === "e") {
          event.preventDefault();
          combineSelectedShapes("exclude");
          return;
        }
        if (key === "f") {
          event.preventDefault();
          flattenSelected();
          return;
        }
      }

      if (event.key === "Delete" || event.key === "Backspace") {
        event.preventDefault();
        if (event.shiftKey) rippleDeleteSelected();
        else deleteSelected();
        return;
      }
      if (event.key === "Escape") {
        select([]);
        return;
      }
      if (!usesCommandKey) {
        if (key === "v") setTimelineTool("selection");
        else if (key === "a") setTimelineTool(event.shiftKey ? "track-select-backward" : "track-select-forward");
        else if (key === "b") setTimelineTool("ripple");
        else if (key === "n") setTimelineTool("rolling");
        else if (key === "r") setTimelineTool("rate-stretch");
        else if (key === "c") setTimelineTool("razor");
        else if (key === "y") setTimelineTool("slip");
        else if (key === "u") setTimelineTool("slide");
        else if (key === "h") setTimelineTool("hand");
        else if (key === "s") setTimelineSnapping(!timelineSnapping);
        else if (key === "m") addMarker();
        else if (key === "i") setInPoint();
        else if (key === "o") setOutPoint();
        else if (key === "q") rippleDeleteLeft();
        else if (key === "w") rippleDeleteRight();
        else if (event.key === "ArrowUp") goToPreviousEdit();
        else if (event.key === "ArrowDown") goToNextEdit();
        else if (event.key === "ArrowLeft" && event.altKey) nudgeSelected(event.shiftKey ? -5 : -1);
        else if (event.key === "ArrowRight" && event.altKey) nudgeSelected(event.shiftKey ? 5 : 1);
        else return;
        event.preventDefault();
        return;
      }

      if (key === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (key === "y") {
        event.preventDefault();
        redo();
        return;
      }
      if (key === "x" && event.shiftKey) {
        event.preventDefault();
        clearInOut();
        return;
      }
      if (key === "x") {
        event.preventDefault();
        cutSelected();
        return;
      }
      if (key === "c") {
        event.preventDefault();
        copySelected();
        return;
      }
      if (key === "v" && clipboardItemCount > 0) {
        event.preventDefault();
        pasteClipboard();
        return;
      }
      if (key === "d") {
        event.preventDefault();
        duplicateSelected();
        return;
      }
      if (key === "k") {
        event.preventDefault();
        splitTargeted();
        return;
      }
      if (key === "g" && selectedItemCount >= 2) {
        event.preventDefault();
        groupSelected();
        return;
      }
      if (event.key === "]") {
        event.preventDefault();
        reorderSelectedLayer(event.shiftKey ? "front" : "forward");
        return;
      }
      if (event.key === "[") {
        event.preventDefault();
        reorderSelectedLayer(event.shiftKey ? "back" : "backward");
        return;
      }
      if (key === "s" && selectedItemCount >= 2) {
        event.preventDefault();
        wrapSelectionInSection();
        return;
      }
      if (key === "a") {
        event.preventDefault();
        selectAllItems();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    copySelected,
    clipboardItemCount,
    addMarker,
    clearInOut,
    combineSelectedShapes,
    cutSelected,
    deleteSelected,
    duplicateSelected,
    flattenSelected,
    goToNextEdit,
    goToPreviousEdit,
    groupSelected,
    nudgeSelected,
    pasteClipboard,
    rippleDeleteLeft,
    rippleDeleteRight,
    rippleDeleteSelected,
    redo,
    reorderSelectedLayer,
    select,
    selectedItemCount,
    selectAllItems,
    setInPoint,
    setOutPoint,
    setTimelineSnapping,
    setTimelineTool,
    splitTargeted,
    timelineSnapping,
    undo,
    wrapSelectionInSection,
  ]);

  useEffect(() => {
    async function onPaste(event: ClipboardEvent) {
      if (isEditableElement(event.target)) return;

      const imageFiles = getClipboardImageFiles(event.clipboardData);
      if (!imageFiles.length) {
        event.preventDefault();
        pasteClipboard();
        return;
      }

      event.preventDefault();
      for (const file of imageFiles) {
        const asset = await fileToAsset(file);
        if (asset) addAssetWithItem(asset);
      }
    }

    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [addAssetWithItem, pasteClipboard]);

  if (!hydrated) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[#171717] text-sm text-zinc-400">
        Loading local studio...
      </div>
    );
  }

  return (
    <ContextMenu>
      <div className="flex h-dvh min-h-0 flex-col overflow-hidden bg-[#171717] text-zinc-100">
        <TopBar />
        <main
          className="grid min-h-0 flex-1 grid-cols-[var(--asset-sidebar-width)_minmax(0,1fr)_244px] max-xl:grid-cols-[var(--asset-sidebar-width)_minmax(0,1fr)_236px] max-lg:grid-cols-[minmax(0,1fr)]"
          style={{ "--asset-sidebar-width": `${assetSidebarWidth}px` } as CSSProperties}
        >
          <div className="relative min-h-0 max-lg:hidden">
            <AssetBin />
            <button
              type="button"
              aria-label="Resize asset sidebar"
              className="absolute -right-1 top-0 z-30 h-full w-2 cursor-ew-resize touch-none border-x border-transparent transition hover:border-sky-500/40 focus-visible:border-sky-400"
              title="Resize sidebar"
              onPointerDown={onAssetSidebarResizeStart}
              onPointerMove={onAssetSidebarResize}
              onPointerUp={onAssetSidebarResizeEnd}
              onPointerCancel={onAssetSidebarResizeEnd}
            />
          </div>
          <div
            className="grid min-h-0"
            style={{ gridTemplateRows: `minmax(0, 1fr) ${timelineHeight}px` }}
          >
            <CanvasStage />
            <Timeline height={timelineHeight} onResizeHeight={setTimelineHeight} />
          </div>
          <div className="min-h-0 min-w-0 max-lg:hidden">
            <RightSidebar />
          </div>
        </main>
      </div>
    </ContextMenu>
  );
}
