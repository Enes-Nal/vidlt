import { DEFAULT_SCENE_PRESET, type ScenePreset } from "./scene-presets";
import type { CanvasItem, EditorAsset, EditorProject, ShapeBooleanOperation, TimelineTrack, TimelineTrackType } from "./types";

const uid = (prefix: string) =>
  `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;

export type LayerMove = "front" | "forward" | "backward" | "back";

const DEFAULT_TRACK_HEIGHT = 56;

export function isContainerItem(item: CanvasItem) {
  return item.kind === "frame" || item.kind === "boolean" || item.kind === "section" || item.kind === "group";
}

export function isTimelineItem(item: CanvasItem) {
  return item.kind !== "section" && item.kind !== "boolean" && !item.parentFrameId;
}

export function trackTypeForItemKind(kind: CanvasItem["kind"]): TimelineTrackType {
  return kind === "audio" ? "audio" : kind === "video" ? "video" : "mixed";
}

export function normalizeTrack(track: Partial<TimelineTrack> & Pick<TimelineTrack, "id" | "name" | "itemIds">, order: number): TimelineTrack {
  return {
    id: track.id,
    name: track.name,
    itemIds: track.itemIds,
    type: track.type ?? "mixed",
    targeted: track.targeted ?? order === 0,
    syncLocked: track.syncLocked ?? true,
    muted: track.muted ?? false,
    locked: track.locked ?? false,
    visible: track.visible ?? true,
    height: track.height ?? DEFAULT_TRACK_HEIGHT,
    order: track.order ?? order,
  };
}

export function createTimelineTrack(options: Partial<TimelineTrack> = {}): TimelineTrack {
  return normalizeTrack({
    id: options.id ?? uid("track"),
    name: options.name ?? "Video 1",
    itemIds: options.itemIds ?? [],
    ...options,
  }, options.order ?? 0);
}

export function normalizeProject(project: EditorProject): EditorProject {
  const tracks = project.tracks
    .map((track, index) => normalizeTrack(track, index))
    .sort((a, b) => a.order - b.order);
  return {
    ...project,
    tracks: tracks.map((track, index) => ({ ...track, order: index })),
    markers: project.markers ?? [],
  };
}

export function isBooleanChildItem(item: CanvasItem) {
  return item.kind === "shape" || item.kind === "boolean";
}

export function createDefaultProject(): EditorProject {
  const frameId = uid("frame");
  const frame: CanvasItem = {
    id: frameId,
    kind: "frame",
    name: DEFAULT_SCENE_PRESET.label,
    x: 0,
    y: 0,
    width: DEFAULT_SCENE_PRESET.width,
    height: DEFAULT_SCENE_PRESET.height,
    rotation: 0,
    zIndex: 0,
    start: 0,
    duration: 12,
    trimStart: 0,
    opacity: 1,
    volume: 1,
    visible: true,
    fill: "#111214",
    stroke: { enabled: true, color: "#3f3f46", width: 1, style: "solid" },
    radius: 0,
    clipContent: true,
    constraints: { horizontal: "left", vertical: "top" },
    layoutMode: "none",
  };

  return {
    id: uid("project"),
    name: "Untitled scene film",
    fps: 30,
    duration: 12,
    width: DEFAULT_SCENE_PRESET.width,
    height: DEFAULT_SCENE_PRESET.height,
    assets: [],
    items: [frame],
    tracks: [
      createTimelineTrack({
        id: uid("track"),
        name: "Canvas",
        itemIds: [frameId],
        type: "mixed",
        targeted: true,
        order: 0,
      }),
    ],
    markers: [],
    selectedFrameId: frameId,
    updatedAt: Date.now(),
  };
}

export function createItemForAsset(
  assetId: string,
  kind: CanvasItem["kind"],
  options: Partial<CanvasItem> = {},
): CanvasItem {
  const duration = options.duration ?? 5;
  return {
    id: uid(kind),
    kind,
    assetId,
    x: options.x ?? 120,
    y: options.y ?? 120,
    width: options.width ?? (kind === "audio" ? 420 : 420),
    height: options.height ?? (kind === "audio" ? 92 : 236),
    rotation: 0,
    zIndex: options.zIndex ?? 1,
    start: options.start ?? 0,
    duration,
    trimStart: options.trimStart ?? 0,
    opacity: options.opacity ?? 1,
    volume: clampAudioVolume(options.volume ?? 1),
    fit: options.fit ?? "cover",
    radius: options.radius ?? 0,
    aspectLocked: options.aspectLocked ?? false,
    muted: false,
    visible: true,
    ...options,
  };
}

export function getProjectFrames(project: EditorProject) {
  return project.items.filter((item) => item.kind === "frame");
}

export function getSelectedFrame(project: EditorProject) {
  return project.items.find((item) => item.id === project.selectedFrameId && item.kind === "frame") ?? getProjectFrames(project)[0];
}

export function clampAudioVolume(volume: number) {
  if (!Number.isFinite(volume)) return 1;
  return Math.max(0, Math.min(1, volume));
}

export function getItemScene(project: EditorProject, item: CanvasItem) {
  return (
    project.items.find((candidate) => candidate.kind === "frame" && candidate.id === item.parentFrameId) ??
    getSelectedFrame(project)
  );
}

export function getEffectiveAudioVolume(project: EditorProject, item: CanvasItem) {
  const scene = getItemScene(project, item);
  return clampAudioVolume(item.volume ?? 1) * clampAudioVolume(scene?.volume ?? 1);
}

export function createSceneFromPreset(
  preset: ScenePreset,
  options: Partial<CanvasItem> = {},
): CanvasItem {
  return createFrameItem({
    name: preset.label,
    width: preset.width,
    height: preset.height,
    ...options,
  });
}

export function fitAssetInsideFrame(asset: EditorAsset, frame: CanvasItem, zIndex: number, start: number): CanvasItem {
  const inset = Math.max(24, Math.min(frame.width, frame.height) * 0.04);
  const availableWidth = Math.max(48, frame.width - inset * 2);
  const availableHeight = Math.max(48, frame.height - inset * 2);
  const ratio = asset.kind === "audio" ? 1 : (asset.width || 16) / Math.max(1, asset.height || 9);
  const width = asset.kind === "audio" ? Math.min(460, availableWidth) : Math.min(availableWidth, availableHeight * ratio);
  const height = asset.kind === "audio" ? 104 : width / ratio;

  return createItemForAsset(asset.id, asset.kind, {
    parentFrameId: frame.id,
    x: Math.round((frame.width - width) / 2),
    y: Math.round((frame.height - height) / 2),
    width: Math.round(width),
    height: Math.round(height),
    start,
    duration: Math.min(Math.max(asset.duration || 5, 1), 20),
    zIndex,
  });
}

export function createTextItem(options: Partial<CanvasItem> = {}): CanvasItem {
  return {
    id: uid("text"),
    kind: "text",
    text: options.text ?? "Double click to edit",
    x: options.x ?? 180,
    y: options.y ?? 160,
    width: options.width ?? 460,
    height: options.height ?? 120,
    rotation: 0,
    zIndex: options.zIndex ?? 10,
    start: options.start ?? 0,
    duration: options.duration ?? 5,
    trimStart: 0,
    opacity: 1,
    volume: 1,
    visible: true,
    radius: options.radius ?? 0,
    aspectLocked: options.aspectLocked ?? false,
    color: options.color ?? "#f8f1df",
    backgroundColor: options.backgroundColor ?? "transparent",
    fontSize: options.fontSize ?? 54,
    fontWeight: options.fontWeight ?? 700,
    fontFamily: options.fontFamily ?? "Inter",
    fontStyle: options.fontStyle ?? "normal",
    textAlign: options.textAlign ?? "left",
    textDecoration: options.textDecoration ?? "none",
    textTransform: options.textTransform ?? "none",
    lineHeight: options.lineHeight ?? 1.05,
    letterSpacing: options.letterSpacing ?? 0,
    textShadow: options.textShadow ?? "none",
    ...options,
  };
}

export function createFrameItem(options: Partial<CanvasItem> = {}): CanvasItem {
  return {
    id: uid("frame"),
    kind: "frame",
    name: options.name ?? "Custom scene",
    x: options.x ?? 760,
    y: options.y ?? 80,
    width: options.width ?? 1080,
    height: options.height ?? 1080,
    rotation: 0,
    zIndex: options.zIndex ?? 0,
    start: 0,
    duration: options.duration ?? 12,
    trimStart: 0,
    opacity: 1,
    volume: clampAudioVolume(options.volume ?? 1),
    visible: true,
    fill: options.fill ?? "#14110f",
    stroke: options.stroke ?? { enabled: true, color: "#3f3f46", width: 1, style: "solid" },
    radius: options.radius ?? 0,
    clipContent: options.clipContent ?? true,
    constraints: options.constraints ?? { horizontal: "left", vertical: "top" },
    layoutMode: options.layoutMode ?? "none",
    aspectLocked: options.aspectLocked ?? false,
    ...options,
  };
}

export function createShapeItem(options: Partial<CanvasItem> = {}): CanvasItem {
  return {
    id: uid("shape"),
    kind: "shape",
    x: options.x ?? 240,
    y: options.y ?? 220,
    width: options.width ?? 320,
    height: options.height ?? 180,
    rotation: 0,
    zIndex: options.zIndex ?? 8,
    start: options.start ?? 0,
    duration: options.duration ?? 5,
    trimStart: 0,
    opacity: 1,
    volume: 1,
    visible: true,
    fill: options.fill ?? "#38bdf8",
    radius: options.radius ?? 12,
    aspectLocked: options.aspectLocked ?? false,
    ...options,
  };
}

export function createBooleanItem(operation: ShapeBooleanOperation, options: Partial<CanvasItem> = {}): CanvasItem {
  return {
    id: uid("boolean"),
    kind: "boolean",
    name: `${operation[0]?.toUpperCase() ?? "B"}${operation.slice(1)}`,
    booleanOperation: operation,
    x: options.x ?? 240,
    y: options.y ?? 220,
    width: options.width ?? 320,
    height: options.height ?? 180,
    rotation: 0,
    zIndex: options.zIndex ?? 8,
    start: options.start ?? 0,
    duration: options.duration ?? 5,
    trimStart: 0,
    opacity: 1,
    volume: 1,
    visible: true,
    fill: options.fill ?? "#38bdf8",
    radius: 0,
    aspectLocked: false,
    ...options,
  };
}

export function createSectionItem(options: Partial<CanvasItem> = {}): CanvasItem {
  return {
    id: uid("section"),
    kind: "section",
    name: options.name ?? "Section",
    x: options.x ?? 0,
    y: options.y ?? 0,
    width: options.width ?? 320,
    height: options.height ?? 180,
    rotation: 0,
    zIndex: options.zIndex ?? 1,
    start: 0,
    duration: options.duration ?? 12,
    trimStart: 0,
    opacity: 1,
    volume: 1,
    visible: true,
    fill: "transparent",
    radius: 0,
    aspectLocked: false,
    ...options,
  };
}

export function createGroupItem(options: Partial<CanvasItem> = {}): CanvasItem {
  return {
    id: uid("group"),
    kind: "group",
    name: options.name ?? "Group",
    x: options.x ?? 0,
    y: options.y ?? 0,
    width: options.width ?? 320,
    height: options.height ?? 180,
    rotation: 0,
    zIndex: options.zIndex ?? 1,
    start: options.start ?? 0,
    duration: options.duration ?? 12,
    trimStart: 0,
    opacity: 1,
    volume: 1,
    visible: true,
    fill: "transparent",
    radius: 0,
    aspectLocked: false,
    ...options,
  };
}

export function addItemToProject(project: EditorProject, item: CanvasItem): EditorProject {
  const track: TimelineTrack = project.tracks.find((candidate) => candidate.targeted && !candidate.locked) ?? project.tracks[0] ?? createTimelineTrack({ name: "Canvas" });

  return {
    ...project,
    items: [...project.items, item],
    duration: Math.max(project.duration, item.start + item.duration),
    tracks: project.tracks.length
      ? project.tracks.map((candidate) => (candidate.id === track.id ? { ...candidate, itemIds: [...candidate.itemIds, item.id] } : candidate))
      : [{ ...track, itemIds: [item.id] }],
    updatedAt: Date.now(),
  };
}

export function getItemGlobalPosition(project: EditorProject, item: CanvasItem): { x: number; y: number } {
  let x = item.x;
  let y = item.y;
  let parentId = item.parentFrameId;
  const seen = new Set<string>([item.id]);

  while (parentId) {
    if (seen.has(parentId)) break;
    seen.add(parentId);
    const parent = project.items.find((candidate) => candidate.id === parentId && isContainerItem(candidate));
    if (!parent) break;
    x += parent.x;
    y += parent.y;
    parentId = parent.parentFrameId;
  }

  return { x, y };
}

export function getItemGlobalBounds(project: EditorProject, item: CanvasItem) {
  const position = getItemGlobalPosition(project, item);
  return { ...position, width: item.width, height: item.height };
}

export function isDescendantFrame(project: EditorProject, frameId: string, possibleAncestorId: string): boolean {
  let parentId = project.items.find((item) => item.id === frameId)?.parentFrameId;
  const seen = new Set<string>();

  while (parentId) {
    if (parentId === possibleAncestorId) return true;
    if (seen.has(parentId)) return false;
    seen.add(parentId);
    parentId = project.items.find((item) => item.id === parentId)?.parentFrameId;
  }

  return false;
}

export function getDescendantIds(project: EditorProject, itemIds: Iterable<string>) {
  const rootIds = new Set(itemIds);
  const ids = new Set(rootIds);
  let changed = true;

  while (changed) {
    changed = false;
    for (const item of project.items) {
      if (item.parentFrameId && ids.has(item.parentFrameId) && !ids.has(item.id)) {
        ids.add(item.id);
        changed = true;
      }
    }
  }

  return ids;
}

export function findFrameAtPoint(
  project: EditorProject,
  point: { x: number; y: number },
  options: { excludeItemId?: string } = {},
) {
  return project.items
    .filter((item) => {
      if (item.kind !== "frame" || item.id === options.excludeItemId) return false;
      if (options.excludeItemId && item.parentFrameId === options.excludeItemId) return false;
      if (options.excludeItemId && isDescendantFrame(project, item.id, options.excludeItemId)) return false;
      const bounds = getItemGlobalBounds(project, item);
      return point.x >= bounds.x && point.x <= bounds.x + bounds.width && point.y >= bounds.y && point.y <= bounds.y + bounds.height;
    })
    .sort((a, b) => {
      const depthA = frameDepth(project, a);
      const depthB = frameDepth(project, b);
      return depthB - depthA || b.zIndex - a.zIndex;
    })[0];
}

function frameDepth(project: EditorProject, frame: CanvasItem) {
  let depth = 0;
  let parentId = frame.parentFrameId;
  const seen = new Set<string>();
  while (parentId && !seen.has(parentId)) {
    seen.add(parentId);
    depth += 1;
    parentId = project.items.find((item) => item.id === parentId)?.parentFrameId;
  }
  return depth;
}

export function reparentItem(project: EditorProject, itemId: string, parentFrameId?: string): EditorProject {
  const item = project.items.find((candidate) => candidate.id === itemId);
  if (!item || item.parentFrameId === parentFrameId || item.id === parentFrameId) return project;
  if (isContainerItem(item) && parentFrameId && isDescendantFrame(project, parentFrameId, item.id)) return project;

  const itemGlobal = getItemGlobalPosition(project, item);
  const parent = parentFrameId ? project.items.find((candidate) => candidate.id === parentFrameId && isContainerItem(candidate)) : undefined;
  const parentGlobal = parent ? getItemGlobalPosition(project, parent) : { x: 0, y: 0 };

  return updateItem(project, itemId, {
    parentFrameId,
    x: itemGlobal.x - parentGlobal.x,
    y: itemGlobal.y - parentGlobal.y,
  });
}

export function cloneItemsForProject(
  project: EditorProject,
  sourceItems: CanvasItem[],
  offset = 24,
): { project: EditorProject; items: CanvasItem[] } {
  const copyableItems = sourceItems.filter((item) => item.kind !== "frame");
  if (!copyableItems.length) return { project, items: [] };

  const track: TimelineTrack = project.tracks.find((candidate) => candidate.targeted && !candidate.locked) ?? project.tracks[0] ?? createTimelineTrack({ name: "Canvas" });
  const maxZIndex = Math.max(0, ...project.items.map((item) => item.zIndex));
  const items = copyableItems.map((item, index) => ({
    ...item,
    id: uid(`${item.kind}_copy`),
    x: item.x + offset,
    y: item.y + offset,
    zIndex: maxZIndex + index + 1,
  }));
  const duration = Math.max(
    project.duration,
    ...items.map((item) => item.start + item.duration),
  );

  return {
    project: {
      ...project,
      items: [...project.items, ...items],
      duration,
      tracks: project.tracks.length
        ? project.tracks.map((candidate) => (candidate.id === track.id ? { ...candidate, itemIds: [...candidate.itemIds, ...items.map((item) => item.id)] } : candidate))
        : [{ ...track, itemIds: items.map((item) => item.id) }],
      updatedAt: Date.now(),
    },
    items,
  };
}

export function updateItem(
  project: EditorProject,
  itemId: string,
  patch: Partial<CanvasItem>,
): EditorProject {
  const items = project.items.map((item) => {
    if (item.id !== itemId) return item;
    const next = { ...item, ...patch };
    if (patch.volume !== undefined) {
      next.volume = clampAudioVolume(patch.volume);
    }
    if (item.aspectLocked && patch.width !== undefined && patch.height === undefined) {
      next.height = Math.max(1, (patch.width / Math.max(1, item.width)) * item.height);
    }
    if (item.aspectLocked && patch.height !== undefined && patch.width === undefined) {
      next.width = Math.max(1, (patch.height / Math.max(1, item.height)) * item.width);
    }
    return next;
  });
  const duration = Math.max(
    project.duration,
    ...items.map((item) => item.start + item.duration),
  );
  return { ...project, items, duration, updatedAt: Date.now() };
}

export function reorderItemsLayer(
  project: EditorProject,
  itemIds: string[],
  move: LayerMove,
): EditorProject {
  const selectedIds = new Set(itemIds);
  const originalIndex = new Map(project.items.map((item, index) => [item.id, index]));
  let ordered = project.items
    .filter((item) => item.kind !== "frame")
    .sort((a, b) => a.zIndex - b.zIndex || (originalIndex.get(a.id) ?? 0) - (originalIndex.get(b.id) ?? 0));

  if (!ordered.some((item) => selectedIds.has(item.id))) return project;

  if (move === "front" || move === "back") {
    const selected = ordered.filter((item) => selectedIds.has(item.id));
    const rest = ordered.filter((item) => !selectedIds.has(item.id));
    ordered = move === "front" ? [...rest, ...selected] : [...selected, ...rest];
  }

  if (move === "forward") {
    for (let index = ordered.length - 2; index >= 0; index -= 1) {
      if (selectedIds.has(ordered[index]!.id) && !selectedIds.has(ordered[index + 1]!.id)) {
        [ordered[index], ordered[index + 1]] = [ordered[index + 1]!, ordered[index]!];
      }
    }
  }

  if (move === "backward") {
    for (let index = 1; index < ordered.length; index += 1) {
      if (selectedIds.has(ordered[index]!.id) && !selectedIds.has(ordered[index - 1]!.id)) {
        [ordered[index - 1], ordered[index]] = [ordered[index]!, ordered[index - 1]!];
      }
    }
  }

  const nextZIndex = new Map(ordered.map((item, index) => [item.id, index + 1]));
  return {
    ...project,
    items: project.items.map((item) => (
      item.kind === "frame" ? item : { ...item, zIndex: nextZIndex.get(item.id) ?? item.zIndex }
    )),
    updatedAt: Date.now(),
  };
}

export function removeItems(project: EditorProject, itemIds: string[]): EditorProject {
  const requestedIds = new Set(itemIds);
  const removableIds = getDescendantIds(
    project,
    project.items.filter((item) => requestedIds.has(item.id)).map((item) => item.id),
  );
  if (!removableIds.size) return project;

  const nextItems = project.items.filter(
    (item) => !removableIds.has(item.id),
  );
  const nextTracks = project.tracks.map((track) => ({
    ...track,
    itemIds: track.itemIds.filter((id) => !removableIds.has(id)),
  }));
  const selectedFrameId = nextItems.some((item) => item.id === project.selectedFrameId)
    ? project.selectedFrameId
    : nextItems.find((item) => item.kind === "frame")?.id ?? "";

  return {
    ...project,
    items: nextItems,
    tracks: nextTracks,
    selectedFrameId,
    updatedAt: Date.now(),
  };
}

export function removeAsset(project: EditorProject, assetId: string): EditorProject {
  if (!project.assets.some((asset) => asset.id === assetId)) return project;

  const itemIds = project.items
    .filter((item) => item.assetId === assetId)
    .map((item) => item.id);
  const projectWithoutItems = removeItems(project, itemIds);

  return {
    ...projectWithoutItems,
    assets: projectWithoutItems.assets.filter((asset) => asset.id !== assetId),
    updatedAt: Date.now(),
  };
}

export function splitItem(project: EditorProject, itemId: string, at: number): EditorProject {
  const item = project.items.find((candidate) => candidate.id === itemId);
  if (!item || at <= item.start + 0.1 || at >= item.start + item.duration - 0.1) {
    return project;
  }

  const firstDuration = at - item.start;
  const secondDuration = item.duration - firstDuration;
  const duplicate: CanvasItem = {
    ...item,
    id: uid(`${item.kind}_split`),
    start: at,
    duration: secondDuration,
    trimStart: item.trimStart + firstDuration,
    x: item.x + 24,
    y: item.y + 24,
    zIndex: item.zIndex + 1,
  };

  const items = project.items.flatMap((candidate) =>
    candidate.id === itemId ? [{ ...candidate, duration: firstDuration }, duplicate] : [candidate],
  );
  const tracks = project.tracks.map((track) => {
    const index = track.itemIds.indexOf(itemId);
    if (index === -1) return track;
    return {
      ...track,
      itemIds: [
        ...track.itemIds.slice(0, index + 1),
        duplicate.id,
        ...track.itemIds.slice(index + 1),
      ],
    };
  });

  return { ...project, items, tracks, updatedAt: Date.now() };
}

export function secondsToFrame(seconds: number, fps: number) {
  return Math.max(0, Math.round(seconds * fps));
}

export function frameToSeconds(frame: number, fps: number) {
  return frame / fps;
}
