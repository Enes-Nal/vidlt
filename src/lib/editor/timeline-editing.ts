import { createTimelineTrack, frameToSeconds, normalizeProject, secondsToFrame } from "./project";
import type { CanvasItem, EditorProject, TimelineEditEdge, TimelineMarker, TimelineTrackType } from "./types";

const MIN_DURATION = 0.2;

type EditMode = "normal" | "ripple" | "rolling" | "rate-stretch";

function uid(prefix: string) {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}_${Date.now().toString(36)}`;
}

export function roundTime(project: EditorProject, seconds: number) {
  return frameToSeconds(secondsToFrame(seconds, project.fps), project.fps);
}

function itemEnd(item: CanvasItem) {
  return item.start + item.duration;
}

function trackForItem(project: EditorProject, itemId: string) {
  return project.tracks.find((track) => track.itemIds.includes(itemId));
}

function editableItemIds(project: EditorProject, ids: Iterable<string>) {
  const requested = new Set(ids);
  return project.items
    .filter((item) => requested.has(item.id) && item.kind !== "frame" && item.kind !== "section")
    .filter((item) => !item.locked && !trackForItem(project, item.id)?.locked)
    .map((item) => item.id);
}

function withItems(project: EditorProject, items: CanvasItem[]) {
  const duration = Math.max(project.duration, ...items.map(itemEnd), 0);
  return { ...project, items, duration, updatedAt: Date.now() };
}

function shiftRippleTracks(project: EditorProject, anchorTrackId: string | undefined, from: number, delta: number, except = new Set<string>()) {
  const affectedTrackIds = new Set(
    project.tracks
      .filter((track) => !track.locked && (track.id === anchorTrackId || track.syncLocked))
      .map((track) => track.id),
  );
  const affectedItemIds = new Set(project.tracks.filter((track) => affectedTrackIds.has(track.id)).flatMap((track) => track.itemIds));

  return withItems(
    project,
    project.items.map((item) => {
      if (except.has(item.id) || !affectedItemIds.has(item.id) || item.start < from) return item;
      return { ...item, start: Math.max(0, roundTime(project, item.start + delta)) };
    }),
  );
}

function removeIds(project: EditorProject, ids: Set<string>) {
  const nextItems = project.items.filter((item) => !ids.has(item.id));
  return withItems({
    ...project,
    tracks: project.tracks.map((track) => ({
      ...track,
      itemIds: track.itemIds.filter((id) => !ids.has(id)),
    })),
  }, nextItems.map((item) => ({ ...item })));
}

export function addTimelineTrack(project: EditorProject, type: TimelineTrackType = "mixed") {
  const base = normalizeProject(project);
  const sameTypeCount = base.tracks.filter((track) => track.type === type).length;
  const label = type === "audio" ? `Audio ${sameTypeCount + 1}` : type === "video" ? `Video ${sameTypeCount + 1}` : `Track ${base.tracks.length + 1}`;
  return {
    ...base,
    tracks: [
      ...base.tracks,
      createTimelineTrack({
        name: label,
        type,
        targeted: base.tracks.length === 0,
        order: base.tracks.length,
      }),
    ],
    updatedAt: Date.now(),
  };
}

export function deleteTimelineTrack(project: EditorProject, trackId: string) {
  const base = normalizeProject(project);
  const track = base.tracks.find((candidate) => candidate.id === trackId);
  if (!track || track.locked || base.tracks.length <= 1) return project;
  const ids = new Set(track.itemIds);
  return {
    ...removeIds({ ...base, tracks: base.tracks.filter((candidate) => candidate.id !== trackId) }, ids),
    tracks: base.tracks
      .filter((candidate) => candidate.id !== trackId)
      .map((candidate, index) => ({ ...candidate, order: index })),
  };
}

export function moveItemsToTrack(project: EditorProject, itemIds: string[], trackId: string) {
  const base = normalizeProject(project);
  const target = base.tracks.find((track) => track.id === trackId);
  if (!target?.id || target.locked) return project;
  const ids = new Set(editableItemIds(base, itemIds));
  if (!ids.size) return project;
  return {
    ...base,
    tracks: base.tracks.map((track) => ({
      ...track,
      itemIds:
        track.id === trackId
          ? [...track.itemIds.filter((id) => !ids.has(id)), ...ids]
          : track.itemIds.filter((id) => !ids.has(id)),
    })),
    updatedAt: Date.now(),
  };
}

export function setTrackTargeted(project: EditorProject, trackId: string, targeted?: boolean) {
  const base = normalizeProject(project);
  return {
    ...base,
    tracks: base.tracks.map((track) => (track.id === trackId ? { ...track, targeted: targeted ?? !track.targeted } : track)),
    updatedAt: Date.now(),
  };
}

export function selectClipsFromPoint(project: EditorProject, itemId: string, direction: "forward" | "backward", allTracks: boolean) {
  const item = project.items.find((candidate) => candidate.id === itemId);
  const sourceTrack = trackForItem(project, itemId);
  if (!item || !sourceTrack) return [];
  const trackIds = new Set(allTracks ? project.tracks.map((track) => track.id) : [sourceTrack.id]);
  const itemTrackIds = new Map(project.tracks.flatMap((track) => track.itemIds.map((id) => [id, track.id] as const)));
  return project.items
    .filter((candidate) => {
      if (candidate.kind === "frame" || candidate.kind === "section") return false;
      const trackId = itemTrackIds.get(candidate.id);
      if (!trackId || !trackIds.has(trackId)) return false;
      return direction === "forward" ? candidate.start >= item.start : itemEnd(candidate) <= itemEnd(item);
    })
    .map((candidate) => candidate.id);
}

export function splitTimelineItems(project: EditorProject, itemIds: string[], at: number) {
  const base = normalizeProject(project);
  const splitAt = roundTime(base, at);
  const ids = new Set(editableItemIds(base, itemIds));
  if (!ids.size) return project;

  const additionsByTrack = new Map<string, string[]>();
  const nextItems = base.items.flatMap((item) => {
    if (!ids.has(item.id) || splitAt <= item.start + MIN_DURATION / 2 || splitAt >= itemEnd(item) - MIN_DURATION / 2) return [item];
    const firstDuration = roundTime(base, splitAt - item.start);
    const secondDuration = roundTime(base, itemEnd(item) - splitAt);
    const duplicate: CanvasItem = {
      ...item,
      id: uid(`${item.kind}_split`),
      start: splitAt,
      duration: secondDuration,
      trimStart: roundTime(base, item.trimStart + firstDuration),
      zIndex: item.zIndex + 1,
    };
    const track = trackForItem(base, item.id);
    if (track) additionsByTrack.set(item.id, [duplicate.id]);
    return [{ ...item, duration: firstDuration }, duplicate];
  });

  return {
    ...withItems(base, nextItems),
    tracks: base.tracks.map((track) => ({
      ...track,
      itemIds: track.itemIds.flatMap((id) => [id, ...(additionsByTrack.get(id) ?? [])]),
    })),
  };
}

export function splitTargetedAtPlayhead(project: EditorProject, at: number) {
  const targetedIds = project.tracks
    .filter((track) => track.targeted && !track.locked)
    .flatMap((track) => track.itemIds)
    .filter((id) => {
      const item = project.items.find((candidate) => candidate.id === id);
      return item && at > item.start + MIN_DURATION / 2 && at < itemEnd(item) - MIN_DURATION / 2;
    });
  return splitTimelineItems(project, targetedIds, at);
}

export function rippleDeleteItems(project: EditorProject, itemIds: string[]) {
  const base = normalizeProject(project);
  const ids = new Set(editableItemIds(base, itemIds));
  const selected = base.items.filter((item) => ids.has(item.id));
  if (!selected.length) return project;
  const start = Math.min(...selected.map((item) => item.start));
  const end = Math.max(...selected.map(itemEnd));
  const gap = end - start;
  const anchorTrack = trackForItem(base, selected[0]!.id);
  const removed = removeIds(base, ids);
  return shiftRippleTracks(removed, anchorTrack?.id, end, -gap, ids);
}

export function liftRange(project: EditorProject, range: { in: number; out: number }) {
  return removeRange(project, range, false);
}

export function extractRange(project: EditorProject, range: { in: number; out: number }) {
  return removeRange(project, range, true);
}

function removeRange(project: EditorProject, range: { in: number; out: number }, ripple: boolean) {
  let base = normalizeProject(project);
  const start = roundTime(base, Math.min(range.in, range.out));
  const end = roundTime(base, Math.max(range.in, range.out));
  if (end <= start) return project;
  base = splitTargetedAtPlayhead(splitTargetedAtPlayhead(base, end), start);
  const targetTrackIds = new Set(base.tracks.filter((track) => track.targeted && !track.locked).map((track) => track.id));
  const targetItemIds = new Set(base.tracks.filter((track) => targetTrackIds.has(track.id)).flatMap((track) => track.itemIds));
  const removeIdsSet = new Set(
    base.items
      .filter((item) => targetItemIds.has(item.id) && item.start >= start && itemEnd(item) <= end)
      .map((item) => item.id),
  );
  if (!removeIdsSet.size) return project;
  const removed = removeIds(base, removeIdsSet);
  return ripple ? shiftRippleTracks(removed, undefined, end, start - end, removeIdsSet) : removed;
}

export function rippleTrimToPlayhead(project: EditorProject, itemIds: string[], playhead: number, side: "left" | "right") {
  const base = normalizeProject(project);
  const candidates = itemIds.length
    ? base.items.filter((item) => itemIds.includes(item.id))
    : base.items.filter((item) => playhead > item.start && playhead < itemEnd(item));
  const item = candidates.find((candidate) => editableItemIds(base, [candidate.id]).includes(candidate.id));
  if (!item || playhead <= item.start || playhead >= itemEnd(item)) return project;
  const at = roundTime(base, playhead);
  const track = trackForItem(base, item.id);
  if (side === "left") {
    const delta = at - item.start;
    const except = new Set([item.id]);
    const trimmed = withItems(base, base.items.map((candidate) => (
      candidate.id === item.id
        ? { ...candidate, start: item.start, duration: roundTime(base, itemEnd(item) - at), trimStart: roundTime(base, item.trimStart + delta) }
        : candidate
    )));
    const shifted = shiftRippleTracks(trimmed, track?.id, at, -delta, except);
    return withItems(shifted, shifted.items.map((candidate) => (
      candidate.id === item.id ? { ...candidate, start: item.start } : candidate
    )));
  }
  const delta = itemEnd(item) - at;
  const trimmed = withItems(base, base.items.map((candidate) => (
    candidate.id === item.id ? { ...candidate, duration: roundTime(base, at - item.start) } : candidate
  )));
  return shiftRippleTracks(trimmed, track?.id, itemEnd(item), -delta, new Set([item.id]));
}

export function trimItemEdge(project: EditorProject, itemId: string, edge: TimelineEditEdge, at: number, mode: EditMode) {
  const base = normalizeProject(project);
  const item = base.items.find((candidate) => candidate.id === itemId);
  if (!item || !editableItemIds(base, [itemId]).length) return project;
  const time = roundTime(base, at);
  const track = trackForItem(base, itemId);

  if (mode === "rate-stretch") {
    const nextDuration = edge === "out" ? time - item.start : itemEnd(item) - time;
    if (nextDuration < MIN_DURATION) return project;
    return withItems(base, base.items.map((candidate) => (
      candidate.id === itemId
        ? { ...candidate, start: edge === "in" ? time : candidate.start, duration: roundTime(base, nextDuration) }
        : candidate
    )));
  }

  if (mode === "rolling") {
    return rollingTrim(base, item, edge, time);
  }

  const oldStart = item.start;
  const oldEnd = itemEnd(item);
  const nextStart = edge === "in" ? time : item.start;
  const nextDuration = edge === "in" ? oldEnd - time : time - oldStart;
  const nextTrimStart = edge === "in" ? item.trimStart + (time - oldStart) : item.trimStart;
  if (nextDuration < MIN_DURATION) return project;
  const trimmed = withItems(base, base.items.map((candidate) => (
    candidate.id === itemId
      ? {
          ...candidate,
          start: roundTime(base, nextStart),
          duration: roundTime(base, nextDuration),
          trimStart: roundTime(base, nextTrimStart),
        }
      : candidate
  )));
  if (mode !== "ripple") return trimmed;

  const delta = edge === "in" ? oldStart - time : time - oldEnd;
  const from = edge === "in" ? oldStart : oldEnd;
  return shiftRippleTracks(trimmed, track?.id, from, delta, new Set([itemId]));
}

function rollingTrim(project: EditorProject, item: CanvasItem, edge: TimelineEditEdge, time: number) {
  const track = trackForItem(project, item.id);
  if (!track) return project;
  const sameTrackItems = project.items
    .filter((candidate) => track.itemIds.includes(candidate.id) && candidate.id !== item.id)
    .sort((a, b) => a.start - b.start);
  const neighbor = edge === "in"
    ? sameTrackItems.filter((candidate) => itemEnd(candidate) <= item.start + 0.001).at(-1)
    : sameTrackItems.find((candidate) => candidate.start >= itemEnd(item) - 0.001);
  if (!neighbor || !editableItemIds(project, [neighbor.id]).length) return project;
  const oldEdit = edge === "in" ? item.start : itemEnd(item);
  const delta = time - oldEdit;
  const currentDuration = edge === "in" ? itemEnd(item) - time : time - item.start;
  const neighborDuration = edge === "in" ? neighbor.duration + delta : neighbor.duration - delta;
  if (currentDuration < MIN_DURATION || neighborDuration < MIN_DURATION) return project;

  return withItems(project, project.items.map((candidate) => {
    if (candidate.id === item.id) {
      return edge === "in"
        ? { ...candidate, start: time, duration: roundTime(project, currentDuration), trimStart: roundTime(project, item.trimStart + delta) }
        : { ...candidate, duration: roundTime(project, currentDuration) };
    }
    if (candidate.id === neighbor.id) {
      return edge === "in"
        ? { ...candidate, duration: roundTime(project, neighborDuration) }
        : { ...candidate, start: time, duration: roundTime(project, neighborDuration), trimStart: roundTime(project, neighbor.trimStart + delta) };
    }
    return candidate;
  }));
}

export function slipItem(project: EditorProject, itemId: string, deltaSeconds: number) {
  const base = normalizeProject(project);
  const item = base.items.find((candidate) => candidate.id === itemId);
  if (!item || !editableItemIds(base, [itemId]).length) return project;
  const assetDuration = item.assetId ? base.assets.find((asset) => asset.id === item.assetId)?.duration : undefined;
  const maxTrim = Math.max(0, (assetDuration ?? item.trimStart + item.duration + Math.abs(deltaSeconds)) - item.duration);
  const trimStart = Math.max(0, Math.min(maxTrim, roundTime(base, item.trimStart + deltaSeconds)));
  return withItems(base, base.items.map((candidate) => (candidate.id === itemId ? { ...candidate, trimStart } : candidate)));
}

export function slideItem(project: EditorProject, itemId: string, deltaSeconds: number) {
  const base = normalizeProject(project);
  const item = base.items.find((candidate) => candidate.id === itemId);
  const track = trackForItem(base, itemId);
  if (!item || !track || !editableItemIds(base, [itemId]).length) return project;
  const trackItems = base.items.filter((candidate) => track.itemIds.includes(candidate.id)).sort((a, b) => a.start - b.start);
  const previous = trackItems.filter((candidate) => itemEnd(candidate) <= item.start + 0.001).at(-1);
  const next = trackItems.find((candidate) => candidate.start >= itemEnd(item) - 0.001);
  let delta = roundTime(base, deltaSeconds);
  if (previous) delta = Math.max(delta, previous.start + MIN_DURATION - item.start);
  else delta = Math.max(delta, -item.start);
  if (next) delta = Math.min(delta, itemEnd(next) - MIN_DURATION - itemEnd(item));
  if (delta === 0) return project;

  return withItems(base, base.items.map((candidate) => {
    if (candidate.id === item.id) return { ...candidate, start: roundTime(base, item.start + delta) };
    if (previous && candidate.id === previous.id) return { ...candidate, duration: roundTime(base, previous.duration + delta) };
    if (next && candidate.id === next.id) {
      return {
        ...candidate,
        start: roundTime(base, next.start + delta),
        duration: roundTime(base, next.duration - delta),
        trimStart: roundTime(base, next.trimStart + delta),
      };
    }
    return candidate;
  }));
}

export function nudgeItems(project: EditorProject, itemIds: string[], frames: number) {
  const base = normalizeProject(project);
  const ids = new Set(editableItemIds(base, itemIds));
  if (!ids.size) return project;
  const delta = frameToSeconds(frames, base.fps);
  const earliest = Math.min(...base.items.filter((item) => ids.has(item.id)).map((item) => item.start));
  const clampedDelta = Math.max(delta, -earliest);
  return withItems(base, base.items.map((item) => (ids.has(item.id) ? { ...item, start: roundTime(base, item.start + clampedDelta) } : item)));
}

export function overwriteItemsAtPlayhead(project: EditorProject, sourceIds: string[], playhead: number, insert: boolean) {
  const base = normalizeProject(project);
  const sources = base.items.filter((item) => sourceIds.includes(item.id) && item.kind !== "frame");
  if (!sources.length) return project;
  const firstStart = Math.min(...sources.map((item) => item.start));
  const targetTrack = base.tracks.find((track) => track.targeted && !track.locked) ?? base.tracks[0];
  if (!targetTrack) return project;
  const copies = sources.map((item) => ({ ...item, id: uid(`${item.kind}_paste`), start: roundTime(base, playhead + item.start - firstStart) }));
  const span = Math.max(...copies.map(itemEnd)) - playhead;
  const shifted = insert ? shiftRippleTracks(base, targetTrack.id, playhead, span) : base;
  return {
    ...withItems(shifted, [...shifted.items, ...copies]),
    tracks: shifted.tracks.map((track) => (track.id === targetTrack.id ? { ...track, itemIds: [...track.itemIds, ...copies.map((item) => item.id)] } : track)),
  };
}

export function nearestSnapTime(project: EditorProject, time: number, options: { markers?: TimelineMarker[]; thresholdSeconds?: number } = {}) {
  const threshold = options.thresholdSeconds ?? 0.08;
  const targets = [
    0,
    project.duration,
    ...project.items.flatMap((item) => [item.start, itemEnd(item)]),
    ...(options.markers ?? project.markers ?? []).map((marker) => marker.time),
  ];
  const nearest = targets.reduce<{ time: number; distance: number } | null>((best, target) => {
    const distance = Math.abs(target - time);
    if (distance > threshold) return best;
    if (!best || distance < best.distance) return { time: target, distance };
    return best;
  }, null);
  return roundTime(project, nearest?.time ?? time);
}
