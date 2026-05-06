"use client";

import { create } from "zustand";
import {
  addItemToProject,
  cloneItemsForProject,
  createBooleanItem,
  createDefaultProject,
  createGroupItem,
  createSectionItem,
  createSceneFromPreset,
  fitAssetInsideFrame,
  getDescendantIds,
  getSelectedFrame,
  getItemGlobalBounds,
  createItemForAsset,
  isBooleanChildItem,
  reparentItem as reparentProjectItem,
  removeAsset,
  removeItems,
  reorderItemsLayer,
  splitItem,
  updateItem as updateProjectItem,
  type LayerMove,
} from "./project";
import { loadBlob, loadLatestProject, saveProject } from "./db";
import type { ScenePreset } from "./scene-presets";
import type { AssetFilter, CanvasItem, CanvasItemFit, EditorAsset, EditorProject, ProjectSnapshot, ShapeBooleanOperation, TimelineTrack, Viewport } from "./types";

type EditorState = {
  project: EditorProject;
  selectedItemIds: string[];
  clipboardItems: CanvasItem[];
  assetFilter: AssetFilter;
  assetSearch: string;
  selectedAssetId: string | null;
  selectedTrackId: string | null;
  gridVisible: boolean;
  viewport: Viewport;
  playhead: number;
  playing: boolean;
  history: ProjectSnapshot[];
  future: ProjectSnapshot[];
  hydrated: boolean;
  load: () => Promise<void>;
  persist: () => Promise<void>;
  pushHistory: () => void;
  undo: () => void;
  redo: () => void;
  setProject: (project: EditorProject) => void;
  renameProject: (name: string) => void;
  resetProject: () => void;
  addAssetWithItem: (asset: EditorAsset) => void;
  deleteAsset: (assetId: string) => void;
  addItemFromAsset: (assetId: string) => void;
  addSceneFromPreset: (preset: ScenePreset) => void;
  addItem: (item: CanvasItem, select?: boolean) => void;
  updateItem: (id: string, patch: Partial<CanvasItem>, history?: boolean) => void;
  reparentItem: (id: string, parentFrameId?: string, history?: boolean) => void;
  updateTrack: (id: string, patch: Partial<TimelineTrack>) => void;
  deleteSelected: () => void;
  copySelected: () => void;
  cutSelected: () => void;
  pasteClipboard: () => void;
  duplicateSelected: () => void;
  duplicateItems: (ids: string[], offset?: number) => string[];
  selectAllItems: () => void;
  splitSelected: () => void;
  combineSelectedShapes: (operation: ShapeBooleanOperation) => void;
  flattenSelected: () => void;
  groupSelected: () => void;
  wrapSelectionInSection: () => void;
  setSelectedFit: (fit: CanvasItemFit) => void;
  setSelectedRadius: (radius: number) => void;
  toggleSelectedAspectLock: () => void;
  adjustSelectedSpeed: (factor: number) => void;
  upscaleSelected: () => void;
  reorderSelectedLayer: (move: LayerMove) => void;
  select: (ids: string[]) => void;
  setAssetFilter: (filter: AssetFilter) => void;
  setAssetSearch: (search: string) => void;
  setSelectedAsset: (id: string | null) => void;
  setSelectedTrack: (id: string | null) => void;
  setGridVisible: (visible: boolean) => void;
  setViewport: (viewport: Viewport) => void;
  setViewportZoom: (zoom: number) => void;
  setPlayhead: (seconds: number) => void;
  setPlaying: (playing: boolean) => void;
  setSelectedFrame: (id: string) => void;
};

const snapshot = (state: Pick<EditorState, "project" | "selectedItemIds" | "playhead">) => ({
  project: structuredClone(state.project),
  selectedItemIds: [...state.selectedItemIds],
  playhead: state.playhead,
});

function selectedDrawableItems(project: EditorProject, selectedItemIds: string[]) {
  const selected = new Set(selectedItemIds);
  return project.items.filter((item) => selected.has(item.id) && item.kind !== "frame" && item.kind !== "section");
}

function selectedGroupableItems(project: EditorProject, selectedItemIds: string[]) {
  const selected = new Set(selectedItemIds);
  const selectedItems = project.items.filter((item) => selected.has(item.id) && item.kind !== "frame" && item.kind !== "section");
  return selectedItems.filter((item) => {
    let parentId = item.parentFrameId;
    const seen = new Set<string>();
    while (parentId && !seen.has(parentId)) {
      if (selected.has(parentId)) return false;
      seen.add(parentId);
      parentId = project.items.find((candidate) => candidate.id === parentId)?.parentFrameId;
    }
    return true;
  });
}

function selectedBooleanItems(project: EditorProject, selectedItemIds: string[]) {
  return selectedDrawableItems(project, selectedItemIds).filter(isBooleanChildItem);
}

function boundsForItems(items: CanvasItem[]) {
  const left = Math.min(...items.map((item) => item.x));
  const top = Math.min(...items.map((item) => item.y));
  const right = Math.max(...items.map((item) => item.x + item.width));
  const bottom = Math.max(...items.map((item) => item.y + item.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

function replaceItemsWithShape(
  project: EditorProject,
  sourceItems: CanvasItem[],
  shape: CanvasItem,
): EditorProject {
  const sourceIds = getDescendantIds(project, sourceItems.map((item) => item.id));
  return {
    ...project,
    items: [...project.items.filter((item) => !sourceIds.has(item.id)), shape],
    tracks: project.tracks.map((track, trackIndex) => ({
      ...track,
      itemIds:
        trackIndex === 0
          ? [...track.itemIds.filter((id) => !sourceIds.has(id)), shape.id]
          : track.itemIds.filter((id) => !sourceIds.has(id)),
    })),
    updatedAt: Date.now(),
  };
}

function wrapItemsInContainer(
  project: EditorProject,
  sourceItems: CanvasItem[],
  container: CanvasItem,
): EditorProject {
  const sourceIds = new Set(sourceItems.map((item) => item.id));
  const childItems = sourceItems.map((item) => ({
    ...item,
    parentFrameId: container.id,
    x: item.x - container.x,
    y: item.y - container.y,
  }));

  return {
    ...project,
    items: [
      ...project.items.filter((item) => !sourceIds.has(item.id)),
      container,
      ...childItems,
    ],
    tracks: project.tracks.map((track, trackIndex) => ({
      ...track,
      itemIds:
        trackIndex === 0
          ? [...track.itemIds.filter((id) => !sourceIds.has(id)), container.id]
          : track.itemIds.filter((id) => !sourceIds.has(id)),
    })),
    updatedAt: Date.now(),
  };
}

async function hydrateBlobUrls(project: EditorProject): Promise<EditorProject> {
  const assets = await Promise.all(
    project.assets.map(async (asset) => {
      if (asset.objectUrl) return asset;
      const blob = await loadBlob(asset.blobKey);
      return blob ? { ...asset, objectUrl: URL.createObjectURL(blob) } : asset;
    }),
  );
  return { ...project, assets };
}

export const useEditorStore = create<EditorState>((set, get) => ({
  project: createDefaultProject(),
  selectedItemIds: [],
  clipboardItems: [],
  assetFilter: "all",
  assetSearch: "",
  selectedAssetId: null,
  selectedTrackId: null,
  gridVisible: false,
  viewport: { x: 260, y: 120, zoom: 0.55 },
  playhead: 0,
  playing: false,
  history: [],
  future: [],
  hydrated: false,

  async load() {
    const loaded = await loadLatestProject();
    if (!loaded) {
      set({ hydrated: true });
      await get().persist();
      return;
    }
    set({ project: await hydrateBlobUrls(loaded), hydrated: true });
  },

  async persist() {
    await saveProject(get().project);
  },

  pushHistory() {
    set((state) => ({ history: [...state.history.slice(-39), snapshot(state)], future: [] }));
  },

  undo() {
    const state = get();
    const previous = state.history.at(-1);
    if (!previous) return;
    set({
      project: previous.project,
      selectedItemIds: previous.selectedItemIds,
      playhead: previous.playhead,
      history: state.history.slice(0, -1),
      future: [snapshot(state), ...state.future],
    });
    void get().persist();
  },

  redo() {
    const state = get();
    const next = state.future[0];
    if (!next) return;
    set({
      project: next.project,
      selectedItemIds: next.selectedItemIds,
      playhead: next.playhead,
      history: [...state.history, snapshot(state)],
      future: state.future.slice(1),
    });
    void get().persist();
  },

  setProject(project) {
    get().pushHistory();
    set({ project });
    void get().persist();
  },

  renameProject(name) {
    const trimmed = name.trim();
    if (!trimmed || trimmed === get().project.name) return;
    get().pushHistory();
    set((state) => ({ project: { ...state.project, name: trimmed, updatedAt: Date.now() } }));
    void get().persist();
  },

  resetProject() {
    get().pushHistory();
    const project = createDefaultProject();
    set({
      project,
      selectedItemIds: [],
      clipboardItems: [],
      selectedAssetId: null,
      selectedTrackId: project.tracks[0]?.id ?? null,
      playhead: 0,
      future: [],
    });
    void get().persist();
  },

  addAssetWithItem(asset) {
    get().pushHistory();
    const base = get().project;
    const zIndex = Math.max(0, ...base.items.map((item) => item.zIndex)) + 1;
    const frame = getSelectedFrame(base);
    const start = Math.min(get().playhead, Math.max(0, base.duration - 1));
    const item = frame
      ? fitAssetInsideFrame(asset, frame, zIndex, start)
      : createItemForAsset(asset.id, asset.kind, { start, zIndex });
    set({
      project: addItemToProject({ ...base, assets: [...base.assets, asset] }, item),
      selectedAssetId: asset.id,
      selectedItemIds: [item.id],
    });
    void get().persist();
  },

  deleteAsset(assetId) {
    const state = get();
    if (!state.project.assets.some((asset) => asset.id === assetId)) return;

    const removedItemIds = new Set(
      state.project.items
        .filter((item) => item.assetId === assetId)
        .map((item) => item.id),
    );

    get().pushHistory();
    set((state) => ({
      project: removeAsset(state.project, assetId),
      selectedAssetId: state.selectedAssetId === assetId ? null : state.selectedAssetId,
      selectedItemIds: state.selectedItemIds.filter((id) => !removedItemIds.has(id)),
      clipboardItems: state.clipboardItems.filter((item) => item.assetId !== assetId),
    }));
    void get().persist();
  },

  addItemFromAsset(assetId) {
    const state = get();
    const asset = state.project.assets.find((candidate) => candidate.id === assetId);
    if (!asset) return;
    state.pushHistory();
    const zIndex = Math.max(0, ...state.project.items.map((item) => item.zIndex)) + 1;
    const frame = getSelectedFrame(state.project);
    const start = Math.min(state.playhead, Math.max(0, state.project.duration - 1));
    const item = frame
      ? fitAssetInsideFrame(asset, frame, zIndex, start)
      : createItemForAsset(asset.id, asset.kind, { start, zIndex });
    set((state) => ({
      project: addItemToProject(state.project, item),
      selectedAssetId: asset.id,
      selectedItemIds: [item.id],
    }));
    void get().persist();
  },

  addSceneFromPreset(preset) {
    const state = get();
    const frames = state.project.items.filter((item) => item.kind === "frame");
    const rightEdge = Math.max(0, ...frames.map((frame) => frame.x + frame.width));
    const scene = createSceneFromPreset(preset, {
      x: frames.length ? rightEdge + 160 : 0,
      y: frames.length ? Math.min(...frames.map((frame) => frame.y)) : 0,
      duration: state.project.duration,
    });

    get().pushHistory();
    set((state) => ({
      project: {
        ...addItemToProject(state.project, scene),
        selectedFrameId: scene.id,
        width: scene.width,
        height: scene.height,
      },
      selectedItemIds: [scene.id],
    }));
    void get().persist();
  },

  addItem(item, select = true) {
    get().pushHistory();
    set((state) => ({
      project: addItemToProject(state.project, item),
      selectedItemIds: select ? [item.id] : state.selectedItemIds,
    }));
    void get().persist();
  },

  updateItem(id, patch, history = true) {
    if (history) get().pushHistory();
    set((state) => {
      const project = updateProjectItem(state.project, id, patch);
      const frame = project.items.find((item) => item.id === project.selectedFrameId && item.kind === "frame");
      return {
        project:
          id === project.selectedFrameId && frame
            ? { ...project, width: frame.width, height: frame.height }
            : project,
      };
    });
    void get().persist();
  },

  reparentItem(id, parentFrameId, history = true) {
    if (history) get().pushHistory();
    set((state) => ({ project: reparentProjectItem(state.project, id, parentFrameId) }));
    void get().persist();
  },

  updateTrack(id, patch) {
    get().pushHistory();
    set((state) => ({
      project: {
        ...state.project,
        tracks: state.project.tracks.map((track) => (track.id === id ? { ...track, ...patch } : track)),
        updatedAt: Date.now(),
      },
      selectedTrackId: id,
    }));
    void get().persist();
  },

  deleteSelected() {
    const state = get();
    const removableIds = state.selectedItemIds.filter((id) =>
      state.project.items.some((item) => item.id === id),
    );
    if (!removableIds.length) {
      set({ selectedItemIds: [] });
      return;
    }
    get().pushHistory();
    set((state) => ({
      project: removeItems(state.project, state.selectedItemIds),
      selectedItemIds: [],
    }));
    void get().persist();
  },

  copySelected() {
    const state = get();
    const selected = state.project.items.filter((item) =>
      state.selectedItemIds.includes(item.id) && item.kind !== "frame",
    );
    set({ clipboardItems: structuredClone(selected) });
  },

  cutSelected() {
    const state = get();
    const selected = state.project.items.filter((item) =>
      state.selectedItemIds.includes(item.id) && item.kind !== "frame",
    );
    if (!selected.length) {
      set({ clipboardItems: [], selectedItemIds: [] });
      return;
    }
    get().pushHistory();
    set((state) => ({
      clipboardItems: structuredClone(selected),
      project: removeItems(state.project, selected.map((item) => item.id)),
      selectedItemIds: [],
    }));
    void get().persist();
  },

  pasteClipboard() {
    const state = get();
    if (!state.clipboardItems.length) return;
    get().pushHistory();
    set((state) => {
      const result = cloneItemsForProject(state.project, state.clipboardItems);
      return {
        project: result.project,
        selectedItemIds: result.items.map((item) => item.id),
      };
    });
    void get().persist();
  },

  duplicateSelected() {
    const state = get();
    const selected = state.project.items.filter((item) =>
      state.selectedItemIds.includes(item.id) && item.kind !== "frame",
    );
    if (!selected.length) return;
    get().pushHistory();
    set((state) => {
      const result = cloneItemsForProject(state.project, selected);
      return {
        project: result.project,
        selectedItemIds: result.items.map((item) => item.id),
      };
    });
    void get().persist();
  },

  duplicateItems(ids, offset = 24) {
    const requestedIds = new Set(ids);
    const state = get();
    const selected = state.project.items.filter((item) =>
      requestedIds.has(item.id) && item.kind !== "frame",
    );
    if (!selected.length) return [];
    get().pushHistory();
    let clonedIds: string[] = [];
    set((state) => {
      const result = cloneItemsForProject(state.project, selected, offset);
      clonedIds = result.items.map((item) => item.id);
      return {
        project: result.project,
        selectedItemIds: clonedIds,
      };
    });
    void get().persist();
    return clonedIds;
  },

  selectAllItems() {
    set((state) => ({
      selectedItemIds: state.project.items
        .filter((item) => item.kind !== "frame")
        .map((item) => item.id),
    }));
  },

  splitSelected() {
    const selected = get().selectedItemIds[0];
    if (!selected) return;
    const before = get().project;
    const next = splitItem(before, selected, get().playhead);
    if (next === before) return;
    get().pushHistory();
    set({ project: next });
    void get().persist();
  },

  combineSelectedShapes(operation) {
    const state = get();
    const selected = selectedBooleanItems(state.project, state.selectedItemIds)
      .sort((a, b) => a.zIndex - b.zIndex);
    if (selected.length < 2) return;

    const base = selected[0];
    const operationBounds = boundsForItems(selected);

    if (!operationBounds) return;

    const composite: CanvasItem = createBooleanItem(operation, {
      ...operationBounds,
      zIndex: Math.max(...selected.map((item) => item.zIndex)),
      start: Math.min(...selected.map((item) => item.start)),
      duration: Math.max(...selected.map((item) => item.start + item.duration)) - Math.min(...selected.map((item) => item.start)),
      opacity: base.opacity,
      fill: base.fill ?? (base.kind === "text" ? base.color : undefined) ?? "#38bdf8",
      parentFrameId: selected.every((item) => item.parentFrameId === base.parentFrameId) ? base.parentFrameId : undefined,
    });

    state.pushHistory();
    set({
      project: wrapItemsInContainer(state.project, selected, composite),
      selectedItemIds: [composite.id],
    });
    void get().persist();
  },

  flattenSelected() {
    const state = get();
    const selected = selectedBooleanItems(state.project, state.selectedItemIds);
    if (!selected.length) return;

    const bounds = boundsForItems(selected);
    const topItem = selected.reduce((top, item) => (item.zIndex > top.zIndex ? item : top), selected[0]);
    const flat: CanvasItem = {
      id: crypto.randomUUID(),
      kind: "shape",
      ...bounds,
      rotation: 0,
      zIndex: Math.max(...selected.map((item) => item.zIndex)),
      start: Math.min(...selected.map((item) => item.start)),
      duration: Math.max(...selected.map((item) => item.start + item.duration)) - Math.min(...selected.map((item) => item.start)),
      trimStart: 0,
      opacity: topItem.opacity,
      volume: 1,
      visible: true,
      fill: topItem.fill ?? (topItem.kind === "text" ? topItem.color : undefined) ?? "#38bdf8",
      radius: topItem.radius ?? 0,
      aspectLocked: false,
      parentFrameId: selected.every((item) => item.parentFrameId === topItem.parentFrameId) ? topItem.parentFrameId : undefined,
      vectorPath: selected.map((item) => `M ${item.x - bounds.x} ${item.y - bounds.y} H ${item.x - bounds.x + item.width} V ${item.y - bounds.y + item.height} H ${item.x - bounds.x} Z`).join(" "),
    };

    state.pushHistory();
    set({
      project: replaceItemsWithShape(state.project, selected, flat),
      selectedItemIds: [flat.id],
    });
    void get().persist();
  },

  groupSelected() {
    const state = get();
    const selected = selectedGroupableItems(state.project, state.selectedItemIds);
    if (selected.length < 2) return;
    const parentFrameId = selected[0]?.parentFrameId;
    if (!selected.every((item) => item.parentFrameId === parentFrameId)) return;

    const bounds = boundsForItems(selected);
    const group: CanvasItem = createGroupItem({
      name: "Group",
      ...bounds,
      zIndex: Math.min(...selected.map((item) => item.zIndex)) - 1,
      start: Math.min(...selected.map((item) => item.start)),
      duration: Math.max(...selected.map((item) => item.start + item.duration)) - Math.min(...selected.map((item) => item.start)),
      parentFrameId,
    });

    state.pushHistory();
    set((state) => ({
      project: wrapItemsInContainer(state.project, selected, group),
      selectedItemIds: [group.id],
    }));
    void get().persist();
  },

  wrapSelectionInSection() {
    const state = get();
    const selected = selectedDrawableItems(state.project, state.selectedItemIds);
    if (!selected.length) return;

    const bounds = boundsForItems(selected.map((item) => ({ ...item, ...getItemGlobalBounds(state.project, item) })));
    const padding = 32;
    const section: CanvasItem = createSectionItem({
      name: "Section",
      x: bounds.x - padding,
      y: bounds.y - padding,
      width: bounds.width + padding * 2,
      height: bounds.height + padding * 2,
      zIndex: Math.min(...selected.map((item) => item.zIndex)) - 1,
      duration: state.project.duration,
      parentFrameId: selected.every((item) => item.parentFrameId === selected[0]?.parentFrameId) ? selected[0]?.parentFrameId : undefined,
    });

    state.pushHistory();
    set((state) => ({
      project: wrapItemsInContainer(state.project, selected, section),
      selectedItemIds: [section.id, ...state.selectedItemIds],
    }));
    void get().persist();
  },

  setSelectedFit(fit) {
    const selected = get().selectedItemIds[0];
    if (!selected) return;
    get().updateItem(selected, { fit });
  },

  setSelectedRadius(radius) {
    const selected = get().selectedItemIds[0];
    if (!selected) return;
    get().updateItem(selected, { radius: Math.max(0, Math.min(240, radius)) });
  },

  toggleSelectedAspectLock() {
    const state = get();
    const item = state.project.items.find((candidate) => candidate.id === state.selectedItemIds[0]);
    if (!item) return;
    state.updateItem(item.id, { aspectLocked: !item.aspectLocked });
  },

  adjustSelectedSpeed(factor) {
    const state = get();
    const item = state.project.items.find((candidate) => candidate.id === state.selectedItemIds[0]);
    if (!item || item.kind === "frame") return;
    state.updateItem(item.id, { duration: Math.max(0.2, item.duration / factor) });
  },

  upscaleSelected() {
    const state = get();
    const ids = state.selectedItemIds.filter((id) => {
      const item = state.project.items.find((candidate) => candidate.id === id);
      return item && item.kind !== "audio" && item.kind !== "frame";
    });
    if (!ids.length) return;
    state.pushHistory();
    set((state) => ({
      project: ids.reduce(
        (project, id) => {
          const item = project.items.find((candidate) => candidate.id === id);
          if (!item) return project;
          return updateProjectItem(project, id, {
            width: Math.min(3840, item.width * 2),
            height: Math.min(2160, item.height * 2),
          });
        },
        state.project,
      ),
    }));
    void get().persist();
  },

  reorderSelectedLayer(move) {
    const state = get();
    const selectedIds = state.selectedItemIds.filter((id) => {
      const item = state.project.items.find((candidate) => candidate.id === id);
      return item && item.kind !== "frame" && item.kind !== "section";
    });
    if (!selectedIds.length) return;

    const next = reorderItemsLayer(state.project, selectedIds, move);
    if (next === state.project) return;

    state.pushHistory();
    set({ project: next });
    void get().persist();
  },

  select(ids) {
    set({ selectedItemIds: ids });
  },

  setAssetFilter(filter) {
    set({ assetFilter: filter });
  },

  setAssetSearch(search) {
    set({ assetSearch: search });
  },

  setSelectedAsset(id) {
    set({ selectedAssetId: id });
  },

  setSelectedTrack(id) {
    set({ selectedTrackId: id });
  },

  setGridVisible(visible) {
    set({ gridVisible: visible });
  },

  setViewport(viewport) {
    set({ viewport });
  },

  setViewportZoom(zoom) {
    set((state) => ({
      viewport: { ...state.viewport, zoom: Math.max(0.1, Math.min(2, zoom)) },
    }));
  },

  setPlayhead(seconds) {
    set((state) => ({
      playhead: Math.max(0, Math.min(state.project.duration, seconds)),
    }));
  },

  setPlaying(playing) {
    set({ playing });
  },

  setSelectedFrame(id) {
    set((state) => {
      const frame = state.project.items.find((item) => item.id === id && item.kind === "frame");
      if (!frame) return state;
      return {
        project: {
          ...state.project,
          selectedFrameId: id,
          width: frame.width,
          height: frame.height,
          updatedAt: Date.now(),
        },
      };
    });
    void get().persist();
  },
}));
