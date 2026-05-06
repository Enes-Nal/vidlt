"use client";

import { useEffect, useState } from "react";
import { AssetBin } from "./AssetBin";
import { CanvasStage } from "./CanvasStage";
import { ContextMenu } from "./ContextMenu";
import { Inspector } from "./Inspector";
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
  const load = useEditorStore((state) => state.load);
  const hydrated = useEditorStore((state) => state.hydrated);
  const deleteSelected = useEditorStore((state) => state.deleteSelected);
  const copySelected = useEditorStore((state) => state.copySelected);
  const cutSelected = useEditorStore((state) => state.cutSelected);
  const pasteClipboard = useEditorStore((state) => state.pasteClipboard);
  const duplicateSelected = useEditorStore((state) => state.duplicateSelected);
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
        deleteSelected();
        return;
      }
      if (event.key === "Escape") {
        select([]);
        return;
      }
      if (!usesCommandKey) return;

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
    combineSelectedShapes,
    cutSelected,
    deleteSelected,
    duplicateSelected,
    flattenSelected,
    groupSelected,
    pasteClipboard,
    redo,
    reorderSelectedLayer,
    select,
    selectedItemCount,
    selectAllItems,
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
        <main className="grid min-h-0 flex-1 grid-cols-[240px_minmax(0,1fr)_244px] max-xl:grid-cols-[210px_minmax(0,1fr)_236px] max-lg:grid-cols-[minmax(0,1fr)]">
          <div className="min-h-0 max-lg:hidden">
            <AssetBin />
          </div>
          <div
            className="grid min-h-0"
            style={{ gridTemplateRows: `minmax(0, 1fr) ${timelineHeight}px` }}
          >
            <CanvasStage />
            <Timeline height={timelineHeight} onResizeHeight={setTimelineHeight} />
          </div>
          <div className="min-h-0 min-w-0 max-lg:hidden">
            <Inspector />
          </div>
        </main>
      </div>
    </ContextMenu>
  );
}
