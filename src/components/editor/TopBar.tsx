"use client";

import { useRef, useState } from "react";
import {
  Blend,
  ChevronDown,
  Circle,
  Combine,
  Download,
  Frame,
  Layers2,
  Minus,
  Redo2,
  Scissors,
  Section,
  SeparatorHorizontal,
  SquarePen,
  SquaresIntersect,
  Trash2,
  Undo2,
  Upload,
} from "lucide-react";
import { MenuItem, Popover, ToolButton } from "./EditorControls";
import { createTextItem, getSelectedFrame } from "@/lib/editor/project";
import { SCENE_PRESETS } from "@/lib/editor/scene-presets";
import { useEditorStore } from "@/lib/editor/store";
import { exportProjectOnWeb } from "@/lib/media/export";
import { fileToAsset, isWebExportSupported } from "@/lib/media/probe";

export function TopBar() {
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [shapeMenuOpen, setShapeMenuOpen] = useState(false);
  const [sceneMenuOpen, setSceneMenuOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState("");
  const project = useEditorStore((state) => state.project);
  const selectedItemIds = useEditorStore((state) => state.selectedItemIds);
  const playhead = useEditorStore((state) => state.playhead);
  const historyLength = useEditorStore((state) => state.history.length);
  const futureLength = useEditorStore((state) => state.future.length);
  const addAssetWithItem = useEditorStore((state) => state.addAssetWithItem);
  const addItem = useEditorStore((state) => state.addItem);
  const addSceneFromPreset = useEditorStore((state) => state.addSceneFromPreset);
  const renameProject = useEditorStore((state) => state.renameProject);
  const resetProject = useEditorStore((state) => state.resetProject);
  const undo = useEditorStore((state) => state.undo);
  const redo = useEditorStore((state) => state.redo);
  const deleteSelected = useEditorStore((state) => state.deleteSelected);
  const splitSelected = useEditorStore((state) => state.splitSelected);
  const combineSelectedShapes = useEditorStore((state) => state.combineSelectedShapes);
  const flattenSelected = useEditorStore((state) => state.flattenSelected);
  const groupSelected = useEditorStore((state) => state.groupSelected);
  const wrapSelectionInSection = useEditorStore((state) => state.wrapSelectionInSection);
  const selectedItem = project.items.find((item) => item.id === selectedItemIds[0]);
  const exportFrame = getSelectedFrame(project);
  const canSplit =
    Boolean(selectedItem && selectedItem.kind !== "frame" && selectedItem.kind !== "section") &&
    project.tracks.some((track) => track.itemIds.includes(selectedItem!.id) && !track.locked) &&
    selectedItem !== undefined &&
    playhead > selectedItem.start + 0.1 &&
    playhead < selectedItem.start + selectedItem.duration - 0.1;
  const canDelete = selectedItemIds.some((id) => project.items.some((item) => item.id === id));
  const showShapeActions = selectedItemIds.length >= 2;

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setMessage("Reading media...");
    for (const file of Array.from(files)) {
      const asset = await fileToAsset(file);
      if (asset) addAssetWithItem(asset);
    }
    setMessage("");
  }

  async function exportVideo() {
    if (!isWebExportSupported()) {
      setMessage("Browser export needs Chrome or Edge with WebCodecs enabled.");
      return;
    }

    try {
      setExporting(true);
      setProgress(0);
      setMessage("Rendering MP4...");
      const controller = new AbortController();
      abortRef.current = controller;
      const blob = await exportProjectOnWeb(project, setProgress, controller.signal);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${project.name.replace(/\W+/g, "-").toLowerCase() || "vidlt-export"}.mp4`;
      link.click();
      URL.revokeObjectURL(url);
      setMessage("Export complete.");
    } catch (error) {
      if ((error as Error).name !== "AbortError") {
        setMessage((error as Error).message || "Export failed.");
      }
    } finally {
      setExporting(false);
      abortRef.current = null;
    }
  }

  return (
    <header className="grid h-10 shrink-0 grid-cols-[240px_1fr_244px] items-center border-b border-zinc-800 bg-[#181818] text-zinc-100 max-lg:grid-cols-[1fr_auto]">
      <div className="flex h-full min-w-0 items-center gap-3 border-r border-zinc-800 px-3">
        <div className="relative">
        <button className="tool-button" title="Project menu" type="button" onClick={() => setMenuOpen((open) => !open)}>
          <Circle size={15} />
        </button>
          {menuOpen ? (
            <Popover onClose={() => setMenuOpen(false)}>
              <MenuItem
                onClick={() => {
                  const name = window.prompt("Project name", project.name);
                  if (name !== null) renameProject(name);
                  setMenuOpen(false);
                }}
              >
                Rename project
              </MenuItem>
              <MenuItem
                onClick={() => {
                  if (window.confirm("Reset this local project?")) resetProject();
                  setMenuOpen(false);
                }}
              >
                Reset project
              </MenuItem>
              <div className="px-2 py-2 text-[11px] leading-5 text-zinc-500">
                {project.items.length} items · {project.assets.length} assets · {project.duration.toFixed(1)}s
              </div>
            </Popover>
          ) : null}
        </div>
        <ChevronDown size={12} className="text-zinc-500" />
        <p className="min-w-0 truncate text-xs font-medium text-zinc-300">{project.name}</p>
      </div>

      <div className="flex items-center justify-center gap-1 max-lg:hidden">
        <ToolButton onClick={() => inputRef.current?.click()} title="Import media">
          <Upload size={16} />
        </ToolButton>
          <ToolButton onClick={() => addItem(createTextItem(), false)} title="Add text">
            <SquarePen size={16} />
          </ToolButton>
        <div className="relative">
          <ToolButton active={sceneMenuOpen} onClick={() => setSceneMenuOpen((open) => !open)} title="Insert scene">
            <Frame size={16} />
          </ToolButton>
          {sceneMenuOpen ? (
            <Popover onClose={() => setSceneMenuOpen(false)}>
              {SCENE_PRESETS.slice(0, 8).map((preset) => (
                <MenuItem
                  key={preset.id}
                  onClick={() => {
                    addSceneFromPreset(preset);
                    setSceneMenuOpen(false);
                  }}
                >
                  <span>{preset.label}</span>
                  <span className="font-mono text-[10px] text-zinc-500">
                    {preset.width}x{preset.height}
                  </span>
                </MenuItem>
              ))}
            </Popover>
          ) : null}
        </div>
        <span className="mx-1 h-5 w-px bg-zinc-700" />
        <ToolButton onClick={undo} title="Undo (Ctrl+Z)" disabled={historyLength === 0}>
          <Undo2 size={16} />
        </ToolButton>
        <ToolButton onClick={redo} title="Redo (Ctrl+Y)" disabled={futureLength === 0}>
          <Redo2 size={16} />
        </ToolButton>
        <ToolButton onClick={splitSelected} title="Split selected at playhead" disabled={!canSplit}>
          <Scissors size={16} />
        </ToolButton>
        {showShapeActions ? (
          <div className="relative">
          <ToolButton
            active={shapeMenuOpen}
            title="Shape actions"
            onClick={() => setShapeMenuOpen((open) => !open)}
          >
            <Layers2 size={16} />
          </ToolButton>
          {shapeMenuOpen ? (
            <Popover onClose={() => setShapeMenuOpen(false)}>
              <MenuItem
                onClick={() => {
                  combineSelectedShapes("union");
                  setShapeMenuOpen(false);
                }}
              >
                <span className="flex items-center gap-2"><Combine size={14} />Union</span>
                <span className="text-[10px] text-zinc-500">Alt+Shift+U</span>
              </MenuItem>
              <MenuItem
                onClick={() => {
                  combineSelectedShapes("subtract");
                  setShapeMenuOpen(false);
                }}
              >
                <span className="flex items-center gap-2"><Minus size={14} />Subtract</span>
                <span className="text-[10px] text-zinc-500">Alt+Shift+S</span>
              </MenuItem>
              <MenuItem
                onClick={() => {
                  combineSelectedShapes("intersect");
                  setShapeMenuOpen(false);
                }}
              >
                <span className="flex items-center gap-2"><SquaresIntersect size={14} />Intersect</span>
                <span className="text-[10px] text-zinc-500">Alt+Shift+I</span>
              </MenuItem>
              <MenuItem
                onClick={() => {
                  combineSelectedShapes("exclude");
                  setShapeMenuOpen(false);
                }}
              >
                <span className="flex items-center gap-2"><Blend size={14} />Exclude</span>
                <span className="text-[10px] text-zinc-500">Alt+Shift+E</span>
              </MenuItem>
              <MenuItem
                onClick={() => {
                  flattenSelected();
                  setShapeMenuOpen(false);
                }}
              >
                <span className="flex items-center gap-2"><SeparatorHorizontal size={14} />Flatten</span>
                <span className="text-[10px] text-zinc-500">Alt+Shift+F</span>
              </MenuItem>
              <div className="my-1 h-px bg-zinc-800" />
              <MenuItem
                onClick={() => {
                  groupSelected();
                  setShapeMenuOpen(false);
                }}
              >
                <span className="flex items-center gap-2"><Layers2 size={14} />Group</span>
                <span className="text-[10px] text-zinc-500">Ctrl+G</span>
              </MenuItem>
              <MenuItem
                onClick={() => {
                  wrapSelectionInSection();
                  setShapeMenuOpen(false);
                }}
              >
                <span className="flex items-center gap-2"><Section size={14} />Wrap in new section</span>
                <span className="text-[10px] text-zinc-500">Ctrl+S</span>
              </MenuItem>
            </Popover>
          ) : null}
          </div>
        ) : null}
        <ToolButton onClick={deleteSelected} title="Delete selected (Del)" disabled={!canDelete}>
          <Trash2 size={16} />
        </ToolButton>
      </div>

      <div className="flex h-full items-center justify-end gap-2 border-l border-zinc-800 px-3">
        {message ? (
          <span className="hidden text-xs text-zinc-400 md:inline">{message}</span>
        ) : exportFrame ? (
          <span className="hidden text-xs text-zinc-500 md:inline">
            {Math.round(exportFrame.width)}x{Math.round(exportFrame.height)}
          </span>
        ) : null}
        {exporting ? (
          <button
            className="h-7 rounded-md border border-red-500 px-3 text-xs text-red-200"
            onClick={() => abortRef.current?.abort()}
          >
            Cancel {Math.round(progress * 100)}%
          </button>
        ) : (
          <button
            className="flex h-7 items-center gap-2 rounded-md bg-zinc-100 px-3 text-xs font-semibold text-zinc-950 hover:bg-white"
            onClick={exportVideo}
          >
            <Download size={15} />
            Export
          </button>
        )}
      </div>

      <input
        ref={inputRef}
        className="hidden"
        type="file"
        multiple
        accept="video/*,image/*,audio/*"
        onChange={(event) => void onFiles(event.target.files)}
      />
    </header>
  );
}
