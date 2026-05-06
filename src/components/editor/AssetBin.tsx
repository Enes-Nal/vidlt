"use client";

import { useMemo, useRef, useState } from "react";
import { ImageIcon, Layers, Music, Plus, Search, SlidersHorizontal, Trash2, Video } from "lucide-react";
import { MenuItem, Popover, ToolButton } from "./EditorControls";
import { SCENE_CATEGORIES, SCENE_PRESETS } from "@/lib/editor/scene-presets";
import { useEditorStore } from "@/lib/editor/store";
import { fileToAsset } from "@/lib/media/probe";
import type { AssetFilter } from "@/lib/editor/types";

export function AssetBin() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const assets = useEditorStore((state) => state.project.assets);
  const items = useEditorStore((state) => state.project.items);
  const frames = useMemo(() => items.filter((item) => item.kind === "frame"), [items]);
  const selectedFrameId = useEditorStore((state) => state.project.selectedFrameId);
  const assetFilter = useEditorStore((state) => state.assetFilter);
  const assetSearch = useEditorStore((state) => state.assetSearch);
  const selectedAssetId = useEditorStore((state) => state.selectedAssetId);
  const addAssetWithItem = useEditorStore((state) => state.addAssetWithItem);
  const addItemFromAsset = useEditorStore((state) => state.addItemFromAsset);
  const addSceneFromPreset = useEditorStore((state) => state.addSceneFromPreset);
  const deleteAsset = useEditorStore((state) => state.deleteAsset);
  const setAssetFilter = useEditorStore((state) => state.setAssetFilter);
  const setAssetSearch = useEditorStore((state) => state.setAssetSearch);
  const setSelectedAsset = useEditorStore((state) => state.setSelectedAsset);
  const setSelectedFrame = useEditorStore((state) => state.setSelectedFrame);
  const select = useEditorStore((state) => state.select);
  const filteredAssets = assets.filter((asset) => {
    const matchesKind = assetFilter === "all" || asset.kind === assetFilter;
    const matchesSearch = asset.name.toLowerCase().includes(assetSearch.trim().toLowerCase());
    return matchesKind && matchesSearch;
  });
  const layerRows = useMemo(() => {
    const byParent = new Map<string, typeof items>();
    for (const item of items.slice().sort((a, b) => a.zIndex - b.zIndex)) {
      const key = item.parentFrameId ?? "__root__";
      byParent.set(key, [...(byParent.get(key) ?? []), item]);
    }
    const rows: Array<{ id: string; depth: number }> = [];
    const visit = (parentId: string, depth: number) => {
      for (const item of byParent.get(parentId) ?? []) {
        rows.push({ id: item.id, depth });
        if (item.kind === "frame" || item.kind === "boolean" || item.kind === "section") visit(item.id, depth + 1);
      }
    };
    visit("__root__", 0);
    return rows;
  }, [items]);

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    for (const file of Array.from(files)) {
      const asset = await fileToAsset(file);
      if (asset) addAssetWithItem(asset);
    }
    if (inputRef.current) inputRef.current.value = "";
  }

  function chooseFilter(filter: AssetFilter) {
    setAssetFilter(filter);
    setFilterOpen(false);
  }

  return (
    <section className="min-h-0 overflow-auto border-r border-zinc-800 bg-[#1d1d1d]">
      <div className="flex h-12 items-center justify-between px-4">
        <h2 className="text-xs font-semibold text-zinc-50">Scenes</h2>
        <span className="rounded bg-[#2a2a2a] px-1.5 py-0.5 text-[10px] text-zinc-400">{frames.length}</span>
      </div>

      <div className="grid gap-1 px-3 pb-3">
        {frames.map((frame, index) => (
          <button
            key={frame.id}
            type="button"
            className={`grid grid-cols-[1fr_auto] items-center gap-2 rounded-md px-2 py-2 text-left ${
              selectedFrameId === frame.id ? "bg-sky-500/15 text-sky-100 ring-1 ring-sky-500/60" : "text-zinc-300 hover:bg-zinc-800"
            }`}
            onClick={() => {
              setSelectedFrame(frame.id);
              select([frame.id]);
            }}
          >
            <span className="min-w-0 truncate text-[11px] font-medium">{frame.name ?? `Scene ${index + 1}`}</span>
            <span className="font-mono text-[10px] text-zinc-500">
              {Math.round(frame.width)}x{Math.round(frame.height)}
            </span>
          </button>
        ))}
      </div>

      <div className="border-y border-zinc-800 px-4 py-3">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-[11px] font-semibold text-zinc-300">Presets</h3>
          <span className="text-[10px] text-zinc-500">Insert scene</span>
        </div>
        <div className="grid gap-3">
          {SCENE_CATEGORIES.map(({ id, icon: Icon }) => (
            <details key={id} className="group" open={id === "Video"}>
              <summary className="flex cursor-default list-none items-center gap-2 text-[11px] font-medium text-zinc-400 marker:hidden">
                <Icon size={13} />
                {id === "Device" ? "Device (Preview)" : id}
              </summary>
              <div className="mt-1 grid gap-0.5">
                {SCENE_PRESETS.filter((preset) => preset.category === id).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="grid grid-cols-[1fr_auto] rounded px-4 py-1.5 text-left text-[11px] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                    onClick={() => addSceneFromPreset(preset)}
                  >
                    <span className="min-w-0 truncate">{preset.label}</span>
                    <span className="font-mono text-[10px] text-zinc-600">
                      {preset.width}x{preset.height}
                    </span>
                  </button>
                ))}
              </div>
            </details>
          ))}
        </div>
      </div>

      <div className="border-b border-zinc-800 px-4 py-3">
        <div className="mb-2 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-[11px] font-semibold text-zinc-300">
            <Layers size={13} />
            Layers
          </h3>
          <span className="text-[10px] text-zinc-500">{items.length}</span>
        </div>
        <div className="grid max-h-52 gap-0.5 overflow-auto pr-1">
          {layerRows.map(({ id, depth }) => {
            const item = items.find((candidate) => candidate.id === id);
            if (!item) return null;
            return (
              <button
                key={id}
                type="button"
                className="grid grid-cols-[1fr_auto] items-center gap-2 rounded px-2 py-1.5 text-left text-[11px] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                style={{ paddingLeft: 8 + depth * 14 }}
                onClick={() => {
                  if (item.kind === "frame") setSelectedFrame(item.id);
                  select([item.id]);
                }}
              >
                <span className="min-w-0 truncate">{item.name ?? item.text ?? item.kind}</span>
                <span className="text-[10px] capitalize text-zinc-600">{item.kind}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex h-12 items-center justify-between px-4">
        <h2 className="text-xs font-semibold text-zinc-50">
          Media <span className="text-sky-400">({assets.length})</span>
        </h2>
        <div className="flex items-center gap-1">
          <div className="relative">
            <ToolButton title="Asset filters" active={assetFilter !== "all"} onClick={() => setFilterOpen((open) => !open)}>
              <SlidersHorizontal size={14} />
            </ToolButton>
            {filterOpen ? (
              <Popover align="right" onClose={() => setFilterOpen(false)}>
                {(["all", "video", "image", "audio"] as AssetFilter[]).map((filter) => (
                  <MenuItem key={filter} active={assetFilter === filter} onClick={() => chooseFilter(filter)}>
                    <span className="capitalize">{filter}</span>
                    <span>{filter === "all" ? assets.length : assets.filter((asset) => asset.kind === filter).length}</span>
                  </MenuItem>
                ))}
              </Popover>
            ) : null}
          </div>
          <ToolButton title="Add asset" onClick={() => inputRef.current?.click()}>
            <Plus size={15} />
          </ToolButton>
        </div>
      </div>

      <div className="px-4 pb-3">
        <label className="flex h-7 items-center gap-2 rounded-md bg-[#2b2b2b] px-2 text-zinc-500">
          <Search size={13} />
          <input
            className="h-full min-w-0 flex-1 bg-transparent text-xs text-zinc-300 outline-none placeholder:text-zinc-500"
            placeholder="Search"
            value={assetSearch}
            onChange={(event) => setAssetSearch(event.target.value)}
          />
        </label>
      </div>

      <div className="grid gap-3 px-4 pb-4">
        {assets.length === 0 ? (
          <div className="rounded-md border border-dashed border-zinc-700 bg-[#202020] p-3 text-xs leading-5 text-zinc-500">
            Import media from the toolbar or drop files on the canvas.
          </div>
        ) : null}

        {assets.length > 0 && filteredAssets.length === 0 ? (
          <div className="rounded-md border border-zinc-800 bg-[#202020] p-3 text-xs leading-5 text-zinc-500">
            No assets match this search.
          </div>
        ) : null}

        {filteredAssets.map((asset) => {
          const Icon = asset.kind === "video" ? Video : asset.kind === "image" ? ImageIcon : Music;
          return (
            <div
              key={asset.id}
              className="group"
            >
              <button
                type="button"
                className="w-full text-left"
                onClick={() => {
                  setSelectedAsset(asset.id);
                  addItemFromAsset(asset.id);
                }}
                title="Add asset to canvas"
              >
                <div className={`relative aspect-video overflow-hidden rounded-[3px] bg-black ring-1 ${selectedAssetId === asset.id ? "ring-sky-400" : "ring-zinc-700/70 group-hover:ring-sky-500"}`}>
                  {asset.kind === "image" && asset.objectUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={asset.objectUrl} alt="" className="h-full w-full object-cover" />
                  ) : null}
                  {asset.kind === "video" && asset.poster ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={asset.poster} alt="" className="h-full w-full object-cover" />
                  ) : null}
                  {asset.kind === "audio" || (!asset.poster && asset.kind !== "image") ? (
                    <div className="flex h-full items-center justify-center text-zinc-500">
                      <Icon size={18} />
                    </div>
                  ) : null}
                  <span className="absolute left-1 top-1 rounded-sm bg-black/70 px-1 font-mono text-[10px] text-white">
                    {asset.duration.toFixed(1)}s
                  </span>
                </div>
                <p className="mt-1 truncate pr-7 text-[11px] text-zinc-300">{asset.name}</p>
              </button>
              <button
                type="button"
                className="float-right -mt-6 flex size-6 items-center justify-center rounded text-zinc-500 opacity-0 transition hover:bg-red-500/15 hover:text-red-300 focus:opacity-100 group-hover:opacity-100"
                title={`Delete ${asset.name}`}
                onClick={() => deleteAsset(asset.id)}
              >
                <Trash2 size={13} />
              </button>
            </div>
          );
        })}
      </div>
      <input
        ref={inputRef}
        className="hidden"
        type="file"
        multiple
        accept="video/*,image/*,audio/*"
        onChange={(event) => void onFiles(event.target.files)}
      />
    </section>
  );
}
